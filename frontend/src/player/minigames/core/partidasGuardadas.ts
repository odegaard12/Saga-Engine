/**
 * Un `Map` de partidas por nodo que sobrevive a recargar la página.
 *
 * Los juegos guardaban fallos y penalización en un `Map` del módulo: aguantaba
 * cerrar y reabrir la hoja, pero no recargar. Recargar a mitad devolvía la
 * penalización a cero y el nodo salía «perfecto» (revisión 30/10, probado en
 * Trampa, Cuenta las señales y Eco rítmico). Ahora cada `set` se copia en
 * localStorage; `limpiarRelojes` (reinicio de la partida) borra estas claves
 * junto con las de los relojes.
 */
export const PREFIJO_PARTIDAS = 'saga:partida:'

/**
 * 27/11: las copias en memoria de TODOS los juegos. `limpiarRelojes` (reinicio de la partida) borraba localStorage
 * pero no esto: sin recargar, el nodo a medias volvía con los fallos de la partida anterior.
 */
const memorias = new Set<Map<string, unknown>>()

export function olvidarPartidasEnMemoria(): void {
  memorias.forEach((memoria) => memoria.clear())
}

/**
 * 28/11: el jugador va en la clave (`saga:partida:<juego>:<jugador>:<nodo>`). Sin él, en un móvil compartido el segundo
 * jugador heredaba los fallos, la penalización o el tablero del primero en el mismo nodo. Lo fija la hoja del nodo
 * (InteractionSheet) antes de montar el juego.
 */
let jugador = ''

export function fijarJugadorDePartidas(usuario: string): void {
  jugador = String(usuario || '')
}

/**
 * 14/11: borra TODAS las partidas de minijuego a medias guardadas en el móvil (fallos y penalización). Es la salida
 * cuando un dato guardado hace fallar el juego una y otra vez. No toca los relojes de los nodos, la cola de avances,
 * la mochila ni el paquete de la misión: nada de lo que cuenta para el progreso. Devuelve cuántas borró.
 */
export function borrarPartidasGuardadas(): number {
  try {
    const claves: string[] = []
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const clave = window.localStorage.key(i)
      if (clave && clave.startsWith(PREFIJO_PARTIDAS)) claves.push(clave)
    }
    claves.forEach((clave) => window.localStorage.removeItem(clave))
    olvidarPartidasEnMemoria()
    return claves.length
  } catch {
    return 0
  }
}

export function partidasGuardadas<T>(juego: string) {
  const memoria = new Map<string, T>()
  memorias.add(memoria as Map<string, unknown>)
  const clave = (nodo: string) => `${PREFIJO_PARTIDAS}${juego}:${jugador ? `${jugador}:` : ''}${nodo}`
  return {
    get(nodo: string): T | undefined {
      const k = clave(nodo)
      if (memoria.has(k)) return memoria.get(k)
      try {
        const texto = window.localStorage.getItem(k)
        if (!texto) return undefined
        const valor = JSON.parse(texto) as T
        memoria.set(k, valor)
        return valor
      } catch {
        return undefined
      }
    },
    has(nodo: string): boolean {
      return this.get(nodo) !== undefined
    },
    set(nodo: string, valor: T) {
      memoria.set(clave(nodo), valor)
      try {
        window.localStorage.setItem(clave(nodo), JSON.stringify(valor))
      } catch {
        // Sin almacenamiento (modo privado lleno): queda en memoria, como antes.
      }
    },
    delete(nodo: string) {
      memoria.delete(clave(nodo))
      try {
        window.localStorage.removeItem(clave(nodo))
      } catch {
        // idem
      }
    },
  }
}
