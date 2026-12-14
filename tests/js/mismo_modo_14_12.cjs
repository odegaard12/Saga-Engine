// 14/12/2026 (iPhone, otra jugadora a 1-3 m: «el suyo sigue en 2D aunque el mío esté en 3D; los dos deben ocultarse o mostrarse a la vez»).
// Banco en Node (sin los GLB privados) de la regla nueva: en una vista TODOS van del modo que tú. Escenas de 1, 2, 5, 10 y 15 jugadores
// (contigo) a 0-10 m de ti, en 2D y 3D, z15 / z17 / z18,5 / z20, cenital y 60°. Mide ANTES (cada uno decide: su modelo y `cuerposQueCeden`,
// grupos en el centroide de sus miembros) y DESPUÉS (`modelosDeLaVista` + `ensenarCuerpos`, grupos fuera de ti: `grupoFueraDeTi`):
//   discrepancias de modo, pares que se pisan en pantalla (con tu elemento aparte) y cuántos fotogramas de un cambio 2D<->3D quedan a medias.
// Lo comprueba tests/test_mismo_modo_14_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')

const base = { lat: 42.71, lon: -8.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)

// La regla de ANTES (6.12.55-56), copiada aquí para medir: quien pisaría el cuerpo de otro cede el suyo (tú nunca).
function cuerposQueCedenAntes(pies, huellaPx) {
  const orden = [...pies].sort((a, b) => Number(b.esYo) - Number(a.esYo) || a.distancia - b.distancia || (a.clave < b.clave ? -1 : 1))
  const quedan = []
  const ceden = new Set()
  for (const c of orden) {
    const pisa = quedan.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < huellaPx * 1.05)
    if (pisa && !c.esYo) ceden.add(c.clave)
    else quedan.push(c)
  }
  return ceden
}

// Gente a 0-10 m de ti, determinista.
function gente(n) {
  let s = 12345 + n
  const azar = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648)
  const otros = []
  for (let i = 1; i < n; i += 1) {
    const r = 10 * Math.sqrt(azar())
    const a = 2 * Math.PI * azar()
    otros.push({ user: 'j' + String(i).padStart(2, '0'), display_name: 'J' + i, presence: 'online', lat: base.lat + (r * Math.sin(a)) / mLat, lon: base.lon + (r * Math.cos(a)) / mLon })
  }
  return otros
}

// Cámara de MapLibre a 1,5 altos de pantalla del centro (iPhone 14: 664 px de mapa).
const CAMARA_PX = 1.5 * 664

