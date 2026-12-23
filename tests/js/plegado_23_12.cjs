// 23/12/2026 (iPhone: «desamplío y van todos en grupo moviéndose hasta que de repente pasan a +7»; «en el nodo un +6 grandísimo, amplío y se dividen en 4 y 2»).
// Con las funciones REALES del mapa: qué grupos hay a cada zoom con 4 en un nodo y 2 en el de al lado, quién va contigo, y cómo se recoge el corro hacia su icono.
// Lo comprueba tests/test_plegado_23_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')

const base = { lat: 42.5, lon: -3.6 }
const kLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / 111320, lon: base.lon + e / kLon })
const m = (a, b) => Math.hypot((a.lon - b.lon) * kLon, (a.lat - b.lat) * 111320)
const j = (id, e, n) => ({ user: id, display_name: id, presence: 'live', ...en(e, n) })

const nodos = [en(0, 0), en(150, 60)]
const gente = [j('a', 9, 4), j('b', -12, 6), j('c', 3, -14), j('d', -6, -9), j('e', 158, 66), j('f', 141, 52)]
const yo = en(-900, -500)
const plan = (z, quien = gente, propio = yo) => J.planDeJugadores(quien, z, { lejos: true, racimos: false, solape: { zoom: z }, propio, conmigo: true, nodos })
const out = { pasos: [], fueraDelNodoM: 0, sueltos: 0 }
for (let z = 10; z <= 16.1; z += 0.05) {
  const p = plan(z)
  const forma = p.map((el) => el.jugadores.length).sort((x, y) => y - x).join('+')
  if (out.pasos[out.pasos.length - 1] !== forma) out.pasos.push(forma)
  out.sueltos += p.filter((el) => el.tipo !== 'grupo').length
  for (const el of p) if (el.tipo === 'grupo' && !el.contigo) out.fueraDelNodoM = Math.max(out.fueraDelNodoM, Math.min(...nodos.map((n) => m(el, n))))
}
// Contigo: los de tu corro en tu «+N»; el del otro lado del monte, no.
const c = plan(15.5, [j('a', -896, -500), j('b', -905, -497), j('lejos', -500, -500)])
out.contigo = c.map((el) => [el.tipo, el.jugadores.length, Boolean(el.contigo)])
out.sitioContigoM = m(c.find((el) => el.contigo), yo)

// La recogida: 1 de cerca, continua, y todos (sitio y tamaño) en la misma proporción hacia su icono.
out.recogida = { z18: L.recogidaAlAgrupar(18), z17: L.recogidaAlAgrupar(17), umbral: L.recogidaAlAgrupar(L.ZOOM_MINIMO_CUERPOS), minima: L.RECOGIDO_AL_AGRUPAR, salto: 0 }
for (let z = 16; z < 17.2; z += 0.01) out.recogida.salto = Math.max(out.recogida.salto, Math.abs(L.recogidaAlAgrupar(z + 0.01) - L.recogidaAlAgrupar(z)))
const f = new F.FuentePosicion()
f.reducido = true
f.fijar('yo', 'yo', yo, 0)
f.fijar('a', 'jugador', en(-880, -500), 0)
f.fijar('b', 'jugador', en(-880, -480), 0)
f.calcular(0)
f.calcular(1e5)
const d = (a, b) => m(f.dibujo(a, 1e5), f.dibujo(b, 1e5))
const antes = [d('a', 'yo'), d('a', 'b')]
f.recogida = 0.6
f.iconoFuturo = new Map([['a', 'yo'], ['b', 'yo']])
out.proporcion = [d('a', 'yo') / antes[0], d('a', 'b') / antes[1]]
out.yoMovidoM = m(f.dibujo('yo', 1e5), yo)
process.stdout.write(JSON.stringify(out))
