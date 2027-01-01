import * as THREE from 'three'
import { entornoPorMaterial, salaDeEstudio } from '../../components/salaDeEstudio'
import {
  aplicarAspecto,
  crearAvatarTienda,
  liberarAvatar,
  OBJETOS_DE_MANO,
  type AvatarMotor,
} from './avatar'
import { mirarA, ponerCorneas } from './cara'
import { detalleDeCerca, sombraDeEstudio } from './realismo'
import { hayMovimiento, hayQueDibujar, VIGILIA_MS } from './reposoDeEscena'
import { cargarPersonaje, personajeCargado, recursosDeAvatar } from './cargador'
import { gestoVigente, type Aspecto, type Complemento, type MxId } from './catalogo'
import { ITEMS, MANO_PROCEDURAL, objetoDeMano } from './motor/acc'

/**
 * El escenario 3D de la tienda de ropa: el personaje girando despacio sobre una
 * peana, con luces de estudio. Tiene su PROPIO renderizador (la tienda es una
 * pantalla a parte, no el mapa), que se suelta al cerrarla.
 *
 * Cuesta poco: resolución limitada a 2x y a 30 fotogramas por segundo, y sólo dibuja si algo cambia. Si el móvil pierde el
 * contexto WebGL se avisa (`alPerderContexto`) y la tienda sigue funcionando con
 * los retratos y los botones.
 */

export type OpcionesDeEscena = {
  /** Se puede bajar un modelo que falte (la tienda es una pantalla a propósito, con su indicador). */
  permitirRed: boolean
  alProgreso?: (cargado: number, total: number) => void
  alPerderContexto?: () => void
  /** La peana bajo los pies (la tienda sí; la ficha del mapa, que es más baja, no: se cortaba por los lados). */
  peana?: boolean
  /** Holgura a cada lado del cuerpo (m) al encuadrarlo entero. Sin ella, la de siempre (0,42 en lienzo estrecho, 0,8). */
  margenLado?: number
}

export interface EscenaDeTienda {
  /** Cambia de personaje (y baja su modelo si falta). El de antes sigue a la vista hasta que el nuevo está listo. */
  mostrar(aspecto: Aspecto): Promise<void>
  /** Cambia colores y complementos del personaje que ya se ve. */
  aplicar(aspecto: Aspecto): void
  gesto(clip: string): void
  /**
   * 10/12: prepara de antemano estos complementos (en este orden): sus sombreadores, para que el primer toque no se quede
   * 0,5-2 s pensando, y (30/12) su retrato. Sin parar la pantalla ni tocar al personaje. `alAvanzar(hechos, total,
   * retratos)` cuenta los ya listos (los que ya estaban de antes también); la promesa acaba cuando todos lo están (o la
   * escena se cierra).
   */
  precalentar(
    items: readonly Complemento[],
    alAvanzar?: (hechos: number, total: number, retratos: ReadonlyMap<Complemento, string>) => void
  ): Promise<void>
  destruir(): void
  /** 7/11: la tienda se cierra pero el estudio se guarda: sin bucle de dibujo, sin lienzo en la página. */
  aparcar(): void
  /** ...y vuelve a un contenedor nuevo, con las opciones de esta apertura. */
  reanudar(contenedor: HTMLElement, opc: Partial<OpcionesDeEscena>): void
  /** El navegador le quitó el contexto WebGL: no se puede reutilizar. */
  perdida(): boolean
  /** Nombre del personaje que se ve ahora. */
  actual(): MxId | null
  /**
   * De cerca (busto: se ve la cara) o el cuerpo entero. La cámara va de un encuadre a otro sin saltos; con
   * `inmediato` (el primer encuadre al abrir, aún sin verse) se pone ya en él, mirando ya hacia donde toca.
   */
  enfocar(nivel: number, frente?: number, inmediato?: boolean): void
}

/** Los retratos de los complementos ya hechos: valen para todos los personajes y para las próximas veces que se abra. */
const retratos = new Map<Complemento, string>()

/** Qué cara de cada material da la sombra (como lo elige three en WebGLShadowMap). */
const CARA_DE_SOMBRA: Record<THREE.Side, THREE.Side> = {
  [THREE.FrontSide]: THREE.BackSide,
  [THREE.BackSide]: THREE.FrontSide,
  [THREE.DoubleSide]: THREE.DoubleSide,
}

/** Desde dónde se fotografía cada complemento: [acimut, elevación, (lado fijo del encuadre)]. */
const TH: Record<Complemento, number[]> = {
  gaita: [0.5, 0.15],
  mochila: [Math.PI + 0.6, 0.15],
  mochilaP: [Math.PI + 0.6, 0.15],
  bordon: [0.6, 0.1, 0.55],
  casco: [0.5, 0.1],
  boina: [0.5, 0.25],
  sombrero: [0.5, 0.3],
  paraguas: [0.6, 0.3],
  cesta: [0.5, 0.35],
  monteira: [0.5, 0.2],
  pano: [2.4, 0.2],
  sueste: [1.0, 0.25],
  gorra: [0.6, 0.2],
  coroza: [Math.PI + 0.6, 0.15],
  faixa: [0.5, 0.2],
  cabaza: [0.5, 0.15],
  mochila_vikinga: [Math.PI + 0.6, 0.15],
  sacho: [0.6, 0.1, 0.55],
  hacha: [0.6, 0.1, 0.55],
  maza: [0.6, 0.2],
  gorro_lana: [0.5, 0.2],
  cinta: [0.5, 0.25],
  mochila_dia: [Math.PI + 0.6, 0.15],
  rinonera: [0.5, 0.25],
  baston: [0.6, 0.1],
  linterna: [0.6, 0.2],
  gafas_sol: [0.6, 0.05],
  gafas_monte: [0.6, 0.05],
  buff: [0.6, 0.1],
  capa_agua: [0.6, 0.15],
  cantimplora: [1.2, 0.1],
  panuelo_cuello: [0.5, 0.15],
  farol: [0.6, 0.15],
  vieira: [0.4, 0.1],
}

