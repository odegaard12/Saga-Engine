// 22/12/2026 (el dueño: «lo más crítico es el posicionamiento de los jugadores y los nodos en el mapa»): con el reparto TAL CUAL lo monta el mapa
// (`ponerSeparacion`, como en reparto_real_21_12.cjs), cuánto se tuerce la dirección en que ves a cada uno respecto a la real, cuánto se aparta y
// cuánto se arrastra el corro entero hacia un lado. Lo comprueba tests/test_rumbo_real_22_12.py.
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
const fuenteTsx = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'player', 'components', 'MapSurfaceGL.tsx'), 'utf8')
const ini = fuenteTsx.indexOf('function ponerSeparacion(')
const js = ts.transpileModule(fuenteTsx.slice(ini, fuenteTsx.indexOf('\nconst ZOOM_DE_REFERENCIA', ini)), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText
const deps = { ...J, ...L, ...C, ...F, ZOOM_DE_REFERENCIA: 17.5 }
const nombres = Object.keys(deps).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k))
const ponerSeparacion = new Function(...nombres, `${js}\nreturn ponerSeparacion`)(...nombres.map((k) => deps[k]))

const base = { lat: 42.69, lon: -3.69 }
const kLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / 111320, lon: base.lon + e / kLon })
const em = (p) => [(p.lon - base.lon) * kLon, (p.lat - base.lat) * 111320]
const mapa = (zoom, pitch) => ({ getZoom: () => zoom, getPitch: () => pitch, getBearing: () => 0, getCenter: () => ({ lat: base.lat, lng: base.lon }), getCanvas: () => ({ clientWidth: 390, clientHeight: 800 }) })
const corro = (n) => {
  let s = 12345 + n
  const azar = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
  return Array.from({ length: n - 1 }, () => { const r = 10 * Math.sqrt(azar()), a = 2 * Math.PI * azar(); return [r * Math.cos(a), r * Math.sin(a)] })
}
const ESCENAS = {
  siembra7: [[7.7, 4.5], [-5.1, -4.5], [9.7, 2.1], [-6.7, 2.5], [-0.1, -4.4], [0.1, 5.7], [-1.4, -2.3]],
  cruz4: [[5, 0], [-5, 0], [0, 5], [0, -5]], fila5: [[2, 0], [4, 0], [6, 0], [8, 0]], c2: [[1.4, 1.4]], c5: corro(5), c10: corro(10), c15: corro(15),
}
const giro = (a, b) => Math.abs(((Math.atan2(a[0], a[1]) - Math.atan2(b[0], b[1])) * 180) / Math.PI + 540) % 360 - 180
const r1 = (x) => Math.round(x * 10) / 10

function medir(gente, z, vista, foto, nodo) {
  const fu = new F.FuentePosicion()
  const tresD = vista === '3D'
  if (nodo) fu.postes = [{ ...en(...nodo), monedaPx: J.radioDeMonedaPx('actual'), toquePx: 36, entrada: { ...en(...nodo), m: 25 } }]
  const carteles = foto ? [{ ...en(...foto), nodo: false, grupo: 0, fotos: [{ id: 'f' }] }] : []
  ponerSeparacion(fu, mapa(z, tresD ? 55 : 0), base.lat, tresD, carteles)
  fu.pesoMoneda = () => (tresD ? 0 : 1)
  fu.pesoCuerpo = () => (tresD ? 1 : 0)
  fu.reducido = true
  fu.fijar('yo', 'yo', en(0, 0), 0)
  gente.forEach((q, i) => fu.fijar('o' + String(i).padStart(2, '0'), 'jugador', en(...q), 0))
  fu.calcular(0)
  fu.calcular(100000)
  const yo = em(fu.retratoPropio('yo', 100000))
  const D = gente.map((_, i) => em(fu.dibujo('o' + String(i).padStart(2, '0'), 100000)))
  const S = gente.map((_, i) => fu.escala('o' + String(i).padStart(2, '0')))
  const sep = fu.separacionM * fu.escalaApartado
  let junto = Infinity
  const P = [yo, ...D], E = [1, ...S]
  for (let i = 0; i < P.length; i += 1) for (let j = i + 1; j < P.length; j += 1) junto = Math.min(junto, Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]) / ((sep * (E[i] + E[j])) / 2))
  const obs = fu.obstaculosFijos.map((o) => ({ p: em(o), r: o.radioM, salvoYo: o.salvoYo }))
  // 23/12: a ti (P[0]) la foto no te aparta en 2D: se apoya en tu retrato
  const encima = obs.length ? Math.min(...P.flatMap((q, i) => obs.map((o) => (i === 0 && o.salvoYo ? Infinity : Math.hypot(q[0] - o.p[0], q[1] - o.p[1]) - o.r)))) : null
  // el rumbo que ves: de TU cuerpo dibujado al suyo, contra el real
  const tuerce = gente.map((q, i) => Math.abs(giro(q, [D[i][0] - yo[0], D[i][1] - yo[1]])))
  const real = gente.map((q, i) => Math.abs(giro(q, D[i])))
  const ap = gente.map((q, i) => [D[i][0] - q[0], D[i][1] - q[1]])
  const sesgo = Math.hypot(ap.reduce((s, a) => s + a[0], 0), ap.reduce((s, a) => s + a[1], 0)) / gente.length
  return { sep: r1(sep), yo: yo.map(r1), tuerceMax: Math.round(Math.max(...tuerce)), realMedio: Math.round(real.reduce((a, b) => a + b, 0) / real.length), tuerceMedio: Math.round(tuerce.reduce((a, b) => a + b, 0) / tuerce.length), apartaMax: r1(Math.max(...ap.map((a) => Math.hypot(...a)))), sesgo: r1(sesgo), junto: Math.round(junto * 100) / 100, encima: encima === null ? null : Math.round(encima * 100) / 100, D: D.map((d) => d.map(r1)) }
}

const out = {}
for (const [e, gente] of Object.entries(ESCENAS))
  for (const [q, foto, nodo] of [['solos', null, null], ['foto', [0.3, -0.2], null], ['fotoAlLado', [6, 0], null], ['nodo', null, [1, 1]]])
    for (const vista of ['3D', '2D']) for (const z of [16.5, 18, 19.5]) out[`${e}/${q}/${vista}/z${z}`] = medir(gente, z, vista, foto, nodo)
process.stdout.write(JSON.stringify(out))
