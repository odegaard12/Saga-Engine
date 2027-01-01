/* eslint-disable */
// @ts-nocheck
// GENERADO por frontend/scripts/portar-motor-mixamo.mjs a partir de
// sim/playwright-bench/harness/mixamo4/motor.js. NO se edita a mano: se vuelve a generar.
// Motor de personajes: maquina de estados + capas por grupos de huesos (suelo/columna/cabeza/brazos),
// fase de locomocion sincronizada, mezcla con suavizado y objetos con clips de sujecion horneados en Blender.
import { THREE, V3, Q4, cloneModel, SU } from './stage'
import { GROUPS, GROUP_OF, prep, sub } from './clips'
import { fusionar } from './fusion'
import { MANO_PROCEDURAL, objetoDeMano } from './acc'

/** easeOutBack: pasa un poco de 1 y vuelve (el accesorio "se coloca"). Solo la tienda lo activa (`rebote`). */
export const sobreimpulso = t => { const x = Math.min(1, Math.max(0, t)) - 1; return 1 + 2.70158 * x * x * x + 1.70158 * x * x }
export const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }
export const smoother = x => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (6 * x - 15) + 10) }
const boneOf = t => t.name.split('.')[0]
const GROUP_NAMES = ['lower', 'spine', 'head', 'armL', 'armR']
export const HOLD_COVER = { bordon: ['armR'], paraguas: ['armR'], cesta: ['armL'], gaita: ['armL', 'armR', 'head'], sacho: ['armR'], hacha: ['armR'], maza: ['armR'], baston: ['armR'], linterna: ['armR'], farol: ['armR'] }
const SIDE_OF = { bordon: 'R', paraguas: 'R', cesta: 'L', gaita: 'B', sacho: 'R', hacha: 'R', maza: 'R', baston: 'R', linterna: 'R', farol: 'R' }
/**
 * Lo que avanza el cuerpo (m/s) con cada clip a su ritmo natural: medido con el pie apoyado (raiz fija, lo que
 * retrocede el pie que pisa; ver medirPaso en la depuracion de la app). Con 1,4 para los dos, el pie patinaba
 * hacia atras andando (el clip da 1,55) y hacia delante corriendo (el clip da 3,1).
 */
export const ZANCADA = { walk: 1.55, run: 3.1 }
/**
 * La zancada de cada personaje (medida con medirPaso, andando a 1,4 m/s y corriendo a 3,5, con el pie apoyado): depende de
 * lo largas que tenga las piernas y, desde el 27/12, de si anda con el paso grabado de hombre o el de mujer.
 */
export const ZANCADA_DE = {
  Ch01: [1.38, 3.11], Ch02: [1.31, 2.66], Ch08: [1.33, 2.98], Ch21: [1.31, 2.68], Ch22: [1.33, 2.67],
  Ch23: [1.37, 3.05], Ch26: [1.27, 2.63], Ch28: [1.38, 3.1], Ch31: [1.36, 3.05], Ch37: [1.29, 2.66] }
/** 04/12: los clips que no traen dedos toman los del reposo: sin pista, el mezclador los devolvia a la pose T con el peso que le sobra. */
const DEDO = /Hand(Thumb|Index|Middle|Ring|Pinky)\d\.quaternion$/
export function relajarDedos(c, reposo) {
  if (!reposo) return c
  const tr = c.tracks.slice(), hay = new Set(tr.map(t => t.name))
  for (const ref of reposo.tracks) if (DEDO.test(ref.name) && !hay.has(ref.name)) tr.push(new THREE.QuaternionKeyframeTrack(ref.name, [0], Array.from(ref.values.slice(0, 4))))
  return new THREE.AnimationClip(c.name, c.duration, tr)
}
/**
 * 27/12 «los brazos se mueven muy deformes, no desde el hombro»: saludar, aplaudir, pensar, encogerse, festejar y
 * señalar son movimiento GRABADO a personas (Microsoft Rocketbox, MIT), hecho para estos mismos cuerpos: `@m` de hombre y
 * `@f` de mujer; sin apellido, el mismo para todos.
 */
export const MUJERES = ['Ch02', 'Ch21', 'Ch22', 'Ch26', 'Ch37']
export const clipDe = (clips, id, n) => clips[n + (MUJERES.includes(id) ? '@f' : '@m')] || clips[n]
/** 04/12: gestos que piden las DOS manos; con una ocupada (bordon, cesta...) se hace este otro (aplaudir con un brazo era dar palmas al aire). */
export const CON_UNA_MANO = { ge__clapping: 'ge__happy_hand_gesture' }
/**
 * Ajustes de la locomocion (24/10, variante B «Con peso»): acc = m/s2 con que cambia la velocidad (era 2,2: arrancar
 * y parar con algo de inercia); quieto/correr = [inicio, ancho] de la mezcla por velocidad (eran [0,12, 0,9] y
 * [2,0, 1,4]); suave = curva de 5o grado en esa mezcla; inclina* = inclinacion lateral en las curvas (rad por rad/s,
 * tope de 0,28 rad = 16 grados, ritmo); avance = inclinacion hacia delante a 3 m/s (rad).
 */
export const AJUSTES = { acc: 1.5, quieto: [0.08, 1.2], correr: [1.8, 1.8], suave: true, inclinaK: 0.09, inclinaMax: 0.28, inclinaRitmo: 5, avance: 0.07 }
/**
 * Gestos de cabeza que de lejos no se ven: se exagera el giro de cuello y cabeza respecto a su primera pose
 * (factor). Asentir (9 grados) y negar (17) no se distinguian de estar quieto a la distancia del mapa.
 */
export const AMPLIFICAR = { ge__head_nod_yes: 2.4, ge__shaking_head_no: 2 }
export function amplificar(c, k) {
  const q0 = new Q4(), d = new Q4(), I = new Q4()
  const tr = c.tracks.map(t => {
    if (!/(Neck|Head)\.quaternion$/.test(t.name)) return t
    const v = Float32Array.from(t.values); q0.fromArray(v, 0); const inv = q0.clone().invert()
    for (let i = 0; i < v.length; i += 4) { d.fromArray(v, i).premultiply(inv); I.identity().slerp(d, k); q0.clone().multiply(I).toArray(v, i) }
    return new t.constructor(t.name, t.times, v) })
  return new THREE.AnimationClip(c.name, c.duration, tr)
}

export function mirrorClip(c, name) {
  const swap = n => n.replace('Left', '\0').replace('Right', 'Left').replace('\0', 'Right')
  const tr = c.tracks.map(t => { const b = boneOf(t), prop = t.name.slice(b.length), nn = swap(b) + prop
    const v = Float32Array.from(t.values)
    if (/\.quaternion$/.test(t.name)) for (let i = 0; i < v.length; i += 4) { v[i + 1] = -v[i + 1]; v[i + 2] = -v[i + 2] }
    else if (/\.position$/.test(t.name)) for (let i = 0; i < v.length; i += 3) v[i] = -v[i]
    return new t.constructor(nn, t.times, v) })
  return new THREE.AnimationClip(name || c.name + '_m', c.duration, tr)
}

