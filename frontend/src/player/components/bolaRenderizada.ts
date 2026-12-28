import * as THREE from 'three'
import { guardarHorneada, leerHorneadas } from '../offline/horneadas'
import { entornoPorMaterial, salaDeEstudio } from './salaDeEstudio'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { EstadoDeNodo, TipoDeNodo } from './nodosTresD'
import { FONDO_GRUPO, FONDO_GRUPO_HECHO, pintarSiluetas } from './mapa/marcaDeGrupo'

/**
 * El nodo como POKÉPARADA, renderizada una vez con three.js.
 *
 * El organizador eligió el boceto A (2026-09-23): base blanca con aro de color,
 * poste, cubo con el icono del tipo en las caras y, encima, una MONEDA con
 * el número grande. Como las poképaradas y los gimnasios de Pokémon GO,
 * el COLOR es el TIPO, para distinguirlos de lejos sin leer nada:
 *   checkpoint    verde      bandera a cuadros
 *   qr            azul       código QR
 *   coleccionable dorado     cofre
 *   minijuego     magenta    mando
 * El estado va como en Pokémon GO: el pendiente a todo color; el que toca,
 * más grande y con resplandor (capa de halo del mapa); el hecho, apagado y
 * con un check verde, como una poképarada ya visitada.
 *
 * Se renderiza UNA vez por nodo, con luz de entorno, a tres veces la
 * resolución y con sobremuestreo, en un lienzo propio con antialiasing: lo
 * que sale es una imagen que el mapa coloca como símbolo, sin serrar ni
 * temblar. En dos PARTES con el mismo encuadre: la base (suelo, poste,
 * cubo) y la moneda. El mapa las pone en dos capas y mueve sólo la de la
 * moneda, que flota subiendo y bajando.
 */

/** Grados sobre el horizonte desde los que mira la cámara: el mapa va a 58° de inclinación. */
const ELEVACION_CAMARA_GRADOS = 32
const PHI = (ELEVACION_CAMARA_GRADOS * Math.PI) / 180
/** Escala: píxeles CSS por metro del modelo, la misma para el nodo y para su suelo. */
const PX_POR_METRO = 72 / 5.4
/**
 * Radio del halo del suelo, en metros del modelo. Va en su propia imagen,
 * TUMBADA sobre el mapa (ver `dibujarSuelo`), no dentro del nodo: pintado
 * en la imagen de pie, el halo se veía siempre desde el mismo ángulo, y
 * arriba o abajo de la pantalla, o con otra inclinación, no casaba con el
 * suelo: el nodo parecía no estar asentado.
 */
const RADIO_SUELO = 4.1
/** Lado de la imagen del suelo, en píxeles CSS. */
export const LADO_SUELO_PX = Math.round(RADIO_SUELO * 2 * PX_POR_METRO)
/** Tamaño de la imagen del nodo en píxeles CSS: peana, poste, cubo y moneda. */
export const ANCHO_BOLA_PX = 72
const ESCALA = 3
const SOBREMUESTREO = 2
/**
 * El cubo del icono del tipo (24/10: «se ve poco»). Lado en metros del modelo: 1,3 es un 44 % más que el 0,9 de
 * antes. Y la cara, a 1024 px de textura con el icono más grande y perfilado en oscuro.
 */
export const LADO_CUBO = 1.3
export const RES_CARA_CUBO = 1024
/** Media altura del cubo tal como se ve, girado (0,12 rad en x, 45° en y). */
const MEDIA_CUBO = (LADO_CUBO / 2) * (Math.cos(0.12) + Math.sin(0.12) * Math.SQRT2)
/** Arriba de la peana (y de su aro). */
const ALTO_PEANA = 0.2
/**
 * Poste a la vista entre la peana y el cubo, en metros. Con el cubo grande y el centro bajado (5.92.0) quedaba en
 * 1,5 y el nodo se veía aplastado («demasiado bajos los palitos»); en 5.90 eran 2,13. Ahora un 20 % más que en 5.90
 * («media»; «alta» sería 2,98, +40 %). Todo lo de arriba (cubo, moneda, imagen) cuelga de este número.
 */
