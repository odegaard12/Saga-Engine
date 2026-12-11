/**
 * Abrir la PWA instalada entra directo en tu perfil (14/11, decisión del organizador).
 *
 * Antes la app instalada arrancaba siempre en la lista de nombres: había que volver a elegirse y, sin PINs, un niño
 * podía tocar el nombre de otro. `saga_remembered_player` se escribía al entrar en una ruta de jugador y nadie lo
 * leía. Ahora, en la portada, si hay un jugador recordado Y el servidor dice que este móvil tiene sesión válida como
 * él, se abre su partida sin pasar por la lista (no se llega a pintar ningún nombre). Sin sesión, sin red y sin datos
 * guardados, o con `?pin=` / `?cambiar` en la dirección, todo sigue como antes. «Cambiar de jugador» (Herramientas) y
 * «No soy yo» (esta portada) olvidan al recordado.
 *
 * Sin React ni red propia al cargarse: se prueba en Node (tests/js/decisiones_14_11.cjs).
 */

export const CLAVE_JUGADOR_RECORDADO = 'saga_remembered_player'

export function leerJugadorRecordado(): string | null {
  try {
    const valor = String(window.localStorage.getItem(CLAVE_JUGADOR_RECORDADO) || '').trim()
    return valor || null
  } catch {
    return null
  }
}

// Tras olvidarlo, nada lo vuelve a escribir hasta recargar la página: al repintar, `getPlayerNameFromLocation` lo
// reescribía antes de que la navegación terminara y «Cambiar de jugador» volvía al mismo (14/11).
let olvidado = false
// 05/12 (batería): `getPlayerNameFromLocation` se llama en cada render de PlayerApp: era una escritura a disco por render
// (35/min parado, 117/min andando, medido). El mismo nombre ya está escrito: no se repite.
let escrito = ''

export function recordarJugador(id: string): void {
  if (olvidado || id === escrito) return
  escrito = id
  try {
    window.localStorage.setItem(CLAVE_JUGADOR_RECORDADO, id)
  } catch {
    /* sin almacenamiento tampoco pasa nada */
  }
}

export function olvidarJugadorRecordado(): void {
  olvidado = true
  try {
    window.localStorage.removeItem(CLAVE_JUGADOR_RECORDADO)
  } catch {
    /* sin almacenamiento tampoco pasa nada */
  }
}

/** ¿Se intenta entrar directo? Sólo en la portada, con alguien recordado y sin PIN ni «cambiar» en la dirección. */
export function entradaDirectaPosible(pathname: string, search: string, recordado: string | null): boolean {
  if (!recordado) return false
  if (pathname !== '/' && pathname !== '/player' && pathname !== '/player/') return false
  const params = new URLSearchParams(search)
  return !params.has('pin') && !params.has('cambiar')
}

export type EstadoDeSesion = 'valida' | 'invalida' | 'sin-red'

/**
 * 23/11: la pregunta de la sesión sale ya desde `index.html` (script de la cabecera), en paralelo a la descarga del código:
 * cuando la portada la necesita, la respuesta suele estar hecha (un viaje de red menos antes de la bienvenida). Se gasta una vez.
 */
export function sesionAdelantada(user: string): Promise<EstadoDeSesion> | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { __sagaSesion?: Promise<EstadoDeSesion>; __sagaSesionUser?: string }
  if (w.__sagaSesionUser !== user) return null
  const previa = w.__sagaSesion
  w.__sagaSesion = undefined
  return previa ?? null
}

/** Pregunta al servidor si este móvil tiene sesión como `user`. 200 sí; 401/403/404 no; lo demás (sin red, 5xx, tiempo) = sin red. */
export async function comprobarSesionDelJugador(
  user: string,
  esperaMs = 1500,
  buscar: typeof fetch = (...args) => fetch(...args),
  adelantada: Promise<EstadoDeSesion> | null = sesionAdelantada(user)
): Promise<EstadoDeSesion> {
  if (adelantada) {
    let reloj: ReturnType<typeof setTimeout> | undefined
    const tope = new Promise<EstadoDeSesion>((resolver) => {
      reloj = setTimeout(() => resolver('sin-red'), esperaMs)
    })
    return Promise.race([adelantada, tope]).finally(() => clearTimeout(reloj))
  }
  const control = new AbortController()
  const reloj = setTimeout(() => control.abort(), esperaMs)
  try {
    const res = await buscar(`/api/jugador/sesion?user=${encodeURIComponent(user)}`, {
      signal: control.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (res.ok) return 'valida'
    if (res.status === 401 || res.status === 403 || res.status === 404) return 'invalida'
    return 'sin-red'
  } catch {
    return 'sin-red'
  } finally {
    clearTimeout(reloj)
  }
}

async function leerPaqueteGuardado(id: string): Promise<unknown> {
  // Dinámico: la portada no carga el almacén de la misión salvo cuando hace falta (sin red).
  const { getStoredMissionPack } = await import('../player/offline/missionPack')
  return getStoredMissionPack(id)
}

/**
 * 11/12: lo que se espera, como mucho, a que IndexedDB devuelva el paquete guardado. Eran 2 s: en un móvil flojo, justo al abrir
 * (con el código aún descargándose y analizándose) la lectura tardaba más, se daba por «sin datos» y SIN RED salía la lista de
 * jugadores en vez de la partida («reabrir sin red se queda atascado»). Leer una base local no se cuelga: esperar de más sólo
 * cuesta en el caso raro de sin red y sin paquete, que no podría jugar de todos modos.
 */
export const ESPERA_DEL_PAQUETE_MS = 8000

/**
 * ¿Este móvil tiene la partida de `id` guardada para jugar sin red? Mira de verdad el paquete de misión en IndexedDB
 * (14/11: antes miraba un «vault» de localStorage que nadie rellenaba y siempre decía que no: la app instalada, sin red,
 * enseñaba la lista de todos los jugadores). Con tope de tiempo y sin lanzar: ante la duda, no.
 */
export async function tieneDatosSinRed(
  id: string,
  leer: (id: string) => Promise<unknown> = leerPaqueteGuardado,
  esperaMs = ESPERA_DEL_PAQUETE_MS
): Promise<boolean> {
  let reloj: ReturnType<typeof setTimeout> | undefined
  try {
    const tope = new Promise<null>((resolve) => {
      reloj = setTimeout(() => resolve(null), esperaMs)
    })
    return Boolean(await Promise.race([leer(id), tope]))
  } catch {
    return false
  } finally {
    clearTimeout(reloj)
  }
}

/** Entrar directo si hay sesión válida; sin red, sólo si el móvil ya trae la partida de este jugador. */
export function decidirEntrada(estado: EstadoDeSesion, datosSinRed: boolean): 'entrar' | 'lista' {
  return estado === 'valida' || (estado === 'sin-red' && datosSinRed) ? 'entrar' : 'lista'
}
