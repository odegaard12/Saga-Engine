/* eslint-disable */
// @ts-nocheck
// GENERADO por frontend/scripts/portar-motor-mixamo.mjs a partir de
// sim/playwright-bench/harness/mixamo4/acc.js. NO se edita a mano: se vuelve a generar.
// Accesorios que NO se agarran con la mano (cabeza, espalda, pies), procedurales: geometria de three.js, cero descargas.
// Los objetos de mano (bordon, paraguas, cesta, gaita) ya no estan aqui: se autoran en Blender (blender/author.py) y viajan en hold_<Ch>.glb.
// Todo en coordenadas "lean" (metros, +Y arriba, +Z delante, +X = izquierda del personaje).
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { GORRA, GORRO_LANA } from './gorros'
export const V3 = THREE.Vector3, Q4 = THREE.Quaternion, M4 = THREE.Matrix4, V2 = THREE.Vector2

// ---------------- texturas ----------------
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
function tex(w, h, fn, rep = [1, 1], srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t }
export const T = {
  wood(base = '#7a5530', seed = 1, rep = [1, 3]) { return tex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const R = rng(seed)
    for (let i = 0; i < 240; i++) { const x = R() * w; g.strokeStyle = R() < .5 ? `rgba(30,15,5,${.05 + R() * .13})` : `rgba(255,230,190,${.03 + R() * .07})`; g.lineWidth = .6 + R() * 2; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + R() * 10 - 5, h * .33, x + R() * 10 - 5, h * .66, x + R() * 8 - 4, h); g.stroke() }
    for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(40,20,8,.22)'; g.beginPath(); g.ellipse(R() * w, R() * h, 2 + R() * 3, 6 + R() * 9, 0, 0, 7); g.fill() } }, rep) },
  cloth(base, seed = 2, rep = [2, 2]) { return tex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const R = rng(seed)
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(0,0,0,${.05 + R() * .05})`; g.fillRect(0, y, w, 1) }
    for (let x = 0; x < w; x += 2) { g.fillStyle = `rgba(255,255,255,${.03 + R() * .05})`; g.fillRect(x, 0, 1, h) }
    for (let i = 0; i < 3500; i++) { g.fillStyle = R() < .5 ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.07)'; g.fillRect(R() * w, R() * h, 1, 1) } }, rep) },
  leather(base, seed = 3, rep = [2, 2]) { return tex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const R = rng(seed)
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${R() < .5 ? '0,0,0' : '255,235,200'},${.03 + R() * .06})`; g.beginPath(); g.ellipse(R() * w, R() * h, 3 + R() * 10, 2 + R() * 7, R() * 3, 0, 7); g.fill() }
    for (let i = 0; i < 5000; i++) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(R() * w, R() * h, 1, 1) } }, rep) },
  wool(base, seed = 4, rep = [3, 3]) { return tex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const R = rng(seed)
    for (let i = 0; i < 9000; i++) { g.fillStyle = R() < .5 ? 'rgba(0,0,0,.10)' : 'rgba(255,255,255,.09)'; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1) } }, rep) },
  shell() { return tex(256, 128, (g, w, h) => { const n = 9; for (let i = 0; i < n * 2; i++) { g.fillStyle = i % 2 ? '#d9c7a1' : '#f1e6cc'; g.fillRect(i * w / (n * 2), 0, w / (n * 2) + 1, h) }
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(120,80,40,.55)'); gr.addColorStop(.35, 'rgba(120,80,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h)
    g.globalAlpha = .2; for (let y = 8; y < h; y += 12) { g.fillStyle = '#6a4a28'; g.fillRect(0, y, w, 1.5) } g.globalAlpha = 1 }) },
}
export const mat = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .75, metalness: 0 }, o))
export const tmat = (map, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ map, roughness: .85, metalness: 0 }, o))

// ---------------- geometria ----------------
const M = (geo, m, pos = [0, 0, 0], rot = [0, 0, 0]) => { const o = new THREE.Mesh(geo, m); o.position.set(...pos); o.rotation.set(...rot); o.castShadow = true; return o }
const smoothLathe = (pts, n = 48, seg = 40) => { const c = new THREE.SplineCurve(pts.map(p => new V2(p[0], p[1]))); const g = new THREE.LatheGeometry(c.getPoints(n), seg); g.computeVertexNormals(); return g }
const polyLathe = (pts, seg = 40) => { const g = new THREE.LatheGeometry(pts.map(p => new V2(p[0], p[1])), seg); g.computeVertexNormals(); return g }
function tubeTaper(pts, N, radial, rFn, closed = false) { const curve = new THREE.CatmullRomCurve3(pts.map(p => new V3(...p)), closed); const geo = new THREE.TubeGeometry(curve, N, 1, radial, closed); const pos = geo.attributes.position, R = radial + 1, c = new V3(), v = new V3()
  for (let i = 0; i < pos.count; i++) { const ring = Math.floor(i / R), t = ring / N; curve.getPointAt(t, c); v.fromBufferAttribute(pos, i); v.sub(c).multiplyScalar(rFn(t)).add(c); pos.setXYZ(i, v.x, v.y, v.z) }
  geo.computeVertexNormals(); return geo }
const tubeG = (pts, r, N = 32, radial = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(...p))), N, r, radial)
function ribbon(pts, nrm, w, th, ring = 8) { const n = pts.length, pos = [], idx = []
  for (let i = 0; i < n; i++) { const t = pts[Math.min(i + 1, n - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize(); const nn = nrm[i].clone(); nn.addScaledVector(t, -nn.dot(t)).normalize(); const b = new V3().crossVectors(t, nn).normalize()
    for (let k = 0; k < ring; k++) { const a = k / ring * Math.PI * 2; pos.push(...pts[i].clone().addScaledVector(b, Math.cos(a) * w / 2).addScaledVector(nn, Math.sin(a) * th / 2).toArray()) } }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < ring; k++) { const a = i * ring + k, b = i * ring + (k + 1) % ring, c = (i + 1) * ring + k, d = (i + 1) * ring + (k + 1) % ring; idx.push(a, c, b, b, c, d) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g }
const resample = (pts, nrm, n) => { const c = new THREE.CatmullRomCurve3(pts), out = c.getPoints(n), nn = []; for (let i = 0; i <= n; i++) { const f = i / n * (nrm.length - 1), a = Math.floor(f), b = Math.min(a + 1, nrm.length - 1); nn.push(nrm[a].clone().lerp(nrm[b], f - a).normalize()) } return [out, nn] }

// concha de vieira: bisagra en y=0, abanico hacia +y, bombeada hacia +z
export function scallop(R = .06, span = 2.35, mats = null) { const Na = 56, Nr = 16, pos = [], uv = [], idx = [], ribs = 9
  for (let j = 0; j <= Nr; j++) for (let i = 0; i <= Na; i++) { const f = i / Na, a = (f - .5) * span, rr = R * j / Nr * (1 - .03 * (1 - Math.abs(Math.cos(a * ribs / span * Math.PI * .98)))), s = j / Nr
    pos.push(Math.sin(a) * rr, Math.cos(a) * rr, .014 * R / .06 * Math.pow(s, 1.5) + .0035 * R / .06 * Math.cos(f * ribs * Math.PI * 2) * s); uv.push(f, s) }
  for (let j = 0; j < Nr; j++) for (let i = 0; i < Na; i++) { const a = j * (Na + 1) + i, b = a + 1, c = a + Na + 1, d = c + 1; idx.push(a, b, c, b, d, c) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
  const grp = new THREE.Group(); const m = M(g, tmat(T.shell(), { roughness: .45, side: THREE.DoubleSide, metalness: .05 })); grp.add(m)
  for (const s of [-1, 1]) { const ear = M(new THREE.CylinderGeometry(R * .22, R * .26, R * .035, 3), mat(0xe6d7b4, { roughness: .5 }), [s * R * .26, R * .045, .002], [Math.PI / 2, 0, s * .2]); ear.scale.set(1, 1, .5); grp.add(ear) }
  return grp }

// ---------------- descripcion de accesorios ----------------
// build(Lm, o) -> { g | parts:[{g,bone}], hide:[...] }
export const ITEMS = {}
const def = (n, d) => { ITEMS[n] = d }
const blanda = (m, con = 'brazos') => { m.userData.piel = con; return m }   // cede con el cuerpo (ver `ceder` en avatar.js); 'tronco': las correas, que pasan bajo el brazo sin seguirlo
const brass = () => mat(0xc29a3c, { metalness: .8, roughness: .32 })

// ---- mochila ----
// ---- ajuste a la espalda y tirantes (10/12/2026: «las tiras no se ajustan a la ropa, muy separado todo») ----
// El plano de la mochila sigue la inclinacion REAL de la espalda (arriba y abajo por separado: con la chaqueta el
// torso se inclina y una caja vertical quedaba despegada abajo) y toca la ropa (4 mm), no a 1,4 cm.
function asentar(Lm, w, h, yC, holgura = .004) {
  const b = (y0, y1) => Lm.backZ(-w / 2, w / 2, y0, y1), zT = b(yC + h * .2, yC + h / 2), zB = b(yC - h / 2, yC - h * .2), zM = b(yC - h * .1, yC + h * .1)
  const tilt = Math.max(-.35, Math.min(.35, Math.atan2(zT - zB, h * .7)))
  return { yC, tilt, z0: Math.min((zT + zB) / 2, zM) - holgura }
}
// La caja se construye con su cara trasera en z0 y se gira alrededor de ese punto hasta la inclinacion de la espalda.
function inclinar(g, A) { const P = new THREE.Group(); P.position.set(0, A.yC, A.z0); P.rotation.x = A.tilt; g.position.set(0, -A.yC, -A.z0); P.add(g); return P }
// 11/12/2026: el plano sigue apoyandose en el punto mas sobresaliente (omoplatos / zona lumbar) y arriba y abajo quedaban a
// 2-3 cm de la espalda. `pegar` curva la mochila ya montada: mide la espalda cada ~4 cm de altura y desplaza cada vertice en z
// hasta quedar a `holgura` de ella (como un panel de espalda acolchado que se amolda), sin hundirse en el cuerpo.
// Devuelve la z de la cara de atras a cada altura (los tirantes terminan ahi).
function pegar(Lm, G, A, w, h, yC, holgura = .004) {
  const N = 10, y0 = yC - h / 2, tn = Math.tan(A.tilt), plano = y => A.z0 + tn * (y - A.yC), dz = []
  for (let i = 0; i <= N; i++) { const y = y0 + h * i / N, b = Lm.backZ(-w / 2, w / 2, y - .03, y + .03) - holgura
    dz.push(Math.max(-.004, Math.min(.06, b - plano(y)))) }
  const at = y => { const t = Math.max(0, Math.min(N, (y - y0) / h * N)), i = Math.min(N - 1, Math.floor(t)); return dz[i] + (dz[i + 1] - dz[i]) * (t - i) }
  G.updateMatrixWorld(true)
  const ms = []; G.traverse(o => { if (o.isMesh) ms.push(o) })
  const v = new V3()
  for (const m of ms) { const geo = m.geometry.clone(); geo.applyMatrix4(m.matrixWorld); const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); p.setZ(i, v.z + at(v.y)) }
    p.needsUpdate = true; geo.computeBoundingSphere(); geo.computeBoundingBox()
    m.geometry = geo; m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1); m.removeFromParent(); G.add(m) }
  for (const c of [...G.children]) if (!c.isMesh) G.remove(c)
  return y => plano(y) + at(y)
}
// Tirantes: por la espalda, sobre el hombro, por el pecho y de vuelta bajo el sobaco a la esquina de abajo de la mochila,
// siempre a pocos mm de la ropa (antes se abrian 5 cm hacia fuera bajo el brazo y colgaban separados del cuerpo).
function tirantes(Lm, G, mt, hebilla, o) {
  for (const s of [-1, 1]) { const sx = s * Math.min(.105, Lm.shW * .55), pts = [], nrm = []
    const yS = Lm.topY(sx - .025, sx + .025, -.04, .04, Lm.c.y, Lm.neck.y + .01) + .012
    for (let y = o.yTop; y < yS; y += .03) { pts.push(new V3(sx, y, Lm.backZ(sx - .03, sx + .03, y - .02, y + .02) - .006)); nrm.push(new V3(0, 0, -1)) }
    if (!pts.length) continue
    const zb = pts[pts.length - 1].z, zf = Lm.frontZ(sx - .03, sx + .03, yS - .08, yS - .02)
    for (let z = zb + .02; z < zf; z += .025) { pts.push(new V3(sx, Lm.topY(sx - .025, sx + .025, z - .02, z + .02, Lm.c.y, Lm.neck.y + .01) + .008, z)); nrm.push(new V3(0, 1, 0)) }
    const yb = pts[pts.length - 1].y; for (let y = yb - .03; y > Lm.c.y - .13; y -= .03) { pts.push(new V3(sx, y, Lm.frontZ(sx - .03, sx + .03, y - .02, y + .02) + .006)); nrm.push(new V3(0, 0, 1)) }
    // 25/12: el relieve de la ropa, punto a punto, dejaba la correa ondulada: se alisa (nunca por dentro de la ropa mas de 1 mm)
    for (let v = 0; v < 6; v++) { const q = pts.map(a => a.clone()); for (let i = 1; i < pts.length - 1; i++) { const m = q[i - 1].clone().add(q[i + 1]).multiplyScalar(.5).sub(q[i]).multiplyScalar(.6); const fuera = m.dot(nrm[i]); if (fuera < 0) m.addScaledVector(nrm[i], -fuera * .75); pts[i].add(m) } }
    // y arranca de la propia mochila: con capucha quedaba cortada en el aire
    if (o.zIni !== undefined) { pts.unshift(new V3(sx, o.yTop - .01, o.zIni)); nrm.unshift(new V3(0, 0, -1)) }
    // por debajo del brazo, siguiendo el contorno de ese cuerpo (en linea recta se metia en la ropa y acababa en punta)
    const ye = pts[pts.length - 1], C = Lm.contorno(ye.y - .11, ye.y + .01), a0 = Math.atan2(ye.x - C.cx, ye.z - C.cz)
    for (let i = 1; i <= 7; i++) { const a = a0 + (s * 1.95 - a0) * i / 7, R = C.r(a) + .007; pts.push(new V3(C.cx + Math.sin(a) * R, ye.y - .1 * i / 7, C.cz + Math.cos(a) * R)); nrm.push(new V3(Math.sin(a), 0, Math.cos(a))) }
    pts.push(new V3(s * o.xFin, o.yFin, o.zFin)); nrm.push(new V3(s, 0, -.3))
    const [rp, rn] = resample(pts, nrm, 70); G.add(blanda(M(ribbon(rp, rn, o.ancho || .044, o.grueso || .014, 8), mt), 'tronco'))
    if (hebilla) G.add(M(new RoundedBoxGeometry(.03, .022, .02, 2, .004), hebilla, rp[10].clone().add(new V3(0, 0, -.004)))) } }
