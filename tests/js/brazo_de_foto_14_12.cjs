// 14-15/12/2026: la foto de campo (y el montón de un nodo) es una chincheta: la tarjeta pegada encima de su punta o, si ahí la taparía alguien,
// más ARRIBA con un tallo vertical lo justo de largo (brazoDeFoto.ts), deslizándose; si ninguno la deja libre, sube por ENCIMA de los jugadores.
// Se mide, con las funciones REALES (el selector, las curvas de tamaño del retrato, del cuerpo y de la tarjeta), sobre vistas sintéticas: punta
// en el origen, jugadores a unos metros de suelo (proyectados con los metros por píxel del zoom y el rumbo), en 2D y 3D:
//   tapadas: vistas en que la tarjeta en su objetivo se mete (px, sin margen) en un retrato, aro o cuerpo SIN ir encima (debe ser 0);
//   sinNadie: con nadie cerca, el largo y la distancia punta -> tarjeta en px;
//   brazo: el largo en px de pantalla (punta -> borde de la tarjeta) con quien hizo la foto de pie en ella, por zoom;
//   paseo: 13 jugadores andando a 0,5 m/s y la cámara girando 90° en 30 s a 60 fps: cambios de dirección, salto máximo por fotograma;
//   abanico: cuánto se pisan las tarjetas de 8 fotos en la cuadrícula de 22 m.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const B = ent.cargar('src/player/components/mapa/brazoDeFoto.ts')
const capas = ent.cargar('src/player/components/mapa/capas.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')

const LAT = 42.6
const mpp = (z) => (capas.METROS_POR_PX_Z0 / 2 ** z) * Math.cos((LAT * Math.PI) / 180)
const rad = (g) => (g * Math.PI) / 180

function enPantalla(este, norte, z, r) {
  const k = 1 / mpp(z)
  const b = rad(r)
  return [(este * Math.cos(b) - norte * Math.sin(b)) * k, -(este * Math.sin(b) + norte * Math.cos(b)) * k]
}
function obstaculos(jugadores, z, r, tresD) {
  const radio = J.radioDeRetratoPx(z)
  const alto = L.alturaEnPantallaPx(z, LAT)
  const cuerpo = tresD && L.formaQuePermiteTresD(z, 55, true)
  return jugadores.flatMap(([e, n]) => {
    const [x, y] = enPantalla(e, n, z, r)
    return B.obstaculosDeJugador(x, y, radio, alto, cuerpo)
  })
}
const tarjeta = (largo, z, f = { x: 0, y: 0 }) => {
  const s = capas.tamanoFoto(z)
  return { x: f.x, y: f.y + B.centroDeTarjeta(largo) * s, h: (B.LADO_FOTO_PX / 2) * s }
}
const solape = (t, os) => Math.max(0, ...os.map((o) => B.penetracion(t.x, t.y, t.h, o, 0)))
const puntaTarjeta = (t) => Math.hypot(Math.max(0, Math.abs(t.x) - t.h), Math.max(0, Math.abs(t.y) - t.h))

let semilla = 12360
const azar = () => (semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648
const racimo = Array.from({ length: 14 }, () => {
  const r = 10 * Math.sqrt(azar())
  const a = 2 * Math.PI * azar()
  return [r * Math.cos(a), r * Math.sin(a)]
})
const ESCENAS = {
  yo: [[0, 0]],
  par: [[0, 0], [3, 2]],
  cinco: [[0, 0], [3, 2], [-2, 4], [6, -3], [-5, -5]],
  cerca: [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]],
  quince: [[0, 0], ...racimo],
}
const ZS = [12, 13, 14, 15, 16, 17, 17.5, 18, 18.5, 19, 19.5, 20]
const out = { tapadas: {}, encima: {}, sinNadie: { largos: [], puntaTarjeta_px: 0 }, brazo: {}, paseo: {}, abanico: {}, tamano: {} }

for (const [nombre, jugadores] of Object.entries(ESCENAS)) {
  for (const tresD of [false, true]) {
    let tapadas = 0
    let encima = 0
    let vistas = 0
    for (const z of ZS) {
      for (const r of [0, 37, 90, 180, 270]) {
        const os = obstaculos(jugadores, z, r, tresD)
        const [b] = B.elegirBrazos([{ x: 0, y: 0, visible: true }], os, capas.tamanoFoto(z), [undefined])
        if (b.encima) encima += 1
        else if (solape(tarjeta(b.largo, z), os) > 0) tapadas += 1
        vistas += 1
      }
    }
    out.tapadas[`${nombre}-${tresD ? '3d' : '2d'}`] = tapadas
    out.encima[`${nombre}-${tresD ? '3d' : '2d'}`] = { encima, vistas }
  }
}

