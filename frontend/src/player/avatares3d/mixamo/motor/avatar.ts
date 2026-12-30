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
import { Motor, HOLD_COVER, POSES, porteCon, sitioDelPorte } from './motor'
import { look, lookDoble, recortar, suavizar } from './look'
import { ITEMS } from './acc'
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
export const DOS_PRENDAS = {}
/**
 * 27/12: de los ojos a lo alto de la cabeza (m), medido en cada cuerpo. En un craneo son unos 12,5 cm; lo que pasa de ahi es
 * peinado esculpido en la propia cabeza (la cresta de Ch26, el afro de Ch08), y los tocados tienen que contar con el (ajusteCabeza).
 */
export const ALTO_DE_OJOS = { Ch01: 0.126, Ch02: 0.142, Ch08: 0.165, Ch21: 0.133, Ch22: 0.143, Ch23: 0.147, Ch26: 0.167, Ch28: 0.136, Ch31: 0.141, Ch37: 0.144 }
/**
 * Calzado en dos tonos (30/11): la suela es lo que queda por debajo de esta altura (m) sobre el punto mas bajo del
 * zapato. Se puede afinar por personaje si una suela es mas gruesa o mas fina.
 */
export const SUELA = { _: 0.022 }
/** Radio con que se cuentan las vueltas de los estampados (ver PATRON en look.js): 2*pi*r da un numero entero de cuadros. */
const VUELTA_TRONCO = 1 / (2 * Math.PI), VUELTA_BRAZO = 0.3 / (2 * Math.PI)
/** Prendas que van DEBAJO de otra que ya lleva el color de arriba: conservan el suyo (la camisa bajo la americana). */
const DEBAJO = {}
/**
 * 26/12 «pantalones raros»: al mover la cadera, la cintura del pantalon asomaba a manchas por el polo. Los triangulos del
 * pantalon que quedan enteros DEBAJO de la prenda de arriba no se ven nunca: fuera (ni asoman ni se dibujan). Por sectores
 * alrededor de la cadera; donde la camisa va por dentro, el pantalon esta mas afuera y no se toca.
 */
export function quitarLoTapado(prendas, X, Y, Z, B, cadera, margen = .002) {
  const S = 36, sector = i => Math.floor((Math.atan2(X[i] - cadera.x, Z[i] - cadera.z) / (2 * Math.PI) + 1) * S) % S, radio = i => Math.hypot(X[i] - cadera.x, Z[i] - cadera.z)
  const pantalon = prendas.find(t => /^_?Pants$/.test(t.p.key)), g = pantalon && pantalon.p.mesh.geometry
  if (!g || !g.index || g.userData.sinTapado) return 0
  const bajo = new Array(S).fill(9), rArriba = new Array(S).fill(0), rPant = new Array(S).fill(0)
  const recorre = (t, f) => { for (let i = t.w0; i < t.w0 + t.n; i++) if (!B[i]) f(i, sector(i)) }
  const arriba = prendas.filter(t => t !== pantalon)
  for (const t of arriba) recorre(t, (i, s) => { bajo[s] = Math.min(bajo[s], Y[i]) })
  // lo mas afuera de cada uno en los 6 cm de encima del bajo
  for (const t of arriba) recorre(t, (i, s) => { if (Y[i] < bajo[s] + .06) rArriba[s] = Math.max(rArriba[s], radio(i)) })
  recorre(pantalon, (i, s) => { if (Y[i] > bajo[s] && Y[i] < bajo[s] + .06) rPant[s] = Math.max(rPant[s], radio(i)) })
  const tope = bajo.map((_, s) => Math.max(...[S - 1, 0, 1].map(d => bajo[(s + d) % S])) + margen), fuera = i => { const w = pantalon.w0 + i, s = sector(w); return Y[w] > tope[s] && rArriba[s] > rPant[s] }
  g.userData.sinTapado = true
  if (rArriba.filter((r, s) => r > rPant[s]).length < S * .9) return 0   // camisa por dentro (o a medias): la cintura del pantalon se ve
  // lo que queda por encima del bajo (triangulos a caballo) se mete 8 mm hacia dentro
  const q = g.attributes.position, nor = g.attributes.normal, w1 = pantalon.w0, a = 0, b = Math.floor(pantalon.n / 2)
  const escala = Math.hypot(q.getX(a) - q.getX(b), q.getY(a) - q.getY(b), q.getZ(a) - q.getZ(b)) / Math.max(1e-6, Math.hypot(X[w1] - X[w1 + b], Y[w1] - Y[w1 + b], Z[w1] - Z[w1 + b]))
  if (nor) { for (let i = 0; i < pantalon.n; i++) if (Y[w1 + i] > bajo[sector(w1 + i)] + margen) { const l = Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)) || 1, k = -.008 * escala / l; q.setXYZ(i, q.getX(i) + nor.getX(i) * k, q.getY(i) + nor.getY(i) * k, q.getZ(i) + nor.getZ(i) * k) } q.needsUpdate = true }
  const v = g.index.array, queda = []; for (let k = 0; k < v.length; k += 3) if (!(fuera(v[k]) && fuera(v[k + 1]) && fuera(v[k + 2]))) queda.push(v[k], v[k + 1], v[k + 2])
  if (queda.length < v.length) g.setIndex(new THREE.BufferAttribute(new v.constructor(queda), 1))
  return (v.length - queda.length) / 3
}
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
const CEDE = /Spine|Shoulder$|(Left|Right)Arm$|Neck$/   // huesos con los que cede una prenda blanda: ni antebrazo ni mano

