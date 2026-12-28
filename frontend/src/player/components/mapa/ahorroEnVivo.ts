import type * as maplibregl from 'maplibre-gl'
import { ahorroActivo, EVENTO_AHORRO } from '../conmutadoresMapa'
import { CAPA_SOMBRAS } from './capas'
import { ponerDensidad, repintar, type LigeroDelMapa } from './movimientoLigero'

/**
 * 27/12: el ahorro de batería se aplica al mapa YA abierto: tope de densidad 2 (un iPhone dibuja a 3: 2,25 veces más
 * píxeles) y sin sombreado de laderas. Las casas las quita el medidor de los avatares, que en ahorro va en «baja».
 * Con la cámara en marcha se espera a que pare: ahí la densidad la lleva `movimientoLigero`. (A `idle` no se puede
 * esperar: con nodos animados el mapa no llega nunca.)
 */
export function aplicarAhorroEnVivo(mapa: maplibregl.Map, ligero: Pick<LigeroDelMapa, 'pausar'>): () => void {
  const aplicar = () => {
    const ahorro = ahorroActivo(window.localStorage)
    const visibilidad = ahorro ? 'none' : 'visible'
    if (mapa.getLayer(CAPA_SOMBRAS) && (mapa.getLayoutProperty(CAPA_SOMBRAS, 'visibility') ?? 'visible') !== visibilidad) {
      mapa.setLayoutProperty(CAPA_SOMBRAS, 'visibility', visibilidad)
    }
    const dispositivo = window.devicePixelRatio || 1
    const quiere = ahorro ? Math.min(dispositivo, 2) : dispositivo
    ligero.pausar(true) // devuelve su densidad, si la tenía bajada
    if (mapa.getPixelRatio() !== quiere) {
      ponerDensidad(mapa, ahorro ? quiere : null)
      repintar(mapa)
    }
    ligero.pausar(false)
  }
  const alCambiar = () => {
    mapa.off('moveend', aplicar)
    if (mapa.isMoving()) mapa.once('moveend', aplicar)
    else aplicar()
  }
  window.addEventListener(EVENTO_AHORRO, alCambiar)
  return () => {
    window.removeEventListener(EVENTO_AHORRO, alCambiar)
    mapa.off('moveend', aplicar)
  }
}
