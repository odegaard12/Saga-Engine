/**
 * Pegar un código (clave de la misión, código de respaldo): lo que llega del portapapeles trae a menudo espacios o un
 * salto de línea al final (copiado de un mensaje). Se limpian los bordes y los saltos; los espacios de dentro se quedan
 * (una clave puede llevarlos).
 */
export function limpiarCodigoPegado(texto: unknown, max: number): string {
  return String(texto ?? '')
    .replace(/[\r\n\t\u00a0\u200b\ufeff]+/g, ' ')
    .trim()
    .replace(/ {2,}/g, ' ')
    .slice(0, Math.max(0, max))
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
