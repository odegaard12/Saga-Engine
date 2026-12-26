// (El disco mide unos 17 px a esos zooms: a 20 px de centro a centro no se tocan.)
// 25/12: los iconos de los grupos de nodos, siempre en un nodo suyo y sin pisarse entre sí, en una ruta en curva y a todos los zooms. Lo comprueba tests/test_separados_25_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const N = ent.cargar('src/player/components/repartoDeNodos.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const LAT = 42.5
const kLon = 111320 * Math.cos((LAT * Math.PI) / 180)
const rutas = {
  curva: Array.from({ length: 10 }, (_, i) => [2500 * Math.cos((i / 9) * 4.6), 2500 * Math.sin((i / 9) * 4.6)]),
  recta: Array.from({ length: 12 }, (_, i) => [i * 260, i * 120]),
}
const out = { fuera: 0, pisados: 0, casos: 0, minimoPx: Infinity }
for (const r of Object.values(rutas)) {
  const nodos = r.map(([e, n], i) => ({ clave: String(i), lat: LAT + n / 111320, lon: -3.6 + e / kLon }))
  for (let z = 8; z < 13; z += 0.05) {
    const c = N.agruparNodosLejos(nodos, z)
    out.casos += c.length
    for (const g of c) if (!g.miembros.some((k) => nodos[Number(k)].lat === g.lat && nodos[Number(k)].lon === g.lon)) out.fuera += 1
    for (let a = 0; a < c.length; a += 1) for (let b = a + 1; b < c.length; b += 1) {
      const px = Math.hypot((c[a].lon - c[b].lon) * kLon, (c[a].lat - c[b].lat) * 111320) / J.metrosPorPixel(z, LAT)
      out.minimoPx = Math.min(out.minimoPx, px)
      if (px < 20) out.pisados += 1
    }
  }
}
process.stdout.write(JSON.stringify(out))
