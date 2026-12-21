// 21/12/2026 (iPhone: «al desampliar, algunos nodos se ven antes que otros… el 2 se reubica a veces»): tres rutas inventadas, de z8 a z17. Mide si a algún
// zoom hay nodos sueltos y en grupo a la vez, si al ampliar un grupo se vuelve a cerrar, y el mayor salto (px) de un nodo entre dos pasos de 1/16.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const e = crearEntorno()
const N = e.cargar('src/player/components/repartoDeNodos.ts')
const J = e.cargar('src/player/components/jugadoresEnMapa.ts')
const b = { lat: 42.6, lon: -8.8 }
const mLon = 111320 * Math.cos((b.lat * Math.PI) / 180)
const RUTAS = {
  seis: [[0, 0], [180, 60], [420, -80], [650, 300], [2600, 1900], [2900, 2050]],
  doce: Array.from({ length: 12 }, (_, i) => [i * 820 + (i % 3) * 90, Math.sin(i * 1.3) * 700]),
  pegados: [[0, 0], [35, 10], [900, 400], [1700, 300], [2500, 900], [2540, 930]],
}
const out = {}
for (const [nombre, puntos] of Object.entries(RUTAS)) {
  const nodos = puntos.map(([x, y], i) => ({ clave: String(i), lat: b.lat + y / 111320, lon: b.lon + x / mLon, tamano: 1, inmovil: i === 0 }))
  const r = { mezclas: 0, seCierra: 0, saltoPx: 0, saltoEn: 0, pasos: [] }
  let antes = null
  let grupos = Infinity
  for (let k = 8 * 16; k <= 17 * 16; k += 1) {
    const z = k / 16
    const c = J.estaLejos(z) && N.agruparNodosA(z) ? N.agruparNodosLejos(nodos, J.zoomDeReparto(z)) : []
    const enGrupo = c.reduce((s, x) => s + x.miembros.length, 0)
    if (enGrupo && enGrupo < nodos.length) r.mezclas += 1
    if (enGrupo && !grupos) r.seCierra += 1
    grupos = enGrupo
    const paso = c.map((x) => x.miembros.length).join('+') || 'sueltos'
    if (r.pasos[r.pasos.length - 1]?.[1] !== paso) r.pasos.push([z, paso])
    const s = c.length ? null : N.repartirNodos(nodos, N.zoomDeRepartoDeNodos(z), 0, 0, false, [])
    if (s && antes)
      for (const n of nodos) {
        const p = s.get(n.clave) ?? n
        const q = antes.get(n.clave) ?? n
        const d = Math.hypot((p.lon - q.lon) * mLon, (p.lat - q.lat) * 111320) / J.metrosPorPixel(z, b.lat)
        if (d > r.saltoPx) { r.saltoPx = Math.round(d * 10) / 10; r.saltoEn = z }
      }
    antes = s
  }
  out[nombre] = r
}
console.log(JSON.stringify(out))
