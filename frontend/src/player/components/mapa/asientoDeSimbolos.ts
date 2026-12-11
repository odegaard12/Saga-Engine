/**
 * 11/12 (Óscar: «la foto y la tarjeta del nodo no se quedan clavadas a su sitio al ampliar, girar o inclinar»): los símbolos del
 * mapa (retratos, tarjetas y monedas de los nodos, fotos) se levantan del suelo (`symbol-height-offset`, ALTURA_*_M) para que
 * su anclaje no se esconda en la malla del relieve. Con el mapa inclinado esa altura los sube en pantalla
 * `altura · sen(inclinación) · píxeles por metro` (medido: 5-6 px a z19,5 y 65° con 0,5 m; 25 px con los 2 m de los nodos), y el
 * símbolo quedaba por encima de `map.project(coordenada)`. Aquí se les resta con un `icon-translate` en píxeles (sin
 * transición), recalculado con el zoom, la inclinación y la latitud. Cenital, el desplazamiento es 0 y todo queda como antes.
 *
 * No toca: lo tumbado en el suelo (`icon-pitch-alignment: map`, donde está el halo de entrada: polígonos) ni la moneda 3D flotante
 * (`CAPA_NODOS_MONEDA`, que sube y baja a propósito).
 */
import type * as maplibregl from 'maplibre-gl'
import { CAPA_NODOS_MONEDA, METROS_POR_PX_Z0 } from './capas'

type Capa = { id: string; h: number }

/** Píxeles que sube en pantalla algo levantado `h` metros (a la altura del centro de la pantalla). */
export function subidaEnPantallaPx(h: number, zoom: number, inclinacionGrados: number, lat: number): number {
  const pxPorM = 2 ** zoom / (METROS_POR_PX_Z0 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)))
  return h * Math.sin((inclinacionGrados * Math.PI) / 180) * pxPorM
}

export function crearAsientoDeSimbolos(mapa: maplibregl.Map): { poner: () => void; olvidar: () => void } {
  let capas: Capa[] = []
  let cuantas = -1
  const ultimo = new Map<string, number>()
  const refrescar = () => {
    const todas = mapa.getStyle()?.layers ?? []
    if (todas.length === cuantas) return
    cuantas = todas.length
    ultimo.clear()
    capas = []
    for (const l of todas as unknown as { id: string; type: string; layout?: Record<string, unknown> }[]) {
      const h = l.layout?.['symbol-height-offset']
      if (l.type !== 'symbol' || typeof h !== 'number' || h <= 0 || l.id === CAPA_NODOS_MONEDA) continue
      if (l.layout?.['icon-pitch-alignment'] === 'map') continue
      capas.push({ id: l.id, h })
      mapa.setPaintProperty(l.id, 'icon-translate-transition', { duration: 0, delay: 0 })
      // Por defecto el desplazamiento es «del mapa» (gira con el rumbo y se achata con la inclinación): ha de ser de la pantalla.
      mapa.setPaintProperty(l.id, 'icon-translate-anchor', 'viewport')
    }
  }
  return {
    poner() {
      try {
        refrescar()
        const zoom = mapa.getZoom()
        const pitch = mapa.getPitch()
        const lat = mapa.getCenter().lat
        for (const c of capas) {
          const y = Math.round(subidaEnPantallaPx(c.h, zoom, pitch, lat) * 10) / 10
          if (ultimo.get(c.id) === y) continue
          ultimo.set(c.id, y)
          mapa.setPaintProperty(c.id, 'icon-translate', [0, y])
        }
      } catch {
        // Estilo a medias: se aplica en el siguiente evento.
      }
    },
    olvidar() {
      cuantas = -1
    },
  }
}
