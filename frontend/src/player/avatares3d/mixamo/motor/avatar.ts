/* eslint-disable */
// @ts-nocheck
// GENERADO por frontend/scripts/portar-motor-mixamo.mjs a partir de
// sim/playwright-bench/harness/mixamo4/avatar.js. NO se edita a mano: se vuelve a generar.
// Avatar completo = Motor (animacion, gestos, objetos de mano horneados en Blender) + aspecto
// (tinte de ropa y pelo por shader) + complementos que NO se agarran (casco, boina, sombrero,
// mochilas, zocas), colocados con las medidas del cuerpo.
//
// Las medidas (cabeza, hombros, espalda, pies) se toman UNA vez por personaje, en reposo, y se
// reutilizan; lo que se construye de cada complemento (geometria y materiales) tambien se guarda
// y cada avatar recibe una copia que lo comparte. Lo compartido no se libera nunca.
import { THREE, V3 } from './stage'
import { Motor, HOLD_COVER } from './motor'
import { look, lookDoble, recortar, suavizar } from './look'
import { ITEMS, peloProcedural, peloMaterial } from './acc'
import { fusionar } from './fusion'

const CAMPOS_U = ['hue', 'sat', 'val', 'amt']
const copiaU = S => ({ hue: S.hue.value, sat: S.sat.value, val: S.val.value, amt: S.amt.value, tint: S.tint.value.clone(), plO: S.plO.value })
const igualU = (c, S) => CAMPOS_U.every(k => c[k] === S[k].value) && c.tint.equals(S.tint.value) && c.plO === S.plO.value
const ponerU = (S, c) => { for (const k of CAMPOS_U) S[k].value = c[k]; S.tint.value.copy(c.tint) }
const mezclaU = (S, a, b, k) => { for (const n of CAMPOS_U) S[n].value = a[n] + (b[n] - a[n]) * k; S.tint.value.lerpColors(a.tint, b.tint, k) }
export const OBJETOS_DE_MANO = new Set(Object.keys(HOLD_COVER))
/**
 * Prendas que son UNA malla con dos partes: la de abajo lleva el color del pantalon. `corte` = altura (m, sobre los
 * pies, en reposo) donde cambia de una a otra. Ch02: sudadera y pantalon corto en la misma malla.
 */
export const DOS_PRENDAS = { Ch02: { Cloth: 0.955 } }
/**
 * Calzado en dos tonos (30/11): la suela es lo que queda por debajo de esta altura (m) sobre el punto mas bajo del
 * zapato. Se puede afinar por personaje si una suela es mas gruesa o mas fina.
 */
export const SUELA = { _: 0.022 }
/** Radio con que se cuentan las vueltas de los estampados (ver PATRON en look.js): 2*pi*r da un numero entero de cuadros. */
const VUELTA_TRONCO = 1 / (2 * Math.PI), VUELTA_BRAZO = 0.3 / (2 * Math.PI)
/** Prendas que van DEBAJO de otra que ya lleva el color de arriba: conservan el suyo (la camisa bajo la americana). */
const DEBAJO = { Ch23: ['Shirt'] }
const CUERPOS = {}            // id -> { snap, lm }
const COMPLEMENTOS = {}       // id|nombre|opciones -> resultado de ITEMS[nombre].build
let SOMBRA = null             // sombra de mancha compartida

function sombra() {
  if (SOMBRA || typeof document === 'undefined') return SOMBRA
  const cv = document.createElement('canvas'); cv.width = cv.height = 128
  const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62)
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
  const geo = new THREE.PlaneGeometry(1, 1)
  const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false })
  return SOMBRA = { geo, mat }
}

