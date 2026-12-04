/**
 * Cómo se reparte la clave en la pantalla de la clave de misión (largo variable: de 10 a 64 caracteres).
 *
 * - Hasta 19 caracteres: casillas con raya, siempre 10 como mínimo (el vacío se entiende solo) y una más que lo escrito
 *   (la del cursor), en filas de dos grupos de 5: 1 fila hasta 9 escritos, 2 filas desde 10.
 * - Con 20 o más: grupos de 5 en texto que baja de línea (una casilla de 15 px no se lee).
 */
export const MAX_EN_CASILLAS = 19
export const MIN_CASILLAS = 10
export const POR_GRUPO = 5

export function partir<T>(xs: T[], n: number): T[][] {
  const salida: T[][] = []
  for (let i = 0; i < xs.length; i += n) salida.push(xs.slice(i, i + n))
  return salida
}

export type Disposicion = {
  modo: 'casillas' | 'texto'
  /** Casillas que se pintan (0 en modo texto). */
  total: number
  /** Filas de casillas (en texto, filas mínimas de grupos: dependen del ancho). */
  filas: number
  /** Grupos de 5 que se pintan. */
  grupos: number
}

export function disposicion(escritos: number, acertada = false): Disposicion {
  if (escritos > MAX_EN_CASILLAS) return { modo: 'texto', total: 0, filas: 0, grupos: Math.ceil(escritos / POR_GRUPO) }
  const total = Math.max(MIN_CASILLAS, escritos + (acertada ? 0 : 1))
  return { modo: 'casillas', total, filas: Math.ceil(total / (2 * POR_GRUPO)), grupos: Math.ceil(total / POR_GRUPO) }
}
