// 30/12/2026: quieto dentro de casa tu muñeco no anda (deriva lenta del GPS), andando sí; el móvil dice si se mueve; y el contador de gente va en su nodo.
// Lo comprueba tests/test_dentro_de_casa_30_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const G = ent.cargar('src/player/hooks/gpsDecisiones.ts')
const Q = ent.cargar('src/player/avatares/movilQuieto.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const base = { lat: 42.66, lon: -3.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / mLat, lon: base.lon + e / mLon })
const aM = (p) => [(p.lon - base.lon) * mLon, (p.lat - base.lat) * mLat]
let s = 7
const u = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648)
const g = () => Math.sqrt(-2 * Math.log(u() + 1e-9)) * Math.cos(2 * Math.PI * u())

/** `v` m/s al este, con un error que deriva despacio (Gauss-Markov): parte del tiempo que se ve andar, velocidad máxima, y pies frente a suelo. */
function rato({ sigma, precision, v = 0, pista = null, segundos = 1800 }) {
  s = 7
  const f = new F.FuentePosicion()
  const a = Math.exp(-1 / 40)
  let e = 0, n = 0, andando = 0, total = 0, vMax = 0, desfase = 0, lejos = 0, antes = null
  for (let t = 0; t < segundos * 1000; t += 100) {
    const x = (v * t) / 1000
    if (t % 1000 === 0) {
      e = a * e + sigma * Math.sqrt(1 - a * a) * g()
      n = a * n + sigma * Math.sqrt(1 - a * a) * g()
      f.fijar('yo', 'yo', en(x + e, n), t, { precisionM: precision, pista })
    }
    const p = aM(f.deslizador('yo').posicion(t))
    if (antes) {
      const d = Math.hypot(p[0] - antes[0], p[1] - antes[1]) * 10
      total += 1
      if (d > 0.15) {
        andando += 1
        vMax = Math.max(vMax, d)
        desfase += Math.abs(f.velocidadReal('yo', t) - d)
      }
      if (t > 60000) lejos = Math.max(lejos, Math.hypot(p[0] - x, p[1]))
    }
    antes = p
  }
  return { anda: andando / total, vMax, desfase: desfase / Math.max(1, andando), lejos }
}

/** Un compañero visto desde otro móvil: su GPS filtrado, un latido cada 30 s. */
function companero({ sigma, precision, v = 0, quieto = false }) {
  s = 7
  const f = new F.FuentePosicion()
  const filtro = new G.FiltroGps()
  const a = Math.exp(-1 / 40)
  let e = 0, n = 0, suyo = null, andando = 0, total = 0, antes = null
  for (let t = 0; t < 3600000; t += 100) {
    if (t % 1000 === 0) {
      e = a * e + sigma * Math.sqrt(1 - a * a) * g()
      n = a * n + sigma * Math.sqrt(1 - a * a) * g()
      suyo = filtro.leer({ ...en(e + (v * t) / 1000, n), precision, t }) ?? suyo
    }
    if (t % 30000 === 0) f.fijar('j', 'jugador', suyo, t, { precisionM: precision, pista: quieto ? 'quieto' : null })
    const p = aM(f.deslizador('j').posicion(t))
    if (antes) { total += 1; if (Math.hypot(p[0] - antes[0], p[1] - antes[1]) > 0.015) andando += 1 }
    antes = p
  }
  return andando / total
}

/** Llega andando y se para a 600 m: con el último latido antes de pararse hasta 36 m atrás, ¿dónde se queda? (metros que le faltan) */
function llegaYSePara() {
  const f = new F.FuentePosicion()
  for (let t = 0; t <= 900000; t += 30000) {
    const x = Math.min(600, (1.2 * t) / 1000 - 17)
    f.fijar('j', 'jugador', en(x + (x === 600 ? 6 * Math.sin(t) : 0), 0), t, { pista: x === 600 ? 'quieto' : null })
  }
  return Math.abs(600 - aM(f.deslizador('j').posicion(900000))[0])
}

/** Con el móvil quieto y sin velocidad del GPS, el latido lo dice; andando o sin saberlo, no viaja. */
function latido() {
  ent.sandbox.window.addEventListener = (_, al) => (mover = al)
  ent.sandbox.window.removeEventListener = () => {}
  let mover
  const m = new Q.MovilQuieto()
  const dejar = m.escuchar()
  const r = [Q.quietoParaLatido(0)]
  for (let t = 0; t < 20000; t += 50) m.anotar(9.8, t)
  r.push(Q.quietoParaLatido(20000))
  m.pista(6, 20000) // en coche
  r.push(Q.quietoParaLatido(20000))
  dejar()
  r.push(Q.quietoParaLatido(20000))
  return r.map((x) => x ?? null)
}

function movil(fuerza, segundos = 60) {
  const m = new Q.MovilQuieto()
  let quieto = 0, veces = 0
  for (let t = 0; t < segundos * 1000; t += 16) {
    m.anotar(fuerza(t / 1000), t)
    if (t > 8000) { veces += 1; if (m.pista(null, t) === 'quieto') quieto += 1 }
  }
  return quieto / veces
}

const sinMovil = new Q.MovilQuieto()
const nodo = { ...en(0, 0), dibujo: en(300, 0) }
const gente = [en(-3, -4), en(-1, 45)].map((p, i) => ({ user: `j${i}`, display_name: `j${i}`, ...p, presence: 'online' }))
const plan = (nodos) => J.planDeJugadores(gente, 14, { lejos: true, racimos: false, solape: { zoom: 14 }, propio: null, conmigo: true, nodos })
const contador = (nodos) => { const p = plan(nodos); return { cuantos: p.length, enNodo: p[0].enNodo === true, sitio: aM(p[0]).map((x) => Math.round(x)) } }

process.stdout.write(JSON.stringify({
  casaConMovil: rato({ sigma: 12, precision: 12, pista: 'quieto' }),
  casaMalaSenal: rato({ sigma: 12, precision: 20 }),
  andando: rato({ sigma: 3, precision: 5, v: 1.2, pista: 'anda', segundos: 600 }),
  andandoSinPista: rato({ sigma: 3, precision: 5, v: 1.2, segundos: 600 }),
  companeroEnCasa: companero({ sigma: 11, precision: 12 }),
  companeroQuieto: [12, 20, 30].map((d) => companero({ sigma: 0.85 * d, precision: d, quieto: true })),
  llegaYSePara: llegaYSePara(),
  latido: latido(),
  companeroAndando: companero({ sigma: 3, precision: 5, v: 1.2 }),
  sentado: movil((t) => 9.8 + 0.25 * (2 * u() - 1) + (t % 4 < 0.1 ? 1.5 : 0)),
  dePaseo: movil((t) => 9.8 + 1.3 * Math.sin(t * 2 * Math.PI * 1.8)),
  sinSensor: [sinMovil.pista(null, 0), sinMovil.pista(0, 0), sinMovil.pista(1.2, 0), sinMovil.pista(-1, 0)],
  contador: contador([{ ...en(0, 0) }]),
  contadorConGrupoDeNodos: contador([nodo]),
}))