// Un fotograma del mapa: la fuente con la separación que pone el mapa, el plan (grupos) y dónde se dibuja cada elemento, en px desde tu pie.
// `version`: 'v56' (6.12.56: medio umbral en metros, grupo en su centroide), 'peor' (14/12 mañana: el umbral entero, peor caso de perspectiva)
// o 'pegado' (14/12 tarde: `separacionesContigo` con la cámara de ahora, como `ponerSeparacion`).
function escena(otros, z, incl, despues, rumbo = 0, cuerpo = false, version = despues ? 'pegado' : 'v56') {
  const fuente = new F.FuentePosicion()
  fuente.separacionM = F.SEPARACION_FIJA_M
  if (version === 'pegado') {
    const s = J.separacionesContigo(z, base.lat, cuerpo)
    fuente.separacionYoM = s.yoM
    fuente.separacionGrupoYoM = s.grupoM
    fuente.separacionYoEnSuelo = cuerpo
    fuente.camaraInclinacion = (incl * Math.PI) / 180
    fuente.camaraRumbo = (rumbo * Math.PI) / 180
    fuente.camaraDistanciaM = CAMARA_PX * J.metrosPorPixel(z, base.lat)
    // Como `ponerSeparacion`: de cerca, los demás también se separan así entre ellos.
    fuente.parConCamara = z >= J.ZOOM_DE_UNO_EN_UNO
    if (fuente.parConCamara) fuente.separacionM = s.parM
  } else fuente.separacionYoM = version === 'peor' ? Math.ceil(J.umbralDeSolapeM(z, base.lat) * 2) / 2 : Math.ceil((J.umbralDeSolapeM(z, base.lat) / 2) * 2) / 2
  const ahora = 1000
  fuente.fijar('yo', 'yo', base, ahora, { precisionM: 5 })
  const anclados = otros.map((j) => {
    const a = fuente.fijar(j.user, 'jugador', { lat: j.lat, lon: j.lon }, ahora, { precisionM: 5 })
    return { ...j, lat: a.lat, lon: a.lon }
  })
  const lejos = J.estaLejos(z)
  // Como el mapa: de cerca, sueltos mientras quepan en la pantalla del iPhone (390 × 664), con tu modo y la inclinación.
  const caben = version === 'pegado' ? J.cabenSueltos(z, base.lat, cuerpo, incl, 390, 664) : Infinity
  const plan = J.planDeJugadores(anclados, lejos ? J.zoomDeReparto(z) : J.ZOOM_DEL_REPARTO, { lejos, racimos: false, propio: base, solape: { zoom: Math.floor(z * 4) / 4, caben } })
  const vivas = new Set(['yo', ...anclados.map((j) => j.user)])
  for (const el of plan) {
    vivas.add(el.clave)
    if (el.tipo === 'grupo') fuente.fijar(el.clave, 'grupo', { lat: el.lat, lon: el.lon }, ahora)
  }
  fuente.podar(vivas)
  fuente.calcular(ahora)
  const mpp = J.metrosPorPixel(z, base.lat)
  const cI = Math.cos((incl * Math.PI) / 180)
  const sR = Math.sin((rumbo * Math.PI) / 180)
  const cR = Math.cos((rumbo * Math.PI) / 180)
  // En pantalla (x, y) y en el suelo (gx, gy), en px desde tu pie: el rumbo gira y la inclinación acorta lo de fondo.
  const px = (p) => {
    const e = ((p.lon - base.lon) * mLon) / mpp
    const n = ((p.lat - base.lat) * mLat) / mpp
    // Con la perspectiva de MapLibre (la cámara a `CAMARA_PX` del centro): lo de fondo encoge, lo de delante crece.
    const fondo = e * sR + n * cR
    const q = version === 'pegado' && incl ? CAMARA_PX / (CAMARA_PX + fondo * Math.sin((incl * Math.PI) / 180)) : 1
    return { x: (e * cR - n * sR) * q, y: -fondo * cI * q, gx: e, gy: n }
  }
  return plan.map((el) => {
    // En la 6.12.56 el grupo se dibujaba en el centroide real de sus miembros; ahora, donde lo deja la fuente.
    const p = el.tipo === 'grupo' && version === 'v56' ? { lat: el.lat, lon: el.lon } : fuente.dibujo(el.clave, ahora)
    const real = px({ lat: el.lat, lon: el.lon })
    return { clave: el.clave, tipo: el.tipo, miembros: el.jugadores.length, ...px(p), rx: real.x, ry: real.y }
  })
}

// 14/12 (tarde): quien está a tu lado, justo al lado. Hueco (px) entre tu borde y el del más cercano, solapes y si el grupo cae en pantalla
// (iPhone 14: 390 × 664 px de mapa, tú en el centro). Retratos y grupos: círculos en pantalla; cuerpos: su aro, en el suelo.
function pegado(n, z, incl, rumbo, tresD, version) {
  const cuerpo = tresD && z >= 16
  // Con 2, el caso del iPhone: la otra jugadora a 2 m (al noreste); con más, gente a 0-10 m.
  const otros = n === 2 ? [{ user: 'j01', display_name: 'J1', presence: 'online', lat: base.lat + Math.sqrt(2) / mLat, lon: base.lon + Math.sqrt(2) / mLon }] : gente(n)
  const els = escena(otros, z, incl, true, rumbo, cuerpo, version)
  const r = J.radioDeRetratoPx(z)
  const aro = L.huellaDeCuerpoPx(z, base.lat) / 2
  const yo = { clave: 'yo', tipo: 'jugador', x: 0, y: 0, gx: 0, gy: 0 }
  const todos = [yo, ...els]
  const hueco = (a, b) => {
    const enSuelo = cuerpo && a.tipo === 'jugador' && b.tipo === 'jugador'
    if (enSuelo) return Math.hypot(a.gx - b.gx, a.gy - b.gy) - 2 * aro
    const ra = a.tipo === 'jugador' && cuerpo ? aro : r
    const rb = b.tipo === 'jugador' && cuerpo ? aro : r
    return Math.hypot(a.x - b.x, a.y - b.y) - ra - rb
  }
  let solapes = 0
  for (let a = 0; a < todos.length; a += 1) for (let b = a + 1; b < todos.length; b += 1) if (hueco(todos[a], todos[b]) < -0.5) solapes += 1
  // Sólo cuenta quien se apartó de su sitio (el grupo siempre: su sitio es el centroide): quien ya está lejos de ti, lejos se queda.
  const apartados = els.filter((e) => e.tipo === 'grupo' || Math.hypot(e.x - e.rx, e.y - e.ry) > 0.5)
  // 14/12 (noche): el hueco de cada apartado con su vecino más cercano (tú o cualquiera de los demás), no sólo contigo.
  const contigo = apartados.map((e) => Math.min(...todos.filter((o) => o !== e).map((o) => hueco(o, e))))
  const fuera = els.filter((e) => Math.abs(e.x) + r > 195 || Math.abs(e.y) + r > 332).length
  const red = (v) => (contigo.length ? Math.round(v * 10) / 10 : null)
  return { huecoMin: red(Math.min(...contigo)), huecoMax: red(Math.max(...contigo)), apartados: apartados.length, solapes, fuera, elementos: todos.length, grupos: els.filter((e) => e.tipo === 'grupo').length, sueltos: els.filter((e) => e.tipo === 'jugador').length }
}