// energia del movimiento de un brazo en un clip (para saber que mano usa un gesto)
export function armActivity(c) {
  const r = { L: 0, R: 0 }
  for (const t of c.tracks) { if (!/\.quaternion$/.test(t.name)) continue; const b = boneOf(t); const m = /^mixamorig(Left|Right)(Arm|ForeArm|Hand)$/.exec(b); if (!m) continue
    const v = t.values, q0 = new Q4(v[0], v[1], v[2], v[3]), q = new Q4(); let s = 0
    for (let i = 4; i < v.length; i += 4) { q.set(v[i], v[i + 1], v[i + 2], v[i + 3]); s += q0.angleTo(q) }
    r[m[1][0]] += s / (v.length / 4) }
  return r
}

/**
 * 23/12, el PORTE: los diez estaban plantados igual (el mismo reposo). Cada personaje tiene el suyo, sin descargar nada:
 * que hace cada brazo [izquierdo, derecho] y si carga el peso en la otra pierna (`espejo`: el reposo, del reves).
 * Solo manda quieto y con el brazo libre: andando, con un gesto o con algo en esa mano, se deshace solo.
 */
export const PORTE = {
  Ch01: { brazos: ['cadera', 'cadera'] }, Ch02: { brazos: ['espalda', 'agarra'], espejo: true }, Ch08: { brazos: ['bolsillo', 'bolsillo'] },
  Ch21: { brazos: [null, 'cadera'] }, Ch22: { brazos: ['cadera', null], espejo: true }, Ch23: { brazos: ['espalda', 'agarra'], espejo: true },
  Ch26: { brazos: ['cadera', 'cadera'], espejo: true }, Ch28: { brazos: ['bolsillo', null] }, Ch31: { brazos: [null, 'bolsillo'] },
  Ch37: { brazos: [null, null], espejo: true } }
/**
 * Donde va cada mano, para la IZQUIERDA (la derecha, en espejo): altura sobre el hueso de la cadera (m), `lado` = hueco
 * por fuera del contorno del cuerpo a esa altura (en la espalda, desde el centro), `z` (en la espalda, hueco por detras),
 * y hacia donde apuntan los dedos, la palma y el codo (x hacia fuera, y arriba, z adelante). `pecho`: medido desde el
 * pecho y no desde la cadera; `puno`: cuanto cierra cada falange (rad).
 */
export const POSES = {
  cadera: { y: 0.075, lado: 0.035, z: -0.045, dedos: [-0.3, -0.45, 0.85], palma: [-1, -0.1, -0.3], codo: [1, 0, -0.45] },
  // 26/12: la mano entera se clavaba en la pierna (esos pantalones no tienen bolsillo abierto): ahora descansa en el muslo
  bolsillo: { y: -0.055, lado: 0.022, z: 0.055, dedos: [-0.12, -1, 0.3], palma: [-1, -0.1, -0.35], codo: [0.7, 0, -1], puno: 0.12 },
  // 28/12: las dos abiertas y en espejo eran dos abanicos cruzados («las tiene raras»): una cuelga suelta y la otra le coge la
  // muneca, con el dorso contra el cuerpo y los dedos cerrados alrededor
  espalda: { y: -0.02, lado: 0.03, z: 0.085, dedos: [-0.75, -0.65, 0], palma: [0, 0, -1], codo: [1, 0, 0], detras: true, puno: 0.6 },
  agarra: { y: -0.02, lado: 0.1, z: 0.035, dedos: [-1, -0.1, 0], palma: [0, 0, -1], codo: [1, 0, 0], detras: true, puno: 0.85 },
  tirante: { y: -0.1, lado: 0.025, z: 0.035, dedos: [-0.35, 0.95, 0.12], palma: [-0.25, 0, -1], codo: [0.75, -1, -0.35], pecho: true, puno: 0.95 },
  // 24/12, los de los RATOS. `cabeza`: medido en la cara (`y` desde lo alto de la cabeza) y va con ella
  visera: { y: -0.075, lado: 0.075, z: -0.005, dedos: [-0.94, 0.04, 0.34], palma: [0, -1, -0.3], codo: [1, -0.2, 0.3], cabeza: true },
  reloj: { y: -0.05, lado: -0.045, z: 0.17, dedos: [-1, 0.1, 0.12], palma: [0, -1, -0.3], codo: [0.9, -0.6, 0.1], pecho: true, puno: 0.5 },
  // 26/12, los gestos de antes, que de lejos no se veian (la mano no pasaba de la cintura). `pulgar`: ese dedo, recto
  pulgar: { y: 0.07, lado: 0.17, z: 0.25, dedos: [-0.45, 0.08, 1], palma: [-1, 0, -0.4], codo: [0.7, -1, -0.3], pecho: true, puno: 1.35, pulgar: true },
  ven: { y: 0.06, lado: 0.15, z: 0.3, dedos: [-0.12, 1, 0.45], palma: [-0.15, 0.45, -1], codo: [0.7, -1, -0.1], pecho: true, puno: 0.1 },
  vientre: { y: -0.2, lado: -0.12, z: 0.035, dedos: [-1, 0.1, 0], palma: [0, 0, -1], codo: [1, -0.4, 0], pecho: true, tronco: true, puno: 0.2 },
  ala: { y: -0.3, lado: 0.3, z: -0.2, dedos: [0.5, -0.8, -0.35], palma: [-0.3, 0, -1], codo: [0.3, -0.6, -1], pecho: true, puno: 0.1 } }
/**
 * 24/12, los RATOS: lo que hace uno parado (otear con la mano de visera, mirar el reloj), sin descargar ninguna
 * animacion: las manos van a su sitio como en el porte y la cabeza acompana. `manos`: la que hace el gesto y la otra (null:
 * sigue a lo suyo); `zurdo`: mejor con la izquierda; `mira`: cabeceo (abajo, +), giro hacia esa mano y vaiven del giro (rad).
 * 26/12: `torso` (adelante, giro hacia esa mano, ladeo) para que se mueva el cuerpo entero;
 * `ritmo` [fuera, arriba, adelante] (m), `gira` (la mano, rad), `cierra` (los dedos) y `cabecea` (rad): lo que va y viene `veces` veces.
 */
export const RATOS = {
  ge__otear: { manos: ['visera', null], dur: 4, mira: [-0.05, 0, 0.42], torso: [0.12, 0, 0], vaiven: 0.16 },
  ge__reloj: { manos: ['reloj', null], zurdo: true, dur: 2.9, mira: [0.45, 0.12, 0], torso: [0.05, 0, 0], veces: 4, cabecea: 0.03 },
  ge__happy_hand_gesture: { manos: ['pulgar', null], dur: 2.5, mira: [0.02, 0.08, 0], torso: [0.06, -0.08, 0], ritmo: [0, 0.035, 0.03], veces: 2, cabecea: 0.13 },
  ge__ven: { manos: ['ven', null], dur: 2.8, mira: [0, 0.05, 0], torso: [0.05, -0.08, 0], ritmo: [-0.02, 0.07, -0.13], cierra: 0.8, veces: 3, cabecea: 0.07 },
  ge__reverencia: { manos: ['vientre', 'ala'], dur: 3, mira: [0.3, 0, 0], torso: [0.62, 0, 0], fi: 0.9, fo: 0.9 } }
