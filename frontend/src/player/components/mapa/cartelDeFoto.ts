/**
 * Las medidas de una foto en el mapa, clavada en su coordenada. Con cuerpos 3D es una pieza como los nodos (cartelesDeFotos.ts); en la vista 2D, una
 * MINIATURA con marco blanco y un piquito cuya punta es su coordenada, por encima de los retratos.
 */
import { ZOOM_MINIMO_CUERPOS, factorDeTamanoDeNodo, ladoDeRetratoPx, metrosPorPixel } from '../../avatares3d/mixamo/lodAvatares'
import { LADO_PRENDIDA_PX, tamanoFoto } from './capas'

/** Lado de la tarjeta de la miniatura y relleno de sombra, px de la imagen (a tamaño 1). */
export const LADO_FOTO_PX = 48
export const RELLENO_FOTO_PX = 12
/** El piquito bajo la tarjeta (px de la imagen): su punta es la coordenada. Cabe en el relleno. */
export const PICO_FOTO_PX = 9
/** 16/12: el remate: medio ancho de la base del piquito (más afilado) y el radio del anillo de anclaje en el suelo (su centro es la coordenada). */
export const MEDIA_BASE_PICO_PX = 5.5
export const RADIO_ANCLA_PX = 5
export const COLOR_ANCLA_DENTRO = '#1e293b' // no-tema: anclaje horneado, igual en la miniatura y en el cartel 3D
/** 29/12: lo que la imagen baja de más por debajo de la tarjeta: con el relleno solo, el anillo del suelo y su sombra salían cortados. */
export const PIE_FOTO_PX = 7
/** Centro de la tarjeta respecto a la punta del piquito, y el de su imagen (px de la imagen a tamaño 1): este es el `icon-offset` de la capa. */
export const CENTRO_TARJETA_PX = -(LADO_FOTO_PX / 2 + PICO_FOTO_PX)
export const CENTRO_IMAGEN_PX = CENTRO_TARJETA_PX + PIE_FOTO_PX / 2

/** `foto-<id>` (una foto de campo), `pila-<id>-<n>` (n fotos de campo hechas en el mismo sitio) y `prendida-<id>-<n>` (las n de un nodo, en su moneda). */
export const iconoDeFoto = (id: string): string => `foto-${id}`
export const iconoDePila = (id: string, n: number): string => `pila-${id}-${n}`
export const iconoDePrendida = (id: string, n: number): string => `prendida-${id}-${n}`
export function leerIconoDeFoto(nombre: string): { id: string; pila: number; prendida: boolean } | null {
  if (nombre.startsWith('foto-')) return nombre.length > 5 ? { id: nombre.slice(5), pila: 0, prendida: false } : null
  const p = /^(pila|prendida)-(.+)-(\d+)$/.exec(nombre)
  return p ? { id: p[2], pila: Number(p[3]), prendida: p[1] === 'prendida' } : null
}

/** El tamaño de la pieza 3D (px de pantalla por px de su imagen): el de los nodos. Al acercarse desde donde empiezan los cuerpos sale del suelo poco a poco. */
export function tamanoDeSoporte(zoom: number): number {
  const t = Math.min(1, Math.max(0, (zoom - ZOOM_MINIMO_CUERPOS) / 0.4))
  return factorDeTamanoDeNodo(zoom) * t * t * (3 - 2 * t)
}
/**
 * 29/12 (el dueño: «la foto se ubica mal, hay que hacerla como los nodos»): las fotos de un NODO van con él. En 3D cuelgan de su poste (`SOPORTE_DE_FOTO.nodo`) y en
 * 2D la miniatura va prendida del borde de abajo de su moneda, a escala con ella y siempre abajo en la pantalla, sin pisar su número, su tipo, su ✓ ni la marca de grupo.
 * Antes era un poste aparte a su este, en el plano del mapa: al girar se cruzaba con el nodo, y ampliando barría el suelo y apartaba a la gente.
 * Medidas en px a tamaño 1 de la moneda: dónde empieza por debajo de su centro, cuánto se va a la izquierda (a la derecha está el ✓) y hasta dónde llega.
 */
export const PRENDIDA_BAJO_EL_CENTRO_PX = 5.7
const PRENDIDA_A_LA_IZQUIERDA_PX = 3.5
/** Radio del círculo que la envuelve con su moneda (`monedaPx` de un nodo con fotos): no depende del rumbo, así que girar no mueve a nadie. */
export const ALCANCE_DE_PRENDIDA_PX = Math.hypot(PRENDIDA_A_LA_IZQUIERDA_PX + LADO_PRENDIDA_PX / 2, PRENDIDA_BAJO_EL_CENTRO_PX + LADO_PRENDIDA_PX) + 0.75
/** Lo que su imagen deja alrededor de la tarjeta (sombra, las de detrás y la cuenta); arriba, lo mínimo: ahí se toca la moneda. Px de la imagen. */
export const MARGEN_DE_PRENDIDA = { izq: 8, arriba: 3, der: 9, abajo: 9 } as const
/** El `icon-offset` de su capa (ancla: el centro del borde de arriba de la imagen), px de la imagen. */
export const DESPLAZAMIENTO_DE_PRENDIDA: [number, number] = [
  (-PRENDIDA_A_LA_IZQUIERDA_PX * LADO_FOTO_PX) / LADO_PRENDIDA_PX + (MARGEN_DE_PRENDIDA.der - MARGEN_DE_PRENDIDA.izq) / 2,
  -MARGEN_DE_PRENDIDA.arriba,
]

