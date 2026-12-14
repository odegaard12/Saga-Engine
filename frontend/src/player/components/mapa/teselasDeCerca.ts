/**
 * 30/11 (offline total: «¿no es offline real?»). El satélite de cerca (la z19 doble, con el detalle de la ortofoto de
 * z20; sólo con el mapa plano y desde z18,5) se baja pegado al camino (CORREDORES de mapTileCache.ts). Fuera de ahí el
 * mapa lo pedía igual: sin red, cada tesela era una petición fallida, y con red se veía otra cosa que sin ella.
 *
 * Ahora la fuente va por este protocolo: la tesela que baja la pantalla de carga sale como siempre (por el service
 * worker, de la caché); la que no, ni se pide: sale transparente y debajo se ve la z18 doble. Con red y sin red, igual.
 */
import type { PlayerStage } from '../../../types/player'
import { planificarTeselas, ZOOM_MAXIMO_SATELITE } from '../../offline/mapTileCache'

export const PROTOCOLO_CERCA = 'saga-cerca'

/** Lo que va en `tiles` de la fuente de cerca. */
export const PLANTILLA_CERCA = `${PROTOCOLO_CERCA}://cerca/{z}/{x}/{y}`

let delPlan: ReadonlySet<string> = new Set()
let firma: string | null = null
let ultimas: unknown = undefined

/** La dirección de verdad de una tesela de cerca (la que guarda la descarga). */
export const rutaDeCerca = (z: number, x: number, y: number) => `/map-tiles/2x/${z}/${x}/${y}.png`

/** Fija qué teselas de cerca hay: las z19 del plan de esta ruta. `true` si cambió. */
export function fijarTeselasDeCerca(stages: PlayerStage[] | null | undefined): boolean {
  // Se llama al pintar el mapa: con la misma lista no se rehace el plan (miles de teselas).
  if (stages === ultimas) return false
  ultimas = stages
  const plan = planificarTeselas(Array.isArray(stages) ? stages : [])
  if (plan.firmaRuta === firma) return false
  firma = plan.firmaRuta
  const prefijo = `/map-tiles/2x/${ZOOM_MAXIMO_SATELITE}/`
  delPlan = new Set(plan.urls.filter((url) => url.startsWith(prefijo)))
  return true
}

/** ¿Se pide esta tesela de cerca? Sólo si es del plan. */
export function cercaDelPlan(z: number, x: number, y: number): boolean {
  return delPlan.has(rutaDeCerca(z, x, y))
}

/**
 * Un PNG de 1×1 de verdad transparente: RGBA (0, 0, 0, 0). 14/12 (iPhone: «en 2D el mapa se ve MORADO hasta que
 * desamplío más»): el de antes era el «transparente» que circula por ahí y es AZUL al 50 % (0, 0, 255, 127); estirado
 * sobre cada tesela de cerca fuera del plan teñía toda la foto, sólo en 2D y sólo desde z18,5 (donde vive esta capa).
 */
export const PNG_TRANSPARENTE =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII='
const transparente = () =>
  Uint8Array.from(
    atob(PNG_TRANSPARENTE),
    (c) => c.charCodeAt(0)
  ).buffer

type Protocolo = (
  peticion: { url: string },
  control: AbortController
) => Promise<{ data: ArrayBuffer }>

/** Lo que contesta el protocolo: la tesela del plan desde la red de la página (o sea, el service worker), o nada. */
export const cargarDeCerca: Protocolo = async (peticion, control) => {
  const m = /\/cerca\/(\d+)\/(\d+)\/(\d+)$/.exec(peticion.url)
  if (!m || !cercaDelPlan(Number(m[1]), Number(m[2]), Number(m[3]))) return { data: transparente() }
  const respuesta = await fetch(rutaDeCerca(Number(m[1]), Number(m[2]), Number(m[3])), { signal: control.signal })
  if (!respuesta.ok) throw new Error(`tesela de cerca ${respuesta.status}`)
  /**
   * 14/12 (sigue morado en el iPhone con 6.12.57): la tesela «vacía» que da el service worker con la red lenta
   * (`X-Saga-Tesela: aplazada`) o el servidor fuera de zona no es foto. Con un worker VIEJO aún al mando (iOS lo deja
   * esperando a veces) esa vacía es el PNG azul al 50 % y teñía la de z18 que hay debajo. Sea cual sea su contenido, aquí
   * sale la transparente de esta versión.
   */
  if (respuesta.headers.get('X-Saga-Tesela')) return { data: transparente() }
  return { data: await respuesta.arrayBuffer() }
}

let registrado = false
/** Una vez por página, antes de crear el mapa. */
export function registrarProtocoloDeCerca(addProtocol: (nombre: string, accion: Protocolo) => void): void {
  if (registrado) return
  registrado = true
  addProtocol(PROTOCOLO_CERCA, cargarDeCerca)
}
