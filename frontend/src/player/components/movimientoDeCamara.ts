import { ZOOM_DE_JUEGO } from '../avatares3d/mixamo/lodAvatares'
import { prefiereMenosMovimiento } from '../avatares/celebracion'

/**
 * Los movimientos de cámara del mapa (24/10, variante B «Vuelo»).
 *
 * - Al nodo (o a ti): un vuelo en arco que se aleja y se vuelve a acercar, de hasta 1,4 s. Más lejos que eso,
 *   MapLibre salta en vez de volar (`maxDuration`).
 * - 2D <-> 3D: 700 ms con curva suave y medio punto de zoom (acercarse al inclinar, alejarse al aplanar).
 *
 * Con «reducir movimiento» la cámara SALTA (0 ms). Antes `essential: true` hacía que MapLibre animase igual.
 */
export const VUELO_MAX_MS = 1400
export const PASO_2D_3D_MS = 700
export const ZOOM_AL_INCLINAR = 0.5
/** Seguirte: un deslizamiento corto al salir de la caja central. */
export const SEGUIR_MS = 600

type Camara = {
  easeTo: (opciones: Record<string, unknown>) => unknown
  flyTo: (opciones: Record<string, unknown>) => unknown
  getZoom: () => number
}
type ConsultaDeMedios = ((consulta: string) => { matches: boolean }) | undefined

const consultaDeLaVentana = (): ConsultaDeMedios =>
  typeof window !== 'undefined' ? window.matchMedia?.bind(window) : undefined

/** La duración de un movimiento de cámara: 0 (salto) si el móvil pide menos movimiento. */
export function duracionDeCamara(ms: number, matchMedia: ConsultaDeMedios = consultaDeLaVentana()): number {
  return prefiereMenosMovimiento(matchMedia) ? 0 : ms
}

/**
 * Seguirte (27/11): recentrar en ti, salvo si la cámara ya se está moviendo. El punto del GPS que llegaba en mitad del
 * vuelo de «centrar en mí» (1,4 s) o del paso 2D/3D (0,7 s) lanzaba su propio deslizamiento encima y cortaba el otro a
 * medias: la cámara se quedaba alejada a mitad del arco, o inclinada a medias en 3D. El siguiente punto ya te recentra.
 * Devuelve si se movió.
 */
type Pantalla = { project?: (punto: [number, number] | { lng: number; lat: number }) => { x: number; y: number }; getCenter?: () => { lng: number; lat: number } }

export function seguirA(
  mapa: Camara & Pantalla & { isMoving: () => boolean },
  centro: [number, number],
  matchMedia: ConsultaDeMedios = consultaDeLaVentana()
): boolean {
  if (vueloActivo || mapa.isMoving()) return false
  // 06/12: ya centrado (tras pellizcar o el doble toque sobre ti): sin un deslizamiento de 600 ms que no mueve nada y repinta 36 veces.
  if (mapa.project && mapa.getCenter) {
    const a = mapa.project(centro)
    const b = mapa.project(mapa.getCenter())
    if (Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2) return false
  }
  mapa.easeTo({ center: centro, duration: duracionDeCamara(SEGUIR_MS, matchMedia) })
  return true
}

/**
 * ¿Este gesto suelta el mapa (deja de seguirte)? 27/11 (el organizador): sólo ARRASTRAR, con un dedo o el ratón. Pellizcar para
 * acercar o alejar, girar o inclinar con dos dedos no: el mapa sigue contigo, como en las apps de navegación.
 */
export function gestoSueltaElMapa(tipo: string | undefined, original: unknown): boolean {
  if (tipo !== 'dragstart') return false
  const toques = (original as { touches?: { length: number } } | null)?.touches?.length ?? 0
  return toques < 2
}

export type Margenes = { top: number; bottom: number; left: number; right: number }

/**
 * El hueco libre para ver la ruta: arriba la barra del nodo y la mini brújula, abajo la fila de botones y la hoja, y a
 * los lados el radio de una moneda. Lo que se encuadra es el pie de cada nodo: en 3D el cartel sube por encima de su
 * pie, así que arriba se deja además su alto (`conPostes`).
 * ponytail: proporciones medidas a 390×844 y 360×740; si el HUD cambia de alto, medir sus elementos.
 */
export function margenesDeRuta(ancho: number, alto: number, conPostes = false): Margenes {
  const lado = Math.round(ancho * 0.12)
  return { top: Math.round(alto * (conPostes ? 0.3 : 0.19)), bottom: Math.round(alto * 0.23), left: lado, right: lado }
}

