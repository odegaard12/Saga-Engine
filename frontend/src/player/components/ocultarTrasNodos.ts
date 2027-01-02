import * as THREE from 'three'
import * as maplibregl from 'maplibre-gl'
import { correccionDeRecorte, type ComplementoDeCapa, type ContextoDeFotograma } from './nodosTresD'
import { opacidadApagada } from './mapa/entradaDeNodos'
import { ESTATURA_REAL_M, RADIO_CUERPO_M, alturaVirtualM } from '../avatares3d/mixamo/lodAvatares'

/**
 * 25/10: un muñeco 3D DETRÁS de un nodo se pintaba encima de él (el organizador: «personajes encima de nodo... mal»).
 *
 * Los nodos no son 3D: son imágenes horneadas en capas de símbolo de MapLibre, y los cuerpos van en la capa three.js
 * que se pinta después, así que no hay profundidad entre los dos. Aquí, por cada nodo a la vista, se escribe en la
 * profundidad (sin color) su SILUETA: la misma imagen, en su rectángulo exacto de pantalla, sobre un plano vertical
 * en el nodo, de cara a la cámara. Un cuerpo más lejano falla la prueba de profundidad donde la imagen es opaca y se
 * ve el nodo que MapLibre ya pintó debajo; uno más cercano sigue delante. Vertical y no plano a la profundidad del
 * suelo: el cuerpo, escalado para verse, mide decenas de metros, y con la cámara inclinada su cabeza «se acercaba» y
 * volvía a asomar por encima de la moneda.
 *
 * 16/12 (el dueño, nodo 10: «mi jugador, a medias dentro del nodo, cortado por partes»): un cuerpo EN el nodo (o a menos de su radio)
 * atraviesa ese plano: la mitad de atrás perdía la prueba de profundidad y la silueta (poste, cubo, peana) le recortaba el torso. El plano
 * se aparta de la cámara el diámetro del cuerpo a la escala a la que se dibuja (`margenDelPlanoM`): quien está en el nodo o delante queda
 * entero y encima; quien está detrás del poste, más allá de ese margen, sigue tapado por él.
 */

/** Un nodo con chincheta: su punto y las propiedades de su elemento (los nombres de sus imágenes). `pie`: dónde cae su punto del suelo en este fotograma (px CSS, y en la escena), o null si no se ve; de él cuelga su foto. */
export type SiluetaDeNodo = { clave?: string; lat: number; lon: number; props: Record<string, unknown>; pie?: { x: number; y: number; p: THREE.Vector3; mc: maplibregl.MercatorCoordinate } | null }

/** Los nodos que pinta la capa de símbolos (sin los de mapa mudo). Lo llena MapSurfaceGL. */
export const siluetasDeNodos: SiluetaDeNodo[] = []

/**
 * 16/12 (el dueño, 6.12.63: «los de DETRÁS del nodo desaparecen; deben quedar por detrás aunque se vea sólo un pie»): oclusión REAL por profundidad, por
 * cuerpo. La silueta del nodo vuelve a escribirse en la profundidad (plano vertical EN el nodo, de cara a la cámara), pero cada cuerpo elige, entero,
 * si la respeta o no (`cuerpoRespetaAlNodo`): el que queda del todo detrás de los planos que le tapan (más allá de su radio) se pinta DESPUÉS de las
 * siluetas y el nodo le tapa píxel a píxel (queda ahí, se ve por los lados y los pies); el que cruza alguno de esos planos o está sobre él se
 * pinta ANTES de ellas y va entero encima (nunca un trozo atravesando el cubo). Esta lista deja, cada fotograma, los rectángulos en pantalla
 * (px CSS) de las imágenes de cada nodo y su sitio (Mercator); y, tras ellos, los de las fotos (mapa/cartelesDeFotos.ts), que tapan igual.
 */
export type RectaDeNodo = { x0: number; y0: number; x1: number; y1: number; mx: number; my: number }
export const rectasDeNodos: RectaDeNodo[] = []

/**
 * ¿Este cuerpo (caja en pantalla `caja`; su sitio Mercator `bx,by`; radio `radio` en Mercator; `nx,ny` = hacia donde mira la cámara en horizontal) puede
 * respetar la profundidad de las siluetas? Sí si NINGÚN nodo cuya imagen se solapa con su caja tiene su plano a menos de `radio` de su centro (el plano
 * cruzaría el cuerpo). `histeresis` (0..1) relaja el umbral para quien ya lo respeta (sin parpadeo en el borde). Puro, para probarlo en Node.
 */
