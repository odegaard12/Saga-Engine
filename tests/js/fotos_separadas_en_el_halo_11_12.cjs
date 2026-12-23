// 11/12/2026: con el mapa inclinado a 65° y z17, quedaban fotos de jugadores solapadas DENTRO del halo de entrada (el reparto por
// anillo mide en metros del suelo, y con la inclinación lo que va hacia la cámara se ve cos(65°) = 0,42 veces más corto).
// La escena del arnés `sim/playwright-bench/harness/mapa-jugador` (ruta de 12 nodos, tú junto al nodo en juego y 4/5/9 compañeros):
// cuenta, en pantalla, las parejas de fotos más cerca de 0,85 de su diámetro y mide cuánto se mueve cada uno, tú incluido, y cuánto
// se sale cada uno del anillo del halo. Lo comprueba tests/test_fotos_separadas_en_el_halo_11_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const LAT = 42.6
const LON = -3.7
const mLat = 111320
const mLon = (lat) => 111320 * Math.cos((lat * Math.PI) / 180)
const grados = (g) => (g * Math.PI) / 180
const r2 = (x) => Math.round(x * 100) / 100
const tipos = ['hecho', 'actual', 'siguiente', 'pendiente']
// Los 12 nodos del arnés; el 4 es el nodo en juego (radio de entrada de 30 m).
const etapas = Array.from({ length: 12 }, (_, i) => ({ lat: LAT + i * 0.00045 * (i % 2 ? 1 : 0.6) + 0.0002 * Math.sin(i), lon: LON + i * 0.0007 }))
const EN_JUEGO = 4
const R = 30
const yoP = { lat: etapas[EN_JUEGO].lat + 0.00008, lon: etapas[EN_JUEGO].lon - 0.00008 }
const ESCENARIOS = {
  5: [[3, 2], [-2, 4], [70, 35], [-90, -45]],
  6: [[2, 3], [-3, 1], [4, -2], [55, -65], [-75, 55]],
  10: [[2, 3], [-3, 1], [4, -2], [-4, -5], [9, 8], [60, -70], [-80, 60], [140, 20], [-30, -130]],
}
const en = (p, e, n) => ({ lat: p.lat + n / mLat, lon: p.lon + e / mLon(p.lat) })
const metros = (a, b) => [(b.lon - a.lon) * mLon(a.lat), (b.lat - a.lat) * mLat]
// Lo que se ve entre dos dibujos: el rumbo gira el suelo y la inclinación acorta lo que va hacia delante.
function pantalla(a, b, inclinacion, rumbo) {
  const [e, n] = metros(a, b)
  return Math.hypot(e * Math.cos(rumbo) - n * Math.sin(rumbo), (e * Math.sin(rumbo) + n * Math.cos(rumbo)) * Math.cos(inclinacion))
}

// 16/12: la configuración de PRODUCCIÓN (la `ponerSeparacion` real del mapa, recortada y transpilada: antes una réplica a mano con las medidas de un
// z17 de antes de la escala de mundo bajo z17,5, donde `alturaEnPantallaPx` pasó de 90 a 67 px y encogieron la peana y el aro): reparto por franjas,
// monedas medidas y retratos (vista 2D, la que enseña fotos) a cualquier inclinación.
const fs = require('fs')
const path = require('path')
const ts = require(path.join(__dirname, '..', '..', 'frontend', 'node_modules', 'typescript'))
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const C = ent.cargar('src/player/components/mapa/cartelDeFoto.ts')
const tsx = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'player', 'components', 'MapSurfaceGL.tsx'), 'utf8')
const jsPoner = ts.transpileModule(tsx.slice(tsx.indexOf('function ponerSeparacion('), tsx.indexOf('\nconst ZOOM_DE_REFERENCIA')), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText
const deps = { ...J, ...L, ...C, ...F, ZOOM_DE_REFERENCIA: 17.5 }
const nombresDeps = Object.keys(deps).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k))
const ponerSeparacion = new Function(...nombresDeps, `${jsPoner}\nreturn ponerSeparacion`)(...nombresDeps.map((k) => deps[k]))

