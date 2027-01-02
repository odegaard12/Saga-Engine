// 02/01: ocho andando juntos por un camino con curvas, con un GPS que falla unos metros y un punto de cada compañero cada 30 s; a mitad, tres se paran y luego
// siguen. Lo que se ve tiene que ir con ellos: sin brincos, sin cruzarse de golpe y sin quedarse media calle por detrás. Y las piezas sueltas de `masAdelante`.
const { crearEntorno } = require('./entorno_navegador.cjs')
const fs = require('fs')
const path = require('path')
const ts = require('../../frontend/node_modules/typescript')
const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const A = ent.cargar('src/player/avatares/rutaAndada.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const C = ent.cargar('src/player/components/mapa/capas.ts')
const tsx = fs.readFileSync(path.join(__dirname, '../../frontend/src/player/components/MapSurfaceGL.tsx'), 'utf8').replace(/\r\n/g, '\n')
const ini = tsx.indexOf('function ponerSeparacion(')
const js = ts.transpileModule(tsx.slice(ini, tsx.indexOf('\n}\n', ini) + 2), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText
const deps = { ...J, ...L, ...C, ...F }
const nombres = Object.keys(deps).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k))
const poner = new Function(...nombres, `${js}\nreturn ponerSeparacion`)(...nombres.map((k) => deps[k]))

const lat = 42.6
const lon = -3.7
const M = 111320
const kLon = M * Math.cos((lat * Math.PI) / 180)
const en = (p) => ({ lat: lat + p[1] / M, lon: lon + p[0] / kLon })
const rel = (q) => [(q.lon - lon) * kLon, (q.lat - lat) * M]
const cam = (s) => [s, 25 * Math.sin(s / 40)]
const TRAZADO = [Array.from({ length: 300 }, (_, i) => en(cam(i * 3 - 50)))]
const mapa = { getZoom: () => 17.5, getPitch: () => 55, getBearing: () => 0, getCenter: () => ({ lat, lng: lon }), getCanvas: () => ({ clientWidth: 390, clientHeight: 800 }) }

function andar(v, n) {
  let semilla = 7
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647)
  const ruido = () => Math.sqrt(-2 * Math.log(azar() + 1e-9)) * Math.cos(2 * Math.PI * azar())
  const fu = new F.FuentePosicion()
  fu.pesoCuerpo = () => 1
  fu.pesoMoneda = () => 0
  fu.postes = []
  fu.camino = TRAZADO
  const gente = Array.from({ length: n }, (_, i) => ({ id: i ? `o${i}` : 'yo', s: -i * 1.5, lado: (i % 3) - 1, err: [0, 0], fase: azar() * 30000, para: i >= 1 && i <= 3, reg: [] }))
  const DT = 50
  let sigGps = 0
  for (let t = 0; t <= 290000; t += DT) {
    for (const g of gente) if (t >= 8000 && t < 200000 && !(g.para && t >= 120000 && t < 160000)) g.s += (v * DT) / 1000
    if (t >= sigGps) {
      sigGps += 1000
      for (const g of gente) {
        for (const k of [0, 1]) g.err[k] = 0.97 * g.err[k] + 0.243 * 4 * ruido()
        const c = cam(g.s)
        const p = en([c[0] + g.err[0], c[1] + g.lado + g.err[1]])
        if (g.id === 'yo') fu.fijar('yo', 'yo', p, t, { precisionM: 6 })
        else if (g.sig === undefined || t >= g.sig) {
          g.sig = g.sig === undefined ? t + g.fase : g.sig + 30000
          fu.fijar(g.id, 'jugador', p, t, { precisionM: 6 })
        }
      }
    }
    poner(fu, mapa, lat, true, [])
    fu.calcular(t)
    for (const g of gente) {
      const d = fu.dibujo(g.id, t)
      if (d) g.reg.push([t, ...rel(d), ...cam(g.s)])
    }
  }
  const otros = gente.slice(1)
  let lejos = 0
  let cuantos = 0
  let vMax = 0
  let brincos = 0
  for (const g of otros) {
    const R = g.reg.filter((x) => x[0] > 75000)
    let alto = false
    for (let i = 10; i < R.length; i += 1) {
      const [a, b] = [R[i - 10], R[i]]
      const vel = Math.hypot(b[1] - a[1], b[2] - a[2]) / ((b[0] - a[0]) / 1000)
      vMax = Math.max(vMax, vel)
      if (vel > 8 && !alto) brincos += 1
      alto = vel > 8
      lejos += Math.hypot(b[1] - b[3], b[2] - b[4])
      cuantos += 1
    }
  }
  // parados todos: nadie encima de nadie y nadie moviéndose
  const fin = gente.map((g) => g.reg[g.reg.length - 1])
  const antes = gente.map((g) => g.reg[g.reg.length - 41])
  let juntos = Infinity
  for (let a = 0; a < fin.length; a += 1) for (let b = a + 1; b < fin.length; b += 1) juntos = Math.min(juntos, Math.hypot(fin[a][1] - fin[b][1], fin[a][2] - fin[b][2]))
  return {
    lejos: lejos / cuantos,
    vMax,
    brincosPorMinuto: brincos / otros.length / ((290 - 75) / 60),
    juntos: juntos / fu.separacionM,
    seMueven: Math.max(...fin.map((f, i) => Math.hypot(f[1] - antes[i][1], f[2] - antes[i][2]))),
  }
}

