// 16/12/2026 (el dueño, nodo 10 en el iPhone): el nodo en juego no se mueve de su coordenada, su radio aparece con los demás nodos
// (sin parpadeo en el cruce 2D <-> 3D) y el plano de profundidad de su silueta deja entero al cuerpo que está en él.
// Lo comprueba tests/test_nodo_en_juego_16_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const e = crearEntorno()
const R = e.cargar('src/player/components/repartoDeNodos.ts')
const RAD = e.cargar('src/player/components/mapa/radiosDeEntrada.ts')
const OC = e.cargar('src/player/components/ocultarTrasNodos.ts')
const LOD = e.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')

const lat0 = 42.6
const mLon = 111320 * Math.cos((lat0 * Math.PI) / 180)
// 1) el nodo en juego, con un vecino a 0, 3 y 12 m (y otro nodo cerca), no sale de su coordenada a ningún zoom; el vecino sí se aparta.
const desplazamientos = []
const vecinoApartado = []
for (const dist of [0, 3, 12]) {
  for (const zoom of [13, 14, 15, 16, 17, 17.5, 18, 19, 19.5]) {
    const actual = { clave: 'a', lat: lat0, lon: -3.7, tamano: 21 / 18, inmovil: true }
    const vecino = { clave: 'v', lat: lat0, lon: -3.7 + dist / mLon, tamano: 1 }
    const otro = { clave: 'o', lat: lat0 + 5 / 111320, lon: -3.7, tamano: 1 }
    const fijos = [{ clave: 'yo', lat: lat0, lon: -3.7, tamano: 1 }]
    for (const lejos of [false, true]) {
      const s = R.repartirNodos([actual, vecino, otro], zoom, 0, 0, lejos, lejos ? fijos : [])
      const p = s.get('a') ?? { lat: actual.lat, lon: actual.lon }
      desplazamientos.push(Math.hypot((p.lat - actual.lat) * 111320, (p.lon - actual.lon) * mLon))
      const v = s.get('v')
      if (!lejos && v) vecinoApartado.push(Math.hypot((v.lat - actual.lat) * 111320, (v.lon - actual.lon) * mLon))
    }
  }
}
// 2) el nodo en juego, sin la marca, SÍ se aparta (la marca es la que lo ancla, no un cambio general)
const sinMarca = R.repartirNodos([{ clave: 'a', lat: lat0, lon: -3.7, tamano: 1 }, { clave: 'v', lat: lat0, lon: -3.7 + 3 / mLon, tamano: 1 }], 18, 0, 0, false, [])
const sinMarcaMovidos = [...sinMarca.values()].filter((p) => Math.hypot((p.lat - lat0) * 111320, (p.lon + 8.7) * mLon) > 1).length

// 3) la opacidad del radio de entrada: expresión evaluada con el estado global del mapa
function ev(x, g, props) {
  if (!Array.isArray(x)) return x
  const [op, ...a] = x
  switch (op) {
    case '*': return a.reduce((p, y) => p * ev(y, g, props), 1)
    case '+': return a.reduce((p, y) => p + ev(y, g, props), 0)
    case 'min': return Math.min(...a.map((y) => ev(y, g, props)))
    case 'coalesce': { for (const y of a) { const v = ev(y, g, props); if (v !== null && v !== undefined) return v } return null }
    case 'global-state': return g[a[0]] ?? null
    case 'get': return props[a[0]]
    case 'match': { const k = ev(a[0], g, props); for (let i = 1; i + 1 < a.length; i += 2) if (a[i] === k) return ev(a[i + 1], g, props); return ev(a[a.length - 1], g, props) }
    default: throw new Error('op ' + op)
  }
}
const capaRelleno = RAD.CAPAS_RADIOS_SUELO.find((c) => c.id.endsWith('relleno'))
const op = capaRelleno.paint['fill-opacity']
const nivel = { nivel: 'actual' }
const reposo = ev(op, {}, nivel)
const ENT = e.cargar('src/player/components/mapa/entradaDeNodos.ts')
// 02/01: el suelo lleva su propio estado, puesto como lo pone el mapa
const estado = (k, salida) => ({ entradaNodos: k, salidaNodos: salida, entradaSuelo: ENT.entradaDelSuelo(k, salida) })
const alEmpezarFundido = ev(op, estado(0, 0), nivel)
const cruce = [0, 0.25, 0.5, 0.75, 1].map((k) => ev(op, estado(k, 1 - k), nivel))
const fundido = [0, 0.25, 0.5, 0.75, 1].map((k) => ev(op, estado(k, 0), nivel))

// 4) el plano de profundidad de la silueta se aparta de la cámara al menos el diámetro de un cuerpo a la escala a la que se dibuja
const margenes = [15, 16, 17, 18, 19, 19.5, 20].map((z) => {
  const radioCuerpo = (LOD.RADIO_CUERPO_M * LOD.alturaVirtualM(z, lat0)) / LOD.ESTATURA_REAL_M
  return OC.margenDelPlanoM(z, lat0) / radioCuerpo
})

console.log(JSON.stringify({
  desplazamientoMax: Math.max(...desplazamientos),
  casos: desplazamientos.length,
  vecinoApartadoMin: Math.min(...vecinoApartado),
  sinMarcaMovidos,
  reposo, alEmpezarFundido, cruce, fundido,
  margenes,
}))
