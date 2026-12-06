/**
 * 06/12 (datos por acción): pulsar varias veces lo mismo no puede pedir lo mismo varias veces.
 *
 * `unaALaVez(clave, hacer, frescoMs)`:
 *  - si ya hay una petición de esa clave en vuelo, todos los que llegan comparten la misma (una sola a la vez);
 *  - si la última terminó hace menos de `frescoMs`, se devuelve lo que dio (ni se pide);
 *  - si falló, también se recuerda el fallo `frescoMs` (sin red, pulsar en bucle no despierta la radio cada vez).
 *
 * Es un cierre pequeño y sin red propia: quien lo usa conserva sus límites de tiempo y su copia guardada.
 */

type Anotada<T> = { hasta: number; promesa: Promise<T> }

const anotadas = new Map<string, Anotada<unknown>>()

export function unaALaVez<T>(clave: string, hacer: () => Promise<T>, frescoMs: number, ahora: () => number = Date.now): Promise<T> {
  const previa = anotadas.get(clave) as Anotada<T> | undefined
  if (previa && (previa.hasta === 0 || ahora() < previa.hasta)) return previa.promesa
  const entrada: Anotada<T> = { hasta: 0, promesa: undefined as unknown as Promise<T> }
  entrada.promesa = (async () => {
    try {
      return await hacer()
    } finally {
      entrada.hasta = ahora() + frescoMs
    }
  })()
  anotadas.set(clave, entrada as Anotada<unknown>)
  return entrada.promesa
}

/** Olvida lo anotado (de una clave, o de todo): para cuando algo cambia de verdad (compra, cambio del panel…). */
export function olvidarUnaALaVez(clave?: string): void {
  if (clave === undefined) anotadas.clear()
  else anotadas.delete(clave)
}
