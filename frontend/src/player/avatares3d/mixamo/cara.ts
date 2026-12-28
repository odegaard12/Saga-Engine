import * as THREE from 'three'
import type { AvatarMotor } from './avatar'

/**
 * La cara de cerca (tienda y ficha de jugador): ojos que brillan y buscan la cámara, parpadeo, humor y boca.
 *
 * Desde el 27/12/2026 los personajes traen sus propios gestos de cara (morphs `parpadeo`, `sonrisa`, `boca_a`, `mira_izq`…
 * en la malla de la cabeza y en la de las pestañas). Antes no traían ninguno y aquí se fabricaban dos moviendo la piel.
 * Un cuerpo sin ellos (uno viejo guardado en el móvil) sigue valiendo: gira la cabeza y brilla, sin gesticular.
 * En el mapa no se usan: la cara mide unos píxeles y sin morphs el cuerpo entero va en una sola malla.
 *
 * Los ojos son dos esferas mates como la piel. Aquí se les pone delante una CÓRNEA: un casquete transparente que sólo
 * suma el reflejo (mezcla aditiva sobre negro), de modo que la luz de estudio deja su puntito de brillo en el ojo. Se
 * busca la posición de los ojos en la geometría una vez por personaje (las dos piezas sueltas pequeñas y simétricas de la
 * cabeza) y la córnea va colgada del hueso de la cabeza y gira con la mirada.
 */

type Ojo = { pos: THREE.Vector3; r: number; adelante: THREE.Vector3 }
const OJOS = new Map<string, Ojo[] | null>()
const CORNEA = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material }>()

/** Cuánto hay de cada gesto de cara (0-1). */
export type Cara = Readonly<Record<string, number>>