export function cuerpoRespetaAlNodo(caja: { x0: number; y0: number; x1: number; y1: number }, bx: number, by: number, nx: number, ny: number, rectas: readonly RectaDeNodo[], radio: number, yaLoRespeta = false): boolean {
  const umbral = radio * (yaLoRespeta ? 0.85 : 1.15)
  let cruza = false
  let tapado = false
  for (const r of rectas) {
    const w = Math.min(caja.x1, r.x1) - Math.max(caja.x0, r.x0)
    const h = Math.min(caja.y1, r.y1) - Math.max(caja.y0, r.y0)
    if (!(w > 0 && h > 0)) continue
    const a = (bx - r.mx) * nx + (by - r.my) * ny
    if (Math.abs(a) < umbral) cruza = true
    else if (a > 0) tapado = true
  }
  // 16/12 (el dueño: «al desampliar los jugadores aparecen POR ENCIMA del nodo»): quien cruza el plano de un nodo va entero encima de ÉL, pero si otro nodo le queda DELANTE
  // (más cerca de la cámara, solapado) ese ya no puede taparle por «encima de todo»: respeta la profundidad (el que cruza sólo le recorta donde se tocan, y están a un lado).
  return !cruza || tapado
}

/** ¿La caja del cuerpo (px CSS) se solapa con la imagen de algún nodo? Sólo entonces hace falta su fantasma. */
export function cajaTocaNodo(caja: { x0: number; y0: number; x1: number; y1: number }, rectas: readonly RectaDeNodo[]): boolean {
  for (const r of rectas) if (Math.min(caja.x1, r.x1) > Math.max(caja.x0, r.x0) && Math.min(caja.y1, r.y1) > Math.max(caja.y0, r.y0)) return true
  return false
}

/**
 * 20/12 (el dueño eligió «fantasma» con la maqueta delante: «unos personajes se cortan en el nodo»): lo que el nodo tapa de un cuerpo no desaparece, se ve como
 * sombra oscura translúcida encima del cubo y el poste. Cada malla del cuerpo lleva una hermana (misma geometría y esqueleto) con este material: sólo pinta donde
 * la silueta del nodo marcó la plantilla (stencil = 1) y el cuerpo queda DETRÁS (profundidad mayor). Se pinta después de las siluetas y antes de los cuerpos, sin
 * escribir profundidad: un cuerpo más cercano la tapa. Va en la pasada opaca (mezcla propia, no `transparent`) para respetar ese orden.
 */
export const ORDEN_DEL_FANTASMA = -50
let materialFantasma: THREE.MeshBasicMaterial | null = null
/** Creado al primer uso (y no al cargar el módulo: las pruebas en Node lo cargan con three simulado). */
export const materialDelFantasma = (): THREE.MeshBasicMaterial => (materialFantasma ??= new THREE.MeshBasicMaterial({
  color: 0x14281f,
  opacity: 0.42, // 02/01: con 0,26 no se notaba (media persona desaparecía tras el cartel). Las manchas del 30/12 eran de pintar dos veces el mismo píxel (`stencilZPass`).
  transparent: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  // 29/12: lo opaco (una foto) sigue opaco bajo la sombra: 0,42² + 0,82. Sobre un nodo, que está en el mapa y no en esta escena, igual que siempre.
  blendDstAlpha: THREE.ConstantAlphaFactor,
  blendAlpha: 1 - 0.42 ** 2,
  depthWrite: false,
  depthTest: true,
  depthFunc: THREE.GreaterDepth,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.EqualStencilFunc,
  stencilFail: THREE.KeepStencilOp,
  stencilZFail: THREE.KeepStencilOp,
  // 30/12: cada píxel, una sola vez: donde se cruzan dos piezas (los mechones, los ojos, otra persona) la sombra salía a manchas.
  stencilZPass: THREE.ZeroStencilOp,
}))

/**
 * 30/12: quien NO respeta al nodo (va delante o cruza su plano) marca con un 2 los píxeles en que está pintado, y ahí ya no se pinta nada de un nodo: ni su silueta, ni una
 * foto (le cortaba la cabeza a quien pasaba justo por debajo), ni la sombra de otro que pasa por detrás. Al pintar cada malla y no en su material: los de la mano y los
 * complementos lo comparten entre personajes.
 */
