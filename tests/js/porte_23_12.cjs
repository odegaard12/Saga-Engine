// 23/12: el porte de los personajes (motor.ts). Un esqueleto de mentira con las proporciones de Mixamo: las manos llegan
// a su sitio, no se acumula nada entre fotogramas y al soltar vuelve la animación. Lo comprueba tests/test_porte_23_12.py.
'use strict'
const path = require('path')
const FRONT = path.resolve(__dirname, '..', '..', 'frontend')
const THREE = require(path.join(FRONT, 'node_modules', 'three'))
const { crearCargador } = require('./cargarTs.cjs')
const cargar = crearCargador({ Math, Object, Array, Map, Set, Float32Array, Error }, { externo: (n) => (n === 'three' ? THREE : { __esModule: true, clone: (o) => o }) })
const M = cargar('src/player/avatares3d/mixamo/motor/motor.ts')

const hueso = (padre, x, y, z) => {
  const b = new THREE.Bone()
  b.position.set(x, y, z)
  if (padre) padre.add(b)
  return b
}
// `lean`: el marco del cuerpo. En el mapa cuelga de una colocación en ESPEJO y a otra escala (el sur de MapLibre es +y): ahí
// los brazos salían estirados hacia fuera aunque en la tienda estuvieran bien.
function cuerpo(colocacion) {
  const lean = new THREE.Object3D()
  if (colocacion) {
    const fuera = new THREE.Object3D()
    fuera.matrixAutoUpdate = false
    fuera.matrix.copy(colocacion)
    fuera.add(lean)
    fuera.updateMatrixWorld(true)
  }
  const cadera = hueso(lean, 0, 1, 0)
  const bones = { mixamorigHips: cadera }
  bones.mixamorigSpine1 = hueso(cadera, 0, 0.2, 0)
  bones.mixamorigNeck = hueso(cadera, 0, 0.5, 0)
  bones.mixamorigHead = hueso(bones.mixamorigNeck, 0, 0.08, 0)
  for (const [L, s] of [['Left', 1], ['Right', -1]]) {
    const n = 'mixamorig' + L
    const hombro = (bones[n + 'Shoulder'] = hueso(cadera, s * 0.05, 0.42, 0))
    const A = (bones[n + 'Arm'] = hueso(hombro, s * 0.13, 0, 0))
    // En Mixamo cada hueso del brazo va a lo largo de su eje y: brazo caído = y hacia abajo.
    A.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI - s * 0.15)
    const F = (bones[n + 'ForeArm'] = hueso(A, 0, 0.27, 0))
    const H = (bones[n + 'Hand'] = hueso(F, 0, 0.26, 0))
    ;['Index', 'Middle', 'Ring', 'Pinky'].forEach((k, i) => {
      let p = H
      for (const f of [1, 2, 3]) p = bones[n + 'Hand' + k + f] = hueso(p, f === 1 ? (i - 1.5) * 0.02 : 0, f === 1 ? 0.09 : 0.03, 0)
    })
  }
  cadera.updateMatrixWorld(true)
  return { bones, cadera, lean }
}
const Lm = {
  hips: { y: 1 }, c: { y: 1.3 }, shW: 0.18,
  anillo: () => ({ cx: 0, cz: 0, rx: 0.16, rz: 0.11 }),
  frontZ: () => 0.12,
  topB: 1.78, headRb: 0.075, headZ: 0.02, box: () => ({ n: 1, maxz: 0.1 }),
}
const out = { sitios: {}, elegido: {}, hombro: {} }
const ENMAPA = new THREE.Matrix4().makeRotationZ(0.7).multiply(new THREE.Matrix4().makeBasis(new THREE.Vector3(3, 0, 0), new THREE.Vector3(0, 0, 3), new THREE.Vector3(0, 3, 0))).setPosition(500, -200, 40)
for (const [donde, m] of [['', null], ['mapa:', ENMAPA]])
for (const nm of Object.keys(M.POSES)) {
  const { bones, cadera, lean } = cuerpo(m)
  const padre = M.POSES[nm].cabeza ? bones.mixamorigHead : M.POSES[nm].tronco ? bones.mixamorigSpine1 : cadera
  const aPadre = padre.matrixWorld.clone().invert().multiply(lean.matrixWorld)
  const yo = { bones, lean, movidos: new Map(), porte: [0, 1].map((i) => M.sitioDelPorte(nm, i, Lm, aPadre)) }
  const reposo = Object.fromEntries(Object.entries(bones).map(([k, b]) => [k, b.quaternion.clone()]))
  const paso = (w) => {
    for (const [o, q] of yo.movidos) o.quaternion.copy(q)
    yo.movidos.clear()
    cadera.updateMatrixWorld(true)
    for (const i of [0, 1]) M.Motor.prototype.brazoDelPorte.call(yo, i, w)
  }
  const enCuerpo = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(lean.matrixWorld.clone().invert())
  const lejos = () =>
    ['Left', 'Right'].map((L, i) => enCuerpo(bones['mixamorig' + L + 'Hand']).distanceTo(yo.porte[i].p.clone().applyMatrix4(padre.matrixWorld).applyMatrix4(lean.matrixWorld.clone().invert())))
  const codo = (L) => enCuerpo(bones['mixamorig' + L + 'ForeArm'])
  paso(1)
  const dedosDe = (i) => {
    const n = 'mixamorig' + ['Left', 'Right'][i] + 'Hand'
    return enCuerpo(bones[n + 'Middle1']).sub(enCuerpo(bones[n]))
  }
  if (!donde) out.hombro[nm] = bones.mixamorigLeftShoulder.quaternion.angleTo(reposo.mixamorigLeftShoulder)
  const [a, b] = [lejos(), bones.mixamorigLeftHandIndex2.quaternion.clone()]
  const codos = [codo('Left'), codo('Right')]
  for (let k = 0; k < 50; k += 1) paso(1)
  const palma = [dedosDe(0), dedosDe(1)]
  const giro = b.angleTo(bones.mixamorigLeftHandIndex2.quaternion)
  paso(0)
  out.sitios[donde + nm] = {
    palma: Math.max(...[0, 1].map((i) => palma[i].angleTo(yo.porte[i].dedos.clone().transformDirection(padre.matrixWorld).transformDirection(lean.matrixWorld.clone().invert())))),
    lejos: Math.max(...a, ...lejos().map(() => 0)),
    giro,
    vuelve: Math.max(...Object.entries(bones).map(([k, o]) => o.quaternion.angleTo(reposo[k]))),
    espejo: Math.hypot(codos[0].x + codos[1].x, codos[0].y - codos[1].y, codos[0].z - codos[1].z),
    codoFuera: codos[0].x,
  }
}
for (const [id, lista] of [['Ch02', []], ['Ch02', ['mochila']], ['Ch02', ['mochila_vikinga']], ['Ch37', ['mochila_dia']], ['Ch01', ['cantimplora']], ['Ch01', ['cabaza']], ['Ch01', ['capa_agua', 'mochila']], ['Ch99', []]])
  out.elegido[id + ':' + lista] = M.porteCon(id, lista)