/**
 * Las piezas de un objeto de mano (horneado en `hold-<Ch>.glb`) sueltas y en su propio marco:
 * la primera pieza de referencia, las demás colocadas respecto a ella.
 */
function piezasDeObjetoDeMano(id: MxId, item: string): THREE.Object3D[] {
  // Sacho, hacha y maza: hechos por código (no están en el GLB de agarres).
  if (item in MANO_PROCEDURAL) return [objetoDeMano(item) as THREE.Object3D]
  const lista = recursosDeAvatar(id).agarre.items[item] as { node: THREE.Object3D }[] | undefined
  if (!lista?.length) return []
  const inv = lista[0].node.matrixWorld.clone().invert()
  return lista.map((p) => {
    const c = p.node.clone(true)
    new THREE.Matrix4()
      .multiplyMatrices(inv, p.node.matrixWorld)
      .decompose(c.position, c.quaternion, c.scale)
    return c
  })
}

const unFotograma = () => new Promise<void>((ok) => window.requestAnimationFrame(() => ok()))

/** Cuánto se puede acercar la cámara (0 = cuerpo entero, 1 = busto) con el paraguas abierto en la mano. */
export const TOPE_CERCA_CON_PARAGUAS = 0.15

/** Las luces de estudio de la tienda (y de las fotos de depuración, para que se vean igual). */
export function lucesDeEstudio(): THREE.Object3D[] {
  const llave = new THREE.DirectionalLight(0xffe4bd, 2.1)
  llave.position.set(2, 3.2, 3.5)
  // 16/10: el relleno azul y frío dejaba la piel pálida (las caras «daban algo de miedo»): neutro y cálido.
  const relleno = new THREE.DirectionalLight(0xdfe6f5, 0.8)
  relleno.position.set(-5, 2.5, 2.5)
  const contra = new THREE.DirectionalLight(0xd6ecff, 1.5)
  contra.position.set(-1.5, 3.5, -6)
  // Relleno suave desde la cámara a la altura de la cara: sin él, las cuencas de los ojos quedaban en sombra
  // (la llave viene de arriba) y la cara se veía apagada.
  const cara = new THREE.DirectionalLight(0xffe3cc, 0.85)
  cara.position.set(1.7, 1.75, 3.4)
  cara.target.position.set(0, 1.55, 0)
  return [llave, relleno, contra, cara, cara.target]
}