function escena(z, esc, inclinacion, rumbo) {
  const fu = new F.FuentePosicion()
  const C = etapas[EN_JUEGO]
  fu.postes = etapas.map((p, i) => ({ ...p, monedaPx: J.radioDeMonedaPx(i < EN_JUEGO ? 'hecho' : i === EN_JUEGO ? 'actual' : i === EN_JUEGO + 1 ? 'siguiente' : 'pendiente'), toquePx: 36, ...(i === EN_JUEGO ? { entrada: { ...p, m: R } } : {}) }))
  fu.pesoMoneda = () => 1
  fu.pesoCuerpo = () => 0
  fu.reducido = true
  ponerSeparacion(fu, { getZoom: () => z, getPitch: () => (inclinacion * 180) / Math.PI, getBearing: () => 0, getCenter: () => ({ lat: LAT, lng: LON }), getCanvas: () => ({ clientWidth: 390, clientHeight: 800 }) }, LAT, false, [])
  fu.vistaInclinacion = inclinacion
  fu.vistaRumbo = rumbo
  fu.fijar('yo', 'yo', yoP, 0)
  const ids = ESCENARIOS[esc].map(([e, n], i) => {
    const id = 'o' + String(i).padStart(2, '0')
    fu.fijar(id, 'jugador', en(yoP, e, n), 0)
    return [id, en(yoP, e, n)]
  })
  fu.calcular(0)
  fu.calcular(100000)
  return { fu, ids, C }
}

// Foto de cada jugador: diámetro en px = 50 · tamaño por zoom (TAMANO_JUGADOR); se pisan si su distancia en pantalla < 0,85 de él.
const diametroM = (z) => 50 * (0.8 + 1.1 * ((1.25 ** (Math.min(Math.max(z, 12), 20) - 12) - 1) / (1.25 ** 8 - 1))) * J.metrosPorPixel(z, LAT)

function medir(z, esc, inclinacion, rumbo) {
  const { fu, ids, C } = escena(z, esc, inclinacion, rumbo)
  const t = 100000
  // Tu foto no es tu cuerpo 3D: `retratoPropio` (la del mapa) es la que se aparta de la peana del nodo.
  const yo = fu.retratoPropio('yo', t)
  const dentro = []
  const todos = [{ id: 'yo', p: yo, real: yoP }]
  let burbuja = 0
  let salenDelAnillo = 0
  const H = J.radioDelHaloM(z, R, LAT)
  for (const [id, real] of ids) {
    if (fu.abanico(id)) { burbuja += 1; continue }
    const p = fu.dibujo(id, t)
    todos.push({ id, p, real })
    const [e, n] = metros(C, p)
    if (Math.hypot(...metros(C, real)) <= R) {
      dentro.push(id)
      if (Math.hypot(e, n) > H + 0.05) salenDelAnillo += 1
    }
  }
  const lim = 0.85 * diametroM(z)
  let solapes = 0
  let pares = 0
  let peor = Infinity
  for (let i = 0; i < todos.length; i += 1)
    for (let j = i + 1; j < todos.length; j += 1) {
      const d = pantalla(todos[i].p, todos[j].p, inclinacion, rumbo)
      pares += 1
      peor = Math.min(peor, d / diametroM(z))
      if (d < lim) { solapes += 1; if (DEP) console.error('  pisa', todos[i].id, todos[j].id, r2(d), 'real', metros(C, todos[i].real).map(r2), metros(C, todos[j].real).map(r2), 'dib', metros(C, todos[i].p).map(r2), metros(C, todos[j].p).map(r2), 'lim', r2(lim)) }
    }
  const yoMovido = Math.hypot(...metros(yoP, yo))
  const mov = todos.slice(1).map((o) => Math.hypot(...metros(o.real, o.p)))
  return { solapes, pares, peor: r2(peor), yoMovido: r2(yoMovido), enBurbuja: burbuja, dentro: dentro.length, salenDelAnillo, maxMovido: r2(Math.max(...mov)) }
}

if (process.env.DBG) { const { fu, ids, C } = escena(17, 10, grados(65), 0); const H = J.radioDelHaloM(17, R, LAT); const h = J.huellasDelHaloM(17, LAT); console.error('H', H, 'huellas', JSON.stringify(h), 'sep', fu.separacionM, 'diam', diametroM(17)); for (const [id, real] of [['yo', yoP], ...ids]) console.error(id, metros(C, real).map(r2), '->', metros(C, fu.dibujo(id, 100000)).map(r2), fu.abanico(id) ? 'burbuja' : ''); }
let DEP = 0
const out = { casos: {} }
if (process.env.DEPURA) { DEP = 1; for (const [esc, i] of [[5, 65], [10, 65]]) { console.error('esc', esc, i); medir(17, esc, grados(i), 0) } }
for (const esc of [5, 6, 10])
  for (const incl of [0, 45, 65])
    for (const rumbo of incl ? [0, 37, 90, 180] : [0]) out.casos[`esc${esc}_${incl}_${rumbo}`] = medir(17, esc, grados(incl), grados(rumbo))
process.stdout.write(JSON.stringify(out))
