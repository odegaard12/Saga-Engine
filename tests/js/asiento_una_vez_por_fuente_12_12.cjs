// 12/12/2026: asientoDeSimbolos mide el punto medio de cada FUENTE una vez por llamada, no una por capa.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const A = crearEntorno().cargar('src/player/components/mapa/asientoDeSimbolos.ts')
const puntos = Array.from({ length: 30 }, (_, i) => [-8.7 + i * 1e-5, 42.6 + i * 1e-5])
const dato = { features: puntos.map((c) => ({ geometry: { type: 'Point', coordinates: c } })) }
const capas = []
for (const [fuente, n] of [['nodos', 9], ['jugadores', 4]]) {
  for (let i = 0; i < n; i += 1) capas.push({ id: `${fuente}-${i}`, type: 'symbol', source: fuente, layout: { 'symbol-height-offset': 2 } })
}
let project = 0
let cotas = 0
const puestos = {}
const mapa = {
  getStyle: () => ({ layers: capas }),
  setPaintProperty: (id, prop, v) => { if (prop === 'icon-translate') puestos[id] = v },
  getCenter: () => ({ lng: -8.7, lat: 42.6 }),
  getZoom: () => 18,
  getPitch: () => 60,
  getBearing: () => 0,
  getCanvas: () => ({ clientWidth: 390, clientHeight: 664 }),
  getVerticalFieldOfView: () => 36.87,
  queryTerrainElevation: () => { cotas += 1; return 0 },
  getSource: () => ({ serialize: () => ({ data: dato }) }),
  project: () => { project += 1; return { x: 100, y: 100 } },
}
A.crearAsientoDeSimbolos(mapa).poner()
const mismos = capas.filter((c) => c.source === 'nodos').every((c) => JSON.stringify(puestos[c.id]) === JSON.stringify(puestos['nodos-0']))
process.stdout.write(JSON.stringify({ project, cotas, capas: capas.length, puntos: puntos.length, mismos, puestas: Object.keys(puestos).length }))
