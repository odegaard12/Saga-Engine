/**
 * 30/11: el «parte de preparación» que lee el panel «¿Listo para salir?» del organizador (ver backend/app/runtime/listos.py).
 *
 * Unos 200 bytes con lo que de verdad hay en ESTE móvil (mirado en la caché y el almacén, no en lo que dijo la descarga):
 * % de la app, de la misión y del mapa, versión de la app, plan del mapa (zoom y si está completo), personajes que
 * faltan, si la sesión vale, los permisos (ubicación, cámara, movimiento) y si el almacenamiento es persistente, más la
 * versión de la misión con la que se midió. La hora es la del evento en la cola (la del móvil; el servidor la corrige).
 *
 * Cómo viaja, para gastar lo mínimo:
 * - Por la cola de siempre (`type: "preparacion"`), con su id estable: sin red espera y sale con su hora original; el
 *   servidor no duplica (se queda el parte más nuevo).
 * - No despierta la radio: no pide Background Sync ni sube la cola por su cuenta. Sale con el siguiente envío que ya
 *   hacía la app (el ciclo de la cola de 30 s).
 * - Si no cambia nada, no se manda. Si cambia, como mucho uno cada `MIN_ENTRE_PARTES_MS`; lo que cambie entretanto
 *   sale al acabar esa espera (se vuelve a medir). En la cola sólo hay uno esperando: el nuevo sustituye al viejo.
 *
 * Se mide al acabar la comprobación de la pantalla de carga (`cargarTodo`), al acabar su comprobación final y al
 * conceder un permiso; varias seguidas se juntan en una (`programarParte`).
 *
 * Refresco: al abrir la app o al volver a primer plano, si el último parte enviado tiene más de `REFRESCO_MS` (3 h), se
 * reencola aunque no haya cambiado nada (mismo camino y mismo límite). Así un móvil que se abre nunca llega a salir gris
 * (6 h en el panel); el que no se abre en más de 6 h sí sale gris, que es la verdad.
 */
import { encolar } from './cola'
import { borrarColaOffline, getStoredMissionPack } from './missionPack'
import { firmaDeLaRuta, getOfflineMapTileSummary } from './mapTileCache'
import { verificarPaquetesDelJugador } from './pwaShell'
import { accesoHaCaducado, perfilNoExiste } from './redEstado'

declare const __SAGA_VERSION__: string

export type Parte = {
  /** Versión de la app. */
  v: string
  /** Versión (huella) de la misión guardada, recortada. */
  mr: string
  /** % de la app, de la misión y del mapa (null = no se sabe). */
  a: number | null
  m: number
  t: number
  /** Zoom máximo del plan del mapa guardado y si está completo (1/0). */
  z: number | null
  mc: number
  /** Personajes (modelos 3D) que faltan por bajar. */
  pj: number | null
  /** PIN o sesión válida (1/0). */
  s: number
  /** Permisos: ubicación, cámara, movimiento (1 sí, 0 no, null sin saber). */
  pu: number | null
  pc: number | null
  pm: number | null
  /** Almacenamiento persistente concedido. */
  ps: number | null
  /** 31/12: lo que tardó en abrirse la última vez, en segundos: «todo comprobado/mapa listo/dentro». */
  ab?: string
}

export const TIPO_DEL_PARTE = 'preparacion'
export const MIN_ENTRE_PARTES_MS = 3 * 60_000
/** Varias llamadas seguidas (fin de la carga, comprobación final, un permiso) se juntan en una medida. */
export const RETRASO_DE_MEDIDA_MS = 8_000
/** Un parte igual se reenvía al abrir la app si el último tiene más de esto (el panel lo pone gris a las 6 h). */
export const REFRESCO_MS = 3 * 60 * 60_000

const clave = (user: string) => `saga:parte:${user}`

/** Lo que identifica el contenido del parte (sin hora). Lo que tardó en abrirse cambia cada vez: viaja con el siguiente, no lo provoca. */
export function firmaDelParte(p: Parte): string {
  return JSON.stringify(Object.keys(p).filter((k) => k !== 'ab').sort().map((k) => [k, p[k as keyof Parte]]))
}

