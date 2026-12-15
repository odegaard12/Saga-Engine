/**
 * 15/12 (el dueño elige la propuesta A: «mucho mejor integrada»): la foto de campo es un CARTEL clavado en su coordenada. Con cuerpos 3D es un
 * objeto más de la escena (cartelesDeFotos.ts: marco blanco de la altura de un cuerpo, poste corto y sombra, de cara a la cámara, con
 * profundidad real) y los cuerpos lo esquivan como a un sólido (`separarPorFranjas`); sin cuerpos (2D o de lejos) es una MINIATURA con marco blanco
 * y un piquito cuya punta es su coordenada, por encima de los retratos. Sustituye a la chincheta de pie con tallo (9dc4ef0e).
 */
import { AIRE_ENTRE_CUERPOS_M, ESTATURA_REAL_M, RADIO_CUERPO_M, alturaVirtualM } from '../../avatares3d/mixamo/lodAvatares'
import { radioDePeanaM } from '../jugadoresEnMapa'

/** Lado de la tarjeta de la miniatura y relleno de sombra, px de la imagen (a tamaño 1). */
export const LADO_FOTO_PX = 48
export const RELLENO_FOTO_PX = 8
/** El piquito bajo la tarjeta (px de la imagen): su punta es la coordenada. Cabe en el relleno. */
export const PICO_FOTO_PX = 7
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
export const escalaDeCartel = (zoom: number, lat: number): number => alturaVirtualM(zoom, lat) / ESTATURA_REAL_M
/**
 * Su huella en el suelo (m), a la escala de ahora: gira de cara a la cámara, así que es un disco de medio ancho (no cambia al girar).
 */
export const radioDeCartelM = (zoom: number, lat: number): number => (ANCHO_CARTEL_M / 2) * escalaDeCartel(zoom, lat)

/**
 * 15/12 (el dueño: tras hacer una foto quieto, el cartel queda en tu coordenada y su placa te atraviesa): con TU cuerpo encima de un cartel, el
 * cartel se DIBUJA apartado hacia el fondo (lejos de la cámara) lo justo para que la placa, que mira a la cámara, quede `holguraM` detrás de
 * ti; sin mover a nadie (su sitio y su huella siguen en la coordenada). `cuerpo`: dónde está tu cuerpo respecto al cartel (m este/norte) o
 * null; `rumbo` del mapa (rad); `medioAnchoM`: medio ancho de la placa (m del suelo). Lo que se aparta (m este/norte) depende sólo de tu
 * profundidad y tu lado respecto a la cámara y es continuo: nada si estás a `holguraM` o más por delante o por detrás, o a un lado fuera de la
 * placa; sin saltos al girar ni al andar.
 */
export function apartadoDelCuerpo(cuerpo: { este: number; norte: number } | null, rumbo: number, medioAnchoM: number, holguraM: number): { este: number; norte: number } {
  if (!cuerpo || !(holguraM > 0)) return { este: 0, norte: 0 }
  const fe = Math.sin(rumbo)
  const fn = Math.cos(rumbo)
  const fondo = cuerpo.este * fe + cuerpo.norte * fn
  const lado = Math.abs(cuerpo.este * fn - cuerpo.norte * fe)
  const cuanto = Math.max(0, holguraM - Math.abs(fondo)) * Math.min(1, Math.max(0, (medioAnchoM + 2 * holguraM - lado) / holguraM))
  return { este: fe * cuanto, norte: fn * cuanto }
}
/** Lo que la placa de un cartel queda de un cuerpo (m del suelo) a este zoom para no tocarlo: un radio de cuerpo y el aire. */
export const holguraCartelCuerpoM = (zoom: number, lat: number): number => RADIO_CUERPO_M * escalaDeCartel(zoom, lat) + AIRE_ENTRE_CUERPOS_M

/**
 * La huella de cada cartel para el reparto de cuerpos/retratos (obstáculo FIJO que nadie pisa): su sitio (el de `sitiosDeCarteles`) y su radio
 * en metros a este zoom: `obstaculosFijos` de fuentePosicion.ts (lo pone `ponerSeparacion`).
 */
export function huellasDeCarteles(grupos: readonly GrupoDeCarteles[], zoom: number, lat: number): { lon: number; lat: number; radioM: number }[] {
  const radioM = radioDeCartelM(zoom, lat)
  return sitiosDeCarteles(grupos, zoom, lat).map((s) => ({ lon: s.lon, lat: s.lat, radioM }))
}

export type GrupoDeCarteles = { lat: number; lon: number; nodo: boolean; grupo: number; fotos: readonly { id: string | number; url?: string }[] }
export type SitioDeCartel = { clave: string; id: string; grupo: number; lat: number; lon: number; url?: string }

/** Cuántas fotos de un sitio llevan cartel (como las miniaturas repartidas). */
export const MAX_CARTELES_SITIO = 8
/** Paso mínimo (m) entre carteles de un mismo sitio de campo (el de la cuadrícula de las miniaturas). */
const PASO_MINIMO_M = 22

/**
 * Dónde va cada cartel a este zoom. Una foto de campo sola (o la primera de su sitio), EXACTAMENTE en su coordenada a cualquier zoom; las demás
 * de su sitio, en la cuadrícula de 4 columnas hacia el este y el sur con un paso que nunca deja que dos carteles se toquen. Las de un nodo, en
 * corro alrededor de él, fuera de su peana y sin tocarse, empezando por el este. Todo en metros a la escala de ahora: continuo con el zoom e
 * igual con cualquier rumbo o inclinación.
 */
export function sitiosDeCarteles(grupos: readonly GrupoDeCarteles[], zoom: number, lat: number): SitioDeCartel[] {
  const r = radioDeCartelM(zoom, lat)
  const hueco = 2 * r + AIRE_ENTRE_CUERPOS_M
  const salida: SitioDeCartel[] = []
  for (const g of grupos) {
    const fotos = g.fotos.slice(0, MAX_CARTELES_SITIO)
    const kLon = 111320 * Math.cos((g.lat * Math.PI) / 180)
    fotos.forEach((f, i) => {
      let este: number
      let norte: number
      if (!g.nodo) {
        const paso = Math.max(PASO_MINIMO_M, hueco)
        este = (i % 4) * paso
        norte = -Math.floor(i / 4) * paso
      } else {
        const n = fotos.length
        // Fuera de la peana y, con muchas, lo bastante lejos para que quepan todas en el corro sin tocarse.
        const radio = Math.max(radioDePeanaM(zoom, lat) + r + AIRE_ENTRE_CUERPOS_M, n > 1 ? hueco / 2 / Math.sin(Math.PI / n) : 0)
        const paso = n > 1 ? Math.min((2 * Math.PI) / n, 2 * Math.asin(Math.min(1, hueco / 2 / radio))) : 0
        este = radio * Math.cos(i * paso)
        norte = radio * Math.sin(i * paso)
      }
      salida.push({ clave: `${g.grupo}:${f.id}`, id: String(f.id), grupo: g.grupo, lat: g.lat + norte / 111320, lon: g.lon + este / kLon, url: f.url })
    })
  }
  return salida
}