function mochilaBuild(Lm, o = {}) { const G = new THREE.Group(), g = new THREE.Group(), k = Lm.k, w = .30 * k, h = .42 * k, d = .17 * k, yC = Lm.c.y - .045
  const A = asentar(Lm, w, h, yC), z0 = A.z0, zc = z0 - d / 2
  // o.cuero: cuerpo de cuero (zurron); o.piel: solapa y rollo de piel de oveja; las hebillas, de hueso en vez de latón.
  const cv = o.cuero ? tmat(T.leather(o.col, 61, [2, 2.5]), { roughness: .8 }) : tmat(T.cloth(o.col || '#7a6a3e', 61, [2, 2.5]), { roughness: .95 }), cd = tmat(T.leather(o.dark || '#4a3622', 62, [2, 2]), { roughness: .9 })
  const pf = o.piel ? tmat(T.wool(o.piel, 64, [3, 3]), { roughness: 1 }) : cd, hebilla = () => o.cuero ? mat(0xd9ceb2, { roughness: .6 }) : brass()
  // cuerpo: mas ancho abajo que arriba (cuerpo + panel de espalda acolchado) y no una caja
  g.add(M(new RoundedBoxGeometry(w, h, d, 5, .05), cv, [0, yC, zc]))
  g.add(M(new RoundedBoxGeometry(w * .94, h * .96, d * .5, 5, .05), cd, [0, yC, z0 + d * .02]))
  const flap = M(new RoundedBoxGeometry(w * 1.03, h * .36, d * 1.12, 5, .05), pf, [0, yC + h / 2 - h * .15, zc - .003]); flap.rotation.x = .05; g.add(flap)
  g.add(M(new RoundedBoxGeometry(w * .72, h * .4, d * .42, 4, .03), cv, [0, yC - h * .13, zc - d / 2 - .03]))
  g.add(M(new RoundedBoxGeometry(w * .72, h * .12, d * .44, 3, .02), cd, [0, yC - h * .13 + h * .13, zc - d / 2 - .03]))
  // bolsillos laterales para la botella, con su cincha elastica
  for (const s of [-1, 1]) { g.add(M(new RoundedBoxGeometry(.06 * k, h * .46, d * .72, 4, .022), cv, [s * (w / 2 + .012 * k), yC - h * .2, zc + d * .06])); g.add(M(new RoundedBoxGeometry(.064 * k, .012, d * .76, 2, .004), cd, [s * (w / 2 + .012 * k), yC - h * .2 + h * .2, zc + d * .06])) }
  for (const s of [-1, 1]) { g.add(M(new RoundedBoxGeometry(.025, .09, .012, 2, .004), cd, [s * w * .24, yC + h * .1, zc - d / 2 - .066])); g.add(M(new RoundedBoxGeometry(.02, .016, .014, 2, .003), hebilla(), [s * w * .24, yC + h * .02, zc - d / 2 - .07])) }
  const roll = o.roll || '#7d8a5a'; g.add(M(new THREE.CylinderGeometry(.062 * k, .062 * k, w * 1.1, 24), o.piel ? pf : tmat(T.cloth(roll, 63, [3, 1]), { roughness: .95 }), [0, yC + h / 2 + .052 * k, zc], [0, 0, Math.PI / 2]))
  for (const s of [-1, 1]) { g.add(M(new THREE.CylinderGeometry(.0635 * k, .0635 * k, .03, 24), cd, [s * w * .38, yC + h / 2 + .052 * k, zc], [0, 0, Math.PI / 2])) }
  if (o.mat) g.add(M(new THREE.CylinderGeometry(.052 * k, .052 * k, w * .98, 20), mat(0xd9c694, { roughness: .8 }), [0, yC - h / 2 - .045 * k, zc], [0, 0, Math.PI / 2]))
  if (o.vieira) { const sc = scallop(.05); sc.position.set(0, yC - h * .26, zc - d / 2 - .085); sc.rotation.set(0, 0, 0); g.add(sc); g.add(M(tubeG([[0, yC - h * .26 + .002, zc - d / 2 - .078], [0, yC - h * .26 + .09, zc - d / 2 - .06], [0, yC - h * .13 + .06, zc - d / 2 - .04]], .0028, 10, 5), mat(0x8a2a22))) }
  G.add(inclinar(g, A)); const zP = pegar(Lm, G, A, w, h, yC)
  if (!o.thumb) { const yF = yC - h * .42; tirantes(Lm, G, cd, hebilla(), { yTop: yC + h / 2 - .04, zIni: zP(yC + h / 2 - .05) + .004, xFin: w * .44, yFin: yF, zFin: zP(yF) + .004 }) }
  return { g: G } }
def('mochila', { label: 'Mochila', slot: 'espalda', occ: [], mount: 'bone', bone: 'Spine2', note: 'espalda', cam: Lm => ({ t: new V3(0, Lm.c.y - .02, -.2), d: 1.5, az: Math.PI - .5, el: .1, fov: 28 }), build: (Lm, o = {}) => mochilaBuild(Lm, Object.assign({ mat: false }, o)) })
def('mochilaP', { label: 'Mochila de peregrino', slot: 'espalda', occ: [], mount: 'bone', bone: 'Spine2', note: 'espalda', cam: Lm => ({ t: new V3(0, Lm.c.y - .02, -.2), d: 1.5, az: Math.PI + .5, el: .1, fov: 28 }),
  build: (Lm, o = {}) => mochilaBuild(Lm, Object.assign({ col: '#3d5a3a', dark: '#2e2a22', roll: '#c9702a', mat: true, vieira: true }, o)) })
// Escudo vikingo (19/10/2026; el id sigue siendo `mochila_vikinga` para no perder lo guardado ni lo ganado). Antes era
// un zurron: la misma mochila con otros colores («es una mochila», el organizador). Ahora un escudo redondo de tablas pintado
// en gajos (rojo teja y crema), con canto de cuero y umbo de hierro, colgado a la espalda: la romería.
function escudoBuild(Lm, o = {}) { const G = new THREE.Group(), g = new THREE.Group(), k = Lm.k, R = .25 * k, th = .022, yC = Lm.c.y - .06
  const A = asentar(Lm, R * 1.2, R, yC, .004), z0 = A.z0 - th / 2
  const cara = tmat(tex(512, 512, (c, w, h) => { const cx = w / 2, cols = [o.col || '#a8402b', o.col2 || '#ece0c4']
    c.fillStyle = cols[1]; c.fillRect(0, 0, w, h)
    for (let i = 0; i < 8; i++) { c.fillStyle = cols[i % 2]; c.beginPath(); c.moveTo(cx, cx); c.arc(cx, cx, cx, i * Math.PI / 4 + .2, (i + 1) * Math.PI / 4 + .2); c.closePath(); c.fill() }
    c.strokeStyle = 'rgba(40,20,8,.32)'; c.lineWidth = 2.5; for (let x = 36; x < w; x += 62) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke() }
    const Rn = rng(91); for (let i = 0; i < 3200; i++) { c.fillStyle = Rn() < .5 ? 'rgba(0,0,0,.09)' : 'rgba(255,255,255,.06)'; c.fillRect(Rn() * w, Rn() * h, 2, 2) } }), { roughness: .8 })
  const canto = tmat(T.leather('#4a3622', 92, [8, 1]), { roughness: .85 }), hierro = mat(0x7d8288, { metalness: .85, roughness: .38 })
  g.add(M(new THREE.CylinderGeometry(R, R, th, 64, 1), [canto, cara, cara], [0, yC, z0], [Math.PI / 2, 0, 0]))
  g.add(M(new THREE.TorusGeometry(R, .011, 8, 72), canto, [0, yC, z0]))
  g.add(M(new THREE.SphereGeometry(.052 * k, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), hierro, [0, yC, z0 - th / 2], [-Math.PI / 2, 0, 0]))
  g.add(M(new THREE.TorusGeometry(.052 * k, .006, 6, 32), hierro, [0, yC, z0 - th / 2]))
  // 19/10: la correa de cuero por el hombro derecho (como las de la mochila): sin ella, de lado parecia flotar.
  // 10/12: antes acababa en el aire a media altura del pecho; ahora cruza el pecho en diagonal, pasa bajo el brazo
  // contrario y vuelve al canto de abajo del escudo, pegada a la ropa.
  if (!o.thumb) { const sx = Math.min(.1, Lm.shW * .52), pts = [], nrm = [], yTop = yC + R * .55, yS = Lm.topY(sx - .025, sx + .025, -.04, .04, Lm.c.y, Lm.neck.y + .01) + .012
    for (let y = yTop; y < yS; y += .03) { pts.push(new V3(sx, y, Lm.backZ(sx - .03, sx + .03, y - .02, y + .02) - .006)); nrm.push(new V3(0, 0, -1)) }
    if (pts.length) { const zb = pts[pts.length - 1].z, zf = Lm.frontZ(sx - .03, sx + .03, yS - .08, yS - .02)
      for (let z = zb + .02; z < zf; z += .025) { pts.push(new V3(sx, Lm.topY(sx - .025, sx + .025, z - .02, z + .02, Lm.c.y, Lm.neck.y + .01) + .008, z)); nrm.push(new V3(0, 1, 0)) }
      const yb = pts[pts.length - 1].y; let xl = sx, yl = yb
      for (let y = yb - .03; y > Lm.c.y - .12; y -= .03) { const x = sx - (yb - y) * 1.1; xl = x; yl = y; pts.push(new V3(x, y, Lm.frontZ(x - .03, x + .03, y - .02, y + .02) + .006)); nrm.push(new V3(0, 0, 1)) }
      // 11/12: del pecho el cordel RODEA el costado contrario siguiendo el contorno del tronco (a esa altura) hasta la espalda y
      // sube al canto del escudo. Antes cortaba por dentro del cuerpo y hacia un pico. La correa va en G (sin la inclinacion
      // del escudo: sus puntos ya estan en el marco del cuerpo); el ultimo punto, en el canto, si se lleva a ese marco.
      const E = Lm.contorno(yl - .04, yl + .02), s = -Math.sign(sx), t0 = Math.atan2(xl - E.cx, pts[pts.length - 1].z - E.cz), tFin = s * Math.PI * .62
      for (let k = 1; k <= 9; k++) { const tt = t0 + (tFin - t0) * k / 9, r = E.r(tt) + .008; pts.push(new V3(E.cx + r * Math.sin(tt), yl - .045 * k / 9, E.cz + r * Math.cos(tt))); nrm.push(new V3(Math.sin(tt), 0, Math.cos(tt))) }
      const piv = new V3(0, yC, z0), fin = new V3(s * R * .8, yC - R * .1, z0 + .006).sub(piv).applyAxisAngle(new V3(1, 0, 0), A.tilt).add(piv)
      pts.push(fin); nrm.push(new V3(s, 0, -.3))
      const [rp, rn] = resample(pts, nrm, 70); G.add(blanda(M(ribbon(rp, rn, .034, .008, 8), canto), 'tronco')) } }
  G.add(inclinar(g, A))
  return { g: G } }
def('mochila_vikinga', { label: 'Escudo vikingo', slot: 'espalda', occ: [], mount: 'bone', bone: 'Spine2', note: 'espalda', cam: Lm => ({ t: new V3(0, Lm.c.y - .06, -.2), d: 1.5, az: Math.PI - .5, el: .1, fov: 28 }),
  build: (Lm, o = {}) => escudoBuild(Lm, o) })


// ---- piezas modeladas en Blender (gorros.js): una geometria por grupo (copa, visera...), hecha una vez ----
const _blender = {}
function piezaBlender(nombre, D) {
  if (_blender[nombre]) return _blender[nombre]
  const out = {}
  for (const [ini, n, g] of D.grupos) {
    const usados = new Map(), pos = [], nrm = [], uv = [], idx = []
    const vert = (v) => { let m = usados.get(v)
      if (m === undefined) { m = usados.size; usados.set(v, m); pos.push(D.pos[v * 3], D.pos[v * 3 + 1], D.pos[v * 3 + 2]); nrm.push(D.nrm[v * 3], D.nrm[v * 3 + 1], D.nrm[v * 3 + 2]); uv.push(D.uv[v * 2], D.uv[v * 2 + 1]) }
      return m }
    // Al pasar de Blender (Z arriba) a three.js se cambian Y y Z: es un espejo y los triangulos quedan del reves (se veia
    // la cara de dentro). Se invierte el orden de cada uno.
    for (let k = ini; k < ini + n; k += 3) idx.push(vert(D.idx[k]), vert(D.idx[k + 2]), vert(D.idx[k + 1]))
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx)
    out[g] = geo }
  return (_blender[nombre] = out) }
// tela de la copa: las costuras de los seis paneles con su pespunte y un ojal en cada panel (u = vuelta, v = altura)
function texGorra(base) { return tex(512, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const R = rng(154)
  for (let i = 0; i < 9000; i++) { g.fillStyle = R() < .5 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.05)'; g.fillRect(R() * w, R() * h, 1, 1) }
  for (let k = 0; k < 6; k++) { const x = (1 / 12 + k / 6) * w
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x - 1.5, 0, 3, h)
    g.fillStyle = 'rgba(255,255,255,.28)'; for (let y = 4; y < h; y += 7) { g.fillRect(x - 7, y, 1.5, 3.5); g.fillRect(x + 6, y, 1.5, 3.5) }
    const xo = (k / 6) * w, yo = h * .32; g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(xo, yo, 4, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1.5; g.beginPath(); g.arc(xo, yo, 5.5, 0, 7); g.stroke() }
  g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h - 6, w, 6) }, [1, 1]) }
// visera: el pespunte en arcos paralelos al borde
function texVisera(base) { return tex(256, 128, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const R = rng(155)
  for (let i = 0; i < 4000; i++) { g.fillStyle = R() < .5 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.05)'; g.fillRect(R() * w, R() * h, 1, 1) }
  g.fillStyle = 'rgba(255,255,255,.3)'; for (const f of [.3, .48, .66, .84]) for (let x = 2; x < w; x += 6) g.fillRect(x, h * (1 - f), 3.5, 1.3) }, [1, 1]) }