const CLAVE_APERTURA = 'saga:apertura'
/** Ya se está en el mapa: guarda lo que ha tardado (ms desde que se abrió la página en cada tramo) y lo devuelve en segundos. */
export function apuntarApertura(tramosMs: number[]): string {
  const segundos = tramosMs.map((ms) => (ms / 1000).toFixed(1)).join('/')
  try {
    globalThis.localStorage?.setItem(CLAVE_APERTURA, segundos)
  } catch {
    // Sin almacenamiento no viaja: es diagnóstico.
  }
  return segundos
}

export function aperturaApuntada(): { ab?: string } {
  try {
    const ab = globalThis.localStorage?.getItem(CLAVE_APERTURA)
    return ab ? { ab } : {}
  } catch {
    return {}
  }
}

export type Envio = { accion: 'nada' } | { accion: 'ya' } | { accion: 'esperar'; ms: number }

/**
 * ¿Se encola ya, se espera o no hace falta? `previo` = el último encolado (firma y hora). `refrescar` (al abrir la app o
 * volver a primer plano): uno igual sale también si el último tiene más de `REFRESCO_MS`.
 */
export function decidirEnvio(
  previo: { f: string; e: number } | null,
  firma: string,
  ahoraMs: number,
  minimoMs = MIN_ENTRE_PARTES_MS,
  refrescar = false
): Envio {
  const pasado = previo ? ahoraMs - previo.e : Infinity
  if (previo && previo.f === firma) return refrescar && pasado >= REFRESCO_MS ? { accion: 'ya' } : { accion: 'nada' }
  // Un reloj que va hacia atrás (cambio de hora a mano) no deja el parte esperando para siempre.
  if (pasado >= minimoMs || pasado < 0) return { accion: 'ya' }
  return { accion: 'esperar', ms: minimoMs - pasado }
}

function leerPrevio(user: string): { f: string; e: number } | null {
  try {
    const crudo = globalThis.localStorage?.getItem(clave(user))
    const v = crudo ? (JSON.parse(crudo) as { f?: unknown; e?: unknown }) : null
    return v && typeof v.f === 'string' && typeof v.e === 'number' ? { f: v.f, e: v.e } : null
  } catch {
    return null
  }
}

function guardarPrevio(user: string, f: string, e: number) {
  try {
    globalThis.localStorage?.setItem(clave(user), JSON.stringify({ f, e }))
  } catch {
    // Sin almacenamiento: como mucho se repetirá un parte igual (el servidor se queda con uno).
  }
}

function guardado(c: string, donde: Storage | undefined): boolean {
  try {
    return donde?.getItem(c) === 'ok'
  } catch {
    return false
  }
}

async function permiso(nombre: string): Promise<number | null> {
  try {
    const estado = await globalThis.navigator?.permissions?.query({ name: nombre as PermissionName })
    return estado?.state === 'granted' ? 1 : estado?.state === 'denied' ? 0 : null
  } catch {
    return null
  }
}

/** Mide el parte mirando la caché y el almacén de este móvil. Nada de red. */
export async function medirParte(user: string, playerUrl = '/'): Promise<Parte> {
  const nav = globalThis.navigator as (Navigator & { storage?: StorageManager }) | undefined
  const orientacion = (globalThis as { DeviceOrientationEvent?: { requestPermission?: unknown } })
    .DeviceOrientationEvent
  const [pack, app, pu, pcConsulta, ps] = await Promise.all([
    getStoredMissionPack(user).catch(() => null),
    verificarPaquetesDelJugador(playerUrl, { soloCopia: true }).catch(() => null),
    permiso('geolocation'),
    permiso('camera'),
    nav?.storage?.persisted ? nav.storage.persisted().then((v) => (v ? 1 : 0)).catch(() => null) : Promise.resolve(null),
  ])
  const resumen = getOfflineMapTileSummary()
  const nodos = pack?.payload?.stages
  // 30/12: el mapa de la ruta de antes no cuenta (se cambió en el panel y el de la nueva aún no ha bajado).
  const mapa = resumen?.firma_ruta && nodos?.length && resumen.firma_ruta !== firmaDeLaRuta(nodos) ? null : resumen
  const faltanPersonajes = app ? app.faltan.filter((r) => r.startsWith('/assets/avatares/')).length : null
  const faltanApp = app ? app.faltan.length - (faltanPersonajes ?? 0) : 0
  const pctMapa = !mapa
    ? 0
    : mapa.completo
      ? 100
      : mapa.requested > 0
        ? Math.min(99, Math.round((100 * mapa.saved) / mapa.requested))
        : 0
  return {
    v: typeof __SAGA_VERSION__ === 'string' ? __SAGA_VERSION__ : '',
    mr: String(pack?.mission_revision || '').slice(0, 16),
    a: !app || app.sinLista ? null : faltanApp === 0 ? 100 : Math.max(0, Math.min(99, Math.round((100 * (app.total - app.faltan.length)) / Math.max(1, app.total)))),
    m: pack?.payload?.stages?.length ? 100 : 0,
    t: pctMapa,
    z: mapa?.zooms?.length ? Math.max(...mapa.zooms) : null,
    mc: mapa?.completo ? 1 : 0,
    pj: faltanPersonajes,
    s: accesoHaCaducado() || perfilNoExiste() ? 0 : 1,
    pu,
    pc: guardado('saga:permiso:camara', globalThis.localStorage) ? 1 : pcConsulta,
    // Sin `requestPermission` (Android, escritorio) no hay permiso de movimiento que dar: vale.
    pm: typeof orientacion?.requestPermission !== 'function' ? 1 : guardado('saga:permiso:movimiento', globalThis.sessionStorage) ? 1 : null,
    ps,
    ...aperturaApuntada(),
  }
}

