// 15/12/2026, tres fallos del mapa con las funciones REALES (lo comprueba tests/test_toque_aro_cartel_15_12.py):
//   toque: un toque en un cuerpo delante de un cartel (o encima de él, tú sobre tu foto) es del cuerpo; detrás, del cartel;
//   aro: el lado del aro de tu retrato (`ladoDeRetratoPx`) = el de tu retrato en el mapa (`TAMANO_JUGADOR` con la escala de tu grupo);
//   cartel: con tu cuerpo encima, la placa se dibuja una holgura detrás de ti (desde la cámara), sin saltos al girar ni al andar.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const capas = ent.cargar('src/player/components/mapa/capas.ts')
const C = ent.cargar('src/player/components/mapa/cartelDeFoto.ts')

// Evalúa la expresión de MapLibre del retrato (interpolate exponencial, '*', number/get) con la propiedad `escala` del punto.
function evaluar(e, zoom, props) {
  if (typeof e === 'number') return e
  const [op, ...a] = e
  if (op === 'zoom') return zoom
  if (op === 'get') return props[a[0]]
  if (op === 'number') return typeof evaluar(a[0], zoom, props) === 'number' ? evaluar(a[0], zoom, props) : a[1]
  if (op === '*') return a.reduce((m, x) => m * evaluar(x, zoom, props), 1)
  if (op === 'interpolate') {
    const base = a[0][0] === 'exponential' ? a[0][1] : 1
    const z = evaluar(a[1], zoom, props)
    const p = []
    for (let i = 2; i < a.length; i += 2) p.push([a[i], a[i + 1]])
    if (z <= p[0][0]) return evaluar(p[0][1], zoom, props)
    for (let i = 1; i < p.length; i += 1) {
      if (z <= p[i][0]) {
        const [z0, z1] = [p[i - 1][0], p[i][0]]
        const t = base === 1 ? (z - z0) / (z1 - z0) : (base ** (z - z0) - 1) / (base ** (z1 - z0) - 1)
        const v0 = evaluar(p[i - 1][1], zoom, props)
        return v0 + (evaluar(p[i][1], zoom, props) - v0) * t
      }
    }
    return evaluar(p[p.length - 1][1], zoom, props)
  }
  throw new Error('op ' + op)
}

const out = {}
// toque: pies del cuerpo frente al suelo del cartel (px de pantalla; más abajo = más cerca de la cámara).
out.toque = {
  mismoSitio: L.cuerpoTapaAlCartel(400, 400),
  cuerpoDelante: L.cuerpoTapaAlCartel(430, 400),
  casiMismo: L.cuerpoTapaAlCartel(398, 400),
  cuerpoDetras: L.cuerpoTapaAlCartel(360, 400),
}
const yo = { clave: 'yo', esYo: true, x: 200, pies: 400, cabeza: 300 }
out.toque.pies = L.elegirTocadoConPies([yo], 200, 350)

// aro: máxima diferencia (px) entre el aro y el retrato, z12-20 y escalas 1 / 0,6.
out.aroPx = 0
for (const escala of [1, 0.6]) {
  for (let z = 12; z <= 20; z += 0.5) {
    const retrato = 50 * evaluar(capas.TAMANO_JUGADOR, z, { escala })
    out.aroPx = Math.max(out.aroPx, Math.abs(L.ladoDeRetratoPx(z, escala) - retrato))
  }
}
out.aroPx = Math.round(out.aroPx * 100) / 100

// cartel: tu cuerpo justo en su coordenada (el caso de la foto hecha quieto) y alrededor. Medidas en m del suelo a z18.
const W = C.radioDeCartelM(18, 42.71)
const H = C.holguraCartelCuerpoM(18, 42.71)
const dist = (a, b) => Math.hypot(a.este - b.este, a.norte - b.norte)
const ap = (c, r) => C.apartadoDelCuerpo(c, r, W, H)
const encima = ap({ este: 0, norte: 0 }, 0)
out.cartel = {
  holguraM: Math.round(H * 1000) / 1000,
  // rumbo 0: la cámara mira al norte; «detrás de ti» = más al norte
  encima: { este: Math.round(encima.este * 1000) / 1000, norte: Math.round(encima.norte * 1000) / 1000 },
  aUnLado: ap({ este: W + 2.5 * H, norte: 0 }, 0),
  delanteLejos: ap({ este: 0, norte: -1.5 * H }, 0),
  sinCuerpo: C.apartadoDelCuerpo(null, 0, W, H),
  // peor hueco (m, en profundidad) entre la placa y tu cuerpo con éste delante, encima o detrás a una holgura o más, a cualquier rumbo
  peorHuecoM: Infinity,
  saltoGiroM: 0,
  saltoPasoM: 0,
}
for (let r = 0; r < 2 * Math.PI; r += 0.2) {
  const f = [Math.sin(r), Math.cos(r)]
  const l = [Math.cos(r), -Math.sin(r)]
  for (let fondo = -2 * H; fondo <= 2 * H; fondo += H / 20) {
    if (fondo > 0 && fondo < H) continue // cruzando la línea del cartel por detrás: ahí se cruzan (inevitable sin saltos)
    for (const lado of [-W, -W / 2, 0, W / 3, W]) {
      const c = { este: f[0] * fondo + l[0] * lado, norte: f[1] * fondo + l[1] * lado }
      const a = ap(c, r)
      out.cartel.peorHuecoM = Math.min(out.cartel.peorHuecoM, Math.abs((a.este - c.este) * f[0] + (a.norte - c.norte) * f[1]))
    }
  }
}
// girar la cámara 360° de grado en grado con el cuerpo encima o casi; y andar por delante y a través del cartel de 1 cm en 1 cm.
for (const c of [{ este: 0, norte: 0 }, { este: 0.3 * H, norte: -0.2 * H }]) {
  let prev = null
  for (let g = 0; g <= 360; g += 1) {
    const a = ap(c, (g * Math.PI) / 180)
    if (prev) out.cartel.saltoGiroM = Math.max(out.cartel.saltoGiroM, dist(a, prev))
    prev = a
  }
}
for (const [de, dn] of [[1, 0], [0, 1], [0.6, 0.8]]) {
  let prev = null
  for (let k = -3 * (W + H); k <= 3 * (W + H); k += 0.01) {
    const a = ap({ este: de * k, norte: dn * k - 0.2 * H }, 0.5)
    if (prev) out.cartel.saltoPasoM = Math.max(out.cartel.saltoPasoM, dist(a, prev))
    prev = a
  }
}
for (const k of ['peorHuecoM', 'saltoGiroM', 'saltoPasoM']) out.cartel[k] = Math.round(out.cartel[k] * 1000) / 1000
process.stdout.write(JSON.stringify(out))