// ---------------- tocados: encajados en la cabeza de CADA personaje ----------------
// Un tocado se construye en su propio marco (origen en el centro de su borde, +Y arriba, +Z delante) y se coloca con
// `ajusteCabeza`: mide la piel de la cabeza de ese personaje y da el elipsoide mas pequeno que la envuelve por encima
// del borde. Asi la cabeza no atraviesa el tocado en ningun personaje, y el pelo que quedaria dentro se recorta por
// shader (`recorte`, ver look.js): ni el pelo ni la cabeza asoman a traves del casco, la boina o el sombrero.
const _e = new THREE.Euler(), _q = new Q4(), _p = new V3()
/**
 * Encaje de un tocado: borde a `caida` m por debajo de la coronilla (piel), inclinado `tx` (cabeceo) y `tz` (ladeo).
 * Devuelve el marco { pos, rot } y los semiejes { a (x), h (alto), c (z) } del elipsoide que envuelve la cabeza
 * por encima del borde, con `margen` de holgura.
 */
export function ajusteCabeza(Lm, caida = .085, margen = .012, tx = 0, tz = 0, pelo = 0) {
  // 28/12: el craneo de cada uno sale de su CARA (ojos, frente y sienes). Lo que lo sobrepasa es peinado esculpido (la cresta de
  // Ch26, el afro de Ch08): bajo el tocado se aplasta a un cuarto, aqui para medir y en look.js (APRIETA_CABEZA) al pintar.
  let P = (Lm.headPts || new Float32Array(0)).slice(), cx = 0, cz = Lm.headZ; const alto0 = Lm.ojosY + .126, menos = (d, r) => Math.sign(d) * Math.min(Math.abs(d), r + Math.max(0, Math.abs(d) - r) * .25)
  { let a = 9, b = -9, f = -9; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > Lm.ojosY && P[i + 1] < Lm.ojosY + .03) { a = Math.min(a, P[i]); b = Math.max(b, P[i]); f = Math.max(f, P[i + 2]) }
    if (a < b) { cx = (a + b) / 2; cz = f - .1 } }
  for (let i = 0; i < P.length; i += 3) { P[i] = cx + menos(P[i] - cx, .08); P[i + 2] = cz + menos(P[i + 2] - cz, .1); P[i + 1] = Math.min(P[i + 1], alto0 + Math.max(0, P[i + 1] - alto0) * .25) }
  const top = alto0 + Math.max(0, Lm.topB - alto0) * .25, y0 = top - caida
  // 19/10: con `pelo` (0-1) tambien cuenta el volumen del pelo, aplastado hacia el centro de la cabeza a esa fraccion
  // (como bajo una gorra de verdad): el pelo corto no cambia nada; el afro o la melena agrandan el tocado.
  if (pelo > 0 && Lm.hairPts && Lm.hairPts.length) { const H = Lm.hairPts, cy = top - .1, Q = new Float32Array(P.length + H.length); Q.set(P)
    for (let i = 0; i < H.length; i += 3) { Q[P.length + i] = cx + (H[i] - cx) * pelo; Q[P.length + i + 1] = cy + (H[i + 1] - cy) * pelo; Q[P.length + i + 2] = cz + (H[i + 2] - cz) * pelo }
    P = Q }
  _q.setFromEuler(_e.set(tx, 0, tz)).invert()
  let minx = 9, maxx = -9, minz = 9, maxz = -9
  for (let i = 0; i < P.length; i += 3) { const y = P[i + 1]; if (y < y0 || y > y0 + .05) continue; const x = P[i], z = P[i + 2]
    if (x < minx) minx = x; if (x > maxx) maxx = x; if (z < minz) minz = z; if (z > maxz) maxz = z }
  if (minx > maxx) { minx = -Lm.headRb; maxx = Lm.headRb; minz = Lm.headZ - Lm.headRb * 1.15; maxz = Lm.headZ + Lm.headRb * 1.15 }
  const pos = new V3((minx + maxx) / 2, y0, (minz + maxz) / 2)
  const a = (maxx - minx) / 2, c = (maxz - minz) / 2, h = Math.max(.04, caida)
  // 27/12: lo que falte para envolver la cabeza se da primero en ALTO (hasta un 25 %) y solo el resto en ancho: creciendo
  // igual por todos lados, el borde quedaba separado de la frente como un plato. 28/12: y como mucho un 6 %: lo que siga fuera es peinado y se aprieta.
  let s = 1, alto = h
  for (; s < 1.06; s += .01) { alto = h
    for (let i = 0; i < P.length; i += 3) { _p.set(P[i], P[i + 1], P[i + 2]).sub(pos).applyQuaternion(_q); if (_p.y < .008) continue
      const q = (_p.x / (a * s)) ** 2 + (_p.z / (c * s)) ** 2; alto = Math.max(alto, q < 1 ? _p.y / Math.sqrt(1 - q) : 9) }
    if (alto <= h * 1.25) break }
  alto = Math.min(alto, h * 1.25)
  return { pos, rot: new THREE.Euler(tx, 0, tz), a: a * s + margen, h: alto + margen, c: c * s + margen }
}
// coloca el grupo del tocado y deja dicho que pelo se recorta (todo lo que quede por encima del borde y dentro de `k` veces su contorno)
// 19/10: el contorno del recorte, como poco 2,6 veces la cabeza: con 1,5-1,9 el pelo voluminoso (los rizos de Ch26)
// sobresalia por encima de panuelo y gorra. Lo que queda por debajo del borde no se toca (ver la franja de delante en look.js).
const tocado = (F, hg, k = 1.7, y = 0) => { hg.position.copy(F.pos); hg.rotation.copy(F.rot); const g = new THREE.Group(); g.add(hg); const kk = Math.max(k, 2.6); return { g, recorte: { pos: F.pos.clone(), rot: F.rot.clone(), h: F.h, r: new V3(F.a * kk, y, F.c * kk) } } }
// aro eliptico (cinta, borde) en el plano del tocado
const aroG = (a, c, y, r, radial = 8, N = 72) => { const pts = []; for (let i = 0; i < N; i++) { const t = i / N * Math.PI * 2; pts.push(new V3(Math.sin(t) * a, y, Math.cos(t) * c)) } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), N * 2, r, radial, true) }
// cupula: perfil de revolucion de radio unidad escalado a (a, alto, c)
const cupula = (perfil, m, a, h, c, seg = 56) => { const o = M(smoothLathe(perfil, 48, seg), m); o.scale.set(a, h, c); o.material.side = THREE.DoubleSide; return o }
// superficie en rejilla f(u, v) -> V3 (alas, solapas, capas)
function rejilla(nu, nv, f) { const pos = [], uv = [], idx = []
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); pos.push(p.x, p.y, p.z); uv.push(i / nu, j / nv) }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g }
const camCabeza = (dy = -.04, d = .95, el = .12) => Lm => ({ t: new V3(0, Lm.top + dy, Lm.headZ), d, az: .55, el, fov: 28 })

// ---- casco vikingo ----
def('casco', { label: 'Casco vikingo', slot: 'cabeza', occ: [], mount: 'bone', bone: 'Head', note: 'cabeza', cam: camCabeza(-.05),
  build(Lm, o = {}) { const F = ajusteCabeza(Lm, .085, .014), hg = new THREE.Group(), { a, h, c } = F
    const iron = tmat(T.leather('#8e9198', 71, [2, 2]), { metalness: .55, roughness: .42 }), bronze = mat(0xa8742c, { metalness: .65, roughness: .38 })
    hg.add(cupula([[0, 1.0], [.4, .96], [.75, .74], [.96, .38], [1, 0], [.99, -.07]], iron, a, h, c))
    hg.add(M(aroG(a + .004, c + .004, .002, .0105, 10), bronze))
    const cr = []; for (let i = 0; i <= 24; i++) { const t = i / 24 * Math.PI; cr.push(new V3(0, Math.sin(t) * (h + .004), Math.cos(t) * (c + .004))) } hg.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cr), 48, .0085, 8), bronze))
    for (let i = 0; i < 18; i++) { const t = i / 18 * Math.PI * 2; hg.add(M(new THREE.SphereGeometry(.0055, 8, 6), bronze, [Math.sin(t) * (a + .012), .002, Math.cos(t) * (c + .012)])) }
    // 20/10: SIN nasal. La tira de metal caia sobre la nariz y un ojo en todos los personajes («tienen algo en la cara»).
    for (const s of [-1, 1]) { const x0 = s * a, cp = [[x0 * .98, .012, 0], [x0 + s * .04, .025, .006], [x0 + s * .08, .06, .015], [x0 + s * .1, .115, .03], [x0 + s * .085, .17, .05]]
      hg.add(M(tubeTaper(cp, 36, 12, t => .02 * (1 - .88 * Math.pow(t, 1.2))), tmat(T.wood('#e5d8b8', 73 + s, [1, 3]), { roughness: .5 })))
      hg.add(M(new THREE.CylinderGeometry(.027, .029, .026, 18), bronze, [x0 + s * .016, .014, 0], [0, 0, -s * Math.PI / 2 + s * .12]))
      for (const tt of [.3, .5]) { const p = new THREE.CatmullRomCurve3(cp.map(q => new V3(...q))).getPointAt(tt); hg.add(M(new THREE.TorusGeometry(.0225 * (1 - .88 * Math.pow(tt, 1.2)) * 1.05, .0028, 6, 16), mat(0x3a2a18), p.toArray(), [Math.PI / 2 * .9, 0, s * .2])) } }
    return tocado(F, hg) } })

// ---- boina ----
def('boina', { label: 'Boina', slot: 'cabeza', occ: [], mount: 'bone', bone: 'Head', note: 'cabeza', cam: camCabeza(-.04, .9),
  build(Lm, o = {}) { const F = ajusteCabeza(Lm, .07, .009, .05, -.1), hg = new THREE.Group(), { a, h, c } = F, sy = Math.max(1, (h + .012) / .08)
    const wool = tmat(T.wool(o.col || '#1d2331', 81, [4, 4]), { roughness: 1 })
    const b = M(smoothLathe([[1, 0], [1.08, .004], [1.22, .017], [1.31, .036], [1.25, .056], [.96, .073], [.55, .085], [.2, .089], [0, .09]], 70, 56), wool); b.scale.set(a, sy, c); b.material.side = THREE.DoubleSide; hg.add(b)
    hg.add(M(new THREE.CylinderGeometry(.0065, .008, .024, 10), wool, [0, .09 * sy + .008, 0]))
    hg.add(M(aroG(a * 1.01, c * 1.01, .002, .0045), tmat(T.leather('#2a1a10', 82, [4, 1]))))
    return tocado(F, hg) } })

// ---- sombrero de peregrino ----
def('sombrero', { label: 'Sombrero de peregrino', slot: 'cabeza', occ: [], mount: 'bone', bone: 'Head', note: 'cabeza', cam: camCabeza(-.02, 1.1, .2),
  build(Lm, o = {}) { const F = ajusteCabeza(Lm, .08, .012, .17), hg = new THREE.Group(), { a, h, c } = F, ch = h * 1.12   // 25/12: copa baja y ala ancha (parecia un bombin echado hacia atras)
    const felt = tmat(T.wool(o.col || '#5a4128', 91, [4, 4]), { roughness: 1 })
    hg.add(cupula([[0, 1], [.5, .985], [.85, .9], [.99, .72], [1.02, .3], [1.01, 0], [1.0, -.05]], felt, a, ch, c))
    const ala = M(rejilla(64, 6, (u, v) => { const t = u * Math.PI * 2, r = 1.01 + v * .72, y = .006 * Math.sin(v * Math.PI) + v * v * (-.024 + .016 * Math.pow(Math.max(0, Math.cos(t)), 3) + .006 * Math.sin(t * 3 + 1)); return new V3(Math.sin(t) * a * r, y, Math.cos(t) * c * r) }), felt); ala.material.side = THREE.DoubleSide; hg.add(ala)
    hg.add(M(aroG(a * 1.025, c * 1.025, .022, .006), tmat(T.leather('#2a1a10', 92, [6, 1]))))
    hg.add(M(new RoundedBoxGeometry(.03, .026, .008, 2, .003), brass(), [0, .022, c * 1.03]))
    const sc = scallop(.044); sc.position.set(0, .058, c * 1.02 + .003); sc.rotation.set(-.2, 0, 0); hg.add(sc)
    return tocado(F, hg, 1.9) } })

// ---- monteira (montera gallega: pano negro, solapas vueltas con vivo rojo y borla) ----
const altoSolapa = (u, alto) => alto * Math.pow(Math.max(0, 1 - Math.pow((u - .5) * 2, 2)), .7) + .012
def('monteira', { label: 'Monteira', slot: 'cabeza', occ: [], mount: 'bone', bone: 'Head', note: 'cabeza', cam: camCabeza(-.02, 1.0, .15),
  build(Lm, o = {}) { const F = ajusteCabeza(Lm, .08, .012, .03), hg = new THREE.Group(), { a, h, c } = F
    const pano = tmat(T.wool(o.col || '#16161c', 131, [5, 5]), { roughness: .95 }), rojo = tmat(T.cloth('#b3202a', 132, [6, 1]), { roughness: .8 })
    hg.add(cupula([[0, 1.32], [.3, 1.27], [.66, 1.06], [.92, .64], [1.0, .22], [1.0, 0]], pano, a, h, c))
    // solapas: delantera alta y trasera mas baja, vueltas hacia arriba y algo abiertas
    for (const [fi, alto, ancho] of [[0, .085, 1.05], [Math.PI, .06, 1.25]]) {
      const sol = rejilla(28, 5, (u, v) => { const t = fi + (u - .5) * ancho * 2, k = 1.02 + .18 * v; return new V3(Math.sin(t) * a * k, v * altoSolapa(u, alto), Math.cos(t) * c * k) })
      const m1 = M(sol, pano); m1.material.side = THREE.DoubleSide; hg.add(m1)
      const borde = []; for (let i = 0; i <= 28; i++) { const u = i / 28, t = fi + (u - .5) * ancho * 2; borde.push(new V3(Math.sin(t) * a * 1.2, altoSolapa(u, alto), Math.cos(t) * c * 1.2)) }
      hg.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(borde), 48, .0055, 6), rojo)) }
    hg.add(M(aroG(a * 1.02, c * 1.02, .004, .006), rojo))
    // borla roja en lo alto
    hg.add(M(new THREE.CylinderGeometry(.003, .003, .02, 6), rojo, [0, h * 1.32 + .008, 0]))
    const borla = M(new THREE.SphereGeometry(.017, 14, 10), tmat(T.wool('#c4222c', 133, [2, 2]), { roughness: 1 }), [0, h * 1.32 + .024, 0]); borla.scale.set(1, .85, 1); hg.add(borla)
    return tocado(F, hg) } })