function medir(n, z, incl, tresD, despues) {
  const els = escena(gente(n), z, incl, despues)
  const retratoPx = 2 * J.radioDeRetratoPx(z)
  const cuerpoPx = L.huellaDeCuerpoPx(z, base.lat)
  const permitido = L.formaQuePermiteTresD(z, incl, tresD)
  const jugadores = els.filter((e) => e.tipo === 'jugador')
  // Todos los modelos en memoria salvo el de uno de los demás (el caso del iPhone: el suyo no estaba en el móvil).
  const modelos = [{ clave: 'yo', esYo: true, mx: 'm0', estado: 'listo' }, ...jugadores.map((e, i) => ({ clave: e.clave, esYo: false, mx: 'm' + ((i % 3) + 1), estado: i === 0 ? 'fallo' : 'listo' }))]
  let cuerpos
  if (despues) {
    const v = L.modelosDeLaVista({ permitido, jugadores: modelos, esperaMs: 0, yaConCuerpos: false })
    const ve = L.ensenarCuerpos({ ...v, yaConCuerpos: false, montados: true, esperaMs: 0 })
    cuerpos = new Set(ve ? modelos.filter((m) => m.estado === 'listo' || v.repuesto.has(m.clave)).map((m) => m.clave) : [])
  } else {
    cuerpos = new Set(permitido ? modelos.filter((m) => m.estado === 'listo').map((m) => m.clave) : [])
    const pies = [{ clave: 'yo', esYo: true, x: 0, y: 0, distancia: 0 }, ...jugadores.filter((e) => cuerpos.has(e.clave)).map((e) => ({ clave: e.clave, esYo: false, x: e.x, y: e.y, distancia: Math.hypot(e.x, e.y) }))]
    if (permitido) for (const c of cuerposQueCedenAntes(pies, cuerpoPx)) cuerpos.delete(c)
  }
  const yoCuerpo = cuerpos.has('yo')
  const todos = [{ clave: 'yo', x: 0, y: 0, esYo: true, d: yoCuerpo ? cuerpoPx : retratoPx }, ...els.map((e) => ({ ...e, esYo: false, d: e.tipo === 'jugador' && cuerpos.has(e.clave) ? cuerpoPx : retratoPx }))]
  const discrepancias = jugadores.filter((e) => cuerpos.has(e.clave) !== yoCuerpo).length
  let pares = 0
  let conYo = 0
  let peor = 0
  for (let a = 0; a < todos.length; a += 1)
    for (let b = a + 1; b < todos.length; b += 1) {
      const dist = Math.hypot(todos[a].x - todos[b].x, todos[a].y - todos[b].y)
      const toque = (todos[a].d + todos[b].d) / 2
      if (dist < toque - 0.5) {
        if (todos[a].esYo || todos[b].esYo) conYo += 1
        else pares += 1
        peor = Math.max(peor, 1 - dist / toque)
      }
    }
  return { discrepancias, pares, conYo, peor: Math.round(peor * 100) / 100, elementos: todos.length, grupos: els.filter((e) => e.tipo === 'grupo').map((e) => e.miembros), yoCuerpo }
}

const out = { antes: {}, despues: {} }
for (const n of [1, 2, 5, 10, 15])
  for (const z of [15, 17, 18.5, 20])
    for (const incl of [0, 60])
      for (const tresD of [false, true]) {
        const k = `n${n}_z${z}_i${incl}_${tresD ? '3d' : '2d'}`
        out.antes[k] = medir(n, z, incl, tresD, false)
        out.despues[k] = medir(n, z, incl, tresD, true)
      }
const suma = (o, c) => Object.values(o).reduce((t, v) => t + v[c], 0)
out.tabla = {}
for (const c of ['discrepancias', 'pares', 'conYo']) out.tabla[c] = { antes: suma(out.antes, c), despues: suma(out.despues, c) }