const marcar = (_r: unknown, _s: unknown, _c: unknown, _g: unknown, m: THREE.Material): void => {
  m.stencilWrite = true
  m.stencilRef = 2
  m.stencilZPass = THREE.ReplaceStencilOp
}
const sinMarcar = (_r: unknown, _s: unknown, _c: unknown, _g: unknown, m: THREE.Material): void => {
  m.stencilWrite = false
}
export function marcarDelante(o: THREE.Object3D, si: boolean): void {
  const { onBeforeRender, onAfterRender } = THREE.Object3D.prototype
  o.onBeforeRender = si ? marcar : onBeforeRender
  o.onAfterRender = si ? sinMarcar : onAfterRender
}
/** Las siluetas y las fotos, sólo donde no hay nadie delante: 1 >= lo que haya en la plantilla. (Función: las pruebas en Node cargan el módulo con three simulado.) */
export const dondeNoHayNadieDelante = () => ({ stencilWrite: true, stencilRef: 1, stencilFunc: THREE.GreaterEqualStencilFunc }) as const

/** Cuelga (una vez) el fantasma de cada malla del cuerpo: hijo con transformación identidad; las pieles comparten esqueleto. Devuelve los fantasmas. */
export function fantasmasDe(raiz: THREE.Object3D): THREE.Object3D[] {
  const ya = raiz.userData.fantasmas as THREE.Object3D[] | undefined
  if (ya) return ya
  const mallas: THREE.Mesh[] = []
  raiz.traverse((o) => {
    const m = o as THREE.Mesh
    const mat = m.material as THREE.Material | undefined
    // sin la sombra del suelo ni los brillos (transparentes que no escriben profundidad)
    if (m.isMesh && mat && !Array.isArray(mat) && !(mat.transparent && !mat.depthWrite)) mallas.push(m)
  })
  const fantasmas: THREE.Object3D[] = []
  for (const m of mallas) {
    const piel = m as THREE.SkinnedMesh
    let f: THREE.Mesh
    if (piel.isSkinnedMesh) {
      const s = new THREE.SkinnedMesh(piel.geometry, materialDelFantasma())
      s.bind(piel.skeleton, piel.bindMatrix)
      s.bindMode = piel.bindMode
      f = s
    } else f = new THREE.Mesh(m.geometry, materialDelFantasma())
    f.userData.esFantasma = true
    f.userData.ordenBase = ORDEN_DEL_FANTASMA
    f.renderOrder = ORDEN_DEL_FANTASMA
    f.frustumCulled = false
    f.visible = false
    m.add(f)
    fantasmas.push(f)
  }
  raiz.userData.fantasmas = fantasmas
  return fantasmas
}

