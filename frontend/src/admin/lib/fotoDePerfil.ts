/**
 * 7/12: la foto de perfil de un jugador tal como la devuelve el panel: la URL cacheable `/api/admin/foto/<id>?v=…`
 * (vista ligera) o la imagen raster incrustada. Nunca SVG ni otra cosa: lo demás se ignora y se pintan las iniciales.
 */
export function fotoDePerfil(valor: unknown): string {
  const texto = String(valor ?? '').trim()
  if (/^\/api\/admin\/foto\/[^/\s][^\s]*$/.test(texto) && texto.length < 400) return texto
  return /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(texto) ? texto : ''
}
