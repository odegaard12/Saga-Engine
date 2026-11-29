// 28/11/2026 (organizador, captura de la ruta entera: «unos nodos se ven y otros son un disco negro con un 2»): viendo la
// ruta (lejos, desde z13) cada nodo con su moneda, repartidos con tope y apartados de tu retrato, que no se mueve; sólo
// más lejos se agrupa. Lo comprueba tests/test_ruta_entera_28_11.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const e = crearEntorno()
const j = e.cargar('src/player/components/jugadoresEnMapa.ts')
const r = e.cargar('src/player/components/repartoDeNodos.ts')
const B = { lat: 40.4153, lon: -3.6845 }
const mLon = 111320 * Math.cos((B.lat * Math.PI) / 180)
const p = (n, ee) => ({ lat: B.lat + n / 111320, lon: B.lon + ee / mLon })
const metros = (a, b) => Math.hypot((a.lon - b.lon) * mLon, (a.lat - b.lat) * 111320)
// Tres en el mismo sitio y uno a 15 m: a z15 se taparían.
const nodos = [{ clave: '0', ...p(0, 0) }, { clave: '1', ...p(0, 0) }, { clave: '2', ...p(0, 0) }, { clave: '3', ...p(15, 10) }]
const z = 15
const D = j.tamanoDeNodoPx(z).ancho
const mpp = j.metrosPorPixel(z, B.lat)
const sitios = r.repartirNodos(nodos, z, 0, 0, false)
const dibujado = nodos.map((n) => sitios.get(n.clave) ?? n)
let minPx = Infinity
let maxDesvioMonedas = 0
for (let a = 0; a < dibujado.length; a += 1) {
  maxDesvioMonedas = Math.max(maxDesvioMonedas, metros(dibujado[a], nodos[a]) / mpp / D)
  for (let c = a + 1; c < dibujado.length; c += 1) minPx = Math.min(minPx, metros(dibujado[a], dibujado[c]) / mpp)
}
// Tu retrato encima del nodo 3: la moneda se aparta (y tú no sales en el resultado).
const yo = { clave: 'yo', ...p(15, 10), tamano: 1.2 }
const conYo = r.repartirNodos([nodos[3]], z, 0, 0, false, [yo])
const out = {
  agrupar: [10, 12, 12.99, 13, 15, 15.9].map((zz) => r.agruparNodosA(zz)),
  separacionMinimaEnMonedas: minPx / D,
  desvioMaximoEnMonedas: maxDesvioMonedas,
  yoNoSale: !conYo.has('yo'),
  apartadoDeTiEnMonedas: metros(conYo.get('3') ?? nodos[3], yo) / mpp / D,
  sinFijosIgual: JSON.stringify([...r.repartirNodos(nodos, z, 0, 0, false, [])]) === JSON.stringify([...sitios]),
}
process.stdout.write(JSON.stringify(out))
