/**
 * El teclado propio de la pantalla de la clave: qué teclas lleva y cuándo basta.
 *
 * Lleva exactamente el alfabeto con el que el panel genera las claves (`admin/lib/generarClave.ts`: sin 0/O, 1/I/L, 5/S,
 * 2/Z, 6/9, 8/B ni U/V) y no puede escribir nada más. Una clave puesta a mano en el panel (admite cualquier clave de 10 o
 * más caracteres) puede llevar otras letras, minúsculas o signos: entonces el teclado propio no basta y se enseña el del
 * móvil. Un test comprueba que este alfabeto es el mismo que el del generador.
 */
export const ALFABETO_TECLADO = 'ACDEFGHJKMNPQRTWXY347'

/** Filas de teclas de letras y números (6 por fila: a 320 px de ancho caben con 48 px cada una). */
export const FILAS_DE_LETRAS: string[][] = [
  ['A', 'C', 'D', 'E', 'F', 'G'],
  ['H', 'J', 'K', 'M', 'N', 'P'],
  ['Q', 'R', 'T', 'W', 'X', 'Y'],
]
/** La última fila: tres números y las teclas de acción (borrar, pegar y cambiar al teclado del móvil). */
export const NUMEROS_ULTIMA_FILA = ['3', '4', '7']

export type ModoDeTeclado = 'propio' | 'movil'

/** ¿Lleva algún carácter que el teclado propio no puede escribir? (vacío: no). */
export function fueraDelAlfabeto(clave: string): boolean {
  for (const c of clave) if (!ALFABETO_TECLADO.includes(c)) return true
  return false
}

/** Añade una letra a la clave, sin pasar del máximo. */
export function anadirLetra(clave: string, letra: string, max: number): string {
  return [...clave].length >= max ? clave : clave + letra
}

/** Quita el último carácter (un carácter entero, aunque sean dos unidades de texto). */
export function quitarUltima(clave: string): string {
  return [...clave].slice(0, -1).join('')
}

/** El teclado con el que arranca: el del móvil si la clave ya lleva algo fuera del alfabeto; si no, la última elección. */
export function tecladoInicial(clave: string, eleccion: ModoDeTeclado | null): ModoDeTeclado {
  if (fueraDelAlfabeto(clave)) return 'movil'
  return eleccion ?? 'propio'
}

const CLAVE_ELECCION = 'saga:teclado-clave'

/** La última elección guardada, o null. Nunca lanza (modo privado, almacenamiento bloqueado). */
export function leerEleccionDeTeclado(almacen?: Pick<Storage, 'getItem'> | null): ModoDeTeclado | null {
  try {
    const a = almacen ?? window.localStorage
    const v = a.getItem(CLAVE_ELECCION)
    return v === 'propio' || v === 'movil' ? v : null
  } catch {
    return null
  }
}

/** Guarda la elección del usuario (sólo cuando la hace él). Nunca lanza. */
export function guardarEleccionDeTeclado(modo: ModoDeTeclado, almacen?: Pick<Storage, 'setItem'> | null): void {
  try {
    const a = almacen ?? window.localStorage
    a.setItem(CLAVE_ELECCION, modo)
  } catch {
    // sin almacenamiento: la elección vale para esta visita
  }
}
