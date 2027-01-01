import { notarFalloDePeticion, notarPerfilNoExiste, notarRespuesta } from '../player/offline/redEstado'
import { getCachedPublicConfig } from './offlinePublicConfig'
import { esConfigValida, esPartidaValida } from './formaDeDatos'
import type {
  FieldProofsPayload,
  FieldProofUploadResponse,
  PlayerGamePayload,
  PublicConfig,
  TeamStatusPayload,
} from '../types/player'

function withTimeoutSignal(timeoutMs: number) {
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs)

  return {
    signal: controller.signal,
    cleanup: () => window.clearTimeout(timeoutId),
  }
}

export type BuildInfoPayload = {
  status: 'ok' | 'error'
  version: string
  commit: string
  built_at?: string
}

export type AdvanceResponse = {
  /**
   * `behind` es el servidor diciendo "no he avanzado, voy por detrás de ti":
   * el móvil completó nodos sin cobertura y todavía no los ha sincronizado.
   * Antes esto llegaba como `ok` y el nodo se perdía sin que nadie se enterase.
   */
  status: 'ok' | 'fail' | 'behind'
  user: string
  /** Nivel real del servidor. Viene siempre, pase lo que pase. */
  level?: number
  /** Igual que `level`, en las respuestas `behind`. */
  server_level?: number
  /** Desde qué nodo dijo el móvil que avanzaba. Vuelve en las respuestas `behind`. */
  level_before?: number
  /** El servidor ya tenía este nodo hecho: no ha vuelto a avanzar. */
  duplicate?: boolean
  /** La misión ha terminado con este avance (lo usa la pantalla de éxito sin esperar a releer la partida). */
  finished?: boolean
  reason?: string
  requirement?: Record<string, unknown>
}

// En el monte hay tramos con una barra de cobertura: la conexión no falla, se
// queda colgada. Sin límite de tiempo el móvil espera lo que quiera el navegador
// (minutos) y el jugador se come la ruleta después de resolver el reto. Con
// límite, salta el respaldo local: avanza en el móvil y el progreso sube después.
async function postJson<T>(url: string, body: unknown, timeoutMs = 8000): Promise<T> {
  const timeout = withTimeoutSignal(timeoutMs)

  try {
    // 26/10: una foto binaria (Blob) va tal cual, con su tipo; todo lo demás, como JSON.
    const binario = typeof Blob !== 'undefined' && body instanceof Blob
    const res = await fetch(url, {
      method: 'POST',
      signal: timeout.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': binario ? (body as Blob).type || 'image/jpeg' : 'application/json',
      },
      body: binario ? (body as Blob) : JSON.stringify(body),
    })

    notarRespuesta(res.status)

    if (!res.ok) {
      const fallo = new Error(`Request failed: HTTP ${res.status}`) as Error & {
        status?: number
        detail?: string
      }
      // El numero hace falta arriba: un 403 es la sesion caducada y tiene
      // arreglo, y no se puede confundir con estar sin cobertura.
      fallo.status = res.status
      // Y el motivo, si lo dice: dos 409 distintos (personaje ocupado / pieza sin ganar) se tratan distinto.
      const cuerpo = (await res.json().catch(() => null)) as { detail?: unknown } | null
      if (cuerpo && typeof cuerpo.detail === 'string') fallo.detail = cuerpo.detail
      // 14/11: «unknown player» = el jugador ya no existe; no es un acceso caducado.
      if (res.status === 403 && fallo.detail === 'unknown player') notarPerfilNoExiste()
      throw fallo
    }

    return (await res.json()) as T
  } catch (error) {
    notarFalloDePeticion(error)
    throw error
  } finally {
    timeout.cleanup()
  }
}

/** La sesion del jugador ha caducado: el servidor rechaza, pero hay red. */
export function esSesionCaducada(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status
  return status === 401 || status === 403
}

export async function fetchBuildInfo(): Promise<BuildInfoPayload> {
  const timeout = withTimeoutSignal(2000)

  try {
    const res = await fetch(`/api/version?_=${Date.now()}`, {
      signal: timeout.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
    })

    if (!res.ok) {
      throw new Error(`Failed to load version: HTTP ${res.status}`)
    }

    // `await` (revisión 19/10): sin él el cuerpo se leía FUERA del límite de tiempo y con una barra se colgaba.
    return (await res.json()) as BuildInfoPayload
  } finally {
    timeout.cleanup()
  }
}