const TRAMO_POSTE = 2.56
/**
 * Poste a la vista también entre el cubo y la moneda. Visto desde arriba (32°) la esquina de atrás del cubo sube y
 * la moneda se acorta: con menos de ~0,55 m la moneda tapa la arista del cubo; con 0,8 queda un tramo de poste.
 */
const HUECO_CUBO_MONEDA = 0.8
export const CENTRO_CUBO = ALTO_PEANA + TRAMO_POSTE + MEDIA_CUBO
const RADIO_MONEDA = 1.3
/** Grosor del canto (toro) de la moneda. */
const CANTO_MONEDA = 0.15
/** Altura del centro de la moneda, en metros: justo encima del cubo, con su tramo de poste. */
const CENTRO_MONEDA = CENTRO_CUBO + MEDIA_CUBO + HUECO_CUBO_MONEDA + RADIO_MONEDA + CANTO_MONEDA
/** El poste sube hasta media moneda: la moneda va en su capa, por delante, y lo tapa. */
const ALTO_POSTE = CENTRO_MONEDA - RADIO_MONEDA / 2
/** Encuadre: medio ancho del mundo visible, y de dónde a dónde en vertical (metros en pantalla). */
const MEDIO_ANCHO = ANCHO_BOLA_PX / PX_POR_METRO / 2
// Por debajo, lo justo para la peana y su aro.
const ABAJO = -(1.5 * Math.sin(PHI) + 0.25)
/** Por encima de la moneda, el mismo margen que en 5.90 (cabe el nodo en juego, a 1,08). */
const MARGEN_ARRIBA = 0.98
export const ALTO_BOLA_PX = Math.round(
  (CENTRO_MONEDA * Math.cos(PHI) + RADIO_MONEDA + CANTO_MONEDA + MARGEN_ARRIBA - ABAJO) *
    PX_POR_METRO
)
const ARRIBA = ABAJO + MEDIO_ANCHO * 2 * (ALTO_BOLA_PX / ANCHO_BOLA_PX)

/** Gris de los nodos ya hechos: todo el nodo, sin color del tipo. */
const GRIS_HECHO = '#9ca3af' // no-tema: color horneado en la imagen del nodo
const GRIS_HECHO_OSCURO = '#4b5563' // no-tema: color horneado en la imagen del nodo

/** Verde del check de los nodos hechos. */
const VERDE_CHECK = '#16a34a' // no-tema: color horneado en la imagen del nodo

/** Color de cada tipo, y su tono oscuro para los dibujos. */
export const COLOR_TIPO: Record<TipoDeNodo, string> = {
  checkpoint: '#10b981', // no-tema: color del tipo, horneado en la imagen
  qr: '#0ea5e9', // no-tema: color del tipo, horneado en la imagen
  coleccionable: '#f59e0b', // no-tema: color del tipo, horneado en la imagen
  minijuego: '#d946ef', // no-tema: color del tipo, horneado en la imagen
}
export const OSCURO_TIPO: Record<TipoDeNodo, string> = {
  checkpoint: '#065f46', // no-tema: color del tipo, horneado en la imagen
  qr: '#075985', // no-tema: color del tipo, horneado en la imagen
  coleccionable: '#92400e', // no-tema: color del tipo, horneado en la imagen
  minijuego: '#86198f', // no-tema: color del tipo, horneado en la imagen
}

/**
 * Cuánto hay que bajar la imagen (píxeles CSS, con el ancla abajo) para
 * que el punto del suelo caiga sobre la coordenada del nodo.
 */
export const DESPLAZAMIENTO_ANCLA_PX = Math.round((-ABAJO / (ARRIBA - ABAJO)) * ALTO_BOLA_PX)

/** El nodo en juego se dibuja un 8 % más grande (la escena entera, desde el pie del poste). */
const ESCALA_NODO_ACTUAL = 1.08

/**
 * Centro de la moneda en píxeles CSS desde arriba: donde va el halo del nodo en juego.
 * 26/10: se contaba sin la escala del nodo actual (que sólo él lleva), así que el halo caía ~10 px por debajo de la
 * moneda y asomaba como una segunda moneda turquesa detrás («los círculos no quedan centrados en el palo», el organizador).
 */