/** Campo de visión vertical de MapLibre (el de serie, en grados): con él se calcula la perspectiva al inclinar. */
const FOV_MAPLIBRE = 36.8699
const LADO_DE_TESELA = 512

const aMercator = (lon: number, lat: number): [number, number] => [
  (lon + 180) / 360,
  (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360,
]
const deMercator = (x: number, y: number): [number, number] => [
  x * 360 - 180,
  (360 / Math.PI) * Math.atan(Math.exp(((180 - y * 360) * Math.PI) / 180)) - 90,
]

/**
 * «Ver toda la ruta» respetando la vista (27/11, el organizador: en 3D, la ruta en 3D pero bien encuadrada; en 2D, en 2D).
 *
 * `fitBounds` de MapLibre encuadra como si el mapa estuviera plano: inclinado a 55°, la ruta quedaba apretada en el
 * tercio central y los nodos se tapaban. Aquí se proyecta cada punto como lo ve la cámara inclinada (suelo plano,
 * norte arriba, el campo de visión de MapLibre), se recentra la ruta en el hueco libre (sin la barra de arriba ni los
 * botones de abajo) y se acerca hasta llenarlo; si con la perspectiva algo se saliera, se aleja de a poco hasta que
 * cabe. Puro: no toca el mapa (el `transform` de MapLibre sale con otro nombre en su paquete minificado).
 * ponytail: suelo plano; con mucho desnivel la exageración del relieve puede mover algún nodo unos píxeles (el margen
 * lo absorbe). Si hiciera falta, sumar la altura de cada nodo.
 */
export function encuadreDeRuta(
  puntos: readonly [number, number][],
  pantalla: { ancho: number; alto: number },
  margen: Margenes,
  inicio: { centro: [number, number]; zoom: number },
  vista: { pitch: number; maxZoom: number }
): { centro: [number, number]; zoom: number } {
  let [cx, cy] = aMercator(inicio.centro[0], inicio.centro[1])
  let zoom = Math.min(inicio.zoom, vista.maxZoom)
  if (!puntos.length) return { centro: inicio.centro, zoom }
  const theta = (vista.pitch * Math.PI) / 180
  const h = pantalla.alto / 2 / Math.tan((FOV_MAPLIBRE * Math.PI) / 360)
  const merc = puntos.map(([lon, lat]) => aMercator(lon, lat))
  const cajaW = Math.max(1, pantalla.ancho - margen.left - margen.right)
  const cajaH = Math.max(1, pantalla.alto - margen.top - margen.bottom)
  const cajaX = margen.left + cajaW / 2 - pantalla.ancho / 2
  const cajaY = margen.top + cajaH / 2 - pantalla.alto / 2
  /** Del suelo (px desde el centro, `v` hacia el norte) a la pantalla (px desde el centro, y hacia abajo). */
  const aPantalla = (x: number, v: number): [number, number] => {
    const d = h + v * Math.sin(theta)
    return [(x * h) / d, (-v * Math.cos(theta) * h) / d]
  }
  const medir = () => {
    const escala = LADO_DE_TESELA * 2 ** zoom
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    for (const [mx, my] of merc) {
      const [sx, sy] = aPantalla((mx - cx) * escala, (cy - my) * escala)
      x0 = Math.min(x0, sx)
      y0 = Math.min(y0, sy)
      x1 = Math.max(x1, sx)
      y1 = Math.max(y1, sy)
    }
    return { x0, y0, x1, y1, escala }
  }
  for (let i = 0; i < 8; i += 1) {
    const c = medir()
    // El centro de la ruta en pantalla tiene que caer en el centro del hueco: se mueve el centro del mapa lo que haga falta.
    const sx = (c.x0 + c.x1) / 2 - cajaX
    const sy = (c.y0 + c.y1) / 2 - cajaY
    const v = (-sy * h) / (h * Math.cos(theta) + sy * Math.sin(theta))
    const x = (sx * (h + v * Math.sin(theta))) / h
    cx += x / c.escala
    cy -= v / c.escala
    const ajuste = Math.min(cajaW / Math.max(1, c.x1 - c.x0), cajaH / Math.max(1, c.y1 - c.y0))
    zoom = Math.min(vista.maxZoom, zoom + Math.log2(ajuste))
  }
  const dentro = (c: ReturnType<typeof medir>) =>
    c.x0 >= cajaX - cajaW / 2 - 1 && c.x1 <= cajaX + cajaW / 2 + 1 && c.y0 >= cajaY - cajaH / 2 - 1 && c.y1 <= cajaY + cajaH / 2 + 1
  for (let i = 0; i < 30 && !dentro(medir()); i += 1) zoom -= 0.1
  return { centro: deMercator(cx, cy), zoom }
}


/**
 * 16/12 (el dueño: «volver a mi posición se buguea»): vuelo GUIADO POR FOTOGRAMA. `easeTo` cuenta tiempo real: si el hilo se para (teselas, relieve: 150-480 ms en el
 * banco), la animación se come esa parada y el zoom salta hasta 1,5 niveles en un fotograma. Aquí cada fotograma avanza como mucho `PASO_MAX_MS` y se coloca con
 * `jumpTo` (centro, zoom, rumbo e inclinación a la vez): tras una parada sigue desde donde iba, sin saltos. El centro sigue la ley de MapLibre (el punto se mueve
 * parejo en pantalla aunque cambie el zoom). `seguirA` no hace nada mientras dura; tocar el mapa lo corta. Sin `requestAnimationFrame` (tests) o sin `jumpTo`: `easeTo`.
 */
export const PASO_MAX_MS = 33
let vueloActivo = false
let cancelarVuelo: (() => void) | null = null
type CamaraGuiada = Camara & { jumpTo?: (o: Record<string, unknown>) => unknown; getBearing?: () => number; getPitch?: () => number; getCenter?: () => { lng: number; lat: number }; getCanvas?: () => unknown; stop?: () => unknown }
export function volarPorFotogramas(mapa: CamaraGuiada, destino: { centro: [number, number]; zoom: number; bearing: number; pitch?: number }, duracion: number): boolean {
  if (typeof requestAnimationFrame !== 'function' || !mapa.jumpTo || !mapa.getBearing || !mapa.getPitch || !mapa.getCenter || duracion <= 0) return false
  cancelarVuelo?.()
  mapa.stop?.()
  const c0 = mapa.getCenter()
  const z0 = mapa.getZoom()
  const b0 = mapa.getBearing()
  const p0 = mapa.getPitch()
  const [x0, y0] = aMercator(c0.lng, c0.lat)
  const [x1, y1] = aMercator(destino.centro[0], destino.centro[1])
  const db = ((destino.bearing - b0 + 540) % 360) - 180
  const pitch1 = destino.pitch ?? p0
  const saltar = mapa.jumpTo.bind(mapa)
  let transcurrido = 0
  let ultimo = performance.now()
  let id = 0
  vueloActivo = true
  const fin = () => {
    vueloActivo = false
    cancelarVuelo = null
    cancelAnimationFrame(id)
  }
  cancelarVuelo = fin
  const paso = (ahora: number) => {
    transcurrido += Math.min(PASO_MAX_MS, Math.max(0, ahora - ultimo))
    ultimo = ahora
    const t = Math.min(1, transcurrido / duracion)
    const e = curvaSuave(t)
    const z = z0 + (destino.zoom - z0) * e
    // fracción del recorrido del centro a este zoom (0 si no cambia el zoom: lineal)
    const k = Math.abs(destino.zoom - z0) < 1e-3 ? e : (2 ** -z0 - 2 ** -z) / (2 ** -z0 - 2 ** -destino.zoom)
    const [lon, lat] = deMercator(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k)
    saltar({ center: [lon, lat], zoom: z, bearing: b0 + db * e, pitch: p0 + (pitch1 - p0) * e })
    if (t < 1) id = requestAnimationFrame(paso)
    else fin()
  }
  const alTocar = () => fin()
  const lienzo = mapa.getCanvas?.() as { addEventListener?: (t: string, f: () => void, o?: unknown) => void } | undefined
  lienzo?.addEventListener?.('pointerdown', alTocar, { once: true })
  lienzo?.addEventListener?.('wheel', alTocar, { once: true })
  id = requestAnimationFrame(paso)
  return true
}

/** Cúbica de entrada y salida. */
export function curvaSuave(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}

/** Centrar en `centro` (lon, lat) a `ZOOM_DE_JUEGO` y al norte: en arco, o de golpe si se pide o si el móvil pide menos movimiento. */
export function volarA(
  mapa: Camara,
  centro: [number, number],
  deGolpe = false,
  matchMedia: ConsultaDeMedios = consultaDeLaVentana()
): void {
  if (deGolpe || prefiereMenosMovimiento(matchMedia)) {
    mapa.easeTo({ center: centro, zoom: ZOOM_DE_JUEGO, bearing: 0, duration: 0 })
    return
  }
  mapa.flyTo({
    center: centro,
    zoom: ZOOM_DE_JUEGO,
    bearing: 0,
    curve: 1.2,
    speed: 1.4,
    maxDuration: VUELO_MAX_MS,
  })
}

/**
 * 16/12 (el dueño: «el botón de reubicar tiene que ir mejor; el movimiento del mapa debe ser más realista»): lo que dura un movimiento de cámara según lo
 * que recorre: `px` = distancia en pantalla (px a su zoom más cercano) y `dz` = niveles de zoom que cambia. Crece con el logaritmo de la distancia y con
 * el zoom (nunca un tirón de 0 ms ni un vuelo eterno): 350 ms para un paso corto, ~900 ms para media pantalla, 1,4 s como tope.
 */
export function duracionPorRecorrido(px: number, dz: number): number {
  // 16/12 (el dueño: «volver a mi posición desde la vista de ruta es muy brusco»): 4-5 niveles de zoom en 1,4 s eran un tirón (y cada nivel nuevo trae
  // teselas y relieve que paran el hilo). Los dos primeros niveles cuestan 230 ms cada uno; desde el tercero, 420, y el tope sube hasta 2,2 s.
  const z = Math.abs(dz)
  const ms = 350 + 170 * Math.log2(1 + Math.max(0, px) / 120) + 230 * Math.min(z, 2) + 420 * Math.max(0, z - 2)
  const tope = VUELO_MAX_MS + 800 * Math.min(1, Math.max(0, z - 2) / 2)
  return Math.round(Math.min(tope, Math.max(350, ms)))
}

type CamaraDeCentrado = Camara & Pantalla & { getPitch: () => number; getCanvas: () => { clientWidth: number; clientHeight: number } }

/**
 * 16/12: «centrar en mí» (la diana). Antes: `flyTo` a z17 con `maxDuration` 1,4 s: si el vuelo necesitaba más (200-300 m a z19, que son miles de px), MapLibre
 * SALTABA sin animar; y siempre a z17 aunque jugaras a z19 (zoom que cambia sin sentido). Ahora:
 *  - zoom: el que tenías siguiendo (`zoomPrevio`: lo de antes de soltar el mapa o de ver la ruta); sin él, el de ahora si es de juego (≥ 16) y si no, 17;
 *  - inclinación: la de ahora (no se toca), rumbo al norte (un toque endereza el mapa girado);
 *  - la duración sale de lo que recorre (`duracionPorRecorrido`): un paso corto es un deslizamiento (`easeTo` con curva suave) y uno largo un vuelo en
 *    arco con duración fija (`flyTo` con `duration`, que no salta).
 * Con «reducir movimiento» (o `deGolpe`) salta. Devuelve la duración usada (0 = salto).
 */
export function centrarEnTi(
  mapa: CamaraDeCentrado,
  centro: [number, number],
  opciones: { zoomPrevio?: number | null; deGolpe?: boolean } = {},
  matchMedia: ConsultaDeMedios = consultaDeLaVentana()
): number {
  const zoomAhora = mapa.getZoom()
  const zoom = opciones.zoomPrevio && opciones.zoomPrevio >= 14 ? opciones.zoomPrevio : zoomAhora >= 16 ? zoomAhora : 17
  if (opciones.deGolpe || prefiereMenosMovimiento(matchMedia)) {
    mapa.easeTo({ center: centro, zoom, bearing: 0, duration: 0 })
    return 0
  }
  let px = 0
  if (mapa.project && mapa.getCenter) {
    const a = mapa.project(centro)
    const b = mapa.project(mapa.getCenter())
    // A la escala del zoom más cercano de los dos (lo que se vería recorrer si se mirase de cerca).
    px = Math.hypot(a.x - b.x, a.y - b.y) * 2 ** Math.max(0, Math.max(zoomAhora, zoom) - zoomAhora)
  }
  const duration = duracionPorRecorrido(px, zoom - zoomAhora)
  if (volarPorFotogramas(mapa as unknown as CamaraGuiada, { centro, zoom, bearing: 0 }, duration)) return duration
  if (px > 1800) mapa.flyTo({ center: centro, zoom, bearing: 0, curve: 1.3, duration, easing: curvaSuave })
  else mapa.easeTo({ center: centro, zoom, bearing: 0, duration, easing: curvaSuave })
  return duration
}

/**
 * ¿Monedas (2D) o postes (3D) con esta inclinación? 06/12: el cambio va a MITAD del giro en los dos sentidos. Antes, al
 * pasar a 2D las monedas salían nada más pulsar (con el mapa aún inclinado) y al pasar a 3D los postes a los pocos grados.
 * Ya en 3D con postes, bajan a monedas sólo por debajo de 8°: inclinar con el dedo no hace parpadear el nodo.
 */
export function monedasSegunInclinacion(pitch: number, tresD: boolean, antes: boolean, pitch3D: number): boolean {
  const mitad = pitch3D / 2
  if (!tresD) return pitch < mitad
  return pitch < (antes ? mitad : 8)
}

/**
 * 07/12 (Óscar: «la animación para volver de 3D a 2D va cuando quiere, con 2 dedos»): ¿el gesto de inclinar que acaba de
 * soltarse deja el mapa en 3D (true) o en 2D (false)? Antes: estando en 3D se pasaba a 2D sólo por debajo de 20°, pero las
 * monedas planas ya salen por debajo de 27,5° (`monedasSegunInclinacion`): entre 20° y 27° el mapa se veía en 2D y seguía
 * en «3D» (sin la animación de aplanar), y lo mismo al revés. Ahora, un solo criterio que coincide con lo que se ve:
 * - en 3D: pasa a 2D por debajo de 32°, o si se bajó 12° o más y se soltó por debajo de 42° (el gesto «aplanar»);
 * - en 2D: pasa a 3D por encima de 12°, o si se subió 8° o más (el gesto «inclinar»).
 */
export function modoAlSoltarInclinacion(tresD: boolean, pitchAlEmpezar: number, pitchAlSoltar: number): boolean {
  const cambio = pitchAlSoltar - pitchAlEmpezar
  if (tresD) return !(pitchAlSoltar < 32 || (cambio <= -12 && pitchAlSoltar < 42))
  return pitchAlSoltar > 12 || cambio >= 8
}

/** El zoom al que va el paso 2D/3D en curso, por mapa (ver `inclinar`). */
const zoomDelPaso = new WeakMap<object, number>()

/**
 * Inclinar o aplanar. `conZoom`: sólo cuando lo cambia el jugador (al montar el mapa no se toca el zoom).
 * 06/12: pulsado dos veces seguidas, el segundo paso parte del zoom al que iba el primero, no del de mitad de camino: antes
 * 2D→3D→2D rápido dejaba el mapa un cuarto de punto más lejos cada vez (16 → 15,75 → 15,5…).
 */
export function inclinar(
  mapa: Camara & { isMoving?: () => boolean; getPitch?: () => number; once?: (evento: string, fn: () => void) => unknown },
  pitch: number,
  conZoom: number,
  matchMedia: ConsultaDeMedios = consultaDeLaVentana()
): void {
  const duration = prefiereMenosMovimiento(matchMedia) ? 0 : PASO_2D_3D_MS
  const enCurso = mapa.isMoving?.() ? zoomDelPaso.get(mapa) : undefined
  const destino = conZoom ? (enCurso ?? mapa.getZoom()) + conZoom : enCurso
  // 06/12: ya en esa inclinación (al montar el mapa, que nace inclinado): sin 700 ms de fotogramas que no cambian nada.
  if (destino === undefined && mapa.getPitch && Math.abs(mapa.getPitch() - pitch) < 0.5) return
  mapa.easeTo({ pitch, duration, easing: curvaSuave, ...(destino === undefined ? {} : { zoom: destino }) })
  if (destino === undefined) return
  zoomDelPaso.set(mapa, destino)
  mapa.once?.('moveend', () => {
    if (zoomDelPaso.get(mapa) === destino) zoomDelPaso.delete(mapa)
  })
}

type CamaraDeEncuadre = {
  easeTo: (opciones: Record<string, unknown>) => unknown
  project?: (punto: [number, number]) => { x: number; y: number }
  getCenter?: () => { lng: number; lat: number }
  getZoom: () => number
  getPitch: () => number
  getCanvas: () => { clientWidth: number; clientHeight: number }
  cameraForBounds: (
    caja: [[number, number], [number, number]],
    opciones: Record<string, unknown>
  ) => { center?: unknown; zoom?: number } | undefined
}

/**
 * 06/12: encuadrar unos puntos (lon, lat) con la vista que haya, norte arriba: la ruta entera (botón y fin de ruta), el
 * siguiente nodo al completar uno y un grupo de nodos al tocarlo. Antes sólo el botón usaba `encuadreDeRuta`; los demás,
 * `fitBounds`, que en 3D encuadra como en plano (la ruta apretada en el centro). `margen`: por defecto el hueco libre de
 * `margenesDeRuta`. Devuelve si movió la cámara.
 */
export function encuadrarPuntos(
  mapa: CamaraDeEncuadre,
  puntos: readonly [number, number][],
  opciones: { maxZoom: number; duracion: number; margen?: Margenes; /** 16/12: la duración sale de lo que recorre (`duracionPorRecorrido`) y con curva suave. */ auto?: boolean }
): boolean {
  if (!puntos.length) return false
  const lons = puntos.map((p) => p[0])
  const lats = puntos.map((p) => p[1])
  const { clientWidth: ancho, clientHeight: alto } = mapa.getCanvas()
  const pitch = mapa.getPitch()
  // En 3D por encima de 12° el nodo es un poste: su cartel ocupa sitio por encima del pie.
  const margen = opciones.margen ?? margenesDeRuta(ancho, alto, pitch >= 12)
  const caja: [[number, number], [number, number]] = [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ]
  // El encuadre plano de MapLibre sólo es el punto de partida: con el mapa inclinado, empezar desde el zoom de ahora
  // dejaba puntos detrás de la cámara.
  const plano = mapa.cameraForBounds(caja, { padding: margen, bearing: 0, maxZoom: opciones.maxZoom })
  const c = plano?.center as { lng: number; lat: number } | [number, number] | undefined
  const centro: [number, number] = Array.isArray(c)
    ? [c[0], c[1]]
    : c
      ? [c.lng, c.lat]
      : [(caja[0][0] + caja[1][0]) / 2, (caja[0][1] + caja[1][1]) / 2]
  const e = encuadreDeRuta(puntos, { ancho, alto }, margen, { centro, zoom: plano?.zoom ?? mapa.getZoom() }, { pitch, maxZoom: opciones.maxZoom })
  if (opciones.auto && opciones.duracion > 0 && mapa.project && mapa.getCenter) {
    const a = mapa.project(e.centro)
    const c0 = mapa.getCenter()
    const b = mapa.project([c0.lng, c0.lat])
    const z0 = mapa.getZoom()
    const px = Math.hypot(a.x - b.x, a.y - b.y) * 2 ** Math.max(0, Math.max(z0, e.zoom) - z0)
    const dur = duracionPorRecorrido(px, e.zoom - z0)
    if (volarPorFotogramas(mapa as unknown as CamaraGuiada, { centro: e.centro, zoom: e.zoom, bearing: 0 }, dur)) return true
    mapa.easeTo({ center: e.centro, zoom: e.zoom, bearing: 0, duration: dur, easing: curvaSuave })
    return true
  }
  mapa.easeTo({ center: e.centro, zoom: e.zoom, bearing: 0, duration: opciones.duracion })
  return true
}

/** Zoom más alejado al que se deja llegar al jugador (tope por abajo) y el de antes de conocer la ruta. */
export const ZOOM_MINIMO_SUELO = 8
export const ZOOM_MINIMO_DEFECTO = 10
/**
 * 13/12 (Óscar: «poder alejar hasta ver la ruta ENTERA con margen»): el zoom mínimo del mapa sale de la caja de la ruta: el zoom (512 px de
 * mundo) con que cabe con un 30 % de margen en un lienzo `ancho` x `alto`, menos 1,5 niveles (inclinado 60° la perspectiva enseña menos suelo
 * a lo hondo y girado la caja cabe peor), y entre 8 y 10: una ruta pequeña no baja de 10, una grande no pasa de 8 (sin avalancha de teselas).
 */
export function zoomMinimoParaRuta(puntos: readonly [number, number][], ancho: number, alto: number): number {
  if (!puntos.length || ancho <= 0 || alto <= 0) return ZOOM_MINIMO_DEFECTO
  const xs = puntos.map(([lon]) => (lon + 180) / 360)
  const ys = puntos.map(([, lat]) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2)
  const dx = Math.max(1e-9, (Math.max(...xs) - Math.min(...xs)) * 1.3)
  const dy = Math.max(1e-9, (Math.max(...ys) - Math.min(...ys)) * 1.3)
  const encaja = Math.log2(Math.min(ancho / (dx * 512), alto / (dy * 512)))
  return Math.min(ZOOM_MINIMO_DEFECTO, Math.max(ZOOM_MINIMO_SUELO, Math.round((encaja - 1.5) * 10) / 10))
}
