/**
 * 15/12 (el dueño elige la propuesta A: «mucho mejor integrada»): la foto de campo es un CARTEL clavado en su coordenada. Con cuerpos 3D es un
 * objeto más de la escena (cartelesDeFotos.ts: marco blanco de la altura de un cuerpo, poste corto y sombra, de cara a la cámara, con
 * profundidad real) y los cuerpos lo esquivan como a un sólido (`separarPorFranjas`); sin cuerpos (2D o de lejos) es una MINIATURA con marco blanco
 * y un piquito cuya punta es su coordenada, por encima de los retratos. Sustituye a la chincheta de pie con tallo (9dc4ef0e).
 */
import { AIRE_ENTRE_CUERPOS_M, ESTATURA_REAL_M, RADIO_CUERPO_M, alturaVirtualM, ladoDeRetratoPx, metrosPorPixel } from '../../avatares3d/mixamo/lodAvatares'
import { tamanoFoto } from './capas'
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
export const escalaDeCartel = (zoom: number, lat: number): number => alturaVirtualM(zoom, lat) / ESTATURA_REAL_M
/**
 * Su huella en el suelo (m), a la escala de ahora: gira de cara a la cámara, así que es un disco de medio ancho (no cambia al girar).
 */
export const radioDeCartelM = (zoom: number, lat: number): number => (ANCHO_CARTEL_M / 2) * escalaDeCartel(zoom, lat)

/**
 * 16/12 (el dueño: «a veces queda delante de mi jugador y a veces detrás, según amplío o giro»): REGLA FIJA DE PROFUNDIDAD. La placa de un
 * cartel NUNCA queda delante de TU cuerpo si se le solapa en pantalla: se DIBUJA apartada hacia el fondo (lejos de la cámara) hasta quedar
 * `holguraM` detrás de ti, sin mover a nadie (su sitio y su huella siguen en la coordenada). `cuerpo`: dónde está tu cuerpo respecto al cartel
 * (m este/norte) o null; `rumbo` del mapa (rad); `medioAnchoM`: medio ancho de la placa (m del suelo). Con `fondo` = lo que estás más lejos
 * que la placa (en la dirección de la cámara), lo que se aparta es `fondo + holguraM` (placa a holgura detrás de ti, sea cual sea el zoom: antes
 * era una rampa que, con la placa algo por delante, cruzaba tu profundidad y la ponía delante o detrás según el zoom). Sólo cuenta si estás a
 * `banda` (por defecto 2 holguras) o menos por delante de la placa; de ahí a 2 bandas se atenúa a 0 (continuo) y más lejos manda la
 * profundidad real. Lateral: pleno dentro de la placa y se atenúa a 0 a tres holguras (la pendiente no pasa de 1 m por m). Continuo al girar y al andar.
 */
export function apartadoDelCuerpo(cuerpo: { este: number; norte: number } | null, rumbo: number, medioAnchoM: number, holguraM: number, banda = 2 * holguraM): { este: number; norte: number } {
  if (!cuerpo || !(holguraM > 0)) return { este: 0, norte: 0 }
  const fe = Math.sin(rumbo)
  const fn = Math.cos(rumbo)
  const fondo = cuerpo.este * fe + cuerpo.norte * fn
  const lado = Math.abs(cuerpo.este * fn - cuerpo.norte * fe)
  const hasta = banda > 0 ? Math.min(1, Math.max(0, (2 * banda - fondo) / banda)) : fondo <= 0 ? 1 : 0
  const cuanto = Math.max(0, fondo + holguraM) * hasta * Math.min(1, Math.max(0, (medioAnchoM + 3 * holguraM - lado) / (3 * holguraM)))
  return { este: fe * cuanto, norte: fn * cuanto }
}
/**
 * Lo que la placa de un cartel queda de un cuerpo (m del suelo) a este zoom para no tocarlo: un radio de cuerpo y el aire, y no menos que el
 * radio de tu retrato (en 2D la tarjeta sube sobre su retrato: la MISMA holgura a los dos lados del cambio 2D/3D). Continuo.
 */
export const holguraCartelCuerpoM = (zoom: number, lat: number): number =>
  Math.max(RADIO_CUERPO_M * escalaDeCartel(zoom, lat) + AIRE_ENTRE_CUERPOS_M, (ladoDeRetratoPx(zoom) / 2 + 2) * metrosPorPixel(zoom, lat))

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
 * Dónde se dibuja la miniatura 2D respecto a su coordenada (m este/norte), con la MISMA regla que la placa 3D (`apartadoDelCuerpo`): sin
 * inclinación, «detrás de ti» es arriba en pantalla, así que la tarjeta no queda encima de tu retrato. Banda de una holgura (sólo la que de
 * verdad se le acerca). Nadie más se mueve y tu retrato tampoco.
 */
export function apartadoDeMiniatura(cuerpo: { este: number; norte: number } | null, rumbo: number, zoom: number, lat: number): { este: number; norte: number } {
  const h = holguraCartelCuerpoM(zoom, lat)
  return apartadoDelCuerpo(cuerpo, rumbo, (LADO_FOTO_PX / 2) * metrosPorPxDeTarjeta(zoom, lat), h, h)
}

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

/**
 * 16/12: las miniaturas 2D cerca de TU retrato se dibujan apartadas (`apartadoDeMiniatura`: hacia arriba en pantalla) para no taparlo. Devuelve la
 * colección con esos puntos movidos y una clave (desvíos en cuartos de px) para repintar sólo cuando cambia. `yo` null: nada se mueve.
 */
export function apartarMiniaturas(base: GeoJSON.FeatureCollection, yo: { lat: number; lon: number } | null, rumbo: number, zoom: number): { coleccion: GeoJSON.FeatureCollection; clave: string } {
  if (!yo) return { coleccion: base, clave: '' }
  const claves: string[] = []
  const features = base.features.map((f) => {
    if ((f.properties?.tipo !== 'foto' && f.properties?.tipo !== 'pila') || f.geometry.type !== 'Point') return f
    const [lon, lat] = f.geometry.coordinates as [number, number]
    const kLon = 111320 * Math.cos((lat * Math.PI) / 180)
    const a = apartadoDeMiniatura({ este: (yo.lon - lon) * kLon, norte: (yo.lat - lat) * 111320 }, rumbo, zoom, lat)
    if (!a.este && !a.norte) return f
    claves.push(`${f.properties?.id}:${Math.round(a.este * 40)}:${Math.round(a.norte * 40)}`)
    return { ...f, geometry: { type: 'Point' as const, coordinates: [lon + a.este / kLon, lat + a.norte / 111320] } }
  })
  return { coleccion: claves.length ? { type: 'FeatureCollection', features } : base, clave: claves.join('|') }
}
