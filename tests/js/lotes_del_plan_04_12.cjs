// Las URL de lote del plan ENTERO que calcula el móvil (urlsDeLotesDelPlan), para unos nodos por la entrada estándar:
// {nodos, mapa3d, relieve, teselas}. Las compara tests/test_precalentado_04_12.py con las del servidor (plan_lotes.py).
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const { nodos, mapa3d, relieve, teselas } = JSON.parse(require('fs').readFileSync(0, 'utf8'))
const e = crearEntorno()
const mapa = e.cargar('src/player/offline/mapTileCache.ts')
mapa.fijarVersionDelMapa3d(mapa3d, { relieve, teselas })
process.stdout.write(JSON.stringify(mapa.urlsDeLotesDelPlan(nodos)))
