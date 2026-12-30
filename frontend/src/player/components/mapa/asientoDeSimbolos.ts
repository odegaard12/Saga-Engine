/**
 * 11/12 (Óscar: «la foto y la tarjeta del nodo no se quedan clavadas a su sitio al ampliar, girar o inclinar»): los símbolos del
 * mapa (retratos, tarjetas y monedas de los nodos, fotos) se levantan del suelo (`symbol-height-offset`, ALTURA_*_M) para que
 * su anclaje no se esconda en la malla del relieve. Con la cámara en perspectiva ese levantamiento los mueve en pantalla, y no
 * lo mismo en todas partes: más cuanto más cerca de la cámara (abajo) y hacia fuera si están a un lado, aun cenital.
 *
 * Aquí se compensa con un `icon-translate` en el plano del mapa (`anchor: 'map'`, px del mundo a este zoom: lo que dibuja
 * MapLibre es `a_pos + u_translation` en el suelo y SOLO después sube `ele`). El símbolo levantado `H` y desplazado por `g` cae
 * donde cae el punto del suelo si `g` es el punto donde el rayo cámara-suelo corta el plano elevado menos el punto:
 *     g = H · (cámara - punto)_xy / (altura de la cámara sobre el suelo del punto)
 * (lo que antes se restaba, `H · sen(inclinación)` en «píxeles de pantalla», no era una distancia en el suelo y se quedaba corto).
 * El desplazamiento es uno por capa, calculado en el punto medio de los símbolos de la capa que caen en pantalla (los de su fuente); sin transición.
 *
 * No toca: lo tumbado en el suelo (`icon-pitch-alignment: map`, donde está el halo de entrada: polígonos) ni la moneda 3D flotante
 * (`CAPA_NODOS_MONEDA`, que sube y baja a propósito).
 *
 * 29/12: por aquí va también lo que la foto de un nodo baja desde el centro de su moneda (`PRENDIDA_BAJO_EL_CENTRO_PX`): siempre abajo en la pantalla, con el zoom y el
 * rumbo de cada fotograma, y con la misma compensación que la moneda: no se despegan.
 */
import type * as maplibregl from 'maplibre-gl'
import { factorDeTamanoDeNodo } from '../../avatares3d/mixamo/lodAvatares'
import { CAPA_FOTOS_NODO, CAPA_NODOS_MONEDA, FUENTE_NODOS_ICONOS } from './capas'
import { PRENDIDA_BAJO_EL_CENTRO_PX } from './cartelDeFoto'

