// 25/12: la coroza y las correas ceden con el cuerpo (Avatar.ceder). Cuerpo de mentira: tronco y un brazo que se levanta.
'use strict'
const path = require('path')
const FRONT = path.resolve(__dirname, '..', '..', 'frontend')
const THREE = require(path.join(FRONT, 'node_modules', 'three'))
const { crearCargador } = require('./cargarTs.cjs')
const vacio = new Proxy(function () {}, { get: (_, k) => (k === '__esModule' ? true : k === Symbol.toPrimitive ? () => 0 : vacio), apply: () => vacio, construct: () => ({}) })
const cargar = crearCargador({ Math, Object, Array, Map, Set, WeakMap, Float32Array, Uint8Array, Uint16Array, Uint32Array, Error }, { externo: (n) => (n === 'three' ? THREE : vacio) })
const { Avatar, quitarLoTapado } = cargar('src/player/avatares3d/mixamo/motor/avatar.ts')

const V = (...a) => new THREE.Vector3(...a)
const lean = new THREE.Object3D()
lean.position.set(3, 0, -2)
lean.rotation.y = 0.8
const tronco = new THREE.Bone(), brazo = new THREE.Bone()
tronco.name = 'mixamorigSpine2'
brazo.name = 'mixamorigLeftArm'
tronco.position.set(0, 1.2, 0)
brazo.position.set(0.2, 0.2, 0)
tronco.add(brazo)
lean.add(tronco)
lean.updateMatrixWorld(true)
// La postura de reposo del esqueleto NO es la de medir: el brazo, 40 grados más arriba.
brazo.rotation.z = 0.7
lean.updateMatrixWorld(true)
const esqueleto = new THREE.Skeleton([tronco, brazo])
brazo.rotation.z = 0
lean.updateMatrixWorld(true)
const cuerpo = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
cuerpo.bind(esqueleto, new THREE.Matrix4())
const p = [], j = [], w = []
for (let y = 1; y <= 1.4; y += 0.02) for (const x of [-0.15, 0, 0.12]) (p.push(x, y, 0.1), j.push(0, 0, 0, 0), w.push(1, 0, 0, 0))
for (let x = 0.22; x < 0.5; x += 0.02) (p.push(x, 1.4, 0), j.push(1, 0, 0, 0), w.push(1, 0, 0, 0))
const av = {
  lm: { muestra: { p: Float32Array.from(p), j: Uint16Array.from(j), w: Float32Array.from(w) } },
  meshes: [cuerpo],
  snap: { lean: lean.matrixWorld.clone(), bones: { mixamorigSpine2: tronco.matrixWorld.clone(), mixamorigLeftArm: brazo.matrixWorld.clone() } },
}
const puntos = [V(0, 1.2, 0.11), V(0.45, 1.41, 0)]
const pieza = (piel) => {
  const g = new THREE.BufferGeometry().setFromPoints(puntos)
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from([0, 0, 1, 0, 1, 0]), 3))
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial())
  m.userData.piel = piel
  const raiz = new THREE.Group()
  raiz.add(m)
  Avatar.prototype.ceder.call(av, raiz)
  const s = new THREE.SkinnedMesh(m.geometry, m.material)
  lean.add(s)
  s.updateWorldMatrix(true, false)
  s.bind(esqueleto, cuerpo.bindMatrix)
  return s
}
const donde = (s) => {
  lean.updateMatrixWorld(true)
  esqueleto.update()
  return puntos.map((_, i) => lean.worldToLocal(s.getVertexPosition(i, V()).applyMatrix4(s.matrixWorld)))
}
const capa = pieza('brazos'), correa = pieza('tronco')
const quieta = donde(capa).map((q, i) => q.distanceTo(puntos[i]))
const correaQuieta = donde(correa).map((q, i) => q.distanceTo(puntos[i]))
brazo.rotation.z = 0.9
const alzada = donde(capa), correaAlzada = donde(correa)
const conElBrazo = V(0.25, 0.01, 0).applyAxisAngle(V(0, 0, 1), 0.9).add(V(0.2, 1.4, 0))
// 26/12: del pantalón se quita solo lo que queda entero bajo la camisa. Dos tubos; la camisa baja hasta 1 m, el pantalón sube a 1,1.
const tubo = (key, r, y0, y1) => {
  const g = new THREE.CylinderGeometry(r, r, y1 - y0, 72, 40, true).translate(0, (y0 + y1) / 2, 0)
  return { key, g }
}
const tapado = (rCamisa) => {
  const X = [], Y = [], Z = [], prendas = []
  for (const { key, g } of [tubo('Shirt', rCamisa, 1, 1.5), tubo('Pants', 0.15, 0.1, 1.1)]) {
    const q = g.attributes.position
    prendas.push({ p: { key, mesh: { geometry: g } }, w0: X.length, n: q.count })
    for (let i = 0; i < q.count; i += 1) (X.push(q.getX(i)), Y.push(q.getY(i)), Z.push(q.getZ(i)))
  }
  const cuantos = [0, 1].map(() => quitarLoTapado(prendas, X, Y, Z, new Uint8Array(X.length), { x: 0, z: 0 }))
  const g = prendas[1].p.mesh.geometry
  return { cuantos, masAlto: Math.max(...Array.from(g.index.array, (i) => g.attributes.position.getY(i))), camisa: prendas[0].p.mesh.geometry.index.count / 3 }
}
process.stdout.write(JSON.stringify({
  fuera: tapado(0.16), porDentro: tapado(0.14),
  quieta, correaQuieta, pecho: alzada[0].distanceTo(puntos[0]), hombro: alzada[1].distanceTo(conElBrazo),
  correa: correaAlzada.map((q, i) => q.distanceTo(puntos[i])),
}))
process.exit(0)