export class Avatar extends Motor {
  constructor(id, shared, hold, scene, opts = {}) {
    super(id, shared, hold, scene, opts)
    this.clasificar()
    // borde del pelo suavizado; `opts.a2c === false` si quien lo pinta no tiene multimuestreo
    for (const p of this.parts) if (p.role === 'hair' || p.role === 'lash') suavizar(p.mat, opts.a2c !== false)
    this.acc = []            // complementos fuera de la mano: { name, objs:[Group] }
    this.ocultas = []        // mallas que un complemento esconde (pelo bajo el casco, zapatos bajo las zocas)
    this.post = (dt) => { this.actualizarRecorte(); if (this.cruzando) this.pasoCruce(dt) }
    this.update(1 / 60)      // pose de reposo (idle) antes de medir
    this.medir()
    this.ponerPelo()
    const s = sombra()
    if (s) { this.blob = new THREE.Mesh(s.geo, s.mat); this.blob.rotation.x = -Math.PI / 2; this.blob.position.y = 0.01; this.blob.scale.setScalar(1.1); this.blob.renderOrder = -1; this.root.add(this.blob) }
  }

  // ---------- partes del cuerpo por papel (piel, ropa, pelo, pestanas, zapatos) ----------
  clasificar() {
    const id = this.id; this.parts = []; this.piezas = []
    for (const n of this.meshes) {
      let kind = 'c'; const key = n.name.replace(id + '_', '')
      for (const m of [].concat(n.material)) {
        const nm = n.name + ' ' + m.name
        const role = /lash/i.test(nm) ? 'lash' : /hair|beard|brow/i.test(nm) ? 'hair' : (/^body/i.test(key) || (n.name === id && /body$/i.test(m.name))) ? 'skin' : 'cloth'
        if (role === 'hair') kind = 'h'; else if (role === 'skin') kind = 'k'; else if (role === 'lash') kind = 'x'; else if (/^(Sneakers|Shoes|Heels|Boots?)$/i.test(key)) kind = 's'
        this.parts.push({ mesh: n, mat: m, role, key, kind })
      }
      this.piezas.push({ mesh: n, kind, key })
    }
  }

  /**
   * Pelo procedural para el personaje al que el modelo no trae malla de pelo (Ch01, Xoan: venia calvo). Va en el hueso
   * de la cabeza, cuenta como pelo (tinte `hair`, recorte bajo los tocados, se esconde con ellos) y su geometria
   * se hace una vez por personaje y se comparte.
   */
  ponerPelo() {
    if (this.parts.some(p => p.role === 'hair' && /^hair$/i.test(p.key))) return
    const c = CUERPOS[this.id]; if (!c.pelo) c.pelo = peloProcedural(this.lm)
    const mat = peloMaterial(), mesh = new THREE.Mesh(c.pelo, mat), hd = new THREE.Group()
    mesh.castShadow = true; hd.add(mesh); this.mountBone(hd, 'Head')
    this.parts.push({ mesh, mat, role: 'hair', key: 'hair', kind: 'h' }); this.piezas.push({ mesh, kind: 'h', key: 'hair' })
  }