// 24/12, los RATOS: gestos sin clip (la mano en la visera, el reloj). Se hacen con la mano libre, la cabeza acompaña y,
// al acabar, todo vuelve a la animación.
{
  const { bones, cadera, lean } = cuerpo(ENMAPA)
  const a = (b) => bones[b].matrixWorld.clone().invert().multiply(lean.matrixWorld)
  const sitios = { mixamorigHips: a('mixamorigHips'), mixamorigHead: a('mixamorigHead'), mixamorigSpine1: a('mixamorigSpine1') }
  const yo = { bones, lean, movidos: new Map(), gest: [], time: 0, shared: { clips: {} }, porte: [null, null], items: {},
    lm: { sitio: (nm, i) => M.sitioDelPorte(nm, i, Lm, sitios[M.POSES[nm].cabeza ? 'mixamorigHead' : M.POSES[nm].tronco ? 'mixamorigSpine1' : 'mixamorigHips']) } }
  const P = M.Motor.prototype
  for (const k of ['rato', 'gesture', 'brazoDelPorte', 'cabezaDelRato', 'manoDelRato', 'peso']) yo[k] = P[k]
  out.ratos = {}
  const enCuerpo0 = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(lean.matrixWorld.clone().invert())
  for (const nm of Object.keys(M.RATOS))
    for (const libres of ['LR', 'L', 'R', '']) {
      yo.gest = []
      yo.freeSides = () => libres.split('')
      const r = yo.gesture(nm)
      const G = yo.gest[0]
      if (!G) { out.ratos[nm + ':' + libres] = null; continue }
      yo.gesture(nm) // el mismo dos veces no se pone encima
      const reposo = Object.fromEntries(Object.entries(bones).map(([k, b]) => [k, b.quaternion.clone()]))
      const paso = (w) => {
        for (const [o, q] of yo.movidos) o.quaternion.copy(q)
        yo.movidos.clear()
        cadera.updateMatrixWorld(true)
        yo.cabezaDelRato(G, w)
        for (const i of [0, 1]) if (G.sitios[i]) yo.brazoDelPorte(i, w, G.sitios[i])
      }
      yo.time = G.t0 + G.dur / 4
      if (!libres) {
        // con lo que lleva: la mano se mueve y el objeto (cuelga de ella) no se tumba
        const m = [0, 1].map((i) => bones['mixamorig' + (i ? 'Right' : 'Left') + 'Hand'])
        cadera.updateMatrixWorld(true)
        const antes = m.map((o) => [enCuerpo0(o), o.getWorldQuaternion(new THREE.Quaternion())])
        for (const i of [0, 1]) { const mueve = M.apartarMano(G.lleva, i, 0.3); if (mueve) yo.brazoDelPorte(i, 1, { mueve }) }
        cadera.updateMatrixWorld(true)
        const v = {
          cuantos: yo.gest.length,
          seMueve: Math.max(...m.map((o, i) => enCuerpo0(o).distanceTo(antes[i][0]))),
          derecho: Math.max(...m.map((o, i) => o.getWorldQuaternion(new THREE.Quaternion()).angleTo(antes[i][1]))),
        }
        for (const [o, q] of yo.movidos) o.quaternion.copy(q)
        yo.movidos.clear()
        cadera.updateMatrixWorld(true)
        out.ratos[nm + ':'] = { ...v, vuelve: Math.max(...Object.entries(bones).map(([k, o]) => o.quaternion.angleTo(reposo[k]))) }
        yo.time = 0
        continue
      }
      // la cabeza, en lo más girado del vaivén
      for (let k = 0; k < 40; k += 1) paso(1)
      const enCuerpo = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(lean.matrixWorld.clone().invert())
      const i = r.main === 'R' ? 1 : 0
      const mano = enCuerpo(bones['mixamorig' + (i ? 'Right' : 'Left') + 'Hand'])
      const frente = new THREE.Vector3(0, 0, 1).transformDirection(bones.mixamorigHead.matrixWorld).transformDirection(lean.matrixWorld.clone().invert())
      const uno = yo.gest.length
      paso(0)
      out.ratos[nm + ':' + libres] = {
        mano: r.main, cuantos: uno, dos: Boolean(G.sitios[0] && G.sitios[1]), alto: mano.y, delante: mano.z, lado: mano.x * (i ? -1 : 1), giroCabeza: frente.x, abajo: -frente.y,
        vuelve: Math.max(...Object.entries(bones).map(([k, o]) => o.quaternion.angleTo(reposo[k]))),
      }
      yo.time = 0
    }
}
// 26/12: la gaita cuelga del cuerpo: la derecha la suelta y hace el gesto entero
out.gaita = {}
for (const nm of Object.keys(M.RATOS)) {
  const g = { gest: [], time: 0, items: { gaita: { target: 1 } }, shared: { clips: {} }, freeSides: () => [], lm: { sitio: (x, i) => ({ x, i }) }, rato: M.Motor.prototype.rato }
  const r = M.Motor.prototype.gesture.call(g, nm)
  out.gaita[nm] = { mano: r.main, suelta: g.gest[0].suelta }
}
out.conLoQueLleva = Object.keys(M.CON_LO_QUE_LLEVA)
out.todos = Object.keys(M.PORTE)
out.distintos = new Set(Object.values(M.PORTE).map((p) => JSON.stringify(p))).size
const t = cuerpo()
const yo = { bones: t.bones, lean: t.lean, movidos: new Map(), porte: [0, 1].map((i) => M.sitioDelPorte('tirante', i, Lm, t.cadera.matrixWorld.clone().invert())) }
const t0 = performance.now()
for (let k = 0; k < 4000; k += 1) M.Motor.prototype.brazoDelPorte.call(yo, k & 1, 1)
out.usPorBrazo = ((performance.now() - t0) / 4000) * 1000
console.log(JSON.stringify(out))