/** Una imagen de pie en el suelo, de cara a la cámara: su rectángulo de pantalla (`rect`) y la profundidad de sus cuatro esquinas (ver `ponerDePie`). */
export const VERTICES_DE_PIE = /* glsl */ `
uniform vec4 rect;
uniform vec4 profundidad;
uniform vec4 corr;
varying vec2 vUv;
void main() {
  vUv = vec2(position.x, 1.0 - position.y);
  // Esquinas: 0 abajo-izquierda, 1 abajo-derecha, 2 arriba-izquierda, 3 arriba-derecha.
  float z = mix(mix(profundidad.x, profundidad.y, position.x), mix(profundidad.z, profundidad.w, position.x), position.y);
  gl_Position = vec4(mix(rect.x, rect.z, position.x) * corr.x + corr.z, mix(rect.y, rect.w, position.y) * corr.y + corr.w, z, 1.0);
}`
/** El cuadrado (de 0 a 1) que coloca `VERTICES_DE_PIE`. */
export function cuadroDePie(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3))
  g.setIndex([0, 1, 2, 2, 1, 3])
  return g
}
/** Lo de este fotograma para poner imágenes de pie: la proyección y su inversa, hacia dónde mira la cámara en horizontal (Mercator: x al este, y al sur) y el tamaño del lienzo. */
export type VistaDePie = { proyeccion: THREE.Matrix4; inversa: THREE.Matrix4; n: THREE.Vector3; ancho: number; alto: number; a: THREE.Vector4; b: THREE.Vector4 }
export function vistaDePie(ctx: ContextoDeFotograma): VistaDePie {
  const lienzo = ctx.mapa.getCanvas()
  return {
    proyeccion: ctx.proyeccion,
    inversa: new THREE.Matrix4().copy(ctx.proyeccion).invert(),
    n: new THREE.Vector3(Math.sin(ctx.rumbo), -Math.cos(ctx.rumbo), 0),
    ancho: lienzo.clientWidth || 1,
    alto: lienzo.clientHeight || 1,
    a: new THREE.Vector4(),
    b: new THREE.Vector4(),
  }
}
/** Profundidad (z/w) del punto del plano vertical por `p`, de cara a la cámara, que cae en ese punto de la pantalla (NDC). */
function profundidadEn(x: number, y: number, p: THREE.Vector3, v: VistaDePie): number {
  const { a, b, n } = v
  a.set(x, y, -1, 1).applyMatrix4(v.inversa)
  b.set(x, y, 1, 1).applyMatrix4(v.inversa)
  const ax = a.x / a.w
  const ay = a.y / a.w
  const az = a.z / a.w
  const dx = b.x / b.w - ax
  const dy = b.y / b.w - ay
  const dz = b.z / b.w - az
  const den = n.x * dx + n.y * dy + n.z * dz
  const s = Math.abs(den) < 1e-12 ? 0 : (n.x * (p.x - ax) + n.y * (p.y - ay) + n.z * (p.z - az)) / den
  a.set(ax + dx * s, ay + dy * s, az + dz * s, 1).applyMatrix4(v.proyeccion)
  return a.w > 0 ? Math.min(1, Math.max(-1, a.z / a.w)) : 1
}
/** Coloca una imagen (px CSS, de `x0,y0` arriba a la izquierda a `x1,y1`) sobre el plano vertical por `p`. Falso si cae fuera de la pantalla (y no toca nada). */
export function ponerDePie(rect: THREE.Vector4, profundidad: THREE.Vector4, x0: number, y0: number, x1: number, y1: number, p: THREE.Vector3, v: VistaDePie): boolean {
  const izq = (x0 / v.ancho) * 2 - 1
  const der = (x1 / v.ancho) * 2 - 1
  const abajo = 1 - (y1 / v.alto) * 2
  const arriba = 1 - (y0 / v.alto) * 2
  if (der < -1.2 || izq > 1.2 || arriba < -1.2 || abajo > 1.2) return false
  rect.set(izq, abajo, der, arriba)
  profundidad.set(profundidadEn(izq, abajo, p, v), profundidadEn(der, abajo, p, v), profundidadEn(izq, arriba, p, v), profundidadEn(der, arriba, p, v))
  return true
}
/**
 * Un borde de silueta sin dientes: el alfa de la imagen, afilado a un píxel, reparte la silueta entre las cuatro muestras de la escena (`alphaToCoverage`). Con
 * `discard` a 0,5 el corte iba a escalones de píxel entero y dejaba una línea de suelo entre el nodo y lo que tapa; por eso también va un poco metido hacia dentro.
 */
export const BORDE_DE_SILUETA = /* glsl */ `
vec4 bordeDeSilueta(float alfa) {
  float a = clamp((alfa - 0.85) / max(fwidth(alfa), 1e-4) + 0.5, 0.0, 1.0);
  if (a <= 0.0) discard;
  return vec4(a);
}`
const FRAGMENTOS = /* glsl */ `
uniform sampler2D imagen;
uniform float suelo;
varying vec2 vUv;
${BORDE_DE_SILUETA}
void main() {
  float alfa = texture2D(imagen, vUv).a;
  if (vUv.y > suelo) discard;
  gl_FragColor = bordeDeSilueta(alfa);
}`

/**
 * 20/12 (el dueño, con el mosaico de 6.12.67: «unos personajes se cortan en el nodo»): la peana es un aro EN EL SUELO, pero la silueta la levantaba como una pared
 * vertical en el centro del nodo: a quien estaba junto al aro (en él o un poco detrás) le cortaba piernas y cintura. Sólo tapan el cubo y el poste: se devuelve la
 * fracción de alto (0 arriba, 1 abajo) donde empieza la peana — el bloque ancho de abajo con un tramo estrecho (el poste) encima —, o 1 si la imagen no tiene
 * (la moneda). Puro, para probarlo en Node: `alfa` son los píxeles RGBA de la imagen.
 */
