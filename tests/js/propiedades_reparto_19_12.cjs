// 19/12/2026: batería de PROPIEDADES del reparto de jugadores en el mapa. Escenas aleatorias deterministas (semilla fija) con la
// `ponerSeparacion` REAL del mapa (recortada y transpilada, como relaciones_en_el_nodo_16_12.cjs) y la FuentePosicion real.
// Invariantes: sin solapes de cuerpo/retrato; nadie (tú tampoco) dentro de una peana o moneda; mismo modo para todos; orden real
// (norte-sur y este-oeste, y a lo largo del rumbo real); quien está a tu lado sigue a tu lado; y estabilidad (un paso pequeño de zoom,
// inclinación dentro del modo o giro no mueve a nadie más que un umbral). Uso: node propiedades_reparto_19_12.cjs  (N=2000, SEMILLA=19121)
// Salida JSON: {escenas, ms, cuentas:{invariante:n}, peores:{invariante:[caso minimo...]}}. Lo lanza tests/test_propiedades_reparto_19_12.py.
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
const fin = tsx.indexOf('\nconst ZOOM_DE_REFERENCIA', ini)
const js = ts.transpileModule(tsx.slice(ini, fin), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText
const deps = { ...J, ...L, ...C, ...F, ZOOM_DE_REFERENCIA: 17.5 }
const nombres = Object.keys(deps).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k))
const ponerSeparacion = new Function(...nombres, `${js}\nreturn ponerSeparacion`)(...nombres.map((k) => deps[k]))

const N = Number(process.env.N || 2000)
const lat = 42.7
const lon0 = -3.7
const M = 111320
const kLon = M * Math.cos((lat * Math.PI) / 180)
const en = (e, n) => ({ lat: lat + n / M, lon: lon0 + e / kLon })
const rel = (p) => [(p.lon - lon0) * kLon, (p.lat - lat) * M]
const T = 100000

