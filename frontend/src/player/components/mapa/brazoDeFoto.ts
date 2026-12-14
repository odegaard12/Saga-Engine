/**
 * 14/12 (el organizador, iPhone: «la foto está debajo de mi personaje, tiene que estar puesta al lado; nunca pueden solaparse»): la foto de
 * campo es una chincheta CON BRAZO. La PUNTA sigue exactamente en la coordenada del disparo (ancla `center` + desplazamiento que escala con el
 * icono: deriva 0 a cualquier zoom, giro e inclinación, y no sigue a ningún jugador) y la TARJETA se separa de ella por un tallo fino, hacia una
 * de 8 direcciones DE PANTALLA. El icono lleva el brazo horneado (una imagen por dirección, `dibujarFoto`), así que el brazo y la tarjeta se
 * mueven con la punta como una sola pieza.
 *
 * Qué dirección: la que deja la tarjeta sin tapar retratos, cuerpos 3D ni otras tarjetas VISIBLES (`elegirBrazos`, píxeles de pantalla). Sólo
 * depende de dónde caen las cosas en ESTA vista, no del rumbo del jugador; con histéresis: la que ya tiene se conserva mientras no toque nada.
 * Lo que 6.12.51 quitó (la tarjeta desplazada en suelo según el zoom, que «se movía con el jugador») no vuelve: lo que cambia es QUÉ imagen
 * lleva la punta, nunca dónde está la punta.
 */

/** Distancia punta -> centro de la tarjeta, en px de la imagen (a tamaño 1): más que el retrato más grande + media tarjeta + aire. */
export const BRAZO_FOTO_PX = 100
/** Lado de la tarjeta dibujada y relleno de sombra, px de la imagen. */
export const LADO_FOTO_PX = 48
export const RELLENO_FOTO_PX = 8
/** Radio del punto de la punta (px de la imagen). */
export const RADIO_PUNTA_PX = 5

/** Las 8 direcciones de pantalla (x a la derecha, y abajo), por orden de preferencia en un empate: este, oeste, diagonales de arriba, de abajo, norte, sur. */
const D = Math.SQRT1_2
export const DIRECCIONES_FOTO: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [D, -D],
  [-D, -D],
  [D, D],
  [-D, D],
  [0, -1],
  [0, 1],
]

/** La caja de la imagen de la dirección `d`, en px con el origen en la PUNTA, y el desplazamiento que deja la punta en la coordenada. */
export function cajaDeFoto(d: number): { x0: number; y0: number; x1: number; y1: number; ancho: number; alto: number; centro: [number, number] } {
  const [ux, uy] = DIRECCIONES_FOTO[d]
  const cx = ux * BRAZO_FOTO_PX
  const cy = uy * BRAZO_FOTO_PX
  const m = LADO_FOTO_PX / 2 + RELLENO_FOTO_PX
  const p = RADIO_PUNTA_PX + RELLENO_FOTO_PX
  const x0 = Math.floor(Math.min(-p, cx - m))
  const y0 = Math.floor(Math.min(-p, cy - m))
  const x1 = Math.ceil(Math.max(p, cx + m))
  const y1 = Math.ceil(Math.max(p, cy + m))
  return { x0, y0, x1, y1, ancho: x1 - x0, alto: y1 - y0, centro: [(x0 + x1) / 2, (y0 + y1) / 2] }
}

/** `foto-<id>@<d>`: el icono de una foto con el brazo hacia `d`. */
export const iconoDeFoto = (id: string, d: number): string => `foto-${id}@${d}`
export function leerIconoDeFoto(nombre: string): { id: string; d: number } | null {
  const i = nombre.lastIndexOf('@')
  if (!nombre.startsWith('foto-') || i < 0) return null
  const d = Number(nombre.slice(i + 1))
  return Number.isInteger(d) && d >= 0 && d < DIRECCIONES_FOTO.length ? { id: nombre.slice(5, i), d } : null
}

export type Obstaculo =
  | { tipo: 'circulo'; x: number; y: number; r: number }
  | { tipo: 'caja'; x0: number; y0: number; x1: number; y1: number }