export function crearEscenaDeTienda(
  contenedorInicial: HTMLElement,
  opcIniciales: OpcionesDeEscena
): EscenaDeTienda {
  let contenedor = contenedorInicial
  const opc: OpcionesDeEscena = { ...opcIniciales }
  const r = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    // Revisión 19/10 de batería: sin 'high-performance' (en móviles con dos GPU despertaba la grande para un muñeco).
  })
  r.outputColorSpace = THREE.SRGBColorSpace
  r.toneMapping = THREE.ACESFilmicToneMapping
  r.toneMappingExposure = 1.0
  // 7/11: el perfil de la primera apertura: 1,5 s en `getProgramInfoLog`, que obliga a esperar a que cada shader
  // compile. Sin esa comprobación y con `compileAsync` (abajo), el navegador compila en paralelo sin congelar.
  r.debug.checkShaderErrors = false
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  r.setPixelRatio(dpr)
  // El lienzo ocupa el escenario MENOS la zona de arriba (muesca y barra de iconos): ahí no cabe la cabeza del
  // personaje. `touch-action: none`: el arrastre horizontal gira al personaje y no desplaza la hoja ni la página.
  r.domElement.style.cssText =
    'position:absolute;left:var(--tienda-escena-izq,0px);right:0;top:var(--tienda-escena-arriba,0px);width:calc(100% - var(--tienda-escena-izq,0px));height:calc(100% - var(--tienda-escena-arriba,0px) - var(--tienda-escena-abajo,0px));display:block;touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none'
  contenedor.appendChild(r.domElement)
  let perdido = false
  /** Hasta cuándo se sigue dibujando tras un cambio que viene de fuera (ver reposoDeEscena.ts). */
  let vigilHasta = 0
  function despertar() {
    vigilHasta = performance.now() + VIGILIA_MS
  }
  r.domElement.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault()
    perdido = true
    opc.alPerderContexto?.()
  })

  const escena = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(r)
  const entorno = pmrem.fromScene(salaDeEstudio(), 0.04)
  escena.environment = entorno.texture
  const luces = lucesDeEstudio()
  sombraDeEstudio(r, luces[0] as THREE.DirectionalLight)
  escena.add(...luces, (luces[0] as THREE.DirectionalLight).target)
  const peana = new THREE.Mesh(
    // 5.58: más pequeña y gris azulado; la crema clara se veía como un foco blanco cortado bajo la hoja.
    new THREE.CircleGeometry(0.8, 48),
    new THREE.MeshStandardMaterial({ color: 0x55607a, roughness: 1 })
  )
  peana.rotation.x = -Math.PI / 2
  if (opc.peana !== false) escena.add(peana)
  const camara = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
  const objetivo = new THREE.Vector3(0, 0.95, 0)

  /**
   * 17/10/2026: en el iPhone el escenario mide ~200 px y con el cuerpo entero la cara (la que se está eligiendo en
   * «Personaje») quedaba del tamaño de un botón. Con `cerca` la cámara se acerca al busto; en las demás pestañas
   * vuelve al cuerpo entero (ahí importan la ropa, los zapatos y lo que se lleva en la mano).
   */
  let av: AvatarMotor | null = null
  let aspectoActual: Aspecto | null = null
  let cerca = 0
  let quiereCerca = 0
  /** Si no es null, el personaje se queda mirando hacia ahí (no gira solo): lo que se está mirando se ve bien. */
  let quiereFrente: number | null = null
  function encuadrar() {
    // Que quepa el cuerpo entero (1,75 m + sombrero: ±1 m del objetivo; el lienzo ya empieza bajo la muesca) y, en
    // pantallas estrechas, los objetos anchos. De cerca: la cabeza y los hombros (±0,4 m alrededor de la barbilla).
    const t = Math.tan((camara.fov * Math.PI) / 360)
    // Lienzo ESTRECHO (la tienda lado a lado: el personaje en una columna a la izquierda, 20/10): menos holgura a los
    // lados (±0,5 m: el cuerpo y los brazos) para que no salga diminuto; los objetos más anchos los tapa, como mucho,
    // el borde de la hoja.
    const estrecho = camara.aspect < 0.6
    // 25/10: con el paraguas abierto en la mano, el cuerpo entero llega hasta su tela (~2,3 m): se encuadra más alto
    // y un poco más lejos para que no la corte el borde de arriba.
    const conParaguas = aspectoActual?.items?.manoD === 'paraguas'
    const mitad = conParaguas ? 1.3 : 1.04
    const lado = opc.margenLado ?? (estrecho ? 0.42 : 0.8)
    // La tela del paraguas (~±0,55 m) sale a un lado del cuerpo: más holgura lateral para que no la corte el borde.
    const lejos = Math.max(mitad / t, (conParaguas ? Math.max(lado, 0.62) : lado) / camara.aspect / t)
    const busto = Math.max(0.4 / t, (estrecho ? 0.27 : 0.36) / camara.aspect / t)
    // 10/12 (el organizador): en «Personaje» la cámara de busto cortaba la tela del paraguas por el borde de arriba del
    // lienzo. Con el paraguas en la mano el acercamiento se queda en un séptimo: se ve entero, tela y punta.
    const kBusto = cerca * cerca * (3 - 2 * cerca)
    const k = conParaguas ? Math.min(kBusto, TOPE_CERCA_CON_PARAGUAS) : kBusto
    const d = lejos + (busto - lejos) * k
    const alturaBusto = av ? av.lm.topB - 0.22 : 1.45
    const centro = conParaguas ? 1.16 : 0.95
    objetivo.set(0, centro + (alturaBusto - centro) * k, 0)
    // La tela cuelga a la izquierda de la pantalla: el cuerpo se corre a la derecha para que quepa entera.
    if (conParaguas) objetivo.x -= 0.22 * Math.cos(0.5)
    if (conParaguas) objetivo.z += 0.22 * Math.sin(0.5)
    const az = 0.5 - 0.3 * k
    const el = 0.08
    camara.position.set(
      objetivo.x + d * Math.sin(az) * Math.cos(el),
      objetivo.y + d * Math.sin(el),
      objetivo.z + d * Math.cos(az) * Math.cos(el)
    )
    camara.lookAt(objetivo)
    camara.updateProjectionMatrix()
  }
  function colocarCamara() {
    despertar()
    const ancho = r.domElement.clientWidth || contenedor.clientWidth || 300
    const alto = r.domElement.clientHeight || contenedor.clientHeight || 300
    camara.aspect = ancho / alto
    encuadrar()
    r.setSize(ancho, alto, false)
  }
  colocarCamara()
  const observador = new ResizeObserver(colocarCamara)
  observador.observe(contenedor)
  // 25/10: el lienzo cambia de tamaño sin que cambie el escenario (la tienda le quita lo que ocupan las cartas).
  observador.observe(r.domElement)

  /** Fuera de la pantalla, como la sombra: three compila distinto lo que va a un objetivo (sin tono ni sRGB). */
  const objetivoDeSombra = new THREE.WebGLRenderTarget(1, 1)
  const programasFijos = new WeakSet<object>()
  /**
   * 30/12: deja `raiz` lista para dibujarse sin parar la pantalla: sus programas, los de su sombra (three no los cuenta en
   * `compileAsync`: se compilaban de uno en uno en el primer dibujo, 1 s de pantalla quieta al abrir) y sus texturas.
   * Los programas se quedan hasta cerrar la tienda: three los borra con el último material que los usa, y al cambiar de
   * personaje se compilaban otra vez los mismos (2-3 s). Las texturas van ANTES: con la gráfica ya compilando, subirlas
   * dejaba la pantalla quieta más de un segundo.
   */
  async function preparar(raiz: THREE.Object3D): Promise<void> {
    const mallas: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
    raiz.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) mallas.push([m, m.material])
    })
    const texturas = new Set<THREE.Texture>()
    const deSombra: THREE.Material[] = []
    const materialDeSombra = (x: THREE.Material) => {
      const { map, alphaMap } = x as THREE.MeshStandardMaterial
      const alphaTest = x.alphaToCoverage ? 0.5 : x.alphaTest
      const m = new THREE.MeshDepthMaterial({ map, alphaMap, alphaTest, side: CARA_DE_SOMBRA[x.side] })
      deSombra.push(m)
      return m
    }
    for (const [, suyo] of mallas)
      for (const x of [suyo].flat()) for (const v of Object.values(x)) if ((v as THREE.Texture | null)?.isTexture) texturas.add(v as THREE.Texture)
    let desde = performance.now()
    for (const t of texturas) {
      if (perdido) break
      r.initTexture(t)
      if (performance.now() - desde < 10) continue
      await unFotograma()
      desde = performance.now()
    }
    const listo = r.compileAsync(raiz, camara, escena)
    let sombraLista: Promise<unknown>
    try {
      r.setRenderTarget(objetivoDeSombra)
      for (const [m, suyo] of mallas) m.material = m.castShadow ? [suyo].flat().map(materialDeSombra) : []
      sombraLista = r.compileAsync(raiz, camara, escena)
    } finally {
      r.setRenderTarget(null)
      for (const [m, suyo] of mallas) m.material = suyo
    }
    for (const p of r.info.programs ?? []) {
      if (programasFijos.has(p)) continue
      programasFijos.add(p)
      p.usedTimes += 1
    }
    await Promise.all([listo, sombraLista])
    for (const m of deSombra) m.dispose()
  }

  let versionDeMostrar = 0
  async function mostrar(a: Aspecto) {
    despertar()
    const version = (versionDeMostrar += 1)
    aspectoActual = a
    if (av && av.id === a.mx) {
      encuadrar()
      aplicarAspecto(av, a, true)
      return
    }
    if (!personajeCargado(a.mx))
      await cargarPersonaje(a.mx, { permitirRed: opc.permitirRed, alAvanzar: opc.alProgreso })
    // Si mientras bajaba se pidió otro, éste ya no importa.
    if (version !== versionDeMostrar || perdido) return
    const nuevo = crearAvatarTienda(a, r.getContextAttributes()?.antialias !== false)
    detalleDeCerca(nuevo)
    ponerCorneas(nuevo)
    entornoPorMaterial(nuevo.root, entorno.texture)
    nuevo.advance(0.6)
    // 30/12: se prepara sin estar en la escena. El de antes sigue a la vista, y moviéndose, hasta que éste se puede dibujar.
    // Si algo falla se compila al dibujar, como antes.
    await preparar(nuevo.root).catch(() => undefined)
    if (version !== versionDeMostrar || perdido) return liberarAvatar(nuevo)
    if (av) liberarAvatar(av)
    av = nuevo
    if (aspectoActual !== a) aplicarAspecto(av, aspectoActual, true)
    escena.add(av.root)
    encuadrar()
    despertar()
  }

  /** Animaciones de ropa y complementos: cruce de color con destello, accesorio con rebote y giro corto (una vez, sin bucles nuevos). */
  const animacionesDePrenda = () =>
    !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches &&
    !document.documentElement.classList.contains('saga-ahorro')
  let pulsoDeGiro: { t: number; previo: number } | null = null
  function aplicar(a: Aspecto) {
    despertar()
    const antes = aspectoActual
    aspectoActual = a
    encuadrar()
    if (av && av.id === a.mx) {
      const anima = animacionesDePrenda()
      av.cruce = anima ? 0.25 : 0
      av.rebote = anima
      aplicarAspecto(av, a, true)
      // De cerca (busto) el cuerpo debe seguir mirando a cámara: ahí no se gira.
      if (anima && antes && quiereFrente === null && !arrastrando && JSON.stringify(antes) !== JSON.stringify(a))
        pulsoDeGiro = { t: 0, previo: 0 }
    }
  }

  /**
   * Pinta una escena en un lienzo aparte (render target) y la devuelve como imagen. Antes se encogía el lienzo de la
   * tienda a 160×160 para cada foto y se volvía a agrandar: en Safari (iPhone), tras eso el personaje no volvía a
   * verse (17/10/2026, el escenario vacío en Ropa, Conjuntos, Objetos y Gestos).
   * 30/12: se pinta con el tono y el sRGB de la pantalla (`isXRRenderTarget`: three trata así el objetivo como un lienzo),
   * con los mismos programas que en el personaje, y se lee sin esperar a la gráfica (eran 1,6 s a tirones).
   */
  async function fotoAparte(sc: THREE.Scene, cm: THREE.Camera, lado = 160): Promise<string> {
    // Al doble y reducida (suaviza los bordes): un render target con MSAA se leía vacío en Safari.
    const N = lado * 2
    const rt = new THREE.WebGLRenderTarget(N, N, { colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8' })
    ;(rt as { isXRRenderTarget?: boolean }).isXRRenderTarget = true
    const fondo = r.getClearColor(new THREE.Color())
    const alfa = r.getClearAlpha()
    const px = new Uint8ClampedArray(N * N * 4)
    let leido: Promise<unknown>
    try {
      r.setRenderTarget(rt)
      r.setClearColor(0x000000, 0)
      r.shadowMap.autoUpdate = false
      r.clear()
      r.render(sc, cm)
      leido = r.readRenderTargetPixelsAsync(rt, 0, 0, N, N, px)
    } finally {
      r.shadowMap.autoUpdate = true
      r.setRenderTarget(null)
      r.setClearColor(fondo, alfa)
    }
    await leido.catch(() => undefined)
    // Por si en algún móvil esa lectura llega vacía (ver arriba): la de siempre, que espera.
    if (!px.some((v) => v > 0)) r.readRenderTargetPixels(rt, 0, 0, N, N, px)
    rt.dispose()
    if (!px.some((v) => v > 0)) return ''
    // Lo translúcido sale multiplicado por su opacidad; la imagen lo quiere sin multiplicar.
    for (let i = 3; i < px.length; i += 4)
      if (px[i] > 0 && px[i] < 255) for (let j = i - 3; j < i; j += 1) px[j] = (px[j] * 255) / px[i]
    const lienzo = document.createElement('canvas')
    lienzo.width = lienzo.height = N
    // 01/01: en memoria (`willReadFrequently`): con el lienzo en la gráfica, la primera `toDataURL` paraba la pantalla 115 ms.
    lienzo.getContext('2d', { willReadFrequently: true })?.putImageData(new ImageData(px, N, N), 0, 0)
    const final = document.createElement('canvas')
    final.width = final.height = lado
    const fctx = final.getContext('2d', { willReadFrequently: true })
    if (!fctx) return ''
    fctx.imageSmoothingQuality = 'high'
    fctx.scale(1, -1) // la gráfica cuenta las filas de abajo arriba
    fctx.drawImage(lienzo, 0, -lado, lado, lado)
    return final.toDataURL('image/webp', 0.85)
  }

  /** Foto cuadrada de un complemento, con el mismo método que el banco (`renderThumb`). */
  async function retratar(item: Complemento, av: AvatarMotor): Promise<void> {
    if (retratos.has(item)) return
    const sc = new THREE.Scene()
    sc.environment = escena.environment
    const geometrias: THREE.BufferGeometry[] = []
    if (OBJETOS_DE_MANO.has(item)) {
      // Comparten geometría y materiales con los avatares: no se liberan.
      for (const p of piezasDeObjetoDeMano(av.id, item)) sc.add(p)
    } else {
      const D = (ITEMS as unknown as Record<string, { build: (lm: unknown, o: unknown) => any }>)[
        item
      ]
      const res = D.build(av.lm, { thumb: true })
      if (res.parts) res.parts.forEach((p: { g: THREE.Object3D }) => sc.add(p.g))
      else sc.add(res.g)
      sc.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.geometry) geometrias.push(m.geometry)
      })
    }
    // Todo lo del objeto en un grupo (para poder girarlo); las luces van aparte.
    const objeto = new THREE.Group()
    objeto.add(...sc.children)
    sc.add(objeto)
    const bb = new THREE.Box3().setFromObject(objeto)
    const c = bb.getCenter(new THREE.Vector3())
    const sz = bb.getSize(new THREE.Vector3())
    const th = TH[item]
    const cm = new THREE.PerspectiveCamera(28, 1, 0.05, 50)
    const mirar = (d: number) => {
      cm.position.set(
        c.x + d * Math.sin(th[0]) * Math.cos(th[1]),
        c.y + d * Math.sin(th[1]),
        c.z + d * Math.cos(th[0]) * Math.cos(th[1])
      )
      cm.lookAt(c)
      cm.updateMatrixWorld(true)
    }
    const lados = [sz.x, sz.y, sz.z].sort((x, y) => y - x)
    if (lados[0] > lados[1] * 2.5) {
      // 18/10: los objetos largos (bordón, sacho, hacha, maza) salían como un palito pegado al borde de arriba (se
      // encuadraba sólo la punta) y en las tarjetas de conjuntos ni se veían. Ahora se giran para cruzar la foto
      // en diagonal y se encuadran enteros.
      mirar(3)
      const largo =
        sz.x >= sz.y && sz.x >= sz.z
          ? new THREE.Vector3(1, 0, 0)
          : sz.y >= sz.z
            ? new THREE.Vector3(0, 1, 0)
            : new THREE.Vector3(0, 0, 1)
      const derecha = new THREE.Vector3().setFromMatrixColumn(cm.matrixWorld, 0)
      const arriba = new THREE.Vector3().setFromMatrixColumn(cm.matrixWorld, 1)
      const diagonal = derecha.add(arriba).normalize()
      const giro = new THREE.Quaternion().setFromUnitVectors(largo, diagonal)
      objeto.position.sub(c).applyQuaternion(giro).add(c)
      objeto.quaternion.premultiply(giro)
      objeto.updateMatrixWorld(true)
      const esfera = new THREE.Box3().setFromObject(objeto).getBoundingSphere(new THREE.Sphere())
      c.copy(esfera.center)
      mirar((esfera.radius * 0.8) / Math.tan((14 * Math.PI) / 180))
    } else {
      if (th[2]) {
        c.y = bb.max.y - th[2] / 2
        sz.set(th[2], th[2], th[2])
      }
      mirar((Math.max(sz.x, sz.y, sz.z) * 0.62) / Math.tan((14 * Math.PI) / 180))
    }
    const l1 = new THREE.DirectionalLight(0xffffff, 2.2)
    l1.position.set(3, 5, 4)
    l1.castShadow = true
    sc.add(l1, new THREE.AmbientLight(0xffffff, 0.5))
    // Tantas luces como en el escenario (apagadas) y una «con sombra» (que no se pinta): así valen los mismos programas.
    for (const l of luces.slice(1)) if ((l as THREE.Light).isLight) sc.add(new THREE.DirectionalLight(0x000000, 0))
    const url = await fotoAparte(sc, cm)
    for (const g of geometrias) g.dispose()
    if (url && !perdido) retratos.set(item, url)
  }

  /** Complementos ya preparados en ESTE renderizador (valen para todos los personajes). */
  const calientes = new Set<Complemento>()
  let tandaDeCalentar = 0
  async function precalentar(
    items: readonly Complemento[],
    alAvanzar?: (hechos: number, total: number, retratos: ReadonlyMap<Complemento, string>) => void
  ): Promise<void> {
    const tanda = (tandaDeCalentar += 1)
    const lista = [...new Set(items)]
    const contar = () => alAvanzar?.(lista.filter((i) => calientes.has(i)).length, lista.length, retratos)
    contar()
    for (const item of lista) {
      if (calientes.has(item)) continue
      // Entre uno y otro se cede el hilo: un fotograma, para que la tienda siga respondiendo al dedo.
      await unFotograma()
      // Otra tanda (otro personaje) o escena cerrada: se para.
      if (tanda !== tandaDeCalentar || !vivo || perdido || !av) return
      const grupo = new THREE.Group()
      try {
        if (OBJETOS_DE_MANO.has(item)) for (const p of piezasDeObjetoDeMano(av.id, item)) grupo.add(p)
        else {
          const D = (ITEMS as unknown as Record<string, { build: (lm: unknown, o: unknown) => any }>)[item]
          const res = D.build(av.lm, {})
          if (res.parts) res.parts.forEach((p: { g: THREE.Object3D }) => grupo.add(p.g))
          else grupo.add(res.g)
        }
        grupo.traverse((o) => (o.castShadow = true)) // como cuando se lo pone el personaje
        // 30/12: lo que se deforma con el cuerpo lleva otro programa; sin esta copia se compilaba al ponérselo, con tirón.
        const blandas: THREE.Mesh[] = []
        grupo.traverse((o) => {
          if (o.userData.piel) blandas.push(o as THREE.Mesh)
        })
        for (const m of blandas) {
          const s = new THREE.SkinnedMesh(m.geometry, (m.material as THREE.Material).clone())
          s.castShadow = true
          grupo.add(s)
        }
        // El grupo no se añade a ninguna escena: no se ve ni un fotograma.
        await preparar(grupo)
        if (av) await retratar(item, av)
        if (!OBJETOS_DE_MANO.has(item))
          grupo.traverse((o) => {
            const g = (o as THREE.Mesh).geometry
            if (g) g.dispose()
          })
      } catch {
        // Un complemento que no se puede preparar se compilará al usarlo, como antes.
      }
      calientes.add(item)
      contar()
    }
  }

  /**
   * Girar al personaje con el dedo. Un arrastre horizontal gira el cuerpo sobre su eje (`angulo`), con
   * inercia al soltar que se va apagando hasta el giro lento de siempre. El giro automático sigue
   * mientras no se toca; mientras se arrastra, manda el dedo. Un toque suelto no mueve nada.
   */
  const RADIANES_POR_PX = 0.011
  // 7/11 (el organizador): quieto salvo que lo gire el jugador. Antes daba vueltas solo (0,35 rad/s) y respiraba (idle).
  const GIRO_AUTOMATICO = 0
  /** Hacia dónde mira el cuerpo de cerca: de frente a la cámara del busto (que está a 0,2 rad). */
  const FRENTE_DE_CERCA = 0.2
  let angulo = 0.25
  let velocidad = GIRO_AUTOMATICO
  let arrastrando: { id: number; x: number; t: number } | null = null
  const lienzo = r.domElement
  const alBajar = (ev: PointerEvent) => {
    if (arrastrando || (ev.pointerType === 'mouse' && ev.button !== 0)) return
    arrastrando = { id: ev.pointerId, x: ev.clientX, t: ev.timeStamp }
    velocidad = 0
    despertar()
    try {
      lienzo.setPointerCapture(ev.pointerId)
    } catch {
      // Sin captura: se sigue con los eventos que lleguen.
    }
    lienzo.style.cursor = 'grabbing'
    ev.preventDefault()
  }
  const alMover = (ev: PointerEvent) => {
    if (!arrastrando || ev.pointerId !== arrastrando.id) return
    const dx = ev.clientX - arrastrando.x
    const dt = Math.max(1, ev.timeStamp - arrastrando.t) / 1000
    angulo += dx * RADIANES_POR_PX
    // La velocidad del dedo (suavizada) es la inercia con la que se suelta.
    velocidad = velocidad * 0.6 + ((dx * RADIANES_POR_PX) / dt) * 0.4
    arrastrando = { id: arrastrando.id, x: ev.clientX, t: ev.timeStamp }
    ev.preventDefault()
  }
  const alSoltar = (ev: PointerEvent) => {
    if (!arrastrando || ev.pointerId !== arrastrando.id) return
    // Si el dedo llevaba rato quieto antes de soltar, no hay inercia.
    if (ev.timeStamp - arrastrando.t > 90) velocidad = 0
    velocidad = Math.max(-9, Math.min(9, velocidad))
    arrastrando = null
    lienzo.style.cursor = 'grab'
  }
  lienzo.addEventListener('pointerdown', alBajar)
  lienzo.addEventListener('pointermove', alMover)
  lienzo.addEventListener('pointerup', alSoltar)
  lienzo.addEventListener('pointercancel', alSoltar)

  let ultimo = performance.now()
  let reloj = 0
  let vivo = true
  let ultimoDibujo = 0
  // 2/12: la escena sólo se dibuja si algo cambia (ver reposoDeEscena.ts).
  despertar()
  const bucle = (ahora: number) => {
    if (!vivo) return
    reloj = window.requestAnimationFrame(bucle)
    if (document.visibilityState !== 'visible' || perdido) return
    if (ahora - ultimo < 30) return
    const dt = Math.min(0.05, (ahora - ultimo) / 1000)
    ultimo = ahora
    const estado = {
      ahora,
      vigilHasta,
      ultimoDibujo,
      arrastrando: arrastrando !== null,
      velocidad,
      pulsoDeGiro: pulsoDeGiro !== null,
      zoomEnCurso: cerca !== quiereCerca,
      gestos: av ? av.gest.length : 0,
      volviendoAlFrente:
        quiereFrente !== null &&
        Math.abs(angulo - (quiereFrente + Math.round((angulo - quiereFrente) / (2 * Math.PI)) * 2 * Math.PI)) > 1e-3,
    }
    const movimiento = hayMovimiento(estado)
    let cambioDeMirada = false
    if (av && !movimiento) {
      // En reposo sólo vive la mirada: el parpadeo y el vistazo siguen su reloj, sin avanzar el motor ni dibujar.
      cambioDeMirada = mirarA(av, camara.position, dt)
    } else if (av) {
      if (!arrastrando) {
        // Inercia: la velocidad vuelve sola al giro lento de siempre. De cerca no gira solo (la cara se iba de
        // perfil): la inercia se apaga y el personaje vuelve despacio a mirar a la cámara.
        const base = quiereFrente !== null ? 0 : GIRO_AUTOMATICO
        velocidad = base + (velocidad - base) * Math.exp(-dt * 2.4)
        angulo += velocidad * dt
        if (quiereFrente !== null && Math.abs(velocidad) < 0.3) {
          const frente =
            quiereFrente + Math.round((angulo - quiereFrente) / (2 * Math.PI)) * 2 * Math.PI
          angulo += (frente - angulo) * (1 - Math.exp(-dt * 2.2))
        }
      }
      if (pulsoDeGiro && !arrastrando) {
        // Giro corto (~30°) de ida y vuelta al elegir una pieza: una campana de seno sobre `angulo`, 0,6 s.
        pulsoDeGiro.t += dt
        const fase = Math.min(1, pulsoDeGiro.t / 0.6)
        const desvio = 0.52 * Math.sin(Math.PI * fase)
        angulo += desvio - pulsoDeGiro.previo
        pulsoDeGiro.previo = desvio
        if (fase >= 1) pulsoDeGiro = null
      }
      av.heading = av.goal = angulo
      // Sin gesto en curso, las animaciones se paran (escala de tiempo 0): queda en su pose, sin balanceo. El motor
      // sigue avanzando (con dt 0 no llegaba a aparecer: su entrada va por tiempo) y el giro del dedo se aplica.
      av.mixer.timeScale = av.gest.length ? 1 : 0
      av.update(dt)
      if (cerca !== quiereCerca) {
        const paso = dt / 0.45
        cerca =
          quiereCerca > cerca
            ? Math.min(quiereCerca, cerca + paso)
            : Math.max(quiereCerca, cerca - paso)
        encuadrar()
      }
      cambioDeMirada = mirarA(av, camara.position, dt)
    }
    if (!av || !hayQueDibujar(estado, cambioDeMirada)) return
    ultimoDibujo = ahora
    r.render(escena, camara)
  }
  reloj = window.requestAnimationFrame(bucle)

  return {
    mostrar,
    aplicar,
    gesto: (clip) => {
      despertar()
      const vigente = gestoVigente(clip)
      if (vigente) av?.gesture(vigente)
    },
    precalentar,
    actual: () => (av ? av.id : (aspectoActual?.mx ?? null)),
    enfocar: (nivel, frente, inmediato) => {
      despertar()
      quiereCerca = Math.min(1, Math.max(0, nivel))
      quiereFrente = frente ?? null
      // Sin animación si se pidió así: directo al encuadre.
      if (inmediato || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        cerca = quiereCerca
        encuadrar()
      }
      // 20/11 (QA): al abrir, el personaje entra ya encuadrado y de frente (antes salía de cuerpo entero y la
      // cámara se acercaba y lo giraba delante del jugador).
      if (inmediato && quiereFrente !== null) {
        angulo = quiereFrente
        velocidad = 0
      }
    },
    aparcar() {
      vivo = false
      window.cancelAnimationFrame(reloj)
      observador.disconnect()
      arrastrando = null
      velocidad = 0
      r.domElement.remove()
    },
    reanudar(nuevo, nuevas) {
      Object.assign(opc, nuevas)
      contenedor = nuevo
      contenedor.appendChild(r.domElement)
      observador.observe(contenedor)
      observador.observe(r.domElement)
      colocarCamara()
      if (vivo) return
      vivo = true
      despertar()
      ultimo = performance.now()
      reloj = window.requestAnimationFrame(bucle)
    },
    perdida: () => perdido,
    destruir() {
      vivo = false
      versionDeMostrar += 1 // el que se esté preparando ya no llega a la escena
      lienzo.removeEventListener('pointerdown', alBajar)
      lienzo.removeEventListener('pointermove', alMover)
      lienzo.removeEventListener('pointerup', alSoltar)
      lienzo.removeEventListener('pointercancel', alSoltar)
      window.cancelAnimationFrame(reloj)
      observador.disconnect()
      if (av) {
        escena.remove(av.root)
        liberarAvatar(av)
        av = null
      }
      entorno.dispose()
      objetivoDeSombra.dispose()
      pmrem.dispose()
      peana.geometry.dispose()
      ;(peana.material as THREE.Material).dispose()
      r.dispose()
      r.forceContextLoss()
      r.domElement.remove()
    },
  }
}