/**
 * 26/12: gestos con las DOS manos llenas (bordon y cesta...). Antes otear, la hora y pensar no hacian NADA y los demas
 * solo movian el tronco. Ahora el gesto se hace CON lo que se lleva: la mano sube con su objeto, que sigue derecho.
 * `manos` [izquierda, derecha]: cuanto se mueve cada una [hacia fuera, arriba, adelante] (m); `ritmo`: el vaiven encima,
 * con sus veces. Con la gaita no hace falta: cuelga del cuerpo, y la derecha suelta el punteiro (ver `gesture`).
 */
export const CON_LO_QUE_LLEVA = {
  ge__salute: { manos: [null, [0.08, 0.3, 0.08]], ritmo: [0.07, 0, 0], veces: 3 },
  ge__clapping: { manos: [[0, 0.05, 0.02], [0.02, 0.07, 0.03]], ritmo: [0, 0.07, 0], veces: 5 },   // da con el palo en el suelo
  ge__happy_hand_gesture: { manos: [[0.06, 0.2, 0.06], [0.08, 0.34, 0.06]], ritmo: [0, 0.05, 0], veces: 3 },
  ge__festejo: { manos: [[0.08, 0.24, 0.06], [0.08, 0.4, 0.04]], ritmo: [0, 0.06, 0], veces: 3 },
  ge__dismissing_gesture: { manos: [null, [0.24, 0.16, 0.2]], ritmo: [0.05, 0, 0.03], veces: 2 },
  ge__being_cocky: { manos: [[0.1, 0.1, 0.04], [0.1, 0.1, 0.04]], ritmo: [0, 0.015, 0], veces: 1 },
  ge__hablar: { manos: [[0.05, 0.08, 0.05], [0.06, 0.12, 0.06]], ritmo: [0.02, 0.035, 0.02], veces: 4 },
  ge__ven: { manos: [null, [0.06, 0.22, 0.12]], ritmo: [-0.06, 0, -0.07], veces: 3 },
  ge__reverencia: { manos: [[0.08, 0.04, -0.04], [0.14, 0.05, 0]], ritmo: [0, 0, 0], veces: 0 },
  ge__otear: { manos: [null, [0.08, 0.2, 0.12]], ritmo: [0, 0, 0], veces: 0 },
  ge__reloj: { manos: [[-0.05, 0.22, 0.1], null], ritmo: [0, 0, 0], veces: 0 },
  ge__pensar: { manos: [null, [-0.05, 0.22, 0.02]], ritmo: [0, 0.02, 0], veces: 2 } }
/** Lo que se aparta la mano `i` a los `t` (0-1) del gesto, en los ejes del cuerpo (x: su izquierda). */
export function apartarMano(C, i, t) {
  const m = C.manos && C.manos[i]; if (!m || (C.libres && C.libres.includes(i ? 'R' : 'L'))) return null
  const s = i ? -1 : 1, o = Math.sin(t * Math.PI * 2 * C.veces)
  return new V3(s * (m[0] + C.ritmo[0] * o), m[1] + C.ritmo[1] * o, m[2] + C.ritmo[2] * o)
}
/**
 * El porte segun lo que lleva: con mochila, las manos van a los tirantes en vez de a la espalda (la atravesarian); bajo
 * una capa o la coroza, los brazos caidos; y la cantimplora (izquierda) o la cabaza (derecha) dejan libre su cadera.
 */
export function porteCon(id, lista = []) {
  const de = (PORTE[id] || { brazos: [null, null] }).brazos, hay = (...n) => n.some(x => lista.includes(x))
  if (hay('capa_agua', 'coroza')) return [null, null]
  const mochila = hay('mochila', 'mochila_dia', 'mochilaP')
  return de.map((nm, i) => nm === 'espalda' || nm === 'agarra' ? (mochila ? 'tirante' : hay('mochila_vikinga') ? null : nm)
    : nm === null && mochila && !i && !de[1] ? 'tirante' : (nm === 'cadera' || nm === 'bolsillo') && hay(i ? 'cabaza' : 'cantimplora') ? null : nm)
}
/** El sitio de una mano (`i`: 0 izquierda, 1 derecha) en el marco del hueso de la cadera (`aCadera`; con `cabeza`, el de la cabeza), con las medidas de ese cuerpo (`Lm`): cada mano toca SU cuerpo. */
export function sitioDelPorte(nm, i, Lm, aCadera) {
  const D = POSES[nm]; if (!D) return null
  const s = i ? -1 : 1, dir = v => new V3(v[0] * s, v[1], v[2]).transformDirection(aCadera), p = new V3()
  if (D.cabeza) { const y = Lm.topB + D.y, q = Lm.box(-.03, .03, y - .02, y + .02, -9, 9, 'k'); p.set(s * (D.y > -.2 ? Lm.headRb + D.lado : D.lado), y, (q.n ? q.maxz : Lm.headZ + .09) + D.z) }
  else if (D.pecho) { const x = s * Math.min(.105, Lm.shW * .55), y = Lm.c.y + D.y; p.set(x + s * D.lado, y, Lm.frontZ(x - .03, x + .03, y - .03, y + .06) + D.z) }
  else { const y = Lm.hips.y + D.y, E = Lm.anillo(y - .03, y + .03)
    if (D.detras) p.set(E.cx + s * D.lado, y, E.cz - E.rz - D.z); else p.set(E.cx + s * (E.rx + D.lado), y, E.cz + D.z) }
  return { p: p.applyMatrix4(aCadera), dedos: dir(D.dedos), palma: dir(D.palma), codo: dir(D.codo), puno: D.puno || 0, hueso: D.cabeza ? 'mixamorigHead' : D.tronco ? 'mixamorigSpine1' : 'mixamorigHips', pulgar: D.pulgar }
}
const giroDe = (m, q) => { const e = m.elements; _M.makeBasis(_a.setFromMatrixColumn(m, 0).normalize(), _b.setFromMatrixColumn(m, 1).normalize(), _c.setFromMatrixColumn(m, 2).normalize()); return e && q.setFromRotationMatrix(_M) }
const _q = new Q4(), _M = new THREE.Matrix4(), _a = new V3(), _b = new V3(), _c = new V3()

/** Los clips compartidos (anims.glb) por nombre. `phaseOff` lo rellena el primer motor que se crea. */
export function crearCompartido(clipsLeidos) {
  const clips = {}; clipsLeidos.forEach(c => clips[c.name] = c)
  return { clips, phaseOff: {} }
}

