// 02/01/2027 (el dueño: «al ampliar y desampliar se movían, no quedaban fijos en la ubicación»; «el +7 de lejos no está en su ubicación, y con algo de
// zoom se vuelve a reubicar»): el reparto TAL CUAL lo monta el mapa (`ponerSeparacion`, recortada y transpilada) a todos los zooms, en 2D y en 3D, con
// cualquier cámara. Mide cuánto se mueve cada uno, si alguien se pisa o toca una peana, y dónde cae el número de los grupos. Lo comprueba
// tests/test_zoom_fijo_02_01.py.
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
const js = ts.transpileModule(tsx.slice(ini, tsx.indexOf('\n}\n', ini) + 2), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText
const deps = { ...J, ...L, ...C, ...F }
const nombres = Object.keys(deps).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k))
const ponerSeparacion = new Function(...nombres, `${js}\nreturn ponerSeparacion`)(...nombres.map((k) => deps[k]))

const lat = 42.5
const lon = -3.6
const kLon = 111320 * Math.cos((lat * Math.PI) / 180)
const en = (e, n) => ({ lat: lat + n / 111320, lon: lon + e / kLon })
const em = (p) => [(p.lon - lon) * kLon, (p.lat - lat) * 111320]
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const mapa = (z, pitch, rumbo) => ({ getZoom: () => z, getPitch: () => pitch, getBearing: () => rumbo, getCenter: () => ({ lat, lng: lon }), getCanvas: () => ({ clientWidth: 390, clientHeight: 800 }) })
const corro = (n) => {
  let s = 777 + n
  const azar = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
  return Array.from({ length: n - 1 }, () => { const r = 10 * Math.sqrt(azar()), a = 2 * Math.PI * azar(); return [r * Math.cos(a), r * Math.sin(a)] })
}
const ESCENAS = {}
for (const [g, gente] of [['dos', [[1.4, 1.4]]], ['fila', [[2, 0], [4, 0], [6, 0], [8, 0]]], ['cinco', corro(5)], ['diez', corro(10)], ['quince', corro(15)]])
  for (const [q, nodos] of [['campo', []], ['nodo', [[6, 3]]], ['nodos', [[6, 3], [-70, 10], [45, 40]]]]) ESCENAS[`${g}/${q}`] = { gente, nodos }
const CAMARAS = [[false, 0, 0], [false, 0, 140], [true, 0, 0], [true, 35, 60], [true, 60, 200]]
const ZOOMS = [15, 16.5, 16.99, 17, 17.2, 17.5, 18, 18.7, 19.5]
const r2 = (x) => Math.round(x * 100) / 100

const escenas = {}
for (const [nombre, { gente, nodos }] of Object.entries(ESCENAS)) {
  const fu = new F.FuentePosicion()
  fu.reducido = true
  fu.postes = nodos.map((p, i) => ({ ...en(...p), monedaPx: J.radioDeMonedaPx(i ? 'hecho' : 'actual'), toquePx: 36, entrada: i ? undefined : { ...en(...p), m: 50 } }))
  fu.fijar('yo', 'yo', en(0, 0), 0)
  gente.forEach((p, i) => fu.fijar('o' + i, 'jugador', en(...p), 0))
  const ids = ['yo', ...gente.map((_, i) => 'o' + i)]
  let t = 1000
  let base = null
  const r = { mueveM: 0, seMeteUnoEnOtroM: Infinity, retratosM: Infinity, peanaM: Infinity, lejosM: 0 }
  for (const z of ZOOMS) for (const [tresD, pitch, rumbo] of CAMARAS) {
    fu.pesoMoneda = () => (tresD ? 0 : 1)
    fu.pesoCuerpo = () => (tresD ? 1 : 0)
    ponerSeparacion(fu, mapa(z, pitch, rumbo), lat, tresD, [])
    fu.calcular((t += 5000))
    const P = ids.map((id) => em(id === 'yo' ? fu.retratoPropio('yo', t) : fu.dibujo(id, t)))
    base ??= P
    P.forEach((p, i) => { r.mueveM = Math.max(r.mueveM, dist(p, base[i])) })
    if (z < L.ZOOM_MINIMO_AVATARES) continue
    const E = ids.map((id) => fu.escala(id))
    const mpp = L.metrosPorPixel(z, lat)
    // lo medido de un cuerpo de pie: 0,42 de ancho por cada metro de alto; un retrato, su círculo
    const ancho = (tresD ? 0.42 * L.alturaEnPantallaPx(z, lat) : L.ladoDeRetratoPx(z)) * mpp
    for (let a = 0; a < P.length; a += 1) for (let b = a + 1; b < P.length; b += 1) {
      const hueco = dist(P[a], P[b]) - (ancho * (E[a] + E[b])) / 2
      if (tresD) r.seMeteUnoEnOtroM = Math.min(r.seMeteUnoEnOtroM, hueco)
      else r.retratosM = Math.min(r.retratosM, hueco / ancho)
    }
    if (tresD) for (const q of nodos) P.forEach((p, i) => { r.peanaM = Math.min(r.peanaM, dist(p, q) - J.RADIO_PEANA_PX * L.factorDeTamanoDeNodo(z) * mpp - (ancho * E[i]) / 2) })
  }
  base.forEach((p, i) => { r.lejosM = Math.max(r.lejosM, dist(p, i ? gente[i - 1] : [0, 0])) })
  for (const k of Object.keys(r)) r[k] = Number.isFinite(r[k]) ? r2(r[k]) : null
  escenas[nombre] = r
}

// El número de los grupos, de z10 al paso a personas: siempre en el sitio real de alguien o de un nodo, y ampliar sólo lo parte.
const j = (id, e, n) => ({ user: id, display_name: id, presence: 'live', ...en(e, n) })
const nodos = [en(0, 0), en(260, 90)]
const gente = [j('a', 9, 4), j('b', -12, 6), j('c', 3, -14), j('d', -400, -9), j('e', -380, 12), j('f', 255, 92), j('g', 262, 80), j('h', 900, 500)]
const reales = [...gente, ...nodos]
let fuera = 0
let bajan = 0
let quedan = 0
for (let z = 10; z < L.ZOOM_MINIMO_AVATARES; z += 0.05) {
  const plan = J.planDeJugadores(gente, z, { lejos: true, racimos: false, solape: { zoom: z }, propio: en(-3000, 0), conmigo: true, nodos })
  for (const el of plan) fuera = Math.max(fuera, Math.min(...reales.map((p) => dist(em(p), em(el)))))
  if (plan.length < quedan) bajan += 1 // ampliar sólo parte grupos: nunca quedan menos iconos que antes
  quedan = plan.length
}

const zs = []
for (let z = 17; z <= 19.5; z += 0.25) zs.push(z)
const proporcion = zs.map((z) => L.alturaEnPantallaPx(z, lat) / L.factorDeTamanoDeNodo(z))
process.stdout.write(JSON.stringify({
  escenas,
  grupos: { fueraM: r2(fuera), bajan },
  proporcion: Math.max(...proporcion) / Math.min(...proporcion),
  px: { z17: r2(L.alturaEnPantallaPx(17, lat)), z17_5: r2(L.alturaEnPantallaPx(17.5, lat)), z19_5: r2(L.alturaEnPantallaPx(19.5, lat)) },
  suelo: L.alturaVirtualM(17, lat) / L.alturaVirtualM(19.5, lat),
  juego: L.ZOOM_DE_JUEGO - L.ZOOM_MINIMO_AVATARES,
}))
