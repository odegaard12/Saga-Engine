// 16/12/2026 (regla del dueño: «en el HALO del nodo pero NO en la peana; cada jugador ubicado conforme a donde apunta su teléfono»):
// con la `ponerSeparacion` REAL del mapa (recortada y transpilada) y las medidas de producción, mide en escenas de relaciones reales (amigos al lado,
// delante, detrás, uno al norte y varios al sur, nodo en medio) el ángulo dibujado-vs-real de cada jugador respecto a ti, el orden y la peana.
// Lo comprueba tests/test_relaciones_en_el_nodo_16_12.py. TU_SOBRE='al-lado' = también tú sales de la peana (peso de tu cuerpo 1).
'use strict'
const fs = require('fs')
const path = require('path')
const ts = require(path.join(__dirname, '..', '..', 'frontend', 'node_modules', 'typescript'))
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const C = ent.cargar('src/player/components/mapa/cartelDeFoto.ts')
const tsx = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'player', 'components', 'MapSurfaceGL.tsx'), 'utf8')
const ini = tsx.indexOf('function ponerSeparacion(')
const fin = tsx.indexOf('\n}\n', ini) + 2
const js = ts.transpileModule(tsx.slice(ini, fin), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText
const deps = { ...J, ...L, ...C, ...F, ZOOM_DE_REFERENCIA: 17.5 }
const nombres = Object.keys(deps).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k))
const ponerSeparacion = new Function(...nombres, `${js}\nreturn ponerSeparacion`)(...nombres.map((k) => deps[k]))

const lat = 42.71
const lon0 = -3.69
const kLon = 111320 * Math.cos((lat * Math.PI) / 180)
const M = 111320
const en = (e, n) => ({ lat: lat + n / M, lon: lon0 + e / kLon })
const rel = (p) => [(p.lon - lon0) * kLon, (p.lat - lat) * M]
const mapa = (zoom, pitch) => ({ getZoom: () => zoom, getPitch: () => pitch, getBearing: () => 0, getCenter: () => ({ lat, lng: lon0 }), getCanvas: () => ({ clientWidth: 390, clientHeight: 800 }) })
const r2 = (x) => Math.round(x * 100) / 100
const grados = (a) => (a * 180) / Math.PI
const difAng = (a, b) => { let d = Math.abs(a - b) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d; return d }

// escenas: yo (m del centro del nodo) y los demás (m RESPECTO A TI: [este, norte])
const ESCENAS = {
  lado3: { yo: [0, -5], otros: [[-2.2, 0], [2.2, 0], [4.4, 0]] },
  delante3: { yo: [0, -6], otros: [[-2, 3], [0, 3.5], [2, 3]] },
  detras3: { yo: [0, 6], otros: [[-2, -3], [0, -3.5], [2, -3]] },
  norte_sur: { yo: [0, 4], otros: [[-2, -4], [0, -5], [2, -4], [-4, -3.5]] },
  nodo_en_medio: { yo: [-8, 0], otros: [[2, 3], [3, -2], [16, 0], [17, 4]] },
  // en el aro del halo (a ~26 m del centro), con la peana sin estorbar
  aro_lado3: { yo: [0, -26], otros: [[-2.2, 0], [2.2, 0], [4.4, 0]] },
  aro_delante3: { yo: [0, -26], otros: [[-2, -3], [0, -3.5], [2, -3]] },
  aro_detras3: { yo: [0, -26], otros: [[-2, 3], [0, 3.5], [2, 3]] },
  aro_norte_sur: { yo: [0, -22], otros: [[-2, -4], [0, -5], [2, -4], [-4, -3.5]] },
  yo_en_el_centro: { yo: [0, 0], otros: [[-2.2, 0], [2.2, 0], [0, 3]] },
  yo_a_1m: { yo: [1, 0], otros: [[-2.2, 0], [2.2, 2], [0, -3]] },
  yo_a_3m: { yo: [0, 3], otros: [[-2.2, 0], [2.2, 0], [0, -3], [4, 4]] },
}

