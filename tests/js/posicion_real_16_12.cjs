// 16/12/2026 (el dueño: «si vamos andando en fila o hablando, no pueden juntarse alrededor del nodo: su posición real, o repartirse lo más natural»):
// cuánto se separa el dibujo de lo real (m) y si se conserva el orden, en una fila de 5, un corro hablando a 1-2 m y un anillo.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const F = crearEntorno().cargar('src/player/posicion/fuentePosicion.ts')
const yo = { lat: 42.71, lon: -8.69 }
const kLon = 111320 * Math.cos((yo.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: yo.lat + n / 111320, lon: yo.lon + e / kLon })
const escenas = {
  fila5: Array.from({ length: 5 }, (_, i) => [60 + i * 1.5, 40 + i * 0.4]),
  corro: Array.from({ length: 5 }, (_, i) => [60 + 1.5 * Math.cos(i * 1.257), 40 + 1.5 * Math.sin(i * 1.257)]),
  anillo: Array.from({ length: 8 }, (_, i) => [60 + 5 * Math.cos(i * 0.785), 40 + 5 * Math.sin(i * 0.785)]),
}
const salida = {}
for (const [z, sep] of [['z17', 23], ['z18', 12.7], ['z19', 7.1]]) {
  for (const [nombre, pts] of Object.entries(escenas)) {
    const gente = pts.map((p, i) => ({ id: 'j' + i, real: en(p[0], p[1]) }))
    const m = F.separarPorFranjas(yo, gente, sep, [])
    const pos = gente.map((g, i) => ({ e: pts[i][0] + m.get(g.id).este, n: pts[i][1] + m.get(g.id).norte }))
    let dMax = 0, minPar = Infinity
    pos.forEach((p, i) => { dMax = Math.max(dMax, Math.hypot(p.e - pts[i][0], p.n - pts[i][1])) })
    for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) minPar = Math.min(minPar, Math.hypot(pos[i].e - pos[j].e, pos[i].n - pos[j].n))
    // orden real: este a este y norte a norte (los pares que estaban separados >1 m en ese eje no se invierten)
    let inv = 0
    for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) {
      if (Math.abs(pts[i][0] - pts[j][0]) > 1 && (pts[i][0] < pts[j][0]) !== (pos[i].e < pos[j].e)) inv++
      if (Math.abs(pts[i][1] - pts[j][1]) > 1 && (pts[i][1] < pts[j][1]) !== (pos[i].n < pos[j].n)) inv++
    }
    salida[z + '_' + nombre] = { sepM: sep, dMaxM: +dMax.toFixed(2), dMaxSeps: +(dMax / sep).toFixed(2), minParSeps: +(minPar / sep).toFixed(2), inversiones: inv }
  }
}
// Teleport (depuración): 60 m en 1 s se coloca al instante (sin andar y sin fundido); 20 m en 10 s sigue deslizándose.
const M = crearEntorno().cargar('src/player/avatares/movimientoSuave.ts')
const tele = (dm, ms) => {
  const d = new M.Deslizador()
  d.poner({ lat: 42.71, lon: -8.69 }, 0)
  d.poner(en(0, dm), ms)
  const p = d.posicion(ms + 1)
  return { metrosDelDestino: Math.round(Math.hypot((p.lon - yo.lon) * kLon, (p.lat - yo.lat) * 111320) - dm), enMovimiento: d.enMovimiento(ms + 1), saltoEn: d.saltoEn }
}
salida.teleport60 = tele(60, 1000)
salida.paso20 = tele(20, 10000)
process.stdout.write(JSON.stringify(salida))
