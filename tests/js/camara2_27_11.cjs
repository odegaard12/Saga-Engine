// 27/11 (2): ver la ruta con la vista que haya y pellizcar sin soltar el mapa. Vuelca un JSON para
// tests/test_camara2_27_11.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')
const cargarDe = crearCargador({ Math, Number, String, Array, Set, Map, Boolean, Object, JSON, Infinity, Error, isFinite: Number.isFinite }, {
  externo: (n) => {
    throw new Error('import no permitido en un módulo puro: ' + n)
  },
})
const K = cargarDe(path.join(RAIZ, 'frontend', 'src', 'player', 'components', 'movimientoDeCamara.ts'))

// La proyección de una cámara inclinada sobre suelo plano (la de MapLibre: FOV 36,87°, teselas de 512), escrita aparte
// para comprobar el resultado sin fiarse del propio módulo.
function proyectar(puntos, centro, zoom, pitch, W, H) {
  const merc = ([lon, lat]) => [(lon + 180) / 360, (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360]
  const [cx, cy] = merc(centro)
  const s = 512 * 2 ** zoom
  const h = H / 2 / Math.tan((36.8699 * Math.PI) / 360)
  const t = (pitch * Math.PI) / 180
  return puntos.map((q) => {
    const [mx, my] = merc(q)
    const x = (mx - cx) * s
    const v = (cy - my) * s
    const d = h + v * Math.sin(t)
    return { x: W / 2 + (x * h) / d, y: H / 2 - (v * Math.cos(t) * h) / d }
  })
}
// Una ruta más larga que ancha (de sur a norte), la forma en que el encuadre plano desperdiciaba la pantalla.
const puntos = [[-3.4987, 40.5012], [-3.4978, 40.5036], [-3.4962, 40.5067], [-3.4966, 40.5096], [-3.4973, 40.5123], [-3.499, 40.501]]
const out = {}
for (const pitch of [0, 55]) {
  const margen = K.margenesDeRuta(390, 844)
  const r = K.encuadreDeRuta(puntos, { ancho: 390, alto: 844 }, margen, { centro: [-3.497, 40.5065], zoom: 15 }, { pitch, maxZoom: 20 })
  const p = proyectar(puntos, r.centro, r.zoom, pitch, 390, 844)
  const xs = p.map((q) => q.x)
  const ys = p.map((q) => q.y)
  out['p' + pitch] = { zoom: r.zoom, margen, caja: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
}
out.vacio = K.encuadreDeRuta([], { ancho: 390, alto: 844 }, K.margenesDeRuta(390, 844), { centro: [1, 2], zoom: 18 }, { pitch: 55, maxZoom: 16 })
out.gestos = {
  arrastrarUnDedo: K.gestoSueltaElMapa('dragstart', { touches: { length: 1 } }),
  arrastrarRaton: K.gestoSueltaElMapa('dragstart', { type: 'mousemove' }),
  arrastrarDosDedos: K.gestoSueltaElMapa('dragstart', { touches: { length: 2 } }),
  pellizcar: K.gestoSueltaElMapa('zoomstart', { touches: { length: 2 } }),
  rueda: K.gestoSueltaElMapa('zoomstart', { type: 'wheel' }),
  girar: K.gestoSueltaElMapa('rotatestart', { touches: { length: 2 } }),
  inclinar: K.gestoSueltaElMapa('pitchstart', { touches: { length: 2 } }),
}
// 06/12: simula el giro de 2D a 3D y vuelta (0→55→0) y apunta en qué grado cambia el nodo de moneda a poste.
function cambioDuranteElGiro(desde, hasta, tresD) {
  let monedas = desde < hasta
  for (let i = 0; i <= 110; i += 1) {
    const p = desde + ((hasta - desde) * i) / 110
    const ahora = K.monedasSegunInclinacion(p, tresD, monedas, 55)
    if (ahora !== monedas) return p
    monedas = ahora
  }
  return null
}
out.giro = {
  a3D: cambioDuranteElGiro(0, 55, true),
  a2D: cambioDuranteElGiro(55, 0, false),
  reposo3D: K.monedasSegunInclinacion(55, true, false, 55),
  reposo2D: K.monedasSegunInclinacion(0, false, true, 55),
  dedoEn3DA20: K.monedasSegunInclinacion(20, true, false, 55),
}
process.stdout.write(JSON.stringify(out))
