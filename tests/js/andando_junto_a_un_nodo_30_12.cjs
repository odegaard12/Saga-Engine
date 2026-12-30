// 30/12/2026 (medido en el banco: tú parado junto a un nodo y otros que se van andando; tu cuerpo salía despedido 40 m y volvía).
// La fuente de verdad del mapa, a 60 fotogramas por segundo, con gente a 1,4 m/s y una posición cada 250 ms. En anchos de cuerpo: lo que te mueves tú,
// lo más deprisa que va alguien y lo que se pisan. Lo comprueba tests/test_andando_junto_a_un_nodo_30_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const { huellasDelHaloM } = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const LAT = 42.6
const LON = -3.7
const kLon = 111320 * Math.cos((LAT * Math.PI) / 180)
const en = (e, n) => ({ lat: LAT + n / 111320, lon: LON + e / kLon })
const m = (p) => [(p.lon - LON) * kLon, (p.lat - LAT) * 111320]
const Z = 17.8
const sep = L.separacionEntreCuerposM(Z, LAT)
const ref = L.separacionEntreCuerposM(17.5, LAT)
const h = huellasDelHaloM(Z, LAT)
const NODOS = { sin: [], cerca: [[6.6, -8.9]], dos: [[6.6, -8.9], [-40, 25]] }
const CORROS = [[[2, 3], [-3, 1], [4, -2]], [[2, 3], [-3, 1], [4, -2], [-1, -4], [5, 3]]]
const casos = []
for (const [n, nodos] of Object.entries(NODOS))
  for (const [c, corro] of CORROS.entries()) {
    const fu = new F.FuentePosicion()
    fu.pesoCuerpo = () => 1
    fu.separacionM = ref
    fu.separacionYoM = ref
    fu.escalaApartado = sep / ref
    fu.inflar = true
    fu.obstaculosFijos = nodos.map(([e, q]) => ({ ...en(e, q), radioM: h.podio, disco: true, piesM: h.pies + 0.05 * h.podio + 0.1 }))
    const r = { n, c, tuViaje: 0, prisa: 0, pisa: 0, peana: -99, ms: 0 }
    let antes = null
    let yo0 = null
    const t0 = Date.now()
    for (let f = 0; f < 60 * 14; f += 1) {
      const t = 1000 + (f * 1000) / 60
      const d = Math.max(0, 1.4 * (Math.floor(t / 250) / 4 - 3))
      if (f % 15 === 0) {
        fu.fijar('yo', 'yo', en(0, 0), t)
        corro.forEach(([e, q], i) => fu.fijar('p' + i, 'jugador', en(e + d * Math.sin(i * 2.4), q + d * Math.cos(i * 2.4)), t))
      }
      fu.calcular(t)
      const x = [m(fu.retratoPropio('yo', t)), ...corro.map((_, i) => m(fu.dibujo('p' + i, t)))]
      yo0 ??= x[0]
      r.tuViaje = Math.max(r.tuViaje, Math.hypot(x[0][0] - yo0[0], x[0][1] - yo0[1]) / sep)
      if (antes) x.forEach((q, i) => { r.prisa = Math.max(r.prisa, (Math.hypot(q[0] - antes[i][0], q[1] - antes[i][1]) * 60) / sep) })
      for (let a = 0; a < x.length; a += 1) {
        for (let b = 0; b < a; b += 1) r.pisa = Math.max(r.pisa, 1 - Math.hypot(x[a][0] - x[b][0], x[a][1] - x[b][1]) / sep)
        for (const o of nodos) r.peana = Math.max(r.peana, (h.podio - Math.hypot(x[a][0] - o[0], x[a][1] - o[1])) / sep)
      }
      antes = x
    }
    r.ms = (Date.now() - t0) / (60 * 14)
    casos.push(r)
  }
process.stdout.write(JSON.stringify(casos))