/**
 * 13/11: cuántos intentos seguidos de pedir la partida se cortaron por tiempo. Con 2G/3G el paquete (~214 KB) no cabe
 * en 15 s y, con el mismo tope en cada reintento, fallaba siempre y quien no tenía nada guardado no llegaba a entrar:
 * cada reintento espera más (15, 30, 45 y 60 s como mucho) y un éxito lo vuelve a poner a 15.
 */
let intentosCortadosSeguidos = 0

/**
 * 05/12: sin PIN, la cookie de sesión del jugador la deja la primera respuesta buena de `/api/game`. Al entrar en un
 * móvil nuevo (o con la cookie caducada) `/api/personaje` salía ANTES y daba 403: quien ya había elegido personaje en
 * otro móvil volvía a ver «Elige tu personaje». Esto se resuelve con la primera partida bajada de la red.
 */
let avisarSesionLista: () => void = () => undefined
const sesionLista = new Promise<void>((resolver) => {
  avisarSesionLista = resolver
})

export async function fetchPlayerGame(
  user: string,
  options: { offlinePack?: boolean; fotosPorUrl?: boolean; sinRedirigir?: boolean } = {}
): Promise<PlayerGamePayload> {
  const params = new URLSearchParams()
  if (options.offlinePack) params.set('offline_pack', 'true')
  // Le dice al servidor que este cliente sabe pedir las fotos por su URL, así
  // que no hace falta que se las meta dentro del JSON. Mientras no se pida,
  // el servidor las manda dentro como siempre: un móvil con la aplicación
  // vieja cacheada no puede quedarse sin ellas.
  if (options.fotosPorUrl) params.set('fotos_por_url', 'true')
  params.set('_', String(Date.now()))
  const suffix = `?${params.toString()}`
  // 15 s (revisión 19/10): ahora el límite cubre también el cuerpo, y la partida con su paquete pesa.
  const timeout = withTimeoutSignal(15_000 * (1 + Math.min(intentosCortadosSeguidos, 3)))

  try {
    const res = await fetch(`/api/game/${encodeURIComponent(user)}${suffix}`, {
      signal: timeout.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    })

    notarRespuesta(res.status)

    if (!res.ok) {
      // 14/11: el motivo del 403 (si lo dice). «player session required» es la sesión del PIN que no vale: se pide el
      // PIN SIEMPRE, sin depender de que la configuración pública ya esté en caché (en un enlace directo a /player/X
      // el 403 puede llegar antes que /api/config). «unknown player» no es sesión: el jugador ya no existe.
      const detalle =
        res.status === 403
          ? await res
              .json()
              .then((d) => String((d as { detail?: unknown } | null)?.detail ?? ''))
              .catch(() => '')
          : ''
      if (detalle === 'unknown player') notarPerfilNoExiste()
      // Fase 2 (auditoría 15/10): con PIN por jugador, una sesión que ya no vale manda a la portada a pedirlo.
      // Sólo si es el jugador de esta pantalla: refrescar el paquete de otro del mismo móvil no saca a nadie.
      // 13/11: `sinRedirigir` lo pide quien renueva el pase en mitad de un avance: navegar a la portada del PIN en ese
      // momento descargaba la página mientras se guardaba el nodo recién ganado. La portada se pide al refrescar.
      if (
        !options.sinRedirigir &&
        res.status === 403 &&
        detalle !== 'unknown player' &&
        (detalle === 'player session required' || getCachedPublicConfig()?.player_pins_required)
      ) {
        if (window.location.pathname === `/player/${encodeURIComponent(user)}`) {
          // `replace`, no `assign` (revisión 23/10): con `assign`, «atrás» desde el PIN volvía a /player/…, que
          // volvía a dar 403 y a mandar aquí: el botón de atrás quedaba atrapado en un bucle.
          window.location.replace(`/?pin=${encodeURIComponent(user)}`)
        }
      }
      throw Object.assign(new Error(`Failed to load player payload: HTTP ${res.status}`), {
        status: res.status,
        detail: detalle || undefined,
      })
    }

    // `await` (revisión 19/10): el cuerpo, dentro del límite (antes sólo contaban las cabeceras).
    const partida: unknown = await res.json()
    // 14/11: un 200 con otra forma de JSON es un error de red (sin `status`): no se guarda ni se pinta.
    if (!esPartidaValida(partida)) throw new Error('Failed to load player payload: unexpected shape')
    intentosCortadosSeguidos = 0
    avisarSesionLista()
    return partida
  } catch (error) {
    notarFalloDePeticion(error)
    if ((error as { name?: string } | null)?.name === 'AbortError') intentosCortadosSeguidos += 1
    throw error
  } finally {
    timeout.cleanup()
  }
}