/** Los clips de agarre y los objetos de mano de UN personaje (hold_<Ch>.glb, autorados en Blender). */
export function leerAgarre(gl) {
  const clips = {}; gl.animations.forEach(c => clips[c.name] = c)
  const items = {}
  gl.scene.updateMatrixWorld(true)
  gl.scene.traverse(n => { if (/^it_/.test(n.name) && n.parent && /^mixamorig/.test(n.parent.name)) { const nm = n.name.replace(/^it_/, '').replace(/_(pipe|body)$/, ''); (items[nm] = items[nm] || []).push({ bone: n.parent.name, node: n, key: n.name }) } })
  for (const piezas of Object.values(items)) for (const p of piezas) fusionar(p.node)   // menos llamadas de dibujo por avatar
  return { clips, items }
}

export class Motor {
  constructor(id, shared, hold, scene, opts = {}) {
    this.id = id; this.shared = shared; this.hold = hold; this.scene = scene; this.opts = opts   // fija: el GPS manda la posicion (el motor no avanza la raiz)
    const m = cloneModel(id); this.model = m.model; this.bones = m.bones; this.meshes = m.meshes
    this.root = new THREE.Group(); this.lean = new THREE.Group(); this.root.add(this.lean); this.lean.add(this.model); if (scene) scene.add(this.root)
    this.mixer = new THREE.AnimationMixer(this.model)
    this.hips = this.model.userData.hips
    this.heading = 0; this.goal = 0; this.v = 0; this.vt = 0; this.vi = 0; this.vvt = 0; this.phase = 0; this.yawRate = 0; this.time = 0
    this.rates = { equip: 0.5 }; this.rebote = false
    this.src = {}            // nombre -> {acts:{group:action}, dur, sync}
    this.hw = {}; this.hwT = {}; for (const g of GROUP_NAMES) { this.hw[g] = 0; this.hwT[g] = 0 }
    this.items = {}          // nombre -> {parts:[{wrapper,node}], t:0..1, target}
    this.gest = []           // gestos activos
    this.turn = null
    this.movidos = new Map()   // hueso -> su giro segun la animacion (los que mueve el porte)
    const L = shared.clips
    for (const [k, nm] of [['idle', 'lo__idle'], ['walk', 'lo__walking'], ['run', 'lo__running']]) { const c = prep(clipDe(L, id, nm), this.hips)
      this.addSrc('loco.' + k, k === 'idle' && PORTE[id] && PORTE[id].espejo ? mirrorClip(c) : c, GROUP_NAMES, { sync: k === 'idle' ? null : k }) }
    this.measurePhase()
    this.snap()
  }
  // ---------- fuentes de animacion ----------
  addSrc(key, clip, groups, o = {}) {
    if (this.src[key]) return this.src[key]
    const acts = {}, present = new Set(clip.tracks.map(t => GROUP_OF[boneOf(t)]))
    for (const g of groups) { if (!present.has(g)) continue; const c = sub(clip, [g], key + ':' + g); const a = this.mixer.clipAction(c); a.setEffectiveWeight(0); a.play(); if (o.sync) a.timeScale = 0; acts[g] = a }
    return this.src[key] = { acts, dur: clip.duration, sync: o.sync || null, once: !!o.once, clip }
  }
  measurePhase() {
    const sh = this.shared
    if (sh.phaseOff[clipDe(sh.clips, this.id, 'lo__walking').name] !== undefined) return
    const m = SU.clone(this.model), holder = new THREE.Group(); holder.add(m); m.updateMatrixWorld(true)
    let foot, hips; m.traverse(n => { if (n.name === 'mixamorigLeftFoot') foot = n; if (n.name === 'mixamorigHips') hips = n })
    const mx = new THREE.AnimationMixer(m)
    // 30/12: solo se mueve la pierna que se mide (cadera -> pie), no el esqueleto entero 400 veces
    for (const nm of ['lo__walking', 'lo__running']) { const src = clipDe(sh.clips, this.id, nm), c = prep(src, this.hips); c.tracks = c.tracks.filter(t => /Hips\.|LeftUpLeg\.|LeftLeg\.|LeftFoot\./.test(t.name)); const a = mx.clipAction(c); a.play(); let best = -1e9, bt = 0
      for (let i = 0; i < 200; i++) { const t = c.duration * i / 200; mx.setTime(t); foot.updateWorldMatrix(true, false); const hp = new V3().setFromMatrixPosition(hips.matrixWorld), fp = new V3().setFromMatrixPosition(foot.matrixWorld); const z = fp.z - hp.z; if (z > best) { best = z; bt = t } }
      sh.phaseOff[src.name] = bt / c.duration; a.stop() }
  }
  snap() { this.mixer.update(0.0001) }

