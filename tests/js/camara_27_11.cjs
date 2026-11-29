// 27/11: la cámara que te sigue no pisa otros movimientos y respeta «reducir movimiento». Vuelca un JSON para
// tests/test_camara_27_11.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const SRC = path.join(RAIZ, 'frontend', 'src', 'player')
const { crearCargador } = require('./cargarTs.cjs')

const cargarDe = crearCargador({ Math, Number, String, Array, Set, Map, Boolean, Object, JSON, Infinity, Error, isFinite: Number.isFinite }, {
  externo: (n) => {
    throw new Error('import no permitido en un módulo puro: ' + n)
  },
})
const K = cargarDe(path.join(SRC, 'components', 'movimientoDeCamara.ts'))

const mapa = (moviendose) => {
  const llamadas = []
  return {
    llamadas,
    easeTo: (o) => llamadas.push(o),
    flyTo: (o) => llamadas.push(o),
    getZoom: () => 17,
    isMoving: () => moviendose,
  }
}
const mm = (reducir) => () => ({ matches: reducir })
const out = {}
{
  const m = mapa(false)
  out.quieto = { movio: K.seguirA(m, [-8.6, 42.6], mm(false)), llamadas: m.llamadas }
}
{
  const m = mapa(true)
  out.enVuelo = { movio: K.seguirA(m, [-8.6, 42.6], mm(false)), llamadas: m.llamadas }
}
{
  const m = mapa(false)
  out.reducido = { movio: K.seguirA(m, [-8.6, 42.6], mm(true)), llamadas: m.llamadas }
}
out.duracion = { normal: K.duracionDeCamara(800, mm(false)), reducido: K.duracionDeCamara(800, mm(true)) }
process.stdout.write(JSON.stringify(out))