/**
 * 31/12 (cargas): al abrir, la configuración la pedían la puerta de la misión, la portada, la ficha de entrada y la carga, una detrás de otra: hasta
 * cuatro viajes de red antes de ver nada. Ahora la de hace menos de 15 s vale para todas, con la hora a la que llegó (de ella sale el reloj de la misión).
 * `paraLaCarga`: cada carga estrena la suya; la segunda (cambio de jugador, «Prepararse», refresco) la vuelve a pedir.
 */
const CONFIG_DE_APERTURA_MS = 15_000
export interface ConfigConHora {
  config: PublicConfig
  recibidaEn: number
}
let deApertura: { en: number; pedida: Promise<ConfigConHora>; usada: boolean } | null = null

export function configDeApertura(paraLaCarga = false): Promise<ConfigConHora> {
  if (!deApertura || Math.abs(Date.now() - deApertura.en) > CONFIG_DE_APERTURA_MS || (paraLaCarga && deApertura.usada)) {
    const pedida = fetchPublicConfig().then((config) => ({ config, recibidaEn: Date.now() }))
    const esta = { en: Date.now(), pedida, usada: false }
    deApertura = esta
    pedida.catch(() => {
      if (deApertura === esta) deApertura = null
    })
  }
  if (paraLaCarga) deApertura.usada = true
  return deApertura.pedida
}

export async function fetchPublicConfig(): Promise<PublicConfig> {
  const timeout = withTimeoutSignal(7000)

  try {
    const res = await fetch(`/api/config?_=${Date.now()}`, {
      signal: timeout.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    })

    if (!res.ok) {
      throw new Error(`Failed to load config: HTTP ${res.status}`)
    }

    const config: unknown = await res.json()
    // 14/11: igual que la partida: un 200 que no es un objeto no vale como configuración.
    if (!esConfigValida(config)) throw new Error('Failed to load config: unexpected shape')
    return config
  } finally {
    timeout.cleanup()
  }
}

/**
 * Por qué no se pudo entrar (PIN o clave de misión). 11/11 (auditoría, «crítico»): todo lo que no era un 403 o un
 * 429 acababa como «PIN incorrecto» aunque el PIN estuviese bien (servidores caídos, clave de misión caducada, filtro de
 * origen), y sin límite de tiempo el botón se quedaba enviando con una barra de cobertura.
 *
 *  - `incorrecto`: el servidor dice que el PIN o la clave no son esos (403 «wrong …»). SÓLO esto es «incorrecto».
 *  - `demasiados`: 429; `esperaS` son los segundos que pide el servidor (si los dice).
 *  - `clave-de-mision`: 401, falta o caducó la clave de la misión.
 *  - `sin-red`: sin cobertura, tiempo agotado o servidor caído (5xx).
 *  - `rechazada`: cualquier otro rechazo (p. ej. el filtro de origen).
 */
export type MotivoDeEntrada = 'incorrecto' | 'demasiados' | 'clave-de-mision' | 'sin-red' | 'rechazada'
export class FalloDeEntrada extends Error {
  readonly motivo: MotivoDeEntrada
  readonly esperaS?: number
  constructor(motivo: MotivoDeEntrada, esperaS?: number) {
    super(motivo)
    this.motivo = motivo
    this.esperaS = esperaS
  }
}

/** «45 s» o «3 min»: lo que falta para volver a probar, tal como lo dice el servidor. */
export function textoDeEspera(segundos: number): string {
  return segundos < 90 ? `${Math.max(1, Math.round(segundos))} s` : `${Math.ceil(segundos / 60)} min`
}

