// 14/12/2026: la foto de campo es una chincheta con BRAZO (brazoDeFoto.ts). Se mide, con las funciones REALES (el selector de dirección, las curvas
// de tamaño del retrato, del cuerpo y de la tarjeta), sobre una vista sintética: punta en el origen, jugadores a unos metros de suelo
// (proyectados con los metros por píxel del zoom y el rumbo), en 2D (retrato) y 3D (retrato + aro + columna del cuerpo de pie):
//   solape: lo más que la tarjeta elegida se mete (px, sin margen) en un retrato, aro o cuerpo, en todas las vistas;
//   parpadeo: cuántas veces cambia de dirección al ampliar de z12 a z20 en pasos de 0,05 (y cuántas vuelve a la anterior);
//   abanico: cuánto se pisan las tarjetas de 8 fotos en la cuadrícula de 22 m, aun con el brazo.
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

// Un jugador a (este, norte) m de la punta, en la pantalla con rumbo `r` (el mapa girado: el norte apunta `r` grados a la izquierda de arriba).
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
const tarjeta = (d, z) => {
  const s = capas.tamanoFoto(z)
  const [ux, uy] = B.DIRECCIONES_FOTO[d]
  return { x: ux * B.BRAZO_FOTO_PX * s, y: uy * B.BRAZO_FOTO_PX * s, h: (B.LADO_FOTO_PX / 2) * s }
}
// Lo que la tarjeta se mete en el obstáculo sin ningún margen (0 = no lo toca).
const solape = (t, os) => Math.max(0, ...os.map((o) => B.penetracion(t.x, t.y, t.h, o, 0)))

const ESCENAS = {
  solo: [[0, 0]], // el que disparó, de pie en su sitio
  par: [[0, 0], [3, 2]],
  racimo: [[0, 0], [3, 2], [-2, 4], [6, -3], [-5, -5], [8, 6]],
  cerca: [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]],
}
const out = { solape: {}, parpadeo: {}, abanico: {} }

for (const [nombre, jugadores] of Object.entries(ESCENAS)) {
  for (const tresD of [false, true]) {
    let peor = 0
    let vistas = 0
    for (let z = 12; z <= 20; z += 0.5) {
      for (const r of [0, 37, 90, 180, 270]) {
        const os = obstaculos(jugadores, z, r, tresD)
        const [d] = B.elegirBrazos([{ x: 0, y: 0, visible: true }], os, capas.tamanoFoto(z), [undefined])
        // El solape que un brazo bien elegido no podría evitar (todas las direcciones tapadas) no cuenta como fallo del selector.
        const mejor = Math.min(...B.DIRECCIONES_FOTO.map((_, k) => solape(tarjeta(k, z), os)))
        peor = Math.max(peor, solape(tarjeta(d, z), os) - mejor)
        vistas += 1
      }
    }
    out.solape[`${nombre}-${tresD ? '3d' : '2d'}`] = { peor_px: Math.round(peor * 10) / 10, vistas }
  }
}

// Escena dos jugadores en su sitio y a 3 m, sin el caso límite: ¿alguna vista deja la tarjeta tapada con alternativa libre? (arriba: 0). Además, las
// vistas SIN alternativa libre, para saber qué cubre la prueba.
{
  let sinLibre = 0
  let total = 0
  for (const tresD of [false, true]) {
    for (let z = 12; z <= 20; z += 0.5) {
      for (const r of [0, 90, 180, 270]) {
        const os = obstaculos(ESCENAS.par, z, r, tresD)
        total += 1
        if (Math.min(...B.DIRECCIONES_FOTO.map((_, k) => solape(tarjeta(k, z), os))) > 0) sinLibre += 1
      }
    }
  }
  out.par_sin_hueco = { sinLibre, total }
}

// Parpadeo: ampliar de z12 a z20 en pasos de 0,05 con la escena `par`, 2D y 3D, varios rumbos.
for (const tresD of [false, true]) {
  for (const r of [0, 37, 90]) {
    let previa
    let cambios = 0
    let vueltas = 0
    let anterior
    for (let z = 12; z <= 20.0001; z += 0.05) {
      const os = obstaculos(ESCENAS.par, z, r, tresD)
      const [d] = B.elegirBrazos([{ x: 0, y: 0, visible: true }], os, capas.tamanoFoto(z), [previa])
      if (previa !== undefined && d !== previa) {
        cambios += 1
        if (d === anterior) vueltas += 1
        anterior = previa
      }
      previa = d
    }
    out.parpadeo[`${tresD ? '3d' : '2d'}-r${r}`] = { cambios, vueltas }
  }
}

// Abanico: 8 fotos en la cuadrícula de 4 columnas con paso 22 m (huecoDeFotoEnSuelo), el que disparó en su sitio rodeado de gente.
for (const z of [17, 18, 19, 19.5]) {
  for (const r of [0, 90, 37]) {
    const fotos = Array.from({ length: 8 }, (_, i) => {
      const [e, s] = capas.huecoDeFotoEnSuelo(i)
      const [x, y] = enPantalla(e, -s, z, r)
      return { x, y, visible: true }
    })
    const os = obstaculos(ESCENAS.par, z, r, false)
    const ds = B.elegirBrazos(fotos, os, capas.tamanoFoto(z), fotos.map(() => undefined))
    let pisa = 0
    for (let i = 0; i < 8; i += 1) {
      for (let j = i + 1; j < 8; j += 1) {
        const a = tarjeta(ds[i], z)
        const b = tarjeta(ds[j], z)
        const ax = fotos[i].x + a.x - (fotos[j].x + b.x)
        const ay = fotos[i].y + a.y - (fotos[j].y + b.y)
        pisa = Math.max(pisa, 2 * a.h - Math.max(Math.abs(ax), Math.abs(ay)))
      }
    }
    out.abanico[`z${z}-r${r}`] = Math.max(0, Math.round(pisa * 10) / 10)
  }
}

// La imagen: la punta (origen) queda dentro de la caja y la tarjeta dentro; el desplazamiento es el centro de la caja respecto a la punta.
out.cajas = B.DIRECCIONES_FOTO.map((_, d) => {
  const c = B.cajaDeFoto(d)
  const [ux, uy] = B.DIRECCIONES_FOTO[d]
  const cx = ux * B.BRAZO_FOTO_PX
  const cy = uy * B.BRAZO_FOTO_PX
  const m = B.LADO_FOTO_PX / 2
  return {
    d,
    punta_dentro: c.x0 <= -B.RADIO_PUNTA_PX && c.x1 >= B.RADIO_PUNTA_PX && c.y0 <= -B.RADIO_PUNTA_PX && c.y1 >= B.RADIO_PUNTA_PX,
    tarjeta_dentro: c.x0 <= cx - m && c.x1 >= cx + m && c.y0 <= cy - m && c.y1 >= cy + m,
    centro_ok: c.centro[0] === (c.x0 + c.x1) / 2 && c.centro[1] === (c.y0 + c.y1) / 2,
  }
})
out.nombres = { ida: B.leerIconoDeFoto(B.iconoDeFoto('a-b', 5)), mala: B.leerIconoDeFoto('foto-x@9'), vieja: B.leerIconoDeFoto('foto-x') }
console.log(JSON.stringify(out))