// ---- pano (panuelo de cabeza anudado en la nuca) ----
function texPano(base, punto) { return tex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const R = rng(141)
  for (let y = 0; y < h; y += 2) { g.fillStyle = 'rgba(0,0,0,' + (.03 + R() * .04) + ')'; g.fillRect(0, y, w, 1) }
  g.fillStyle = punto; for (let y = 8; y < h; y += 24) for (let x = (y / 24 % 2) * 12 + 6; x < w; x += 24) { g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill() }
  }, [4, 3]) }
def('pano', { label: 'Pano', slot: 'cabeza', occ: [], mount: 'bone', bone: 'Head', note: 'cabeza', cam: Lm => ({ t: new V3(0, Lm.top - .06, Lm.headZ), d: 1.0, az: 2.4, el: .15, fov: 28 }),
  build(Lm, o = {}) { const F = ajusteCabeza(Lm, .1, .006, -.3), hg = new THREE.Group(), { a, h, c } = F
    const tela = tmat(texPano(o.col || '#a3172a', '#f3ead8'), { roughness: .85 })
    hg.add(cupula([[0, 1.0], [.5, .88], [.84, .56], [.99, .16], [1.01, 0], [.99, -.06]], tela, a, h, c))
    // nudo en la nuca y las dos puntas colgando
    const nudo = M(new THREE.SphereGeometry(.022, 14, 10), tela, [0, .004, -c - .008]); nudo.scale.set(1.3, .8, .8); hg.add(nudo)
    for (const s of [-1, 1]) { const sh = new THREE.Shape(); sh.moveTo(-.022, 0); sh.lineTo(.022, 0); sh.lineTo(s * .012, -.085); sh.closePath()
      const pt = M(new THREE.ExtrudeGeometry(sh, { depth: .003, bevelEnabled: false }), tela, [s * .012, -.004, -c - .014], [-.25, s * .2, s * .28]); pt.material.side = THREE.DoubleSide; hg.add(pt) }
    return tocado(F, hg, 1.5, -.004) } })

// ---- sueste (sombreiro de augas de marineiro: hule amarillo, ala larga detras) ----
// 20/10: ala más corta por delante y más levantada (antes 0.055 y caída .3: el ala tapaba la frente y las cejas); detrás sigue larga para la nuca.
const anchoAla = t => { const atras = Math.pow((1 - Math.cos(t)) / 2, 1.8); return [.022 + .11 * atras, .12 + 1.1 * atras] }
def('sueste', { label: 'Sueste', slot: 'cabeza', occ: [], mount: 'bone', bone: 'Head', note: 'cabeza', cam: Lm => ({ t: new V3(0, Lm.top - .04, Lm.headZ), d: 1.1, az: 1.0, el: .2, fov: 28 }),
  build(Lm, o = {}) { const F = ajusteCabeza(Lm, .09, .012, -.06), hg = new THREE.Group(), { a, h, c } = F
    const hule = mat(o.col || 0xf2c200, { roughness: .32, metalness: .02 }), cos = mat(0x8a6a00, { roughness: .5 })
    hg.add(cupula([[0, 1.0], [.5, .95], [.84, .74], [.99, .38], [1.02, 0]], hule, a, h, c))
    const ala = M(rejilla(72, 6, (u, v) => { const t = u * Math.PI * 2, [w, caida] = anchoAla(t), k = v * w; return new V3(Math.sin(t) * (a + k), -k * caida, Math.cos(t) * (c + k)) }), hule); ala.material.side = THREE.DoubleSide; hg.add(ala)
    for (const v of [.4, .8]) { const pts = []; for (let i = 0; i < 72; i++) { const t = i / 72 * Math.PI * 2, [w0, caida] = anchoAla(t), w = w0 * v; pts.push(new V3(Math.sin(t) * (a + w), -w * caida + .0015, Math.cos(t) * (c + w))) }
      hg.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 144, .0018, 4, true), cos)) }
    hg.add(M(aroG(a * 1.01, c * 1.01, .006, .0045), cos))
    return tocado(F, hg, 2.2, -.05) } })

// ---- gorra de ruta (con visera) ----
def('gorra', { label: 'Gorra', slot: 'cabeza', occ: [], mount: 'bone', bone: 'Head', note: 'cabeza', cam: camCabeza(-.04, .95),
  // 19/10: modelada en Blender (blender/gorros.py): copa de seis paneles, visera curvada con grosor, boton y cinta. La de
  // codigo era «feisima». Se encaja a la cabeza Y al pelo (aplastado al 82 %): en el afro o el pelo largo sale mas grande.
  build(Lm, o = {}) { const F = ajusteCabeza(Lm, .1, .004, -.07, 0, .82), hg = new THREE.Group(), { a, h, c } = F
    const col = o.col || '#0d5fb3', P = piezaBlender('gorra', GORRA)
    const piezas = [['copa', tmat(texGorra(col), { roughness: .9 })], ['visera', tmat(texVisera(col), { roughness: .85 })], ['boton', tmat(T.cloth(col, 153, [1, 1]), { roughness: .9 })], ['cinta', mat(0x1d1f24, { roughness: .9 })]]
    for (const [g, m] of piezas) if (P[g]) { const me = M(P[g], m); me.scale.set(a, h, c); hg.add(me) }
    return tocado(F, hg) } })

// ---- calzado (zocas y zapatillas de monte) ----
// Un zapato CERRADO alrededor del pie de cada personaje (Lm.foot): suela que asoma por el borde y un empeine que cubre el
// pie hasta el tobillo (media elipsoide, mas alta atras que delante). El zapato del modelo se esconde (hide: shoe).
function siluetaPie(hw, z0, len) { const z1 = z0 + len, sh = new THREE.Shape()
  sh.moveTo(0, -z0); sh.bezierCurveTo(hw * .95, -z0, hw * 1.05, -(z0 + len * .55), hw * .88, -(z0 + len * .86)); sh.bezierCurveTo(hw * .62, -(z1 + .004), -hw * .55, -(z1 + .004), -hw * .84, -(z0 + len * .86)); sh.bezierCurveTo(-hw * 1.05, -(z0 + len * .55), -hw * .95, -z0, 0, -z0)
  return sh }
function suela(f, m, y0, y1, k = 1.06) { const hw = f.w / 2 * k, len = f.len * 1.03, z0 = f.z0 - f.len * .015
  const eg = new THREE.ExtrudeGeometry(siluetaPie(hw, z0, len), { depth: y1 - y0, bevelEnabled: true, bevelSize: .003, bevelThickness: .002, bevelSegments: 2, curveSegments: 20 })
  eg.rotateX(-Math.PI / 2); eg.translate(f.cx, y0, 0); return M(eg, m) }
// empeine: casquete del ancho y el largo del pie, de paredes casi verticales y techo plano (un zapato, no una zapatilla de
// casa); `alto` en el talon, `bajo` en la puntera
const altoEmpeine = (f, z, alto, bajo) => { const delante = Math.min(1, Math.max(0, ((z - (f.z0 + f.len * .5)) / (f.len * .52) + 1) / 2)); return alto + (bajo - alto) * Math.pow(delante, 1.3) }
function empeine(f, m, y0, alto, bajo, k = 1.1) { const g = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), pos = g.attributes.position, v = new V3()
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const r = Math.hypot(v.x, v.z), r2 = r > 1e-6 ? Math.pow(r, .62) / r : 0, yy = Math.pow(Math.max(0, v.y), 1.25)
    const x = v.x * r2, z = v.z * r2, zz = f.z0 + f.len * .5 + z * f.len * .52
    pos.setXYZ(i, f.cx + x * f.w / 2 * k, y0 + yy * altoEmpeine(f, zz, alto, bajo), zz) }
  g.computeVertexNormals(); return M(g, m) }
function calzado(Lm, o, hacer) { const parts = []
  for (const s of [-1, 1]) { const g = new THREE.Group(); parts.push({ g, bone: s > 0 ? 'LeftFoot' : 'RightFoot' }); hacer(g, Lm.foot[s > 0 ? 'L' : 'R'], s) }
  return { parts, hide: ['shoe'] } }

// ---- zocas: suela de madera con su canto de clavos y empeine de cuero negro (el zueco gallego de cuero) ----
def('zocas', { label: 'Zocas', slot: 'pies', occ: [], mount: 'foot', note: 'pies', hide: ['shoe'], cam: Lm => ({ t: new V3(.08, .06, .08), d: 1.0, az: .7, el: .2, fov: 28 }),
  build(Lm, o = {}) { const madera = tmat(T.wood('#9a6a35', 121, [3, 1]), { roughness: .6 }), cuero = mat(o.col || 0x2b1d15, { roughness: .5, metalness: .04 }), clavo = mat(0xb08a3e, { metalness: .8, roughness: .35 })
    return calzado(Lm, o, (g, f) => {
      g.add(suela(f, madera, -.012, .026, 1.08))
      // franja oscura del canto (donde se clava el cuero)
      g.add(suela(f, mat(0x3a2414, { roughness: .8 }), .02, .027, 1.095))
      const e = empeine(f, cuero, .024, .1, .05, 1.04); g.add(e)
      // clavos de cobre por el borde del empeine
      for (let i = 0; i < 16; i++) { const t = i / 16 * Math.PI * 2, x = f.cx + Math.sin(t) * f.w / 2 * 1.06, z = f.z0 + f.len * .5 + Math.cos(t) * f.len * .53
        g.add(M(new THREE.SphereGeometry(.0042, 6, 4), clavo, [x, .029, z])) }
    }) } })

// ---- zapatillas de monte: suela de goma con taco, empeine de tela con puntera y talonera, cordones y collar ----
def('zapatillas', { label: 'Zapatillas de monte', slot: 'pies', occ: [], mount: 'foot', note: 'pies', hide: ['shoe'], cam: Lm => ({ t: new V3(.08, .06, .08), d: 1.0, az: .7, el: .2, fov: 28 }),
  build(Lm, o = {}) { const goma = mat(0x2b2b2e, { roughness: .95 }), media = mat(0xd9d4c7, { roughness: .9 }), tela = tmat(T.cloth(o.col || '#4f6b45', 191, [4, 3]), { roughness: .85 })
    const piel = tmat(T.leather(o.piel || '#6b4a2e', 192, [3, 2]), { roughness: .6 }), cordon = mat(o.cordon || 0xe8a23a, { roughness: .8 })
    return calzado(Lm, o, (g, f) => {
      g.add(suela(f, goma, -.01, .01, 1.04))
      g.add(suela(f, media, .01, .02, 1.03))
      g.add(empeine(f, tela, .018, .085, .046, .93))
      // puntera y talonera de piel (un poco por fuera del empeine)
      g.add(empeine({ ...f, z0: f.z0 + f.len * .6, len: f.len * .42 }, piel, .017, .034, .024, .95))
      g.add(empeine({ ...f, len: f.len * .4, z0: f.z0 - .004 }, piel, .017, .065, .052, .95))
      // cordones en zigzag por el empeine, sobre su techo
      for (let i = 0; i < 4; i++) { const z = f.z0 + f.len * (.46 + i * .08), y = .018 + altoEmpeine(f, z, .085, .046) + .001
        for (const sg of [-1, 1]) g.add(M(new THREE.CylinderGeometry(.0016, .0016, f.w * .32, 5), cordon, [f.cx, y, z], [0, sg * .45, Math.PI / 2])) }
    }) } })

// ---------------- espalda y cintura: encajados en el contorno de CADA cuerpo (Lm.anillo) ----------------
// anillos del cuerpo entre dos alturas (de arriba abajo), para que capas y fajas no atraviesen el torso
function perfilCuerpo(Lm, yA, yB, n, xMax) { const out = []; for (let i = 0; i <= n; i++) { const y = yA + (yB - yA) * i / n; out.push({ y, ...Lm.anillo(y - .025, y + .025, xMax) }) } return out }
function anilloEn(perfil, y) { const n = perfil.length - 1, f = Math.min(n, Math.max(0, (y - perfil[0].y) / (perfil[n].y - perfil[0].y) * n)), i = Math.min(n - 1, Math.floor(f)), t = f - i, A = perfil[i], B = perfil[i + 1]
  return { cx: A.cx + (B.cx - A.cx) * t, cz: A.cz + (B.cz - A.cz) * t, rx: A.rx + (B.rx - A.rx) * t, rz: A.rz + (B.rz - A.rz) * t } }
// paja: hebras verticales con el borde de abajo deshilachado (alfa)
function texPaja(seed = 161) { return tex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); const R = rng(seed)
  for (let i = 0; i < 520; i++) { const x = R() * w, largo = h * (.84 + R() * .16), tono = R(); g.strokeStyle = tono < .33 ? '#b8954a' : tono < .66 ? '#d2b36a' : '#8f6f33'; g.lineWidth = 1.2 + R() * 2.2
    g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + R() * 6 - 3, largo * .5, x + R() * 8 - 4, largo); g.stroke() }
  g.fillStyle = 'rgba(60,40,10,.25)'; g.fillRect(0, 0, w, 6) }, [5, 1]) }