function rng(s) { let a = s >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const R = rng(Number(process.env.SEMILLA || 19121) + 7919 * Number(process.env.TROZO || 0))
const u = (a, b) => a + (b - a) * R()
const pick = (xs) => xs[Math.floor(R() * xs.length)]

function generar() {
  const n = 1 + Math.floor(R() * 15)
  const layout = pick(['fila', 'juntos', 'dispersos', 'mixto'])
  const rumbo = u(0, 2 * Math.PI)
  const yo = [0, 0]
  const ro = []
  for (let i = 0; i < n - 1; i += 1) {
    let p
    const lay = layout === 'mixto' ? pick(['fila', 'juntos', 'dispersos']) : layout
    if (lay === 'fila') { const d = (i + 1) * u(0.8, 3); p = [Math.sin(rumbo) * d + u(-0.4, 0.4), Math.cos(rumbo) * d + u(-0.4, 0.4)] }
    else if (lay === 'juntos') { const a = u(0, 6.283); const d = u(0, 7); p = [Math.cos(a) * d, Math.sin(a) * d] }
    else { const a = u(0, 6.283); const d = u(5, 60); p = [Math.cos(a) * d, Math.sin(a) * d] }
    ro.push(p)
  }
  const k = Math.floor(R() * 4)
  const nodos = []
  for (let i = 0; i < k; i += 1) {
    const cerca = R() < 0.4
    const a = u(0, 6.283); const d = cerca ? u(0, 8) : u(5, 45)
    nodos.push({ e: Math.cos(a) * d, n: Math.sin(a) * d, m: i === 0 ? pick([30, 50]) : 0 })
  }
  return { n, layout, rumbo, yo, otros: ro, nodos, z: u(16, 20.5), dos: R() < 0.5, bearing: u(0, 360) }
}

const mapa = (zoom, pitch, bearing = 0) => ({ getZoom: () => zoom, getPitch: () => pitch, getBearing: () => bearing, getCenter: () => ({ lat, lng: lon0 }), getCanvas: () => ({ clientWidth: 390, clientHeight: 800 }) })

function correr(s, { z = s.z, pitch = s.dos ? 0 : 60, bearing = s.bearing } = {}) {
  const fu = new F.FuentePosicion()
  fu.postes = s.nodos.map((q) => ({ ...en(q.e, q.n), monedaPx: 28, toquePx: 36, ...(q.m ? { entrada: { ...en(q.e, q.n), m: q.m } } : {}) }))
  fu.pesoCuerpo = () => (s.dos ? 0 : 1)
  fu.pesoMoneda = () => (s.dos ? 1 : 0)
  fu.reducido = true
  ponerSeparacion(fu, mapa(z, pitch, bearing), lat, !s.dos, [])
  fu.fijar('yo', 'yo', en(...s.yo), 0)
  s.otros.forEach((p, i) => fu.fijar('o' + i, 'jugador', en(...p), 0))
  fu.calcular(0)
  fu.calcular(T)
  const d = { yo: rel(fu.retratoPropio('yo', T)) }
  const esc = { yo: fu.escala('yo') }
  s.otros.forEach((_, i) => { d['o' + i] = rel(fu.dibujo('o' + i, T)); esc['o' + i] = fu.escala('o' + i) })
  return { fu, d, esc, z }
}
/** 30/12: el fotograma siguiente del MISMO mapa con otro zoom, como en el móvil (lo que cambia el reparto se recorre, no se salta). */
function sigue(s, fu, z) {
  fu.reducido = false
  ponerSeparacion(fu, mapa(z, s.dos ? 0 : 60, s.bearing), lat, !s.dos, [])
  fu.calcular(T + 16)
  const d = { yo: rel(fu.retratoPropio('yo', T + 16)) }
  s.otros.forEach((_, i) => { d['o' + i] = rel(fu.dibujo('o' + i, T + 16)) })
  return { d }
}

const cuentas = { solape: 0, peana: 0, modo: 0, orden: 0, ordenRumbo: 0, ladoLado: 0, saltoZoom: 0, saltoPitch: 0, giro: 0 }
const peores = Object.fromEntries(Object.keys(cuentas).map((k) => [k, []]))
const sinHalo = Object.fromEntries(Object.keys(cuentas).map((k) => [k, 0]))
const sinNodos = Object.fromEntries(Object.keys(cuentas).map((k) => [k, 0]))
const r2 = (x) => Math.round(x * 100) / 100
function anota(k, s, extra) {
  cuentas[k] += 1
  const q0 = s.nodos.find((q) => q.m)
  const enHalo = q0 ? [s.yo, ...s.otros].filter((p) => Math.hypot(p[0] - q0.e, p[1] - q0.n) <= q0.m).length : 0
  if (enHalo === 0) sinHalo[k] += 1
  if (!s.nodos.length) sinNodos[k] += 1
  peores[k].push({ n: s.n, enHalo, extra, s: { z: r2(s.z), dos: s.dos, rumbo: r2(s.rumbo), yo: s.yo, otros: s.otros.map((p) => p.map(r2)), nodos: s.nodos.map((q) => ({ e: r2(q.e), n: r2(q.n), m: q.m })) } })
}

if (process.env.CASO) { const s = JSON.parse(process.env.CASO); const r = correr(s); const h = J.huellasDelHaloM(s.z, lat); process.stderr.write(JSON.stringify({ d: r.d, podio: h.podio, obs: r.fu.obstaculosFijos.map((o) => o.radioM), sep: r.fu.separacionM, esc: r.fu.escalaApartado, nodos: r.fu.postes.map(rel) }) + '\n'); process.exit(0) }
const t0 = Date.now()
for (let i = 0; i < N; i += 1) {
  const s = generar()
  const { fu, d, esc } = correr(s)
  const ids = ['yo', ...s.otros.map((_, j) => 'o' + j)]
  const real = { yo: s.yo }
  s.otros.forEach((p, j) => { real['o' + j] = p })
  const h = J.huellasDelHaloM(s.z, lat)
  const huella = fu.separacionM * fu.escalaApartado
  // 1) solapes: nadie a menos de la huella (que encoge con su escala) de otro
  let peor = null
  for (let a = 0; a < ids.length; a += 1) for (let b = a + 1; b < ids.length; b += 1) {
    const dist = Math.hypot(d[ids[a]][0] - d[ids[b]][0], d[ids[a]][1] - d[ids[b]][1])
    const min = huella * Math.min(esc[ids[a]], esc[ids[b]]) - 0.1
    if (dist < min && (!peor || min - dist > peor.f)) peor = { par: [ids[a], ids[b]], dist: r2(dist), min: r2(min), f: min - dist }
  }
  if (peor) anota('solape', s, peor)
  // 2) peana (3D) o moneda (2D): nadie dentro, tú tampoco
  let pp = null
  for (const q of fu.postes) {
    const c = rel(q)
    const lim = s.dos ? F.radioDeMonedaM(q, fu.monedas) - F.HOLGURA_PIES_PEANA * huella - 0.1 : h.podio - 0.1
    for (const id of ids) {
      const dist = Math.hypot(d[id][0] - c[0], d[id][1] - c[1])
      if (dist < lim && (!pp || lim - dist > pp.f)) pp = { id, dist: r2(dist), lim: r2(lim), f: lim - dist }
    }
  }
  if (pp) anota('peana', s, pp)
  // 3) mismo modo: todos con el mismo peso y un obstáculo sólido por nodo en el modo de la vista
  const w = new Set(ids.map((id) => `${fu.pesoCuerpo(id)}/${fu.pesoMoneda(id)}`))
  if (w.size !== 1 || fu.obstaculosFijos.length !== (s.nodos.length)) anota('modo', s, { pesos: [...w], obstaculos: fu.obstaculosFijos.length, nodos: s.nodos.length })
  // 4) orden real: norte-sur y este-oeste (pares a más de 0,5 m) y a lo largo del rumbo (a más de 1,5 m)
  // 22/12: junto a un nodo, sólo la inversión que se ve (a más de 4 m reales, más que el error del GPS, y dibujada a más de 1 m): el reparto cerca del
  // sitio real y en su rumbo cede el orden por ejes de quien está casi a la par. Sin nodos, exacto.
  const [deReal, deDibujo] = s.nodos.length ? [4, 1] : [0.5, 0.01]
  let om = null
  let omr = null
  const ux = Math.sin(s.rumbo); const uy = Math.cos(s.rumbo)
  for (let a = 0; a < ids.length; a += 1) for (let b = a + 1; b < ids.length; b += 1) {
    const A = ids[a]; const B = ids[b]
    for (const k of [0, 1]) {
      const rr = real[A][k] - real[B][k]; const dd = d[A][k] - d[B][k]
      if (Math.abs(rr) > deReal && Math.sign(rr) !== Math.sign(dd) && Math.abs(dd) > deDibujo) om ??= { par: [A, B], eje: k ? 'N' : 'E', real: r2(rr), dib: r2(dd) }
    }
    const pr = (real[A][0] - real[B][0]) * ux + (real[A][1] - real[B][1]) * uy
    const pd = (d[A][0] - d[B][0]) * ux + (d[A][1] - d[B][1]) * uy
    if (Math.abs(pr) > 1.5 && Math.sign(pr) !== Math.sign(pd) && Math.abs(pd) > 0.05) omr ??= { par: [A, B], real: r2(pr), dib: r2(pd) }
  }
  if (om) anota('orden', s, om)
  if (omr) anota('ordenRumbo', s, omr)
  // 5) a tu lado: quien está a <3 m de ti y casi a la par (proyección en el rumbo < 1 m) sigue a tu lado (ni delante ni detrás >2 huellas), salvo peana cerca
  const cercaPeana = fu.postes.some((q) => Math.hypot(...rel(q)) < h.podio + 4 * huella)
  if (!cercaPeana) for (let j = 0; j < s.otros.length; j += 1) {
    const p = s.otros[j]
    const dr = Math.hypot(p[0], p[1])
    const proj = p[0] * ux + p[1] * uy
    if (dr < 3 && Math.abs(proj) < 1) {
      const dd = [d['o' + j][0] - d.yo[0], d['o' + j][1] - d.yo[1]]
      const pd = dd[0] * ux + dd[1] * uy
      if (Math.abs(pd) > 2 * huella) { anota('ladoLado', s, { id: 'o' + j, realAlLado: r2(proj), dibujadoAdelante: r2(pd), huella: r2(huella) }); break }
    }
  }
  // 6) estabilidad: un paso pequeño (zoom ±0,05; inclinación ±3° dentro del modo; giro ±5°) mueve a cada uno poco
  const umbral = (id) => 0.5 + 0.15 * Math.hypot(d[id][0] - real[id][0], d[id][1] - real[id][1])
  const salto = (b, k, ex) => {
    let m = null
    for (const id of ids) { const mv = Math.hypot(b.d[id][0] - d[id][0], b.d[id][1] - d[id][1]); if (mv > umbral(id) && (!m || mv > m.mv)) m = { id, mv: r2(mv), umbral: r2(umbral(id)), ...ex } }
    if (m) anota(k, s, m)
  }
  salto(correr(s, { pitch: s.dos ? 0 : 63 }), 'saltoPitch', { paso: '+3° inclinación' })
  salto(correr(s, { bearing: s.bearing + 5 }), 'giro', { paso: '+5° giro' })
  salto(sigue(s, fu, Math.min(20.5, s.z + 0.05)), 'saltoZoom', { paso: '+0,05 zoom' })
}
for (const k of Object.keys(peores)) { const o = peores[k].sort((a, b) => a.n - b.n); peores[k] = [...o.filter((c) => !c.s.nodos.length).slice(0, 3), ...o.filter((c) => c.s.nodos.length).slice(0, 2)] }
process.stdout.write(JSON.stringify({ escenas: N, ms: Date.now() - t0, cuentas, sinHalo, sinNodos, peores }))
