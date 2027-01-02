// 25/12/2026 (iPhone, de muy lejos): «pone que yo estaba en otra casa, y +7, aunque estuviésemos separados».
// Con las funciones REALES del mapa. Lo comprueba tests/test_separados_25_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')

const base = { lat: 42.5, lon: -3.6 }
const kLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / 111320, lon: base.lon + e / kLon })
const m = (a, b) => Math.hypot((a.lon - b.lon) * kLon, (a.lat - b.lat) * 111320)
const j = (id, e, n) => ({ user: id, display_name: id, presence: 'live', ...en(e, n) })
const yo = en(0, 0)
const nodos = [en(2000, 800), en(2300, 900)]
const juntos = [j('a', 1995, 800), j('b', 2004, 792), j('c', 2010, 806), j('d', 2300, 905)]
const plan = (z, quien) => J.planDeJugadores(quien, z, { lejos: true, racimos: false, solape: { zoom: z }, propio: yo, conmigo: true, nodos })
const visto = (el, z) => (el.aparte ? J.sitioAparte(yo, el.aparte, z) : el)

const out = { conmigoDeLejos: 0, pisanMiRetrato: 0, perdidos: 0, seDesvian: 0, seTapan: 0, saltoPx: 0 }
let antes = null
for (let z = 8; z < 16; z += 0.02) {
  const p = plan(z, juntos)
  const T = J.umbralDeAgrupadoM(z, base.lat, true)
  if (p.some((el) => el.contigo)) out.conmigoDeLejos += 1
  if (p.reduce((s, el) => s + el.jugadores.length, 0) !== juntos.length) out.perdidos += 1
  for (const el of p) {
    const v = visto(el, z)
    // tu retrato y su icono, los círculos que se ven (25 px de radio a tamaño 1): sin tocarse
    if (m(v, yo) < 25 * (L.tamanoJugador(z) + L.tamanoDeGrupo(z)) * J.metrosPorPixel(z, base.lat)) out.pisanMiRetrato += 1
    // En la dirección en la que están: hacia el este-nordeste.
    const giro = Math.abs(Math.atan2(v.lat - yo.lat, (v.lon - yo.lon) * (kLon / 111320)) - Math.atan2(el.lat - yo.lat, (el.lon - yo.lon) * (kLon / 111320)))
    if (giro > 1e-3) out.seDesvian += 1
  }
  for (let a = 0; a < p.length; a += 1) for (let c = a + 1; c < p.length; c += 1) if (m(visto(p[a], z), visto(p[c], z)) < T * 0.85) out.seTapan += 1
  // Con el mismo plan, ampliar poco a poco no da saltos en pantalla (lo que crece un 1,4 % de zoom, no más).
  const el = p.find((x) => x.jugadores.some((q) => q.user === 'a'))
  const px = m(visto(el, z), yo) / J.metrosPorPixel(z, base.lat)
  if (antes && antes.clave === el.clave) out.saltoPx = Math.max(out.saltoPx, px < 400 ? Math.abs(px - antes.px) : 0)
  antes = { clave: el.clave, px }
}
// Los de tu lado, en tu «+N»; los de 2 km, aparte.
const mezcla = plan(11, [j('x', 6, 3), j('y', -9, 4), ...juntos])
out.mezcla = mezcla.map((el) => [el.jugadores.map((q) => q.user).join(''), Boolean(el.contigo), Boolean(el.aparte)])
out.uno = plan(13, [j('x', 6, 3)]).map((el) => [el.tipo, Boolean(el.contigo)])
// Del número a los cuerpos: con el número a la vista se espera a que estén todos montados; sin él (retratos sueltos), lo de siempre.
const ens = (esperaMs, conGrupo, montados = false) => L.ensenarCuerpos({ construir: true, esperando: false, yaConCuerpos: false, montados, esperaMs, conGrupo })
out.numeroACuerpos = { aMedias: ens(2000, true), todos: ens(300, true, true), tope: ens(L.ESPERA_CON_GRUPO_MS, true), sinNumero: ens(1600, false) }
process.stdout.write(JSON.stringify(out))