/** Lo que un jugador ocupa en pantalla: su retrato (círculo centrado en él) y, en 3D, la columna de su cuerpo de pie sobre su punto. */
export function obstaculosDeJugador(x: number, y: number, radioRetrato: number, alturaCuerpo: number, enTresD: boolean): Obstaculo[] {
  const o: Obstaculo[] = [{ tipo: 'circulo', x, y, r: radioRetrato }]
  if (enTresD && alturaCuerpo > 0) {
    // El aro del suelo y la silueta: ~0,22 de alto de media anchura, de los pies a la cabeza.
    o.push({ tipo: 'circulo', x, y, r: 0.3 * alturaCuerpo })
    o.push({ tipo: 'caja', x0: x - 0.22 * alturaCuerpo, x1: x + 0.22 * alturaCuerpo, y0: y - alturaCuerpo, y1: y })
  }
  return o
}

/** Cuánto se mete (px) una caja de media anchura `h` centrada en (x, y) en el obstáculo, contando `margen` de aire: 0 si no lo toca. */
export function penetracion(x: number, y: number, h: number, o: Obstaculo, margen: number): number {
  if (o.tipo === 'circulo') {
    const dx = Math.max(0, Math.abs(x - o.x) - h)
    const dy = Math.max(0, Math.abs(y - o.y) - h)
    return Math.max(0, o.r + margen - Math.hypot(dx, dy))
  }
  const sepX = Math.abs(x - (o.x0 + o.x1) / 2) - (h + (o.x1 - o.x0) / 2)
  const sepY = Math.abs(y - (o.y0 + o.y1) / 2) - (h + (o.y1 - o.y0) / 2)
  return Math.max(0, margen - Math.max(sepX, sepY))
}

export type FotoDeBrazo = { x: number; y: number; visible: boolean }
export const MARGEN_BRAZO_PX = 4
/** Cuánto más malo tiene que ser el brazo que ya tiene (px de solape con margen) para cambiarlo por otro: sin parpadeo. */
export const HISTERESIS_BRAZO_PX = 2

/**
 * La dirección del brazo de cada foto, por orden (las primeras mandan): la de menos solape de su tarjeta (y de su tallo) con los obstáculos y
 * con las tarjetas ya colocadas; en un empate, la de preferencia. `escala` = tamaño del icono a este zoom (`tamanoFoto`). `previas[i]`: la que
 * tenía (se conserva si su solape no supera el de la mejor en `HISTERESIS_BRAZO_PX`).
 */
export function elegirBrazos(fotos: readonly FotoDeBrazo[], obstaculos: readonly Obstaculo[], escala: number, previas: readonly (number | undefined)[]): number[] {
  const mitad = (LADO_FOTO_PX / 2) * escala
  const colocadas: Obstaculo[] = []
  const elegidas: number[] = []
  fotos.forEach((f, i) => {
    const coste = (d: number): number => {
      const [ux, uy] = DIRECCIONES_FOTO[d]
      const cx = f.x + ux * BRAZO_FOTO_PX * escala
      const cy = f.y + uy * BRAZO_FOTO_PX * escala
      let total = 0
      for (const o of [...obstaculos, ...colocadas]) {
        total += penetracion(cx, cy, mitad, o, MARGEN_BRAZO_PX)
        // El tallo: tres puntos entre la punta y la tarjeta. Lo que ya cubre la punta (el retrato en cuyo sitio se hizo la foto) no cuenta.
        if (penetracion(f.x, f.y, 0, o, 0) > 0) continue
        for (const t of [0.35, 0.6, 0.85]) total += penetracion(f.x + (cx - f.x) * t, f.y + (cy - f.y) * t, 1, o, 1)
      }
      return total
    }
    const costes = DIRECCIONES_FOTO.map((_, d) => coste(d))
    let mejor = 0
    for (let d = 1; d < costes.length; d += 1) if (costes[d] < costes[mejor] - 1e-6) mejor = d
    const previa = previas[i]
    const d = previa !== undefined && costes[previa] <= costes[mejor] + HISTERESIS_BRAZO_PX ? previa : mejor
    elegidas.push(d)
    if (f.visible) {
      const [ux, uy] = DIRECCIONES_FOTO[d]
      const cx = f.x + ux * BRAZO_FOTO_PX * escala
      const cy = f.y + uy * BRAZO_FOTO_PX * escala
      colocadas.push({ tipo: 'caja', x0: cx - mitad, y0: cy - mitad, x1: cx + mitad, y1: cy + mitad })
    }
  })
  return elegidas
}
