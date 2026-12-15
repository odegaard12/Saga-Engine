/**
 * 29/11 (el organizador eligió la C, «estación»): en 2D, el radio de entrada de cada nodo pendiente pintado en el suelo a su
 * tamaño REAL (polígono en metros: coincide con el radio del nodo a cualquier zoom), como un disco translúcido del color
 * del tipo con un borde fino: más marcado el del nodo en juego, menos el del siguiente, tenue el resto. Los hechos, nada.
 * Y un hilo blanco desde el punto real de cada estación que el reparto apartó hasta la estación.
 * En 3D estas capas se esconden (allí está CAPA_NODO_ENTRADA, con la peana).
 * 16/12 (el dueño, nodo 10: «aparece antes que los demás y parpadea»): el radio del nodo en juego salía de golpe mientras postes y monedas
 * hacían su fundido de entrada (entradaDeNodos.ts): ahora lleva la misma opacidad global y aparece con ellos.
 */
import type * as maplibregl from 'maplibre-gl'
import { COLOR_TIPO } from '../bolaRenderizada'
import type { TipoDeNodo } from '../nodosTresD'
import { circuloGeoJSON } from './guia'
import { conEntradaSinCruce } from './entradaDeNodos'

export type NodoConRadio = {
  lat: number
  lon: number
  /** Radio de entrada en metros. */
  radio: number
  estado: 'hecho' | 'actual' | 'pendiente'
  siguiente: boolean
  tipo: TipoDeNodo
  /** Dónde se dibuja su estación (el reparto la puede apartar de su punto). */
  sitio: { lat: number; lon: number }
}

export const FUENTE_RADIOS_2D = 'saga-radios-2d'
export const FUENTE_HILOS_2D = 'saga-hilos-2d'
export const CAPAS_RADIOS_2D = [
  FUENTE_RADIOS_2D + '-relleno',
  FUENTE_RADIOS_2D + '-borde',
  FUENTE_HILOS_2D + '-linea',
  FUENTE_HILOS_2D + '-pie',
] as const

/** Lo que pintan las capas: un polígono por radio (sin los hechos) y, por estación apartada más de 1 m, hilo y pie. */
export function datosDeRadios(nodos: readonly NodoConRadio[]): {
  radios: GeoJSON.FeatureCollection
  hilos: GeoJSON.FeatureCollection
} {
  const radios: GeoJSON.Feature[] = nodos
    .filter((n) => n.estado !== 'hecho' && n.radio > 0)
    .map((n) => ({
      type: 'Feature',
      geometry: circuloGeoJSON({ lat: n.lat, lon: n.lon }, n.radio).features[0].geometry,
      properties: {
        nivel: n.estado === 'actual' ? 'actual' : n.siguiente ? 'siguiente' : 'pendiente',
        color: COLOR_TIPO[n.tipo],
      },
    }))
  const hilos: GeoJSON.Feature[] = nodos.flatMap((n): GeoJSON.Feature[] => {
    const m = Math.hypot(
      (n.sitio.lat - n.lat) * 111320,
      (n.sitio.lon - n.lon) * 111320 * Math.cos((n.lat * Math.PI) / 180)
    )
    if (m < 1) return []
    return [
      {
        type: 'Feature',
        properties: { t: 'hilo' },
        geometry: { type: 'LineString', coordinates: [[n.lon, n.lat], [n.sitio.lon, n.sitio.lat]] },
      },
      { type: 'Feature', properties: { t: 'pie' }, geometry: { type: 'Point', coordinates: [n.lon, n.lat] } },
    ]
  })
  return { radios: { type: 'FeatureCollection', features: radios }, hilos: { type: 'FeatureCollection', features: hilos } }
}

const porNivel = (actual: number, siguiente: number, pendiente: number): maplibregl.ExpressionSpecification => [
  'match',
  ['get', 'nivel'],
  'actual',
  actual,
  'siguiente',
  siguiente,
  pendiente,
]