  // ---------- medidas del cuerpo (una vez por personaje) ----------
  medir() {
    const c = CUERPOS[this.id]
    if (c) { this.snap = c.snap; this.lm = c.lm; return }
    this.root.updateMatrixWorld(true)
    this.snap = { lean: this.lean.matrixWorld.clone(), bones: {} }
    for (const n in this.bones) this.snap.bones[n] = this.bones[n].matrixWorld.clone()
    const lp0 = n => this.lean.worldToLocal(new V3().setFromMatrixPosition(this.snap.bones['mixamorig' + n]))
    const v = new V3(), usadas = this.piezas.filter(p => p.kind !== 'x')
    const total = usadas.reduce((a, p) => a + p.mesh.geometry.attributes.position.count, 0)
    const X = new Float32Array(total), Y = new Float32Array(total), Z = new Float32Array(total), K = new Array(total), B = new Uint8Array(total)   // B: 1 = brazo
    let w = 0
    const dos = DOS_PRENDAS[this.id] || {}
    const est = []   // prendas con estampado posible: { p, w0, n }
    for (const p of usadas) { p.mesh.skeleton.update(); const n = p.mesh.geometry.attributes.position.count, w0 = w
      // la suela del zapato (dos tonos) es la parte de abajo de una malla de dos partes, como el pantalon corto de Ch02
      let suela
      if (p.kind === 's') { let mn = 9; for (let i = 0; i < n; i++) { p.mesh.getVertexPosition(i, v); v.applyMatrix4(p.mesh.matrixWorld); this.lean.worldToLocal(v); if (v.y < mn) mn = v.y } suela = mn + (SUELA[this.id] ?? SUELA._) }
      const corte = dos[p.key] ?? suela, ancho = suela !== undefined && dos[p.key] === undefined ? .006 : .024, ropa = corte !== undefined && !p.mesh.geometry.attributes.aRopa ? new Float32Array(n) : null
      const si = p.mesh.geometry.attributes.skinIndex, sw = p.mesh.geometry.attributes.skinWeight, huesos = p.mesh.skeleton.bones, brazo = huesos.map(b => /Arm|Hand|Shoulder/.test(b.name))
      for (let i = 0; i < n; i++) { p.mesh.getVertexPosition(i, v); v.applyMatrix4(p.mesh.matrixWorld); this.lean.worldToLocal(v); X[w] = v.x; Y[w] = v.y; Z[w] = v.z; K[w] = p.kind
        if (si && sw) { let mj = 0, mw = -1; for (let k = 0; k < 4; k++) { const wk = sw.getComponent(i, k); if (wk > mw) { mw = wk; mj = si.getComponent(i, k) } } B[w] = brazo[mj] ? 1 : 0 }
        w++
        if (ropa) { const t = Math.min(1, Math.max(0, (corte + ancho / 2 - v.y) / ancho)); ropa[i] = t * t * (3 - 2 * t) } }
      if (ropa) p.mesh.geometry.setAttribute('aRopa', new THREE.BufferAttribute(ropa, 1))
      if (p.kind === 'c' && !p.mesh.geometry.attributes.aEst) est.push({ p, w0, n }) }
    this.estampar(est, X, Y, Z, B, total, lp0('Spine2'))
    // la piel de la cabeza (para encajar los tocados: ver ajusteCabeza en acc.js)
    const nk = [], yCuello = lp0('Neck').y + .02; for (let i = 0; i < total; i++) if (K[i] === 'k' && Y[i] > yCuello) nk.push(X[i], Y[i], Z[i])
    const box = (x0, x1, y0, y1, z0, z1, ks = 'kc') => { const o = { minx: 9, maxx: -9, miny: 9, maxy: -9, minz: 9, maxz: -9, n: 0 }
      for (let i = 0; i < total; i++) { const x = X[i], y = Y[i], z = Z[i]; if (x < x0 || x > x1 || y < y0 || y > y1 || z < z0 || z > z1 || !ks.includes(K[i])) continue
        o.n++; if (x < o.minx) o.minx = x; if (x > o.maxx) o.maxx = x; if (y < o.miny) o.miny = y; if (y > o.maxy) o.maxy = y; if (z < o.minz) o.minz = z; if (z > o.maxz) o.maxz = z } return o }
    const lp = lp0
    const c0 = lp('Spine2'), shL = lp('LeftArm'), shR = lp('RightArm'), neck = lp('Neck')
    const Lm = { box, c: c0, shL, shR, neck, shW: (shL.x - shR.x) / 2, mouthY: 0 }
    Lm.headPts = Float32Array.from(nk); Lm.hips = lp('Hips'); Lm.spine = lp('Spine')
    Lm.k = Math.min(1.25, Math.max(.85, Lm.shW / .19))
    Lm.backZ = (x0, x1, y0, y1) => { const o = box(x0, x1, -9, 9, -9, 9, 'kc'); const q = box(x0, x1, y0, y1, -9, 9, 'kc'); return q.n ? q.minz : o.minz }
    Lm.frontZ = (x0, x1, y0, y1) => { const q = box(x0, x1, y0, y1, -9, 9, 'kc'); return q.n ? q.maxz : .1 }
    Lm.topY = (x0, x1, z0, z1, ymin = 0, ymax = ymin + .2) => { const q = box(Math.min(x0, x1), Math.max(x0, x1), ymin, ymax, z0, z1, 'kc'); return q.n ? q.maxy : c0.y + .12 }
    Lm.topShL = Lm.topY(.1, .2, -.05, .05, c0.y - .02); Lm.topShR = Lm.topY(-.2, -.1, -.05, .05, c0.y - .02)
    const hb = box(-.07, .07, neck.y + .05, 9, -.3, .3, 'k'), hh = box(-.07, .07, neck.y + .05, 9, -.3, .3, 'kch')
    Lm.topB = hb.maxy; Lm.topH = hh.maxy; Lm.top = Lm.topH
    // el pelo de la cabeza (sin barba: por encima de la boca), para encajar los tocados tambien al pelo (ajusteCabeza)
    { const nh = []; for (let i = 0; i < total; i++) if (K[i] === 'h' && Y[i] > Lm.topB - .14) nh.push(X[i], Y[i], Z[i]); Lm.hairPts = Float32Array.from(nh) }
    const band = (top, ks) => box(-1, 1, top - .1, top - .08, -.4, .4, ks); const bB = band(Lm.topB, 'k'), bH = band(Lm.topH, 'kh')
    Lm.headRb = (bB.maxx - bB.minx) / 2; Lm.headRh = (bH.maxx - bH.minx) / 2; Lm.headZ = (bH.minz + bH.maxz) / 2
    Lm.mouthY = Lm.topB - .165; const mq = box(-.02, .02, Lm.mouthY - .01, Lm.mouthY + .01, -9, 9, 'k'); Lm.mouthZ = mq.n ? mq.maxz : Lm.headZ + .09
    Lm.hipW = box(-1, 1, .5, .62, -.3, .3, 'kc').maxx
    // contorno del cuerpo (sin los brazos) entre dos alturas: elipse que lo envuelve, para fajas y cinturones
    Lm.anillo = (y0, y1, xMax = .4, ks = 'kc', brazos = false) => { let minx = 9, maxx = -9, minz = 9, maxz = -9
      for (let i = 0; i < total; i++) { const y = Y[i]; if (y < y0 || y > y1 || (B[i] && !brazos) || Math.abs(X[i]) > xMax || !ks.includes(K[i])) continue; const x = X[i], z = Z[i]; if (x < minx) minx = x; if (x > maxx) maxx = x; if (z < minz) minz = z; if (z > maxz) maxz = z }
      if (minx > maxx) return { cx: 0, cz: 0, rx: .16, rz: .11 }
      const cx = (minx + maxx) / 2, cz = (minz + maxz) / 2, rx = (maxx - minx) / 2, rz = (maxz - minz) / 2; let s = 1
      for (let i = 0; i < total; i++) { const y = Y[i]; if (y < y0 || y > y1 || (B[i] && !brazos) || Math.abs(X[i]) > xMax || !ks.includes(K[i])) continue; s = Math.max(s, ((X[i] - cx) / rx) ** 2 + ((Z[i] - cz) / rz) ** 2) }
      s = Math.sqrt(s); return { cx, cz, rx: rx * s, rz: rz * s } }
    // contorno del cuerpo por angulos (36 sectores, sin brazos): lo que mide de radio cada lado, suavizado
    Lm.contorno = (y0, y1) => { const E = Lm.anillo(y0, y1), N = 36, r = new Float32Array(N)
      for (let i = 0; i < total; i++) { const y = Y[i]; if (y < y0 || y > y1 || B[i] || !'kc'.includes(K[i])) continue; const dx = X[i] - E.cx, dz = Z[i] - E.cz, t = Math.atan2(dx, dz)
        const k = ((Math.round(t / (Math.PI * 2) * N) % N) + N) % N, d = Math.hypot(dx, dz); if (d > r[k]) r[k] = d }
      for (let k = 0; k < N; k++) if (!r[k]) r[k] = Math.hypot(Math.sin(k / N * Math.PI * 2) * E.rx, Math.cos(k / N * Math.PI * 2) * E.rz)
      const sm = Float32Array.from(r, (_, k) => Math.max(r[k], (r[(k + 1) % N] + r[(k + N - 1) % N]) / 2))
      return { cx: E.cx, cz: E.cz, r: (t) => { const f = ((t / (Math.PI * 2) * N) % N + N) % N, i = Math.floor(f), u = f - i; return sm[i] * (1 - u) + sm[(i + 1) % N] * u } } }
    Lm.foot = {}; for (const [s, side] of [[1, 'L'], [-1, 'R']]) { const sb = box(s > 0 ? 0 : -1, s > 0 ? 1 : 0, -1, .3, -.5, .8, 's'), kb = box(s > 0 ? 0 : -1, s > 0 ? 1 : 0, -1, .13, sb.n ? sb.minz : -.1, sb.n ? sb.maxz : .2, 'k')
      const fb = sb.n ? sb : { minx: s * .06, maxx: s * .15, minz: -.04, maxz: .22, maxy: .08, n: 0 }
      Lm.foot[side] = { len: fb.maxz - fb.minz + .012, w: fb.maxx - fb.minx + .008, cx: (fb.minx + fb.maxx) / 2, z0: fb.minz - .014, top: kb.n ? Math.max(.02, kb.miny) : .04, hasShoe: sb.n > 0, hasFoot: kb.n > 0 } }
    this.lm = Lm
    CUERPOS[this.id] = { snap: this.snap, lm: Lm }
  }
  /**
   * Coordenadas de los estampados (`aEst`, ver PATRON en look.js) de cada prenda, en reposo y en metros: x = vuelta
   * alrededor del tronco (0 en el centro del pecho; en las mangas, alrededor del brazo +10) y y = altura sobre el pecho. La vuelta se cuenta con un radio fijo para que dar la
   * vuelta entera sea un numero entero de cuadros: la costura (en la espalda y por dentro del brazo) casi no se nota.
   */
  estampar(est, X, Y, Z, B, total, c0) {
    if (!est.length) return
    // centro de cada brazo por franjas de 3 cm (los brazos cuelgan en reposo: cada franja es casi un circulo)
    const franjas = new Map(), clave = (i) => (X[i] > 0 ? 'L' : 'R') + Math.floor(Y[i] / .03)
    for (let i = 0; i < total; i++) { if (!B[i]) continue; const k = clave(i), f = franjas.get(k) || { x: 0, z: 0, n: 0 }; f.x += X[i]; f.z += Z[i]; f.n++; franjas.set(k, f) }
    for (const { p, w0, n } of est) {
      const a = new Float32Array(n * 2)
      for (let j = 0; j < n; j++) { const i = w0 + j, f = B[i] ? franjas.get(clave(i)) : null
        // mangas: +10 (multiplo de todos los periodos) para que la franja, el escudo o el numero no salgan en el brazo
        a[j * 2] = f ? 10 + Math.atan2(X[i] - f.x / f.n, Z[i] - f.z / f.n) * VUELTA_BRAZO : Math.atan2(X[i] - c0.x, Z[i] - c0.z) * VUELTA_TRONCO
        a[j * 2 + 1] = Y[i] - c0.y }
      p.mesh.geometry.setAttribute('aEst', new THREE.BufferAttribute(a, 2))
    }
  }
  mountBone(obj, boneName) { const loc = this.snap.bones['mixamorig' + boneName].clone().invert().multiply(this.snap.lean); loc.decompose(obj.position, obj.quaternion, obj.scale); this.bones['mixamorig' + boneName].add(obj) }

