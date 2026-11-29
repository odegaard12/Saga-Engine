// 29/11 (el organizador eligió la C, «estación»): la estación cabe en los radios de obstáculo del reparto y del halo, y el radio
// de entrada se pinta a su tamaño real en metros. Lo comprueba tests/test_nodos_estacion_29_11.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const e = crearEntorno()
const F = e.cargar('src/player/components/mapa/fichaDeNodo.ts')
const J = e.cargar('src/player/components/jugadoresEnMapa.ts')
const R = e.cargar('src/player/components/mapa/radiosDeEntrada.ts')
const out = { cabe: {}, radios: {} }
for (const est of ['hecho', 'actual', 'siguiente', 'pendiente', 'oro']) {
  out.cabe[est] = { alcance: F.alcanceDeFicha(est), obstaculo: J.radioDeMonedaPx(est) }
}
const C = { lat: 40.41, lon: -3.68 }
const mLon = 111320 * Math.cos((C.lat * Math.PI) / 180)
const n = (dn, de, extra) => ({ lat: C.lat + dn / 111320, lon: C.lon + de / mLon, tipo: 'qr', siguiente: false, ...extra })
const nodos = [
  n(0, 0, { radio: 30, estado: 'hecho', sitio: { lat: C.lat, lon: C.lon } }),
  n(100, 0, { radio: 35, estado: 'actual', sitio: { lat: C.lat + 100 / 111320, lon: C.lon } }),
  n(200, 0, { radio: 25, estado: 'pendiente', siguiente: true, sitio: { lat: C.lat + 205 / 111320, lon: C.lon } }),
  n(300, 0, { radio: 30, estado: 'pendiente', sitio: { lat: C.lat + 300 / 111320, lon: C.lon } }),
]
const d = R.datosDeRadios(nodos)
out.radios.niveles = d.radios.features.map((f) => f.properties.nivel)
// Distancia (m) de cada vértice al centro: debe ser el radio del nodo.
out.radios.error = d.radios.features.map((f, i) => {
  const nodo = nodos.filter((x) => x.estado !== 'hecho')[i]
  const v = f.geometry.coordinates[0]
  return Math.max(...v.map(([lo, la]) => Math.abs(Math.hypot((la - nodo.lat) * 111320, (lo - nodo.lon) * mLon) - nodo.radio)))
})
out.radios.hilos = d.hilos.features.map((f) => f.properties.t)
process.stdout.write(JSON.stringify(out))