// ---- coroza (capa de xunco: la capa de paja de los labregos para la lluvia) ----
// Capas de junco que caen del cuello en escalera y se abren hacia abajo, como un tejado: una esclavina por fuera de
// los hombros y tres faldones por detras (entre los brazos), cada uno algo mas ancho y separado del cuerpo que el de
// encima. Las hebras se ondulan (no es una placa lisa) y el canto de abajo va deshilachado. Holgura de sobra en la
// cintura: la faja y la calabaza quedan DEBAJO, sin asomar a traves.
function texJunco(seed = 161) { return tex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); const R = rng(seed)
  for (let i = 0; i < 700; i++) { const x = R() * w, largo = h * (.78 + R() * .22), tono = R(); g.strokeStyle = tono < .3 ? '#7d6430' : tono < .6 ? '#9b7e3e' : tono < .85 ? '#b39350' : '#5e4a24'; g.lineWidth = 1 + R() * 2
    g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + R() * 6 - 3, largo * .5, x + R() * 10 - 5, largo); g.stroke() }
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(40,28,8,.35)'); gr.addColorStop(.25, 'rgba(40,28,8,0)'); g.fillStyle = gr; g.globalCompositeOperation = 'source-atop'; g.fillRect(0, 0, w, h) }, [6, 1]) }
def('coroza', { label: 'Coroza', slot: 'espalda', occ: [], mount: 'bone', bone: 'Spine2', note: 'espalda', cam: Lm => ({ t: new V3(0, Lm.c.y - .05, -.1), d: 1.7, az: Math.PI - .6, el: .15, fov: 28 }),
  build(Lm, o = {}) { const g = new THREE.Group(), yS = Math.max(Lm.topShL, Lm.topShR) + .015, yW = Lm.hips.y - .04, L = yS - yW
    const junco = tmat(texJunco(), { roughness: 1, alphaTest: .45, side: THREE.DoubleSide, transparent: false })
    const conBrazos = []; for (let i = 0; i <= 6; i++) { const y = yS + .01 - i * .035; conBrazos.push({ y, ...Lm.anillo(y - .02, y + .02, .4, 'kc', true) }) }
    const espalda = perfilCuerpo(Lm, yS - .05, yW - .08, 10, .4)
    const onda = (u, v, s) => 1 + .022 * Math.sin(u * 61 + s) * (.4 + v) + .012 * Math.sin(u * 23 + v * 5 + s)
    // faldones (de abajo arriba: el de encima tapa el arranque del de debajo)
    for (let i = 2; i >= 0; i--) { const yT = yS - .05 - i * L * .27, yB = yT - L * .42 - (i === 2 ? .04 : 0)
      g.add(M(rejilla(40, 7, (u, v) => { const y = yT - (yT - yB) * v, E = anilloEn(espalda, Math.max(y, yW - .08)), th = Math.PI + (u - .5) * 2 * (1.12 + .3 * v), k = (1.1 + .045 * i + .2 * v * v) * onda(u, v, i)
        return new V3(E.cx + Math.sin(th) * E.rx * k, y, E.cz + Math.cos(th) * E.rz * k) }), junco)) }
    // esclavina: alrededor del cuello y por fuera de los hombros, abierta delante
    g.add(blanda(M(rejilla(56, 7, (u, v) => { const y = yS + .012 - v * .19, E = anilloEn(conBrazos, Math.max(y, conBrazos[6].y)), th = Math.PI + (u - .5) * 2 * 2.05, k = (1.05 + .1 * v) * onda(u, v, 7)
      return new V3(E.cx + Math.sin(th) * E.rx * k, y, E.cz + Math.cos(th) * E.rz * k) }), junco)))
    // cordon de junco trenzado al cuello
    const E0 = anilloEn(conBrazos, yS + .012), cu = []; for (let i = 0; i <= 30; i++) { const th = Math.PI + (i / 30 - .5) * 2 * 2.3; cu.push(new V3(E0.cx + Math.sin(th) * E0.rx * 1.08, yS + .014, E0.cz + Math.cos(th) * E0.rz * 1.08)) }
    g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cu), 60, .01, 7), tmat(T.wood('#6e5426', 162, [8, 1]), { roughness: 1 })))
    return { g } } })

// ---- faixa (faja de la cintura, roja, anudada al costado) ----
def('faixa', { label: 'Faixa', slot: 'cintura', occ: [], mount: 'bone', bone: 'Hips', note: 'cintura', cam: Lm => ({ t: new V3(0, Lm.hips.y + .02, 0), d: 1.4, az: .5, el: .12, fov: 28 }),
  build(Lm, o = {}) { const g = new THREE.Group(), yF = Lm.hips.y + .06
    // Pegada al cuerpo: contorno arriba y abajo de la banda (sigue la forma de la cintura) con 5 mm de holgura y casi sin
    // bombeo. Antes iba a 1 cm, con un 4 % de bombeo y 7 cm de alto: de lado parecia un flotador.
    const Ca = Lm.contorno(yF + .005, yF + .045), Cb = Lm.contorno(yF - .045, yF - .005)
    const R = (t, v) => Ca.r(t) * (1 - v) + Cb.r(t) * v + .005, cx = (Ca.cx + Cb.cx) / 2, cz = (Ca.cz + Cb.cz) / 2
    const tela = tmat(T.cloth(o.col || '#a51d24', 171, [12, 1]), { roughness: .9 })
    const punto = (t, y, k = 1, v = .5) => new V3(cx + Math.sin(t) * R(t, v) * k, y, cz + Math.cos(t) * R(t, v) * k)
    const banda = M(rejilla(72, 4, (u, v) => punto(u * Math.PI * 2, yF + .03 - v * .06, 1 + .012 * Math.sin(v * Math.PI), v)), tela); banda.material.side = THREE.DoubleSide; g.add(banda)
    const vivo = mat(0x6e1015, { roughness: .9 })
    for (const [yy, v] of [[yF + .024, .1], [yF - .024, .9]]) { const pts = []; for (let i = 0; i < 72; i++) pts.push(punto(i / 72 * Math.PI * 2, yy, 1.012, v)); g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 144, .0026, 5, true), vivo)) }
    // nudo delante, a la izquierda, y las dos puntas con flecos
    const th = .75, pn = punto(th, yF, 1.04), px = pn.x, pz = pn.z
    const nudo = M(new THREE.SphereGeometry(.02, 14, 10), tela, [px, yF, pz]); nudo.scale.set(1.1, .9, .55); g.add(nudo)
    for (const [dx, largo, gi] of [[-.012, .12, .12], [.014, .1, -.1]]) { const p = M(new RoundedBoxGeometry(.036, largo, .008, 2, .003), tela, [px + dx, yF - largo / 2 - .01, pz + .008], [0, th, gi]); g.add(p)
      for (let k = 0; k < 6; k++) g.add(M(new THREE.CylinderGeometry(.0016, .0016, .022, 4), mat(0xd9a03a, { roughness: .8 }), [px + dx - .015 + k * .006 + Math.sin(gi) * largo * .5, yF - largo - .02, pz + .008], [0, 0, gi])) }
    return { g } } })

// ---- cabaza (calabaza de peregrino colgada del cinto) ----
function cabazaG(R = 1) { const g = new THREE.Group()
  g.add(M(smoothLathe([[0, 0], [.03, .006], [.043, .03], [.041, .052], [.026, .072], [.018, .082], [.025, .097], [.027, .11], [.019, .125], [.009, .133], [0, .134]].map(([r, y]) => [r * R, y * R]), 40, 28), tmat(T.wood('#c27a35', 181, [2, 1]), { roughness: .45 })))
  g.add(M(new THREE.CylinderGeometry(.008 * R, .01 * R, .02 * R, 10), tmat(T.wood('#7a5530', 182, [1, 1])), [0, .14 * R, 0]))
  g.add(M(new THREE.TorusGeometry(.019 * R, .0035 * R, 6, 18), mat(0x8a2a22, { roughness: .8 }), [0, .081 * R, 0], [Math.PI / 2, 0, 0]))
  return g }
def('cabaza', { label: 'Cabaza', slot: 'cintura', occ: [], mount: 'bone', bone: 'Hips', note: 'cintura', cam: Lm => ({ t: new V3(-.08, Lm.hips.y - .05, -.1), d: 1.2, az: Math.PI + .9, el: .12, fov: 28 }),
  build(Lm, o = {}) { if (o.thumb) return { g: cabazaG(1) }
    const g = new THREE.Group(), yF = Lm.hips.y + .055, C = Lm.contorno(yF - .04, yF + .04), R = t => C.r(t) + .007
    const cordel = mat(0x6b4a2b, { roughness: .9 }), E = { cx: C.cx, cz: C.cz }
    const pts = []; for (let i = 0; i < 72; i++) { const t = i / 72 * Math.PI * 2; pts.push(new V3(C.cx + Math.sin(t) * R(t), yF, C.cz + Math.cos(t) * R(t))) }
    g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 144, .004, 5, true), cordel))
    const th = Math.PI + .65, rx = R(th), rz = R(th), px = E.cx + Math.sin(th) * (rx + .028), pz = E.cz + Math.cos(th) * (rz + .028), yG = yF - .2
    const cz = cabazaG(1); cz.position.set(px, yG, pz); cz.rotation.set(.05, 0, -.08); g.add(cz)
    g.add(M(tubeG([[E.cx + Math.sin(th) * rx, yF, E.cz + Math.cos(th) * rz], [px, yF - .03, pz], [px, yG + .15, pz]], .0025, 12, 5), mat(0x8a2a22, { roughness: .8 })))
    return { g } } })

// ---------------- objetos de mano hechos por codigo (sin modelo de Blender propio) ----------------
// No tienen clip de agarre suyo: usan el horneado mas parecido (`agarre`) y se cuelgan del MISMO hueso y en el MISMO
// marco que su objeto de Blender (el nodo it_<agarre> de hold_<Ch>.glb). En ese marco el puno esta en el origen,
// el mango va por -Z hacia arriba (en Blender +Y arriba, exportado con +Y -> -Z) y +X sale del dorso de la mano.
// Aqui se construyen con +Y arriba (mas comodo) y `enMarcoDeAgarre` los gira. El radio del mango en el puno es el
// del objeto horneado (bordon 17,5 mm): la mano cierra sobre el sin atravesarlo ni quedar hueca.
const madera = (base, seed) => tmat(T.wood(base, seed, [1, 4]), { roughness: .8 })
const hierro = () => mat(0x56595e, { metalness: .75, roughness: .38 })
function enMarcoDeAgarre(g, giro = 0) { const h = new THREE.Group(); g.rotation.y = giro; h.add(g); h.rotation.x = -Math.PI / 2; return h }
function mango(y0, y1, r0, r1, m) { return M(polyLathe([[0, y0], [r0, y0 + .004], [r0, y0 + .01], [r1, y1 - .01], [r1 * .9, y1], [0, y1 + .002]], 14), m) }
function hoja(contorno, grosor, m) { const s = new THREE.Shape(); contorno.forEach(([u, v], i) => i ? s.lineTo(u, v) : s.moveTo(u, v)); s.closePath()
  const geo = new THREE.ExtrudeGeometry(s, { depth: grosor, bevelEnabled: true, bevelThickness: grosor * .3, bevelSize: .003, bevelSegments: 1, curveSegments: 4 }); geo.translate(0, 0, -grosor / 2); geo.computeVertexNormals(); return M(geo, m) }

// Sacho (azada gallega): mango de ~1,15 m y hoja de hierro ancha casi perpendicular, arriba.
function sacho() { const g = new THREE.Group(), w = madera('#8a6236', 191)
  g.add(mango(-.78, .36, .0172, .0172, w))
  g.add(M(new THREE.CylinderGeometry(.024, .024, .065, 14), hierro(), [0, .33, 0]))
  const p = hoja([[-.035, .02], [-.04, -.03], [-.095, -.19], [.095, -.19], [.04, -.03], [.035, .02]], .007, hierro())
  p.rotation.set(Math.PI / 2 - .35, 0, 0); p.position.set(0, .33, .02); g.add(p)
  return enMarcoDeAgarre(g, Math.PI / 2) }
// Hacha vikinga (barbuda, de mango largo): hoja de un solo filo con barba y una tira de cuero en el puno.
function hacha() { const g = new THREE.Group(), w = madera('#6b4423', 192)
  g.add(mango(-.46, .6, .0172, .018, w))
  g.add(M(new THREE.CylinderGeometry(.021, .023, .075, 12), hierro(), [0, .53, 0]))
  g.add(hoja([[.015, .565], [.09, .575], [.165, .61], [.175, .53], [.16, .45], [.12, .41], [.07, .44], [.015, .5]], .01, hierro()))
  return enMarcoDeAgarre(g, Math.PI / 2) }
// Maza: porra de madera que engorda hacia la cabeza, con nudos. Con el agarre del bordon (brazo bajo, junto al
// cuerpo): con el del paraguas la cabeza de la porra quedaba delante de la cara.
function maza() { const g = new THREE.Group(), w = madera('#7a5530', 193)
  g.add(M(smoothLathe([[0, -.13], [.0145, -.125], [.0158, -.06], [.016, .05], [.024, .2], [.042, .34], [.052, .42], [.048, .47], [.03, .5], [0, .505]], 40, 16), w))
  for (const [a, y] of [[.3, .28], [2.1, .36], [4.0, .44], [5.2, .33]]) { const r = .03 + (y - .2) * .1; g.add(M(new THREE.SphereGeometry(.011, 8, 6), madera('#5e3f22', 194), [Math.cos(a) * r, y, Math.sin(a) * r])) }
  return enMarcoDeAgarre(g) }

// ================= ROPA DE RUTA DE HOY (19/10/2026) =================
// El organizador: «hay ropa que son estereotipos»: gorros, mochila, rinonera, baston, linterna y calzado de ruta normal. Lo
// tradicional se queda, pero la tienda empieza por esto.

// textura de punto (canale) para el gorro de lana: costillas verticales
function texPunto(base, seed = 171) { return tex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const R = rng(seed)
  for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, 0, 2, h); g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + 4, 0, 2, h) }
  for (let i = 0; i < 6000; i++) { g.fillStyle = R() < .5 ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.06)'; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1) } }, [6, 3]) }

// ---- gorro de lana: cupula de punto que baja hasta media frente, con la vuelta doblada ----
def('gorro_lana', { label: 'Gorro de lana', slot: 'cabeza', occ: [], mount: 'bone', bone: 'Head', note: 'cabeza', cam: camCabeza(-.05, .95),
  // 19/10: modelado en Blender (blender/gorros.py): copa con el canale en relieve y la vuelta doblada; encaja con el pelo.
  build(Lm, o = {}) { const F = ajusteCabeza(Lm, .113, .004, -.06, 0, .85), hg = new THREE.Group(), { a, h, c } = F
    const P = piezaBlender('gorro_lana', GORRO_LANA), punto = texPunto(o.col || '#2f4a6b'), me = M(P.gorro, tmat(punto, { roughness: 1 }))
    punto.repeat.set(2, 2)
    me.scale.set(a, h, c); hg.add(me)
    return tocado(F, hg) } })