  // ---------- objetos ----------
  equip(list) {
    list = [].concat(list); const cur = new Set(Object.keys(this.items))
    for (const n of cur) if (!list.includes(n)) this.unequipOne(n)
    for (const n of list) if (!cur.has(n)) this.equipOne(n)
    for (const n of list) { const it = this.items[n]; if (it && it.target === 0) it.target = 1 }   // se estaba guardando y se vuelve a pedir
    this.agarres()
  }
  equipOne(n) {
    // Sacho, hacha y maza (acc.js) toman prestados el agarre y el sitio en la mano del objeto horneado mas parecido.
    const H = this.hold, P = MANO_PROCEDURAL[n], de = P ? P.agarre : n; if (!H.items[de]) return
    for (const state of ['idle', 'walk', 'run']) { const c = H.clips[`hold_${de}_${state}`]; if (c) this.addSrc(`hold.${n}.${state}`, prep(c, this.hips), HOLD_COVER[n], { sync: state === 'idle' ? null : 'hold' }) }
    const parts = H.items[de].slice(0, P ? 1 : undefined).map(p => { const wrapper = new THREE.Group()
      let clone
      if (P) { clone = new THREE.Group(); clone.position.copy(p.node.position); clone.quaternion.copy(p.node.quaternion); clone.scale.copy(p.node.scale); clone.add(objetoDeMano(n)) }
      else clone = p.node.clone(true)
      clone.matrixAutoUpdate = true; wrapper.add(clone); const b = this.bones[p.bone]; b.add(wrapper); wrapper.scale.setScalar(0.001); wrapper.visible = false; clone.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false } }); return { wrapper, clone, bone: b } })
    // k: peso propio del objeto (0..1). Dos objetos de la MISMA mano no se ven nunca a la vez: el nuevo espera a que
    // el que sale se haya guardado (ver update), y el agarre pasa de uno a otro sin sumar pesos.
    this.items[n] = { parts, t: 0, k: 0, target: 1, born: this.time }
    this.agarres()
    this.itemFx(n)
  }
  unequipOne(n) { const it = this.items[n]; if (!it) return; it.target = 0; this.agarres() }
  /** Un grupo de huesos sostiene algo si ALGUN objeto que se queda lo cubre (quitar uno no suelta la mano del otro). */
  agarres() { for (const g of GROUP_NAMES) this.hwT[g] = Object.entries(this.items).some(([n, it]) => it.target === 1 && HOLD_COVER[n].includes(g)) ? 1 : 0 }
  /** Objetos que comparten algun grupo de huesos con `n` (la misma mano). */
  rivales(n) { return Object.keys(this.items).filter(m => m !== n && HOLD_COVER[m].some(g => HOLD_COVER[n].includes(g))) }
  itemFx(n) {}
  hasHold(g) { return this.hwT[g] > 0 }
  freeSides() { const f = []; if (this.hwT.armL < 0.5) f.push('L'); if (this.hwT.armR < 0.5) f.push('R'); return f }

  // ---------- gestos ----------
  gesture(name, o = {}) {
    // con la gaita (cuelga del cuerpo) deja de soplar un momento y suelta la mano derecha
    const suelta = !!this.items.gaita && this.items.gaita.target === 1, free = suelta ? ['R'] : this.freeSides(), lleva = !free.length || (free.length === 1 && !suelta && name === 'ge__festejo') ? { ...CON_LO_QUE_LLEVA[name], libres: free } : null
    if (free.length === 1 && (RATOS[CON_UNA_MANO[name]] || clipDe(this.shared.clips, this.id, CON_UNA_MANO[name]))) name = CON_UNA_MANO[name]
    if (RATOS[name]) return this.rato(name, free, { ...o, suelta, lleva })
    const raw = clipDe(this.shared.clips, this.id, name); if (!raw) return
    let c = relajarDedos(prep(raw, this.hips), this.shared.clips.lo__idle), key = 'ges.' + name
    if (AMPLIFICAR[name]) c = amplificar(c, AMPLIFICAR[name])
    const act = armActivity(c); const main = act.L > act.R ? 'L' : 'R'
    const groups = ['spine']; if (suelta || this.hwT.head < 0.5) groups.push('head')
    let useClip = c
    if (AMPLIFICAR[name]) { /* asentir y negar: los brazos siguen a lo suyo (el porte, la gaita) */ } else if (free.length === 2) { groups.push('armL', 'armR') }
    else if (free.length === 1) { const want = free[0]; if (main !== want) { useClip = mirrorClip(c); key += ':m' }; groups.push(want === 'L' ? 'armL' : 'armR') }
    // el mismo clip en otro estado de uso se recompila bajo otra clave
    key += ':' + groups.join('')
    const hadSrc = !!this.src[key]
    const s = this.addSrc(key, useClip, groups, { once: true })
    // el mismo gesto mientras suena no se reinicia (saltaria el brazo de golpe): sigue el que ya esta
    if (this.gest.some(G => G.s === s)) return { groups, mirrored: key.includes(':m'), main, repetido: true }
    for (const a of Object.values(s.acts)) { a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.enabled = true; a.play(); a.setEffectiveWeight(0) }
    this.gest.push({ s, n: name, t0: this.time, dur: s.dur, fi: o.fi ?? 0.4, fo: o.fo ?? 0.55, w: 0, lleva })
    return { groups, mirrored: key.includes(':m'), main }
  }
  /** Un gesto sin clip (RATOS): entra en la misma cola que los demas, sin acciones del mezclador. */
  rato(name, free, o) {
    const R = RATOS[name]; if ((!free.length && !o.lleva) || !this.lm || this.gest.some(G => G.R === R)) return
    const i = free.includes(R.zurdo ? 'L' : 'R') === !R.zurdo ? 1 : 0, sitios = [null, null]
    if (free.length) sitios[i] = this.lm.sitio(R.manos[0], i); if (R.manos[1] && free.length === 2) sitios[1 - i] = this.lm.sitio(R.manos[1], 1 - i)
    this.gest.push({ s: { acts: {} }, n: name, t0: this.time, dur: R.dur, fi: o.fi ?? R.fi ?? 0.5, fo: o.fo ?? R.fo ?? 0.55, w: 0, R, sitios, suelta: o.suelta, lleva: o.lleva, lado: i ? -1 : 1 })
    return { groups: [], mirrored: false, main: i ? 'R' : 'L' }
  }
  walkTo(h) { this.goal = h }
  // en que punto del reposo empieza (0-1): cada cuerpo respira a su aire
  desfasarReposo(f) { const s = this.src['loco.idle']; if (s) for (const a of Object.values(s.acts)) a.time = (f % 1) * s.dur }
  // v: velocidad real (m/s); vis: la que se VE en pantalla (la que manda la locomocion). Sin vis, la misma.
  setSpeed(v, vis) { this.vt = v; this.vvt = vis === undefined ? v : vis }
  face(h) { this.goal = h }

  // ---------- giro en el sitio ----------
  // 30/12 (iPhone: «pegan un giro alrededor»): los pasos grabados son de 90 y de 180 grados; para un giro menor se dan mas cortos (`k`, su peso) y
  // en menos tiempo, y uno entero ya no va tan deprisa (90 grados en 1 s parecia un respingo)
  startTurn(d) {
    const media = Math.abs(d) > 2, nm = media ? (d > 0 ? 'lo__left_turn' : 'lo__right_turn') : (d > 0 ? 'lo__left_turn_90' : 'lo__right_turn_90')
    const raw = prep(this.shared.clips[nm], this.hips); const tr = raw.tracks.find(t => /Hips\.quaternion$/.test(t.name)); const n = tr.values.length / 4
    const q = new Q4(), qy = new Q4(), out = new Float32Array(tr.values.length); let prev = 0, acc = 0
    const yaw = qq => { const u = new V3(0, 1, 0).applyQuaternion(qq); return Math.atan2(u.x, u.z) }
    for (let i = 0; i < n; i++) { q.fromArray(tr.values, i * 4); const y = yaw(q); if (i === 0) prev = y; let dd = y - prev; while (dd > Math.PI) dd -= 2 * Math.PI; while (dd < -Math.PI) dd += 2 * Math.PI; acc += dd; prev = y; qy.setFromAxisAngle(new V3(0, 1, 0), -acc); q.premultiply(qy).toArray(out, i * 4) }
    raw.tracks[raw.tracks.indexOf(tr)] = new THREE.QuaternionKeyframeTrack(tr.name, tr.times, out)
    const key = 'turn.' + nm, s = this.addSrc(key, raw, ['lower', 'spine'], { once: true })
    const e = Math.abs(d) / (media ? Math.PI : Math.PI / 2), dur = s.dur * (0.7 + 0.5 * e)
    for (const a of Object.values(s.acts)) { a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.enabled = true; a.timeScale = s.dur / dur; a.play(); a.setEffectiveWeight(0) }
    this.turn = { s, t0: this.time, dur, from: this.heading, d, w: 0, k: Math.min(1, 0.35 + 0.75 * e) }
  }
  /** Lleva la vista hacia `h` (rumbo en rad, como `goal`; null = al frente): la cabeza va antes que el cuerpo y lo que le falte al cuerpo lo pone ella. */
  mirar(h) { this.miraA = h }
  ojos(dt) {
    let r = this.miraA == null ? 0 : this.miraA - this.heading; r = Math.atan2(Math.sin(r), Math.cos(r)); const tope = Math.max(-0.9, Math.min(0.9, r))
    const y = this.miraY = (this.miraY || 0) + (tope - (this.miraY || 0)) * Math.min(1, dt * 5); this.mirando = Math.abs(tope - y) > 0.02
    if (Math.abs(y) < 0.01) return
    const R = this.lean.matrixWorld.clone().invert(), G = m => giroDe(new THREE.Matrix4().multiplyMatrices(R, m.matrixWorld), new Q4())
    for (const [n, k] of [['Spine2', 0.15], ['Neck', 0.35], ['Head', 0.5]]) { const o = this.bones['mixamorig' + n]; if (!o) continue
      const nuevo = G(o.parent).invert().multiply(_q.setFromAxisAngle(_a.set(0, 1, 0), y * k)).multiply(G(o)); if (!this.movidos.has(o)) this.movidos.set(o, o.quaternion.clone())
      o.quaternion.copy(nuevo); o.updateMatrixWorld(true) }
  }

  // ---------- porte ----------
  /** El porte que toca (sitios de las dos manos, o null). El primero, puesto ya; los siguientes, con su transicion. */
  ponerPorte(sitios) { this.porteQ = sitios; if (!this.porte) { this.porte = sitios.slice(); this.pw = [1, 1] } }
  /** Lleva la mano `i` (0 izquierda, 1 derecha) a su sitio (`P`; el del porte, si no se dice otro) con el peso `w`, doblando hombro y codo (dos huesos). Las matrices ya estan al dia. */
  brazoDelPorte(i, w, P = this.porte[i], wF = w, wH = w) {
    if (!P || w < 0.004) return
    const n = 'mixamorig' + (i ? 'Right' : 'Left'), A = this.bones[n + 'Arm'], F = this.bones[n + 'ForeArm'], H = this.bones[n + 'Hand']
    // en el marco del cuerpo y no en el del mundo: en el mapa la colocacion lleva un espejo (y hacia el sur) y ahi los giros salian al reves
    const R = this.lean.matrixWorld.clone().invert(), mt = o => new THREE.Matrix4().multiplyMatrices(R, o.matrixWorld)
    const C = P.p && mt(this.bones[P.hueso]), pos = o => new V3().setFromMatrixPosition(mt(o)), en = v => v.clone().transformDirection(C), M0 = pos(H)
    const guarda = o => this.movidos.has(o) || this.movidos.set(o, o.quaternion.clone())
    const resuelve = () => { const S = pos(A), E = pos(F), M = pos(H), T = P.p ? P.p.clone().applyMatrix4(C) : M0.clone(), a = S.distanceTo(E), b = E.distanceTo(M)
      if (P.mueve) T.add(P.mueve)
      const d = Math.min(S.distanceTo(T), (a + b) * 0.995), dir = T.sub(S).normalize(), polo = P.p ? en(P.codo) : E.clone().sub(S); polo.addScaledVector(dir, -polo.dot(dir)).normalize()
      const co = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)))
      return { S, E, M, E2: S.clone().addScaledVector(dir, a * co).addScaledVector(polo, a * Math.sqrt(1 - co * co)), T2: S.clone().addScaledVector(dir, d) } }
    // 27/12: el brazo sale del HOMBRO: de cada tres grados que sube, uno lo pone la clavicula, que ademas se adelanta con el
    const K0 = this.bones[n + 'Shoulder']; if (K0) { const { S, E2 } = resuelve(), u = E2.sub(S).normalize(), alza = Math.acos(Math.max(-1, Math.min(1, -u.y))), s = i ? -1 : 1
      const dq = new Q4().setFromEuler(new THREE.Euler(0, -s * 0.24 * Math.max(0, u.z) * Math.min(1, alza), s * Math.min(0.5, 0.32 * Math.max(0, alza - 0.45)), 'YXZ'))
      const qk = giroDe(mt(K0), new Q4()), qp = giroDe(mt(K0.parent), new Q4()); guarda(K0); K0.quaternion.slerp(qp.invert().multiply(dq).multiply(qk), w); K0.updateMatrixWorld(true) }
    const { S, E, M, E2, T2 } = resuelve()
    const [qA, qF, qH, qP] = [A, F, H, A.parent].map(o => giroDe(mt(o), new Q4()))
    const g1 = new Q4().setFromUnitVectors(E.clone().sub(S).normalize(), E2.clone().sub(S).normalize())
    const g2 = new Q4().setFromUnitVectors(M.clone().sub(E).normalize().applyQuaternion(g1), T2.clone().sub(E2).normalize()).multiply(g1)
    qA.premultiply(g1); qF.premultiply(g2)
    // cada tramo arranca un poco despues que el anterior: hombro, codo y mano (`wF`, `wH`)
    const pon = (o, padre, q, k = w) => { guarda(o); o.quaternion.slerp(padre.clone().invert().multiply(q), k) }
    // con algo en la mano: la mano (y el objeto) sigue como estaba, cediendo un poco con el antebrazo para no partir la muneca
    if (!P.p) { pon(A, qP, qA); pon(F, qA, qF, wF); pon(H, qF, qH.clone().slerp(g2.multiply(qH), 0.25), wH); A.updateMatrixWorld(true); return }
    // la mano: de sus ejes de ahora (dedos, canto, palma, por los nudillos) a los que pide el porte
    const eje = (dedos, palma) => { const y = dedos.clone().normalize(), z = palma.clone().addScaledVector(y, -palma.dot(y)).normalize(); return new THREE.Matrix4().makeBasis(new V3().crossVectors(y, z), y, z) }
    const K = k => pos(this.bones[n + 'Hand' + k + '1']), canto = K('Index').sub(K('Pinky')), dedos = K('Middle').sub(M), palma = new V3().crossVectors(dedos, canto).multiplyScalar(i ? -1 : 1)
    const gira = v => P.gira ? v.applyAxisAngle(_a.set(0, 0, 1), P.gira) : v
    const qH2 = new Q4().setFromRotationMatrix(eje(gira(en(P.dedos)), gira(en(P.palma))).multiply(eje(dedos, palma).transpose())).multiply(qH)
    // la torsion de la muneca la hace el antebrazo (cubito y radio): si no, la piel se estrangula
    const rel = qF.clone().invert().multiply(qH2).multiply(H.quaternion.clone().invert()), tor = new Q4(0, rel.y, 0, rel.w).normalize(); if (tor.w < 0) tor.set(0, -tor.y, 0, -tor.w)
    qF.multiply(new Q4().slerp(tor, 0.7))
    pon(A, qP, qA); pon(F, qA, qF, wF); pon(H, qF, qH2, wH)
    if (P.puno) for (const k of ['Index', 'Middle', 'Ring', 'Pinky']) for (const f of [1, 2, 3]) { const D = this.bones[n + 'Hand' + k + f]; if (D) guarda(D), D.quaternion.multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), P.puno * wH)) }
    A.updateMatrixWorld(true)
    if (P.pulgar) for (const f of [1, 2, 3]) { const D = this.bones[n + 'HandThumb' + f], sig = this.bones[n + 'HandThumb' + (f + 1)] || (D && D.children[0]); if (!D || !sig) continue
      const g = new Q4().setFromUnitVectors(pos(sig).sub(pos(D)).normalize(), _a.set(0, 1, 0)), q0 = giroDe(mt(D), new Q4()), qp = giroDe(mt(D.parent), new Q4())
      pon(D, qp, g.multiply(q0)); D.updateMatrixWorld(true) }
  }

  /** El cuerpo del rato: tronco, hombros, cuello y cabeza se reparten el giro (en los ejes del cuerpo), encima de su animacion. */
  cabezaDelRato(G, w, wt = w) {
    const { mira: [abajo, giro, vaiven], torso: [tx, ty, tz] = [0, 0, 0], ladeo = 0, cabecea = 0, veces = 1 } = G.R, t = (this.time - G.t0) / G.dur, R = this.lean.matrixWorld.clone().invert()
    const onda = Math.sin(t * Math.PI * 2), y = (giro * G.lado + vaiven * onda) * w, x = (abajo + cabecea * Math.sin(t * Math.PI * 2 * veces)) * w, L = G.lado
    const T = [tx * wt, (ty * L + (G.R.vaiven || 0) * onda) * wt, tz * L * wt]
    for (const [n, a, b, c] of [['Spine', T[0] * 0.4, T[1] * 0.3, T[2] * 0.4], ['Spine1', T[0] * 0.3, T[1] * 0.35, T[2] * 0.3], ['Spine2', T[0] * 0.3, T[1] * 0.35, T[2] * 0.3],
      ['Neck', x * 0.45, y * 0.45, ladeo * L * w * 0.4], ['Head', x * 0.55, y * 0.55, ladeo * L * w * 0.6]]) {
      const o = this.bones['mixamorig' + n]; if (!o || !(a || b || c)) continue
      const q = m => giroDe(new THREE.Matrix4().multiplyMatrices(R, m.matrixWorld), new Q4()), dq = new Q4().setFromEuler(new THREE.Euler(a, b, c, 'YXZ'))
      const nuevo = q(o.parent).invert().multiply(dq).multiply(q(o)); if (!this.movidos.has(o)) this.movidos.set(o, o.quaternion.clone())
      o.quaternion.copy(nuevo); o.updateMatrixWorld(true) }
  }
  /** Cuanto manda un gesto a los `t` segundos: entra, se queda y sale. */
  peso(G, t) { return smoother(t / G.fi) * (1 - smoother((t - (G.dur - G.fo)) / G.fo)) }
  /** El sitio de la mano `i` en este momento del rato: con su vaiven (`ritmo`), su giro y sus dedos. */
  manoDelRato(G, i) {
    const P = G.sitios[i], R = G.R, t = this.time - G.t0, f = t / G.dur * Math.PI * 2 * (R.veces || 0), s = i ? -1 : 1, [a, b, c] = R.ritmo || [0, 0, 0]
    // la mano va detras del brazo (medio radian) y nunca se queda clavada en el aire
    const o = Math.sin(f), o2 = Math.sin(f - 0.6), v = 0.006
    return { ...P, mueve: new V3(s * a * o + v * Math.sin(t * 1.9), b * o + v * Math.sin(t * 2.7 + 1), c * o + v * Math.sin(t * 1.4 + 2)), gira: -s * (R.gira || 0) * o2, puno: P.puno + (R.cierra || 0) * (0.5 + o2 / 2) }
  }

  // ---------- paso de simulacion ----------
  update(dt) {
    this.time += dt
    const acc = AJUSTES.acc; this.v += Math.max(-acc * dt, Math.min(acc * dt, this.vt - this.v)); const v = this.v
    this.vi += Math.max(-acc * dt, Math.min(acc * dt, this.vvt - this.vi)); const vi = this.vi
    let d = this.goal - this.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI
    if (this.turn) { const T = this.turn, t = (this.time - T.t0) / T.dur; this.heading = T.from + T.d * smooth((t - 0.12) / 0.76); this.yawRate = 0
      T.w = T.k * smoother(Math.min(t / 0.18, 1)) * (1 - smoother((t - 0.8) / 0.2)); if (t >= 1) { this.heading = T.from + T.d; for (const a of Object.values(T.s.acts)) a.stop(); this.turn = null } }
    else if (Math.abs(d) > 0.35 && v < 0.3) this.startTurn(d)
    else { const rate = Math.min(4.5, 1.8 + Math.abs(d) * 2.6), st = Math.sign(d) * Math.min(Math.abs(d), rate * dt); this.heading += st; this.yawRate += (st / dt - this.yawRate) * Math.min(1, dt * 8) }
    // estados de locomocion
    // andar o estar quieto lo decide la velocidad REAL (quien se mueve de verdad anda, aunque su paso se anime
    // despacio porque se dibuja grande); el ritmo del paso, la que se ve (vi)
    const vw = Math.max(vi, Math.min(v, 1.2) * Math.min(1, vi / 0.3))
    const S = AJUSTES.suave ? smoother : smooth, [q0, q1] = AJUSTES.quieto, [c0, c1] = AJUSTES.correr
    const wi = 1 - S((vw - q0) / q1), wr = S((vw - c0) / c1), ww = Math.max(0, 1 - wi - wr)
    // zancada: la parte del andar que se ve (el resto, reposo) para que el pie no patine cuando el ciclo va más deprisa que el suelo
    const am = this.amplitud === undefined ? 1 : this.amplitud
    this.amp = this.amp === undefined ? am : this.amp + (am - this.amp) * Math.min(1, dt * 4)
    const WS = { idle: wi + ww * (1 - this.amp), walk: ww * this.amp, run: wr }
    const L = this.shared.clips, W = this.src['loco.walk'].dur, R = this.src['loco.run'].dur
    // ritmo del paso: el de cada clip escalado para que el pie apoyado no patine (ZANCADA), mezclado con el mismo peso
    // con el que se mezclan andar y correr
    const fW = 1 / W, fR = 1 / R, Z = ZANCADA_DE[this.id] || [ZANCADA.walk, ZANCADA.run], fAndar = fW * Math.max(0.28, vi / Z[0]), fCorrer = fR * Math.max(0.6, vi / Z[1])
    const f = fAndar + (fCorrer - fAndar) * wr
    if (vi < 0.05) this.phase = 0; else this.phase = (this.phase + f * dt) % 1
    // gestos: envolventes
    const gw = { spine: 0, head: 0, armL: 0, armR: 0, lower: 0 }
    for (let i = this.gest.length - 1; i >= 0; i--) { const G = this.gest[i], t = this.time - G.t0
      if (t >= G.dur) { for (const a of Object.values(G.s.acts)) { a.stop(); a.enabled = false } this.gest.splice(i, 1); continue }
      G.w = this.peso(G, t)
      for (const g of Object.keys(G.s.acts)) gw[g] = Math.min(1, gw[g] + G.w) }
    if (this.turn) { for (const g of ['lower', 'spine']) gw[g] = Math.min(1, gw[g] + this.turn.w) }
    // pesos de sujecion con suavizado
    for (const g of GROUP_NAMES) { const tgt = this.hwT[g], cur = this.hw[g]; this.hw[g] += Math.max(-dt / this.rates.equip, Math.min(dt / this.rates.equip, tgt - cur)) }
    // peso propio de cada objeto: el que entra espera a que el rival de su mano se haya guardado
    for (const [n, it] of Object.entries(this.items)) {
      const riv = this.rivales(n).map(m => this.items[m])
      if (it.target === 1) { if (!riv.some(r => r.target === 0 && r.k > 0.2)) it.k = Math.min(1, it.k + dt / this.rates.equip) }
      else it.k = Math.max(0, it.k - dt / (riv.some(r => r.target === 1) ? 0.25 : this.rates.equip))
    }
    const kk = {}; for (const [n, it] of Object.entries(this.items)) kk[n] = smoother(it.k)
    // pesos finales: por grupo, lo que sostienen los objetos (sin pasar de 1) y el resto, la locomocion libre
    const setW = (key, g, w) => { const s = this.src[key]; if (!s || !s.acts[g]) return; s.acts[g].setEffectiveWeight(w) }
    for (const g of GROUP_NAMES) {
      const e = gw[g] || 0, base = (1 - e)
      const mios = Object.keys(this.items).filter(n => HOLD_COVER[n].includes(g)), suma = mios.reduce((a, n) => a + kk[n], 0), H = Math.min(1, suma)
      for (const st of ['idle', 'walk', 'run']) setW('loco.' + st, g, base * (1 - H) * WS[st])
      for (const n of mios) for (const st of ['idle', 'walk', 'run']) setW(`hold.${n}.${st}`, g, base * WS[st] * kk[n] / Math.max(1, suma))
    }
    // gestos y giros: reparten el peso restante
    for (const G of this.gest) { const tot = {}; for (const g of Object.keys(G.s.acts)) { const sum = this.gest.reduce((a, x) => a + (x.s.acts[g] ? x.w : 0), 0); G.s.acts[g].setEffectiveWeight(sum > 1 ? G.w / sum * Math.min(1, gw[g]) : G.w) } }
    if (this.turn) for (const g of Object.keys(this.turn.s.acts)) this.turn.s.acts[g].setEffectiveWeight(this.turn.w)
    // tiempos sincronizados con la fase
    for (const [key, s] of Object.entries(this.src)) {
      if (!s.sync) continue
      let tm
      if (s.sync === 'walk' || s.sync === 'run') tm = (((this.phase + this.shared.phaseOff[s.clip.name]) % 1) * s.dur)
      else tm = ((this.phase % 1) * s.dur)           // hold: fase 0 = pie izquierdo adelante
      for (const a of Object.values(s.acts)) a.time = tm
    }
    // el mezclador solo escribe el hueso que CAMBIA: lo que movio el porte vuelve antes a su animacion, o se acumularia
    for (const [o, q] of this.movidos) o.quaternion.copy(q)
    this.movidos.clear()
    this.mixer.update(dt)
    // alta/baja de objetos
    for (const [n, it] of Object.entries(this.items)) {
      if (it.target === 1) it.t = smooth((it.k - 0.35) / 0.4)
      else it.t = smooth((it.k - 0.15) / 0.4)
      const esc = it.target === 1 && this.rebote ? sobreimpulso(it.t) : it.t
      for (const p of it.parts) { p.wrapper.scale.setScalar(Math.max(0.001, esc)); p.wrapper.visible = it.t > 0.01 }
      if (it.target === 0 && it.k <= 0.001) {
        for (const p of it.parts) p.bone.remove(p.wrapper)
        for (const st of ['idle', 'walk', 'run']) { const s = this.src[`hold.${n}.${st}`]; if (s) for (const a of Object.values(s.acts)) a.setEffectiveWeight(0) }
        delete this.items[n]
      }
    }
    if (this.turn == null && v > 0.05 && !this.opts.fija) this.root.position.addScaledVector(new V3(Math.sin(this.heading), 0, Math.cos(this.heading)), v * dt)
    this.root.rotation.y = this.heading
    const M = AJUSTES.inclinaMax, lean = Math.max(-M, Math.min(M, -this.yawRate * AJUSTES.inclinaK * Math.min(1, v / 2))), kr = Math.min(1, dt * AJUSTES.inclinaRitmo); this.lean.rotation.z += (lean - this.lean.rotation.z) * kr
    if (AJUSTES.avance || this.lean.rotation.x) this.lean.rotation.x += (AJUSTES.avance * Math.min(1, v / 3) - this.lean.rotation.x) * kr
    this.root.updateMatrixWorld(true)
    // cambiar de porte (se pone o se quita algo): el brazo cae, y de ahi va al sitio nuevo
    if (this.porte) for (const i of [0, 1]) { const otro = this.porteQ[i] !== this.porte[i]
      this.pw[i] = Math.max(0, Math.min(1, this.pw[i] + (otro ? -dt : dt) / 0.35)); if (otro && !this.pw[i]) this.porte[i] = this.porteQ[i]
      const g = i ? 'armR' : 'armL', H = Object.keys(this.items).reduce((a, n) => a + (HOLD_COVER[n].includes(g) ? kk[n] || 0 : 0), 0)
      const rato = this.gest.reduce((a, G) => a + (G.R && G.sitios[i] ? G.w : 0), 0)
      this.brazoDelPorte(i, smoother(this.pw[i]) * WS.idle * (1 - (gw[g] || 0)) * (1 - Math.min(1, H)) * (1 - Math.min(1, rato))) }
    for (const G of this.gest) {
      if (G.R) { this.cabezaDelRato(G, G.suelta ? G.w : G.w * (1 - this.hw.head), G.w); for (const i of [0, 1]) if (G.sitios[i]) { const k = G.suelta ? 1 : 1 - this.hw[i ? 'armR' : 'armL'], t = this.time - G.t0; this.brazoDelPorte(i, G.w * k, this.manoDelRato(G, i), this.peso(G, t - 0.07) * k, this.peso(G, t - 0.13) * k) } }
      if (G.lleva) for (const i of [0, 1]) { const mueve = apartarMano(G.lleva, i, (this.time - G.t0) / G.dur); if (mueve) this.brazoDelPorte(i, 1, { mueve: mueve.multiplyScalar(G.w) }) } }
    if (this.miraA != null || this.miraY) this.ojos(dt)
    if (this.post) this.post(dt)
  }
}
