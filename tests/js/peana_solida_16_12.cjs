// 16/12/2026 (iPhone 6.12.59, 13 alrededor del nodo): la peana es un disco sólido para los DEMÁS (ni los pies de un cuerpo pisan su radio), tú no te
// mueves, el orden real se conserva y nadie se pisa. Lo comprueba tests/test_peana_solida_16_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const yo = { lat: 42.71, lon: -8.69 }
const kLon = 111320 * Math.cos((yo.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: yo.lat + n / 111320, lon: yo.lon + e / kLon })
const salida = {}
for (const [nombre, sep, podio] of [['z16', 62, 28], ['z17_5', 26, 14.6], ['z19_5', 7, 5.2]]) {
  const gente = Array.from({ length: 13 }, (_, i) => {
    const r = 4 + ((i * 5) % 13) * (8 / 12)
    const a = i * 2.39996
    return { id: 'j' + i, real: en(r * Math.cos(a), r * Math.sin(a)) }
  })
  const m = F.separarPorFranjas(yo, gente, sep, [{ ...yo, radioM: podio, disco: true }])
  const pos = gente.map((g) => {
    const a = m.get(g.id)
    const r = { e: (g.real.lon - yo.lon) * kLon, n: (g.real.lat - yo.lat) * 111320 }
    return { e: r.e + a.este, n: r.n + a.norte, re: r.e, rn: r.n }
  })
  let minPeana = Infinity
  let minPar = Infinity
  for (const p of pos) minPeana = Math.min(minPeana, Math.hypot(p.e, p.n) - podio)
  for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) minPar = Math.min(minPar, Math.hypot(pos[i].e - pos[j].e, pos[i].n - pos[j].n))
  // sale más allá de la peana (en metros de suelo) sin irse lejos: lo más lejos del centro, en separaciones
  const lejos = Math.max(...pos.map((p) => Math.hypot(p.e, p.n))) / sep
  salida[nombre] = { minPeana, minPar: minPar / sep, lejos }
}
process.stdout.write(JSON.stringify(salida))