function medir(nombre, z, pitch, tu, dos = false) {
  const e = ESCENAS[nombre]
  const fu = new F.FuentePosicion()
  fu.postes = [{ ...en(0, 0), monedaPx: 28, toquePx: 36, entrada: { ...en(0, 0), m: 30 } }]
  fu.pesoCuerpo = (id) => (dos ? 0 : id === 'yo' ? tu : 1)
  fu.pesoMoneda = () => (dos ? 1 : 0)
  fu.reducido = true
  ponerSeparacion(fu, mapa(z, pitch), lat, !dos, [])
  const yoR = en(e.yo[0], e.yo[1])
  fu.fijar('yo', 'yo', yoR, 0)
  const ids = e.otros.map(([a, b], i) => { const id = 'o' + i; const p = en(e.yo[0] + a, e.yo[1] + b); fu.fijar(id, 'jugador', p, 0); return [id, p] })
  fu.calcular(0)
  fu.calcular(100000)
  const t = 100000
  // 3D: el podio de la peana; 2D: dónde puede quedar el centro de un retrato sin tapar la moneda (menos la holgura de pies que suma el reparto)
  // 02/01: la moneda que se VE, al zoom que se mira: el reparto ya no cambia con él
  const monedas = { mpp: 0, escala: 1, retratoPx: 0 }
  J.medirMonedas(z, lat, monedas)
  const podio = dos ? F.radioDeMonedaM({ ...fu.postes[0], monedaPx: J.radioDeMonedaPx('actual'), toquePx: 0 }, monedas) : J.huellasDelHaloM(z, lat).podio
  const yoD = rel(fu.retratoPropio('yo', t))
  const yoRr = rel(yoR)
  let peorAng = 0
  let pisaPeana = Infinity
  let ordenMal = 0
  const out = { podio: r2(podio), yoMovido: r2(Math.hypot(yoD[0] - yoRr[0], yoD[1] - yoRr[1])), yoAlCentro: r2(Math.hypot(...yoD) - podio) }
  pisaPeana = Math.hypot(...yoD) - podio
  const dib = [{ id: 'yo', d: yoD, r: yoRr }]
  for (const [id, p] of ids) {
    const d = rel(fu.dibujo(id, t))
    const r = rel(p)
    dib.push({ id, d, r })
    const aR = Math.atan2(r[1] - yoRr[1], r[0] - yoRr[0])
    const aD = Math.atan2(d[1] - yoD[1], d[0] - yoD[0])
    // sólo cuenta el ángulo si en el dibujo están algo separados de ti
    peorAng = Math.max(peorAng, grados(difAng(aR, aD)))
    pisaPeana = Math.min(pisaPeana, Math.hypot(...d) - podio)
  }
  // 22/12: sólo la inversión que se ve (más de 1 m dibujado): dos en la misma fila quedan a centímetros una de otra
  for (const a of dib) for (const b of dib) if (a.id < b.id)
    for (const k of [0, 1]) if (Math.abs(a.r[k] - b.r[k]) > 0.5 && Math.abs(a.d[k] - b.d[k]) > 1 && Math.sign(a.r[k] - b.r[k]) !== Math.sign(a.d[k] - b.d[k])) ordenMal += 1
  if (process.env.POS === nombre + z) console.error(nombre, z, dib.map((q) => `${q.id} real(${q.r.map(r2)}) dib(${q.d.map(r2)})`).join(' | '))
  let minPar = Infinity
  for (const a of dib) for (const b of dib) if (a.id < b.id) minPar = Math.min(minPar, Math.hypot(a.d[0] - b.d[0], a.d[1] - b.d[1]))
  return { ...out, peorAngulo: r2(peorAng), pisaPeana: r2(pisaPeana), ordenMal, minPar: r2(minPar), sep: r2(fu.separacionM) }
}
// continuidad: tú recorres 0-40 m por el este (paso 0,1 m) y, parado a 3 m, el zoom 16,5-19 (paso 0,02): el dibujo no salta
function continuidad() {
  const unico = (z, e, n) => {
    const fu = new F.FuentePosicion()
    fu.postes = [{ ...en(0, 0), monedaPx: 28, toquePx: 36, entrada: { ...en(0, 0), m: 30 } }]
    fu.pesoCuerpo = () => 1
    fu.pesoMoneda = () => 0
    fu.reducido = true
    ponerSeparacion(fu, mapa(z, 60), lat, true, [])
    fu.fijar('yo', 'yo', en(e, n), 0)
    fu.calcular(0)
    fu.calcular(100000)
    return rel(fu.retratoPropio('yo', 100000))
  }
  let saltoPaso = 0
  let prev = null
  for (let d = 0.1; d <= 40; d += 0.1) { const p = unico(17.5, d, 0); if (prev) saltoPaso = Math.max(saltoPaso, Math.hypot(p[0] - prev[0], p[1] - prev[1]) / 0.1); prev = p }
  let saltoZoom = 0
  prev = null
  for (let z = 16.5; z <= 19; z += 0.02) { const p = unico(z, 0, 3); if (prev) saltoZoom = Math.max(saltoZoom, Math.hypot(p[0] - prev[0], p[1] - prev[1]) / 0.02); prev = p }
  return { saltoPorMetro: r2(saltoPaso), saltoPorZoom: r2(saltoZoom) }
}
const salida = {}
salida.continuidad = continuidad()
if (process.env.DEPURA) console.error('continuidad', JSON.stringify(salida.continuidad))
if (process.env.DEPURA) { for (const n of Object.keys(ESCENAS)) for (const z of [16.5, 17.5, 19]) console.error(n, z, JSON.stringify(medir(n, z, 60, 1))) }
for (const n of Object.keys(ESCENAS)) for (const z of [16.5, 17.5, 19]) salida[`${n}_z${z}`] = medir(n, z, 60, 1)
for (const n of ['lado3', 'norte_sur', 'yo_en_el_centro', 'yo_a_1m', 'yo_a_3m', 'nodo_en_medio']) for (const z of [17, 18, 19.5]) salida[`2d_${n}_z${z}`] = medir(n, z, 0, 1, true)
process.stdout.write(JSON.stringify(salida))