for (const z of ZS) {
  const [b] = B.elegirBrazos([{ x: 0, y: 0, visible: true }], [], capas.tamanoFoto(z), [undefined])
  out.sinNadie.largos.push(b.largo)
  out.sinNadie.puntaTarjeta_px = Math.max(out.sinNadie.puntaTarjeta_px, Math.round(puntaTarjeta(tarjeta(b.largo, z)) * 10) / 10)
}

for (const tresD of [false, true]) {
  for (const z of [15, 17, 18.5, 20]) {
    const os = obstaculos(ESCENAS.yo, z, 0, tresD)
    const [b] = B.elegirBrazos([{ x: 0, y: 0, visible: true }], os, capas.tamanoFoto(z), [undefined])
    const t = tarjeta(b.largo, z)
    // Lo que la tapaba desde la punta hacia arriba: el retrato (2D) o la coronilla (3D).
    const tapa = tresD && L.formaQuePermiteTresD(z, 55, true) ? L.alturaEnPantallaPx(z, LAT) : J.radioDeRetratoPx(z)
    out.brazo[`${tresD ? '3d' : '2d'}-z${z}`] = { encima: b.encima, punta_tarjeta_px: Math.round(puntaTarjeta(t)), tapa_px: Math.round(tapa) }
  }
}

// Paseo: 13 jugadores con ida y vuelta de ±5 m a 0,5 m/s en su rumbo y la cámara girando 90° en 30 s, 60 fps, z19 en 3D. El objetivo se repasa
// cada 4 fotogramas (como el banco a pocos fps), el largo se desliza a cada fotograma.
for (const tresD of [false, true]) {
  const z = 19
  const s = capas.tamanoFoto(z)
  let largo
  let antes = null
  let saltoMax = 0
  let direcciones = 0
  let objetivo = null
  for (let i = 0; i <= 30 * 60; i += 1) {
    const t = i / 60
    const gente = ESCENAS.quince.slice(0, 14).map(([e, n], j) => {
      if (j === 0) return [e, n]
      const rumbo = (j * 2.4) % (2 * Math.PI)
      const d = 5 * Math.sin(0.1 * t + j)
      return [e + d * Math.sin(rumbo), n + d * Math.cos(rumbo)]
    })
    if (i % 4 === 0) [objetivo] = B.elegirBrazos([{ x: 0, y: 0, visible: true }], obstaculos(gente, z, 90 * (t / 30), tresD), s, [largo])
    largo = B.avanzarLargo(largo ?? objetivo.largo, objetivo.largo, s)
    const centro = [0, B.centroDeTarjeta(largo) * s]
    if (antes) {
      saltoMax = Math.max(saltoMax, Math.hypot(centro[0] - antes[0], centro[1] - antes[1]))
      const a = Math.atan2(antes[1], antes[0])
      const b = Math.atan2(centro[1], centro[0])
      if (Math.abs(((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) > rad(20)) direcciones += 1
    }
    antes = centro
  }
  out.paseo[tresD ? '3d' : '2d'] = { direcciones, salto_max_px: Math.round(saltoMax * 100) / 100 }
}

for (const z of [17, 18, 19, 19.5, 20]) {
  for (const r of [0, 90, 37]) {
    const fotos = Array.from({ length: 8 }, (_, i) => {
      const [e, s] = capas.huecoDeFotoEnSuelo(i)
      const [x, y] = enPantalla(e, -s, z, r)
      return { x, y, visible: true }
    })
    const os = obstaculos(ESCENAS.par, z, r, false)
    const bs = B.elegirBrazos(fotos, os, capas.tamanoFoto(z), fotos.map(() => undefined))
    let pisa = 0
    for (let i = 0; i < 8; i += 1) {
      for (let j = i + 1; j < 8; j += 1) {
        if (bs[i].encima || bs[j].encima) continue
        const a = tarjeta(bs[i].largo, z, fotos[i])
        const b = tarjeta(bs[j].largo, z, fotos[j])
        pisa = Math.max(pisa, 2 * a.h - Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)))
      }
    }
    out.abanico[`z${z}-r${r}`] = Math.max(0, Math.round(pisa * 10) / 10)
  }
}

for (const z of [12, 15, 17, 18.5, 20]) out.tamano[`z${z}`] = Math.round(capas.tamanoFoto(z) * B.LADO_FOTO_PX)

out.nombres = {
  foto: B.leerIconoDeFoto(B.iconoDeFoto('a-b')),
  pila: B.leerIconoDeFoto(B.iconoDePila('a-b', 3)),
  tallo: [B.iconoDeTallo(0), B.iconoDeTallo(1), B.iconoDeTallo(16), B.iconoDeTallo(17), B.iconoDeTallo(999)],
  talloLeido: B.leerIconoDeTallo('tallo-32'),
  talloMalo: B.leerIconoDeTallo('tallo-33'),
  mala: B.leerIconoDeFoto('otra-x'),
}
console.log(JSON.stringify(out))