export function filaDelSuelo(alfa: ArrayLike<number>, ancho: number, alto: number): number {
  const anchos: number[] = []
  let maximo = 0
  for (let y = 0; y < alto; y += 1) {
    let c = 0
    for (let x = 0; x < ancho; x += 1) if (alfa[(y * ancho + x) * 4 + 3] >= 128) c += 1
    anchos.push(c)
    if (c > maximo) maximo = c
  }
  if (!maximo) return 1
  const estrecho = (c: number) => c > 0 && c < 0.25 * maximo
  let y = alto - 1
  while (y >= 0 && anchos[y] === 0) y -= 1
  // el borde de abajo del aro (filas estrechas) es parte de la peana
  while (y >= 0 && estrecho(anchos[y])) y -= 1
  const finDelBloque = y
  while (y >= 0 && anchos[y] > 0 && !estrecho(anchos[y])) y -= 1
  // Un bloque ancho abajo, el poste encima y, más arriba, otra pieza ancha (el cubo): eso es la peana. Una moneda sola no tiene nada encima.
  if (y < 0 || y === finDelBloque || !estrecho(anchos[y])) return 1
  let hayArriba = false
  for (let k = y - 1; k >= 0 && !hayArriba; k -= 1) if (anchos[k] >= 0.25 * maximo) hayArriba = true
  return hayArriba ? (y + 1) / alto : 1
}

/** El tamaño del icono a este zoom, leído de la propia capa: ['interpolate', ['exponential', b], ['zoom'], z0, ['*', s0, …], z1, ['*', s1, …]]. */
export function tamanoDelIcono(expresion: unknown, zoom: number): number {
  if (typeof expresion === 'number') return expresion
  if (!Array.isArray(expresion) || expresion[0] !== 'interpolate') return 1
  const curva = expresion[1] as unknown[]
  const base = Array.isArray(curva) && curva[0] === 'exponential' ? Number(curva[1]) : 1
  const valor = (v: unknown) =>
    typeof v === 'number' ? v : Array.isArray(v) && v[0] === '*' ? Number(v[1]) : 1
  const paradas: [number, number][] = []
  for (let i = 3; i + 1 < expresion.length; i += 2)
    paradas.push([Number(expresion[i]), valor(expresion[i + 1])])
  if (!paradas.length) return 1
  if (zoom <= paradas[0][0]) return paradas[0][1]
  for (let i = 1; i < paradas.length; i += 1) {
    const [z0, s0] = paradas[i - 1]
    const [z1, s1] = paradas[i]
    if (zoom > z1) continue
    const t =
      base === 1
        ? (zoom - z0) / (z1 - z0)
        : (Math.pow(base, zoom - z0) - 1) / (Math.pow(base, z1 - z0) - 1)
    return s0 + (s1 - s0) * t
  }
  return paradas[paradas.length - 1][1]
}

/** La clave de la imagen de una capa (`['get', clave]`) o null. */
function claveDeImagen(expresion: unknown): string | null {
  return Array.isArray(expresion) && expresion[0] === 'get' && typeof expresion[1] === 'string'
    ? expresion[1]
    : null
}

/**
 * Cuánto se aparta el plano del nodo de la cámara, en metros del suelo: el DIÁMETRO de un cuerpo a la escala de ahora (ver arriba). Con un radio
 * (medido en el banco, nodo y cuerpo en el mismo punto) todavía se perdía la cabeza tras el poste: la profundidad se compara a lo largo del rayo, no en horizontal.
 */
export const margenDelPlanoM = (zoom: number, lat: number): number => (2 * RADIO_CUERPO_M * alturaVirtualM(zoom, lat)) / ESTATURA_REAL_M