type Capa = { id: string; h: number; fuente: string }
const METROS_ECUADOR = 40075016.686
const aMercator = (lon: number, lat: number) => ({
  x: (lon + 180) / 360,
  y: (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2,
})

export type VistaDeAsiento = {
  zoom: number
  inclinacion: number // grados
  rumbo: number // grados
  alto: number // alto del lienzo, px CSS
  fov: number // campo de visión vertical, radianes
  centro: { lon: number; lat: number; cotaM: number }
}

/** Desplazamiento (px del mundo, x al este e y al sur) que, aplicado en el suelo, deja un símbolo de `h` metros sobre `punto` en la pantalla de `punto`. */
export function compensacionDeAltura(h: number, v: VistaDeAsiento, punto: { lon: number; lat: number; cotaM: number }): [number, number] {
  const mundo = 512 * 2 ** v.zoom
  const pxPorM = mundo / (METROS_ECUADOR * Math.max(0.05, Math.cos((punto.lat * Math.PI) / 180)))
  const dist = (0.5 / Math.tan(v.fov / 2)) * v.alto // cámara-centro, px
  const th = (v.inclinacion * Math.PI) / 180
  const rb = (v.rumbo * Math.PI) / 180
  const c = aMercator(v.centro.lon, v.centro.lat)
  const p = aMercator(punto.lon, punto.lat)
  // La cámara, detrás del centro respecto a donde mira (Mercator: x al este, y al sur).
  const camX = c.x * mundo - dist * Math.sin(th) * Math.sin(rb)
  const camY = c.y * mundo + dist * Math.sin(th) * Math.cos(rb)
  const sobreElSuelo = Math.max(1, dist * Math.cos(th) + (v.centro.cotaM - punto.cotaM) * pxPorM)
  const k = (h * pxPorM) / sobreElSuelo
  return [k * (camX - p.x * mundo), k * (camY - p.y * mundo)]
}

export function crearAsientoDeSimbolos(mapa: maplibregl.Map): { poner: (soloSiCambia?: boolean) => void } {
  let capas: Capa[] = []
  let orden = ''
  /** La cámara de la última cuenta: con la misma no se repite (ver `poner`). */
  let vistaPuesta = ''
  const ultimo = new Map<string, string>()
  const refrescar = () => {
    // `getStyle()` copia el estilo entero: sólo si cambian las capas o si el estilo se rehízo (sin nuestro desplazamiento).
    const ahora = mapa.getLayersOrder().join()
    if (ahora === orden && capas.every((c) => mapa.getPaintProperty(c.id, 'icon-translate') !== undefined)) return
    const todas = mapa.getStyle()?.layers ?? []
    orden = ahora
    ultimo.clear()
    vistaPuesta = ''
    capas = []
    for (const l of todas as unknown as { id: string; type: string; layout?: Record<string, unknown>; source?: string }[]) {
      const h = l.layout?.['symbol-height-offset']
      if (l.type !== 'symbol' || typeof h !== 'number' || h <= 0 || l.id === CAPA_NODOS_MONEDA) continue
      if (l.layout?.['icon-pitch-alignment'] === 'map') continue
      capas.push({ id: l.id, h, fuente: l.id === CAPA_FOTOS_NODO ? FUENTE_NODOS_ICONOS : (l.source ?? '') })
      mapa.setPaintProperty(l.id, 'icon-translate-transition', { duration: 0, delay: 0 })
      // En el plano del mapa y sin girar con el rumbo: el desplazamiento ya viene calculado en ejes del mundo.
      mapa.setPaintProperty(l.id, 'icon-translate-anchor', 'map')
    }
  }
  const cota = (lon: number, lat: number) => mapa.queryTerrainElevation({ lng: lon, lat }) ?? 0
  // Los puntos de cada fuente (por proyección: la consulta de lo dibujado no vale en algunos móviles con relieve), guardados por su dato.
  const puntos = new WeakMap<object, [number, number][]>()
  const puntosDe = (fuente: string): [number, number][] => {
    const dato = (mapa.getSource(fuente) as unknown as { serialize?: () => { data?: unknown } } | undefined)?.serialize?.().data
    if (!dato || typeof dato !== 'object') return []
    let lista = puntos.get(dato)
    if (!lista) {
      const fs = (dato as { features?: { geometry?: { type?: string; coordinates?: [number, number] } }[] }).features ?? []
      lista = fs.flatMap((f) => (f.geometry?.type === 'Point' && f.geometry.coordinates ? [f.geometry.coordinates] : []))
      puntos.set(dato, lista)
    }
    return lista
  }
  return {
    /**
     * 27/12: con `soloSiCambia` (cada fotograma de un gesto) no se repite con la cámara donde estaba: el `styledata` que provoca este mismo cambio volvía
     * a proyectarlo todo, y con el relieve cada proyección es cara (medido: un cuarto del tirón al acercar). En reposo, siempre (pudo llegar alguien).
     */
    poner(soloSiCambia = false) {
      try {
        refrescar()
        const centro = mapa.getCenter()
        const camara = [centro.lng, centro.lat, mapa.getZoom(), mapa.getPitch(), mapa.getBearing(), mapa.getCanvas().clientHeight].join()
        if (soloSiCambia && camara === vistaPuesta) return
        vistaPuesta = camara
        const vista: VistaDeAsiento = {
          zoom: mapa.getZoom(),
          inclinacion: mapa.getPitch(),
          rumbo: mapa.getBearing(),
          alto: mapa.getCanvas().clientHeight,
          fov: mapa.getVerticalFieldOfView() * (Math.PI / 180),
          centro: { lon: centro.lng, lat: centro.lat, cotaM: cota(centro.lng, centro.lat) },
        }
        const ancho = mapa.getCanvas().clientWidth
        const alto = vista.alto
        // 12/12: varias capas comparten fuente (nodos, retratos): el punto medio y su cota se miden UNA vez por fuente y fotograma
        // (antes, una por capa: ~4 veces más `project`, cada uno con su consulta de relieve, en cada fotograma de gesto).
        const medios = new Map<string, { lon: number; lat: number; cotaM: number }>()
        for (const c of capas) {
          // El punto medio de los símbolos de la fuente que caen en pantalla; sin ninguno, el centro.
          let medio = medios.get(c.fuente)
          if (!medio) {
            let lon = 0
            let lat = 0
            let n = 0
            for (const [x, y] of puntosDe(c.fuente)) {
              const p = mapa.project([x, y])
              if (p.x < 0 || p.y < 0 || p.x > ancho || p.y > alto) continue
              lon += x
              lat += y
              n += 1
            }
            if (!n) {
              lon = centro.lng
              lat = centro.lat
            } else {
              lon /= n
              lat /= n
            }
            medio = { lon, lat, cotaM: cota(lon, lat) }
            medios.set(c.fuente, medio)
          }
          const [cx, cy] = compensacionDeAltura(c.h, vista, medio)
          const baja = c.id === CAPA_FOTOS_NODO ? PRENDIDA_BAJO_EL_CENTRO_PX * factorDeTamanoDeNodo(vista.zoom) : 0
          const rumbo = (vista.rumbo * Math.PI) / 180
          const x = Math.round((cx - baja * Math.sin(rumbo)) * 10) / 10
          const y = Math.round((cy + baja * Math.cos(rumbo)) * 10) / 10
          const valor = `${x},${y}`
          if (ultimo.get(c.id) === valor) continue
          ultimo.set(c.id, valor)
          mapa.setPaintProperty(c.id, 'icon-translate', [x, y])
        }
      } catch {
        // Estilo a medias: se aplica en el siguiente evento.
      }
    },
  }
}