export const CENTRO_HALO_3D_PX = Math.round(
  (1 - (ESCALA_NODO_ACTUAL * CENTRO_MONEDA * Math.cos(PHI) - ABAJO) / (ARRIBA - ABAJO)) * ALTO_BOLA_PX
)

export type ParteDeNodo = 'base' | 'moneda'

let renderer: THREE.WebGLRenderer | null = null
let entorno: THREE.Texture | null = null
let intentado = false
const cache = new Map<string, ImageData | null>()

/**
 * 22/11: las bolas horneadas en otra apertura (misma versión de la app), de IndexedDB a `cache`: hornearlas otra vez
 * eran 6,9 s de CPU en cada arranque. Quien las va a pedir espera a esto antes (el mapa, con tope de tiempo).
 */
let guardadas: Promise<void> | null = null
export function cargarBolasGuardadas(): Promise<void> {
  guardadas ??= leerHorneadas('bola')
    .then((leidas) => {
      for (const [clave, h] of leidas) if (!cache.has(clave)) cache.set(clave, new ImageData(h.datos, h.ancho, h.alto))
    })
    .catch(() => undefined)
  return guardadas
}
// Se empieza a leer al cargar este módulo, antes de que el mapa exista: al arrancar, el hilo principal va lleno.
if (typeof window !== 'undefined') void cargarBolasGuardadas()

function asegurarRenderer(): THREE.WebGLRenderer | null {
  if (renderer || intentado) return renderer
  intentado = true
  try {
    const lienzo = document.createElement('canvas')
    lienzo.width = ANCHO_BOLA_PX * ESCALA * SOBREMUESTREO
    lienzo.height = ALTO_BOLA_PX * ESCALA * SOBREMUESTREO
    renderer = new THREE.WebGLRenderer({
      canvas: lienzo,
      antialias: true,
      alpha: true,
      premultipliedAlpha: true,
    })
    // iOS tira los contextos WebGL (cámara, poca memoria): la próxima bola estrena renderizador y luz de entorno.
    lienzo.addEventListener('webglcontextlost', () => {
      renderer = null
      entorno = null
      intentado = false
    })
    renderer.debug.checkShaderErrors = false
    renderer.setClearColor(0x000000, 0)
    renderer.setSize(lienzo.width, lienzo.height, false)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.outputColorSpace = THREE.SRGBColorSpace
    // Luz de entorno: sin ella el metal del canto sale negro.
    const pmrem = new THREE.PMREMGenerator(renderer)
    entorno = pmrem.fromScene(salaDeEstudio(), 0.04).texture
    pmrem.dispose()
  } catch {
    renderer = null
  }
  return renderer
}