// todos parados hace rato y sólo cambia TU GPS unos metros: a cuánta gente recoloca y cuánto
function parados() {
  const fu = new F.FuentePosicion()
  fu.pesoCuerpo = () => 1
  fu.pesoMoneda = () => 0
  fu.postes = [{ ...en([0, 0]), monedaPx: J.radioDeMonedaPx('actual'), toquePx: 36, entrada: { ...en([0, 0]), m: 30 } }]
  const sitios = [[3, 4], [-4, 2], [6, -3], [-2, -6], [8, 5], [-7, -3], [1, 9]]
  sitios.forEach((p, i) => fu.fijar(`o${i}`, 'jugador', en(p), 0, { precisionM: 6 }))
  let antes = null
  let peor = 0
  let recorrido = 0
  for (let t = 0; t <= 240000; t += 50) {
    if (t % 1000 === 0) fu.fijar('yo', 'yo', en([-9 + 14 * Math.sin(t / 17000), 7 + 14 * Math.cos(t / 23000)]), t, { precisionM: 6 })
    poner(fu, mapa, lat, true, [])
    fu.calcular(t)
    const ahora = sitios.map((_, i) => rel(fu.dibujo(`o${i}`, t)))
    if (t > 20000 && antes) ahora.forEach((p, i) => { const m = Math.hypot(p[0] - antes[i][0], p[1] - antes[i][1]); recorrido += m; peor = Math.max(peor, m * 20) })
    antes = ahora
  }
  return { metrosPorPersonaYMinuto: recorrido / sitios.length / (220 / 60), vMax: peor }
}

const punto = (s) => en(cam(s))
const enEste = (q) => (q ? rel(q)[0] : null)
console.log(
  JSON.stringify({
    despacio: andar(0.5, 8),
    normal: andar(1.3, 8),
    quince: andar(1.1, 15),
    parados: parados(),
    adelante: enEste(A.masAdelante(TRAZADO, punto(40), punto(70), 12)),
    atras: enEste(A.masAdelante(TRAZADO, punto(70), punto(40), 12)),
    conNodo: enEste(A.masAdelante(TRAZADO, punto(40), punto(70), 30, [punto(76)])),
    nodoDetras: enEste(A.masAdelante(TRAZADO, punto(40), punto(70), 12, [punto(50)])),
    fuera: A.masAdelante(TRAZADO, punto(40), en([70, 120]), 12),
  })
)
