// 30/12/2026: abrir la tienda tardaba 4 s (el último, con la pantalla parada), cada cambio de personaje 2-3 s y los accesorios
// salían a tirones. La escena REAL (escenaTienda.ts) con un renderizador de mentira que lleva las cuentas de three: qué se
// compila, con qué objetivo puesto, quién usa cada programa y qué hay en la escena en cada dibujo. Lo comprueba
// tests/test_tienda_30_12.py.
'use strict'
const path = require('path')
const FRONT = path.join(path.resolve(__dirname, '..', '..'), 'frontend')
const THREE = require(path.join(FRONT, 'node_modules', 'three', 'build', 'three.cjs'))
const { crearEntorno } = require('./entorno_navegador.cjs')

const dom = () => ({ style: {}, clientWidth: 300, clientHeight: 400, addEventListener() {}, removeEventListener() {}, remove() {}, appendChild() {} })
let R = null
class Renderizador {
  constructor() {
    R = this
    Object.assign(this, { domElement: dom(), debug: {}, shadowMap: { autoUpdate: true }, info: { programs: [] }, objetivo: null, compilados: [], porAcabar: [], dibujos: [], perdidas: 0, creados: 0 })
  }
  setPixelRatio() {}
  setSize() {}
  setClearColor() {}
  getClearColor() { return new THREE.Color() }
  getClearAlpha() { return 0 }
  clear() {}
  getContextAttributes() { return { antialias: true } }
  setRenderTarget(o) { this.objetivo = o }
  initTexture() {}
  compileAsync(raiz) {
    const mats = []
    raiz.traverse((o) => { if (o.isMesh) mats.push(...[o.material].flat()) })
    this.compilados.push({ enPantalla: this.objetivo === null, tipos: mats.map((m) => m.type), caras: mats.map((m) => m.side), corte: mats.map((m) => m.alphaTest) })
    for (const m of mats) {
      const clave = `${m.type}|${this.objetivo === null}|${m.side}`
      const p = this.info.programs.find((x) => x.clave === clave)
      if (p) p.usedTimes += 1
      else {
        this.creados += 1
        this.info.programs.push({ clave, usedTimes: 1 })
      }
      m.addEventListener('dispose', () => {
        const q = this.info.programs.find((x) => x.clave === clave)
        if (q && (q.usedTimes -= 1) === 0) this.info.programs.splice(this.info.programs.indexOf(q), 1)
      })
    }
    return new Promise((ok) => this.porAcabar.push(ok))
  }
  render(escena) { if (this.objetivo === null) this.dibujos.push(escena.children.filter((o) => o.name).map((o) => o.name)) }
  dispose() {}
  forceContextLoss() { this.perdidas += 1 }
}
const T = { ...THREE, WebGLRenderer: Renderizador, PMREMGenerator: class { fromScene() { return { texture: new THREE.Texture(), dispose() {} } } dispose() {} } }
// El lector de GLB, el simplificador…: sólo hace falta que existan al cargar los módulos (el personaje es de mentira).
const extras = new Proxy({}, { get: () => class { static ready = Promise.resolve(); setMeshoptDecoder() {} register() {} } })
const ent = crearEntorno({ externo: (n) => (n === 'three' ? T : extras) })
const cuadros = []
let reloj = 0
Object.assign(ent.sandbox, {
  performance: { now: () => reloj },
  requestAnimationFrame: (f) => cuadros.push(f),
  cancelAnimationFrame() {},
  ResizeObserver: class { observe() {} disconnect() {} },
})
const src = (r) => ent.cargar(`src/player/avatares3d/mixamo/${r}`)
const avatar = src('avatar.ts')
const cara = src('cara.ts')
const realismo = src('realismo.ts')
const cargador = src('cargador.ts')
const sala = ent.cargar('src/player/components/salaDeEstudio.ts')
const soltados = []
const aplicados = []
// Un personaje de mentira: ropa con sombra, pelo (dos caras, recortado) y una córnea que no da sombra.
avatar.crearAvatarTienda = (a) => {
  const root = new THREE.Group()
  root.name = a.mx
  const malla = (m, castShadow) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), m); o.castShadow = castShadow; root.add(o); return o }
  const ropa = malla(new THREE.MeshStandardMaterial({ map: new THREE.Texture() }), true)
  const pelo = malla(new THREE.MeshStandardMaterial({ map: new THREE.Texture(), side: THREE.DoubleSide, alphaToCoverage: true }), true)
  const cornea = malla(new THREE.MeshStandardMaterial(), false)
  return { id: a.mx, root, mats: [ropa.material, pelo.material, cornea.material], mallas: [ropa, pelo, cornea], lm: { topB: 1.7 }, gest: [], mixer: {}, advance() {}, update() {} }
}
avatar.liberarAvatar = (av) => { soltados.push(av.id); for (const m of av.mats) m.dispose(); av.root.removeFromParent() }
avatar.aplicarAspecto = (av, a) => aplicados.push(`${av.id}:${a.top}`)
cara.ponerCorneas = () => true
cara.mirarA = () => false
realismo.detalleDeCerca = () => {}
sala.entornoPorMaterial = () => {}
sala.salaDeEstudio = () => new THREE.Scene()
cargador.personajeCargado = () => true
const { crearEscenaDeTienda } = src('escenaTienda.ts')