let enMarcha: Promise<unknown> = Promise.resolve()
/** El último jugador medido: a quien se refresca al volver a primer plano o al conceder un permiso. */
let ultimoUsuario: string | null = null

/** Mide y, si cambió, lo deja en la cola (sustituyendo al que esperase). Devuelve qué hizo. De una en una. */
export function anotarParte(
  user: string,
  opciones: { playerUrl?: string; ahora?: () => number; refrescar?: boolean } = {}
): Promise<Envio['accion']> {
  ultimoUsuario = user
  const esta = enMarcha.then(() => anotarUnaVez(user, opciones))
  enMarcha = esta.catch(() => undefined)
  return esta
}

async function anotarUnaVez(
  user: string,
  opciones: { playerUrl?: string; ahora?: () => number; refrescar?: boolean }
): Promise<Envio['accion']> {
  const ahora = opciones.ahora ?? Date.now
  const parte = await medirParte(user, opciones.playerUrl)
  const firma = firmaDelParte(parte)
  const decision = decidirEnvio(leerPrevio(user), firma, ahora(), MIN_ENTRE_PARTES_MS, opciones.refrescar)
  if (decision.accion === 'esperar') programarParte(user, decision.ms)
  if (decision.accion !== 'ya') return decision.accion
  // Sólo uno esperando en la cola: el que aún no ha salido se sustituye (el que está subiendo ahora se deja).
  await borrarColaOffline(
    user,
    (e) => e.type === TIPO_DEL_PARTE && (e.status === 'pending' || e.status === 'failed')
  ).catch(() => undefined)
  await encolar({
    user,
    type: TIPO_DEL_PARTE,
    source: TIPO_DEL_PARTE,
    payload: parte,
    sinDespertar: true,
  })
  guardarPrevio(user, firma, ahora())
  return 'ya'
}

const relojes = new Map<string, ReturnType<typeof setTimeout>>()
/** Jugadores con un refresco pedido en la medida que espera (se juntan como las medidas). */
const refrescos = new Set<string>()

/** Mide dentro de `ms` (las llamadas que lleguen antes se juntan en esa). `refrescar`: ver `REFRESCO_MS`. Nunca lanza. */
export function programarParte(user: string, ms = RETRASO_DE_MEDIDA_MS, refrescar = false): void {
  if (!user) return
  ultimoUsuario = user
  if (refrescar) refrescos.add(user)
  const previo = relojes.get(user)
  if (previo) clearTimeout(previo)
  relojes.set(
    user,
    setTimeout(() => {
      relojes.delete(user)
      const conRefresco = refrescos.delete(user)
      const ruta = typeof window !== 'undefined' ? window.location?.pathname || '/' : '/'
      void anotarParte(user, { playerUrl: ruta, refrescar: conRefresco }).catch(() => undefined)
    }, ms)
  )
}

// Volver a primer plano cuenta como abrir la app: refresco si el último parte tiene más de 3 h.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ultimoUsuario) programarParte(ultimoUsuario, RETRASO_DE_MEDIDA_MS, true)
  })
}

/** Algo cambió sin saber de quién (un permiso concedido): se vuelve a medir el último jugador. */
export function reprogramarParte(): void {
  if (ultimoUsuario) programarParte(ultimoUsuario)
}
