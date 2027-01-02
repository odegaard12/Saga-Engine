/**
 * 02/01: con relieve, MapLibre pinta el suelo (foto, sombras, camino) en losetas que guarda de un fotograma al siguiente. Pero las tira
 * TODAS a cada cambio de estilo de cualquier capa, y las de debajo a cada tesela de cualquier fuente (`_handleTerrainDataEvent`), aunque
 * sea la opacidad de una foto o la posición de un jugador, que no van en el suelo. Ampliando, girando o festejando un nodo se repintaban
 * 12-19 losetas de 1024 px en casi cada fotograma. Aquí sólo pasa el aviso si ha cambiado algo que va pintado en ellas.
 * Son campos internos de MapLibre: si no están (otra versión), se queda como venía.
 */
import type * as maplibregl from 'maplibre-gl'

/** Los tipos de capa que van dentro de las losetas (`LAYERS_TO_TEXTURES`, render_to_texture.ts). */
const DEL_SUELO = new Set(['background', 'fill', 'line', 'raster', 'hillshade', 'color-relief'])

type Tesela = { tileID?: { overscaledZ: number; canonical: { z: number } } }
type Aviso = { dataType?: string; sourceId?: string; tile?: Tesela | null }
type Oyente = (e: Aviso) => void
type Capa = { type: string; source?: string; visibility?: string; serialize(): unknown }
type Estilo = {
  _order?: string[]
  _layers?: Record<string, Capa>
  getGlobalState?(): Record<string, unknown>
  on(tipo: 'data', f: Oyente): unknown
  off(tipo: 'data', f: Oyente): unknown
}
type Interno = { style?: Estilo; _terrainDataCallback?: Oyente; getTerrain(): { source: string } | null }

/** Las capas del suelo que se ven, en su orden. */
const capasDelSuelo = (estilo: Estilo): Capa[] =>
  (estilo._order ?? [])
    .map((id) => estilo._layers?.[id])
    .filter((c): c is Capa => Boolean(c && DEL_SUELO.has(c.type) && c.visibility !== 'none'))

/** Todo lo que decide cómo se pinta el suelo: sus capas visibles, en su orden, y los valores globales que usan. */
function firmaDelSuelo(estilo: Estilo): string {
  const capas = JSON.stringify(capasDelSuelo(estilo).map((c) => c.serialize()))
  const usados = new Set([...capas.matchAll(/"global-state","([^"]+)"/g)].map((m) => m[1]))
  if (usados.size === 0) return capas
  const valores = estilo.getGlobalState?.() ?? {}
  return capas + JSON.stringify([...usados].map((k) => valores[k]))
}

/** Pone el filtro en el relieve de ahora y en el de cada estilo que venga. Devuelve cómo soltarlo. */
export function conservarSueloPintado(mapa: maplibregl.Map): () => void {
  const interno = mapa as unknown as Interno
  const mios = new WeakSet<Oyente>()
  const poner = () => {
    const estilo = interno.style
    const original = interno._terrainDataCallback
    if (!estilo?._order || !estilo._layers || !original || mios.has(original)) return
    let firma: string | null = null
    const filtrado: Oyente = (e) => {
      if (e.dataType === 'style') {
        const ahora = firmaDelSuelo(estilo)
        if (ahora === firma) return
        firma = ahora
      } else if (e.tile && e.sourceId !== interno.getTerrain()?.source) {
        const suyas = capasDelSuelo(estilo).filter((c) => c.source === e.sourceId)
        if (suyas.length === 0) return
        // MapLibre sólo tira las losetas emparentadas con esta tesela, y no reconoce a las suyas si va ampliada por encima de su último
        // nivel (la guía y los radios, siempre de cerca): se quedaba pintado el radio del nodo ya hecho. Y las sombras de una tesela de relieve
        // retocan también los bordes de sus vecinas. En los dos casos, todo.
        const id = e.tile.tileID
        if (suyas.some((c) => c.type === 'hillshade') || (id && id.overscaledZ > id.canonical.z)) return original({ dataType: 'style' })
      }
      original(e)
    }
    mios.add(filtrado)
    estilo.off('data', original)
    estilo.on('data', filtrado)
    interno._terrainDataCallback = filtrado
  }
  poner()
  mapa.on('terrain', poner)
  return () => mapa.off('terrain', poner)
}
