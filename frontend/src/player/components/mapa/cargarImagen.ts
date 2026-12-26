/** Una miniatura del mapa: si falla (mala cobertura), se vuelve a pedir al volver la red en vez de quedarse el marco gris. */
export function cargarImagen(url: string, alLlegar: (imagen: HTMLImageElement) => void): void {
  const imagen = new Image()
  imagen.crossOrigin = 'anonymous'
  imagen.onload = () => alLlegar(imagen)
  imagen.onerror = () => window.addEventListener('saga:red-ok', () => cargarImagen(url, alLlegar), { once: true })
  imagen.src = url
}
