// 22/12/2026: `ponerOjo` (nodosTresD.ts) saca de la matriz única de MapLibre dónde está el ojo, sin mover nada de sitio en pantalla.
'use strict'
const fs = require('fs')
const path = require('path')
const front = path.join(__dirname, '..', '..', 'frontend')
const ts = require(path.join(front, 'node_modules', 'typescript'))
const THREE = require(path.join(front, 'node_modules', 'three', 'build', 'three.cjs'))
const src = fs.readFileSync(path.join(front, 'src', 'player', 'components', 'nodosTresD.ts'), 'utf8')
const ini = src.indexOf('export function ponerOjo(')
const js = ts.transpileModule(src.slice(ini, src.indexOf('export function crearCapaNodosTresD(', ini)).replace('export ', ''), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText
const ponerOjo = new Function('THREE', js + '; return ponerOjo')(THREE)

const salida = []
// escala de Mercator (1 m ~ 3e-8) y las inclinaciones del mapa
for (const grados of [0, 30, 60]) {
  const a = (grados * Math.PI) / 180
  const lejos = 4e-6
  const real = new THREE.PerspectiveCamera(36, 390 / 800, lejos / 100, lejos * 100)
  real.up.set(0, -1, 0)
  real.position.set(0, lejos * Math.sin(a), lejos * Math.cos(a))
  real.lookAt(0, 0, 0)
  real.updateMatrixWorld()
  const junta = new THREE.Matrix4().multiplyMatrices(real.projectionMatrix, real.matrixWorldInverse)
  const ojo = new THREE.Camera()
  ponerOjo(ojo, junta)
  ojo.updateMatrixWorld()
  const p = new THREE.Vector3(3e-7, -5e-7, 6e-8)
  const antes = p.clone().applyMatrix4(junta)
  const despues = p.clone().applyMatrix4(ojo.matrixWorldInverse).applyMatrix4(ojo.projectionMatrix)
  salida.push({ grados, fallo: ojo.position.distanceTo(real.position) / lejos, mueve: antes.distanceTo(despues) })
}
process.stdout.write(JSON.stringify(salida))
