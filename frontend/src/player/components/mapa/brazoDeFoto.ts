/**
 * 14/12 (el organizador, iPhone: «la foto está debajo de mi personaje, tiene que estar puesta al lado; nunca pueden solaparse»): la foto de
 * campo (y el montón de fotos de un nodo) es una CHINCHETA. La PUNTA sigue exactamente en su coordenada y la TARJETA va pegada encima de ella.
 *
 * 15/12 (6.12.58 en el iPhone: «la foto gira alrededor y va muy mal, va a saltos»): el brazo de 8 direcciones cambiaba de lado al moverse los
 * jugadores y girar la cámara. Ahora la tarjeta va SIEMPRE ARRIBA de su punta en pantalla (nada depende del rumbo: no orbita) y sólo cambia el
 * LARGO del tallo, en continuo: el más corto (desde 0, pegada) que la deja libre de retratos, cuerpos 3D, aros y otras tarjetas. El largo se
 * acerca a ese objetivo deslizándose (`avanzarLargo`, unos px por fotograma: sin saltos) y con histéresis (se conserva mientras siga libre y
 * sólo se acorta con aire de sobra). Si ningún largo la deja libre (un racimo de cuerpos en columna sobre la punta), se queda donde estaba y sube
 * por ENCIMA de los jugadores (`encima`: su capa va sobre la de los cuerpos).
 *
 * Dos imágenes por chincheta: la tarjeta (`foto-<id>` o `pila-<id>-<n>`, con su desplazamiento continuo por `largo`) y, debajo, la punta con
 * su tallo (`tallo-<n>`, común a todas, el largo redondeado hacia arriba a `PASO_TALLO_PX`: lo que sobra queda bajo la tarjeta).
 */

/** Lado de la tarjeta dibujada y relleno de sombra, px de la imagen (a tamaño 1). */
export const LADO_FOTO_PX = 48
export const RELLENO_FOTO_PX = 8
/** Radio del punto de la punta (px de la imagen). */
export const RADIO_PUNTA_PX = 5
/** Pegada encima: del centro de la punta al borde de abajo de la tarjeta, 3 px de la imagen (la punta asoma bajo la tarjeta). */
export const PUNTA_PEGADA_PX = 3
/** El tallo más largo (px de la imagen a tamaño 1, del borde de la pegada al de la tarjeta). */
export const LARGO_MAX_PX = 240
/** El tallo se dibuja en pasos de este largo, redondeando hacia arriba: lo de más queda bajo la tarjeta (`< LADO_FOTO_PX`). */
export const PASO_TALLO_PX = 16
/** Cuánto se busca de fino el largo libre (px de la imagen). */
const PASO_BUSCA_PX = 2

/** Centro de la tarjeta respecto a la punta con el tallo de `largo` (px de la imagen a tamaño 1): siempre arriba. */
export const centroDeTarjeta = (largo: number): number => -(PUNTA_PEGADA_PX + LADO_FOTO_PX / 2 + largo)

/** `foto-<id>` (una foto de campo), `pila-<id>-<n>` (el montón de n fotos de un nodo) y `tallo-<n>` (la punta con n px de tallo). */
export const iconoDeFoto = (id: string): string => `foto-${id}`
export const iconoDePila = (id: string, n: number): string => `pila-${id}-${n}`
export const iconoDeTallo = (largo: number): string => `tallo-${Math.min(LARGO_MAX_PX, Math.ceil(Math.max(0, largo) / PASO_TALLO_PX - 1e-6) * PASO_TALLO_PX)}`
export function leerIconoDeFoto(nombre: string): { id: string; pila: number } | null {
  if (nombre.startsWith('foto-')) return nombre.length > 5 ? { id: nombre.slice(5), pila: 0 } : null
  const p = /^pila-(.+)-(\d+)$/.exec(nombre)
  return p ? { id: p[1], pila: Number(p[2]) } : null
}
export function leerIconoDeTallo(nombre: string): number | null {
  const m = /^tallo-(\d+)$/.exec(nombre)
  const n = m ? Number(m[1]) : NaN
  return n >= 0 && n <= LARGO_MAX_PX && n % PASO_TALLO_PX === 0 ? n : null
}

export type Obstaculo =
  | { tipo: 'circulo'; x: number; y: number; r: number }
  | { tipo: 'caja'; x0: number; y0: number; x1: number; y1: number }

/**
 * Lo que un jugador ocupa en pantalla: su retrato (círculo centrado en él) y, en 3D, el aro del suelo y la columna de su cuerpo de pie sobre su
 * punto. La columna: de los pies a la coronilla (`cabeza`, si la capa 3D la da, es la de verdad: donde pinta el cuerpo y con la inclinación; si
 * no, `alturaCuerpo`, el alto sin inclinar: nunca menos de lo que se ve) y de 0,2 altos de media anchura (un Mixamo mide 1,75 m y ~0,6 m con los
 * brazos; algo más por lo que lleve en la mano). El aro, 0,3 altos (0,52 m de 1,75).
 */