/** Radio de entrada en el suelo: van en el estilo (estilo.ts) DEBAJO de la ruta, escondidas hasta la vista 2D. */
export const CAPAS_RADIOS_SUELO: maplibregl.LayerSpecification[] = [
  {
    id: CAPAS_RADIOS_2D[0],
    type: 'fill',
    source: FUENTE_RADIOS_2D,
    layout: { visibility: 'none' },
    paint: { 'fill-color': ['get', 'color'], 'fill-opacity': conEntradaSinCruce(porNivel(0.26, 0.16, 0.1)) },
  },
  {
    id: CAPAS_RADIOS_2D[1],
    type: 'line',
    source: FUENTE_RADIOS_2D,
    layout: { visibility: 'none' },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': porNivel(2, 1.2, 1),
      'line-opacity': conEntradaSinCruce(porNivel(0.9, 0.55, 0.35)),
    },
  },
]

/** Hilo y pie de las estaciones apartadas: en el estilo, justo DEBAJO de las estaciones. */
export const CAPAS_HILOS: maplibregl.LayerSpecification[] = [
  {
    id: CAPAS_RADIOS_2D[2],
    type: 'line',
    source: FUENTE_HILOS_2D,
    filter: ['==', ['get', 't'], 'hilo'],
    layout: { visibility: 'none' },
    paint: { 'line-color': '#ffffff', 'line-width': 1.4, 'line-opacity': conEntradaSinCruce(0.85) }, // no-tema: hilo blanco sobre el satélite
  },
  {
    id: CAPAS_RADIOS_2D[3],
    type: 'circle',
    source: FUENTE_HILOS_2D,
    filter: ['==', ['get', 't'], 'pie'],
    layout: { visibility: 'none' },
    paint: {
      'circle-radius': 2.6,
      'circle-color': '#ffffff', // no-tema: pie del hilo
      'circle-stroke-color': '#0b1220', // no-tema: pie del hilo
      'circle-stroke-width': 1,
      'circle-opacity': conEntradaSinCruce(1),
      'circle-stroke-opacity': conEntradaSinCruce(1),
    },
  },
]

/**
 * 2/12: lo último que se le dio a cada fuente. Cada `setData` hace que el trabajador rehaga sus teselas y que el mapa se repinte
 * entero (con relieve, 50-500 ms a CPU ×4), y esto se llamaba en cada repintado de nodos (cerrar una hoja, cambiar 2D/3D, un
 * cuarto de zoom) con los MISMOS datos: ahora sólo se vuelca si han cambiado. La clave es la fuente: si el estilo se rehace
 * (fuente nueva), se vuelve a volcar.
 */
const volcado = new WeakMap<object, string>()
function volcarSiCambia(fuente: maplibregl.GeoJSONSource | undefined, datos: GeoJSON.FeatureCollection) {
  if (!fuente) return
  const json = JSON.stringify(datos)
  if (volcado.get(fuente) === json) return
  volcado.set(fuente, json)
  fuente.setData(datos)
}

/** Rellena las fuentes (declaradas en el estilo) y enciende las capas sólo en 2D (`visible`). */
export function pintarRadiosDeEntrada(mapa: maplibregl.Map, nodos: readonly NodoConRadio[], visible: boolean) {
  const { radios, hilos } = datosDeRadios(nodos)
  volcarSiCambia(mapa.getSource(FUENTE_RADIOS_2D) as maplibregl.GeoJSONSource | undefined, radios)
  volcarSiCambia(mapa.getSource(FUENTE_HILOS_2D) as maplibregl.GeoJSONSource | undefined, hilos)
  const v = visible ? 'visible' : 'none'
  for (const id of CAPAS_RADIOS_2D) {
    if (mapa.getLayer(id) && mapa.getLayoutProperty(id, 'visibility') !== v) mapa.setLayoutProperty(id, 'visibility', v)
  }
}