/**
 * 7/11 (aprobado por el organizador): el estudio de la tienda se guarda al cerrarla y se reutiliza al volver a abrirla (la
 * reapertura no vuelve a montar renderizador, entorno, luces ni muñeco). Mientras está guardado no dibuja nada
 * (`aparcar` quita su bucle) y se suelta del todo:
 * - si se perdió el contexto WebGL (al reabrir se crea uno nuevo);
 * - en modo ahorro, o en un móvil con poca memoria (`deviceMemory` <= 2), donde ni se guarda;
 * - si la app pasa más de `SOLTAR_EN_EL_FONDO_MS` en segundo plano, o se congela / se descarta la página;
 * - pasados `SOLTAR_GUARDADO_MS` sin volver a abrir la tienda.
 */
export const SOLTAR_EN_EL_FONDO_MS = 60_000
export const SOLTAR_GUARDADO_MS = 10 * 60_000
let guardada: EscenaDeTienda | null = null
let soltarTrasEsperar = 0
let soltarEnElFondo = 0

function soltarGuardada() {
  window.clearTimeout(soltarTrasEsperar)
  window.clearTimeout(soltarEnElFondo)
  const e = guardada
  guardada = null
  e?.destruir()
}

function alCambiarVisibilidad() {
  window.clearTimeout(soltarEnElFondo)
  if (guardada && document.visibilityState === 'hidden') soltarEnElFondo = window.setTimeout(soltarGuardada, SOLTAR_EN_EL_FONDO_MS)
}

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', alCambiarVisibilidad)
  document.addEventListener('freeze', soltarGuardada)
  window.addEventListener('pagehide', soltarGuardada)
}

/** Si se puede guardar el estudio en este móvil y en este momento. */
export function sePuedeGuardarElEstudio(ahorro: boolean): boolean {
  const memoria = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  return !ahorro && !(typeof memoria === 'number' && memoria <= 2)
}

/** El estudio guardado, si lo hay y sigue vivo (deja de estar guardado: ahora es de quien lo pide). */
export function tomarEstudioGuardado(): EscenaDeTienda | null {
  window.clearTimeout(soltarTrasEsperar)
  window.clearTimeout(soltarEnElFondo)
  const e = guardada
  guardada = null
  if (e && e.perdida()) {
    e.destruir()
    return null
  }
  return e
}

/** Al cerrar la tienda: se guarda parado (o se suelta si no se puede guardar). */
export function guardarEstudio(e: EscenaDeTienda, ahorro: boolean): void {
  if (guardada && guardada !== e) soltarGuardada()
  if (!sePuedeGuardarElEstudio(ahorro) || e.perdida()) {
    e.destruir()
    return
  }
  e.aparcar()
  guardada = e
  soltarTrasEsperar = window.setTimeout(soltarGuardada, SOLTAR_GUARDADO_MS)
  alCambiarVisibilidad()
}