/** Metros del suelo por px de miniatura (2D) a este zoom y latitud. */
export const metrosPorPxDeTarjeta = (zoom: number, lat: number): number => tamanoFoto(zoom) * metrosPorPixel(zoom, lat)
/** La tarjeta de la miniatura (px a tamaño 1): su ancho y el alto total con el piquito. */
export const ALTO_TARJETA_PX = LADO_FOTO_PX + PICO_FOTO_PX
/**
 * 23/12 (iPhone: «la foto puesta en mi ubicación gira a mi alrededor y queda debajo de mis pies»): la foto y quien está en su sitio comparten el suelo y nadie se
 * aparta. La pieza 3D lleva el marco por encima de las cabezas; la miniatura (2D) sube estos px de imagen para apoyarse en el borde de arriba de tu retrato
 * (`dM`, de ti a la foto). Continuo.
 */
export function alzaDeMiniaturaPx(zoom: number, dM: number, lat: number): number {
  const s = Math.max(0.4, tamanoFoto(zoom))
  const r = ladoDeRetratoPx(zoom) / 2 / s + 3
  const t = Math.min(1, Math.max(0, (2.2 * r - dM / metrosPorPixel(zoom, lat) / s) / (1.2 * r)))
  return t * t * (3 - 2 * t) * r
}

/** Un sitio con fotos en la vista 3D: UNA pieza, con la última de portada y cuántas hay. `nodo`: la clave del nodo del que cuelga, o null si es de campo (clavada en su coordenada). */
export type SitioDeCartel = { clave: string; id: string; grupo: number; nodo: string | null; lat: number; lon: number; url?: string; cuantas: number }

/** Los de `fotosPorPoste`, en su orden: `grupo` es el índice que abre el visor. Nada depende del zoom, del rumbo ni de la vista. */
export function sitiosDeCarteles(postes: readonly { lat: number; lon: number; nodo: number; fotos: readonly { id: string | number; url?: string }[] }[]): SitioDeCartel[] {
  return postes.map(({ lat, lon, nodo, fotos }, grupo) => ({
    clave: `${nodo}:${grupo}:${fotos[0].id}`,
    id: String(fotos[0].id),
    grupo,
    nodo: nodo >= 0 ? String(nodo) : null,
    lat,
    lon,
    url: fotos[0].url,
    cuantas: fotos.length,
  }))
}

/**
 * 30/12 (el dueño: «parece que somos la base, el palo sale de nosotros»): la foto se hace donde estás tú, así que el poste salía de tu cuerpo. Va clavado en su
 * coordenada mientras no haya nadie parado encima; si lo hay, en el hueco del suelo más cercano y con más sitio. Ahí se queda (ni la cámara ni el rumbo cuentan) hasta
 * que otro se pare en él. La foto sigue sin apartar a nadie. Todo en anchos de cuerpo desde la coordenada (x al este, y al norte): a pie de mapa, metros fijos.
 */
const PISADO = 0.55
const CON_SITIO = 0.74
export function plantarPoste(gente: readonly { x: number; y: number }[], antes: { x: number; y: number }): { x: number; y: number } {
  const libre = (q: { x: number; y: number }) => gente.reduce((d, p) => Math.min(d, Math.hypot(p.x - q.x, p.y - q.y)), 9)
  if (libre(antes) >= PISADO) return antes
  let mejor = antes
  for (const r of [0.8, 1.15, 1.6]) {
    for (let i = 0; i < 12; i += 1) {
      const a = Math.PI / 9 + (i * Math.PI) / 6 // el primero, a la derecha y algo por detrás con el norte arriba
      const q = { x: r * Math.cos(a), y: r * Math.sin(a) }
      if (libre(q) > libre(mejor) + 0.01) mejor = q
    }
    if (libre(mejor) >= CON_SITIO) break
  }
  return mejor
}

/** Las tarjetas que asoman detrás de la portada de un montón (`x`, `y`: el centro de la tarjeta). */
export function pintarDetrasDelMonton(ctx: CanvasRenderingContext2D, x: number, y: number, cuantas: number): void {
  const detras = (angulo: number, dx: number, dy: number) => {
    ctx.save()
    ctx.translate(x + dx, y + dy)
    ctx.rotate((angulo * Math.PI) / 180)
    ctx.beginPath()
    ctx.roundRect(-LADO_FOTO_PX / 2 + 2, -LADO_FOTO_PX / 2 + 2, LADO_FOTO_PX - 4, LADO_FOTO_PX - 4, 8)
    ctx.fillStyle = '#e2e8f0' // no-tema: horneado en la imagen del montón
    ctx.shadowColor = 'rgba(0,0,0,.4)' // no-tema: horneado en la imagen del montón
    ctx.shadowBlur = 5
    ctx.shadowOffsetY = 2
    ctx.fill()
    ctx.restore()
  }
  if (cuantas > 2) detras(-12, -4, 1)
  if (cuantas > 1) detras(9, 4, 0)
}
/** Cuántas hay en el montón, en la esquina de arriba a la derecha de la portada (`abajo`: en la de abajo, si arriba está la moneda de su nodo). */
export function pintarCuentaDelMonton(ctx: CanvasRenderingContext2D, x: number, y: number, cuantas: number, abajo = false): void {
  if (cuantas < 2) return
  const cx = x + LADO_FOTO_PX / 2 - 4
  const cy = y + (LADO_FOTO_PX / 2 - 4) * (abajo ? 1 : -1)
  ctx.beginPath()
  ctx.arc(cx, cy, 11, 0, Math.PI * 2)
  ctx.fillStyle = '#0f172a' // no-tema: color horneado en la imagen del montón
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = '#ffffff' // no-tema: canto horneado en la imagen del montón
  ctx.stroke()
  ctx.fillStyle = '#ffffff' // no-tema: cuenta horneada en la imagen del montón
  ctx.font = '800 12px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(cuantas > 99 ? '99+' : String(cuantas), cx, cy + 0.5)
}
