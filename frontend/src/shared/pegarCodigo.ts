/**
 * Pegar un código (clave de la misión, código de respaldo): lo que llega del portapapeles o de un enlace trae a menudo
 * espacios o un salto de línea al final, comillas, guiones largos que el móvil ha «mejorado», caracteres invisibles o
 * todo el mensaje en el que venía («La clave es X»). Aquí se deja en lo que hay que mandar al servidor.
 *
 * Lo que NO se toca: mayúsculas y minúsculas (el servidor las distingue) y los espacios de dentro de una sola línea
 * (una clave puede llevarlos; se colapsan a uno).
 */

/** Largo máximo que acepta el campo. El panel pide 10 como poco y no pone tope: 64 cubre cualquier clave razonable. */
export const MAX_CLAVE = 64
/** Lo mínimo que deja guardar el panel (MIN_CLAVE_DE_MISION en el servidor). Sólo sirve para explicar un fallo. */
export const MIN_CLAVE = 10

const INVISIBLES = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\u00ad]/g
const GUIONES = /[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/g
const COMILLAS_INI = /^[\s"'`\u201c\u201d\u201e\u2018\u2019\u00ab\u00bb\u2039\u203a<>[\]()]+/
const COMILLAS_FIN = /[\s"'`\u201c\u201d\u201e\u2018\u2019\u00ab\u00bb\u2039\u203a<>[\]()]+$/
/** «Clave: X», «clave = X», «La clave es X», «A clave é X», «Código de la misión: X». Sin «:», «=» ni «es/é» no se toca. */
const ETIQUETA =
  /^\s*(?:(?:la|el|tu|a|o|teu|o teu|a t[uú]a)\s+)?(?:clave|c[oó]digo|contrase[ñn]a|password|code|key)(?:\s+d[eao](?:\s+l[ao])?\s+misi[oó]n)?(?:\s*[:=]|\s+(?:es|é)\s*:?)\s*/i

/** Lo que llega, listo para mandar. No recorta el largo (quien llama decide si es demasiado). */
export function normalizarCodigo(texto: unknown): string {
  const limpio = String(texto ?? '')
    .normalize('NFKC')
    .replace(INVISIBLES, '')
    .replace(GUIONES, '-')
  const lineas = limpio
    .split(/[\r\n\u2028\u2029]+/)
    .map((l) => l.replace(/[\t\u00a0 ]+/g, ' ').trim())
    .filter(Boolean)
  if (!lineas.length) return ''
  // Un mensaje de varias líneas: la que lleva «clave:…»; si no, la primera.
  const linea = lineas.length > 1 ? (lineas.find((l) => ETIQUETA.test(l)) ?? lineas[0]) : lineas[0]
  const conEtiqueta = ETIQUETA.test(linea)
  let codigo = linea.replace(ETIQUETA, '').replace(COMILLAS_INI, '').replace(COMILLAS_FIN, '')
  // El punto de la frase («La clave es X.») sólo se quita si venía en una frase.
  if (conEtiqueta) codigo = codigo.replace(/[.,;]+$/, '')
  return codigo.replace(/ {2,}/g, ' ').replace(/ ?- ?/g, '-').trim()
}

/** Pegar o abrir un enlace: normalizado y recortado al máximo del campo. */
export function limpiarCodigoPegado(texto: unknown, max: number): string {
  return normalizarCodigo(texto).slice(0, Math.max(0, max))
}

/** Mientras se teclea no se recorta ni se juntan espacios (se escribe una palabra y luego otra): sólo lo invisible y los guiones largos. */
export function normalizarTecleado(texto: string): string {
  const limpio = texto.normalize('NFKC').replace(INVISIBLES, '').replace(GUIONES, '-')
  return limpio === texto ? texto : limpio
}

/** Lo que se prueba, por orden: la clave tal cual y, si lleva espacios dentro, sin ellos (un código copiado por grupos). */
export function variantesDeClave(codigo: string): string[] {
  const sinEspacios = codigo.replace(/\s+/g, '')
  return sinEspacios && sinEspacios !== codigo ? [codigo, sinEspacios] : [codigo]
}

/** La clave de un enlace de invitación: `#clave=…` (no viaja al servidor) o `?clave=…`. '' si no hay. */
export function codigoDeEnlace(hash: string, search: string): string {
  const leer = (s: string): string => {
    try {
      const p = new URLSearchParams(s.replace(/^[#?]/, ''))
      return p.get('clave') ?? p.get('codigo') ?? p.get('code') ?? ''
    } catch {
      return ''
    }
  }
  return limpiarCodigoPegado(leer(hash) || leer(search), MAX_CLAVE)
}

/** La dirección sin la clave (no se queda en el historial ni se comparte sin querer). Igual si no había. */
export function direccionSinCodigo(pathname: string, search: string, hash: string): string {
  const quitar = (s: string, marca: '?' | '#'): string => {
    const p = new URLSearchParams(s.replace(/^[#?]/, ''))
    for (const k of ['clave', 'codigo', 'code']) p.delete(k)
    const resto = p.toString()
    return resto ? `${marca}${resto}` : ''
  }
  return `${pathname}${quitar(search, '?')}${quitar(hash, '#')}`
}

export type PistaDeFallo = 'corto' | 'espacios' | 'minusculas' | 'ambiguos' | 'general'

/** Por qué puede ser que el servidor diga «incorrecta»: lo más concreto que se sabe sin conocer la clave. */
export function pistaDeClaveIncorrecta(codigo: string): PistaDeFallo {
  if (codigo.length < MIN_CLAVE) return 'corto'
  if (codigo.includes(' ')) return 'espacios'
  if (/[a-z]/.test(codigo) && !/[A-Z]/.test(codigo)) return 'minusculas'
  if (/[0O1Il]/.test(codigo)) return 'ambiguos'
  return 'general'
}

/**
 * El botón «Pegar»: lee el portapapeles si el navegador deja. Devuelve '' si no hay permiso, no existe la API o no
 * había nada: entonces quien llama enfoca el campo y dice «Mantén pulsado para pegar» (la pulsación larga sí funciona).
 */
export async function leerCodigoDelPortapapeles(max: number): Promise<string> {
  try {
    const portapapeles = globalThis.navigator?.clipboard
    if (!portapapeles || typeof portapapeles.readText !== 'function') return ''
    return limpiarCodigoPegado(await portapapeles.readText(), max)
  } catch {
    return ''
  }
}