const tic = () => new Promise((ok) => setTimeout(ok, 0))
/** Corre los fotogramas pendientes, 40 ms después cada vez. */
async function fotogramas(n = 3) {
  for (let i = 0; i < n; i += 1) {
    reloj += 40
    for (const f of cuadros.splice(0)) f(reloj)
    await tic()
  }
}
const acabar = async () => { for (const ok of R.porAcabar.splice(0)) ok(); await tic() }
const a = (mx, top = 1) => ({ mx, top, items: {} })

;(async () => {
  const out = {}
  const e = crearEscenaDeTienda(dom(), { permitirRed: true, peana: false })
  // Abrir: mientras se prepara no se dibuja nada; después, sí.
  const uno = e.mostrar(a('Ch01'))
  await fotogramas()
  out.antesDeEstar = R.dibujos.length
  out.compilado = R.compilados.map((c) => ({ ...c }))
  await acabar()
  await uno
  await fotogramas()
  out.alEstar = R.dibujos.at(-1)
  // Cambiar: el de antes sigue a la vista (y es el actual) hasta que el nuevo está listo, y no hay ningún programa nuevo.
  const creados = R.creados
  R.dibujos.length = 0
  const dos = e.mostrar(a('Ch02'))
  await fotogramas()
  out.cambiando = { actual: e.actual(), dibujos: [...new Set(R.dibujos.flat())], soltados: [...soltados] }
  await acabar()
  await dos
  await fotogramas()
  out.cambiado = { actual: e.actual(), seVe: R.dibujos.at(-1), soltados: [...soltados], programasNuevos: R.creados - creados }
  // Lo que se toca mientras se prepara no se pierde, y quien se queda a medias (se pidió otro, o se cierra) se suelta sin llegar a verse.
  const tres = e.mostrar(a('Ch08'))
  await tic()
  const cuatro = e.mostrar(a('Ch21'))
  e.aplicar(a('Ch21', 7))
  await acabar()
  await Promise.all([tres, cuatro])
  await fotogramas()
  out.aMedias = { actual: e.actual(), seVe: R.dibujos.at(-1), soltados: soltados.slice(1), aplicados: [...aplicados] }
  const cinco = e.mostrar(a('Ch22'))
  await tic()
  e.destruir()
  await acabar()
  await cinco
  out.cerrada = { soltados: soltados.slice(3), perdidas: R.perdidas }
  process.stdout.write(JSON.stringify(out))
})().catch((err) => { console.error(err); process.exit(1) })
