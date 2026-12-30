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

const base = { lat: 42.71, lon: -3.69 }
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

// 15/12 (noche): en fila (uno delante de otro hacia el norte, a 1 m, tú el segundo) y una pareja casi encima (0,1 m).
function fila(n) {
  return Array.from({ length: n - 1 }, (_, i) => ({ user: 'f' + i, display_name: 'F' + i, presence: 'online', lat: base.lat + (i === 0 ? -1 : i) / mLat, lon: base.lon + (i === n - 2 ? 0.1 : 0) / mLon }))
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
// `version`: 'v56' (6.12.56: medio umbral en metros, grupo en su centroide) o 'fijo' (15/12, como `ponerSeparacion`: cada uno en su sitio
// real y sólo `SEPARACION_FIJA_M` entre personas, sin zoom ni cámara; con la vista de cuerpos, nadie en grupo).
function escena(otros, z, incl, despues, rumbo = 0, cuerpo = false, version = despues ? 'fijo' : 'v56') {
  const fuente = new F.FuentePosicion()
  if (version === 'fijo') {
    // 15/12 (tarde): con cuerpos, lo que ocupan a la escala de ahora (`separacionEntreCuerposM`), como el mapa.
    // el reparto con la de referencia (z16) y el apartado escalado a la de ahora (`escalaApartado`)
    // y con retratos (2D), su huella en pantalla en metros (`separacionEntreRetratosM`), como `ponerSeparacion`
    const huella = (zz) => (cuerpo ? L.separacionEntreCuerposM(zz, base.lat) : Math.max(F.SEPARACION_FIJA_M, J.separacionEntreRetratosM(zz, base.lat)))
    const sep = huella(L.ZOOM_MINIMO_AVATARES)
    fuente.separacionM = sep
    fuente.separacionYoM = sep
    fuente.escalaApartado = huella(Math.max(L.ZOOM_MINIMO_AVATARES, z)) / sep
    fuente.separacionYoEnSuelo = true
    fuente.inflar = true
    // como `ponerSeparacion` en un iPhone (390 px de lado corto): el corro cabe en un radio de media pantalla a z19,5
    fuente.cabe = { radioM: 0.5 * 390 * J.metrosPorPixel(19.5, base.lat), t: huella(19.5) / sep }
  } else {
    fuente.separacionM = 6
    fuente.separacionYoM = Math.ceil((J.umbralDeSolapeM(z, base.lat) / 2) * 2) / 2
  }
  const ahora = 1000
  fuente.fijar('yo', 'yo', base, ahora, { precisionM: 5 })
  const anclados = otros.map((j) => {
    const a = fuente.fijar(j.user, 'jugador', { lat: j.lat, lon: j.lon }, ahora, { precisionM: 5 })
    return { ...j, lat: a.lat, lon: a.lon }
  })
  const lejos = J.estaLejos(z)
  const plan = J.planDeJugadores(anclados, lejos ? J.zoomDeReparto(z) : J.ZOOM_DEL_REPARTO, { lejos, racimos: false, propio: base, solape: { zoom: Math.floor(z * 4) / 4, cuerpo: version === 'fijo' && cuerpo } })
  const vivas = new Set(['yo', ...anclados.map((j) => j.user)])
  for (const el of plan) {
    vivas.add(el.clave)
    if (el.tipo === 'grupo') fuente.fijar(el.clave, 'grupo', { lat: el.lat, lon: el.lon }, ahora)
  }
  fuente.podar(vivas)
  fuente.calcular(ahora)
  // la escala de grupo sale del cálculo anterior y se suaviza en el tiempo: se asienta (2 s)
  for (let paso = 1; paso <= 20; paso += 1) fuente.calcular(ahora + paso * 100)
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
    const q = version === 'fijo' && incl ? CAMARA_PX / (CAMARA_PX + fondo * Math.sin((incl * Math.PI) / 180)) : 1
    return { x: (e * cR - n * sR) * q, y: -fondo * cI * q, gx: e, gy: n }
  }
  const salida = plan.map((el) => {
    // En la 6.12.56 el grupo se dibujaba en el centroide real de sus miembros; ahora, donde lo deja la fuente.
    const p = el.tipo === 'grupo' && version === 'v56' ? { lat: el.lat, lon: el.lon } : fuente.dibujo(el.clave, ahora + 2000)
    const real = px({ lat: el.lat, lon: el.lon })
    return { clave: el.clave, tipo: el.tipo, miembros: el.jugadores.length, ...px(p), rx: real.x, ry: real.y, rgx: real.gx, rgy: real.gy, escala: fuente.escala(el.clave) }
  })
  // 15/12 (noche): tu escala de grupo (tu cuerpo, del tamaño de los de tu grupo)
  salida.escalaYo = fuente.escala('yo')
  return salida
}

