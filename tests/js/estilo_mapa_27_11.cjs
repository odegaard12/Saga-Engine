// 27/11: el estilo base del mapa evaluado de verdad (no como texto): el maxzoom del satélite con y sin «pocos datos»
// y las capas de la guía. Imprime un JSON que comprueba tests/test_mapa_nitido_27_11.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const e = crearEntorno()
const estilo = e.cargar('src/player/components/mapa/estilo.ts')
const cache = e.cargar('src/player/offline/mapTileCache.ts')

const normal = estilo.estiloBase()
e.sandbox.navigator.connection = { saveData: true }
const ahorro = estilo.estiloBase()
const raster = normal.sources['saga-raster']

const capa = (id) => normal.layers.find((l) => l.id === id)
console.log(
  JSON.stringify({
    maxzoom: raster.maxzoom,
    tiles: raster.tiles,
    cerca: normal.sources['saga-raster-cerca'],
    cercaAhorro: 'saga-raster-cerca' in ahorro.sources,
    capaCerca: capa('saga-raster-cerca-capa'),
    sombras: capa('saga-sombras').paint['hillshade-exaggeration'],
    satelite: cache.ZOOM_MAXIMO_SATELITE,
    inclinado: cache.ZOOM_MAXIMO_INCLINADO,
    descargado: cache.ZOOM_MAXIMO_DESCARGADO,
    corredores: cache.CORREDORES,
    rangoZ19: cache.rangoDeTesela('corridor-z19'),
    rangoZ18: cache.rangoDeTesela('corridor-z18'),
    orden: normal.layers.map((l) => l.id).filter((id) => id.startsWith('saga-guia') || id.startsWith('saga-raster')),
    borde: capa('saga-guia-borde'),
    guia: capa('saga-guia-capa'),
    sinCamino: capa('saga-guia-sin-camino'),
  })
)