export function crearOcultadoresDeNodos(opciones: {
  capaIconos: string
  capaMoneda: string
  alturaM: number
}): ComplementoDeCapa {
  const grupo = new THREE.Group()
  const geometria = cuadroDePie()
  const texturas = new Map<string, THREE.DataTexture>()
  const suelos = new Map<string, number>()
  const mallas: THREE.Mesh[] = []
  /**
   * 22/11: la cota de cada nodo, guardada. `queryTerrainElevation` de los 10 nodos en CADA fotograma era ~6 % del hilo
   * principal con 15 jugadores (CPU ×4; cada consulta busca su tesela entre todas las de la vista). Se repite cada
   * 250 ms con el mapa moviéndose y cada segundo quieto (y al instante si aún no se conoce): la silueta sólo escribe
   * profundidad, y quieto la cota sólo cambia si llega una tesela de relieve mejor.
   */
  const cotas = new WeakMap<SiluetaDeNodo, { el: number; en: number }>()
  function cotaDe(mapa: maplibregl.Map, nodo: SiluetaDeNodo, ahora: number, moviendose: boolean): number | null {
    const c = cotas.get(nodo)
    if (c && ahora - c.en < (moviendose ? 250 : 1000)) return c.el
    const el = mapa.queryTerrainElevation({ lng: nodo.lon, lat: nodo.lat })
    if (typeof el !== 'number' || !Number.isFinite(el)) return c ? c.el : null
    cotas.set(nodo, { el, en: ahora })
    return el
  }

  function textura(
    mapa: maplibregl.Map,
    id: string
  ): { t: THREE.DataTexture; ancho: number; alto: number; suelo: number } | null {
    const imagen = mapa.getImage(id) as unknown as
      | { data?: { width: number; height: number; data: Uint8Array }; pixelRatio?: number }
      | undefined
    if (!imagen?.data?.data) return null
    let t = texturas.get(id)
    if (!t || t.image.width !== imagen.data.width) {
      t?.dispose()
      t = new THREE.DataTexture(
        new Uint8Array(imagen.data.data),
        imagen.data.width,
        imagen.data.height,
        THREE.RGBAFormat
      )
      // De serie van sin suavizar: ampliada, la silueta salía a escalones.
      t.magFilter = t.minFilter = THREE.LinearFilter
      t.needsUpdate = true
      texturas.set(id, t)
      suelos.set(id, filaDelSuelo(imagen.data.data, imagen.data.width, imagen.data.height))
    }
    const pr = imagen.pixelRatio || 1
    return { t, ancho: imagen.data.width / pr, alto: imagen.data.height / pr, suelo: suelos.get(id) ?? 1 }
  }

  function malla(i: number): THREE.Mesh {
    let m = mallas[i]
    if (!m) {
      m = new THREE.Mesh(
        geometria,
        new THREE.ShaderMaterial({
          vertexShader: VERTICES_DE_PIE,
          fragmentShader: FRAGMENTOS,
          uniforms: {
            rect: { value: new THREE.Vector4() },
            profundidad: { value: new THREE.Vector4() },
            imagen: { value: null },
            corr: { value: correccionDeRecorte },
            suelo: { value: 1 },
          },
          colorWrite: false,
          alphaToCoverage: true,
          depthWrite: true,
          depthTest: true,
          side: THREE.DoubleSide,
          // 20/12: marca la plantilla donde el nodo tapa (y no hay delante un cuerpo «encima»): ahí, y sólo ahí, se pinta el fantasma.
          ...dondeNoHayNadieDelante(),
          stencilZPass: THREE.ReplaceStencilOp,
        })
      )
      // Antes que cualquier cuerpo (los opacos se pintan por renderOrder).
      m.renderOrder = -100
      m.frustumCulled = false
      mallas[i] = m
      grupo.add(m)
    }
    return m
  }

  return {
    grupo,
    activo: () => {
      if (!siluetasDeNodos.length) rectasDeNodos.length = 0
      return siluetasDeNodos.length > 0
    },
    hayQueDibujar: () => false,
    esperaHastaElSiguiente: () => null,
    alRenderizar(ctx: ContextoDeFotograma) {
      const mapa = ctx.mapa
      // Lo que el estilo corre los símbolos de una capa: `g`, en el plano del mapa (px del mundo); `t`, en la pantalla.
      // 20/12: la capa de iconos va levantada (`symbol-height-offset`) y compensada con un `icon-translate` EN EL PLANO DEL MAPA (asientoDeSimbolos.ts):
      // sin aplicarlo, la silueta quedaba unos metros por encima del nodo que se ve (medido en el banco: 15-20 px a z19,6) y cortaba a quien estaba debajo.
      const corrido = (id: string): { g: [number, number]; t: [number, number] } => {
        const tr = mapa.getPaintProperty(id, 'icon-translate') as number[] | undefined
        const v: [number, number] = [tr?.[0] ?? 0, tr?.[1] ?? 0]
        return mapa.getPaintProperty(id, 'icon-translate-anchor') === 'map' ? { g: v, t: [0, 0] } : { g: [0, 0], t: v }
      }
      // Qué pinta ahora cada capa: imagen, desplazamiento y (la moneda) cuánto ha subido.
      const partes: { clave: string; oy: number; g: [number, number]; t: [number, number]; tamano: unknown }[] = []
      let asiento: { g: [number, number]; t: [number, number] } = { g: [0, 0], t: [0, 0] }
      try {
        if (mapa.getLayer(opciones.capaIconos)) asiento = corrido(opciones.capaIconos)
        for (const id of [opciones.capaIconos, opciones.capaMoneda]) {
          // 20/11: el modo 2D/3D apaga capas por opacidad (MapSurfaceGL, `aplicarModo`): una capa a 0 no tapa a nadie.
          if (!mapa.getLayer(id) || mapa.getLayoutProperty(id, 'visibility') === 'none' || opacidadApagada(mapa.getPaintProperty(id, 'icon-opacity'))) continue
          const clave = claveDeImagen(mapa.getLayoutProperty(id, 'icon-image'))
          if (!clave) continue
          const off = mapa.getLayoutProperty(id, 'icon-offset') as number[] | undefined
          partes.push({ clave, oy: off?.[1] ?? 0, ...corrido(id), tamano: mapa.getLayoutProperty(id, 'icon-size') })
        }
      } catch {
        partes.length = 0
      }
      const vista = vistaDePie(ctx)
      const { ancho, alto } = vista
      const mundo = 512 * Math.pow(2, ctx.zoom)
      // El ancla (abajo, en el centro de la imagen) en píxeles CSS. El desplazamiento en el plano del mapa se aplica en el suelo y DESPUÉS se levanta, como MapLibre.
      const enPantalla = (p: THREE.Vector3, [gx, gy]: [number, number], [tx, ty]: [number, number]): [number, number] | null => {
        const v = new THREE.Vector4(p.x + gx / mundo, p.y + gy / mundo, p.z, 1).applyMatrix4(ctx.proyeccion)
        return v.w > 0 ? [(0.5 + v.x / v.w / 2) * ancho + tx, (0.5 - v.y / v.w / 2) * alto + ty] : null
      }
      let usadas = 0
      rectasDeNodos.length = 0
      for (const nodo of siluetasDeNodos) {
        nodo.pie = null
        const el = ctx.conTerreno ? cotaDe(mapa, nodo, ctx.ahora, ctx.enMovimiento) : 0
        if (el === null) continue
        const mc = maplibregl.MercatorCoordinate.fromLngLat(
          [nodo.lon, nodo.lat],
          el + opciones.alturaM
        )
        const p = new THREE.Vector3(mc.x - ctx.origen.x, mc.y - ctx.origen.y, mc.z)
        const pie = enPantalla(p, asiento.g, asiento.t)
        if (pie) nodo.pie = { x: pie[0], y: pie[1], p, mc }
        for (const parte of partes) {
          const id = nodo.props[parte.clave]
          if (typeof id !== 'string') continue
          const img = textura(mapa, id)
          const b = enPantalla(p, parte.g, parte.t)
          if (!img || !b) continue
          const k = tamanoDelIcono(parte.tamano, ctx.zoom)
          const w = img.ancho * k
          const h = img.alto * k
          const abajo = b[1] + parte.oy * k
          const x0 = b[0] - w / 2
          const m = malla(usadas)
          const u = (m.material as THREE.ShaderMaterial).uniforms
          if (!ponerDePie(u.rect.value, u.profundidad.value, x0, abajo - h, x0 + w, abajo, p, vista)) continue
          usadas += 1
          rectasDeNodos.push({ x0, y0: abajo - h, x1: x0 + w, y1: abajo, mx: mc.x, my: mc.y })
          u.imagen.value = img.t
          u.suelo.value = img.suelo
          m.visible = true
        }
      }
      for (let i = usadas; i < mallas.length; i += 1) mallas[i].visible = false
    },
  }
}