  // ---------- aspecto ----------
  /**
   * Cruce de color al cambiar de prenda (solo si quien lo pinta pone `cruce` en segundos: la tienda). Los materiales ya son
   * propios del avatar: se mueven los uniformes del tinte (los mismos que `look`) y `emissive` para un destello breve; no se
   * crea ningun material ni textura. Lo avanza `post`, dentro del bucle de la escena.
   */
  setLook(l) {
    const dur = this.cruce > 0 ? this.cruce : 0
    if (dur && this.cruzando) this.acabarCruce()
    const antes = dur ? this.parts.filter(p => p.mat.userData.rc).map(p => ({ p, a: copiaU(p.mat.userData.rc.a), b: copiaU(p.mat.userData.rc.b) })) : null
    this.ponerLook(l)
    if (!antes) return
    const lista = []
    for (const e of antes) {
      const U = e.p.mat.userData.rc
      if (igualU(e.a, U.a) && igualU(e.b, U.b)) continue
      const h = { m: e.p.mat, U, de: e, a: copiaU(U.a), b: copiaU(U.b), e0: e.p.mat.emissive ? e.p.mat.emissive.clone() : null }
      h.liso = !e.a.plO && !h.a.plO && !e.b.plO && !h.b.plO   // a cuadros: sin cruce de color, solo destello
      if (h.liso) { ponerU(U.a, e.a); ponerU(U.b, e.b) }
      lista.push(h)
    }
    if (lista.length) this.cruzando = { lista, t: 0, dur }
  }
  pasoCruce(dt) {
    const C = this.cruzando; if (!C) return
    C.t += dt; const k = Math.min(1, C.t / C.dur), e = k * k * (3 - 2 * k), flash = Math.sin(Math.PI * k) * 0.15
    for (const h of C.lista) {
      if (h.liso) { mezclaU(h.U.a, h.de.a, h.a, e); mezclaU(h.U.b, h.de.b, h.b, e) }
      if (h.e0) h.m.emissive.copy(h.e0).addScalar(flash)
    }
    if (k >= 1) this.acabarCruce()
  }
  acabarCruce() {
    const C = this.cruzando; if (!C) return; this.cruzando = null
    for (const h of C.lista) { if (h.liso) { ponerU(h.U.a, h.a); ponerU(h.U.b, h.b) } if (h.e0) h.m.emissive.copy(h.e0) }
  }
  ponerLook(l) {
    const dos = DOS_PRENDAS[this.id] || {}, debajo = DEBAJO[this.id] || []
    for (const p of this.parts) { if (p.role === 'skin' || p.role === 'lash') continue
      if (p.role === 'hair') { look(p.mat, l.hair); continue }
      const k = p.key
      if (debajo.includes(k)) continue
      if (dos[k] !== undefined) { if (!(p.mat.defines && p.mat.defines.RC_DOS)) lookDoble(p.mat); look(p.mat, l.top, l.pants) }
      else if (/^(Shirt|Hoodie|Hoody|Cloth|Sweater|Suit)$/.test(k) || (k === this.id && /body1/i.test(p.mat.name))) look(p.mat, l.top)
      else if (/^_?Pants$/.test(k)) look(p.mat, l.pants)
      else if (/^(Sneakers|Shoes|Heels)$/.test(k)) {
        // dos tonos (30/11): la suela con su color (la malla ya lleva `aRopa`, ver medir)
        if (l.sole && p.mesh.geometry.attributes.aRopa) { if (!(p.mat.defines && p.mat.defines.RC_DOS)) lookDoble(p.mat); look(p.mat, l.shoes, l.sole) }
        else look(p.mat, l.shoes) } }
  }

