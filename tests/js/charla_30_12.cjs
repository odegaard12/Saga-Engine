// 30/12/2026 (iPhone: «cuando van a hablar pegan un giro alrededor, hablan y pegan otro giro»): el giro, a la medida de lo que hay que girar, y la vista va
// delante. Con el motor de verdad y un cuello de tres huesos. Lo comprueba tests/test_charla_30_12.py.
'use strict'
const path = require('path')
const THREE = require(path.join(path.resolve(__dirname, '..', '..'), 'frontend', 'node_modules', 'three', 'build', 'three.cjs'))
const { crearEntorno } = require('./entorno_navegador.cjs')
const M = crearEntorno({ externo: (n) => (n === 'three' ? THREE : n.startsWith('three/') ? {} : undefined) }).cargar('src/player/avatares3d/mixamo/motor/motor.ts')
const Motor = Object.values(M).find((x) => typeof x === 'function' && x.prototype?.startTurn)

function giro(grados) {
  const accion = () => ({ reset() {}, setLoop() {}, play() {}, setEffectiveWeight() {}, timeScale: 1 })
  const s = (dur) => ({ dur, acts: { a: accion() } })
  const a = Object.create(Motor.prototype)
  a.time = 0
  a.heading = 0
  const clip = (dur) => new THREE.AnimationClip('giro', dur, [new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, dur], [0, 0, 0, 1, 0, 0, 0, 1])])
  a.shared = { clips: { lo__left_turn: clip(1.667), lo__left_turn_90: clip(0.967) } }
  a.hips = new THREE.Vector3(0, 1, 0)
  a.addSrc = (key) => s(/_90$/.test(key) ? 0.967 : 1.667)
  a.startTurn((grados * Math.PI) / 180)
  return { dur: a.turn.dur, peso: a.turn.k, clip: Object.values(a.turn.s.acts)[0].timeScale }
}

/** Hacia dónde mira la cabeza (grados) tras `s` segundos mirando a `grados`, y tras otros `s` dejando de mirar. */
function vista(grados, s = 2) {
  const lean = new THREE.Group()
  const bones = {}
  let padre = lean
  for (const n of ['Spine2', 'Neck', 'Head']) {
    const b = (bones['mixamorig' + n] = new THREE.Bone())
    b.rotation.set(0.2, 0, 0.05)
    padre.add(b)
    padre = b
  }
  lean.updateMatrixWorld(true)
  const base = Object.fromEntries(Object.entries(bones).map(([k, b]) => [k, b.quaternion.clone()]))
  const a = Object.assign(Object.create(Motor.prototype), { lean, bones, heading: 0, movidos: new Map() })
  const frente = () => {
    const v = new THREE.Vector3(0, 0, 1).applyQuaternion(bones.mixamorigHead.getWorldQuaternion(new THREE.Quaternion()))
    return Math.round((Math.atan2(v.x, v.z) * 180) / Math.PI)
  }
  const antes = frente()
  const pasa = () => {
    for (let t = 0; t < s; t += 0.033) {
      for (const [k, q] of Object.entries(base)) bones[k].quaternion.copy(q)
      a.movidos.clear()
      lean.updateMatrixWorld(true)
      a.ojos(0.033)
    }
    return frente() - antes
  }
  a.mirar((grados * Math.PI) / 180)
  const mirando = pasa()
  a.mirar(null)
  return [mirando, pasa(), a.mirando]
}

process.stdout.write(JSON.stringify({ g30: giro(30), g90: giro(90), g170: giro(170), cerca: vista(25), lejos: vista(160), otroLado: vista(-40) }))