export function obstaculosDeJugador(x: number, y: number, radioRetrato: number, alturaCuerpo: number, enTresD: boolean, cabeza?: { x: number; y: number } | null): Obstaculo[] {
  const o: Obstaculo[] = [{ tipo: 'circulo', x, y, r: radioRetrato }]
  if (enTresD && alturaCuerpo > 0) {
    // La coronilla de la capa 3D sólo si cae sobre sus pies (a menos de un alto): una que no es suya no ensancha la columna por media pantalla.
    const real = !!cabeza && Number.isFinite(cabeza.x) && Number.isFinite(cabeza.y) && Math.abs(cabeza.x - x) < 0.6 * alturaCuerpo && cabeza.y > y - 1.3 * alturaCuerpo
    const cx = real ? cabeza.x : x
    const arriba = real ? Math.min(cabeza.y, y) : y - alturaCuerpo
    const a = 0.2 * alturaCuerpo
    o.push({ tipo: 'circulo', x: cx, y, r: 0.3 * alturaCuerpo })
    o.push({ tipo: 'caja', x0: Math.min(x, cx) - a, x1: Math.max(x, cx) + a, y0: arriba, y1: y })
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
/** `largo`: el objetivo del tallo (px de la imagen); `encima`: ningún largo la deja libre. */
export type Brazo = { largo: number; encima: boolean }
export const MARGEN_BRAZO_PX = 4
/** Lo que se tolera que la tarjeta que ya está se acerque a algo antes de moverla (px de pantalla): sin parpadeo. */
export const HISTERESIS_BRAZO_PX = 2
/** El aire de más que pide un tallo MÁS CORTO para sustituir al que ya tiene (px de pantalla): no se acorta y se alarga a cada paso. */
export const ACORTAR_BRAZO_PX = 14
/** Lo que la tarjeta se desliza como mucho por fotograma, en px de pantalla. */
export const DESLIZA_PX = 2

/**
 * El largo objetivo del tallo de cada foto, por orden (las primeras mandan): el más corto que deja su tarjeta libre de los obstáculos y de las
 * tarjetas ya colocadas (en su sitio de AHORA, `actuales`); si no hay ninguno, `encima` donde está. `escala` = tamaño del icono a este zoom
 * (`tamanoFoto`). `actuales[i]`: el largo que tiene ahora (undefined = recién llegada).
 */
export function elegirBrazos(fotos: readonly FotoDeBrazo[], obstaculos: readonly Obstaculo[], escala: number, actuales: readonly (number | undefined)[]): Brazo[] {
  const mitad = (LADO_FOTO_PX / 2) * escala
  const colocadas: Obstaculo[] = []
  return fotos.map((f, i) => {
    const libre = (largo: number, margen: number) => {
      const cy = f.y + centroDeTarjeta(largo) * escala
      return [...obstaculos, ...colocadas].every((o) => penetracion(f.x, cy, mitad, o, margen) <= 1e-6)
    }
    const actual = actuales[i]
    let elegido: Brazo | null = null
    if (actual !== undefined && libre(actual, MARGEN_BRAZO_PX - HISTERESIS_BRAZO_PX)) {
      // Se conserva; se acorta sólo si uno bastante más corto queda libre con aire de sobra.
      let corto: number | null = null
      for (let l = 0; l <= actual - PASO_TALLO_PX; l += PASO_BUSCA_PX) if (libre(l, MARGEN_BRAZO_PX + ACORTAR_BRAZO_PX)) { corto = l; break }
      elegido = { largo: corto ?? actual, encima: false }
    }
    if (!elegido) {
      for (let l = 0; l <= LARGO_MAX_PX; l += PASO_BUSCA_PX) if (libre(l, MARGEN_BRAZO_PX)) { elegido = { largo: l, encima: false }; break }
    }
    // Sin hueco: se queda donde está (o pegada, si es nueva) y sube por encima de los jugadores.
    if (!elegido) elegido = { largo: actual ?? 0, encima: true }
    if (f.visible) {
      const cy = f.y + centroDeTarjeta(actual ?? elegido.largo) * escala
      colocadas.push({ tipo: 'caja', x0: f.x - mitad, y0: cy - mitad, x1: f.x + mitad, y1: cy + mitad })
    }
    return elegido
  })
}

/** Un paso del largo actual hacia el objetivo: como mucho `DESLIZA_PX` de pantalla (`escala` = tamaño del icono). */
export function avanzarLargo(actual: number, objetivo: number, escala: number): number {
  const paso = DESLIZA_PX / Math.max(0.1, escala)
  return Math.abs(objetivo - actual) <= paso ? objetivo : actual + Math.sign(objetivo - actual) * paso
}
