// 11/12/2026 (el organizador: «mi jugador, si desamplío en 3D, se aleja»): con peso de cuerpo, la fuente de posición saca TU cuerpo de la
// peana del nodo (apartadoPropioDePeanas) y esa peana mide un número fijo de píxeles: en metros crece al alejarte. Con peso 0 (lo que
// ahora pasa en el mapa: MapSurfaceGL `pesoCuerpo` para ti) el cuerpo va en tu posición a cualquier zoom. Lo comprueba
// tests/test_mapa_cuerpo_anclado_11_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const base = { lat: 42.71, lon: -8.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / mLat, lon: base.lon + e / mLon })
const m = (a, b) => Math.hypot((a.lon - b.lon) * mLon, (a.lat - b.lat) * mLat)
const POSTE = en(0, 0)

function cuerpoA(z, peso) {
  const fu = new F.FuentePosicion()
  fu.postes = [POSTE]
  fu.separacionM = J.separacionEntreJugadoresM(z, base.lat)
  fu.peanaM = J.radioDePeanaM(z, base.lat)
  fu.pesoCuerpo = (id) => (id === 'yo' ? peso : 0)
  const yo = en(1, 1) // en el nodo: dentro de la peana
  fu.fijar('yo', 'yo', yo, 0)
  fu.calcular(0)
  fu.calcular(100000)
  return { cuerpoM: m(fu.retratoPropio('yo', 100000), yo), dibujoM: m(fu.dibujo('yo', 100000), yo) }
}

const out = { conPeso: {}, sinPeso: {} }
for (const z of [16, 17, 18, 19, 20]) {
  out.conPeso[z] = cuerpoA(z, 1)
  out.sinPeso[z] = cuerpoA(z, 0)
}
console.log(JSON.stringify(out))
