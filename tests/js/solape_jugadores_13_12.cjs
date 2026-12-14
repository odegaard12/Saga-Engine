// 13/12/2026 (Óscar, iPhone: «los personajes de dos jugadores cercanos, cuando alejo, se fusionan; hasta que se ponen en 2D»): solape en PANTALLA entre
// pares de jugadores a z12..z19, con 2, 5 y 15 jugadores a 3, 6 y 20 m unos de otros (racimo compacto, tú en medio), ANTES (sólo lo de lejos:
// cuerpos que se pisan hasta z16, retratos que se pisan hasta z19) y DESPUÉS (grupos por solape de cerca + cuerpos que ceden ante el vecino).
// Cámara con inclinación (los metros de fondo se ven la mitad de largos: 60°). Lo comprueba tests/test_solape_jugadores_13_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const F = ent.cargar('src/player/components/mapa/fundidoDeJugadores.ts')

const base = { lat: 42.71, lon: -8.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const COS_INCL = 0.5 // 60°

function gente(n, d) {
  const celdas = J.racimo(n, d, d)
  // tú, la celda más cercana al centro
  let yo = 0
  celdas.forEach((c, i) => { if (Math.hypot(c.x, c.y) < Math.hypot(celdas[yo].x, celdas[yo].y)) yo = i })
  return celdas.map((c, i) => ({
    user: i === yo ? 'yo' : 'j' + String(i).padStart(2, '0'),
    display_name: 'J' + i,
    lat: base.lat + c.y / mLat,
    lon: base.lon + c.x / mLon,
    esYo: i === yo,
  }))
}

// px de pantalla de un punto del suelo (m), relativo a tu pie: este a la derecha, norte hacia arriba y acortado por la inclinación.
function aPx(p, yo, z) {
  const mpp = J.metrosPorPixel(z, base.lat)
  return { x: ((p.lon - yo.lon) * mLon) / mpp, y: (-(p.lat - yo.lat) * mLat * COS_INCL) / mpp }
}

function formas(todos, z, despues) {
  const yo = todos.find((j) => j.esYo)
  const otros = todos.filter((j) => !j.esYo)
  const lejos = z < 16
  const plan = J.planDeJugadores(otros, lejos ? Math.floor(z * 4) / 4 : 17.5, {
    lejos, racimos: false, ...(despues ? { solape: { zoom: Math.floor(z * 4) / 4 } } : {}),
  })
  const retratoPx = 2 * J.radioDeRetratoPx(z)
  const cuerpoPx = L.huellaDeCuerpoPx(z, base.lat)
  const tresD = z >= 16 // vista 3D inclinada
  const els = [{ clave: 'yo', x: 0, y: 0, d: tresD ? cuerpoPx : retratoPx, cuerpo: tresD, esYo: true, miembros: 1 }]
  for (const el of plan) {
    const p = aPx({ lat: el.lat, lon: el.lon }, yo, z)
    els.push({ clave: el.clave, x: p.x, y: p.y, d: tresD && el.tipo === 'jugador' ? cuerpoPx : retratoPx, cuerpo: tresD && el.tipo === 'jugador', esYo: false, miembros: el.jugadores.length })
  }
  if (despues && tresD) {
    const ceden = L.cuerposQueCeden(
      els.filter((e) => e.cuerpo).map((e) => ({ clave: e.clave, esYo: e.esYo, x: e.x, y: e.y, yaCuerpo: false, distancia: Math.hypot(e.x, e.y) })),
      cuerpoPx
    )
    for (const e of els) if (ceden.has(e.clave)) { e.cuerpo = false; e.d = retratoPx }
  }
  return els
}

function solapes(els, conYo = false) {
  let pares = 0
  let peor = 0
  for (let a = 0; a < els.length; a += 1)
    for (let b = a + 1; b < els.length; b += 1) {
      // los pares con tu cuerpo se cuentan aparte (`conYo`): tu cuerpo manda y el otro baja a retrato por debajo
      if ((els[a].esYo || els[b].esYo) !== conYo) continue
      const dist = Math.hypot(els[a].x - els[b].x, els[a].y - els[b].y)
      const toque = (els[a].d + els[b].d) / 2
      if (dist < toque - 0.5) {
        pares += 1
        peor = Math.max(peor, 1 - dist / toque)
      }
    }
  return { pares, peor: Math.round(peor * 100) / 100 }
}

const out = { tabla: {}, antes: {}, despues: {} }
for (const n of [2, 5, 15]) for (const d of [3, 6, 20]) {
  const todos = gente(n, d)
  for (const z of [12, 13, 14, 15, 16, 17, 18, 19]) {
    const k = `n${n}_d${d}_z${z}`
    const a = formas(todos, z, false)
    const b = formas(todos, z, true)
    out.antes[k] = { ...solapes(a), conYo: solapes(a, true).pares, elementos: a.length, cuerpos: a.filter((e) => e.cuerpo).length }
    out.despues[k] = { ...solapes(b), conYo: solapes(b, true).pares, elementos: b.length, cuerpos: b.filter((e) => e.cuerpo).length, yoCuerpo: b[0].cuerpo || z < 16 }
  }
}
const suma = (o, c) => Object.values(o).reduce((t, v) => t + v[c], 0)
out.tabla = {
  paresAntes: suma(out.antes, 'pares'), paresDespues: suma(out.despues, 'pares'),
  conYoAntes: suma(out.antes, 'conYo'), conYoDespues: suma(out.despues, 'conYo'),
}

// Zoom continuo (z12 -> z19,5 a pasos de 0,05): el mismo reparto (5 a 20 m). Lo que persiste no salta; lo que cambia, cruza con fundido.
{
  const todos = gente(5, 20)
  const yo = todos.find((j) => j.esYo)
  let previo = null
  let saltoMax = 0
  let cambios = 0
  let compuestoPrevio = ''
  for (let z = 12; z <= 19.5001; z += 0.05) {
    const els = formas(todos, z, true)
    const compuesto = els.map((e) => e.clave).sort().join('|')
    if (compuestoPrevio && compuesto !== compuestoPrevio) cambios += 1
    compuestoPrevio = compuesto
    // salto de posición en PANTALLA de quien persiste, descontando lo que mueve el zoom en sí (escala px ∝ 2^z)
    if (previo) {
      for (const e of els) {
        const q = previo.els.find((x) => x.clave === e.clave)
        if (!q || e.esYo) continue
        const escala = 2 ** (z - previo.z)
        saltoMax = Math.max(saltoMax, Math.hypot(e.x - q.x * escala, e.y - q.y * escala))
      }
    }
    previo = { z, els }
  }
  // el fundido: variación máxima de opacidad en un fotograma de 16,7 ms
  let dMax = 0
  let a = 0
  for (let ms = 1; ms <= F.DURACION_FUNDIDO_JUGADORES_MS + 17; ms += 1) {
    const f = F.crearFundidoDeJugadores()
    f.cambiar([{ clave: 'a' }], 0, false)
    f.cambiar([{ clave: 'a' }, { clave: 'b' }], 0, false)
    const k = f.entrada('b', ms)
    const k0 = f.entrada('b', Math.max(0, ms - 16.7))
    dMax = Math.max(dMax, Math.abs(k - k0))
    a = k
  }
  out.continuo = { saltoMaxPx: Math.round(saltoMax * 100) / 100, cambiosDeComposicion: cambios, opacidadMaxPorFotograma: Math.round(dMax * 1000) / 1000, opacidadFinal: a }
}

out.fundido = {
  ms: L.FUNDIDO_VISTA_MS,
  curva: [0, 0.25, 0.5, 0.75, 1].map((x) => Math.round(L.curvaDeMezcla(x) * 1000) / 1000),
  duracionFundidoJugadoresMs: F.DURACION_FUNDIDO_JUGADORES_MS,
}
// Quién cede el cuerpo (huella 60 px).
{
  const c = (clave, x, y, extra = {}) => ({ clave, esYo: false, x, y, yaCuerpo: false, distancia: Math.hypot(x, y), ...extra })
  const yo = c('yo', 0, 0, { esYo: true })
  const a = [...L.cuerposQueCeden([yo, c('a', 30, 0), c('b', 200, 0)], 60)].sort()
  const alReves = [...L.cuerposQueCeden([c('b', 200, 0), c('a', 30, 0), yo], 60)].sort()
  // aunque estés más lejos del centro y ya fuera cuerpo del otro, tú no cedes
  const tuPrimero = [...L.cuerposQueCeden([c('a', 10, 0, { yaCuerpo: true, distancia: 0 }), { ...yo, distancia: 500 }], 60)].sort()
  // histéresis: a 57 px (0,95 de la huella) quien ya es cuerpo se queda, quien no lo es sigue cediendo
  const ya = [...L.cuerposQueCeden([yo, c('a', 57, 0, { yaCuerpo: true })], 60)]
  const no = [...L.cuerposQueCeden([yo, c('a', 57, 0)], 60)]
  // entre dos que no son tú, se queda el que ya era cuerpo
  const incumbente = [...L.cuerposQueCeden([c('a', 0, 0), c('b', 20, 0, { yaCuerpo: true })], 60)]
  out.ceden = { a, alReves, tuPrimero, ya, no, incumbente }
}

// Continuidad del umbral de agrupado en z16 y grupos «sueltos» (los del halo del nodo en juego).
{
  const u = (z, solape) => J.umbralDeAgrupadoM(z, base.lat, solape)
  out.umbral = { z15_99: Math.round(u(15.99, true) * 100) / 100, z16: Math.round(u(16, true) * 100) / 100, z16_01: Math.round(u(16.01, true) * 100) / 100, sinSolapeZ16: u(16, false) }
  const j = (id, e) => ({ user: id, display_name: id, lat: base.lat, lon: base.lon + e / mLon })
  const tres = [j('a', 0), j('b', 3), j('c', 6)]
  const sin = J.planDeJugadores(tres, 17.5, { lejos: false, racimos: false })
  const con = J.planDeJugadores(tres, 17.5, { lejos: false, racimos: false, solape: { zoom: 17.5 } })
  const sueltos = J.planDeJugadores(tres, 17.5, { lejos: false, racimos: false, solape: { zoom: 17.5, sueltos: new Set(['b']) } })
  out.grupos = { sin: sin.map((e) => e.tipo), con: con.map((e) => [e.tipo, e.jugadores.length]), sueltos: sueltos.map((e) => [e.tipo, e.jugadores.length]).sort() }
}

// El fundido de los iconos: entra de 0 a 1, lo que se va queda y se desvanece, y con «reducir movimiento» nada.
{
  const f = F.crearFundidoDeJugadores()
  f.cambiar([{ clave: 'g' }], 0, false)                   // primer plan: sin fundido
  const primero = f.entrada('g', 0)
  f.cambiar([{ clave: 'a' }, { clave: 'b' }], 1000, false) // el grupo se abre
  const r = (x) => Math.round(x * 1000) / 1000
  out.cruce = {
    primero,
    entraA0: f.entrada('a', 1000), entraA300: r(f.entrada('a', 1300)), entraA600: f.entrada('a', 1600),
    sale: f.salientes(1000).map((s) => [s.base.clave, s.k]), sale300: f.salientes(1300).map((s) => r(s.k)), sale600: f.salientes(1600).length,
    activo: [f.activo(1100), f.activo(1700)],
  }
  const g = F.crearFundidoDeJugadores()
  g.cambiar([{ clave: 'g' }], 0, true)
  g.cambiar([{ clave: 'a' }], 1000, true)
  out.cruce.reducido = [g.entrada('a', 1000), g.salientes(1000).length, g.activo(1000)]
  // quien iba con cuerpo 3D no deja fantasma
  const h = F.crearFundidoDeJugadores()
  h.cambiar([{ clave: 'x' }, { clave: 'y' }], 0, false)
  h.cambiar([{ clave: 'g' }], 1000, false, (c) => c !== 'x')
  out.cruce.sinFantasmaDeCuerpo = h.salientes(1000).map((s) => s.base.clave)
}
process.stdout.write(JSON.stringify(out))