// ---- cinta de deporte: banda elastica en la frente; NO recorta el pelo (el pelo va por encima y por detras) ----
def('cinta', { label: 'Cinta', slot: 'cabeza', occ: [], mount: 'bone', bone: 'Head', note: 'cabeza', cam: camCabeza(-.07, .9),
  build(Lm, o = {}) { const F = ajusteCabeza(Lm, .075, .004, -.16), hg = new THREE.Group(), { a, c } = F
    const tela = tmat(T.cloth(o.col || '#d8742a', 172, [8, 1]), { roughness: .8 })
    // 25/12: por la nuca el pelo abulta mas que la piel y salia a traves: la cinta sigue el contorno de pelo y piel a su altura
    // (el 92 % de los puntos de cada sector: un mechon suelto no la ensancha), con el tope del 22 % sobre la piel.
    const N = 32, sec = Array.from({ length: N }, () => []), q = new THREE.Quaternion().setFromEuler(F.rot).invert(), v = new V3()
    for (const P of [Lm.headPts, Lm.hairPts]) for (let i = 0; P && i < P.length; i += 3) { v.set(P[i], P[i + 1], P[i + 2]).sub(F.pos).applyQuaternion(q); if (Math.abs(v.y) > .022) continue
      const x = v.x / a, z = v.z / c; sec[((Math.round(Math.atan2(x, z) / Math.PI / 2 * N) % N) + N) % N].push(Math.hypot(x, z)) }
    // 28/12: tambien se cine por DENTRO de la elipse (con un minimo de 1 quedaba como un aro separado de la frente), y donde la cabeza
    // no tiene vertices a esa altura se toma la media de los sectores vecinos que si los tienen.
    const med = sec.map(d => d.length ? Math.min(1.22, Math.max(.78, d.sort((m, n) => m - n)[Math.floor((d.length - 1) * .92)])) : 0), vec = (i, s) => { for (let k = 1; k <= N; k++) { const x = med[(i + s * k + N * N) % N]; if (x) return x } return 1 }
    const r0 = med.map((x, i) => x || (vec(i, 1) + vec(i, -1)) / 2)
    const r1 = r0.map((x, i) => Math.max(x, (r0[(i + 1) % N] + r0[(i + N - 1) % N]) / 2)), r2 = r1.map((x, i) => (x * 2 + r1[(i + 1) % N] + r1[(i + N - 1) % N]) / 4)
    const R = t => { const f = ((t / Math.PI / 2 * N) % N + N) % N, i = Math.floor(f), u = f - i; return r2[i] * (1 - u) + r2[(i + 1) % N] * u }
    const tira = (n, t0, t1, alto, sale) => rejilla(n, 6, (u, w) => { const t = t0 + (t1 - t0) * u, k = R(t) + sale + .028 * Math.sin(w * Math.PI); return new V3(Math.sin(t) * a * k, alto - 2 * alto * w, Math.cos(t) * c * k) })
    const banda = M(tira(72, -Math.PI, Math.PI, .016, .02), tela); banda.material.side = THREE.DoubleSide; hg.add(banda)
    // franja reflectante en la frente
    const refl = M(tira(24, -.45, .45, .003, .024), mat(0xe8eef2, { roughness: .25, metalness: .3 })); refl.position.z = .0035; refl.material.side = THREE.DoubleSide; hg.add(refl)
    hg.position.copy(F.pos); hg.rotation.copy(F.rot); const g = new THREE.Group(); g.add(hg); return { g } } })

// ---- capucha de chubasquero: casquete holgado abierto por delante que baja por detras hasta el cuello ----
const PERFIL_CAPUCHA = [[0, 1.05], [.5, 1.0], [.84, .8], [1.0, .42], [1.05, 0], [1.06, -.45], [1.02, -.95], [.95, -1.2]]
def('capucha', { label: 'Capucha', slot: 'cabeza', occ: [], mount: 'bone', bone: 'Head', note: 'cabeza', cam: Lm => ({ t: new V3(0, Lm.top - .08, Lm.headZ), d: 1.05, az: .9, el: .15, fov: 28 }),
  build(Lm, o = {}) { const F = ajusteCabeza(Lm, .1, .02, -.05), hg = new THREE.Group(), { a, h, c } = F
    const nylon = tmat(T.cloth(o.col || '#f2c200', 173, [3, 3]), { roughness: .55, metalness: .02 })
    const curva = new THREE.SplineCurve(PERFIL_CAPUCHA.map(([r, y]) => new V2(r, y))), ab = 1.05, largo = Math.PI * 2 - 2 * ab
    const geo = new THREE.LatheGeometry(curva.getPoints(40), 48, ab, largo); geo.computeVertexNormals()
    const cas = M(geo, nylon); cas.scale.set(a, h, c * 1.02); cas.material.side = THREE.DoubleSide; cas.position.z = -.012; hg.add(cas)
    // el cordon de la cara: un tubo por cada canto de la abertura
    for (const ph of [ab, ab + largo]) { const pts = []; for (let i = 0; i <= 30; i++) { const p = curva.getPoint(i / 30); pts.push(new V3(Math.sin(ph) * p.x * a, p.y * h, Math.cos(ph) * p.x * c * 1.02 - .012)) }
      hg.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, .0045, 6), mat(0x2a2a2a, { roughness: .8 }))) }
    return tocado(F, hg) } })

// ---- mochila de dia: pequena, redondeada, de nailon, con cremallera en arco y bolsillo delante ----
function mochilaDiaBuild(Lm, o = {}) { const G = new THREE.Group(), g = new THREE.Group(), k = Lm.k, w = .27 * k, h = .37 * k, d = .13 * k, yC = Lm.c.y - .035
  const A = asentar(Lm, w, h, yC), z0 = A.z0, zc = z0 - d / 2
  const nylon = tmat(T.cloth(o.col || '#2b3a4a', 181, [3, 4]), { roughness: .7, metalness: .02 }), oscuro = tmat(T.cloth(o.dark || '#1b1f26', 182, [3, 3]), { roughness: .8 })
  const vivo = mat(o.vivo || 0xd8742a, { roughness: .6 })
  // 10/12: la caja de nailon era «muy basica»: ahora el cuerpo es mas ancho abajo que arriba (dos piezas), con fondo
  // reforzado oscuro, bolsillos laterales elasticos, asa arriba y el bolsillo delantero con su cremallera.
  g.add(M(new RoundedBoxGeometry(w, h * .62, d, 6, .06), nylon, [0, yC - h * .19, zc]))
  g.add(M(new RoundedBoxGeometry(w * .9, h * .6, d * .94, 6, .07), nylon, [0, yC + h * .2, zc + d * .02]))
  g.add(M(new RoundedBoxGeometry(w * 1.01, h * .16, d * 1.01, 5, .05), oscuro, [0, yC - h / 2 + h * .08, zc]))
  g.add(M(new RoundedBoxGeometry(w * .74, h * .42, d * .3, 5, .045), nylon, [0, yC - h * .14, zc - d / 2 - .012]))
  for (const s of [-1, 1]) { g.add(M(new RoundedBoxGeometry(.045 * k, h * .38, d * .6, 4, .02), oscuro, [s * (w / 2 + .006 * k), yC - h * .2, zc + d * .06])) }
  const asa = []; for (let i = 0; i <= 12; i++) { const t = i / 12 * Math.PI; asa.push(new V3(-.032 + .064 * (i / 12), yC + h / 2 + .004 + Math.sin(t) * .026, zc)) }
  g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(asa), 20, .006, 5), oscuro))
  // cremallera en arco por el canto de arriba y la del bolsillo
  const arco = []; for (let i = 0; i <= 24; i++) { const t = i / 24 * Math.PI; arco.push(new V3(Math.cos(t) * w * .4, yC + h * .2 + Math.sin(t) * h * .24, zc - d / 2 + .002)) }
  g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arco), 40, .0035, 5), oscuro))
  g.add(M(new RoundedBoxGeometry(w * .6, .006, .006, 2, .002), oscuro, [0, yC - h * .14 + h * .16, zc - d / 2 - .012 - d * .15]))
  for (const x of [-w * .3, w * .3]) g.add(M(new RoundedBoxGeometry(.012, .028, .006, 2, .002), vivo, [x, yC + h * .2 + .01, zc - d / 2 - .002]))
  // franja reflectante abajo
  g.add(M(new RoundedBoxGeometry(w * .5, .012, .004, 2, .002), mat(0xe8eef2, { roughness: .25, metalness: .3 }), [0, yC - h * .38, zc - d / 2 - .001]))
  G.add(inclinar(g, A)); const zP = pegar(Lm, G, A, w, h, yC)
  if (!o.thumb) { const yF = yC - h * .4; tirantes(Lm, G, oscuro, null, { yTop: yC + h / 2 - .05, zIni: zP(yC + h / 2 - .06) + .004, xFin: w * .44, yFin: yF, zFin: zP(yF) + .004, ancho: .04, grueso: .012 }) }
  return { g: G } }
def('mochila_dia', { label: 'Mochila de dia', slot: 'espalda', occ: [], mount: 'bone', bone: 'Spine2', note: 'espalda', cam: Lm => ({ t: new V3(0, Lm.c.y - .02, -.2), d: 1.5, az: Math.PI - .5, el: .1, fov: 28 }), build: (Lm, o = {}) => mochilaDiaBuild(Lm, o) })

// ---- rinonera: cinta plana alrededor de la cintura y bolsa delante, algo ladeada ----
def('rinonera', { label: 'Rinonera', slot: 'cintura', occ: [], mount: 'bone', bone: 'Hips', note: 'cintura', cam: Lm => ({ t: new V3(0, Lm.hips.y + .03, .1), d: 1.1, az: .5, el: .12, fov: 28 }),
  build(Lm, o = {}) { const g = new THREE.Group(), yF = Lm.hips.y + .05, C = Lm.contorno(yF - .03, yF + .03), R = t => C.r(t) + .006
    const cinta = mat(0x1d2128, { roughness: .85 }), bolsa = tmat(T.cloth(o.col || '#3f6b3c', 183, [3, 2]), { roughness: .75 }), oscuro = mat(0x15181d, { roughness: .8 })
    if (!o.thumb) { const pts = []; for (let i = 0; i < 72; i++) { const t = i / 72 * Math.PI * 2; pts.push(new V3(C.cx + Math.sin(t) * R(t), yF, C.cz + Math.cos(t) * R(t))) }
      // cinta plana: un tubo fino aplastado en 2,5 cm de alto y 3 mm de grueso
      const curva = new THREE.CatmullRomCurve3(pts, true), tubo = new THREE.TubeGeometry(curva, 144, 1, 4, true), pos = tubo.attributes.position, v = new V3(), cc = new V3()
      for (let i = 0; i < pos.count; i++) { const ring = Math.floor(i / 5); curva.getPointAt((ring % 145) / 144, cc); v.fromBufferAttribute(pos, i).sub(cc); pos.setXYZ(i, cc.x + v.x * .003, cc.y + v.y * .0125, cc.z + v.z * .003) }
      tubo.computeVertexNormals(); g.add(M(tubo, cinta)) }
    const t0 = .25, px = C.cx + Math.sin(t0) * (R(t0) + .032), pz = C.cz + Math.cos(t0) * (R(t0) + .032)
    const b = M(new RoundedBoxGeometry(.2, .085, .065, 6, .03), bolsa, [px, yF - .012, pz], [0, t0, -.06]); g.add(b)
    const cre = M(new RoundedBoxGeometry(.17, .005, .005, 2, .002), oscuro); cre.position.set(0, .025, .031); b.add(cre)
    const tir = M(new RoundedBoxGeometry(.01, .022, .004, 2, .002), mat(0xd8742a), [.06, .014, .034]); b.add(tir)
    return { g } } })

// ---- baston de trekking: tres tramos de aluminio, puno de corcho con correa, arandela y punta ----
function baston() { const g = new THREE.Group(), alu = mat(0x9aa3ad, { metalness: .8, roughness: .3 }), azul = mat(0x1f5fa8, { metalness: .6, roughness: .35 })
  const negro = mat(0x1a1a1c, { roughness: .7 }), corcho = tmat(T.wood('#b88a5a', 174, [1, 2]), { roughness: .95 })
  g.add(M(new THREE.CylinderGeometry(.009, .009, .42, 12), azul, [0, -.29, 0]))
  g.add(M(new THREE.CylinderGeometry(.0075, .0075, .4, 12), alu, [0, -.66, 0]))
  g.add(M(new THREE.CylinderGeometry(.0062, .0062, .3, 10), alu, [0, -.98, 0]))
  for (const y of [-.5, -.86]) g.add(M(new THREE.CylinderGeometry(.0115, .0115, .02, 12), negro, [0, y, 0]))
  g.add(M(new THREE.CylinderGeometry(.0185, .016, .14, 14), corcho, [0, -.02, 0]))
  g.add(M(new THREE.CylinderGeometry(.02, .0185, .03, 14), negro, [0, .062, 0]))
  // correa
  const co = []; for (let i = 0; i <= 20; i++) { const t = i / 20 * Math.PI * 2; co.push(new V3(Math.sin(t) * .03, .02 + Math.cos(t) * .05, .02 + Math.sin(t) * .01)) }
  g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(co, true), 30, .004, 5, true), negro))
  g.add(M(new THREE.CylinderGeometry(.03, .03, .004, 16), negro, [0, -1.06, 0]))
  g.add(M(new THREE.ConeGeometry(.006, .03, 8), mat(0x3a3a3a, { metalness: .7, roughness: .4 }), [0, -1.14, 0], [Math.PI, 0, 0]))
  return enMarcoDeAgarre(g) }
// ---- linterna de mano: cuerpo de aluminio negro, cabeza ancha y el cristal encendido; apunta al suelo de delante ----
function linterna() { const g = new THREE.Group(), cuerpo = mat(0x26282c, { metalness: .6, roughness: .4 }), goma = mat(0xd8742a, { roughness: .8 })
  const t = new THREE.Group()
  t.add(M(new THREE.CylinderGeometry(.016, .016, .15, 16), cuerpo, [0, -.02, 0]))
  t.add(M(new THREE.CylinderGeometry(.0175, .0175, .05, 16), goma, [0, .02, 0]))
  t.add(M(new THREE.CylinderGeometry(.028, .017, .04, 18), cuerpo, [0, -.115, 0]))
  t.add(M(new THREE.CylinderGeometry(.026, .026, .004, 18), mat(0xfff4c8, { emissive: 0xffe6a0, emissiveIntensity: 1.6, roughness: .2 }), [0, -.137, 0]))
  t.rotation.x = .55; g.add(t)
  return enMarcoDeAgarre(g) }