export function motivoDeEntrada(status: number, detalle: string, retryAfter: string | null): FalloDeEntrada {
  if (status === 403 && /^wrong\b/i.test(detalle)) return new FalloDeEntrada('incorrecto')
  if (status === 429) {
    const s = Number(retryAfter) || Number(/retry in (\d+)s/.exec(detalle)?.[1])
    return new FalloDeEntrada('demasiados', s > 0 ? s : undefined)
  }
  if (status === 401) return new FalloDeEntrada('clave-de-mision')
  if (status >= 500) return new FalloDeEntrada('sin-red')
  return new FalloDeEntrada('rechazada')
}

async function pedirEntrada(url: string, cuerpo: unknown, esperaMs = 8000): Promise<void> {
  const timeout = withTimeoutSignal(esperaMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: timeout.signal,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    })
    if (res.ok) return
    const detalle = await res
      .json()
      .then((d) => String((d as { detail?: unknown })?.detail ?? ''))
      .catch(() => '')
    throw motivoDeEntrada(res.status, detalle, res.headers.get('Retry-After'))
  } catch (error) {
    // Sin red (TypeError) o tiempo agotado (AbortError): no es culpa de lo que se tecleó.
    throw error instanceof FalloDeEntrada ? error : new FalloDeEntrada('sin-red')
  } finally {
    timeout.cleanup()
  }
}

/** Entra como jugador con su PIN (fase 2). Al volver ok, el servidor ha dejado la cookie de sesión. */
export function entrarComoJugador(user: string, pin: string): Promise<void> {
  return pedirEntrada('/api/jugador/entrar', { user, pin })
}

/** Valida la contraseña de misión. Al volver ok, el servidor ha dejado la
 *  cookie `saga_mission`; basta con volver a pedir `/api/config`. */
/** Pide subir la cola de eventos ya (la hoja del nodo al arrancar el reloj de un reto, la clave de misión al abrir). */
export const EVENTO_SUBIR_COLA = 'saga:subir-cola'

// 2/12: 15 s y no 8: con poca cobertura la clave buena tardaba más que el corte y parecía un fallo (PBKDF2 en el servidor + red lenta).
export async function unlockMission(password: string): Promise<void> {
  await pedirEntrada('/api/mission/unlock', { password }, 15000)
  deApertura = null // la de antes decía que faltaba la clave
  // 23/11: con la misión abierta, lo que esperaba en la cola sube YA, no en el siguiente ciclo de 30 s.
  window.dispatchEvent(new CustomEvent(EVENTO_SUBIR_COLA))
}

