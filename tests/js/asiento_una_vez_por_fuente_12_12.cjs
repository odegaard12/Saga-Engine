// 12/12/2026: asientoDeSimbolos mide el punto medio de cada FUENTE una vez por llamada, no una por capa.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const A = crearEntorno().cargar('src/player/components/mapa/asientoDeSimbolos.ts')
const puntos = Array.from({ length: 30 }, (_, i) => [-3.7 + i * 1e-5, 42.6 + i * 1e-5])
const dato = { features: puntos.map((c) => ({ geometry: { type: 'Point', coordinates: c } })) }
const capas = []
for (const [fuente, n] of [['nodos', 9], ['jugadores', 4]]) {
  for (let i = 0; i < n; i += 1) capas.push({ id: `${fuente}-${i}`, type: 'symbol', source: fuente, layout: { 'symbol-height-offset': 2 } })
}
let project = 0
let cotas = 0
const puestos = {}
let estilos = 0
let pinturas = 0
let rumbo = 0
const mapa = {
  getStyle: () => { estilos += 1; return { layers: capas } },
  getLayersOrder: () => capas.map((c) => c.id),
  getPaintProperty: (id, prop) => (prop === 'icon-translate' ? puestos[id] : undefined),
  setPaintProperty: (id, prop, v) => { pinturas += 1; if (prop === 'icon-translate') puestos[id] = v },
  getCenter: () => ({ lng: -3.7, lat: 42.6 }),
  getZoom: () => 18,
  getPitch: () => 60,
  getBearing: () => rumbo,
  getCanvas: () => ({ clientWidth: 390, clientHeight: 664 }),
  getVerticalFieldOfView: () => 36.87,
  queryTerrainElevation: () => { cotas += 1; return 0 },
  getSource: () => ({ serialize: () => ({ data: dato }) }),
  project: () => { project += 1; return { x: 100, y: 100 } },
}
const asiento = A.crearAsientoDeSimbolos(mapa)
asiento.poner()
const mismos = capas.filter((c) => c.source === 'nodos').every((c) => JSON.stringify(puestos[c.id]) === JSON.stringify(puestos['nodos-0']))
const primera = { project, cotas }
// 25/12: girando, el estilo no se vuelve a copiar; el `styledata` que provoca él mismo no repite nada; un estilo rehecho, sí.
for (let i = 1; i <= 10; i += 1) { rumbo = i * 9; asiento.poner() }
const girando = estilos
pinturas = 0
asiento.poner()
const repetidas = pinturas
for (const k of Object.keys(puestos)) delete puestos[k]
asiento.poner()
const rehecho = { estilos: estilos - girando, puestas: Object.keys(puestos).length }
// 27/12: en un gesto, con la cámara donde estaba no se vuelve a proyectar nada; si se mueve, sí; en reposo, siempre.
const cuenta = (f) => { const a = project; f(); return project - a }
const quieta = cuenta(() => asiento.poner(true))
rumbo += 5
const movida = cuenta(() => asiento.poner(true))
const reposo = cuenta(() => asiento.poner())
process.stdout.write(JSON.stringify({ quieta, movida, reposo, girando, repetidas, rehecho, ...primera, capas: capas.length, puntos: puntos.length, mismos, puestas: Object.keys(puestos).length }))