function medir(n, z, incl, tresD, despues) {
  const els = escena(gente(n), z, incl, despues, 0, tresD && z >= 16)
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
// cuántos fotogramas enseñan cuerpos a unos sí y a otros todavía no, y con cuántos se acaba.
{
  const llega = { yo: 0 }
  for (let i = 1; i < 15; i += 1) llega['j' + i] = i === 7 ? Infinity : 150 * i
  const claves = Object.keys(llega)
  let mediasAntes = 0
  let faltaAlguienMs = 0
  let alFinal = 0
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
    if (n > 0 && n < claves.length) faltaAlguienMs += 33
    alFinal = n
    if (ve && primero < 0) primero = t
    ya = ve
  }
  out.transicion = { mediasAntes, faltaAlguienMs, alFinal, primeroMs: primero }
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
// 15/12 (el dueño: «al ampliar o girar se reubican»): con cuerpos (z16-20, cenital a 60°, rumbo 0-90°) cada uno en el MISMO punto del
// suelo: lo que se mueve un jugador (m) entre todas las cámaras, nadie en grupo y la distancia mínima entre dos personas (contigo incluido).
// 15/12 (tarde, «un jugador no puede estar dentro de otro»): la distancia mínima entre dos cuerpos es la de su escala (`separacionEntreCuerposM`):
// `holguraM` = la menor (distancia − separación a ese zoom) de todos los pares (≥ 0: ningún cilindro se mete en otro); y lo que se mueve
// un jugador de un paso de zoom de 0,05 al siguiente (continuo, sin saltos), y entre cámaras al mismo zoom (0 m).
// 15/12 (noche, el dueño: «si uno está más al norte / más adelante que yo, tiene que verse más adelante»): para todos los pares (tú
// incluido), signo(Δnorte real) == signo(Δnorte dibujado) y lo mismo este-oeste (pares con |Δ real| > 1 cm), y lo más lejos de su
// sitio real que se dibuja alguien (m).
out.orden = {}
function orden(otros, z, cuerpo, k) {
  const els = escena(otros, z, 0, true, 0, cuerpo).filter((e) => e.tipo === 'jugador')
  const mpp = J.metrosPorPixel(z, base.lat)
  const p = [{ gx: 0, gy: 0, rgx: 0, rgy: 0 }, ...els]
  const o = (out.orden[(cuerpo ? '3d_' : '2d_') + k] ??= { pares: 0, violaciones: 0, lejosMaxM: 0 })
  for (const e of els) o.lejosMaxM = Math.max(o.lejosMaxM, Math.round(Math.hypot(e.gx - e.rgx, e.gy - e.rgy) * mpp * 10) / 10)
  // y en pantalla: lo más lejos de ti que se dibuja alguien (px) a z16, z18 y z19,5
  for (const zz of [16, 18, 19.5]) if (Math.abs(z - zz) < 0.025) o['radioPx_z' + zz] = Math.round(Math.max(...els.map((e) => Math.hypot(e.gx, e.gy))))
  // y la escala de grupo más pequeña (cuerpos y retratos), tras asentarse
  o.escalaMin = Math.min(o.escalaMin ?? 1, ...els.map((e) => Math.round(e.escala * 100) / 100))
  for (let a = 0; a < p.length; a += 1)
    for (let b = a + 1; b < p.length; b += 1)
      for (const [r, d] of [['rgx', 'gx'], ['rgy', 'gy']]) {
        const dr = (p[a][r] - p[b][r]) * mpp
        if (Math.abs(dr) <= 0.01) continue
        o.pares += 1
        if (Math.sign(dr) !== Math.sign(p[a][d] - p[b][d])) o.violaciones += 1
      }
}
for (let z = 16; z <= 19.5001; z += 0.05) for (const c of [false, true]) orden(fila(5), z, c, 'fila5')

out.fijo = {}
for (const n of [2, 5, 10, 15]) {
  const otros = gente(n)
  let grupos = 0
  let holgura = Infinity
  let mueveCamara = 0
  let pasoZoom = 0
  let pasoZoomPx = 0
  let previo = null
  for (let z = 16; z <= 19.5001; z += 0.05) {
    const sep = L.separacionEntreCuerposM(z, base.lat)
    orden(otros, z, true, 'n' + n)
    const mpp = J.metrosPorPixel(z, base.lat)
    const vistas = (Math.round(z * 20) % 10 === 0 ? [[0, 0], [45, 37], [60, 90]] : [[60, 0]]).map(([incl, rumbo]) => escena(otros, z, incl, true, rumbo, true))
    const sitio = (els) => new Map(els.map((e) => [e.clave, { e: e.gx * mpp, n: e.gy * mpp }]))
    const s0 = sitio(vistas[0])
    for (const els of vistas) {
      grupos += els.filter((e) => e.tipo === 'grupo').length
      for (const [k, p] of sitio(els)) mueveCamara = Math.max(mueveCamara, Math.hypot(p.e - s0.get(k).e, p.n - s0.get(k).n))
    }
    // 15/12 (noche): con la escala de grupo, cada cuerpo ocupa su parte de la huella (s·sep/2 de radio)
    const sEs = new Map(vistas[0].map((e) => [e.clave, e.escala]))
    const suelo = [{ e: 0, n: 0, s: vistas[0].escalaYo }, ...[...s0].map(([k, q]) => ({ ...q, s: sEs.get(k) }))]
    for (let a = 0; a < suelo.length; a += 1) for (let b = a + 1; b < suelo.length; b += 1) holgura = Math.min(holgura, Math.hypot(suelo[a].e - suelo[b].e, suelo[a].n - suelo[b].n) - (sep * (suelo[a].s + suelo[b].s)) / 2)
    if (previo) for (const [k, p] of s0) if (previo.has(k)) { const d = Math.hypot(p.e - previo.get(k).e, p.n - previo.get(k).n); pasoZoom = Math.max(pasoZoom, d); pasoZoomPx = Math.max(pasoZoomPx, d / mpp) }
    previo = s0
  }
  out.fijo['n' + n] = { mueveCamaraM: Math.round(mueveCamara * 1000) / 1000, grupos, holguraM: Math.round(holgura * 100) / 100, pasoZoomMaxM: Math.round(pasoZoom * 100) / 100, pasoZoomMaxPx: Math.round(pasoZoomPx * 10) / 10 }
}
out.separacionCuerpos = Object.fromEntries([16, 17, 18, 19, 19.5].map((z) => [z, Math.round(L.separacionEntreCuerposM(z, base.lat) * 100) / 100]))
// 15/12 (tarde, «en 2D todos se ven»): 2D cenital, z16-20 a pasos de 0,05: grupos (desde z16, ninguno), el menor hueco entre dos retratos
// (px de borde a borde, contigo incluido: ≥ 0 = ninguno pisa a otro) y lo que salta uno de un paso al siguiente (px).
out.retratos = {}
for (const n of [2, 5, 15]) {
  const otros = gente(n)
  let grupos = 0
  let hueco = Infinity
  let salto = 0
  let zSalto = null
  let previo = null
  // hasta z19,5, el tope del mapa (maxZoom)
  for (let z = 16; z <= 19.5001; z += 0.05) {
    const els = escena(otros, z, 0, true, 0, false)
    orden(otros, z, false, 'n' + n)
    grupos += els.filter((e) => e.tipo === 'grupo').length
    const r = J.radioDeRetratoPx(z)
    const p = [{ clave: 'yo', x: 0, y: 0, escala: els.escalaYo }, ...els]
    for (let a = 0; a < p.length; a += 1) for (let b = a + 1; b < p.length; b += 1) hueco = Math.min(hueco, Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y) - r * (p[a].escala + p[b].escala))
    const ahora = new Map(els.map((e) => [e.clave, e]))
    if (previo) {
      const escala = 2 ** (z - previo.z)
      for (const [k, e] of ahora) { const q = previo.m.get(k); if (q) { const s = Math.hypot(e.x - q.x * escala, e.y - q.y * escala); if (s > salto) { salto = s; zSalto = Math.round(z * 100) / 100 } } }
    }
    previo = { z, m: ahora }
  }
  out.retratos['n' + n] = { grupos, huecoMinPx: Math.round(hueco * 10) / 10, saltoMaxPx: Math.round(salto * 10) / 10, zSalto }
}
process.stdout.write(JSON.stringify(out))
