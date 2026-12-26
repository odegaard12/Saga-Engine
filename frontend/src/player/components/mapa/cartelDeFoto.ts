/**
 * 15/12 (el dueño elige la propuesta A: «mucho mejor integrada»): la foto de campo es un CARTEL clavado en su coordenada. Con cuerpos 3D es un
 * objeto más de la escena (cartelesDeFotos.ts: marco blanco de la altura de un cuerpo, poste corto y sombra, de cara a la cámara, con
 * profundidad real) y los cuerpos lo esquivan como a un sólido (`separarPorFranjas`); sin cuerpos (2D o de lejos) es una MINIATURA con marco blanco
 * y un piquito cuya punta es su coordenada, por encima de los retratos. Sustituye a la chincheta de pie con tallo (9dc4ef0e).
 */
import { AIRE_ENTRE_CUERPOS_M, AMPLIACION_CUERPO, ESTATURA_REAL_M, RADIO_CUERPO_M, alturaVirtualM, ladoDeRetratoPx, metrosPorPixel } from '../../avatares3d/mixamo/lodAvatares'
import { PILA_AL_ESTE_M, tamanoFoto } from './capas'
import { radioDePeanaM } from '../jugadoresEnMapa'

/** Lado de la tarjeta de la miniatura y relleno de sombra, px de la imagen (a tamaño 1). */
export const LADO_FOTO_PX = 48
export const RELLENO_FOTO_PX = 12
/** El piquito bajo la tarjeta (px de la imagen): su punta es la coordenada. Cabe en el relleno. */
export const PICO_FOTO_PX = 9
/** 16/12: el remate: medio ancho de la base del piquito (más afilado) y el radio del anillo de anclaje en el suelo (su centro es la coordenada). */
export const MEDIA_BASE_PICO_PX = 5.5
export const RADIO_ANCLA_PX = 5
export const COLOR_ANCLA_DENTRO = '#1e293b' // no-tema: anclaje horneado, igual en la miniatura y en el cartel 3D
/** Centro de la tarjeta respecto a la punta del piquito (px de la imagen a tamaño 1): `icon-offset` de la capa. */
export const CENTRO_TARJETA_PX = -(LADO_FOTO_PX / 2 + PICO_FOTO_PX)

/** `foto-<id>` (una foto de campo) y `pila-<id>-<n>` (el montón de n fotos de un nodo). */
export const iconoDeFoto = (id: string): string => `foto-${id}`
export const iconoDePila = (id: string, n: number): string => `pila-${id}-${n}`
export function leerIconoDeFoto(nombre: string): { id: string; pila: number } | null {
  if (nombre.startsWith('foto-')) return nombre.length > 5 ? { id: nombre.slice(5), pila: 0 } : null
  const p = /^pila-(.+)-(\d+)$/.exec(nombre)
  return p ? { id: p[1], pila: Number(p[2]) } : null
}

/**
 * El cartel, en metros de un cuerpo de 1,75 m (se dibuja a la escala de los cuerpos, `alturaVirtualM`): la foto 4:3 con su marco ocupa
 * ANCHO x ALTO y su canto de abajo va a ALTURA_POSTE sobre el suelo: arriba llega a la coronilla de un cuerpo de pie.
 */
export const ANCHO_CARTEL_M = 1.4
export const ALTO_CARTEL_M = 1.05
export const ALTURA_POSTE_M = 0.72

/** Lo que crece el cartel (y un cuerpo) a este zoom: metros dibujados por metro de modelo. Continuo. */
export const escalaDeCartel = (zoom: number, lat: number): number => alturaVirtualM(zoom, lat) / ESTATURA_REAL_M / AMPLIACION_CUERPO
/**
 * Su huella en el suelo (m), a la escala de ahora: gira de cara a la cámara, así que es un disco de medio ancho (no cambia al girar).
 */
export const radioDeCartelM = (zoom: number, lat: number): number => (ANCHO_CARTEL_M / 2) * escalaDeCartel(zoom, lat)

/**
 * Lo que la placa de un cartel queda de un cuerpo (m del suelo) a este zoom para no tocarlo: un radio de cuerpo y el aire, y no menos que el
 * radio de tu retrato. La foto NO se mueve nunca (16/12: «al desampliar la foto se desplaza»): son los cuerpos los que se apartan de ella.
 */
export const holguraCartelCuerpoM = (zoom: number, lat: number): number =>
  Math.max(RADIO_CUERPO_M * escalaDeCartel(zoom, lat) * AMPLIACION_CUERPO + AIRE_ENTRE_CUERPOS_M, (ladoDeRetratoPx(zoom) / 2 + 2) * metrosPorPixel(zoom, lat))

