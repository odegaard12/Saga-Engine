// 11/12/2026 (noche, Óscar: «la foto realizada en el mapa sigue moviéndose; en 3D o 2D, si amplío o me muevo, cambia de zona»).
// Las FOTOS DE CAMPO (no los retratos): la tarjeta cuadrada del disparo. Su capa (`saga-fotos-capa`, estilo.ts) la ancla en la coordenada
// del disparo y le suma un desplazamiento en PÍXELES de pantalla (`icon-offset`, escalado por `icon-size`, sin girar con el mapa).
// Aquí se mide, con las constantes y la expresión de tamaño REALES, dónde cae en el SUELO (m) el punto de la tarjeta que debe estar
// clavado (su borde alto, centrado) respecto a la coordenada, barriendo zoom 13-19,5 x rumbo 0-345 (pasos de 15°) x inclinación 0/45/65.
// `mueve` = lo más que se aparta de la coordenada (m) y `deriva` = lo más que cambia su sitio entre dos vistas (m): 0 = chincheta.
// 13/12: la coordenada es la PUNTA. 15/12 (propuesta A): la punta del piquito de la miniatura (con cuerpos, el cartel 3D va en su coordenada).
'use strict'
const fs = require('fs')
const path = require('path')
const { crearEntorno } = require('./entorno_navegador.cjs')

const RAIZ = path.resolve(__dirname, '..', '..')
const ent = crearEntorno()
const capas = ent.cargar('src/player/components/mapa/capas.ts')
const spec = require(path.join(RAIZ, 'frontend', 'node_modules', '@maplibre', 'maplibre-gl-style-spec'))
const tamano = spec.expression.createExpression(JSON.parse(JSON.stringify(capas.TAMANO_FOTOS)), {
  type: 'number',
  'property-type': 'data-driven',
  expression: { interpolated: true, parameters: ['zoom', 'feature'] },
}).value
const size = (z) => tamano.evaluate({ zoom: z }, { properties: {} })

const estilo = fs.readFileSync(path.join(RAIZ, 'frontend', 'src', 'player', 'components', 'mapa', 'estilo.ts'), 'utf8')
// 14/12: lo común de las dos capas de fotos (la de siempre y la que sube encima de los jugadores).
const desde = estilo.indexOf('const CAPA_DE_FOTOS = {')
const capa = estilo.slice(desde, estilo.indexOf('export const FUNDIDO_TESELAS_MS', desde))
const ancla = /'icon-anchor': '(\w+)'/.exec(capa)[1]
const ALTO_ICONO = 64 // px a tamaño 1 (icono de la foto, `dibujarFoto`)
const MARGEN_ALTO = 4 // px transparentes sobre el borde alto de la tarjeta dentro del icono

const grados = (g) => (g * Math.PI) / 180
const LAT = 42.6
const mpp = (z) => (capas.METROS_POR_PX_Z0 / 2 ** z) * Math.cos(grados(LAT))

const C = ent.cargar('src/player/components/mapa/cartelDeFoto.ts')
// 15/12: la miniatura con su piquito, centrada en su imagen y desplazada icon-offset = [0, CENTRO_IMAGEN_PX] (lo que se lee de estilo.ts). La imagen baja PIE_FOTO_PX
// de más (29/12: el pie salía cortado), así que el centro de la tarjeta queda la mitad por encima del de la imagen y la punta del piquito, a LADO/2 + PICO px bajo él.
// Desplazamiento en pantalla (px) de la PUNTA respecto a la coordenada:
const off = /0, \['literal', \[0, CENTRO_IMAGEN_PX\]\]/.test(capa) ? [0, C.CENTRO_IMAGEN_PX - C.PIE_FOTO_PX / 2] : [NaN, NaN]
function pantalla(z) {
  const s = size(z)
  return [off[0] * s, (off[1] + C.LADO_FOTO_PX / 2 + C.PICO_FOTO_PX) * s]
}
// ... y en el suelo (m este, m norte): el desplazamiento no gira con el mapa; la pantalla sí.
function suelo(z, rumbo, inclinacion, [dx, dy]) {
  const b = grados(rumbo)
  const arriba = [Math.sin(b), Math.cos(b)]
  const derecha = [Math.cos(b), -Math.sin(b)]
  const k = mpp(z)
  const kv = k / Math.cos(grados(inclinacion))
  return [dx * k * derecha[0] - dy * kv * arriba[0], dx * k * derecha[1] - dy * kv * arriba[1]]
}

function medir(desplazar) {
  const puntos = []
  for (let z = 13; z <= 19.5; z += 0.5) {
    for (const p of [0, 45, 65]) {
      for (let r = 0; r < 360; r += 15) puntos.push(suelo(z, r, p, desplazar(z)))
    }
  }
  const mueve = Math.max(...puntos.map((q) => Math.hypot(...q)))
  let deriva = 0
  for (const a of puntos) for (const b of puntos) deriva = Math.max(deriva, Math.hypot(a[0] - b[0], a[1] - b[1]))
  const px = Math.max(...[13, 16, 18, 19.5].map((z) => Math.hypot(...desplazar(z))))
  const r2 = (x) => Math.round(x * 100) / 100
  return { mueve: r2(mueve), deriva: r2(deriva), px_max: r2(px) }
}

const out = { ancla, tamanos: [12, 16, 19.5].map(size) }
// La punta del piquito queda en la coordenada (0 m, 0 px) a zoom 13-19,5 x rumbos x inclinaciones.
out.ahora = { piquito: medir(pantalla) }
// Lo que había (6.12.49): anclada por abajo con 108 px.
out.antes = medir((z) => [0, (108 - ALTO_ICONO + MARGEN_ALTO) * size(z)])
console.log(JSON.stringify(out))
