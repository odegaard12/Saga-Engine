// 16/12: las fotos de la vista 3D (cartelesDeFotos.ts) y la cota del relieve (cotaDelRelieve.ts) con las funciones REALES y three.js de
// verdad. Lo comprueba tests/test_carteles_cerca_y_cota_16_12.py.
//   lejos: a más de 500 m del centro del mapa una foto ni se calcula ni se pinta (antes, todas en cada fotograma);
//   cota: el 0 de MapLibre sin tesela de relieve no es cota: sin ella, la foto ni se pinta ni se toca (antes, a 0 m y tocable);
//   liberar: al desmontar se sueltan texturas, materiales y geometrías.
'use strict'
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const FRONT = path.join(RAIZ, 'frontend')
const THREE = require(path.join(FRONT, 'node_modules', 'three', 'build', 'three.cjs'))
const { crearEntorno } = require('./entorno_navegador.cjs')

// Lo justo de MapLibre: la coordenada Mercator (la fórmula de la biblioteca).
const ML = {
  MercatorCoordinate: {
    fromLngLat([lon, lat], alt = 0) {
      const m = 1 / (40075016.686 * Math.cos((lat * Math.PI) / 180))
      const y = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360
      return { x: (180 + lon) / 360, y, z: alt * m, meterInMercatorCoordinateUnits: () => m }
    },
  },
}
class ImagenFalsa {}
// Un lienzo que se deja pintar y no hace nada (en Node no hay WebGL: el soporte de la foto se da hecho más abajo).
const g2d = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true } })
const ent = crearEntorno({ externo: (n) => (n === 'three' ? THREE : n === 'maplibre-gl' ? ML : undefined) })
Object.assign(ent.sandbox, { Image: ImagenFalsa, document: { ...ent.sandbox.document, createElement: () => ({ width: 0, height: 0, getContext: () => g2d }) } })
const cargar = (r) => ent.cargar(path.relative(FRONT, r).split(path.sep).join('/'))
const cota = cargar(path.join(FRONT, 'src', 'player', 'components', 'mapa', 'cotaDelRelieve.ts'))

// Cuántas liberaciones hay (para `liberar`).
const soltados = { textura: 0, material: 0, geometria: 0 }
const parchear = (proto, k) => {
  const orig = proto.dispose
  proto.dispose = function () {
    soltados[k] += 1
    return orig.call(this)
  }
}
parchear(THREE.Texture.prototype, 'textura')
parchear(THREE.Material.prototype, 'material')
parchear(THREE.BufferGeometry.prototype, 'geometria')

const out = {}

// --- cotaDelRelieve -------------------------------------------------------------------------------------------------------
{
  const dentro = { contains: () => true }
  const fuera = { contains: () => false }
  const cero = { queryTerrainElevation: () => 0 }
  const q = {}
  out.ceroFuera = [0, 1000, 5000, 60000].map((t) => cota.cotaDelRelieve(cero, 0, 0, q, t, fuera))
  const q2 = {}
  out.ceroDentro = [0, 500, 1000, 1600].map((t) => cota.cotaDelRelieve(cero, 0, 0, q2, 10000 + t, dentro))
  out.real = cota.cotaDelRelieve({ queryTerrainElevation: () => 42.5 }, 0, 0, {}, 0, fuera)
  out.sinRelieve = cota.cotaDelRelieve({ queryTerrainElevation: () => null }, 0, 0, {}, 0, dentro)
}