/**
 * 16/12 (el dueño: «un salto entre la chincheta 3D y la 2D»): la placa 3D es la MISMA tarjeta que la miniatura 2D: tamaño en pantalla
 * `LADO_FOTO_PX * tamanoFoto(zoom)` px (viewport: sin perspectiva, y se inclina hacia la cámara con la vista), su piquito apoya en la
 * coordenada y el centro de la tarjeta queda `-CENTRO_TARJETA_PX` px por encima, como `icon-offset` de la capa 2D. Metros del suelo por px de
 * tarjeta a este zoom y latitud (el cartel 3D se dibuja en px de miniatura y esto lo lleva a metros).
 */
export const metrosPorPxDeTarjeta = (zoom: number, lat: number): number => tamanoFoto(zoom) * metrosPorPixel(zoom, lat)
/** La tarjeta de la miniatura (px a tamaño 1): su ancho y el alto total con el piquito. */
export const ALTO_TARJETA_PX = LADO_FOTO_PX + PICO_FOTO_PX
/**
 * 23/12 (iPhone: «la foto puesta en mi ubicación gira a mi alrededor y queda debajo de mis pies»): la foto y quien está en su sitio compartían el suelo, así
 * que uno de los dos se apartaba, y al girar el mapa se veía como que uno daba vueltas al otro. Ahora comparten sitio: la foto sube por su poste hasta quedar por
 * encima de las cabezas. Depende sólo de lo cerca que está la gente (`distanciasM`, desde la coordenada) y de su altura dibujada: nunca de la cámara. Continuo.
 * Quien está al lado (a `d`) asoma más arriba en pantalla cuando queda detrás: por eso sube también con la distancia.
 * 25/12 (iPhone: «la foto queda en medio de la gente y estorba»): también en medio de un corro (gente a su alrededor hasta ~1,5 cuerpos), no sólo con alguien encima. Tope de cuerpo y medio: más alta se salía de la pantalla.
 */
export function alturaDeCartelM(distanciasM: readonly number[], cuerpoM: number): number {
  let alto = 0
  for (const d of distanciasM) {
    const r = d / cuerpoM
    const t = Math.min(1, Math.max(0, (2.1 - r) / 0.6))
    alto = Math.max(alto, t * t * (3 - 2 * t) * (1.08 + 0.45 * Math.min(1, r)) * cuerpoM)
  }
  return alto
}

/**
 * 23/12: lo mismo con la miniatura (2D): px de imagen que sube para apoyarse en el borde de arriba de tu retrato cuando estás en su sitio (`dM`, de ti a la
 * foto). Continuo; antes te apartaba a ti y al girar dabas vueltas a su alrededor.
 */
export function alzaDeMiniaturaPx(zoom: number, dM: number, lat: number): number {
  const s = Math.max(0.4, tamanoFoto(zoom))
  const r = ladoDeRetratoPx(zoom) / 2 / s + 3
  const t = Math.min(1, Math.max(0, (2.2 * r - dM / metrosPorPixel(zoom, lat) / s) / (1.2 * r)))
  return t * t * (3 - 2 * t) * r
}

export type GrupoDeCarteles = { lat: number; lon: number; nodo: boolean; grupo: number; fotos: readonly { id: string | number; url?: string }[] }
export type SitioDeCartel = { clave: string; id: string; grupo: number; lat: number; lon: number; url?: string; cuantas: number }

/**
 * Dónde va el poste de cada sitio a este zoom: UNO por sitio (`fotosPorPoste`), con la última foto de portada y cuántas hay. En campo,
 * EXACTAMENTE en su coordenada a cualquier zoom. El de un nodo, a su este: con cuerpos, fuera de su peana (en metros a la escala de ahora:
 * continuo con el zoom); en 2D (`plano`), donde su miniatura (`PILA_AL_ESTE_M`). Nada depende del rumbo ni de la inclinación.
 */
export function sitiosDeCarteles(grupos: readonly GrupoDeCarteles[], zoom: number, lat: number, plano = false): SitioDeCartel[] {
  const alLado = plano ? PILA_AL_ESTE_M : radioDePeanaM(zoom, lat) + radioDeCartelM(zoom, lat) + AIRE_ENTRE_CUERPOS_M
  return grupos.filter((g) => g.fotos.length > 0).map((g) => ({
    clave: `${g.grupo}:${g.fotos[0].id}`,
    id: String(g.fotos[0].id),
    grupo: g.grupo,
    lat: g.lat,
    lon: g.lon + (g.nodo ? alLado / (111320 * Math.cos((g.lat * Math.PI) / 180)) : 0),
    url: g.fotos[0].url,
    cuantas: g.fotos.length,
  }))
}

/** Las tarjetas que asoman detrás de la portada de un montón, compartidas por la miniatura 2D y el cartel 3D (`x`, `y`: el centro de la tarjeta). */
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
/** Cuántas hay en el montón, en la esquina de arriba a la derecha de la portada. */
export function pintarCuentaDelMonton(ctx: CanvasRenderingContext2D, x: number, y: number, cuantas: number): void {
  if (cuantas < 2) return
  const cx = x + LADO_FOTO_PX / 2 - 4
  const cy = y - LADO_FOTO_PX / 2 + 4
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
