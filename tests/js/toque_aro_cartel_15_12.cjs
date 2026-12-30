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
  if (!Array.isArray(e)) return e
  const [op, ...a] = e
  if (op === 'zoom') return zoom
  if (op === 'get') return props[a[0]]
  if (op === 'number') return typeof evaluar(a[0], zoom, props) === 'number' ? evaluar(a[0], zoom, props) : a[1]
  if (op === '==') return evaluar(a[0], zoom, props) === evaluar(a[1], zoom, props)
  if (op === 'case') {
    for (let i = 0; i + 1 < a.length; i += 2) if (evaluar(a[i], zoom, props)) return evaluar(a[i + 1], zoom, props)
    return evaluar(a[a.length - 1], zoom, props)
  }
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
// 30/12: al lado del cuerpo (o de su cabeza) no se ve el cuerpo: ahí gana la foto; el dedo, para el jugador, sí tiene margen.
const delante = { clave: 'delante', esYo: false, x: 236, pies: 420, cabeza: 320 }
out.toque.corro = [L.elegirTocado([yo, delante], 214, 350), L.elegirTocado([yo, delante], 222, 350), L.elegirTocado([yo, delante], 250, 350)]
out.toque.alLado = [L.elegirTocadoConPies([yo], 224, 350), L.elegirTocadoConPies([yo], 215, 305), L.elegirTocado([yo], 224, 350), L.elegirTocado([yo], 215, 305)]

// aro: máxima diferencia (px) entre el aro y el retrato, z12-20 y escalas 1 / 0,6.
out.aroPx = 0
for (const escala of [1, 0.6]) {
  for (let z = 12; z <= 20; z += 0.5) {
    const retrato = 50 * evaluar(capas.TAMANO_JUGADOR, z, { escala })
    out.aroPx = Math.max(out.aroPx, Math.abs(L.ladoDeRetratoPx(z, escala) - retrato))
  }
}
out.aroPx = Math.round(out.aroPx * 100) / 100

// 16/12: el cartel de foto ya no se aparta de tu cuerpo (queda clavado en su coordenada; ver test_foto_orden_16_12).
process.stdout.write(JSON.stringify(out))