// ---------------------------------------------------------------- texturas
function lienzo(tam: number, pintar: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = tam
  const g = c.getContext('2d')
  if (g) pintar(g)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

function rr(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
}

/** El dibujo del tipo, en `col` con detalles en `osc`, centrado en (cx, cy) y de lado `s`. */
export function pintarGlifo(
  g: CanvasRenderingContext2D,
  tipo: TipoDeNodo,
  cx: number,
  cy: number,
  s: number,
  col: string,
  osc: string
): void {
  g.save()
  if (tipo === 'checkpoint') {
    g.fillStyle = col
    rr(g, cx - s * 0.44, cy - s * 0.5, s * 0.09, s, s * 0.045)
    g.fill()
    const x0 = cx - s * 0.36
    const y0 = cy - s * 0.45
    const w = s * 0.82
    const h = s * 0.54
    g.beginPath()
    g.moveTo(x0, y0)
    g.bezierCurveTo(x0 + w * 0.35, y0 - h * 0.22, x0 + w * 0.65, y0 + h * 0.22, x0 + w, y0)
    g.lineTo(x0 + w, y0 + h)
    g.bezierCurveTo(x0 + w * 0.65, y0 + h + h * 0.22, x0 + w * 0.35, y0 + h - h * 0.22, x0, y0 + h)
    g.closePath()
    g.fillStyle = col
    g.fill()
    g.clip()
    g.fillStyle = osc
    const nx = 5
    const ny = 3
    for (let i = 0; i < nx; i += 1) {
      for (let j = 0; j < ny; j += 1) {
        if ((i + j) % 2) continue
        const ola = Math.sin(((i + 0.5) / nx) * Math.PI * 2) * -h * 0.1
        g.fillRect(x0 + (i * w) / nx, y0 + (j * h) / ny + ola, w / nx + 1, h / ny + 1)
      }
    }
  } else if (tipo === 'qr') {
    g.fillStyle = col
    rr(g, cx - s * 0.5, cy - s * 0.5, s, s, s * 0.14)
    g.fill()
    const m = s / 9
    const x0 = cx - s * 0.5 + m * 0.9
    const y0 = cy - s * 0.5 + m * 0.9
    const cel = (i: number, j: number, k = 1) => g.fillRect(x0 + i * m, y0 + j * m, k * m, k * m)
    for (const [fi, fj] of [
      [0, 0],
      [4.4, 0],
      [0, 4.4],
    ]) {
      g.fillStyle = osc
      cel(fi, fj, 2.8)
      g.fillStyle = col
      g.fillRect(x0 + (fi + 0.55) * m, y0 + (fj + 0.55) * m, 1.7 * m, 1.7 * m)
      g.fillStyle = osc
      g.fillRect(x0 + (fi + 0.95) * m, y0 + (fj + 0.95) * m, 0.9 * m, 0.9 * m)
    }
    g.fillStyle = osc
    for (const [i, j] of [
      [4.4, 4.4],
      [5.5, 5.5],
      [6.6, 4.4],
      [4.4, 6.6],
      [6.6, 6.6],
      [3.2, 5.5],
      [5.5, 3.2],
    ])
      cel(i, j, 0.85)
  } else if (tipo === 'coleccionable') {
    g.fillStyle = col
    rr(g, cx - s * 0.5, cy - s * 0.02, s, s * 0.5, s * 0.08)
    g.fill()
    g.beginPath()
    g.moveTo(cx - s * 0.5, cy - s * 0.02)
    g.bezierCurveTo(
      cx - s * 0.5,
      cy - s * 0.5,
      cx + s * 0.5,
      cy - s * 0.5,
      cx + s * 0.5,
      cy - s * 0.02
    )
    g.closePath()
    g.fill()
    g.fillStyle = osc
    g.fillRect(cx - s * 0.5, cy - s * 0.06, s, s * 0.08)
    g.fillRect(cx - s * 0.33, cy - s * 0.36, s * 0.07, s * 0.84)
    g.fillRect(cx + s * 0.26, cy - s * 0.36, s * 0.07, s * 0.84)
    rr(g, cx - s * 0.1, cy - s * 0.08, s * 0.2, s * 0.24, s * 0.04)
    g.fill()
    g.fillStyle = col
    g.beginPath()
    g.arc(cx, cy + s * 0.02, s * 0.035, 0, Math.PI * 2)
    g.fill()
  } else {
    g.fillStyle = col
    g.beginPath()
    g.moveTo(cx - s * 0.28, cy - s * 0.24)
    g.lineTo(cx + s * 0.28, cy - s * 0.24)
    g.bezierCurveTo(
      cx + s * 0.5,
      cy - s * 0.24,
      cx + s * 0.56,
      cy + s * 0.05,
      cx + s * 0.54,
      cy + s * 0.22
    )
    g.bezierCurveTo(
      cx + s * 0.52,
      cy + s * 0.42,
      cx + s * 0.32,
      cy + s * 0.42,
      cx + s * 0.24,
      cy + s * 0.22
    )
    g.lineTo(cx - s * 0.24, cy + s * 0.22)
    g.bezierCurveTo(
      cx - s * 0.32,
      cy + s * 0.42,
      cx - s * 0.52,
      cy + s * 0.42,
      cx - s * 0.54,
      cy + s * 0.22
    )
    g.bezierCurveTo(
      cx - s * 0.56,
      cy + s * 0.05,
      cx - s * 0.5,
      cy - s * 0.24,
      cx - s * 0.28,
      cy - s * 0.24
    )
    g.closePath()
    g.fill()
    g.fillStyle = osc
    rr(g, cx - s * 0.36, cy - s * 0.04, s * 0.2, s * 0.07, s * 0.02)
    g.fill()
    rr(g, cx - s * 0.295, cy - s * 0.11, s * 0.07, s * 0.2, s * 0.02)
    g.fill()
    for (const [dx, dy] of [
      [0.26, -0.1],
      [0.36, 0],
      [0.16, 0],
      [0.26, 0.1],
    ]) {
      g.beginPath()
      g.arc(cx + s * dx, cy + s * dy, s * 0.045, 0, Math.PI * 2)
      g.fill()
    }
  }
  g.restore()
}

function texNumero(n: number, tipo: TipoDeNodo, estado: EstadoDeNodo, oro = false): THREE.CanvasTexture {
  return lienzo(512, (g) => {
    const grad = g.createRadialGradient(200, 170, 20, 256, 256, 250)
    grad.addColorStop(0, '#ffffff')
    grad.addColorStop(1, estado === 'hecho' ? '#cbd5e1' : '#e8eef5')
    g.fillStyle = grad
    g.beginPath()
    g.arc(256, 256, 256, 0, Math.PI * 2)
    g.fill()
    g.lineWidth = 16
    g.strokeStyle = oro ? '#f59e0b' : estado === 'hecho' ? '#94a3b8' : COLOR_TIPO[tipo] // no-tema: color horneado en la imagen del nodo
    g.beginPath()
    g.arc(256, 256, 228, 0, Math.PI * 2)
    g.stroke()
    g.fillStyle = estado === 'hecho' ? '#475569' : '#0b1220' // no-tema: color horneado en la imagen del nodo
    // 07/12: en el hecho, el número menor: la chapa ✓ (abajo a la derecha) ya no lo pisa.
    // 10/12 (el organizador: «el número no está centrado»): y en el centro, como en los demás (antes corrido arriba a la izquierda).
    const hecho = estado === 'hecho'
    g.font = `900 ${n >= 10 ? (hecho ? 190 : 250) : hecho ? 240 : 300}px "Segoe UI", system-ui, -apple-system, sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(String(n), 256, 272)
  })
}

function texCaraCubo(tipo: TipoDeNodo, fondo: string, oscuro: string): THREE.CanvasTexture {
  const lado = RES_CARA_CUBO
  const k = lado / 512
  return lienzo(lado, (g) => {
    g.fillStyle = fondo
    g.fillRect(0, 0, lado, lado)
    // Perfil: la silueta en el tono oscuro, en corona alrededor; encima, el icono blanco. Despega el blanco del
    // color del tipo (en dorado o verde apenas contrastaba). Se hornea una vez por nodo: sin coste por fotograma.
    const grosor = 16 * k
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2
      pintarGlifo(
        g,
        tipo,
        lado / 2 + Math.cos(a) * grosor,
        lado / 2 + Math.sin(a) * grosor,
        340 * k,
        oscuro,
        oscuro
      )
    }
    pintarGlifo(g, tipo, lado / 2, lado / 2, 340 * k, '#ffffff', oscuro)
  })
}

/**
 * El suelo del nodo: sombra de contacto y halo del color del tipo, visto
 * desde arriba. MapLibre lo tumba sobre el mapa (`icon-pitch-alignment:
 * map`), así que la perspectiva es la de verdad en cualquier punto de la
 * pantalla y con cualquier inclinación. Es plano: basta un canvas.
 */
export function dibujarSuelo(estado: EstadoDeNodo, tipo: TipoDeNodo): ImageData | null {
  const lado = LADO_SUELO_PX * ESCALA
  const hoja = document.createElement('canvas')
  hoja.width = lado
  hoja.height = lado
  const g = hoja.getContext('2d', { willReadFrequently: true })
  if (!g) return null
  const c = lado / 2
  const r = lado / 2 - 1
  /**
   * 5/11: la peana mide 1,28 m de radio (0,31 del suelo) y la sombra se acababa en 0,42: asomaba un dedo por fuera y,
   * sobre el satélite, la base blanca parecía flotar. Ahora es oscura hasta el borde de la peana y se difumina hasta
   * 0,56. Va horneada en la imagen del suelo: no cuesta nada al pintar.
   * 6/11: más pequeña y suave (hasta 0,48 y como mucho 0,42 de negro): con varios nodos juntos se sumaban en una
   * mancha negra. Va tumbada en el mapa, así que crece y mengua con el zoom igual que la peana.
   */
  const sombra = g.createRadialGradient(c, c, 0, c, c, r * 0.48)
  sombra.addColorStop(0, 'rgba(0,0,0,0.42)')
  sombra.addColorStop(0.62, 'rgba(0,0,0,0.3)')
  sombra.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = sombra
  g.fillRect(0, 0, lado, lado)
  /**
   * Sólo la sombra, en todos. El halo de color de cada nodo -completados y
   * pendientes- "queda fatal sobre el terreno": el único halo es el del nodo
   * que toca, su radio REAL de entrada, en otra capa (ver CAPA_NODO_ENTRADA).
   */
  void estado
  void tipo
  return g.getImageData(0, 0, lado, lado)
}

/** La chapa de grupo: borde blanco, fondo oscuro y tres siluetas (marcaDeGrupo.ts), como la del ✓ de los hechos. */
function chapaDeGrupo(apagado: boolean): THREE.Group {
  const R = 0.62
  const chapa = new THREE.Group()
  const cuerpo = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.22, 64), [
    plastico(0xffffff),
    plastico(0xffffff),
    plastico(0xffffff),
  ])
  cuerpo.rotation.x = Math.PI / 2
  const cara = new THREE.Mesh(
    new THREE.CircleGeometry(R * 0.86, 64),
    new THREE.MeshStandardMaterial({
      map: lienzo(256, (g) => {
        g.fillStyle = apagado ? FONDO_GRUPO_HECHO : FONDO_GRUPO
        g.fillRect(0, 0, 256, 256)
        pintarSiluetas(g, 128, 134, 92)
      }),
      roughness: 0.35,
      envMapIntensity: 0.5,
    })
  )
  cara.position.z = 0.112
  chapa.add(cuerpo, cara)
  // Esquina de arriba a la derecha del cubo, un poco por delante y mirando a la cámara (32° sobre el horizonte).
  chapa.position.set(LADO_CUBO * 0.62, CENTRO_CUBO + LADO_CUBO * 0.5, LADO_CUBO * 0.7)
  chapa.rotation.x = -PHI * 0.5
  return chapa
}

function texCheck(): THREE.CanvasTexture {
  return lienzo(256, (g) => {
    g.fillStyle = VERDE_CHECK
    g.fillRect(0, 0, 256, 256)
    g.strokeStyle = '#ffffff'
    g.lineWidth = 30
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.beginPath()
    g.moveTo(70, 132)
    g.lineTo(110, 172)
    g.lineTo(186, 90)
    g.stroke()
  })
}

// -------------------------------------------------------------- materiales
/** Color del tipo; apagado si el nodo ya está hecho. */
function colorDe(tipo: TipoDeNodo, estado: EstadoDeNodo): THREE.Color {
  // Hecho: gris del todo, sin rastro del color. A medio apagar "queda raro".
  return new THREE.Color(estado === 'hecho' ? GRIS_HECHO : COLOR_TIPO[tipo])
}

const metal = (c: THREE.ColorRepresentation, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({
    color: c,
    metalness: 0.55,
    roughness: 0.22,
    envMapIntensity: 1.2,
    ...extra,
  })
const plastico = (c: THREE.ColorRepresentation, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color: c, metalness: 0, roughness: 0.35, ...extra })

/**
 * 28/12: un material de cada programa se queda sin soltar. three borra el programa con su último material, y cada imagen
 * horneada volvía a compilar los dos mismos (~30 veces seguidas en la primera carga: 1 s de mapa a tirones).
 */
const programasConservados = new WeakSet<object>()

function liberar(escena: THREE.Scene): void {
  escena.traverse((objeto) => {
    const malla = objeto as THREE.Mesh
    if (malla.geometry) malla.geometry.dispose()
    const material = malla.material as
      | (THREE.Material & { map?: THREE.Texture | null })
      | (THREE.Material & { map?: THREE.Texture | null })[]
      | undefined
    const lista = Array.isArray(material) ? material : material ? [material] : []
    for (const m of lista) {
      m.map?.dispose()
      const programa = (renderer?.properties.get(m) as { currentProgram?: object } | undefined)?.currentProgram
      if (programa && !programasConservados.has(programa)) programasConservados.add(programa)
      else m.dispose()
    }
  })
}

/** Construye la poképarada y devuelve la base y la moneda por separado. */
function construir(
  escena: THREE.Scene,
  numero: number,
  estado: EstadoDeNodo,
  tipo: TipoDeNodo,
  oro = false,
  grupo = false
): { base: THREE.Group; moneda: THREE.Group } {
  // `oro`: sólo la MONEDA del nodo hecho recién completado, dorada mientras dura la celebración (misma geometría y ✓).
  const c = oro ? new THREE.Color(0xfbbf24) : colorDe(tipo, estado)
  const base = new THREE.Group()
  const moneda = new THREE.Group()

  // La sombra y el halo del suelo van aparte, tumbados en el mapa (ver `dibujarSuelo`).

  // Peana blanca con aro del color.
  const peana = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.28, 0.2, 72),
    // 5/11 (aprobado): blanco algo apagado; el casi puro deslumbraba sobre el satélite. Va en la imagen: sin coste.
    plastico(0xe2e6ea, { roughness: 0.3 })
  )
  peana.position.y = 0.1
  base.add(peana)
  const aro = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.11, 20, 96), metal(c))
  aro.rotation.x = Math.PI / 2
  aro.position.y = 0.2
  base.add(aro)

  // Poste.
  const poste = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, ALTO_POSTE, 32),
    metal(c, { roughness: 0.3 })
  )
  poste.position.y = ALTO_POSTE / 2
  base.add(poste)

  // Cubo con el icono del tipo en las caras.
  const cubo = new THREE.Mesh(
    new RoundedBoxGeometry(LADO_CUBO, LADO_CUBO, LADO_CUBO, 5, 0.14 * (LADO_CUBO / 0.9)),
    new THREE.MeshStandardMaterial({
      map:
        estado === 'hecho'
          ? texCaraCubo(tipo, GRIS_HECHO, GRIS_HECHO_OSCURO)
          : texCaraCubo(tipo, COLOR_TIPO[tipo], OSCURO_TIPO[tipo]),
      roughness: 0.35,
    })
  )
  cubo.position.y = CENTRO_CUBO
  cubo.rotation.set(0.12, Math.PI / 4 - 0.15, 0)
  base.add(cubo)
  // 30/11 (organizador): juego de grupo = el cubo de siempre con una chapa de multijugador en su esquina de arriba a la
  // derecha, de cara a la cámara: se ve de lejos y no tapa el icono del tipo.
  if (grupo) base.add(chapaDeGrupo(estado === 'hecho'))

  // La moneda: canto metálico del color del tipo y cara con el número.
  const cuerpo = new THREE.Mesh(new THREE.CylinderGeometry(RADIO_MONEDA, RADIO_MONEDA, 0.24, 96), [
    metal(c),
    plastico(0xf1f5f9),
    plastico(0xf1f5f9),
  ])
  cuerpo.rotation.x = Math.PI / 2
  // La cara, en un círculo aparte: las tapas del cilindro giran la textura.
  const cara = new THREE.Mesh(
    new THREE.CircleGeometry(RADIO_MONEDA * 0.99, 96),
    new THREE.MeshStandardMaterial({
      map: texNumero(numero, tipo, estado, oro),
      roughness: 0.35,
      envMapIntensity: 0.6,
    })
  )
  cara.position.z = 0.124
  const canto = new THREE.Mesh(
    new THREE.TorusGeometry(RADIO_MONEDA, CANTO_MONEDA, 24, 128),
    metal(c, { roughness: 0.18 })
  )
  const disco = new THREE.Group()
  disco.add(cuerpo, cara, canto)
  disco.position.y = CENTRO_MONEDA
  disco.rotation.y = -0.45
  moneda.add(disco)

  if (estado === 'hecho') {
    /**
     * Check verde: una chapa de verdad, no una pegatina. Pegada al canto
     * de la moneda, gira con ella, flota con ella y la ilumina la misma
     * luz. Plana y siempre de cara a la cámara "no se sentía integrada".
     * Más a la derecha (24/10): abajo del todo pisaba el cubo grande, y arriba tapa el número.
     */
    const R_CHAPA = 0.66 // 07/12: antes 0,78: pisaba el número
    const chapa = new THREE.Group()
    const cuerpoChapa = new THREE.Mesh(new THREE.CylinderGeometry(R_CHAPA, R_CHAPA, 0.26, 64), [
      metal(VERDE_CHECK, { metalness: 0.3 }),
      plastico(VERDE_CHECK),
      plastico(VERDE_CHECK),
    ])
    cuerpoChapa.rotation.x = Math.PI / 2
    const caraChapa = new THREE.Mesh(
      new THREE.CircleGeometry(R_CHAPA * 0.99, 64),
      new THREE.MeshStandardMaterial({ map: texCheck(), roughness: 0.3, envMapIntensity: 0.6 })
    )
    caraChapa.position.z = 0.132
    const aroChapa = new THREE.Mesh(
      new THREE.TorusGeometry(R_CHAPA, 0.09, 16, 64),
      plastico(0xffffff, { roughness: 0.25 })
    )
    aroChapa.position.z = 0.06
    chapa.add(cuerpoChapa, caraChapa, aroChapa)
    chapa.position.set(RADIO_MONEDA * 0.9, -RADIO_MONEDA * 0.58, 0.2)
    disco.add(chapa)
  }

  escena.add(base, moneda)
  if (estado === 'actual') escena.scale.setScalar(ESCALA_NODO_ACTUAL)
  return { base, moneda }
}

/**
 * La imagen de una parte del nodo, o null si este navegador no puede
 * renderizarla. Base y moneda comparten encuadre, así que se superponen
 * exactas con el mismo ancla.
 */
export function renderizarBola(
  numero: number,
  estado: EstadoDeNodo,
  tipo: TipoDeNodo,
  parte: ParteDeNodo = 'base',
  oro = false,
  grupo = false
): ImageData | null {
  const clave = `${numero}-${estado}-${tipo}-${parte}${oro ? '-oro' : ''}${grupo && parte === 'base' ? '-grupo' : ''}`
  if (cache.has(clave)) return cache.get(clave) ?? null
  const r = asegurarRenderer()
  if (!r) {
    cache.set(clave, null)
    return null
  }
  const escena = new THREE.Scene()
  try {
    escena.environment = entorno
    const sol = new THREE.DirectionalLight(0xfff4e0, 1.6)
    sol.position.set(4, 8, 6)
    escena.add(sol)
    escena.add(new THREE.HemisphereLight(0xffffff, 0x445533, 0.5))

    const { base, moneda } = construir(escena, numero, estado, tipo, oro, grupo)
    entornoPorMaterial(escena, entorno)
    base.visible = parte === 'base'
    moneda.visible = parte === 'moneda'

    const camara = new THREE.OrthographicCamera(-MEDIO_ANCHO, MEDIO_ANCHO, ARRIBA, ABAJO, 0.1, 100)
    camara.position.set(0, Math.sin(PHI) * 30, Math.cos(PHI) * 30)
    camara.lookAt(0, 0, 0)

    r.render(escena, camara)
    // Sin contexto no se ha pintado nada: no se guarda (quedaría vacía para siempre) y quien la pide usa la dibujada.
    if (r.getContext().isContextLost()) return null

    // De 2x a 1x: el sobremuestreo se resuelve al reducir.
    const salida = document.createElement('canvas')
    salida.width = ANCHO_BOLA_PX * ESCALA
    salida.height = ALTO_BOLA_PX * ESCALA
    const g = salida.getContext('2d')
    if (!g) throw new Error('sin canvas 2d')
    g.drawImage(r.domElement, 0, 0, salida.width, salida.height)
    const datos = g.getImageData(0, 0, salida.width, salida.height)
    cache.set(clave, datos)
    guardarHorneada('bola', clave, datos.width, datos.height, datos.data)
    return datos
  } catch {
    cache.set(clave, null)
    return null
  } finally {
    liberar(escena)
  }
}