  // ---------- complementos ----------
  addAcc(name, o = {}) {
    const D = ITEMS[name]; if (!D) return
    const clave = this.id + '|' + name + '|' + JSON.stringify(o)
    let res = COMPLEMENTOS[clave]
    if (!res) { res = COMPLEMENTOS[clave] = D.build(this.lm, o); for (const p of res.parts || [res]) fusionar(p.g) }   // una vez por personaje y opciones
    const parts = res.parts || [{ g: res.g, bone: D.mount === 'lean' ? null : D.bone }], rec = { name, objs: [] }
    for (const p of parts) { const hd = new THREE.Group(); hd.add(p.g.clone(true)); if (p.bone) this.mountBone(hd, p.bone); else this.lean.add(hd); rec.objs.push(hd); hd.traverse(m => { if (m.isMesh) m.castShadow = true })
      // tocado: el pelo que quedaria dentro no se pinta (ver look.js, recortar)
      if (res.recorte && !this.recorte) { const marco = new THREE.Object3D(); marco.position.copy(res.recorte.pos); marco.rotation.copy(res.recorte.rot || new THREE.Euler()); hd.add(marco); this.recorte = { marco, r: res.recorte.r } } }
    for (const h of res.hide || []) for (const m of this.piezas) if ((h === 'hair' && m.kind === 'h' && !/beard/i.test(m.key)) || (h === 'shoe' && m.kind === 's' && this.lm.foot.L.hasFoot)) { if (m.mesh.visible) { m.mesh.visible = false; this.ocultas.push(m.mesh) } }
    this.acc.push(rec)
  }
  quitarAcc() {
    for (const rec of this.acc) for (const g of rec.objs) g.parent && g.parent.remove(g)
    this.acc = []; for (const m of this.ocultas) m.visible = true; this.ocultas = []
    if (this.recorte) { this.recorte = null; for (const p of this.pelo()) recortar(p.mat, null) }
  }
  /** Las mallas de pelo de cabeza (no la barba, ni las cejas ni las pestanas). */
  pelo() { return this.parts.filter(p => p.role === 'hair' && /^hair$/i.test(p.key)) }
  /** Cada fotograma: lleva el recorte del pelo al sitio del tocado (sigue a la cabeza). */
  actualizarRecorte() {
    const R = this.recorte; if (!R) return
    const inv = R.marco.matrixWorld.clone().invert()
    for (const p of this.pelo()) recortar(p.mat, inv.clone().multiply(p.mesh.matrixWorld), R.r)
  }
  /** Los objetos de mano ya puestos del todo (al crear un avatar: que no aparezca guardandolos o sacandolos). */
  fijarObjetos() { for (const it of Object.values(this.items)) it.k = it.target; this.agarres(); for (const g in this.hw) this.hw[g] = this.hwT[g]; this.update(1 / 60) }
  /** Pone exactamente estos complementos (quita los que sobran, el resto no se toca). `opts[nombre]` = opciones de construccion. */
  setItems(list, opts = {}) {
    // la capa de agua se adapta a lo que lleve a la espalda (mochila, escudo): borde de atras alto y sin capucha
    if (list.includes('capa_agua')) opts = Object.assign({}, opts, { capa_agua: { espalda: list.some(n => ITEMS[n] && ITEMS[n].slot === 'espalda') } })
    const mano = list.filter(n => OBJETOS_DE_MANO.has(n)), resto = list.filter(n => !OBJETOS_DE_MANO.has(n))
    // un objeto que se estaba guardando y se vuelve a pedir: se queda
    this.equip(mano)
    const quiero = resto.map(n => n + JSON.stringify(opts[n] || {})).join(',')
    if (quiero !== this.quieroAcc) {
      this.quitarAcc(); this.quieroAcc = quiero
      for (const n of [...resto].sort((a, b) => (a === 'zocas' ? -1 : 0) - (b === 'zocas' ? -1 : 0))) this.addAcc(n, opts[n] || {})
    }
  }
  clearItems() { this.setItems([]) }
  advance(sec, dt = 1 / 30) { for (let t = 0; t < sec; t += dt) this.update(dt) }
}
