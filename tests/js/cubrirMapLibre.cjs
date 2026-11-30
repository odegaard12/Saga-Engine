// 30/11 (offline total): las teselas que MapLibre pide para una vista, con SU código (`coveringTiles` de
// frontend/node_modules/maplibre-gl/src, empaquetado una vez con rolldown en la carpeta temporal). Así la prueba no se
// inventa qué pide el mapa: si MapLibre cambia su reparto de teselas en otra versión, la prueba lo ve.
//
//   const { teselasDeLaVista } = require('./cubrirMapLibre.cjs')
//   teselasDeLaVista({ lon, lat, zoom, pitch, bearing, ancho, alto }, { tileSize, minzoom, maxzoom, roundZoom })
//     → [[z, x, y], ...]
'use strict'

const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')

const FRONT = path.resolve(__dirname, '..', '..', 'frontend')
const MAPLIBRE = path.join(FRONT, 'node_modules', 'maplibre-gl')
const version = JSON.parse(fs.readFileSync(path.join(MAPLIBRE, 'package.json'), 'utf8')).version
const SRC = path.join(MAPLIBRE, 'src').split(path.sep).join('/')
const ENTRADA = `
import {MercatorTransform} from '${SRC}/geo/projection/mercator_transform.ts'
import {coveringTiles, createCalculateTileZoomFunction} from '${SRC}/geo/projection/covering_tiles.ts'
import {LngLat} from '${SRC}/geo/lng_lat.ts'
export function cubrir(v, f) {
  const t = new MercatorTransform({minZoom: 0, maxZoom: 24, minPitch: 0, maxPitch: 85, renderWorldCopies: true})
  t.resize(v.ancho, v.alto)
  // El zoom ANTES que el centro: a zoom 0 el mundo no llena la pantalla y la transformación lleva el centro al ecuador.
  t.setZoom(v.zoom)
  t.setPitch(v.pitch)
  t.setBearing(v.bearing)
  t.setCenter(new LngLat(v.lon, v.lat))
  // f.lod = [maxZoomLevelsOnScreen, tileCountMaxMinRatio] de map.setSourceTileLodParams (sin él, los de MapLibre).
  const calculateTileZoom = f.lod ? createCalculateTileZoomFunction(f.lod[0], f.lod[1]) : undefined
  // El mapa del juego lleva SIEMPRE relieve (estilo.terrain): con él MapLibre baja el zoom de las teselas lejanas
  // (allowVariableZoom). Un relieve plano basta para eso; la altura del monte apenas mueve qué teselas se ven.
  const terrain = f.terreno ? {getMinMaxElevation: () => ({minElevation: 0, maxElevation: 0})} : undefined
  return coveringTiles(t, {tileSize: f.tileSize, minzoom: f.minzoom, maxzoom: f.maxzoom, roundZoom: f.roundZoom, reparseOverscaled: false, calculateTileZoom, terrain})
    .map((id) => [id.canonical.z, id.canonical.x, id.canonical.y])
}
`
const huella = require('crypto').createHash('sha1').update(ENTRADA).digest('hex').slice(0, 10)
const SALIDA = path.join(os.tmpdir(), `saga-cubrir-maplibre-${version}-${huella}.cjs`)

function empaquetar() {
  if (fs.existsSync(SALIDA)) return
  const entrada = path.join(os.tmpdir(), `saga-cubrir-entrada-${process.pid}.ts`)
  fs.writeFileSync(entrada, ENTRADA)
  try {
    const temporal = `${SALIDA}.${process.pid}`
    const guion = `require('rolldown').build({input: ${JSON.stringify(entrada)}, output: {format: 'cjs', file: ${JSON.stringify(temporal)}}, platform: 'node', logLevel: 'silent'}).catch((e) => { console.error(e.message); process.exit(1) })`
    execFileSync(process.execPath, ['-e', guion], { cwd: FRONT, stdio: ['ignore', 'ignore', 'inherit'] })
    fs.renameSync(temporal, SALIDA)
  } finally {
    fs.rmSync(entrada, { force: true })
  }
}

empaquetar()
const { cubrir } = require(SALIDA)

function teselasDeLaVista(vista, fuente) {
  return cubrir(vista, fuente)
}

module.exports = { teselasDeLaVista, version }
