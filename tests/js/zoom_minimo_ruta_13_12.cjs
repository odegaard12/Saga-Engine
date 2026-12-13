// 13/12: zoom mínimo según la ruta, con la función REAL de movimientoDeCamara.ts. Rutas de ejemplo en Catoira (42,6 N), caja de lado `km`.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const c = crearEntorno().cargar('src/player/components/movimientoDeCamara.ts')
const caja = (kmEste, kmNorte) => [[-8.7, 42.6], [-8.7 + kmEste / (111.32 * Math.cos((42.6 * Math.PI) / 180)), 42.6 + kmNorte / 111.32]]
const out = {}
for (const [n, e, no] of [['2km', 2, 2], ['10km_este', 10, 1], ['10km_norte', 1, 10], ['30km', 30, 30], ['200km', 200, 200]]) {
  out[n] = [[390, 844], [360, 780]].map(([w, h]) => c.zoomMinimoParaRuta(caja(e, no), w, h))
}
out.vacia = c.zoomMinimoParaRuta([], 390, 844)
console.log(JSON.stringify(out))
