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

/** Un nodo con chincheta: su punto y las propiedades de su elemento (los nombres de sus imágenes). */
export type SiluetaDeNodo = { lat: number; lon: number; props: Record<string, unknown> }

/** Los nodos que pinta la capa de símbolos (sin los de mapa mudo). Lo llena MapSurfaceGL. */
export const siluetasDeNodos: SiluetaDeNodo[] = []

/**
 * 16/12 (el dueño, 6.12.63: «los de DETRÁS del nodo desaparecen; deben quedar por detrás aunque se vea sólo un pie»): oclusión REAL por profundidad, por
 * cuerpo. La silueta del nodo vuelve a escribirse en la profundidad (plano vertical EN el nodo, de cara a la cámara), pero cada cuerpo elige, entero,
 * si la respeta o no (`cuerpoRespetaAlNodo`): el que queda del todo detrás de los planos que le tapan (más allá de su radio) se pinta DESPUÉS de las
 * siluetas y el nodo le tapa píxel a píxel (queda ahí, se ve por los lados y los pies); el que cruza alguno de esos planos o está sobre él se
 * pinta ANTES de ellas y va entero encima (nunca un trozo atravesando el cubo). Esta lista deja, cada fotograma, los rectángulos en pantalla
 * (px CSS) de las imágenes de cada nodo y su sitio (Mercator).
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
  opacity: 0.5,
  transparent: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  depthWrite: false,
  depthTest: true,
  depthFunc: THREE.GreaterDepth,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.EqualStencilFunc,
  stencilFail: THREE.KeepStencilOp,
  stencilZFail: THREE.KeepStencilOp,
  stencilZPass: THREE.KeepStencilOp,
}))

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

const VERTICES = /* glsl */ `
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
const FRAGMENTOS = /* glsl */ `
uniform sampler2D imagen;
uniform float suelo;
varying vec2 vUv;
void main() {
  if (vUv.y > suelo || texture2D(imagen, vUv).a < 0.5) discard;
  gl_FragColor = vec4(0.0);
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
  const geometria = new THREE.BufferGeometry()
  geometria.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)
  )
  geometria.setIndex([0, 1, 2, 2, 1, 3])
  const texturas = new Map<string, THREE.DataTexture>()
  const suelos = new Map<string, number>()
  const mallas: THREE.Mesh[] = []
  const inversa = new THREE.Matrix4()
  let proyeccionActual = new THREE.Matrix4()
  const _a = new THREE.Vector4()
  const _b = new THREE.Vector4()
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
          vertexShader: VERTICES,
          fragmentShader: FRAGMENTOS,
          uniforms: {
            rect: { value: new THREE.Vector4() },
            profundidad: { value: new THREE.Vector4() },
            imagen: { value: null },
            corr: { value: correccionDeRecorte },
            suelo: { value: 1 },
          },
          colorWrite: false,
          depthWrite: true,
          depthTest: true,
          side: THREE.DoubleSide,
          // 20/12: marca la plantilla donde el nodo tapa (y no hay delante un cuerpo «encima»): ahí, y sólo ahí, se pinta el fantasma.
          stencilWrite: true,
          stencilRef: 1,
          stencilFunc: THREE.AlwaysStencilFunc,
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

  /** Profundidad (z/w) del punto del plano vertical del nodo que cae en ese punto de la pantalla (NDC). */
  function profundidadEn(x: number, y: number, p: THREE.Vector3, n: THREE.Vector3): number {
    _a.set(x, y, -1, 1).applyMatrix4(inversa)
    _b.set(x, y, 1, 1).applyMatrix4(inversa)
    const ax = _a.x / _a.w,
      ay = _a.y / _a.w,
      az = _a.z / _a.w
    const dx = _b.x / _b.w - ax,
      dy = _b.y / _b.w - ay,
      dz = _b.z / _b.w - az
    const den = n.x * dx + n.y * dy + n.z * dz
    const s =
      Math.abs(den) < 1e-12 ? 0 : (n.x * (p.x - ax) + n.y * (p.y - ay) + n.z * (p.z - az)) / den
    const q = new THREE.Vector4(ax + dx * s, ay + dy * s, az + dz * s, 1).applyMatrix4(
      proyeccionActual
    )
    return q.w > 0 ? Math.min(1, Math.max(-1, q.z / q.w)) : 1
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
      // Qué pinta ahora cada capa: imagen, desplazamiento y (la moneda) cuánto ha subido.
      const partes: { clave: string; oy: number; tx: number; ty: number; gx: number; gy: number; tamano: unknown }[] = []
      try {
        for (const [id, esMoneda] of [
          [opciones.capaIconos, false],
          [opciones.capaMoneda, true],
        ] as const) {
          // 20/11: el modo 2D/3D apaga capas por opacidad (MapSurfaceGL, `aplicarModo`): una capa a 0 no tapa a nadie.
          if (!mapa.getLayer(id) || mapa.getLayoutProperty(id, 'visibility') === 'none' || opacidadApagada(mapa.getPaintProperty(id, 'icon-opacity'))) continue
          const clave = claveDeImagen(mapa.getLayoutProperty(id, 'icon-image'))
          if (!clave) continue
          const off = mapa.getLayoutProperty(id, 'icon-offset') as number[] | undefined
          const tr = mapa.getPaintProperty(id, 'icon-translate') as number[] | undefined
          // 20/12: la capa de iconos va levantada (`symbol-height-offset`) y compensada con un `icon-translate` EN EL PLANO DEL MAPA (asientoDeSimbolos.ts):
          // sin aplicarlo, la silueta quedaba unos metros por encima del nodo que se ve (medido en el banco: 15-20 px a z19,6) y cortaba a quien estaba debajo.
          const enMapa = mapa.getPaintProperty(id, 'icon-translate-anchor') === 'map'
          partes.push({
            clave,
            oy: off?.[1] ?? 0,
            tx: !enMapa ? (tr?.[0] ?? 0) : 0,
            ty: !enMapa ? (tr?.[1] ?? 0) : 0,
            gx: enMapa ? (tr?.[0] ?? 0) : 0,
            gy: enMapa ? (tr?.[1] ?? 0) : 0,
            tamano: mapa.getLayoutProperty(id, 'icon-size'),
          })
        }
      } catch {
        partes.length = 0
      }
      proyeccionActual = ctx.proyeccion
      inversa.copy(ctx.proyeccion).invert()
      const lienzo = mapa.getCanvas()
      const ancho = lienzo.clientWidth || 1
      const alto = lienzo.clientHeight || 1
      // Normal del plano: hacia donde mira la cámara, en horizontal (Mercator: x al este, y al sur).
      const n = new THREE.Vector3(Math.sin(ctx.rumbo), -Math.cos(ctx.rumbo), 0)
      let usadas = 0
      rectasDeNodos.length = 0
      for (const nodo of siluetasDeNodos) {
        const el = ctx.conTerreno ? cotaDe(mapa, nodo, ctx.ahora, ctx.enMovimiento) : 0
        if (el === null) continue
        const mc = maplibregl.MercatorCoordinate.fromLngLat(
          [nodo.lon, nodo.lat],
          el + opciones.alturaM
        )
        const p = new THREE.Vector3(mc.x - ctx.origen.x, mc.y - ctx.origen.y, mc.z)
        const v = new THREE.Vector4(p.x, p.y, p.z, 1).applyMatrix4(ctx.proyeccion)
        if (v.w <= 0) continue
        // El plano de profundidad: vertical, en el nodo y de cara a la cámara.
        const plano = p
        // El ancla (abajo, en el centro de la imagen) en píxeles CSS.
        const ax = (0.5 + v.x / v.w / 2) * ancho
        const ay = (0.5 - v.y / v.w / 2) * alto
        for (const parte of partes) {
          const id = nodo.props[parte.clave]
          if (typeof id !== 'string') continue
          const img = textura(mapa, id)
          if (!img) continue
          const k = tamanoDelIcono(parte.tamano, ctx.zoom)
          const w = img.ancho * k
          const h = img.alto * k
          // El desplazamiento en el plano del mapa se aplica en el suelo y DESPUÉS se levanta (como hace MapLibre): px del mundo a este zoom → Mercator.
          let bx = ax
          let by = ay
          if (parte.gx || parte.gy) {
            const mundo = 512 * Math.pow(2, ctx.zoom)
            const q = new THREE.Vector4(p.x + parte.gx / mundo, p.y + parte.gy / mundo, p.z, 1).applyMatrix4(ctx.proyeccion)
            if (q.w <= 0) continue
            bx = (0.5 + q.x / q.w / 2) * ancho
            by = (0.5 - q.y / q.w / 2) * alto
          }
          const abajo = by + parte.oy * k + parte.ty
          const x0 = bx - w / 2 + parte.tx
          const ndc = (x: number, y: number) => [(x / ancho) * 2 - 1, 1 - (y / alto) * 2] as const
          const [nx0, ny0] = ndc(x0, abajo)
          const [nx1, ny1] = ndc(x0 + w, abajo - h)
          if (nx1 < -1.2 || nx0 > 1.2 || ny1 < -1.2 || ny0 > 1.2) continue
          rectasDeNodos.push({ x0, y0: abajo - h, x1: x0 + w, y1: abajo, mx: mc.x, my: mc.y })
          const m = malla(usadas)
          usadas += 1
          const u = (m.material as THREE.ShaderMaterial).uniforms
          u.rect.value.set(nx0, ny0, nx1, ny1)
          u.profundidad.value.set(profundidadEn(nx0, ny0, plano, n), profundidadEn(nx1, ny0, plano, n), profundidadEn(nx0, ny1, plano, n), profundidadEn(nx1, ny1, plano, n))
          u.imagen.value = img.t
          u.suelo.value = img.suelo
          u.suelo.value = img.suelo
          m.visible = true
        }
      }
      for (let i = usadas; i < mallas.length; i += 1) mallas[i].visible = false
    },
  }
}