export async function advancePlayer(
  user: string,
  code: string,
  time_spent_ms?: number,
  penalty_ms?: number,
  /** El código lo ha escrito el jugador a mano, no lo manda un minijuego. */
  manual?: boolean,
  /**
   * Desde qué nodo se avanza.
   *
   * Con cobertura mala una petición puede tardar más que el corte y el móvil la
   * vuelve a mandar aunque la primera sí llegase. Con este número el servidor
   * reconoce el eco y no avanza dos veces: sin él, el jugador se saltaba un
   * nodo entero.
   */
  level_before?: number,
  /**
   * Cómo vaciar la cola de nodos completados sin cobertura.
   *
   * Se inyecta desde arriba para no atar este módulo al almacén del jugador. Recibe el «behind» del servidor
   * (con su nivel: ver `reponerRecibos`).
   */
  vaciarCola?: (respuesta: AdvanceResponse) => Promise<unknown>,
  /**
   * Cómo se ganó el nodo (respuestas, rondas, GPS, QR). El servidor lo revisa
   * contra la configuración real y anota lo que no cuadre; nunca bloquea.
   */
  evidence?: Record<string, unknown>,
  /**
   * Cuándo ganó el jugador el reto (`Date.now()` del móvil). El servidor mide el tiempo del nodo hasta que le llega el
   * avance, y entre la victoria y la llegada hay espera (mala cobertura, subida de la cola, reintentos): engordaba el
   * tiempo observado. Con esto se manda `ms_desde_la_victoria` (medido en cada intento) y `client_sent_at_ms` (para
   * corregir el reloj del móvil de la hora de entrada de la evidencia). Móviles viejos: sin ellos, como siempre (15/11).
   */
  victoriaEn?: number
) {
  const crearCuerpo = () => ({
    user,
    code,
    time_spent_ms,
    penalty_ms,
    manual: Boolean(manual),
    level_before,
    evidence,
    ...(victoriaEn && victoriaEn > 0
      ? { ms_desde_la_victoria: Math.max(0, Date.now() - victoriaEn), client_sent_at_ms: Date.now() }
      : {}),
  })

  try {
    const respuesta = await postJson<AdvanceResponse>('/api/advance', crearCuerpo())

    /**
     * "Voy por detrás de ti": hay nodos hechos sin cobertura sin sincronizar.
     *
     * El servidor no puede avanzar sin ellos —no sabe por qué nodo va el
     * jugador—, así que se vacía la cola y se vuelve a intentar una vez. Si
     * después sigue por detrás, se devuelve tal cual y quien llame decide.
     */
    if (respuesta.status === 'behind' && vaciarCola) {
      await vaciarCola(respuesta).catch(() => undefined)
      return await postJson<AdvanceResponse>('/api/advance', crearCuerpo())
    }

    return respuesta
  } catch (error) {
    if (!esSesionCaducada(error)) throw error

    /**
     * La sesión caducada se renueva sola y se reintenta.
     *
     * El pase de jugador dura un rato y se entrega al pedir la partida. Si
     * caduca, el servidor rechaza el avance con un 403: el nodo NO se guarda,
     * el tiempo NO se anota, y la aplicación lo daba por bueno igual porque el
     * fallo caía en el mismo sitio que estar sin cobertura. El jugador veía
     * "nodo superado" y el marcador en 00:00, que es justo lo que pasaba.
     *
     * Pedir la partida vuelve a entregar el pase, así que se pide y se manda
     * otra vez. Sin que el jugador se entere.
     */
    // Sólo por el pase: sin fotos dentro.
    await fetchPlayerGame(user, { fotosPorUrl: true, sinRedirigir: true }).catch(() => undefined)
    return await postJson<AdvanceResponse>('/api/advance', crearCuerpo())
  }
}

export type HeartbeatResponse = {
  status: string
  user: string
  live_status?: Record<string, unknown>
  /** La tabla de equipo, si se pidió con `equipo: true`. */
  team?: TeamStatusPayload
  /** Huella de la misión (16/10): si no es la de la partida guardada, toca pedirla entera. */
  mission_revision?: string
  /** 24/11: revisión de lo que el panel ha tocado de este jugador; si cambia, toca releer su estado. */
  rev?: string
  /** 4/12: el organizador cerró la clasificación (individual y equipos). Sólo viaja cuando es cierto. */
  clasificacion_cerrada?: boolean
}

/**
 * Escucha larga de cambios del panel (24/11, ver backend/app/runtime/cambios_del_jugador.py): espera hasta ~55 s.
 * `{ rev }` si cambió, `{}` si no pasó nada (204), `{ reintentar_s }` con un 429. Lanza sin red o al abortar. No toca el
 * estado de la red (`notarFalloDePeticion`): cortarla al guardar el móvil no es «sin cobertura».
 */