// ---- farol de mano: farol de aceite de hierro negro con cristal calido encendido; el puño agarra el mango y el farol cuelga de una cadena corta ----
function farol() { const g = new THREE.Group(), hierro = mat(0x2b2a28, { metalness: .65, roughness: .45 }), laton = mat(0xb98a3a, { metalness: .8, roughness: .35 })
  const luz = mat(0xffd98a, { emissive: 0xffa43a, emissiveIntensity: 1.5, roughness: .25, transparent: true, opacity: .62, depthWrite: false, side: THREE.DoubleSide })
  const llama = mat(0xfff3c4, { emissive: 0xffd36b, emissiveIntensity: 2.4, roughness: .3 })
  // mango de madera (el radio es el del bordon: la mano cierra sobre el) con casquillos de laton
  g.add(mango(-.05, .055, .0172, .0172, madera('#7a5530', 197)))
  g.add(M(new THREE.CylinderGeometry(.0205, .0205, .012, 16), laton, [0, -.056, 0])); g.add(M(new THREE.CylinderGeometry(.0195, .0195, .01, 16), laton, [0, .056, 0]))
  // cadena de tres eslabones y la anilla del farol
  for (let i = 0; i < 3; i++) { const e = M(new THREE.TorusGeometry(.0095, .0019, 6, 14), hierro, [0, -.074 - i * .0125, 0], [i % 2 ? 0 : Math.PI / 2, i % 2 ? Math.PI / 2 : 0, 0]); e.scale.set(1, 1.25, 1); g.add(e) }
  const f = new THREE.Group(), y0 = -.115; f.position.set(0, y0, 0)
  // tapa: cono con chimenea y anilla
  f.add(M(smoothLathe([[0, .0], [.036, -.006], [.042, -.012], [.03, -.03], [.011, -.044], [.008, -.05], [.011, -.056], [0, -.058]].map(([r, y]) => [r, y + .0]), 24, 32), hierro))
  f.add(M(new THREE.TorusGeometry(.0105, .0019, 6, 14), hierro, [0, .0035, 0], [Math.PI / 2, 0, 0]))
  // cristal: campana de vidrio de lampara (se estrecha arriba y abajo)
  f.add(M(smoothLathe([[.025, -.054], [.034, -.07], [.041, -.092], [.04, -.12], [.032, -.15], [.027, -.164]], 24, 40), luz))
  // llama y mecha
  f.add(M(smoothLathe([[0, -.166], [.007, -.158], [.0105, -.14], [.007, -.118], [.0025, -.1], [0, -.094]], 16, 16), llama))
  f.add(M(new THREE.CylinderGeometry(.0026, .0026, .014, 8), hierro, [0, -.17, 0]))
  // jaula: cuatro varillas de la tapa al pie
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; f.add(M(tubeG([[Math.sin(a) * .036, -.03, Math.cos(a) * .036], [Math.sin(a) * .043, -.092, Math.cos(a) * .043], [Math.sin(a) * .037, -.168, Math.cos(a) * .037]], .0022, 14, 5), hierro)) }
  // pie: deposito de aceite con aro de laton
  f.add(M(smoothLathe([[0, -.19], [.03, -.19], [.043, -.18], [.043, -.168], [.03, -.162], [0, -.162]], 16, 32), hierro))
  f.add(M(new THREE.TorusGeometry(.0425, .0034, 6, 32), laton, [0, -.165, 0], [Math.PI / 2, 0, 0]))
  g.add(f)
  const h = enMarcoDeAgarre(g); return h }

// ---- botas de montana: suela con taco, cana hasta el tobillo, cordones con ganchos y collar acolchado ----
def('botas', { label: 'Botas de montana', slot: 'pies', occ: [], mount: 'foot', note: 'pies', hide: ['shoe'], cam: Lm => ({ t: new V3(.08, .08, .08), d: 1.0, az: .7, el: .2, fov: 28 }),
  build(Lm, o = {}) { const goma = mat(0x222224, { roughness: .95 }), piel = tmat(T.leather(o.col || '#3e2a1a', 175, [9, 6]), { roughness: .65 }), tela = tmat(T.leather(o.tela || '#5a4030', 176, [9, 9]), { roughness: .7 })
    const cordon = mat(o.cordon || 0xa8402b, { roughness: .8 }), gancho = mat(0x9a9a9a, { metalness: .8, roughness: .35 })
    return calzado(Lm, o, (g, f) => {
      g.add(suela(f, goma, -.014, .012, 1.0))
      for (let i = 0; i < 9; i++) { const z = f.z0 + f.len * (.06 + i * .11); g.add(M(new RoundedBoxGeometry(f.w * .96, .006, .012, 1, .002), goma, [f.cx, -.016, z])) }
      g.add(suela(f, mat(0x8a6a4a, { roughness: .8 }), .012, .019, .98))
      g.add(empeine(f, tela, .018, .15, .05, .93))
      g.add(empeine({ ...f, z0: f.z0 + f.len * .58, len: f.len * .44 }, piel, .017, .038, .028, .95))
      g.add(empeine({ ...f, len: f.len * .46, z0: f.z0 - .004 }, piel, .017, .125, .08, .95))
      for (let i = 0; i < 5; i++) { const z = f.z0 + f.len * (.42 + i * .07), y = .018 + altoEmpeine(f, z, .15, .05) + .001
        for (const sg of [-1, 1]) { g.add(M(new THREE.CylinderGeometry(.0016, .0016, f.w * .32, 5), cordon, [f.cx, y, z], [0, sg * .4, Math.PI / 2])); g.add(M(new THREE.SphereGeometry(.0028, 6, 4), gancho, [f.cx + sg * f.w * .17, y - .003, z])) } }
    }) } })

// ---- zapatillas de correr: mediasuela de espuma blanca con franja de color, malla ligera y talon reflectante ----
def('zapatillas_correr', { label: 'Zapatillas de correr', slot: 'pies', occ: [], mount: 'foot', note: 'pies', hide: ['shoe'], cam: Lm => ({ t: new V3(.08, .06, .08), d: 1.0, az: .7, el: .2, fov: 28 }),
  build(Lm, o = {}) { const goma = mat(0x2a2a2e, { roughness: .95 }), espuma = mat(0xf2f2ee, { roughness: .7 }), franja = mat(o.vivo || 0xd8742a, { roughness: .6 })
    const malla = tmat(T.cloth(o.col || '#2b3a4a', 177, [6, 4]), { roughness: .8 }), cordon = mat(0xf2f2ee, { roughness: .8 })
    return calzado(Lm, o, (g, f) => {
      g.add(suela(f, goma, -.012, -.005, 1.04))
      g.add(suela(f, espuma, -.005, .018, 1.035))
      g.add(suela(f, franja, .005, .01, 1.04))
      g.add(empeine(f, malla, .016, .075, .04, .97))
      g.add(empeine({ ...f, len: f.len * .3, z0: f.z0 - .003 }, mat(0xe8eef2, { roughness: .25, metalness: .3 }), .016, .062, .054, .99))
      for (let i = 0; i < 4; i++) { const z = f.z0 + f.len * (.48 + i * .075), y = .016 + altoEmpeine(f, z, .075, .04) + .001
        for (const sg of [-1, 1]) g.add(M(new THREE.CylinderGeometry(.0015, .0015, f.w * .3, 5), cordon, [f.cx, y, z], [0, sg * .45, Math.PI / 2])) }
    }) } })

// ---- gafas (hueco "cara"): se miden en CADA cara: ojos a ~10,5 cm bajo la coronilla, lentes a la distancia justa de la piel ----
function gafasBase(Lm) { const eyeY = Lm.topB - .128, bx = Lm.box(-9, 9, eyeY - .012, eyeY + .012, -9, 9, 'k'), hw = bx.n ? Math.max(.06, (bx.maxx - bx.minx) / 2) : Lm.headRb
  const ex = hw * .4, r = hw * .235, zAt = x => Lm.frontZ(x - .025, x + .025, eyeY - .02, eyeY + .02), zN = Lm.frontZ(-.012, .012, eyeY - .02, eyeY + .02)
  return { eyeY, hw, ex, r, zAt, zN } }
function gafasBuild(Lm, o = {}) { const g = new THREE.Group(), B = gafasBase(Lm), { eyeY, hw, ex, r } = B
  const marco = o.marco || '#15171a', monte = !!o.monte
  const mM = mat(marco, { roughness: .45, metalness: monte ? .1 : .25 }), lente = mat(o.lente || '#101418', { roughness: .08, metalness: .55, transparent: true, opacity: o.opac || .86 })
  const dz = -.002
  for (const s of [-1, 1]) { const x = s * ex, z = B.zAt(Math.abs(x)) + dz, lg = new THREE.Group(); lg.position.set(x, eyeY, z); lg.rotation.y = s * .12
    const aro = M(new THREE.TorusGeometry(r, monte ? .0036 : .003, 8, 36), mM); aro.scale.set(1.12, .86, 1); lg.add(aro)
    const cr = M(new THREE.CircleGeometry(r * .98, 32), lente); cr.scale.set(1.12, .86, 1); cr.material.side = THREE.DoubleSide; lg.add(cr); g.add(lg)
    // patilla: del aro a la oreja, por fuera de la piel
    const xs = s * (hw + .004), pts = [[s * (ex + r * 1.1), eyeY + .003, z - .002], [s * (ex + r * 1.1 + (hw - ex - r * 1.1) * .5), eyeY + .004, (z + Lm.headZ) / 2 + .01], [xs, eyeY + .002, Lm.headZ + .005]]
    g.add(M(tubeG(pts, monte ? .0032 : .0026, 14, 6), mM))
    if (monte) { // pantallas laterales de cuero que cierran el hueco de las sienes
      const pl = M(new RoundedBoxGeometry(.003, r * 1.1, .035, 2, .0012), tmat(T.leather('#2a1f16', 90, [1, 1]), { roughness: .85 }), [s * (ex + r * 1.2), eyeY, z - .022], [0, s * .75, 0]); g.add(pl) } }
  // puente nasal sobre el dorso de la nariz y plaquetas
  g.add(M(tubeG([[-ex + r * 1.1, eyeY + .004, B.zAt(ex) + dz], [0, eyeY + .006, B.zN + dz + .002], [ex - r * 1.1, eyeY + .004, B.zAt(ex) + dz]], .0032, 14, 6), mM))
  return { g } }
def('gafas_sol', { label: 'Gafas de sol', slot: 'cara', occ: [], mount: 'bone', bone: 'Head', note: 'cara', cam: Lm => ({ t: new V3(0, Lm.topB - .128, Lm.headZ), d: .75, az: .6, el: .05, fov: 28 }), build: (Lm, o = {}) => gafasBuild(Lm, Object.assign({ marco: '#15171a', lente: '#0c1014', opac: .88 }, o)) })
def('gafas_monte', { label: 'Gafas de montaña', slot: 'cara', occ: [], mount: 'bone', bone: 'Head', note: 'cara', cam: Lm => ({ t: new V3(0, Lm.topB - .128, Lm.headZ), d: .75, az: .6, el: .05, fov: 28 }), build: (Lm, o = {}) => gafasBuild(Lm, Object.assign({ marco: '#6a2418', lente: '#3a6f86', opac: .78, monte: true }, o)) })

// ---- buff / braga de cuello (hueco "cuello"): tubo de punto que envuelve el cuello medido, con un pliegue arriba ----
def('buff', { label: 'Buff', slot: 'cuello', occ: [], mount: 'bone', bone: 'Neck', note: 'cuello', cam: Lm => ({ t: new V3(0, Lm.neck.y + .03, Lm.headZ), d: .95, az: .6, el: .1, fov: 28 }),
  build(Lm, o = {}) { const g = new THREE.Group(), ny = Lm.neck.y, yA = ny - .065, yB = ny + .042
    // abajo envuelve lo que haya (cuello de la camiseta o capucha); arriba, el cuello de piel: del uno al otro, a lo suave
    const Eb = Lm.anillo(ny - .07, ny - .02, .12, 'kc'), Et = Lm.anillo(ny - .015, ny + .045, .07, 'k')
    const tela = tmat(T.cloth(o.col || '#2f6b4f', 190, [10, 2]), { roughness: .92 })
    const pt = (u, v) => { const t = u * Math.PI * 2, k = v * v * (3 - 2 * v), cx = Eb.cx + (Et.cx - Eb.cx) * k, cz = Eb.cz + (Et.cz - Eb.cz) * k
      const hold = .008 + .012 * Math.sin(v * Math.PI) + .003 * Math.sin(v * Math.PI * 6) * (1 - v) // arrugas
      const rx = Eb.rx + (Et.rx - Eb.rx) * k + hold, rz = Eb.rz + (Et.rz - Eb.rz) * k + hold
      return new V3(cx + Math.sin(t) * rx, yA + (yB - yA) * v, cz + Math.cos(t) * rz) }
    const tubo = M(rejilla(64, 14, pt), tela); tubo.material.side = THREE.DoubleSide; g.add(tubo)
    const borde = []; for (let i = 0; i < 64; i++) borde.push(pt(i / 64, 1)); g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(borde, true), 128, .0075, 8, true), tela))
    return { g } } })

// ================= COMPLEMENTOS NUEVOS (22/11/2026): capa de agua, cantimplora, pañuelo, vieira y farol =================
// Todo se mide en el cuerpo de CADA personaje (Lm) y se coloca a ras de la piel o la ropa: ni atraviesa ni flota.
const _s = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** radio de la elipse E en la direccion t (x = sen t, z = cos t) */
const elipseR = (E, t) => 1 / Math.hypot(Math.sin(t) / E.rx, Math.cos(t) / E.rz)
/** lo mas adelantado del cuerpo en una ventana (x, y); `fb` si no hay nada */
const frenteZ = (Lm, x, y, fb, dx = .022, dy = .02) => { const q = Lm.box(x - dx, x + dx, y - dy, y + dy, -9, 9, 'kc'); return q.n ? q.maxz : fb }
/** lo mas alto del cuerpo (hombro, brazo) en una columna (x, z) entre y0 e y1; -9 si no hay nada */
const cimaY = (Lm, x, z, y0, y1, dx = .03, dz = .04) => { const q = Lm.box(x - dx, x + dx, y0, y1, z - dz, z + dz, 'kc'); return q.n ? q.maxy : -9 }
const clara = (col, k = .25) => new THREE.Color(col).lerp(new THREE.Color(0xffffff), k)
const cintaPlana = (C, R, yF, alto, grueso, m) => { const pts = []; for (let i = 0; i < 72; i++) { const t = i / 72 * Math.PI * 2; pts.push(new V3(C.cx + Math.sin(t) * R(t), yF, C.cz + Math.cos(t) * R(t))) }
  const curva = new THREE.CatmullRomCurve3(pts, true), tubo = new THREE.TubeGeometry(curva, 144, 1, 4, true), pos = tubo.attributes.position, v = new V3(), cc = new V3()
  for (let i = 0; i < pos.count; i++) { const ring = Math.floor(i / 5); curva.getPointAt((ring % 145) / 144, cc); v.fromBufferAttribute(pos, i).sub(cc); pos.setXYZ(i, cc.x + v.x * grueso, cc.y + v.y * alto, cc.z + v.z * grueso) }
  tubo.computeVertexNormals(); return M(tubo, m) }

