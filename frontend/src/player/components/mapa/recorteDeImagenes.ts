/**
 * 2/12 (el organizador: «optimizar al máximo»): las imágenes de los nodos sin los bordes transparentes.
 *
 * Cada nodo se hornea en un lienzo mucho mayor que lo que dibuja (poste 216×360 con 116×247 de dibujo, moneda 3D 216×360 con
 * 114×113, moneda 2D 240×240 con 88×89, disco de suelo 327×327 con 155×155: el 60-85 % eran píxeles vacíos). MapLibre junta las
 * imágenes de cada tesela en un ATLAS y lo sube premultiplicando el alfa en la CPU: 10-15 MB por tesela, ~290 MB subidos en una
 * celebración, 1,6 s de CPU a ×4 en cada cambio 2D/3D. Con el vacío fuera el atlas pesa la mitad (3D) o una quinta parte (2D).
 *
 * Sin cambiar lo que se ve, ni una capa del estilo: sólo se quita lo que es alfa 0 y de modo que el ANCLA de la capa siga en el mismo
 * píxel de la imagen. `centro`: se recorta igual por los cuatro lados (el centro no se mueve). `abajo`: igual por los lados y sólo
 * por arriba (el centro del borde inferior no se mueve). Con la misma paridad de ancho y alto que el original, el desplazamiento es
 * entero y no hay remuestreo.
 */
export type Anclaje = 'centro' | 'abajo'
export type ImagenRgba = { width: number; height: number; data: Uint8Array | Uint8ClampedArray }

/** Píxeles de margen que se dejan alrededor del dibujo (el filtrado bilineal lee al vecino). */
export const MARGEN_PX = 2

export function recortarTransparente(imagen: ImagenRgba, ancla: Anclaje, margen = MARGEN_PX): ImagenRgba {
  const { width: ancho, height: alto, data } = imagen
  if (!(ancho > 0 && alto > 0) || data.length < ancho * alto * 4) return imagen
  let x0 = ancho
  let x1 = -1
  let y0 = alto
  let y1 = -1
  for (let y = 0; y < alto; y += 1) {
    const fila = y * ancho * 4
    for (let x = 0; x < ancho; x += 1) {
      if (data[fila + x * 4 + 3] !== 0) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < 0) return imagen // todo transparente: no se toca
  const lados = Math.max(0, Math.min(x0, ancho - 1 - x1) - margen)
  const arriba = ancla === 'centro' ? Math.max(0, Math.min(y0, alto - 1 - y1) - margen) : Math.max(0, y0 - margen)
  const abajo = ancla === 'centro' ? arriba : 0
  if (lados === 0 && arriba === 0 && abajo === 0) return imagen
  const w = ancho - 2 * lados
  const h = alto - arriba - abajo
  const salida = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y += 1) {
    const desde = ((y + arriba) * ancho + lados) * 4
    salida.set(data.subarray(desde, desde + w * 4), y * w * 4)
  }
  return { width: w, height: h, data: salida }
}