export class Avatar extends Motor {
  constructor(id, shared, hold, scene, opts = {}) {
    super(id, shared, hold, scene, opts)
    this.clasificar()
    // borde del pelo suavizado; `opts.a2c === false` si quien lo pinta no tiene multimuestreo
    for (const p of this.parts) if ((p.role === 'hair' || p.role === 'lash') && !p.mat.userData.mascara) { suavizar(p.mat, opts.a2c !== false); p.mesh.renderOrder = 1 }
    this.acc = []            // complementos fuera de la mano: { name, objs:[Group] }
    this.ocultas = []        // mallas que un complemento esconde (pelo bajo el casco, zapatos bajo las zocas)
    this.post = (dt) => { this.actualizarRecorte(); if (this.cruzando) this.pasoCruce(dt) }
    this.update(1 / 60)      // pose de reposo (idle) antes de medir
    this.medir()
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
        if (role === 'hair') kind = m.userData.mascara ? 'k' : 'h';   // el cuero cabelludo mide como craneo y no se esconde bajo un casco
        else if (role === 'skin') kind = 'k'; else if (role === 'lash') kind = 'x'; else if (/^(Sneakers|Shoes|Heels|Boots?)$/i.test(key)) kind = 's'
        this.parts.push({ mesh: n, mat: m, role, key, kind })
      }
      this.piezas.push({ mesh: n, kind, key })
    }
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
    // muestra de la ropa y la piel del tronco y los hombros con sus huesos, para las prendas que ceden (ver `ceder`)
    const mp = [], mj4 = [], mw4 = [], indice = new Map(this.meshes[0].skeleton.bones.map((b, i) => [b.name, i]))
    const dos = DOS_PRENDAS[this.id] || {}
    const talle = []   // pantalon y prendas de arriba: { p, w0, n }
    const est = []   // prendas con estampado posible: { p, w0, n }
    for (const p of usadas) { p.mesh.skeleton.update(); const n = p.mesh.geometry.attributes.position.count, w0 = w
      // la suela del zapato (dos tonos) es la parte de abajo de una malla de dos partes, como el pantalon corto de Ch02
      let suela
      if (p.kind === 's') { let mn = 9; for (let i = 0; i < n; i++) { p.mesh.getVertexPosition(i, v); v.applyMatrix4(p.mesh.matrixWorld); this.lean.worldToLocal(v); if (v.y < mn) mn = v.y } suela = mn + (SUELA[this.id] ?? SUELA._) }
      const corte = dos[p.key] ?? suela, ancho = suela !== undefined && dos[p.key] === undefined ? .006 : .024, ropa = corte !== undefined && !p.mesh.geometry.attributes.aRopa ? new Float32Array(n) : null
      const si = p.mesh.geometry.attributes.skinIndex, sw = p.mesh.geometry.attributes.skinWeight, huesos = p.mesh.skeleton.bones, brazo = huesos.map(b => /Arm|Hand|Shoulder/.test(b.name))
      for (let i = 0; i < n; i++) { p.mesh.getVertexPosition(i, v); v.applyMatrix4(p.mesh.matrixWorld); this.lean.worldToLocal(v); X[w] = v.x; Y[w] = v.y; Z[w] = v.z; K[w] = p.kind
        if (si && sw) { let mj = 0, mw = -1; for (let k = 0; k < 4; k++) { const wk = sw.getComponent(i, k); if (wk > mw) { mw = wk; mj = si.getComponent(i, k) } } B[w] = brazo[mj] ? 1 : 0
          if (i % 3 === 0 && 'kc'.includes(p.kind) && CEDE.test(huesos[mj].name)) { mp.push(v.x, v.y, v.z)
            for (let k = 0; k < 4; k++) { const h = huesos[si.getComponent(i, k)], j = h && CEDE.test(h.name) ? indice.get(h.name) : undefined; mj4.push(j ?? 0); mw4.push(j === undefined ? 0 : sw.getComponent(i, k)) } } }
        w++
        if (ropa) { const t = Math.min(1, Math.max(0, (corte + ancho / 2 - v.y) / ancho)); ropa[i] = t * t * (3 - 2 * t) } }
      if (ropa) p.mesh.geometry.setAttribute('aRopa', new THREE.BufferAttribute(ropa, 1))
      if (p.kind === 'c') talle.push({ p, w0, n })
      if (p.kind === 'c' && !p.mesh.geometry.attributes.aEst) est.push({ p, w0, n }) }
    quitarLoTapado(talle, X, Y, Z, B, lp0('Hips'))
    this.estampar(est, X, Y, Z, B, total, lp0('Spine2'))
    // la piel de la cabeza (para encajar los tocados: ver ajusteCabeza en acc.js)
    const nk = [], yCuello = lp0('Neck').y + .02; for (let i = 0; i < total; i++) if (K[i] === 'k' && Y[i] > yCuello) nk.push(X[i], Y[i], Z[i])
    const box = (x0, x1, y0, y1, z0, z1, ks = 'kc') => { const o = { minx: 9, maxx: -9, miny: 9, maxy: -9, minz: 9, maxz: -9, n: 0 }
      for (let i = 0; i < total; i++) { const x = X[i], y = Y[i], z = Z[i]; if (x < x0 || x > x1 || y < y0 || y > y1 || z < z0 || z > z1 || !ks.includes(K[i])) continue
        o.n++; if (x < o.minx) o.minx = x; if (x > o.maxx) o.maxx = x; if (y < o.miny) o.miny = y; if (y > o.maxy) o.maxy = y; if (z < o.minz) o.minz = z; if (z > o.maxz) o.maxz = z } return o }
    const lp = lp0
    const c0 = lp('Spine2'), shL = lp('LeftArm'), shR = lp('RightArm'), neck = lp('Neck')
    const Lm = { box, muestra: { p: Float32Array.from(mp), j: Uint16Array.from(mj4), w: Float32Array.from(mw4) }, c: c0, shL, shR, neck, shW: (shL.x - shR.x) / 2, mouthY: 0 }
    Lm.headPts = Float32Array.from(nk); Lm.hips = lp('Hips'); Lm.spine = lp('Spine')
    Lm.k = Math.min(1.25, Math.max(.85, Lm.shW / .19))
    Lm.backZ = (x0, x1, y0, y1) => { const o = box(x0, x1, -9, 9, -9, 9, 'kc'); const q = box(x0, x1, y0, y1, -9, 9, 'kc'); return q.n ? q.minz : o.minz }
    Lm.frontZ = (x0, x1, y0, y1) => { for (const m of [0, .03, .07]) { const q = box(x0 - m, x1 + m, y0 - m, y1 + m, -9, 9, 'kc'); if (q.n) return q.maxz } return .1 }   // 25/12: sin vertices justo ahi, los de al lado (un valor fijo metia la correa en el pecho)
    Lm.topY = (x0, x1, z0, z1, ymin = 0, ymax = ymin + .2) => { const q = box(Math.min(x0, x1), Math.max(x0, x1), ymin, ymax, z0, z1, 'kc'); return q.n ? q.maxy : c0.y + .12 }
    Lm.topShL = Lm.topY(.1, .2, -.05, .05, c0.y - .02); Lm.topShR = Lm.topY(-.2, -.1, -.05, .05, c0.y - .02)
    const hb = box(-.07, .07, neck.y + .05, 9, -.3, .3, 'k'), hh = box(-.07, .07, neck.y + .05, 9, -.3, .3, 'kch')
    Lm.topB = hb.maxy; Lm.topH = hh.maxy; Lm.top = Lm.topH
    Lm.ojosY = Lm.topB - (ALTO_DE_OJOS[this.id] || 0.128)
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
    { const a = b => this.snap.bones[b].clone().invert().multiply(this.snap.lean), aCadera = a('mixamorigHips'), aCabeza = a('mixamorigHead'), aTronco = a('mixamorigSpine1'), hechos = {}   // los sitios de las manos (porte y ratos), medidos una vez
      Lm.sitio = (nm, i) => nm ? (hechos[nm + i] = hechos[nm + i] || sitioDelPorte(nm, i, Lm, POSES[nm].cabeza ? aCabeza : POSES[nm].tronco ? aTronco : aCadera)) : null }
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
      const a = new Float32Array(n * 3)
      for (let j = 0; j < n; j++) { const i = w0 + j, f = B[i] ? franjas.get(clave(i)) : null
        // mangas: +10 (multiplo de todos los periodos) para que la franja, el escudo o el numero no salgan en el brazo
        a[j * 3] = f ? 10 + Math.atan2(X[i] - f.x / f.n, Z[i] - f.z / f.n) * VUELTA_BRAZO : Math.atan2(X[i] - c0.x, Z[i] - c0.z) * VUELTA_TRONCO
        a[j * 3 + 1] = Y[i] - c0.y
        a[j * 3 + 2] = X[i] + Z[i] * .8 }   // 25/12: camuflaje: sin vueltas ni costuras (en los hombros salia en zigzag)
      p.mesh.geometry.setAttribute('aEst', new THREE.BufferAttribute(a, 3))
    }
  }
  mountBone(obj, boneName) { const loc = this.snap.bones['mixamorig' + boneName].clone().invert().multiply(this.snap.lean); loc.decompose(obj.position, obj.quaternion, obj.scale); this.bones['mixamorig' + boneName].add(obj) }

  /**
   * 25/12: las piezas marcadas `piel` (la esclavina de la coroza, los tirantes) ceden con los hombros en vez de ir rigidas en
   * el pecho: al coger algo con la mano, el hombro las atravesaba. Cada vertice toma los huesos de la ropa que tiene debajo
   * y pasa de la postura de medir a la de reposo del esqueleto del cuerpo, que comparten (ni huesos ni texturas de mas).
   */
  ceder(raiz) {
    raiz.updateMatrixWorld(true)
    const { p: P, j: J, w: W } = this.lm.muestra, piel = this.meshes[0], sk = piel.skeleton, N = P.length / 3, S = .025
    const huesos = sk.bones.map((b, i) => this.snap.bones[b.name] ? this.snap.bones[b.name].clone().multiply(sk.boneInverses[i]) : null)
    const brazo = sk.bones.map(b => /Arm$/.test(b.name)), deBrazo = new Uint8Array(N); for (let i = 0; i < N * 4; i++) if (W[i] > .25 && brazo[J[i]]) deBrazo[i >> 2] = 1
    raiz.traverse(o => { if (!o.isMesh || !o.userData.piel || !N) return
      const tronco = o.userData.piel === 'tronco'
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld).applyMatrix4(this.snap.lean), pos = g.attributes.position, nor = g.attributes.normal, n = pos.count, aL = this.snap.lean.clone().invert()
      const ij = new Uint16Array(n * 4), iw = new Float32Array(n * 4), D = new Float32Array(N), suma = new Float32Array(sk.bones.length), v = new V3(), q = new V3(), M = new THREE.Matrix4(), nm = new THREE.Matrix3()
      for (let i = 0; i < n; i++) { q.fromBufferAttribute(pos, i); v.copy(q).applyMatrix4(aL); let min = 9
        for (let k = 0; k < N; k++) { if (tronco && deBrazo[k]) { D[k] = 9; continue } const d = D[k] = Math.hypot(P[k * 3] - v.x, P[k * 3 + 1] - v.y, P[k * 3 + 2] - v.z); if (d < min) min = d }
        suma.fill(0); for (let k = 0; k < N; k++) { const d = (D[k] - min) / S; if (d > 3) continue; const e = Math.exp(-d * d / 2); for (let h = k * 4; h < k * 4 + 4; h++) if (!tronco || !brazo[J[h]]) suma[J[h]] += W[h] * e }
        const cuatro = [...suma.keys()].sort((a, b) => suma[b] - suma[a]).slice(0, 4), t = cuatro.reduce((a, h) => a + suma[h], 0) || 1
        M.elements.fill(0); cuatro.forEach((h, k) => { const x = suma[h] / t; ij[i * 4 + k] = h; iw[i * 4 + k] = x; if (x && huesos[h]) for (let e = 0; e < 16; e++) M.elements[e] += huesos[h].elements[e] * x })
        M.multiply(piel.bindMatrix).invert(); q.applyMatrix4(M); pos.setXYZ(i, q.x, q.y, q.z)
        if (nor) { v.fromBufferAttribute(nor, i).applyMatrix3(nm.setFromMatrix4(M)).normalize(); nor.setXYZ(i, v.x, v.y, v.z) } }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(ij, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(iw, 4))
      o.geometry = g; o.material = o.material.clone() })   // material propio: compartido con una pieza rigida, three buscaria programa en cada fotograma
  }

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
    for (const p of this.parts) { if (p.mat.userData.mascara) { look(p.mat, l.hair); continue }   // el pelo y las cejas pintados en la cabeza (la mascara deja la piel como esta)
      if (p.role === 'skin' || p.role === 'lash') continue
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
    if (!res) { res = COMPLEMENTOS[clave] = D.build(this.lm, o); for (const p of res.parts || [res]) { fusionar(p.g); this.ceder(p.g) } }   // una vez por personaje y opciones
    const parts = res.parts || [{ g: res.g, bone: D.mount === 'lean' ? null : D.bone }], rec = { name, objs: [] }
    for (const p of parts) { const hd = new THREE.Group(); hd.add(p.g.clone(true)); if (p.bone) this.mountBone(hd, p.bone); else this.lean.add(hd); rec.objs.push(hd)
      const ceden = []; hd.traverse(m => { if (m.isMesh) { m.castShadow = true; if (m.geometry.attributes.skinIndex) ceden.push(m) } })
      for (const m of ceden) { const s = new THREE.SkinnedMesh(m.geometry, m.material); s.castShadow = true; s.frustumCulled = false; m.removeFromParent(); this.lean.add(s); s.updateWorldMatrix(true, false); s.bind(this.meshes[0].skeleton, this.meshes[0].bindMatrix); rec.objs.push(s) }
      // tocado: el pelo que quedaria dentro no se pinta (ver look.js, recortar)
      if (res.recorte && !this.recorte) { const marco = new THREE.Object3D(); marco.position.copy(res.recorte.pos); marco.rotation.copy(res.recorte.rot || new THREE.Euler()); hd.add(marco); this.recorte = { marco, r: res.recorte.r, h: res.recorte.h } } }
    for (const h of res.hide || []) for (const m of this.piezas) if ((h === 'hair' && m.kind === 'h' && !/beard/i.test(m.key)) || (h === 'shoe' && m.kind === 's' && this.lm.foot.L.hasFoot)) { if (m.mesh.visible) { m.mesh.visible = false; this.ocultas.push(m.mesh) } }
    this.acc.push(rec)
  }
  quitarAcc() {
    for (const rec of this.acc) for (const g of rec.objs) g.parent && g.parent.remove(g)
    this.acc = []; for (const m of this.ocultas) m.visible = true; this.ocultas = []
    if (this.recorte) { this.recorte = null; for (const p of this.pelo()) recortar(p.mat, null) }
  }
  /** Lo que se aprieta bajo un tocado: el pelo (no la barba, las cejas ni las pestanas) y la cabeza con el peinado esculpido. */
  pelo() { return this.parts.filter(p => p.mat.userData.mascara || (p.role === 'hair' && /^hair$/i.test(p.key))) }
  /** Cada fotograma: lleva el recorte del pelo al sitio del tocado (sigue a la cabeza). */
  actualizarRecorte() {
    const R = this.recorte; if (!R) return
    const inv = R.marco.matrixWorld.clone().invert()
    for (const p of this.pelo()) recortar(p.mat, inv.clone().multiply(p.mesh.matrixWorld), R.r, R.h)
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
    this.ponerPorte(porteCon(this.id, list).map((nm, i) => this.lm.sitio(nm, i)))
    const quiero = resto.map(n => n + JSON.stringify(opts[n] || {})).join(',')
    if (quiero !== this.quieroAcc) {
      this.quitarAcc(); this.quieroAcc = quiero
      for (const n of [...resto].sort((a, b) => (a === 'zocas' ? -1 : 0) - (b === 'zocas' ? -1 : 0))) this.addAcc(n, opts[n] || {})
    }
  }
  clearItems() { this.setItems([]) }
  advance(sec, dt = 1 / 30) { for (let t = 0; t < sec; t += dt) this.update(dt) }
}
