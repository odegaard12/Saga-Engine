// 25/12: (1) el gobernador de calidad con la rejilla de la pantalla: sólo baja quien de verdad va lento;
// (2) si iOS tira el contexto WebGL de las bolas, no se guarda una vacía y la siguiente estrena renderizador.
'use strict'
const path = require('path')
const THREE = require(path.resolve(__dirname, '..', '..', 'frontend', 'node_modules', 'three'))
const { crearEntorno } = require('./entorno_navegador.cjs')
const out = {}

const L = crearEntorno().cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const andando = (tic, coste, extra) => {
  const g = new L.GobernadorDeCalidad('media')
  const ESPERA = 40
  let antes = 0
  for (let t = 0; t < 20 * 60000; ) {
    t = Math.ceil((antes + coste + ESPERA) / tic) * tic
    g.muestra(t - antes, t, ESPERA + extra)
    antes = t
  }
  return g.calidad
}
out.calidad = { a30Hz: andando(33.34, 8, 17), a60Hz: andando(16.67, 12, 17), lento: andando(16.67, 45, 17), antesA30Hz: andando(33.34, 8, 0) }

const creados = []
let perdido = true
const gl2d = new Proxy({}, {
  get: (_, k) => (k === 'getImageData' ? (_x, _y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(4) }) : k === 'measureText' ? () => ({ width: 10 }) : /^create|Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : () => undefined),
  set: () => true,
})
const lienzo = () => {
  const oyentes = {}
  return { width: 0, height: 0, style: {}, oyentes, getContext: () => gl2d, addEventListener: (n, f) => { oyentes[n] = f }, removeEventListener() {} }
}
const falso = {
  ...THREE,
  WebGLRenderer: function ({ canvas }) {
    creados.push(canvas)
    return { domElement: canvas, debug: {}, properties: new Map(), setClearColor() {}, setSize() {}, setViewport() {}, render() {}, getContext: () => ({ isContextLost: () => perdido }) }
  },
  PMREMGenerator: function () { return { fromScene: () => ({ texture: new THREE.Texture() }), dispose() {} } },
}
const guardadas = []
const ent = crearEntorno({ externo: (n) => (n === 'three' ? falso : /RoomEnvironment/.test(n) ? { RoomEnvironment: THREE.Scene } : /RoundedBox/.test(n) ? { RoundedBoxGeometry: THREE.BoxGeometry } : undefined) })
ent.sandbox.document.createElement = lienzo
const M = ent.cargar('src/player/components/bolaRenderizada.ts')
const vacia = M.renderizarBola(3, 'actual', 'normal', 'base')
creados[0].oyentes.webglcontextlost?.()
perdido = false
const buena = M.renderizarBola(3, 'actual', 'normal', 'base')
out.bola = { vacia, buena: buena !== null, renderizadores: creados.length }
// (3) la brújula despierta el mapa sólo si el móvil quieto gira de verdad, no por el temblor de la mano.
const R = crearEntorno().cargar('src/player/avatares/rumboPropio.ts')
let avisos = 0
R.escucharBrujula(() => { avisos += 1 })
const gira = (desde, hasta) => { avisos = 0; for (let i = 0; i <= 60; i += 1) R.anotarBrujula(desde + ((hasta - desde) * i) / 60 + (i % 2 ? 5 : -5), (t += 50)); return avisos }
let t = 1000
out.brujula = { temblor: gira(0, 0), giro: gira(0, 90) }
R.anotarAndandoPropio(true)
out.brujula.andando = gira(90, 180)
// (4) una miniatura que falla se pide otra vez al volver la red, y sólo hasta que llega.
const red = crearEntorno()
const pedidas = []
red.sandbox.Image = function () { pedidas.push(this) }
const alVolver = []
red.sandbox.addEventListener = (n, f) => { if (n === 'saga:red-ok') alVolver.push(f) }
let llegadas = 0
red.cargar('src/player/components/mapa/cargarImagen.ts').cargarImagen('/x.webp', () => { llegadas += 1 })
pedidas[0].onerror()
for (const f of alVolver.splice(0)) f()
pedidas[1].onload()
out.miniatura = { pedidas: pedidas.length, llegadas, esperando: alVolver.length }
process.stdout.write(JSON.stringify(out))
process.exit(0)
