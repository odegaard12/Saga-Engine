// 11/12/2026: con el mapa inclinado, la separación entre personas se mide EN PANTALLA (fuentePosicion.ts `VistaDeCamara`).
// Lo comprueba tests/test_separacion_en_pantalla_11_12.py. Sin mapa: la cámara llega como inclinación y rumbo.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const base = { lat: 42.71, lon: -8.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / mLat, lon: base.lon + e / mLon })
const grados = (g) => (g * Math.PI) / 180
const r2 = (x) => Math.round(x * 100) / 100
const out = {}

// Lo que se ve entre dos dibujos: el rumbo gira el suelo y la inclinación acorta lo que va hacia delante.
function pantalla(a, b, inclinacion, rumbo) {
  const e = (b.lon - a.lon) * mLon, n = (b.lat - a.lat) * mLat
  return Math.hypot(e * Math.cos(rumbo) - n * Math.sin(rumbo), (e * Math.sin(rumbo) + n * Math.cos(rumbo)) * Math.cos(inclinacion))
}

function asentado(yo, otros, sep, inclinacion, rumbo) {
  const fu = new F.FuentePosicion()
  fu.separacionM = sep
  fu.vistaInclinacion = inclinacion
  fu.vistaRumbo = rumbo
  if (yo) fu.fijar('yo', 'yo', yo, 0)
  for (const o of otros) fu.fijar(o.id, 'jugador', o.p, 0)
  fu.calcular(0)
  fu.calcular(100000)
  return fu.puestos(200000)
}

// Siete personas pegadas a ti (a 1-4 m), a z17,5: con 65° y varios rumbos, ninguna pareja se pisa EN PANTALLA y tú no te mueves.
const sep = J.separacionEntreJugadoresM(17.5, base.lat)
const pts = [[2, 1], [-3, 2], [1, -4], [-2, -3], [4, 3], [-4, -1], [0, 3]].map(([e, n], i) => ({ id: `o${i}`, p: en(e, n) }))
const yo = en(0, 0)
out.sep = r2(sep)
out.casos = []
for (const incl of [0, 45, 65]) {
  for (const rumbo of [0, 30, 90, 200]) {
    const pu = asentado(yo, pts, sep, grados(incl), grados(rumbo))
    const todos = [{ id: 'yo', p: pu.get('yo').dibujo }, ...pts.map((o) => ({ id: o.id, p: pu.get(o.id).dibujo }))]
    let peor = Infinity
    for (let i = 0; i < todos.length; i++) for (let j = i + 1; j < todos.length; j++) peor = Math.min(peor, pantalla(todos[i].p, todos[j].p, grados(incl), grados(rumbo)))
    const yoMovido = Math.hypot((pu.get('yo').dibujo.lon - yo.lon) * mLon, (pu.get('yo').dibujo.lat - yo.lat) * mLat)
    const maxApartado = Math.max(...pts.map((o) => Math.hypot(pu.get(o.id).apartado.este, pu.get(o.id).apartado.norte)))
    out.casos.push({ incl, rumbo, peorEnPantalla: r2(peor), yoMovido: r2(yoMovido), maxApartado: r2(maxApartado) })
  }
}
// Cenital: el mismo resultado con o sin cámara (nada cambia a 0°).
{
  const a = asentado(yo, pts, sep, 0, 0), b = asentado(yo, pts, sep, 0, grados(77))
  out.cenitalIgual = pts.every((o) => a.get(o.id).dibujo.lat === b.get(o.id).dibujo.lat && a.get(o.id).dibujo.lon === b.get(o.id).dibujo.lon)
}
// Dos uno detrás de otro (en la línea de la cámara): a 65° piden más metros que de lado, y de lado lo mismo que cenital.
{
  const par = (e, n) => [{ id: 'a', p: en(0, 0) }, { id: 'b', p: en(e, n) }]
  const dist = (pu) => Math.hypot((pu.get('b').dibujo.lon - pu.get('a').dibujo.lon) * mLon, (pu.get('b').dibujo.lat - pu.get('a').dibujo.lat) * mLat)
  out.fondo = r2(dist(asentado(null, par(0, 0.5), sep, grados(65), 0)))
  out.lado = r2(dist(asentado(null, par(0.5, 0), sep, grados(65), 0)))
  out.cenital = r2(dist(asentado(null, par(0.5, 0), sep, 0, 0)))
}
console.log(JSON.stringify(out))