// Cambio 2D -> 3D con 15 jugadores y modelos que llegan a destiempo (el de uno de los demás, nunca): fotograma a fotograma (33 ms),
// cuántos fotogramas enseñan cuerpos a unos sí y a otros no.
{
  const llega = { yo: 0 }
  for (let i = 1; i < 15; i += 1) llega['j' + i] = i === 7 ? Infinity : 150 * i
  const claves = Object.keys(llega)
  let mediasAntes = 0
  let mediasDespues = 0
  let primero = -1
  let ya = false
  for (let t = 0; t <= 4000; t += 33) {
    const estado = (k) => (t >= llega[k] ? 'listo' : llega[k] === Infinity && t > 2000 ? 'fallo' : 'cargando')
    // ANTES: cada uno con su modelo.
    const nAntes = claves.filter((k) => estado(k) === 'listo').length
    if (nAntes > 0 && nAntes < claves.length) mediasAntes += 1
    const modelos = claves.map((k) => ({ clave: k, esYo: k === 'yo', mx: 'm' + k, estado: estado(k) }))
    const v = L.modelosDeLaVista({ permitido: true, jugadores: modelos, esperaMs: t, yaConCuerpos: ya })
    const ve = L.ensenarCuerpos({ ...v, yaConCuerpos: ya, montados: true, esperaMs: t })
    const n = ve ? modelos.filter((m) => m.estado === 'listo' || v.repuesto.has(m.clave)).length : 0
    if (n > 0 && n < claves.length) mediasDespues += 1
    if (ve && primero < 0) primero = t
    ya = ve
  }
  out.transicion = { mediasAntes, mediasDespues, primeroMs: primero }
}

// Casos de la regla.
{
  const m = (clave, estado, esYo = false) => ({ clave, esYo, mx: 'mx-' + clave, estado })
  const r = (o) => {
    const v = L.modelosDeLaVista(o)
    return { construir: v.construir, esperando: v.esperando, repuesto: Object.fromEntries(v.repuesto) }
  }
  out.casos = {
    sinPermiso: r({ permitido: false, jugadores: [m('yo', 'listo', true), m('a', 'listo')], esperaMs: 0, yaConCuerpos: false }),
    falloConRepuesto: r({ permitido: true, jugadores: [m('yo', 'listo', true), m('a', 'fallo')], esperaMs: 0, yaConCuerpos: false }),
    esperaAlEntrar: r({ permitido: true, jugadores: [m('yo', 'listo', true), m('a', 'cargando')], esperaMs: 100, yaConCuerpos: false }),
    esperaAgotada: r({ permitido: true, jugadores: [m('yo', 'listo', true), m('a', 'cargando')], esperaMs: L.ESPERA_MAXIMA_DE_MODELOS_MS, yaConCuerpos: false }),
    yaConCuerpos: r({ permitido: true, jugadores: [m('yo', 'listo', true), m('a', 'cargando')], esperaMs: 0, yaConCuerpos: true }),
    sinYoRepuestoPorClave: r({ permitido: true, jugadores: [m('c', 'listo'), m('b', 'listo'), m('a', 'fallo')], esperaMs: 0, yaConCuerpos: false }),
    ningunModelo: r({ permitido: true, jugadores: [m('yo', 'fallo', true), m('a', 'fallo')], esperaMs: 0, yaConCuerpos: false }),
    ensenarSinMontar: L.ensenarCuerpos({ construir: true, esperando: false, yaConCuerpos: false, montados: false, esperaMs: 100 }),
    ensenarMontados: L.ensenarCuerpos({ construir: true, esperando: false, yaConCuerpos: false, montados: true, esperaMs: 100 }),
  }
}
// El grupo, fuera de ti (en pantalla con la cámara inclinada; sin vista, en metros).
{
  const yo = base
  const g = { lat: base.lat + 2 / mLat, lon: base.lon }
  const a = F.grupoFueraDeTi(g, yo, 30, 'g')
  const b = F.grupoFueraDeTi({ lat: base.lat + 40 / mLat, lon: base.lon }, yo, 30, 'g')
  const c = F.grupoFueraDeTi(yo, yo, 30, 'g')
  out.grupo = { norte: Math.round((2 + a.norte) * 100) / 100, lejos: [b.este, b.norte], encima: Math.round(Math.hypot(c.este, c.norte) * 100) / 100 }
}
// 14/12 (tarde): pegado a ti con la cámara de ahora; 'peor' es la separación de la mañana (siempre la de 60°).
out.pegado = { peor: {}, pegado: {} }
for (const n of [2, 5, 10, 15])
  for (const z of [17, 18.5, 19, 20])
    for (const incl of [0, 45, 60])
      for (const rumbo of [0, 37])
        for (const tresD of [false, true]) {
          const k = `n${n}_z${z}_i${incl}_r${rumbo}_${tresD ? '3d' : '2d'}`
          out.pegado.peor[k] = pegado(n, z, incl, rumbo, tresD, 'peor')
          out.pegado.pegado[k] = pegado(n, z, incl, rumbo, tresD, 'pegado')
        }
process.stdout.write(JSON.stringify(out))