export async function esperarCambios(
  user: string,
  desde: string,
  signal: AbortSignal
): Promise<{ rev?: string; reintentar_s?: number }> {
  const res = await fetch(`/api/jugador/cambios?user=${encodeURIComponent(user)}&desde=${encodeURIComponent(desde)}`, {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  if (res.status === 204) return {}
  if (res.status === 429) return { reintentar_s: Number(res.headers.get('Retry-After')) || 5 }
  if (!res.ok) throw new Error(`cambios HTTP ${res.status}`)
  const cuerpo = (await res.json()) as { rev?: unknown }
  return typeof cuerpo.rev === 'string' ? { rev: cuerpo.rev } : {}
}

/** Un gesto y/o un mensaje rápido para que lo vean los demás (5.59). Sólo claves de catálogo. */
/** El servidor rechaza una reacción a menos de 1,5 s de la anterior (REACCION_MIN_INTERVALO_S): ni se manda. */
export const MIN_ENTRE_REACCIONES_MS = 1500
let ultimaReaccionMs = 0
let reaccionEnVuelo = false

/**
 * 06/12 (datos por acción): pulsar mensajes o gestos en bucle mandaba una petición por pulsación (~1,4 KB con
 * cabeceras) que el servidor rechazaba con un 400. Ahora sale como mucho una cada 1,5 s y una sola a la vez; el resto
 * se ve igual en TU pantalla (eso no pasa por aquí) y se resuelve como `omitida`.
 */
export function enviarReaccion(args: { user: string; gesto?: string; mensaje?: string }) {
  const ahora = Date.now()
  if (reaccionEnVuelo || ahora - ultimaReaccionMs < MIN_ENTRE_REACCIONES_MS) {
    return Promise.resolve<{ status: string; id?: string }>({ status: 'omitida' })
  }
  ultimaReaccionMs = ahora
  reaccionEnVuelo = true
  return postJson<{ status: string; id?: string }>('/api/reaccion', args, 5000).finally(() => {
    reaccionEnVuelo = false
  })
}

export function sendHeartbeat(args: {
  user: string
  lat?: number
  lon?: number
  /**
   * Precisión del GPS en metros (`position.coords.accuracy`), si se conoce.
   *
   * El servidor la usa para las comprobaciones anti-trampas de velocidad y
   * cercanía al nodo (ver backend/app/runtime/anti_cheat.py): sin ella asume
   * un margen generoso, pero con ella un GPS ruidoso deja de parecer un salto
   * imposible.
   */
  accuracy?: number
  /** Hacia dónde mira el muñeco (grados, 0 = norte): los compañeros lo pintan orientado así. */
  heading?: number
  /** Este móvil no se está moviendo (`quietoParaLatido`): los compañeros no hacen andar a su muñeco con el baile del GPS. */
  quieto?: boolean
  gps_status?: string
  source?: string
  /**
   * Que el latido traiga de vuelta la tabla de equipo.
   *
   * Antes eran dos peticiones cada 5 segundos —«aquí estoy yo» y «dónde están
   * los demás»— cuando es la misma conversación: 1 440 por hora y por móvil,
   * tres cuartas partes de todo lo que recibía el servidor.
   */
  equipo?: boolean
  /** Lo último que recibió de la tabla de equipo (25/10): el servidor sólo contesta con lo que cambió desde ahí. */
  equipo_epoca?: string
  equipo_rev?: number
  /** 24/11: de cada perfil que cambió, sólo los campos que cambiaron (ver offline/equipoPorDiferencias.ts). */
  equipo_campos?: boolean
  /** Cada cuántos segundos late este móvil (15/11): el servidor marca «sin señal reciente» a 2,5 latidos. */
  intervalo_s?: number
  /** 06/12: avances de nodo sin subir en este móvil (el panel lo enseña antes de cerrar la clasificación). */
  por_subir?: number
}) {
  // Se manda cada 5 s: más de 5 s esperando sólo sirve para encadenar latidos
  // colgados. Si se pierde uno, el siguiente lleva la posición buena igual.
  return postJson<HeartbeatResponse>('/api/heartbeat', args, 5000)
}

/** El jugador elige su personaje del mapa. Falla (lanza) sin cobertura: quien llama reintenta. */
/** 409 = otro jugador ya tiene ese personaje (el error lleva `status`). */
export function elegirPersonaje(
  user: string,
  avatar: string | { character: string; parts?: Record<string, string | number> }
) {
  const config = typeof avatar === 'string' ? { character: avatar } : avatar
  return postJson<{ status: string; character: string }>(
    '/api/personaje',
    { user, character: config.character, avatar: config },
    6000
  )
}

/** Espera la sesión (ver `sesionLista`) como mucho `ms`; true si llegó. */
async function esperarSesion(ms: number): Promise<boolean> {
  let espera = 0
  const llego = await Promise.race([
    sesionLista.then(() => true),
    new Promise<boolean>((resolver) => {
      espera = window.setTimeout(() => resolver(false), ms)
    }),
  ])
  window.clearTimeout(espera)
  return llego
}

/** Lo mío y lo que ya tienen los demás, para el selector. Corto: se espera antes de la carga. */
export async function fetchEstadoPersonaje(user: string, timeoutMs = 2500): Promise<unknown> {
  for (let intento = 0; ; intento += 1) {
    const timeout = withTimeoutSignal(timeoutMs)
    let sinSesion = false
    try {
      const res = await fetch(`/api/personaje/${encodeURIComponent(user)}`, {
        signal: timeout.signal,
        headers: { Accept: 'application/json' },
      })
      sinSesion = res.status === 403
      if (!res.ok) throw new Error(`Failed to load character state: HTTP ${res.status}`)
      return await res.json()
    } catch (error) {
      // Sin sesión aún (ver `sesionLista`): UNA vez más en cuanto llegue la partida, dentro del mismo plazo.
      if (!sinSesion || intento > 0 || !(await esperarSesion(timeoutMs))) throw error
    } finally {
      timeout.cleanup()
    }
  }
}

export async function fetchFieldProofs(user: string): Promise<FieldProofsPayload> {
  const timeout = withTimeoutSignal(3000)

  try {
    const res = await fetch(`/api/field-proofs?user=${encodeURIComponent(user)}`, {
      signal: timeout.signal,
      headers: {
        Accept: 'application/json',
      },
    })

    if (!res.ok) {
      // 13/11: el motivo del servidor, para distinguir «tu sesión ya no vale» de un filtro de origen o un WAF.
      const cuerpo = (await res.json().catch(() => null)) as { detail?: unknown } | null
      throw Object.assign(new Error(`Failed to load field proofs: HTTP ${res.status}`), {
        status: res.status,
        detail: typeof cuerpo?.detail === 'string' ? cuerpo.detail : undefined,
      })
    }

    return (await res.json()) as FieldProofsPayload
  } finally {
    timeout.cleanup()
  }
}

/**
 * Una foto de móvil son cientos de KB: con una barra de cobertura no sube en
 * los 8 s que valen para un avance, se cortaba siempre y acababa en la cola.
 */
export const TIEMPO_SUBIDA_FOTO_MS = 45_000

export function uploadFieldProof(args: {
  user: string
  image_data_url: string
  /** Sin GPS: se omite y el servidor usa la última posición en vivo. */
  lat?: number
  lon?: number
  note?: string
  stage_id?: string
  stage_title?: string
  /**
   * Id de la foto en el móvil. Si esta subida llega pero se pierde la
   * respuesta, la de la cola manda el mismo y el servidor no la duplica.
   */
  client_proof_id?: string
}) {
  return uploadFieldProofEnDosPasos(args)
}

/**
 * 26/10: sube la LIGERA como imagen binaria (150-250 KB) y deja la original apuntada para subirla después con buena
 * red (offline/fotoEnDosPasos.ts). Si no se puede preparar (sin canvas, foto ya pequeña... o sin id de cliente), va por
 * el camino de siempre: JSON con base64.
 */
async function uploadFieldProofEnDosPasos(args: Parameters<typeof uploadFieldProof>[0]) {
  const { prepararSubidaBinaria, guardarOriginalPendiente, subirOriginalesPendientes } = await import(
    '../player/offline/fotoEnDosPasos'
  )
  const binaria = await prepararSubidaBinaria(args).catch(() => null)
  if (!binaria) return postJson<FieldProofUploadResponse>('/api/field-proofs', args, TIEMPO_SUBIDA_FOTO_MS)
  const respuesta = await postJson<FieldProofUploadResponse>(binaria.url, binaria.blob, binaria.tiempoMs)
  if (binaria.ligera && args.client_proof_id && respuesta.proof?.es_original !== true) {
    // La ligera ya está en el servidor: la original queda en el móvil esperando buena red. Si no se puede apuntar
    // (cuota), la foto sigue ahí, sólo que sin la original.
    await guardarOriginalPendiente(args.user, args.client_proof_id, args.image_data_url).catch(() => {})
    void subirOriginalesPendientes(args.user).catch(() => {})
  }
  return respuesta
}

export async function deleteFieldProof(
  user: string,
  proofId: string
): Promise<{ status: 'ok'; id: string }> {
  const res = await fetch(
    `/api/field-proofs/${encodeURIComponent(proofId)}?user=${encodeURIComponent(user)}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
      },
    }
  )

  if (!res.ok) {
    throw new Error(`Failed to delete field proof: HTTP ${res.status}`)
  }

  return res.json() as Promise<{ status: 'ok'; id: string }>
}
