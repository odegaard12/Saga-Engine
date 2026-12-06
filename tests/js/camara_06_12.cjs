// 06/12: la cámara (paso 2D/3D pulsado dos veces, seguirte ya centrado, encuadres con perspectiva). Vuelca un JSON para
// tests/test_camara_y_hechos_06_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const SRC = path.join(RAIZ, 'frontend', 'src', 'player')
const { crearCargador } = require('./cargarTs.cjs')

const cargarDe = crearCargador({ Math, Number, String, Array, Set, Map, WeakMap, Boolean, Object, JSON, Infinity, Error, isFinite: Number.isFinite }, {
  externo: (n) => {
    throw new Error('import no permitido en un módulo puro: ' + n)
  },
})
const K = cargarDe(path.join(SRC, 'components', 'movimientoDeCamara.ts'))
const mm = (reducir) => () => ({ matches: reducir })
const out = {}

// Un mapa que anima a medias: cada easeTo marca el destino; `mitad` deja el zoom a medio camino y `acabar` lo termina.
function mapaAMedias(zoom) {
  const m = { zoom, moviendose: false, destino: null, alAcabar: [], llamadas: [] }
  m.easeTo = (o) => {
    m.llamadas.push(o)
    m.destino = 'zoom' in o ? o.zoom : null
    m.moviendose = true
  }
  m.flyTo = m.easeTo
  m.getZoom = () => m.zoom
  m.isMoving = () => m.moviendose
  m.once = (_ev, fn) => m.alAcabar.push(fn)
  m.mitad = () => {
    if (m.destino != null) m.zoom = (m.zoom + m.destino) / 2
  }
  m.acabar = () => {
    if (m.destino != null) m.zoom = m.destino
    m.moviendose = false
    m.alAcabar.splice(0).forEach((f) => f())
  }
  return m
}
{
  // 2D -> 3D y, a mitad, 3D -> 2D, tres veces: el zoom tiene que volver al de partida.
  const m = mapaAMedias(16)
  const dobles = []
  for (let i = 0; i < 3; i += 1) {
    K.inclinar(m, 55, K.ZOOM_AL_INCLINAR, mm(false))
    m.mitad()
    K.inclinar(m, 0, -K.ZOOM_AL_INCLINAR, mm(false))
    m.acabar()
    dobles.push(m.zoom)
  }
  // Uno solo, completo: +0,5. Después, otro parte del zoom real (el destino guardado se olvida al acabar).
  const u = mapaAMedias(16)
  K.inclinar(u, 55, K.ZOOM_AL_INCLINAR, mm(false))
  u.acabar()
  u.zoom = 18
  K.inclinar(u, 0, -K.ZOOM_AL_INCLINAR, mm(false))
  const r = mapaAMedias(16)
  K.inclinar(r, 55, 0.5, mm(true))
  // Al montar: el mapa ya nace inclinado; inclinar a lo mismo no anima nada.
  const montar = mapaAMedias(17)
  montar.getPitch = () => 55
  K.inclinar(montar, 55, 0, mm(false))
  out.inclinar = { montar: montar.llamadas.length, dobles, uno: u.llamadas[0].zoom, despues: u.llamadas[1].zoom, reducido: r.llamadas[0].duration }
}
{
  const base = (px) => ({
    llamadas: [],
    easeTo(o) {
      this.llamadas.push(o)
    },
    flyTo() {},
    getZoom: () => 17,
    isMoving: () => false,
    getCenter: () => ({ lng: 0, lat: 0 }),
    project: (p) => (Array.isArray(p) ? { x: 200 + px, y: 400 } : { x: 200, y: 400 }),
  })
  const centrado = base(1)
  const fuera = base(40)
  out.seguir = {
    centrado: K.seguirA(centrado, [0, 0], mm(false)),
    llamadasCentrado: centrado.llamadas.length,
    fuera: K.seguirA(fuera, [0, 0], mm(false)),
  }
}
{
  // encuadrarPuntos: una ruta de ~2 km, plana e inclinada a 55°.
  const puntos = [
    [-3.5, 40.5],
    [-3.49, 40.505],
    [-3.485, 40.512],
    [-3.495, 40.515],
  ]
  const res = {}
  for (const pitch of [0, 55]) {
    const llamadas = []
    const mapa = {
      easeTo: (o) => llamadas.push(o),
      getZoom: () => 17,
      getPitch: () => pitch,
      getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }),
      cameraForBounds: (caja) => ({ center: { lng: (caja[0][0] + caja[1][0]) / 2, lat: (caja[0][1] + caja[1][1]) / 2 }, zoom: 14 }),
    }
    const movio = K.encuadrarPuntos(mapa, puntos, { maxZoom: 16, duracion: 800 })
    const o = llamadas[0]
    const margen = K.margenesDeRuta(390, 844, pitch >= 12)
    // Lo mismo que hace el botón «ver la ruta» (el cálculo puro ya probado en camara2_27_11.cjs).
    const puro = K.encuadreDeRuta(puntos, { ancho: 390, alto: 844 }, margen, { centro: [-3.4925, 40.5075], zoom: 14 }, { pitch, maxZoom: 16 })
    res['p' + pitch] = { movio, zoom: o.zoom, bearing: o.bearing, duracion: o.duration, igualQueElBoton: Math.abs(o.zoom - puro.zoom) < 1e-9 }
  }
  res.vacio = K.encuadrarPuntos({ easeTo: () => { throw new Error('no') } }, [], { maxZoom: 16, duracion: 0 })
  out.encuadre = res
}
process.stdout.write(JSON.stringify(out))