// --- carteles ---------------------------------------------------------------------------------------------------------------
let C = null
try {
  cargar(path.join(FRONT, 'src', 'player', 'components', 'bolaRenderizada.ts')).renderizarSoporteDeFoto = () => ({ width: 320, height: 672, data: new Uint8Array(4) })
  C = cargar(path.join(FRONT, 'src', 'player', 'components', 'mapa', 'cartelesDeFotos.ts'))
} catch (e) {
  out.errorAlCargar = String(e)
}
if (C) {
  const LAT = 40
  const LON = -3
  const kLon = 111320 * Math.cos((LAT * Math.PI) / 180)
  // Uno en el centro, uno a 300 m y 40 a 2-6 km (una partida larga).
  const sitios = [
    { clave: 'cerca', id: 'a', grupo: 0, nodo: null, lat: LAT, lon: LON, cuantas: 1 },
    { clave: 'medio', id: 'b', grupo: 0, nodo: null, lat: LAT + 300 / 111320, lon: LON, cuantas: 1 },
  ]
  for (let i = 0; i < 40; i++) sitios.push({ clave: 'lejos' + i, id: 'l' + i, grupo: 1, nodo: null, lat: LAT, lon: LON + (2000 + i * 100) / kLon, cuantas: 1 })
  let elevacion = 0
  let consultas = 0
  const mapa = {
    getCanvas: () => ({ clientWidth: 400, clientHeight: 800 }),
    getPitch: () => 60,
    getCenter: () => ({ lng: LON, lat: LAT }),
    getBounds: () => ({ contains: () => false }),
    queryTerrainElevation: () => {
      consultas += 1
      return elevacion
    },
  }
  const carteles = C.crearCartelesDeFotos({ sitios: () => sitios, visibles: () => true, repintar: () => {} })
  const centro = ML.MercatorCoordinate.fromLngLat([LON, LAT])
  const ctx = (ahora) => ({
    mapa, zoom: 18, rumbo: 0, inclinacion: 1, conTerreno: true, enMovimiento: false, t: ahora / 1000, dt: 0.05, ahora,
    proyeccion: new THREE.Matrix4().makeScale(1e5, 1e5, 1e5), origen: { x: centro.x, y: centro.y },
  })
  const tocadoEnCentro = () => {
    const d = carteles.diagnostico().find((x) => x.clave === 'cerca')
    if (!d || !d.marco) return null
    const t = carteles.tocado((d.marco.x0 + d.marco.x1) / 2, (d.marco.y0 + d.marco.y1) / 2)
    return t ? t.sitio.clave : null
  }
  // Sin tesela de relieve (0) durante 5 s: nada se pinta ni se toca.
  for (let t = 0; t <= 5000; t += 100) carteles.alRenderizar(ctx(t))
  out.sinCota = {
    hay: carteles.hayQueDibujar(),
    piezas: carteles.diagnostico().length,
    claves: carteles.diagnostico().map((d) => d.clave).sort(),
    visibles: carteles.grupo.children.filter((g) => g.visible).length,
    zona: carteles.zonaEnPantalla(),
    tocado: tocadoEnCentro(),
    tocadoCentroPantalla: carteles.tocado(200, 400),
  }
  // Llega la tesela: cota de verdad, ya se pinta y se toca.
  elevacion = 120
  consultas = 0
  for (let t = 5100; t <= 6000; t += 100) carteles.alRenderizar(ctx(t))
  out.conCota = {
    hay: carteles.hayQueDibujar(),
    visibles: carteles.grupo.children.filter((g) => g.visible).length,
    tocado: tocadoEnCentro(),
    consultasPorFotograma: consultas / 10,
  }
  // Tras tener cota, un 0 suelto (tesela que se va) no la tira a 0 m.
  elevacion = 0
  for (let t = 6100; t <= 9000; t += 100) carteles.alRenderizar(ctx(t))
  out.trasCeroSuelto = { visibles: carteles.grupo.children.filter((g) => g.visible).length, tocado: tocadoEnCentro() }
  // 25/12: tu cuerpo no se dibuja (fuera de la pantalla): la foto sigue. Y `mezcla` baja a 0 sólo al salir de la vista 3D.
  {
    let con = true
    const k = C.crearCartelesDeFotos({ sitios: () => sitios.slice(0, 1), visibles: () => con, repintar: () => {} })
    elevacion = 120
    const pasa = (t0) => {
      for (let t = 0; t <= 2000; t += 40) k.alRenderizar(ctx(t0 + t))
      return { mezcla: typeof k.mezcla === 'function' ? k.mezcla() : null, visibles: k.grupo.children.filter((g) => g.visible).length }
    }
    out.sinTuCuerpo = pasa(20000)
    con = false
    out.saliendo3D = pasa(30000)
    k.liberar()
    elevacion = 0
  }
  // Desmontar: suelta todo.
  const antes = { ...soltados }
  if (typeof carteles.liberar === 'function') {
    carteles.liberar()
    out.liberar = {
      texturas: soltados.textura - antes.textura,
      materiales: soltados.material - antes.material,
      geometrias: soltados.geometria - antes.geometria,
      hijos: carteles.grupo.children.length,
    }
  } else out.liberar = null
}
console.log(JSON.stringify(out))