// ---- capa de agua: capa corta de plastico fino sobre los hombros, cerrada delante con corchetes, capucha caida a la espalda ----
// Una campana que parte del cuello y se abre sobre los hombros y los brazos (elipses medidas CON los brazos) hasta media
// espalda: queda por encima de las manos y no estorba al andar. Con mochila (`o.espalda`), el borde de atras sube por
// encima de ella y la capucha no se pone: la capa queda abierta por detras en vez de atravesar la mochila.
def('capa_agua', { label: 'Capa de agua', slot: 'cuello', occ: [], mount: 'bone', bone: 'Spine2', note: 'cuello', cam: Lm => ({ t: new V3(0, Lm.c.y - .02, 0), d: 1.7, az: .6, el: .1, fov: 28 }),
  build(Lm, o = {}) { const g = new THREE.Group(), ny = Lm.neck.y, esp = !!o.espalda, col = o.col || '#2c7a96'
    const pl = mat(col, { roughness: .24, metalness: .02, side: THREE.DoubleSide }), vivo = mat(clara(col, .3), { roughness: .3 }), broche = mat(0xd7dde2, { metalness: .7, roughness: .3 })
    const yN = ny + .002, yH = Lm.c.y - .14, yEsp = Lm.c.y + .19, E0 = Lm.anillo(ny - .005, ny + .035, .075, 'kc'), N = 7, sl = []
    for (let j = 0; j < N; j++) { const y = ny - .03 - (ny - .03 - yH) * j / (N - 1); sl.push({ y, E: Lm.anillo(y - .03, y + .03, .5, 'kc', true) }) }
    const en = (E, t, m) => { const r = elipseR(E, t) + m; return [E.cx + Math.sin(t) * r, E.cz + Math.cos(t) * r] }
    const P = (t, v) => { const yb = yH + (esp ? _s(.1, .7, -Math.cos(t)) * (yEsp - yH) : 0), y0 = yN + (yb - yN) * v + Math.pow(v, 3) * .01 * Math.sin(t * 7)
      const a = _s(0, .34, v), m = .016 + .014 * _s(.3, 1, v) + .005 * Math.sin(t * 8 + 1) * _s(.2, .6, v)
      let j = 0; while (j < N - 2 && y0 < sl[j + 1].y) j++
      const f = Math.min(1, Math.max(0, (sl[j].y - y0) / (sl[j].y - sl[j + 1].y))), A = en(sl[j].E, t, m), B = en(sl[j + 1].E, t, m), n = en(E0, t, .012)
      const x = n[0] + (A[0] + (B[0] - A[0]) * f - n[0]) * a, z = n[1] + (A[1] + (B[1] - A[1]) * f - n[1]) * a
      const ty = cimaY(Lm, x, z, Lm.c.y - .03, ny + .02), y1 = ty > -9 ? Math.max(y0, ty + (esp ? .034 : .017)) : y0
      return new V3(x, y1, z) }
    const nu = 72, nv = 18, cuerpo = M(rejilla(nu, nv, (u, v) => P(u * Math.PI * 2, v)), pl); g.add(cuerpo)
    // dobladillo
    const bor = []; for (let i = 0; i < nu; i++) bor.push(P(i / nu * Math.PI * 2, 1)); g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bor, true), nu * 2, .0035, 5, true), vivo))
    // cuello vuelto
    const cl = []; for (let i = 0; i < 48; i++) { const t = i / 48 * Math.PI * 2, r = elipseR(E0, t) + .018; cl.push(new V3(E0.cx + Math.sin(t) * r, yN + .012, E0.cz + Math.cos(t) * r)) } g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cl, true), 96, .0085, 7, true), pl))
    // cierre delante: tira y corchetes
    const fr = []; for (let i = 0; i <= 16; i++) fr.push(P(0, .1 + .9 * i / 16).add(new V3(0, 0, .002))); g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fr), 24, .003, 5), vivo))
    for (let i = 1; i < 6; i++) { const p = P(0, .1 + .9 * i / 6); const b = M(new THREE.SphereGeometry(.0055, 10, 6), broche, [p.x, p.y, p.z + .004]); b.scale.set(1, 1, .5); g.add(b) }
    // capucha caida: un saco aplanado sobre la espalda, con el borde de la cara enrollado
    if (!esp && !o.thumb) { const p = P(Math.PI, .2), h = new THREE.Group(); h.position.set(0, p.y - .01, p.z - .028); h.rotation.x = .12
      const sac = M(new THREE.SphereGeometry(1, 28, 20), pl); sac.scale.set(.07, .066, .034); h.add(sac)
      const ar = M(new THREE.TorusGeometry(1, .075, 7, 40), vivo, [0, .01, .008], [.35, 0, 0]); ar.scale.set(.07, .062, .6); h.add(ar)
      g.add(h) }
    return { g } } })

// ---- cantimplora: botella de ruta de acero con funda de neopreno, colgada al cinto del lado izquierdo ----
function cantimploraG(sz = 1) { const g = new THREE.Group(), acero = mat(0xaeb5bb, { metalness: .85, roughness: .32 }), funda = mat(0x2f5f8a, { roughness: .85 }), negro = mat(0x1b1d20, { roughness: .6 }), rojo = mat(0xc8402c, { roughness: .5 })
  g.add(M(smoothLathe([[0, 0], [.027, 0], [.0335, .012], [.0345, .05], [.0345, .14], [.032, .162], [.021, .178], [.0125, .186], [.0125, .196]].map(([r, y]) => [r * sz, y * sz]), 40, 32), acero))
  g.add(M(smoothLathe([[.0345, .004], [.0368, .006], [.0368, .1], [.0348, .102]].map(([r, y]) => [r * sz, y * sz]), 12, 32), funda))
  g.add(M(new THREE.CylinderGeometry(.0372 * sz, .0372 * sz, .006 * sz, 32), negro, [0, .002 * sz, 0]))
  for (const y of [.03, .055, .08]) g.add(M(new THREE.TorusGeometry(.0366 * sz, .0014 * sz, 5, 32), mat(0x234a6c, { roughness: .9 }), [0, y * sz, 0], [Math.PI / 2, 0, 0]))
  g.add(M(smoothLathe([[0, .192], [.0165, .192], [.0185, .198], [.0185, .212], [.0155, .218], [0, .218]].map(([r, y]) => [r * sz, y * sz]), 12, 24), negro))
  g.add(M(new THREE.TorusGeometry(.0125 * sz, .0022 * sz, 6, 20), rojo, [0, .2 * sz, 0]))
  return g }
def('cantimplora', { label: 'Cantimplora', slot: 'cintura', occ: [], mount: 'bone', bone: 'Hips', note: 'cintura', cam: Lm => ({ t: new V3(.12, Lm.hips.y - .06, .05), d: 1.2, az: 1.1, el: .1, fov: 28 }),
  build(Lm, o = {}) { if (o.thumb) return { g: cantimploraG(1) }
    const g = new THREE.Group(), yF = Lm.hips.y + .055, C = Lm.contorno(yF - .03, yF + .03), R = t => C.r(t) + .006, cuero = tmat(T.leather('#5a3a22', 195, [8, 1]), { roughness: .8 })
    g.add(cintaPlana(C, R, yF, .0155, .0035, cuero))
    g.add(M(new RoundedBoxGeometry(.03, .024, .006, 2, .002), brass(), [C.cx, yF, C.cz + R(0) + .004]))
    // la botella cuelga a un lado, apartada de la cadera lo justo
    const zb = C.cz + .03, bx = Lm.box(0, .5, yF - .27, yF - .02, zb - .05, zb + .05, 'kc'), xOut = Math.max(bx.n ? bx.maxx : .2, C.cx + R(Math.PI / 2)), sz = 1, rb = .0372 * sz
    const x = xOut + rb + .006, yTop = yF - .045, bot = cantimploraG(sz); bot.position.set(x, yTop - .218 * sz, zb); g.add(bot)
    // el lazo de cuero del cinto a la anilla del tapon
    g.add(M(tubeG([[C.cx + Math.sin(1.45) * R(1.45), yF - .004, C.cz + Math.cos(1.45) * R(1.45)], [(x + xOut) / 2, yF - .02, zb], [x, yTop - .016 * sz, zb]], .0026, 12, 5), cuero))
    return { g } } })

// ---- pañuelo triangular de cuello: banda al cuello, la punta cae sobre el pecho y el nudo queda en la nuca ----
function texPanuelo(base) { return tex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const R = rng(196)
  g.fillStyle = 'rgba(255,244,222,.82)'; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { g.beginPath(); g.arc((i + (j % 2 ? .5 : 0)) * 32 + 16, j * 32 + 16, 4.2, 0, 7); g.fill() }
  for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(0,0,0,${.04 + R() * .05})`; g.fillRect(0, y, w, 1) }
  for (let i = 0; i < 3000; i++) { g.fillStyle = R() < .5 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.06)'; g.fillRect(R() * w, R() * h, 1, 1) } }, [1, 1]) }
def('panuelo_cuello', { label: 'Pañuelo de cuello', slot: 'cuello', occ: [], mount: 'bone', bone: 'Spine2', note: 'cuello', cam: Lm => ({ t: new V3(0, Lm.neck.y - .03, Lm.headZ + .02), d: .95, az: .5, el: .1, fov: 28 }),
  build(Lm, o = {}) { const g = new THREE.Group(), ny = Lm.neck.y, col = o.col || '#c9962b', tela = tmat(texPanuelo(col), { roughness: .9, side: THREE.DoubleSide })
    // el ancho se mide en el cuello (no en los hombros): rodaja estrecha (|x| < 8 cm) a media altura del cuello
    const yb = ny + .012, E = Lm.anillo(ny - .012, ny + .036, .08, 'kc'), m = .01, rx = E.rx + m, rz = E.rz + m
    const bandaP = (t, v) => { const bul = .005 * Math.sin(v * Math.PI), r = elipseR(E, t) + m + bul, dip = .014 * _s(-.2, 1, Math.cos(t))
      return new V3(E.cx + Math.sin(t) * r, yb + .017 - v * .034 - dip, E.cz + Math.cos(t) * r) }
    g.add(M(rejilla(64, 5, (u, v) => bandaP(u * Math.PI * 2, v)), tela))
    // la punta sobre el pecho: triangulo que sigue la forma del cuerpo
    const L = .105, W = .068, ring = (x, y) => E.cz + rz * Math.sqrt(Math.max(0, 1 - ((x - E.cx) / rx) ** 2)) + .004
    const tri = rejilla(20, 12, (u, v) => { const x = (u - .5) * 2 * W * (1 - v * .96), y = yb - .012 - v * L - .008 * (1 - Math.abs(u - .5) * 2) * v
      const z = Math.max(frenteZ(Lm, x, y, ring(x, y), .02, .022) + .006, v < .12 ? ring(x, y) : -9) + .004 * Math.sin(u * Math.PI * 3) * v
      return new V3(x, y, z) }); g.add(M(tri, tela))
    // nudo en la nuca con dos puntas
    const zn = E.cz - rz - .006, nudo = M(new THREE.SphereGeometry(.017, 14, 10), tela, [E.cx, yb, zn]); nudo.scale.set(1.15, .8, .7); g.add(nudo)
    for (const [dx, gi] of [[-.012, .16], [.012, -.16]]) { const p = M(new RoundedBoxGeometry(.026, .06, .005, 2, .002), tela, [E.cx + dx, yb - .042, zn - .008], [0, 0, gi]); g.add(p) }
    return { g } } })

// ---- vieira del Camino: la concha colgada de un cordon que da la vuelta al cuello y cae en V sobre el pecho ----
def('vieira', { label: 'Vieira', slot: 'cuello', occ: [], mount: 'bone', bone: 'Spine2', note: 'cuello', cam: Lm => ({ t: new V3(0, Lm.neck.y - .13, Lm.headZ + .08), d: 1.0, az: .5, el: .08, fov: 28 }),
  build(Lm, o = {}) { const k = Math.min(1.15, Math.max(.9, Lm.k)), R = .037 * k, cordon = mat(0x7a2a22, { roughness: .9 })
    if (o.thumb) { const g = new THREE.Group(), s = scallop(R * 1.6); s.rotation.z = Math.PI; g.add(s); return { g } }
    const g = new THREE.Group(), ny = Lm.neck.y, yEye = ny - .15, E = Lm.anillo(ny - .045, ny - .005, .09, 'kc'), pts = [], N = 64
    for (let i = 0; i < N; i++) { const tt = i / N * Math.PI * 2 - Math.PI, r = elipseR(E, tt) + .008, w = _s(1.35, .1, Math.abs(tt))
      let x = E.cx + Math.sin(tt) * r, z = E.cz + Math.cos(tt) * r, y = ny - .018
      const ty = cimaY(Lm, x, z, ny - .14, ny + .02, .02, .03); if (ty > -9) y = Math.max(y, ty + .005)
      x = E.cx + (x - E.cx) * (1 - .8 * w); y = y + (yEye - y) * Math.pow(w, 1.3); if (w > 0) z = Math.max(z, frenteZ(Lm, x, y, z, .02, .02) + .006)
      pts.push(new V3(x, y, z)) }
    g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 160, .0028, 6, true), cordon))
    const zT = frenteZ(Lm, 0, yEye, E.cz + E.rz, .03, .02), zB = frenteZ(Lm, 0, yEye - 2 * R, zT, .03, .02), sc = scallop(R)
    sc.rotation.set(-Math.atan((zB - zT) / (2 * R)), 0, Math.PI); sc.position.set(0, yEye + .002, Math.max(zT, zB) + .008); g.add(sc)
    g.add(M(new THREE.TorusGeometry(.0042, .0013, 6, 14), cordon, [0, yEye + .004, Math.max(zT, zB) + .008]))
    return { g } } })

/** Objetos de mano hechos por codigo: el agarre horneado que toman prestado y su construccion (una vez, compartida). */
export const MANO_PROCEDURAL = { sacho: { agarre: 'bordon', crear: sacho }, hacha: { agarre: 'bordon', crear: hacha }, maza: { agarre: 'bordon', crear: maza }, baston: { agarre: 'bordon', crear: baston }, linterna: { agarre: 'bordon', crear: linterna }, farol: { agarre: 'bordon', crear: farol } }
const _hechos = {}
/** El objeto listo para colgar (comparte geometria y materiales entre avatares: no se libera). */
export function objetoDeMano(n) { return (_hechos[n] = _hechos[n] || MANO_PROCEDURAL[n].crear()).clone(true) }
