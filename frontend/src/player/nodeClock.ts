import { olvidarPartidasEnMemoria, PREFIJO_PARTIDAS } from './minigames/core/partidasGuardadas'
import { limparRelojesQr } from './qrClock'
import { anclarAhora, olvidarAnclas, transcurrido } from './relojAnclado'

/**
 * Cronómetro de cada nodo, anclado al momento en que se abrió por primera vez.
 *
 * Antes lo llevaba la hoja de interacción en su propio estado y se ponía a cero
 * al cerrarla: cerrar el nodo y volver a abrirlo devolvía el contador atrás, así
 * que se podía parar el reloj a voluntad —mirar el reto, cerrar, pensarlo con
 * calma y volver a entrar— y sólo contaba el último intento. Eso es trampa.
 *
 * Ahora el instante de apertura vive en localStorage por jugador y nodo. El
 * tiempo se calcula siempre como "ahora menos ese instante", así que aguanta que
 * se cierre la hoja, que se cambie de pantalla y que se recargue la app.
 */

const PREFIJO = 'saga:nodo-abierto:'

/**
 * 14/11 (auditoría de partidas): la hora de apertura TAMBIÉN en memoria. Con el almacenamiento lleno o bloqueado `setItem`
 * fallaba, `leer` devolvía 0 y el nodo contaba 00:00 para siempre (y `arrancarReloj` volvía a encolar `node_opened` en
 * cada ejecución del efecto). Lo guardado en el móvil manda (sobrevive a recargar); esto solo es el respaldo.
 */
const abiertosEnMemoria = new Map<string, number>()

function clave(user: string, stageId: string) {
  return `${PREFIJO}${user}:${stageId}`
}

function leer(user: string, stageId: string): number {
  const enMemoria = abiertosEnMemoria.get(clave(user, stageId)) ?? 0
  if (typeof window === 'undefined') return enMemoria
  try {
    const valor = Number(window.localStorage.getItem(clave(user, stageId)))
    return Number.isFinite(valor) && valor > 0 ? valor : enMemoria
  } catch {
    return enMemoria
  }
}

/**
 * Marca que el nodo está abierto y devuelve el instante en que se abrió.
 * Si ya estaba marcado, respeta el original: el reloj no se reinicia.
 */
/** ¿Ya corre el reloj de este nodo? */
export function nodoAbierto(user: string, stageId: string): boolean {
  return leer(user, stageId) > 0
}

export function abrirNodo(user: string, stageId: string): number {
  const existente = leer(user, stageId)
  if (existente) return existente

  const ahora = Date.now()
  anclarAhora(clave(user, stageId))
  abiertosEnMemoria.set(clave(user, stageId), ahora)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(clave(user, stageId), String(ahora))
    } catch {
      // Si no hay almacenamiento, el cronómetro se comporta como antes.
    }
  }
  return ahora
}

/** Milisegundos desde que se abrió el nodo. 0 si todavía no se abrió. */
export function tiempoDelNodo(user: string, stageId: string): number {
  const inicio = leer(user, stageId)
  if (!inicio) return 0
  return transcurrido(clave(user, stageId), inicio)
}

/** Se llama al superar el nodo: su reloj ya no hace falta. */
export function cerrarNodo(user: string, stageId: string) {
  olvidarAnclas((k) => k === clave(user, stageId))
  abiertosEnMemoria.delete(clave(user, stageId))
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(clave(user, stageId))
  } catch {
    // Nada que hacer.
  }
}

const CLAVE_RESET = 'saga:nodo-reset-visto:'

/** La última marca `reset_at` que este móvil ya aplicó (0 = ninguna). */
export function ultimoResetVisto(user: string): number {
  try {
    return Number(window.localStorage.getItem(CLAVE_RESET + user)) || 0
  } catch {
    return 0
  }
}

/**
 * Aplica el reset que venga del panel de administración.
 *
 * Sin esto un jugador reseteado volvía al nodo 1 con el reloj de la partida
 * anterior todavía corriendo, y empezaba con minutos acumulados.
 *
 * Devuelve `true` sólo la primera vez que ve cada reset. Quien llama lo
 * necesita: un reset es la única vez que el servidor puede mandar un nivel MÁS
 * BAJO y tener razón, así que ese momento hay que distinguirlo de una respuesta
 * vieja o de un progreso sin sincronizar.
 */
export function aplicarResetDeRelojes(user: string, resetAt: number): boolean {
  if (typeof window === 'undefined') return false
  if (!resetAt || !Number.isFinite(resetAt)) return false

  try {
    const visto = Number(window.localStorage.getItem(CLAVE_RESET + user)) || 0
    if (resetAt <= visto) return false

    limpiarRelojes(user)
    // Los nodos de pegatina llevan su propio reloj, y tambien tiene que irse:
    // si no, un jugador reseteado vuelve al nodo 1 arrastrando los minutos que
    // llevaba buscando una pegatina en la partida anterior.
    limparRelojesQr(user)
    window.localStorage.setItem(CLAVE_RESET + user, String(resetAt))
    return true
  } catch {
    // Nada que hacer.
    return false
  }
}

/** Borra los relojes de todos los nodos: al resetear la partida. */
export function limpiarRelojes(user: string) {
  if (typeof window === 'undefined') return
  try {
    const prefijo = `${PREFIJO}${user}:`
    olvidarAnclas((k) => k.startsWith(prefijo))
    for (const k of [...abiertosEnMemoria.keys()]) if (k.startsWith(prefijo)) abiertosEnMemoria.delete(k)
    // Con los relojes, las partidas a medias guardadas por los minijuegos (fallos y penalización). 29/12: y el cofre y los juegos de grupo
    // (`saga-cofre:<jugador>:…`, `saga-grupo:<juego>:<jugador>:…`): sobrevivían al reinicio y el nodo se abría ya resuelto.
    const deJuegos = (k: string) => k.startsWith(`saga-cofre:${user}:`) || k.replace(/^saga-grupo:[^:]*:/, 'saga-grupo:').startsWith(`saga-grupo:${user}:`)
    const aBorrar = Object.keys(window.localStorage).filter(
      (k) => k.startsWith(prefijo) || k.startsWith(PREFIJO_PARTIDAS) || deJuegos(k)
    )
    aBorrar.forEach((k) => window.localStorage.removeItem(k))
    olvidarPartidasEnMemoria()
  } catch {
    // Nada que hacer.
  }
}