/** Las piezas sueltas (conectadas por triángulos o por vértices en el mismo sitio) de una geometría. */
function piezasSueltas(g: THREE.BufferGeometry): Int32Array {
  const pos = g.attributes.position
  const n = pos.count
  const padre = new Int32Array(n)
  for (let i = 0; i < n; i += 1) padre[i] = i
  const raiz = (i: number): number => {
    while (padre[i] !== i) {
      padre[i] = padre[padre[i]]
      i = padre[i]
    }
    return i
  }
  const unir = (a: number, b: number) => {
    const x = raiz(a)
    const y = raiz(b)
    if (x !== y) padre[x] = y
  }
  const visto = new Map<string, number>()
  for (let i = 0; i < n; i += 1) {
    const k = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`
    const j = visto.get(k)
    if (j === undefined) visto.set(k, i)
    else unir(i, j)
  }
  const idx = g.index
  if (idx)
    for (let t = 0; t + 2 < idx.count; t += 3) {
      unir(idx.getX(t), idx.getX(t + 1))
      unir(idx.getX(t), idx.getX(t + 2))
    }
  for (let i = 0; i < n; i += 1) padre[i] = raiz(i)
  return padre
}

/**
 * Los dos ojos del personaje, en el espacio del hueso de la cabeza (con el avatar en reposo), o null si no se
 * encuentran con seguridad (y entonces no se toca nada).
 */
export function ojosDe(av: AvatarMotor): Ojo[] | null {
  if (OJOS.has(av.id)) return OJOS.get(av.id) ?? null
  let ojos: Ojo[] | null = null
  try {
    ojos = buscarOjos(av)
  } catch {
    ojos = null
  }
  OJOS.set(av.id, ojos)
  return ojos
}

function buscarOjos(av: AvatarMotor): Ojo[] | null {
  const piel = av.parts.find((p) => p.role === 'skin')?.mesh
  const cabeza = av.model.getObjectByName('mixamorigHead')
  if (!piel || !cabeza) return null
  av.root.updateMatrixWorld(true)
  piel.skeleton.update()
  const g = piel.geometry
  const pieza = piezasSueltas(g)
  const grupos = new Map<number, number[]>()
  for (let i = 0; i < pieza.length; i += 1) {
    const l = grupos.get(pieza[i])
    if (l) l.push(i)
    else grupos.set(pieza[i], [i])
  }
  // En el mundo, con el avatar en reposo; al final se pasa al espacio del hueso de la cabeza.
  const centroCabeza = cabeza.getWorldPosition(new THREE.Vector3())
  const candidatos: { c: THREE.Vector3; r: number; frente: THREE.Vector3 }[] = []
  for (const vertices of grupos.values()) {
    if (vertices.length < 30 || vertices.length > 3000) continue
    const puntos = vertices.map((i) =>
      piel.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(piel.matrixWorld)
    )
    // Un ojo es un casquete de globo de 1 a 2 cm de radio, cerca de la cabeza y por encima de su hueso.
    const e = esfera(puntos)
    if (!e || e.r < 0.01 || e.r > 0.02 || e.error > e.r * 0.08) continue
    if (e.c.y < centroCabeza.y || e.c.distanceTo(centroCabeza) > 0.2) continue
    // Hacia dónde mira: del centro del globo al centro de lo que se ve de él.
    const medio = puntos.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(puntos.length)
    const frente = medio.sub(e.c)
    if (frente.length() < e.r * 0.2) continue
    candidatos.push({ c: e.c, r: e.r, frente: frente.normalize() })
  }
  // La pareja más parecida (mismo radio, mirando a lo mismo) a 3,5-9 cm una de otra.
  let mejor: [number, number] | null = null
  let error = Infinity
  for (let a = 0; a < candidatos.length; a += 1)
    for (let b = a + 1; b < candidatos.length; b += 1) {
      const A = candidatos[a]
      const B = candidatos[b]
      const sep = A.c.distanceTo(B.c)
      if (sep < 0.035 || sep > 0.09) continue
      const e = Math.abs(A.r - B.r) + (1 - A.frente.dot(B.frente)) * 0.05
      if (e < error) {
        error = e
        mejor = [a, b]
      }
    }
  if (!mejor || error > 0.006) return null
  const inv = new THREE.Matrix4().copy(cabeza.matrixWorld).invert()
  const escala = new THREE.Vector3().setFromMatrixScale(cabeza.matrixWorld).x
  return mejor.map((k) => ({
    pos: candidatos[k].c.clone().applyMatrix4(inv),
    // El radio en unidades del hueso (la cabeza puede llevar la escala del modelo).
    r: candidatos[k].r / escala,
    adelante: candidatos[k].frente.clone().transformDirection(inv).normalize(),
  }))
}

/** La esfera que mejor pasa por unos puntos (mínimos cuadrados algebraicos), con su error medio, o null. */
export function esfera(
  puntos: THREE.Vector3[]
): { c: THREE.Vector3; r: number; error: number } | null {
  // x²+y²+z² = 2a·x + 2b·y + 2c·z + d  ->  ecuaciones normales 4x4.
  // Centrados en su media (si no, con coordenadas de 1,6 m y radios de 1,5 cm, la cuenta pierde precisión).
  const m = puntos
    .reduce((s, p) => s.add(p), new THREE.Vector3())
    .divideScalar(Math.max(1, puntos.length))
  const M = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0])
  for (const q of puntos) {
    const p = q.clone().sub(m)
    const f = [2 * p.x, 2 * p.y, 2 * p.z, 1]
    const w = p.x * p.x + p.y * p.y + p.z * p.z
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 4; j += 1) M[i][j] += f[i] * f[j]
      M[i][4] += f[i] * w
    }
  }
  for (let i = 0; i < 4; i += 1) {
    let piv = i
    for (let k = i + 1; k < 4; k += 1) if (Math.abs(M[k][i]) > Math.abs(M[piv][i])) piv = k
    if (Math.abs(M[piv][i]) < 1e-12) return null
    ;[M[i], M[piv]] = [M[piv], M[i]]
    for (let k = 0; k < 4; k += 1) {
      if (k === i) continue
      const f = M[k][i] / M[i][i]
      for (let j = i; j < 5; j += 1) M[k][j] -= f * M[i][j]
    }
  }
  const [a, b, c, d] = M.map((fila, i) => fila[4] / fila[i])
  const r = Math.sqrt(Math.max(0, d + a * a + b * b + c * c))
  const centro = new THREE.Vector3(a, b, c).add(m)
  const error = puntos.reduce((s, p) => s + Math.abs(p.distanceTo(centro) - r), 0) / puntos.length
  return { c: centro, r, error }
}

function cornea(id: string, r: number) {
  let c = CORNEA.get(id)
  if (!c) {
    // Un casquete de 28° alrededor de +y (sólo el centro del ojo); se orienta a «adelante» al colgarlo. Con 50° asomaba por
    // encima de la abertura del ojo y el reflejo dejaba manchas de brillo en el párpado (17/10/2026).
    const geo = new THREE.SphereGeometry(r * 1.02, 20, 6, 0, Math.PI * 2, 0, 0.49)
    const mat = new THREE.MeshStandardMaterial({
      color: 0x000000,
      roughness: 0.06,
      metalness: 0,
      envMapIntensity: 0.8,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    c = { geo, mat }
    CORNEA.set(id, c)
  }
  return c
}

/** Pone las córneas (brillo de los ojos) a un avatar de la tienda o la ficha. No hace nada si no encuentra los ojos. */
export function ponerCorneas(av: AvatarMotor): boolean {
  const ojos = ojosDe(av)
  const cabeza = av.model.getObjectByName('mixamorigHead')
  if (!ojos || !cabeza) return false
  for (const o of ojos) {
    const { geo, mat } = cornea(av.id, o.r)
    const m = new THREE.Mesh(geo, mat)
    m.name = 'cornea'
    m.userData.adelante = o.adelante
    m.position.copy(o.pos)
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), o.adelante)
    m.renderOrder = 2
    cabeza.add(m)
  }
  return true
}

/** Las mallas de este avatar que traen gestos (la cabeza y, si las tiene, las pestañas). */
const mallasDeCara = (av: AvatarMotor) => av.meshes.filter((m) => m.morphTargetDictionary && m.morphTargetInfluences)

/** Pone la cara tal cual (lo que no se nombre, a cero). Devuelve cuánto ha cambiado lo que más. */
export function ponerCara(av: AvatarMotor, cara: Cara): number {
  let cambio = 0
  for (const m of mallasDeCara(av)) {
    const pesos = m.morphTargetInfluences as number[]
    for (const [gesto, i] of Object.entries(m.morphTargetDictionary as Record<string, number>)) {
      const v = cara[gesto] ?? 0
      cambio = Math.max(cambio, Math.abs(v - pesos[i]))
      pesos[i] = v
    }
  }
  return cambio
}

/** Cierre del párpado (0 abierto, 1 cerrado) a los `t` segundos de empezar el parpadeo: baja en 70 ms y sube en 110. */
export function cierre(t: number): number {
  if (t < 0 || t > 0.18) return 0
  return t < 0.07 ? t / 0.07 : 1 - (t - 0.07) / 0.11
}

/** La cara de estar tranquilo (la de los retratos) y los humores por los que va pasando, sin prisa. */
export const CARA_TRANQUILA: Cara = { sonrisa: 0.38, mejillas: 0.12 }
const HUMORES: readonly Cara[] = [
  CARA_TRANQUILA,
  { sonrisa: 0.7, mejillas: 0.35, cejas: 0.12 },
  { sonrisa: 0.24, cejas: 0.4 },
  { sonrisa: 0.16, labio: 0.35 },
  CARA_TRANQUILA,
  { sonrisa: 0.5, mejillas: 0.5 },
]

/**
 * Lo que hace la cara en cada gesto del cuerpo: `[segundos desde que empieza, cara]`. Entre un punto y el siguiente se pasa
 * con suavidad y el último dura hasta que el gesto acaba. Los que hablan llevan la forma de la boca de cada sonido
 * («¡hola!» = o, l, a), igual en castellano que en gallego.
 */
const ALEGRE: Cara = { sonrisa: 0.85, mejillas: 0.5, cejas: 0.25 }
const RISA: Cara = { risa: 0.75, sonrisa: 0.4, mejillas: 0.6, cejas: 0.3 }
export const CARA_DE_GESTO: Readonly<Record<string, readonly (readonly [number, Cara])[]>> = {
  ge__salute: [[0, { sonrisa: 0.5, cejas: 0.5 }], [0.4, { boca_o: 0.85, cejas: 0.6, sonrisa: 0.2 }], [0.54, { boca_e: 0.35, sonrisa: 0.4, cejas: 0.5 }], [0.66, { boca_a: 0.8, sonrisa: 0.45, cejas: 0.5 }], [0.95, ALEGRE]],
  ge__clapping: [[0, ALEGRE], [0.5, RISA], [1.8, ALEGRE], [2.4, RISA]],
  ge__happy_hand_gesture: [[0, { cejas: 0.4, sonrisa: 0.4 }], [0.35, { boca_m: 0.9, sonrisa: 0.3 }], [0.47, { boca_e: 0.8, sonrisa: 0.5, cejas: 0.4 }], [0.72, { sonrisa: 0.7, boca_e: 0.2 }], [0.95, ALEGRE], [1.6, { guino: 1, sonrisa: 0.8, mejillas: 0.4 }], [1.85, ALEGRE]],
  ge__dismissing_gesture: [[0, { cejas: 0.4 }], [0.35, { boca_m: 0.8, cejas: 0.4 }], [0.46, { boca_o: 0.75, cejas: 0.4 }], [0.64, { boca_a: 0.7, cejas: 0.4 }], [0.8, { boca_e: 0.6, sonrisa: 0.3 }], [1.05, CARA_TRANQUILA]],
  ge__being_cocky: [[0, { cejas: 0.7, labio: 0.4 }], [0.5, { cejas: 0.9, pena: 0.5, morros: 0.35 }], [1.5, { cejas: 0.5, sonrisa: 0.4 }]],
  ge__head_nod_yes: [[0, { sonrisa: 0.5 }], [0.3, { boca_e: 0.5, sonrisa: 0.5, cejas: 0.2 }], [0.6, { sonrisa: 0.75, mejillas: 0.35, labio: 0.2 }]],
  ge__shaking_head_no: [[0, { enfado: 0.3, labio: 0.3 }], [0.3, { boca_o: 0.6, enfado: 0.35 }], [0.6, { labio: 0.6, pena: 0.45, enfado: 0.25 }]],
  ge__otear: [[0, { cejas: 0.2 }], [0.4, { mejillas: 0.9, enfado: 0.45 }], [1.6, { mejillas: 0.6, enfado: 0.3, boca_o: 0.12 }]],
  ge__reloj: [[0, {}], [0.4, { mira_abj: 0.8, enfado: 0.25 }], [1.5, { sorpresa: 0.35, cejas: 0.6, mira_abj: 0.5 }], [2, { labio: 0.6, pena: 0.3 }]],
  ge__pensar: [[0, { cejas: 0.2 }], [0.4, { mira_arr: 0.75, mira_der: 0.45, morros: 0.5, enfado: 0.25 }], [1.7, { mira_arr: 0.5, mira_izq: 0.5, labio: 0.5, enfado: 0.3 }], [2.6, { cejas: 0.7, sonrisa: 0.6 }]],
  ge__festejo: [[0, { cejas: 0.5, sonrisa: 0.5 }], [0.3, { boca_a: 0.95, cejas: 0.6, sonrisa: 0.3 }], [0.5, { boca_e: 0.7, sonrisa: 0.5 }], [0.65, { boca_m: 0.8 }], [0.78, { boca_a: 1, sonrisa: 0.4, cejas: 0.5 }], [1.2, RISA]],
  ge__ven: [[0, { cejas: 0.5, sonrisa: 0.4 }], [0.35, { boca_f: 0.8, cejas: 0.5 }], [0.47, { boca_e: 0.8, cejas: 0.5 }], [0.72, { boca_e: 0.6, sonrisa: 0.6 }], [1, ALEGRE]],
  ge__reverencia: [[0, { sonrisa: 0.5 }], [0.5, { sonrisa: 0.45, parpadeo: 0.85, labio: 0.2 }], [1.6, ALEGRE]],
}

/** La cara que toca `t` segundos después de empezar el gesto `clip`, o null si ese gesto no dice nada de la cara. */
export function caraDelGesto(clip: string | undefined, t: number): Cara | null {
  const puntos = clip ? CARA_DE_GESTO[clip] : undefined
  if (!puntos) return null
  let cara: Cara = puntos[0][1]
  for (const [desde, c] of puntos) if (t >= desde) cara = c
  return cara
}

const sinMovimiento = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * La cabeza que sigue a la cámara (tienda y ficha): un giro suave del cuello y la cabeza, con tope, que se suma a la
 * animación. Cuando la cámara queda detrás (el personaje gira en la peana), la cabeza vuelve a lo suyo.
 */
const MIRADA = new WeakMap<
  AvatarMotor,
  {
    yaw: number
    pitch: number
    reloj: number
    parpadeo: number
    vistazo: number
    dx: number
    dy: number
    /** Los ojos: hacia dónde van (rad) además de la cabeza, y cuándo dan el siguiente saltito. */
    ox: number
    oy: number
    salto: number
    sx: number
    sy: number
    humor: number
    cambioDeHumor: number
    /** La cara de ahora mismo (sin el párpado ni la mirada, que van aparte). */
    cara: Record<string, number>
  }
>()
/** Hasta dónde giran los ojos sin la cabeza (rad): con los morphs de mirada al máximo. */
const LIMITE_OJOS = 0.42
const LIMITE_YAW = 0.7
const LIMITE_ARRIBA = 0.22
const LIMITE_ABAJO = 0.12
const _q = new THREE.Quaternion()
const _p = new THREE.Quaternion()
const _r = new THREE.Quaternion()
const _v = new THREE.Vector3()
const _eje = new THREE.Vector3()

function girarEnMundo(hueso: THREE.Object3D, eje: THREE.Vector3, angulo: number) {
  if (!hueso.parent || Math.abs(angulo) < 1e-5) return
  // local' = P⁻¹ · R · P · local (R en el espacio del mundo).
  hueso.parent.getWorldQuaternion(_p)
  _r.setFromAxisAngle(eje, angulo)
  _q.copy(_p).invert().multiply(_r).multiply(_p)
  hueso.quaternion.premultiply(_q)
  hueso.updateMatrixWorld(true)
}

/**
 * La pose de la animación de cada hueso, sin la mirada encima.
 *
 * three.js NO reescribe un hueso si la animación le da el mismo valor que el fotograma anterior. Con la gaita la
 * cabeza va en una pose fija (el agarre la sujeta), así que el giro de la mirada se SUMABA en cada fotograma: la
 * cabeza acababa torcida 40-55° y dando vueltas (16/10/2026). Ahora, si el hueso sigue como lo dejó la mirada, se
 * parte de la pose guardada en vez de la ya girada.
 */
const POSE = new WeakMap<THREE.Object3D, { base: THREE.Quaternion; puesta: THREE.Quaternion }>()

function partirDeLaAnimacion(hueso: THREE.Object3D) {
  const p = POSE.get(hueso)
  if (p && hueso.quaternion.equals(p.puesta)) hueso.quaternion.copy(p.base)
  else if (p) p.base.copy(hueso.quaternion)
  else POSE.set(hueso, { base: hueso.quaternion.clone(), puesta: new THREE.Quaternion() })
}

function anotarPuesta(hueso: THREE.Object3D) {
  POSE.get(hueso)?.puesta.copy(hueso.quaternion)
}

/**
 * Devuelve si la mirada o el parpadeo han movido algo en este fotograma (más de 0,01°, o un párpado a medio cerrar): quien
 * dibuja sólo cuando hay cambio (escenaTienda.ts) lo necesita para no perder el parpadeo.
 */
export function mirarA(av: AvatarMotor, punto: THREE.Vector3, dt: number): boolean {
  const cuello = av.model.getObjectByName('mixamorigNeck')
  const cabeza = av.model.getObjectByName('mixamorigHead')
  if (!cuello || !cabeza) return false
  partirDeLaAnimacion(cuello)
  partirDeLaAnimacion(cabeza)
  cuello.updateMatrixWorld(true)
  let m = MIRADA.get(av)
  if (!m) {
    m = { yaw: 0, pitch: 0, reloj: 0, parpadeo: 2.5 + Math.random() * 2, vistazo: 1.5, dx: 0, dy: 0, ox: 0, oy: 0, salto: 1, sx: 0, sy: 0, humor: 0, cambioDeHumor: 4, cara: {} }
    MIRADA.set(av, m)
  }
  // Vivo: parpadea cada 2,5-6 s (a veces dos seguidos) y cambia un poco hacia dónde mira cada 1,5-4 s.
  m.reloj += dt
  if (m.reloj > m.parpadeo + 0.18)
    m.parpadeo = m.reloj + (Math.random() < 0.15 ? 0.25 : 2.5 + Math.random() * 3.5)
  if (m.reloj > m.vistazo) {
    m.vistazo = m.reloj + 1.5 + Math.random() * 2.5
    m.dx = (Math.random() - 0.5) * 0.16
    m.dy = (Math.random() - 0.5) * 0.08
    // Al cambiar de sitio la mirada, muchas veces se parpadea (como hace cualquiera).
    if (Math.random() < 0.35) m.parpadeo = Math.min(m.parpadeo, m.reloj)
  }
  const cierreAhora = cierre(m.reloj - m.parpadeo)
  const cierreAntes = cierre(m.reloj - dt - m.parpadeo)
  // Hacia dónde queda el punto visto desde la cabeza, en el marco del cuerpo (+z = adelante).
  const desde = cabeza.getWorldPosition(_v)
  const d = av.root.worldToLocal(punto.clone()).sub(av.root.worldToLocal(desde.clone()))
  const yaw = Math.atan2(d.x, d.z)
  const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
  // Detrás (más de ~110°): no se retuerce, vuelve al frente.
  const quiere = Math.abs(yaw) < 1.9
  // 27/12: con la gaita en la boca la cabeza se queda en su sitio (si no, el soprete quedaba en el aire) y miran los ojos.
  const soplando = soplaLaGaita(av)
  const yawObj = soplando ? 0 : quiere ? Math.max(-LIMITE_YAW, Math.min(LIMITE_YAW, yaw + m.dx)) : 0
  const pitchObj = soplando ? 0 : quiere ? Math.max(-LIMITE_ABAJO, Math.min(LIMITE_ARRIBA, pitch + 0.12 + m.dy)) : 0
  const k = 1 - Math.exp(-dt * 4)
  const yawAntes = m.yaw
  const pitchAntes = m.pitch
  m.yaw += (yawObj - m.yaw) * k
  m.pitch += (pitchObj - m.pitch) * k
  av.root.updateMatrixWorld(true)
  const arriba = _eje.set(0, 1, 0).transformDirection(av.root.matrixWorld)
  girarEnMundo(cuello, arriba, m.yaw * 0.45)
  girarEnMundo(cabeza, arriba, m.yaw * 0.55)
  // Cabeceo alrededor del eje lateral del cuerpo (−x del avatar: positivo = mirar arriba).
  const lado = new THREE.Vector3(-1, 0, 0).transformDirection(av.root.matrixWorld)
  girarEnMundo(cuello, lado, m.pitch * 0.4)
  girarEnMundo(cabeza, lado, m.pitch * 0.6)
  // El tocado acaba de girar con la cabeza: lo que se aprieta debajo se vuelve a colocar (iba un giro por detrás y asomaba el pelo).
  cabeza.updateMatrixWorld(true)
  av.actualizarRecorte()
  anotarPuesta(cuello)
  anotarPuesta(cabeza)
  const cambioDeCara = moverCara(av, m, dt, cierreAhora, quiere ? (soplando ? yaw : yawObj) - m.yaw : 0, quiere ? (soplando ? pitch : pitchObj) - m.pitch : 0)
  return cambioDeCara > 0.004 || cierreAhora > 0 || cierreAntes > 0 || Math.abs(m.yaw - yawAntes) + Math.abs(m.pitch - pitchAntes) > 2e-4
}

/**
 * La cara de este fotograma: el gesto en curso (o el humor), la mirada y el párpado. Los ojos llegan antes que la cabeza
 * (`faltaX`/`faltaY`: lo que a la cabeza le queda por girar) y dan saltitos pequeños; la boca va rápida y el humor, despacio.
 */
/** ¿Está tocando la gaita? (Con un gesto, suelta el soprete y vuelve a mirar y a hablar.) */
function soplaLaGaita(av: AvatarMotor): boolean {
  const it = (av.items as Record<string, { target?: number } | undefined>).gaita
  return it?.target === 1 && av.gest.length === 0
}

function moverCara(
  av: AvatarMotor,
  m: NonNullable<ReturnType<typeof MIRADA.get>>,
  dt: number,
  parpado: number,
  faltaX: number,
  faltaY: number
): number {
  const g = av.gest[av.gest.length - 1] as { n?: string; t0: number; dur: number } | undefined
  const t = g ? av.time - g.t0 : 0
  const delGesto = g && t < g.dur - 0.35 ? caraDelGesto(g.n, t) : null
  if (m.reloj > m.cambioDeHumor && !sinMovimiento()) {
    m.cambioDeHumor = m.reloj + 3.5 + Math.random() * 5
    m.humor = (m.humor + 1 + Math.floor(Math.random() * (HUMORES.length - 1))) % HUMORES.length
  }
  if (m.reloj > m.salto && !sinMovimiento()) {
    m.salto = m.reloj + 0.7 + Math.random() * 2.2
    m.sx = (Math.random() - 0.5) * 0.12
    m.sy = (Math.random() - 0.5) * 0.06
  }
  // Soplando: labios juntos y mofletes que se llenan y se vacían despacio.
  const meta = delGesto ?? (soplaLaGaita(av) ? { morros: 0.75, mejillas: 0.45 + 0.35 * Math.sin(m.reloj * 1.7) } : HUMORES[m.humor])
  const k = 1 - Math.exp(-dt * (delGesto ? 16 : 3.5))
  for (const gesto of new Set([...Object.keys(m.cara), ...Object.keys(meta)])) {
    const v = (m.cara[gesto] ?? 0) + ((meta[gesto] ?? 0) - (m.cara[gesto] ?? 0)) * k
    if (v < 0.002 && !meta[gesto]) delete m.cara[gesto]
    else m.cara[gesto] = v
  }
  const kOjos = 1 - Math.exp(-dt * 26)
  const tope = (x: number) => Math.max(-LIMITE_OJOS, Math.min(LIMITE_OJOS, x))
  m.ox += (tope(faltaX + m.sx) - m.ox) * kOjos
  m.oy += (tope(faltaY + m.sy) - m.oy) * kOjos
  const cara: Record<string, number> = { ...m.cara }
  const suma = (gesto: string, v: number) => (cara[gesto] = Math.min(1, (cara[gesto] ?? 0) + v))
  // La izquierda del personaje es +x (como `yaw`).
  suma(m.ox > 0 ? 'mira_izq' : 'mira_der', Math.abs(m.ox) / LIMITE_OJOS)
  suma(m.oy > 0 ? 'mira_arr' : 'mira_abj', Math.abs(m.oy) / LIMITE_OJOS)
  cara.parpadeo = Math.max(cara.parpadeo ?? 0, parpado)
  // Con el ojo cerrado, la sonrisa y la mejilla no empujan más el párpado (se atravesaba con el globo).
  const cerrado = Math.max(cara.parpadeo, cara.guino ?? 0)
  if (cerrado > 0 && cara.mejillas) cara.mejillas *= 1 - cerrado
  // El brillo sigue al ojo, y con el párpado casi cerrado se quita (asomaba por la juntura).
  const x = ((cara.mira_izq ?? 0) - (cara.mira_der ?? 0)) * LIMITE_OJOS
  const y = ((cara.mira_arr ?? 0) - (cara.mira_abj ?? 0)) * LIMITE_OJOS
  for (const h of av.model.getObjectByName('mixamorigHead')?.children ?? []) {
    if (h.name !== 'cornea') continue
    h.visible = cerrado < 0.4
    _v.copy(h.userData.adelante as THREE.Vector3).applyEuler(_giroDelOjo.set(-y, x, 0))
    h.quaternion.setFromUnitVectors(_eje.set(0, 1, 0), _v)
  }
  return ponerCara(av, cara)
}
const _giroDelOjo = new THREE.Euler()
