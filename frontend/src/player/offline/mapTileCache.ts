import type { PlayerStage } from '../../types/player'
import { esErrorDeCuota } from './almacenamiento'
import { CABECERA_DE_CARGA, esperarAQueSePuedaBajar, fetchConLimite, fetchSinParon, noSePuedeBajarAhora } from './peticiones'
import {
  crearControlDeLotes,
  crearDetectorDeLentitud,
  crearMedidorDeVelocidad,
  LOTES_MAXIMO,
  restanteSegunVelocidad,
} from './velocidadDeCarga'
import {
  evaluarMapaPorResumen,
  firmaDePuntos,
  muestraDeTeselas,
  type EvaluacionDeMapa,
} from './revisiones'

// Tiene que ser exactamente el mismo nombre que usa frontend/public/sw.js.
// El service worker borra al activarse cualquier caché 'saga-route-tile-coverage-*'
// que no sea la suya, así que si aquí se guarda en otra, la descarga del mapa
// se pierde en el siguiente arranque y el jugador se queda sin mapa offline
// creyendo que lo tiene.
const TILE_CACHE_NAME = 'saga-route-tile-coverage-v5.55-terrarium'
/** Donde el service worker guarda la red de caminos. Tiene que coincidir con sw.js. */
const ROAD_GRAPH_CACHE = 'saga-road-graph-v2'
/**
 * v3 desde 5.18.1. Cambiar la clave es lo que obliga a rehacer el paquete.
 *
 * La pantalla de carga se salta la descarga si el resumen guardado dice
 * que ya está al 98 %. Al cambiar QUÉ lleva el paquete -en 5.18.0 entraron
 * el relieve a z14-15 y el corredor por el trazado real- el resumen viejo
 * seguía diciendo "completo", la barra pasaba al 100 % al instante y lo
 * nuevo no se bajaba nunca: "descarga súper rápido y en modo avión no hay
 * nada". Con otra clave el resumen viejo no cuenta; lo que ya está en el
 * móvil no se vuelve a pedir, sólo lo que falta.
 */
const TILE_SUMMARY_KEY = 'saga:offline-map-tiles:v3'

// Control sano: bastante mapa, pero sin intentar descargar media provincia en zoom 18.
/**
 * 8000, no 1500. El tope se aplica por ORDEN DE LLEGADA a la lista, y con
 * los niveles de continente, país y región delante, 1500 dejaba fuera
 * justo lo último: el corredor por donde se camina y el detalle de los
 * nodos. La barra llegaba al 100 % "de golpe" -sólo había bajado lo de
 * lejos- y al acercarse al nodo el mapa tenía que cargar de la red.
 * El paquete completo ronda las 4300 teselas; 8000 deja margen para
 * rutas más largas sin volver a recortar en silencio.
 */
// 31/10: +z18 en todo el corredor (antes 8000). 30/11: 16000, con lo que pide el 3D desde el margen (plan 12).
const MAX_TILE_URLS = 16000

/**
 * Los niveles de contexto, de lejos a cerca: zoom, radio máximo en km y
 * presupuesto de teselas (que es lo que fija el lado del cuadrado).
 * Van en una tabla, y no en llamadas sueltas, para que formen parte de la
 * FIRMA del plan (ver abajo).
 */
const NIVELES: Array<[number, number, number, string]> = [
  [3, 3000, 9, 'nivel-continente-z3'],
  [4, 3000, 9, 'nivel-continente-z4'],
  [5, 2000, 25, 'nivel-continente-z5'],
  [6, 1000, 25, 'nivel-pais-z6'],
  [7, 700, 49, 'nivel-pais-z7'],
  /**
   * 5.53: región, comarca y entorno con la mitad de lado (o menos). Eran 922
   * teselas de imagen -un tercio de las ~3000 del paquete- para ver a zoom 8-12
   * hasta 290 km alrededor; un móvil a z11 enseña ~25 km de ancho. Con estos
   * presupuestos se ve sin huecos hasta ~175 km (z9), ~85 km (z10), ~58 km (z11)
   * y ~29 km (z12), y el paquete baja unas 660 teselas menos.
   */
  [8, 400, 25, 'nivel-region-z8'],
  [9, 260, 49, 'nivel-region-z9'],
  // 30/11 (offline total): z10-z12 algo más anchos. Con el mapa inclinado y alejado (z11-z12) el horizonte pedía
  // teselas de estos zooms más allá del cuadrado (tests/js/mapa_offline_total.cjs).
  [10, 180, 121, 'nivel-comarca-z10'],
  [11, 110, 169, 'nivel-comarca-z11'],
  [12, 60, 169, 'nivel-entorno-z12'],
]

/**
 * Relieve LEJANO (z11-z12): hasta dónde alrededor de la ruta, por zoom.
 *
 * Iba en toda la comarca (z11, ±110 km) y todo el entorno (z12, ±60 km): 561
 * teselas de elevación, 41 MB de los ~92 del paquete, para un monte que sólo se
 * ve al desampliar hasta ver media provincia, y que a ese zoom ya salía plano
 * igual (el relieve de z10 hacia abajo no va en el paquete). Medido en el
 * navegador (r14): con la cámara inclinada el horizonte pide z11 hasta ~30 km
 * de la ruta, y z12 no pasa de los 15 km. Con esto el monte del horizonte es el
 * mismo con y sin cobertura, por ~7 MB en vez de 41.
 */
// 30/11: 90 y 60 km (eran 40 y 15): el sombreado (hasta z14) del horizonte inclinado desde z11-z13 llegaba más lejos.
const RELIEVE_LEJANO_KM: Record<number, number> = { 11: 90, 12: 60 }

/**
 * La versión del mapa 3D que preparó el panel (`mapa3d_version` de /api/config).
 *
 * Va en la URL del relieve y de los edificios (`?v=`). El service worker sirve
 * esas teselas primero de su caché, así que sin versión un relieve rehecho en el
 * panel no llegaba nunca a los móviles que ya tenían el viejo. Con ella la URL
 * cambia, la firma del plan cambia y la pantalla de carga vuelve a bajarlo.
 *
 * Se recuerda en el móvil: el mapa se monta después de la carga y, sin cobertura,
 * con la versión de lo que ya está guardado.
 */
const VERSION_MAPA3D_KEY = 'saga:mapa3d-version'
let versionMapa3d = leerVersionMapa3d()

function limpiarVersion(valor: unknown): string {
  const texto = typeof valor === 'string' ? valor.trim() : ''
  return /^[A-Za-z0-9_-]{1,40}$/.test(texto) ? texto : ''
}

function leerVersionMapa3d(): string {
  try {
    return limpiarVersion(window.localStorage.getItem(VERSION_MAPA3D_KEY))
  } catch {
    return ''
  }
}

/**
 * 22/11: la versión del RELIEVE va aparte (`relieve_version` de /api/config). Con Terrarium no cambia nunca, y rehacer
 * los edificios en el panel cambiaba el `?v=` del relieve: cada móvil volvía a bajar ~440 teselas iguales.
 * `null` = un servidor de antes, sin `relieve_version`: el relieve sigue la versión del mapa 3D, como siempre.
 */
const VERSION_RELIEVE_KEY = 'saga:relieve-version'
let versionRelieve: string | null = leerVersionRelieve()
/** 22/11: huella de los datos de las teselas (`teselas_version`): entra en la versión de los lotes. */
let versionTeselas = ''

function leerVersionRelieve(): string | null {
  try {
    const guardada = window.localStorage.getItem(VERSION_RELIEVE_KEY)
    return guardada === null ? null : limpiarVersion(guardada)
  } catch {
    return null
  }
}

/** La fija la pantalla de carga con la configuración (la de ahora, o la guardada sin red). */
export function fijarVersionDelMapa3d(
  version: string | null | undefined,
  otras: { relieve?: string | null; teselas?: string | null } = {}
): void {
  // `undefined` = un servidor de antes de esto: no se toca lo que hubiera.
  if (version === undefined) return
  versionMapa3d = limpiarVersion(version)
  versionRelieve = typeof otras.relieve === 'string' ? limpiarVersion(otras.relieve) : null
  versionTeselas = limpiarVersion(otras.teselas)
  try {
    window.localStorage.setItem(VERSION_MAPA3D_KEY, versionMapa3d)
    if (versionRelieve === null) window.localStorage.removeItem(VERSION_RELIEVE_KEY)
    else window.localStorage.setItem(VERSION_RELIEVE_KEY, versionRelieve)
  } catch {
    // Sin almacén se queda en memoria: vale para esta sesión.
  }
}

/** `?v=…` para los edificios ('' si el mapa 3D nunca se preparó). */
export function sufijoDelMapa3d(): string {
  return versionMapa3d ? `?v=${versionMapa3d}` : ''
}

/** `?v=…` para el relieve: el suyo si el servidor lo manda (con Terrarium, ''), si no el del mapa 3D. */
export function sufijoDelRelieve(): string {
  const version = versionRelieve ?? versionMapa3d
  return version ? `?v=${version}` : ''
}

const REGIONAL_RADIUS_KM = 30 // contexto amplio, zoom bajo
const MISSION_AREA_RADIUS_KM = 10 // zona jugable amplia, zoom medio
const ROUTE_CORRIDOR_KM = 2 // ancho alrededor de la ruta
const NODE_DETAIL_RADIUS_KM = 0.5 // detalle alto alrededor de nodos
/**
 * El zoom más alto que se baja. 27/11: z19, sólo pegado al camino (la z19 nítida que el servidor hace con cuatro de
 * z20). Con «pocos datos» (ahorro de datos del móvil o 2G) es también el `maxzoom` del satélite: nada que no esté bajado.
 */
export const ZOOM_MAXIMO_DESCARGADO = 19
/**
 * 28/11: las teselas son DOBLES (512 px con las cuatro hijas de z+1, ver tileUrl), así que cada zoom lleva el detalle
 * del siguiente. Con el mapa INCLINADO, hasta z18 (detalle de z19, la PNOA: un solo vuelo en todos los zooms, sin
 * costura de color entre la banda cercana y la lejana). Con el mapa PLANO y acercado (desde 18,5), z19: detalle de z20,
 * la ortofoto de Esri, la más nítida. Sin red y sin esa tesela, MapLibre pinta la de abajo que sí está.
 */
export const ZOOM_MAXIMO_INCLINADO = 18
export const ZOOM_MAXIMO_SATELITE = 19
/** 31/10: cuánto puede desviarse alguien de la ruta y seguir con el mapa a z18 (todo el corredor, no sólo los nodos). */
export const MARGEN_A_PIE_KM = 0.5
/**
 * 31/10: el corredor de cada zoom: [zoom, ancho a cada lado en km, paso de muestreo en m, tope de teselas nuevas].
 * 27/11: z19 sólo a 150 m del camino (~1000 teselas y ~20 MB en una ruta de 9 km), en segunda fila (`rangoDeTesela`).
 */
export const CORREDORES: ReadonlyArray<readonly [number, number, number, number]> = [
  [15, 7, 1600, 1500],
  [16, 4, 1100, 3000],
  [17, 2, 850, 4000],
  // 30/11 (offline total): z15 a 7 km (era 5), z16 a 4 (era 3), z17 a 2 (era 1,5) y z18 a MARGEN + 0,8 (era
  // + 0,25). Inclinado y desde el margen, MapLibre pide z18 hasta ~400 m por delante y z17 hasta ~560 (con relieve
  // baja el zoom de lo lejano), más una tesela de holgura: medido con su `coveringTiles` (mapa_offline_total.cjs).
  [18, MARGEN_A_PIE_KM + 0.8, 400, 6000],
  // z19 (el detalle de z20, sólo con el mapa plano y desde z18,5) se queda pegado al camino: fuera de lo bajado el
  // mapa ni lo pide (mapa/teselasDeCerca.ts) y se ve la z18 doble de debajo, con red y sin ella.
  [19, 0.15, 150, 1500],
]

export type OfflineMapTileProgress = {
  label: string
  done: number
  total: number
  detail?: string
  /** 22/12: teselas del plan que ya estaban en el móvil al empezar; `done`/`total` son sólo las que faltaban. */
  yaEstaban?: number
  /** Bytes de teselas bajados en esta vuelta. */
  bytes?: number
  /** Ya está guardado lo imprescindible (corredor y nodos): se puede entrar a jugar (16/10). */
  esencialListo?: boolean
  /** 04/12: bytes por segundo de ahora (por lo RECIBIDO, también dentro de cada lote); `undefined` mientras no se sabe. */
  velocidadBps?: number
  /** 04/12: lo que queda a esa velocidad. */
  restanteMs?: number | null
  /** 04/12: la descarga va tan lenta que merece un aviso. */
  lenta?: boolean
}

/** El avance del mapa en la barra de la pantalla de carga (la forma de `AvanceDeParte` de motorDeCarga). */
export interface AvanceDelMapa {
  hecho: number
  total: number
  detalle: string
  bytes?: number
  esencialListo?: boolean
  velocidadBps?: number
  restanteMs?: number | null
  lenta?: boolean
}

/**
 * 23/11 (el organizador: «llega al 100 y luego sigue cargando cosas»): las fases del mapa en UNA escala fija de 1000, que
 * sólo avanza. Antes sólo las teselas llevaban número: al acabarlas el mapa estaba al 100 % y seguían la red de
 * caminos y las casas; y cada fase sin número la ponía a 0. Teselas 0-850 (por cuenta), red de caminos 850-970 (por
 * MB bajados, acercándose sin llegar: no se sabe cuánto ocupa), casas 970-990. El 100 lo pone quien recibe el final.
 * Los bytes que se enseñan son los de todo el mapa (teselas + red de caminos).
 */
export function crearAvanceDelMapa(): (progreso: OfflineMapTileProgress) => AvanceDelMapa {
  let hecho = 0
  let bytesTeselas = 0
  let bytesCaminos = 0
  return (progreso) => {
    let ahora = 0
    if (progreso.label === 'Mapa offline' && progreso.total > 0) {
      // 22/12: lo ya guardado cuenta como hecho (como la app y la misión, 27/11): al reabrir con un cuarto del mapa bajado la
      // barra salía otra vez del 2 %, como si se hubiera perdido.
      const ya = progreso.yaEstaban ?? 0
      ahora = (850 * (ya + progreso.done)) / (ya + progreso.total)
      bytesTeselas = progreso.bytes ?? bytesTeselas
    } else if (progreso.label === 'Red de caminos') {
      bytesCaminos = progreso.bytes ?? bytesCaminos
      ahora = 850 + 120 * (1 - Math.exp(-bytesCaminos / 8e6))
    } else if (progreso.label === 'Edificios') {
      ahora = 970
    }
    hecho = Math.max(hecho, Math.min(990, Math.round(ahora)))
    return {
      hecho,
      total: 1000,
      detalle: progreso.detail || progreso.label,
      bytes: bytesTeselas + bytesCaminos,
      esencialListo: progreso.esencialListo,
      // Sólo con las teselas (la red de caminos y las casas no tienen una cuenta fiable).
      ...(progreso.label === 'Mapa offline'
        ? { velocidadBps: progreso.velocidadBps, restanteMs: progreso.restanteMs, lenta: progreso.lenta }
        : {}),
    }
  }
}

/** Cómo quedó la red de caminos: guardada, o el servidor no tiene ninguna. */
export type EstadoDelGrafo = 'ok' | 'no_disponible' | 'error'

export type OfflineMapTileSummary = {
  /** Firma del plan con el que se hizo. Si no coincide con la actual, no vale. */
  firma?: string
  /**
   * Firma de la RUTA con la que se hizo: sale de las coordenadas de los nodos
   * (y del trazado). Si se mueve o se añade un nodo cambia, y el mapa guardado
   * deja de valer para la ruta de ahora aunque el plan sea el mismo.
   */
  firma_ruta?: string
  /**
   * Cada tesela del plan está guardada (o el origen no la tiene) y la red de
   * caminos no quedó a medias. Es lo que dice la pantalla de carga: `saved`
   * sólo cuenta, y con el 98 % un hueco en el detalle de un nodo pasaba por bueno.
   */
  completo?: boolean
  /** Teselas del plan que siguen sin guardar tras reintentar. */
  faltan?: number
  /** Teselas del plan que el origen no tiene (404): no se vuelven a pedir. */
  inexistentes?: number
  grafo?: EstadoDelGrafo
  /** Cuándo se miró por última vez si el servidor tenía red de caminos. */
  grafo_comprobado_en?: string
  /** 31/12: cuándo se contaron TODAS las teselas por última vez y estaban (ver `mapaContadoHacePoco`). */
  contado_en?: string
  /** El navegador dijo que no cabía más: la descarga quedó a medias por eso. */
  sin_espacio?: boolean
  cached_at: string
  requested: number
  saved: number
  zooms: number[]
  /**
   * El plan pedia mas teselas de las que caben en el tope y se corto.
   *
   * Importa mucho mas de lo que parece: el detalle de los nodos -zoom 18, lo
   * que se ve plantado en el nodo con el mapa ampliado- se anade el ULTIMO, asi
   * que es lo primero que se pierde. Sin este dato, el panel de "antes de
   * salir" contaba las que pidio -no las que hacian falta- y decia que el mapa
   * estaba listo igual.
   */
  recortado: boolean
  descartadas: number
  detalle_de_nodos: number
  route_points: number
  regional_radius_km: number
  mission_area_radius_km: number
  route_corridor_km: number
  node_detail_radius_km: number
}

type Point = { lat: number; lon: number }

function latLonToTile(lat: number, lon: number, zoom: number) {
  const latRad = (lat * Math.PI) / 180
  const n = 2 ** zoom

  return {
    x: Math.floor(((lon + 180) / 360) * n),
    y: Math.floor(((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n),
  }
}

function tileUrl(zoom: number, x: number, y: number) {
  const n = 2 ** zoom
  const wrappedX = ((x % n) + n) % n
  const clampedY = Math.max(0, Math.min(n - 1, y))
  // 28/11: la tesela DOBLE (512 px con sus cuatro hijas): dos píxeles de foto por píxel de pantalla.
  return `/map-tiles/2x/${zoom}/${wrappedX}/${clampedY}.png`
}

/**
 * La misma tesela, pero de ELEVACIÓN.
 *
 * El relieve usa exactamente el mismo esquema z/x/y que el satélite -las
 * dos son XYZ en Web Mercator de 256 px-, así que una tesela de relieve
 * cubre justo el mismo trozo de terreno que su gemela de satélite. Por eso
 * el plan de abajo no recalcula nada: coge las teselas ya planificadas y
 * añade sus gemelas de relieve.
 */
function demTileUrl(zoom: number, x: number, y: number) {
  const n = 2 ** zoom
  const wrappedX = ((x % n) + n) % n
  const clampedY = Math.min(Math.max(y, 0), n - 1)
  return `/dem-tiles/${zoom}/${wrappedX}/${clampedY}.png${sufijoDelRelieve()}`
}

/**
 * Zooms de relieve que se bajan. Terrarium no pasa de 15, y tampoco hace
 * falta: MapLibre estira la elevación de un zoom bajo cuando te acercas, y
 * el RELIEVE -la forma del monte- no gana nada con más detalle. Bajar
 * hasta 13 cuesta unos pocos megas; hasta 15 serían cientos.
 */
/**
 * Relieve de z11 a z14.
 *
 * Una tesela de elevación pesa 90 KB, tres o cuatro veces una de imagen:
 * es lo que decide el tamaño del paquete. De z11 a z14 cubre la comarca
 * y la zona de misión, que es donde el monte tiene que ser el mismo con
 * o sin cobertura; el mapa 3D no pide más de z14 (ver la fuente de
 * elevación en MapSurfaceGL), así que z15 sobraba. Y por debajo de z11 el
 * desnivel no se lee a ese zoom. Unas 1000 teselas, ~90 MB.
 */
/**
 * 5.53: otra vez hasta z14. 5.52 añadió z15 (~100 teselas más que 5.51.1) para el
 * sombreado fino; el sombreado vuelve a z14 (ver MapSurfaceGL) y el paquete, al tamaño de 5.51.1.
 */
// 31/10: también z8-z10 (región y comarca): por debajo de z11 el mapa no tenía relieve guardado, sin red lo pedía y
// fallaba, y al alejarse el monte se aplanaba de golpe. Con ellos, cualquier hueco de z11-z14 se rellena con el de debajo.
const ZOOMS_RELIEVE = [8, 9, 10, 11, 12, 13, 14]

/**
 * FIRMA DEL PLAN: cambia sola cuando cambia lo que lleva el paquete.
 *
 * El resumen guardado en el móvil dice "completo" y la pantalla de carga
 * se lo cree. Cada vez que se tocó qué lleva el paquete -relieve nuevo,
 * niveles nuevos, tope nuevo- ese resumen viejo seguía diciendo completo,
 * la barra pasaba al 100 % de golpe y lo nuevo no se bajaba: el jugador
 * entraba y el mapa cargaba de la red mientras se movía. Tres veces.
 * Con la firma dentro del resumen, un resumen de otro plan no vale, sin
 * que nadie tenga que acordarse de cambiar una clave.
 */
const FIRMA_DEL_PLAN = JSON.stringify({
  tope: MAX_TILE_URLS,
  relieve: ZOOMS_RELIEVE,
  niveles: NIVELES,
  mision: [MISSION_AREA_RADIUS_KM, ROUTE_CORRIDOR_KM, NODE_DETAIL_RADIUS_KM],
  grafo: 2,
  // 3: zona de misión también a z15-z16 y detalle de nodo a z19. Con
  // teselas de 256 px el mapa pide un nivel MÁS que el zoom que enseña:
  // al desampliar hasta ver todos los nodos (zoom 14) pedía z15 en toda la
  // zona y sólo estaba el corredor; junto a un nodo (zoom 18) pedía z19 y
  // no había nada. "El mapa aún tiene que cargar".
  // 4: la red de caminos entra en el paquete (ver descargarRedDeCaminos).
  // Sin subir esto, quien ya tenía el mapa se saltaba la pantalla de carga
  // y la red se bajaba mientras jugaba: la guía tardaba un minuto.
  // 5: relieve z12 de la zona de misión. La FORMA del terreno usa sólo
  // hasta z12 (ver la fuente de relieve en MapSurfaceGL) y el paquete casi
  // no lo traía (3 teselas): sin cobertura, el monte de cerca salía plano.
  // 6: satélite PNOA del IGN (otra caché, ver TILE_CACHE_NAME), relieve del
  // MDT05 (hasta z14, como siempre) y los edificios del Catastro.
  // 7 (5.54): el satélite vuelve a Esri, como en 5.51.1 (otra caché otra vez:
  // la PNOA guardada se veía borrosa en el iPhone y, si no, seguiría saliendo).
  // 9 (31/10): z18 en todo el corredor, sin z19 (el mapa amplía z18) y corredores con más presupuesto.
  // 10 (27/11): z19 nítida pegada al camino.
  // 11 (28/11): teselas dobles (`/map-tiles/2x/`) y PNOA hasta z19.
  // 12 (30/11): todo lo que el mapa pide en la ruta y su margen, en 2D y 3D (tests/js/mapa_offline_total.cjs). Lo de
  // antes no se tira: sólo se baja lo que falta.
  plan: 12,
  corredores: CORREDORES,
  edificios: 1,
  // 7: relieve lejano (z11-z12) sólo a RELIEVE_LEJANO_KM de la ruta.
  relieveLejano: RELIEVE_LEJANO_KM,
})

/** La firma del plan MÁS la versión del mapa 3D: rehacerlo en el panel la cambia. */
function firmaDelPlan(): string {
  return versionMapa3d ? `${FIRMA_DEL_PLAN}|mapa3d:${versionMapa3d}` : FIRMA_DEL_PLAN
}

function metersPerTile(lat: number, zoom: number) {
  return ((156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom) * 256
}

function getDistanceMeters(a: Point, b: Point) {
  const radius = 6371000
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLon = ((b.lon - a.lon) * Math.PI) / 180
  const lat1 = (a.lat * Math.PI) / 180
  const lat2 = (b.lat * Math.PI) / 180

  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2

  return 2 * radius * Math.asin(Math.sqrt(h))
}

/**
 * Los puntos del trazado real de un nodo (`route_track`), si los tiene.
 *
 * Admite los dos formatos que guarda administración: pares `[lat, lon]`
 * y objetos `{lat, lon|lng}`. Devuelve vacío si no hay trazado.
 */
function puntosDelTrack(stage: PlayerStage): Point[] {
  const bruto = (stage as { route_track?: unknown }).route_track
  if (!Array.isArray(bruto)) return []
  const puntos: Point[] = []
  for (const entrada of bruto) {
    if (Array.isArray(entrada) && entrada.length >= 2) {
      const lat = Number(entrada[0])
      const lon = Number(entrada[1])
      if (Number.isFinite(lat) && Number.isFinite(lon)) puntos.push({ lat, lon })
      continue
    }
    if (entrada && typeof entrada === 'object') {
      const o = entrada as { lat?: unknown; lon?: unknown; lng?: unknown }
      const lat = Number(o.lat)
      const lon = Number(o.lon ?? o.lng)
      if (Number.isFinite(lat) && Number.isFinite(lon)) puntos.push({ lat, lon })
    }
  }
  return puntos
}

/**
 * Nodos MÁS el trazado real entre ellos.
 *
 * El corredor de teselas se traza alrededor de estos puntos. Con sólo
 * los nodos, el corredor iba en línea recta de uno a otro, y la ruta de
 * verdad -que da rodeos por caminos- se salía de él: al llegar a esos
 * tramos sin cobertura, el mapa se quedaba en blanco. Con los puntos del
 * trazado, el corredor sigue por donde se camina.
 *
 * Se muestrea cada pocos metros para no disparar el cálculo: el corredor
 * ya tiene dos kilómetros de ancho, no hace falta cada paso.
 */
function uniqueStagePoints(stages: PlayerStage[]) {
  const seen = new Set<string>()
  const points: Point[] = []
  const anadir = (lat: number, lon: number) => {
    const key = `${lat.toFixed(4)}:${lon.toFixed(4)}`
    if (seen.has(key)) return
    seen.add(key)
    points.push({ lat, lon })
  }

  for (const stage of stages || []) {
    if (typeof stage.lat !== 'number' || typeof stage.lon !== 'number') continue
    anadir(stage.lat, stage.lon)
    const track = puntosDelTrack(stage)
    const paso = Math.max(1, Math.floor(track.length / 40))
    for (let i = 0; i < track.length; i += paso) anadir(track[i].lat, track[i].lon)
  }

  return points
}

function routeCenter(points: Point[]): Point | null {
  if (points.length === 0) return null

  return {
    lat: points.reduce((sum, point) => sum + point.lat, 0) / points.length,
    lon: points.reduce((sum, point) => sum + point.lon, 0) / points.length,
  }
}

/**
 * Cuantas teselas se han quedado fuera del tope, y de que capa.
 *
 * Antes esto se descartaba en silencio. Como el detalle de los nodos se anade
 * el ultimo, es lo primero que se pierde, y el jugador se enteraba en el monte.
 */
let descartadasEnEstaVuelta = 0

function addTile(urls: Map<string, string>, zoom: number, x: number, y: number, priority: string) {
  if (urls.size >= MAX_TILE_URLS) {
    descartadasEnEstaVuelta += 1
    return
  }
  const url = tileUrl(zoom, x, y)
  if (!urls.has(url)) urls.set(url, priority)
}

function addSquareAroundPointWithBudget(
  urls: Map<string, string>,
  point: Point,
  zoom: number,
  radiusKm: number,
  maxTilesForZoom: number,
  priority: string
) {
  const center = latLonToTile(point.lat, point.lon, zoom)
  const tileMeters = Math.max(80, metersPerTile(point.lat, zoom))
  let radiusTiles = Math.max(0, Math.ceil((radiusKm * 1000) / tileMeters))

  while ((radiusTiles * 2 + 1) ** 2 > maxTilesForZoom && radiusTiles > 0) {
    radiusTiles -= 1
  }

  for (let dx = -radiusTiles; dx <= radiusTiles; dx += 1) {
    for (let dy = -radiusTiles; dy <= radiusTiles; dy += 1) {
      addTile(urls, zoom, center.x + dx, center.y + dy, priority)
    }
  }
}

function addBBoxTilesWithBudget(
  urls: Map<string, string>,
  points: Point[],
  zoom: number,
  paddingKm: number,
  maxTilesForZoom: number,
  priority: string
) {
  if (points.length === 0) return

  const avgLat = points.reduce((sum, point) => sum + point.lat, 0) / points.length
  let paddingMeters = paddingKm * 1000

  while (paddingMeters >= 500) {
    const latPad = paddingMeters / 111320
    const lonPad = paddingMeters / (111320 * Math.max(0.25, Math.cos((avgLat * Math.PI) / 180)))

    const minLat = Math.min(...points.map((point) => point.lat)) - latPad
    const maxLat = Math.max(...points.map((point) => point.lat)) + latPad
    const minLon = Math.min(...points.map((point) => point.lon)) - lonPad
    const maxLon = Math.max(...points.map((point) => point.lon)) + lonPad

    const nw = latLonToTile(maxLat, minLon, zoom)
    const se = latLonToTile(minLat, maxLon, zoom)

    const minX = Math.min(nw.x, se.x)
    const maxX = Math.max(nw.x, se.x)
    const minY = Math.min(nw.y, se.y)
    const maxY = Math.max(nw.y, se.y)

    const count = (maxX - minX + 1) * (maxY - minY + 1)

    if (count <= maxTilesForZoom) {
      for (let x = minX; x <= maxX; x += 1) {
        for (let y = minY; y <= maxY; y += 1) {
          addTile(urls, zoom, x, y, priority)
        }
      }
      return
    }

    paddingMeters *= 0.72
  }
}

/** 31/12: cuándo se vio por última vez en la caché que el mapa estaba (`comprobarMapaGuardado`). */
let mapaVistoEn = 0

/** 31/10: cuántas teselas del plan de esta ruta NO están en el móvil (sin contar las que el origen no tiene). */
export async function teselasQueFaltan(
  stages: PlayerStage[],
  opciones: { muestra?: boolean } = {}
): Promise<{ total: number; faltan: number }> {
  const plan = planificarTeselas(stages)
  if (typeof caches === 'undefined') return { total: plan.urls.length, faltan: plan.urls.length }
  const inexistentes = leerInexistentes()
  let urls = plan.urls.filter((u) => !inexistentes.has(u))
  // 01/11: si la carga de AHORA acaba de contarlas todas (resumen completo de este plan y esta ruta), basta una
  // muestra de 200 repartidas: contar las ~3500 otra vez con el mapa pintándose tardaba ~20 s.
  const resumen = getOfflineMapTileSummary()
  if (
    opciones.muestra &&
    resumen?.firma === firmaDelPlan() &&
    evaluarMapaPorResumen({ resumen, firmaRutaActual: plan.firmaRuta }).estado === 'ok'
  ) {
    // 31/12 (cargas): al abrir con todo bajado, la carga lo acaba de mirar: no se le vuelve a preguntar a la caché con el mapa montándose.
    if (Math.abs(Date.now() - mapaVistoEn) < 2 * 60_000) return { total: plan.urls.length, faltan: 0 }
    urls = muestraDeTeselas(urls, 200)
  }
  const guardadas = await urlsYaGuardadas(await caches.open(TILE_CACHE_NAME), urls)
  return { total: plan.urls.length, faltan: urls.filter((u) => !guardadas.has(u)).length }
}

/** Las teselas (x/y) de un zoom que tocan la caja de los puntos más `km` de margen. */
export function cajaDeTeselas(points: Point[], zoom: number, km: number) {
  const latMin = Math.min(...points.map((p) => p.lat))
  const latMax = Math.max(...points.map((p) => p.lat))
  const lonMin = Math.min(...points.map((p) => p.lon))
  const lonMax = Math.max(...points.map((p) => p.lon))
  const latPad = (km * 1000) / 111320
  const lonPad =
    (km * 1000) / (111320 * Math.max(0.25, Math.cos((((latMin + latMax) / 2) * Math.PI) / 180)))
  const nw = latLonToTile(latMax + latPad, lonMin - lonPad, zoom)
  const se = latLonToTile(latMin - latPad, lonMax + lonPad, zoom)
  return { minX: nw.x, maxX: se.x, minY: nw.y, maxY: se.y }
}

function routeSamples(points: Point[], stepMeters: number) {
  if (points.length <= 1) return points

  const samples: Point[] = [points[0]]

  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]
    const b = points[i + 1]
    const distance = getDistanceMeters(a, b)
    const steps = Math.max(1, Math.ceil(distance / stepMeters))

    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps
      samples.push({
        lat: a.lat + (b.lat - a.lat) * t,
        lon: a.lon + (b.lon - a.lon) * t,
      })
    }
  }

  return samples
}

function addRouteCorridor(
  urls: Map<string, string>,
  points: Point[],
  zoom: number,
  corridorKm: number,
  sampleStepMeters: number,
  maxNewTiles: number,
  priority: string,
  ladoMaximo = 7
) {
  const before = urls.size

  for (const point of routeSamples(points, sampleStepMeters)) {
    if (urls.size - before >= maxNewTiles) return

    const tileMeters = Math.max(80, metersPerTile(point.lat, zoom))
    let radiusTiles = Math.max(0, Math.ceil((corridorKm * 1000) / tileMeters))

    while (radiusTiles * 2 + 1 > ladoMaximo && radiusTiles > 1) {
      radiusTiles -= 1
    }

    const center = latLonToTile(point.lat, point.lon, zoom)

    for (let dx = -radiusTiles; dx <= radiusTiles; dx += 1) {
      for (let dy = -radiusTiles; dy <= radiusTiles; dy += 1) {
        if (urls.size - before >= maxNewTiles) return
        // 30/11: un círculo alrededor de cada muestra, no un cuadrado: las esquinas del cuadrado (a √2 veces el ancho)
        // no las pide el mapa desde la ruta ni su margen (tests/js/mapa_offline_total.cjs) y eran ~1 de cada 6 teselas.
        if (dx * dx + dy * dy <= (radiusTiles + 1) * (radiusTiles + 1)) addTile(urls, zoom, center.x + dx, center.y + dy, priority)
      }
    }
  }
}

/**
 * 02/12 (descarga): la comprobación («¿qué falta?») y la descarga que viene detrás contaban las mismas ~8000 teselas con
 * las mismas consultas, una tras otra (2,5 s cada vez en un PC; más en un móvil). La cuenta de la comprobación se
 * recuerda unos minutos y la descarga la reutiliza si el plan es el mismo, tesela por tesela.
 */
const CUENTA_VALE_MS = 5 * 60 * 1000
let cuentaReciente: { urls: string[]; guardadas: Set<string>; en: number } | null = null

function recordarCuenta(urls: string[], guardadas: Set<string>): void {
  cuentaReciente = { urls, guardadas, en: Date.now() }
}

function cuentaRecordada(urls: string[]): Set<string> | null {
  const c = cuentaReciente
  if (!c || Date.now() - c.en > CUENTA_VALE_MS || c.urls.length !== urls.length) return null
  for (let i = 0; i < urls.length; i += 1) if (c.urls[i] !== urls[i]) return null
  return c.guardadas
}

/**
 * Cuáles de estas teselas están ya guardadas.
 *
 * 31/10: era `cache.keys()` (la lista entera de una vez). Con ~3300 teselas medido en Chromium: 116 s de
 * `keys()` frente a 1,4 s de consultas en paralelo. Era la pantalla de carga parada en «Comprobando el mapa
 * guardado» y el resumen final sin acabar nunca. Va en tandas para no abrir miles de consultas a la vez.
 */
async function urlsYaGuardadas(cache: Cache, urls: string[], despacio = false): Promise<Set<string>> {
  const guardadas = new Set<string>()
  // 31/12: `despacio`, jugando: tandas cortas con un respiro, que el mapa y los personajes también leen del disco.
  const cuantas = despacio ? 60 : 500
  try {
    for (let i = 0; i < urls.length; i += cuantas) {
      if (despacio && i) await esperar(60)
      const tanda = urls.slice(i, i + cuantas)
      // Con la query: el relieve lleva su versión (`?v=`) y uno de otra versión no vale.
      const hay = await Promise.all(
        tanda.map((url) => cache.match(url, { ignoreVary: true }).then(Boolean, () => false))
      )
      tanda.forEach((url, k) => {
        if (hay[k]) guardadas.add(url)
      })
    }
  } catch {
    // Sin caché que leer: no hay nada guardado.
  }
  return guardadas
}

/* ------------------------------------------------------------------ *
 * Teselas que el origen no tiene
 * ------------------------------------------------------------------ */

/**
 * Teselas que el origen NO tiene (404). Se apuntan para no pedirlas otra vez y
 * para no dar el mapa por incompleto eternamente: sin esto, un hueco que nunca se
 * va a llenar hacía saltar la pantalla de carga en cada arranque.
 */
const INEXISTENTES_KEY = 'saga:offline-map-tiles:inexistentes'
const MAX_INEXISTENTES = 1500

function leerInexistentes(): Set<string> {
  try {
    const bruto = window.localStorage.getItem(INEXISTENTES_KEY)
    const lista = bruto ? (JSON.parse(bruto) as unknown) : []
    return new Set(Array.isArray(lista) ? lista.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

function guardarInexistentes(conjunto: Set<string>): void {
  try {
    window.localStorage.setItem(
      INEXISTENTES_KEY,
      JSON.stringify(Array.from(conjunto).slice(-MAX_INEXISTENTES))
    )
  } catch {
    // Sin sitio se vuelven a pedir: molesta, no rompe nada.
  }
}

/* ------------------------------------------------------------------ *
 * Qué respuesta es una tesela de verdad
 * ------------------------------------------------------------------ */

/**
 * ¿Esta respuesta es una tesela guardable?
 *
 * Se guardaba lo que fuera: la descarga pedía con `no-cors`, una respuesta opaca
 * no dice su estado, y un 429 o un 502 del proxy quedaban como tesela buena para
 * siempre. Ahora tiene que ser un éxito, ser una imagen y traer bytes: si no, es
 * un hueco que se reintenta.
 */
export function respuestaDeTeselaValida(args: {
  ok: boolean
  status?: number
  tipo: string | null | undefined
  bytes?: number
}): boolean {
  if (!args.ok) return false
  if (args.status !== undefined && (args.status < 200 || args.status > 299)) return false
  if (args.bytes !== undefined && args.bytes <= 0) return false
  const tipo = String(args.tipo || '').toLowerCase()
  // Sin cabecera de tipo no se guarda a ciegas: el proxy siempre la manda. Una
  // imagen, o un binario sin más (algunos orígenes lo declaran así): nunca HTML
  // ni texto, que es lo que llega en una página de error.
  return tipo.startsWith('image/') || tipo.includes('octet-stream')
}

export interface ResultadoDeTeselas {
  /** Teselas que se guardaron en esta vuelta. */
  guardadasAhora: number
  /** Teselas del plan que quedaron en la caché (ya estaban o se guardaron). */
  enCache: number
  /** Las que siguen sin estar tras reintentar. */
  faltan: string[]
  /** Las del plan que el origen no tiene. */
  inexistentes: number
  /** El navegador dijo que no cabe más. */
  sinEspacio: boolean
}

interface OpcionesDeDescarga {
  cancelado?: () => boolean
  /** Las teselas imprescindibles (van las primeras de la lista): al tenerlas, `esencialListo`. */
  esenciales?: ReadonlySet<string>
  /** 06/11: la versión de los lotes (plan + ruta + mapa 3D): va en la URL del GET cacheable (ver `versionDeLotes`). */
  versionLotes?: string
}

/**
 * 06/11: la versión de los lotes de teselas para la URL. Todos los móviles de una misión piden los mismos lotes en el
 * mismo orden; con esta versión en la URL, Cloudflare puede guardar cada lote y servirlo a partir del segundo móvil
 * (en el punto de encuentro, 15 a la vez saturaban la subida del servidor). Cambia si cambia el plan, la ruta o el mapa 3D.
 * 22/11: y la caché de teselas del móvil (TILE_CACHE_NAME, que se cambia al cambiar de satélite o relieve) y los datos
 * de las teselas del servidor (`teselas_version`): si no, Cloudflare seguiría sirviendo lotes con los bytes de antes.
 */
export function versionDeLotes(firmaRuta: string): string {
  const texto = `${firmaDelPlan()}|${firmaRuta}|${TILE_CACHE_NAME}|${versionTeselas}`
  let h = 0x811c9dc5
  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `p${h.toString(36)}`
}

/** Teselas por lote (5.53.1: 30, no 120, para que el porcentaje avance). */
export const TESELAS_POR_LOTE = 30

/**
 * 22/11: la URL GET de un lote. La usan el móvil y «Precalentar mapa» del panel: Cloudflare guarda por URL, así que
 * tiene que salir idéntica byte a byte (rutas, orden, `t=` y `f=`). No duplicarla en otro sitio.
 * 22/12: `f=avif`: el relieve en WebP y la foto aérea en AVIF, la mitad de bytes. Con un móvil que no sabe leerlo
 * (`leeAvif`), `f=webp`: sólo el relieve, la foto en JPEG.
 */
export function urlDeLote(version: string, lista: string[], avif = true): string {
  return `/api/teselas/lote/${version}?t=${encodeURIComponent(lista.join(','))}&f=${avif ? 'avif' : 'webp'}`
}

/** Un AVIF de 2×2, para `leeAvif`. */
const AVIF_DE_PRUEBA =
  'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAJAAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAgAAAAIAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAALG1kYXQSAAoIGAA2iAhoNCAyFhlHh4Yhh5555oAAAJBAyRxhZQaoi7I='

let avifLeido: Promise<boolean> | null = null
/**
 * 22/12: ¿sabe este móvil pintar AVIF en el mapa? Se prueba igual que lo hace MapLibre (los bytes como `image/png`, con
 * `createImageBitmap`): iOS 16.4 y Android de 2021 para arriba. Lo guardado aquí tiene que verse sin red: ante la duda, no.
 */
export function leeAvif(): Promise<boolean> {
  avifLeido ??= (async () => {
    try {
      const bytes = Uint8Array.from(atob(AVIF_DE_PRUEBA), (c) => c.charCodeAt(0))
      const imagen = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const bien = imagen.width === 2 && imagen.height === 2
      imagen.close()
      return bien
    } catch {
      return false
    }
  })()
  return avifLeido
}

/** Parte la lista de teselas en lotes, en su orden. */
export function lotesDeTeselas(urls: string[]): string[][] {
  const lotes: string[][] = []
  for (let i = 0; i < urls.length; i += TESELAS_POR_LOTE) lotes.push(urls.slice(i, i + TESELAS_POR_LOTE))
  return lotes
}

/**
 * 02/12 (descarga, reanudación): los lotes del plan ENTERO (los mismos, tesela por tesela, que pide cualquier móvil y que
 * Cloudflare ya tiene guardados) recortados a lo que falta. Antes se partía en lotes de 30 la lista de lo que faltaba: tras
 * una carga a medias (o una tesela más o menos guardada) los lotes se corrían y NINGUNO coincidía con los de Cloudflare:
 * todos al servidor de origen. Así, un lote al que no le falta nada se salta, uno al que le falta todo sale con su
 * dirección de siempre, y sólo los que quedaron a medias salen más pequeños.
 */
export function lotesQueFaltan(urls: string[], faltan: ReadonlySet<string>): string[][] {
  const lotes: string[][] = []
  for (let i = 0; i < urls.length; i += TESELAS_POR_LOTE) {
    const lote = urls.slice(i, i + TESELAS_POR_LOTE).filter((url) => faltan.has(url))
    if (lote.length) lotes.push(lote)
  }
  return lotes
}

/**
 * 22/11: los lotes, en orden, que pide un móvil que llega SIN nada guardado (el punto de encuentro): con nada en la
 * caché, `fetchAndCacheUrls` parte el plan entero tal cual. Lo usa «Precalentar mapa para la partida» del panel.
 * Antes de llamarla hay que fijar la versión del mapa 3D (`fijarVersionDelMapa3d`): va en las URL y en la versión.
 */
export function urlsDeLotesDelPlan(stages: PlayerStage[]): string[] {
  const plan = planificarTeselas(stages)
  const version = versionDeLotes(plan.firmaRuta)
  return lotesDeTeselas(plan.urls).map((lista) => urlDeLote(version, lista))
}

const esperar = (ms: number) => new Promise<void>((resolver) => window.setTimeout(resolver, ms))

/** 23/11: lo que se espera al primer byte de un lote o tesela (cola del navegador + el servidor preparándolo). */
const ESPERA_AL_PRIMER_BYTE_MS = 120000

/**
 * 23/11: el seguro de un lote que sigue llegando pero no acaba nunca (el aborto de verdad es por parón, 20 s sin
 * bytes): 15 s por tesela, 5 min como poco. A 400 kbit/s entre cuatro, un lote de relieve de 3 MB tarda ~4 min.
 */
export function tiempoTopeDelLote(teselas: number): number {
  return Math.max(300000, teselas * 15000)
}

/**
 * Cuánto se espera a las CABECERAS de un lote (23/11: el cuerpo ya no tiene límite fijo, ver `fetchSinParon`):
 * 0,75 s por tesela, entre 30 s y 2 min (120 teselas → 90 s).
 *
 * Eran 30 s fijos. Con la caché del servidor fría el IGN tarda ~3,7 s por tesela y un
 * lote de 120 tardaba casi un minuto: se daba por fallido, y sus 120 teselas se
 * volvían a pedir de una en una. En el iPhone de prueba, unas 1.800 sueltas.
 */
export function tiempoMaximoDelLote(teselas: number): number {
  return Math.min(120000, Math.max(30000, Math.round(teselas * 750)))
}

/** Una tesela dentro del cuerpo de un lote: dónde empiezan sus bytes y cuántos son. */
export interface TeselaDelLote {
  ruta: string
  tipo: string
  inicio: number
  largo: number
}

/**
 * Las teselas con datos de un lote (`/api/teselas/lote`), o `null` si el lote no es el de esta lista.
 *
 * Formato: b"SAGT", u32 número de teselas, y por cada una u16 + ruta, u16 + tipo, u32 + datos (little-endian).
 * 22/11 (auditoría de los lotes):
 * - Una entrada por cada ruta pedida, o el lote no es el de esta lista (otra versión, un proxy): `null`.
 * - Cada largo se comprueba contra lo que de verdad llegó: con el cuerpo cortado se para ahí y lo que falta queda
 *   como hueco. Nunca sale una tesela a medias.
 * - Sólo salen rutas pedidas: una de más no entra en la caché con la clave que traiga.
 */
export function teselasDelLote(buffer: ArrayBuffer, lista: readonly string[]): TeselaDelLote[] | null {
  const total = buffer.byteLength
  const texto = new TextDecoder()
  if (total < 8 || texto.decode(new Uint8Array(buffer, 0, 4)) !== 'SAGT') return null
  const vista = new DataView(buffer)
  if (vista.getUint32(4, true) !== lista.length) return null

  const pedidas = new Set(lista)
  const salida: TeselaDelLote[] = []
  let o = 8
  for (let n = 0; n < lista.length; n += 1) {
    if (o + 2 > total) break
    const largoRuta = vista.getUint16(o, true)
    if (o + 2 + largoRuta + 2 > total) break
    const ruta = texto.decode(new Uint8Array(buffer, o + 2, largoRuta))
    o += 2 + largoRuta
    const largoTipo = vista.getUint16(o, true)
    if (o + 2 + largoTipo + 4 > total) break
    const tipo = texto.decode(new Uint8Array(buffer, o + 2, largoTipo))
    o += 2 + largoTipo
    const largo = vista.getUint32(o, true)
    o += 4
    if (o + largo > total) break
    if (largo > 0 && pedidas.has(ruta)) salida.push({ ruta, tipo, inicio: o, largo })
    o += largo
  }
  return salida
}

/**
 * Baja las teselas que faltan, las comprueba y reintenta los huecos.
 *
 * Tres vueltas como mucho: en lote la primera, de una en una la segunda (ahí se
 * ve el estado de cada una, y un 404 se apunta como «no existe»), y una tercera
 * tras una pausa para los fallos pasajeros. Lo que aun así falte se devuelve.
 */
async function fetchAndCacheUrls(
  urls: string[],
  onProgress?: (progress: OfflineMapTileProgress) => void,
  opciones: OpcionesDeDescarga = {}
): Promise<ResultadoDeTeselas> {
  if (!('caches' in window)) {
    return { guardadasAhora: 0, enCache: 0, faltan: urls, inexistentes: 0, sinEspacio: false }
  }

  const cache = await caches.open(TILE_CACHE_NAME)
  const inexistentes = leerInexistentes()
  const cancelado = opciones.cancelado ?? (() => false)

  /**
   * Lo que ya está en el móvil no se vuelve a pedir.
   *
   * Esta función pedía las mil quinientas teselas en cada arranque. No llegaban
   * a la red -el service worker las sirve de su caché-, pero el juego no se
   * abría hasta que terminaban: medido en producción con todo ya guardado, 22
   * segundos de pantalla de carga cada vez que se abre la aplicación.
   */
  const guardadas = cuentaRecordada(urls) ?? (await urlsYaGuardadas(cache, urls))

  /**
   * La comprobación se ENSEÑA, tesela a tesela.
   *
   * Con el paquete ya completo, la barra pasaba unos segundos "calculando"
   * y saltaba de 0 a 100 de golpe: parecía que no se cargaba nada, o que
   * se cargaba mal. Lo que pasa de verdad es que las cuatro mil teselas ya
   * están en el móvil y sólo hay que comprobarlo; ahora esa comprobación
   * avanza en la barra con la cuenta real, cediendo el hilo cada bloque para
   * que la barra se pinte. Lo que falte se baja después, con su propia barra.
   */
  let faltan: string[] = []
  let inexistentesEnElPlan = 0
  const bloque = 150
  for (let i = 0; i < urls.length; i += bloque) {
    for (const url of urls.slice(i, i + bloque)) {
      if (guardadas.has(url)) continue
      if (inexistentes.has(url)) {
        inexistentesEnElPlan += 1
        continue
      }
      faltan.push(url)
    }
    const hechas = Math.min(urls.length, i + bloque)
    onProgress?.({
      label: 'Comprobando el mapa guardado',
      done: hechas,
      total: urls.length || 1,
      detail: `${hechas.toLocaleString('es')} de ${urls.length.toLocaleString('es')} teselas en el móvil`,
    })
    await esperar(0)
  }

  const yaEstaban = urls.length - faltan.length - inexistentesEnElPlan

  if (!faltan.length) {
    onProgress?.({
      label: 'Mapa listo',
      done: urls.length,
      total: urls.length || 1,
      detail: `Las ${yaEstaban.toLocaleString('es')} teselas ya están en este teléfono`,
      // 24/12: sin esto, con las teselas enteras y sólo la red de caminos fallando, no se entraba sola nunca.
      esencialListo: true,
    })
    return {
      guardadasAhora: 0,
      enCache: yaEstaban,
      faltan: [],
      inexistentes: inexistentesEnElPlan,
      sinEspacio: false,
    }
  }

  const faltanIniciales = faltan
  const totalPorBajar = faltan.length
  // Las esenciales que faltan van al principio de `faltan` y los lotes salen en orden: con ellas resueltas
  // (o casi: cuatro lotes a la vez) lo de la ruta ya está en el móvil.
  const esencialesQueFaltan = opciones.esenciales ? faltan.filter((u) => opciones.esenciales?.has(u)).length : -1
  let resueltas = 0
  let procesadas = 0
  let sinEspacio = false
  const guardadasAhora = new Set<string>()
  const nuevasInexistentes: string[] = []
  let bytes = 0

  /**
   * 04/12 (incidente 6.12.23): la cuenta avanza POR BYTES RECIBIDOS, también dentro de cada lote. Con Cloudflare frío cada
   * lote tardaba ~16 s en llegar entero y el porcentaje, que sólo subía al cerrar uno, parecía parado; ahora cada trozo
   * que llega cuenta como la parte proporcional de sus teselas (hasta que están guardadas; al guardarlas cuentan
   * enteras, sin sumarse dos veces). Con la velocidad de ahora, el tiempo que queda y el aviso de «va lenta».
   */
  const activos = new Set<{ n: number; recibido: number; guardadas: number }>()
  let recibidoTotal = 0
  const medidor = crearMedidorDeVelocidad()
  const detector = crearDetectorDeLentitud()
  const control = crearControlDeLotes(4)
  // Lo que pesa una tesela, lo que se vio en los lotes ya cerrados (70 KB hasta entonces): sólo cambia al cerrar un lote.
  let bytesPorTeselaVisto = 70_000
  let teselasVistas = 0
  let bytesVistos = 0
  const bytesPorTesela = () => bytesPorTeselaVisto
  const enVuelo = () => {
    const porTesela = bytesPorTesela()
    let total = 0
    for (const a of activos) total += Math.max(0, Math.min(1, a.recibido / (a.n * porTesela)) * a.n - a.guardadas)
    return total
  }
  const avisar = () => {
    const ahora = Date.now()
    const hecho = Math.min(resueltas + enVuelo(), totalPorBajar)
    const bps = medidor.bps(ahora)
    const restanteMs = restanteSegunVelocidad(Math.max(0, totalPorBajar - hecho) * bytesPorTesela(), bps)
    onProgress?.({
      label: 'Mapa offline',
      done: hecho,
      total: totalPorBajar,
      yaEstaban,
      bytes: Math.max(bytes, recibidoTotal),
      detail: `${Math.min(resueltas, totalPorBajar).toLocaleString('es')} de ${totalPorBajar.toLocaleString('es')} teselas`,
      esencialListo: esencialesQueFaltan >= 0 && resueltas >= esencialesQueFaltan,
      velocidadBps: bps ?? undefined,
      restanteMs,
      lenta: detector(bps, restanteMs, ahora),
    })
  }
  let ultimoAviso = 0
  let ultimaMuestra = 0
  const alRecibir = (activo: { recibido: number }) => (n: number) => {
    activo.recibido += n
    recibidoTotal += n
    const ahora = Date.now()
    if (ahora - ultimaMuestra >= 200) {
      ultimaMuestra = ahora
      medidor.registrar(recibidoTotal, ahora)
    }
    if (ahora - ultimoAviso >= 250) {
      ultimoAviso = ahora
      avisar()
    }
  }

  onProgress?.({
    label: 'Mapa offline',
    done: 0,
    total: totalPorBajar,
    yaEstaban,
    detail: `Descargando ${totalPorBajar} teselas`,
    esencialListo: esencialesQueFaltan === 0,
  })

  /** Guarda una tesela ya comprobada. `false` si no cupo. */
  async function guardar(url: string, respuesta: Response): Promise<boolean> {
    try {
      await cache.put(new Request(url), respuesta)
      guardadasAhora.add(url)
      // 24/12: y en la cuenta que se recuerda 5 minutos. Sin esto, con UNA tesela fallida cada reintento volvía a bajar
      // el mapa entero (se creía el recuento de antes de empezar).
      cuentaReciente?.guardadas.add(url)
      return true
    } catch (error) {
      // Sin sitio no se sigue: cada tesela que se intente será otro fallo igual.
      if (esErrorDeCuota(error)) sinEspacio = true
      return false
    }
  }

  /**
   * De una en una, con el estado de cada respuesta a la vista. Devuelve las que
   * siguen sin guardar por un fallo que puede pasar (red, 429, 5xx).
   */
  async function unaAUna(lista: string[]): Promise<string[]> {
    const siguenFaltando: string[] = []
    let siguiente = 0

    const trabajador = async () => {
      while (siguiente < lista.length && !sinEspacio && !cancelado()) {
        const url = lista[siguiente]
        siguiente += 1
        let resuelta = false
        try {
          // 23/11: el relieve, también suelto, en WebP (un tercio menos; el PNG de ~100 KB no llegaba en 15 s con
          // poca cobertura), y aborto por parón, no a los 15 s. Se guarda bajo su dirección `.png` de siempre.
          const formato = url.startsWith('/dem-tiles/') ? 'webp' : (await leeAvif()) ? 'avif' : ''
          const pedir = formato ? `${url}${url.includes('?') ? '&' : '?'}f=${formato}` : url
          const { respuesta, cuerpo } = await fetchSinParon(
            pedir,
            // 30/11: directa a la red (ver `X-Saga-Carga` en sw.js): por la cola del service worker, con la red lenta,
            // llegaba la sencilla o un píxel vacío y se guardaba como la doble.
            { method: 'GET', cache: 'reload', signal: corte.signal, headers: CABECERA_DE_CARGA },
            { esperaMs: ESPERA_AL_PRIMER_BYTE_MS / 2, maximoMs: ESPERA_AL_PRIMER_BYTE_MS * 2 }
          )
          if (respuesta.status === 404) {
            nuevasInexistentes.push(url)
            inexistentes.add(url)
            resuelta = true
          } else if (
            // 22/11: el PNG en blanco de fuera de la zona no se guarda (igual que el service worker): sería para siempre.
            // 30/11: ni ninguna otra marcada (`aplazada`: el píxel vacío que da el service worker con poca red).
            !respuesta.headers.get('X-Saga-Tesela') &&
            respuestaDeTeselaValida({
              ok: respuesta.ok,
              status: respuesta.status,
              tipo: respuesta.headers.get('content-type'),
              bytes: cuerpo.byteLength,
            })
          ) {
            resuelta = await guardar(
              url,
              new Response(cuerpo, {
                headers: {
                  'Content-Type': respuesta.headers.get('content-type') || 'image/png',
                  'Cache-Control': 'public, max-age=86400',
                },
              })
            )
            if (resuelta) bytes += cuerpo.byteLength
          }
        } catch {
          // Sin red en este momento: se cuenta como hueco y se reintenta.
        }

        if (resuelta) {
          resueltas += 1
        } else {
          siguenFaltando.push(url)
        }
        procesadas += 1
        if (procesadas % 5 === 0) {
          avisar()
          await esperar(0)
        }
      }
    }

    await Promise.all(Array.from({ length: 6 }, () => trabajador()))
    return siguenFaltando
  }

  /**
   * Un lote: hasta 120 teselas en una sola petición (ver /api/teselas/lote
   * en el servidor). Cada tesela suelta tardaba ~0,7 s en ir y volver por
   * el proxy; medido en un móvil nuevo, más de 20 minutos de primera carga
   * para 3.000 teselas. Devuelve `null` si el lote no sirve (servidor viejo,
   * fallo) y hay que ir de una en una; si no, las teselas que no salieron.
   */
  // 06/11: primero por GET versionado (lo guarda Cloudflare); si el servidor es viejo (404/405), por POST como siempre.
  // 22/11: `f=webp`: el relieve llega en WebP sin pérdida (mismos píxeles, un tercio menos; era el 60 % del paquete).
  // Se guarda con su tipo (`image/webp`) bajo la misma dirección `.png`: MapLibre decodifica por el contenido.
  // 22/12: y la foto aérea en AVIF si el móvil sabe leerla (ver `leeAvif`).
  let loteGet = Boolean(opciones.versionLotes)
  // 23/11: `cortado` = el cuerpo se paró o se cortó; `faltan` son entonces las que no llegaron ENTERAS (las enteras ya
  // están guardadas: se piden sólo las demás). Sin cortar, `faltan` son las que el lote no trajo. `null`: nada útil.
  async function unLote(lista: string[]): Promise<{ faltan: string[]; cortado: boolean } | null> {
    const activo = { n: lista.length, recibido: 0, guardadas: 0 }
    activos.add(activo)
    try {
      return await unLoteSuelto(lista, activo)
    } finally {
      activos.delete(activo)
    }
  }

  async function unLoteSuelto(
    lista: string[],
    activo: { n: number; recibido: number; guardadas: number }
  ): Promise<{ faltan: string[]; cortado: boolean } | null> {
    // 22/11: un lote que se queda colgado a mitad de bajar se aborta y se reintenta, en vez de esperar lo que quiera el
    // navegador. 23/11: pero sólo si se PARA (ver `fetchSinParon`): con poca cobertura un lote sano tarda minutos.
    // Hasta el primer byte, 2 min como poco: medido en Slow 4G, con HTTP/1.1 (6 conexiones) el lote espera EN EL
    // NAVEGADOR detrás de los paquetes de la app y los personajes, y a los 30 s se abortaba sin haber salido.
    const tiempos = {
      esperaMs: Math.max(ESPERA_AL_PRIMER_BYTE_MS, tiempoMaximoDelLote(lista.length)),
      maximoMs: tiempoTopeDelLote(lista.length),
      aMedias: true,
      alRecibir: alRecibir(activo),
    }
    const leer = async ({ respuesta, cuerpo, cortado }: Awaited<ReturnType<typeof fetchSinParon>>) => {
      if (!respuesta.ok) return null
      const faltan = await leerLote(cuerpo, lista, activo)
      return faltan === null ? null : { faltan, cortado }
    }
    try {
      if (loteGet) {
        const r = await fetchSinParon(
          urlDeLote(opciones.versionLotes ?? '', lista, await leeAvif()),
          { method: 'GET', signal: corte.signal },
          tiempos
        )
        if (r.respuesta.status === 404 || r.respuesta.status === 405) loteGet = false
        else return await leer(r)
      }
      return await leer(
        await fetchSinParon(
          '/api/teselas/lote',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ teselas: lista }),
            signal: corte.signal,
          },
          tiempos
        )
      )
    } catch {
      // Abortado (parado), cortado o sin red: un lote fallido, no un error suelto.
      return null
    }
  }

  async function leerLote(
    buffer: ArrayBuffer,
    lista: string[],
    activo?: { guardadas: number }
  ): Promise<string[] | null> {
    const teselas = teselasDelLote(buffer, lista)
    if (!teselas) return null
    const guardadasEnElLote = new Set<string>()
    // 31/12 (cargas): todas las del lote a la vez. En Chromium da igual (medido el 2/12 y ahora), pero en WebKit, el motor del iPhone, de una en una
    // son 7,6 ms por tesela y a la vez 0,4: con ~5000 teselas, medio minuto de la primera descarga.
    await Promise.all(
      teselas.map(async ({ ruta, tipo, inicio, largo }) => {
        if (!respuestaDeTeselaValida({ ok: true, tipo: tipo || 'image/png', bytes: largo })) return
        // 02/12 (descarga): una vista del mismo buffer, no `buffer.slice` (otra copia de cada tesela: `Response` ya copia).
        const guardada = await guardar(
          ruta,
          new Response(new Uint8Array(buffer, inicio, largo), {
            headers: { 'Content-Type': tipo || 'image/png', 'Cache-Control': 'public, max-age=86400' },
          })
        )
        if (!guardada) return
        guardadasEnElLote.add(ruta)
        resueltas += 1
        bytes += largo
        if (activo) activo.guardadas += 1
      })
    )
    if (guardadasEnElLote.size >= 10) {
      teselasVistas += guardadasEnElLote.size
      bytesVistos += teselas.reduce((suma, t) => suma + (guardadasEnElLote.has(t.ruta) ? t.largo : 0), 0)
      bytesPorTeselaVisto = bytesVistos / teselasVistas
    }
    avisar()
    return lista.filter((url) => !guardadasEnElLote.has(url))
  }

  // Vuelta 1: en lote, cuatro a la vez (el servidor pide lo que no tiene en disco de 16 en 16).
  // 5.53.1: lotes de 30, no de 120. El porcentaje sólo avanza al cerrar un lote: con 120 y la
  // caché del servidor fría se quedaba minutos en 0 % y luego saltaba a 4 %, 7 %…
  const lotes = lotesQueFaltan(urls, new Set(faltan))

  const sinSalir: string[] = []
  let siguienteLote = 0
  /**
   * 20/11 (QA: un corte de 25 s a mitad dejaba el resto del mapa ~10 veces más lento): sin red, cada lote fallaba al
   * instante y los cuatro trabajadores quemaban TODOS los lotes pendientes en segundos, que pasaban a bajarse de una
   * en una. Ahora un lote fallido sin red ESPERA a que vuelva la cobertura y se reintenta entero; con red, se
   * reintenta dos veces con pausa antes de dejarlo para la vuelta de una en una.
   */
  // 20/11 (QA: «Entrar igualmente» no entraba con red lenta): al pulsarlo se esperaba a que acabasen los lotes en
  // vuelo (hasta decenas de segundos a 400 kbps). Ahora se deja de esperarlos.
  // 29/11 (poca cobertura: «entré en el juego y el mapa aparecía sin cargar»): y se CORTAN. Seguían bajando por detrás
  // (cuatro lotes de 30 teselas dobles, ~6 MB: minutos con una barra) y el mapa del juego esperaba detrás de ellos. Lo
  // que ya llegó entero se guarda igual (`aMedias`); la descarga, sólo en la pantalla de carga.
  // 22/11: UN vigilante para todos los lotes en vuelo (antes, un setInterval de 250 ms por lote: 78 en una descarga).
  // ponytail: sigue mirando `cancelado()` cada 250 ms; sin sondeo haría falta que la carga pasase una AbortSignal.
  const alCancelar = new Set<() => void>()
  const corte = new AbortController()
  const vigilante = window.setInterval(() => {
    control.tick(medidor.bps(Date.now()), Date.now())
    if (!cancelado()) return
    corte.abort()
    for (const soltar of alCancelar) soltar()
    alCancelar.clear()
  }, 250)
  const conCancelacion = <T,>(promesa: Promise<T>): Promise<T | null> =>
    new Promise((resolver) => {
      const soltar = () => resolver(null)
      alCancelar.add(soltar)
      promesa.then(
        (v) => {
          alCancelar.delete(soltar)
          resolver(v)
        },
        () => {
          alCancelar.delete(soltar)
          resolver(null)
        }
      )
    })
  // 22/11: también con la pantalla apagada (ver `noSePuedeBajarAhora`): al bloquear el móvil a mitad del mapa, los
  // lotes fallaban, se gastaban los reintentos y el resto pasaba a bajarse de una en una.
  const esperarRed = () => esperarAQueSePuedaBajar(cancelado)
  /**
   * 23/11 (auditoría Slow 4G): un lote que se para ya no se vuelve a bajar entero. Lo que llegó entero se queda y se
   * piden sólo las demás; eso no gasta intento (avanzó). Y tras un parón con red, un trabajador menos (de 4 a 2 como
   * poco): cuatro lotes de relieve de 2-3 MB a la vez se ahogan entre ellos con poca cobertura.
   */
  // 04/12: de 2 a LOTES_MAXIMO a la vez, a tientas según el caudal real (ver `crearControlDeLotes`): los trabajadores de más
  // esperan su turno en vez de salir, para poder volver a entrar si el caudal lo agradece.
  const trabajadorDeLotes = async (n: number) => {
    while (siguienteLote < lotes.length && !sinEspacio && !cancelado()) {
      if (n >= control.nivel()) {
        await esperar(300)
        continue
      }
      let lista = lotes[siguienteLote]
      siguienteLote += 1
      for (let intento = 0; ; ) {
        const r = await conCancelacion(unLote(lista))
        if (r && !r.cortado) {
          // Una tesela que el lote no devolvió puede no existir o haber fallado: la vuelta de una en una lo distingue.
          sinSalir.push(...r.faltan)
          break
        }
        if (r && !noSePuedeBajarAhora()) control.bajar(control.nivel() - 1, Date.now())
        if (r && r.faltan.length < lista.length) {
          lista = r.faltan
          if (!lista.length) break
          continue
        }
        if (cancelado() || intento >= 2) {
          sinSalir.push(...lista)
          break
        }
        // Sin red (o con la pantalla apagada) no cuenta como intento: se espera lo que haga falta.
        if (noSePuedeBajarAhora()) await esperarRed()
        else {
          await esperar(1500 * (intento + 1))
          intento += 1
        }
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: LOTES_MAXIMO }, (_, n) => trabajadorDeLotes(n)))
  } finally {
    window.clearInterval(vigilante)
  }

  // Vueltas 2 y 3: una a una. Las que fallan por algo pasajero se reintentan
  // tras una pausa; un 404 se apunta y no se vuelve a pedir.
  faltan = sinSalir
  for (let vuelta = 0; vuelta < 2 && faltan.length && !sinEspacio && !cancelado(); vuelta += 1) {
    if (vuelta > 0) await esperar(1500)
    await esperarRed()
    faltan = await unaAUna(faltan)
  }

  if (nuevasInexistentes.length) guardarInexistentes(inexistentes)
  avisar()

  // Lo que no está guardado ni es «no existe» falta, también si se cortó a medias.
  const pendientes = faltanIniciales.filter(
    (url) => !guardadasAhora.has(url) && !inexistentes.has(url)
  )

  return {
    guardadasAhora: guardadasAhora.size,
    enCache: yaEstaban + guardadasAhora.size,
    faltan: pendientes,
    inexistentes: inexistentesEnElPlan + nuevasInexistentes.length,
    sinEspacio,
  }
}

/**
 * 28/11: las teselas sencillas de 256 px (`/map-tiles/z/x/y.png`) de antes de las dobles. El plan 11 ya no las pide y
 * sólo ocupan sitio (unos 85 MB en una ruta de 9 km).
 */
export function esTeselaSencillaVieja(ruta: string): boolean {
  return /^\/map-tiles\/\d+\/\d+\/\d+\.png$/.test(ruta)
}
/** Lo que pesa de media una tesela sencilla (medido: 12,6-14,9 KB). Para estimar sin leer miles de ficheros. */
export const BYTES_POR_TESELA_SENCILLA = 14 * 1024

async function teselasSencillasGuardadas(): Promise<{ cache: Cache; viejas: Request[] } | null> {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open(TILE_CACHE_NAME)
    const viejas = (await cache.keys()).filter((peticion) => esTeselaSencillaVieja(new URL(peticion.url).pathname))
    return { cache, viejas }
  } catch {
    return null
  }
}

/** Cuánto se liberará al borrar las teselas sencillas (estimado): lo cuenta la comprobación de espacio. */
export async function bytesDeTeselasViejas(): Promise<number> {
  const guardadas = await teselasSencillasGuardadas()
  return guardadas ? guardadas.viejas.length * BYTES_POR_TESELA_SENCILLA : 0
}

/** El plan de la descarga en marcha o de la última: si cambia, la limpieza del anterior se para. */
let planVigente: string[] = []

/**
 * Quita del móvil lo que el mapa nuevo ya no usa: el relieve y las casas de otra versión (el panel los rehízo), el
 * relieve de la comarca lejana y las teselas sencillas de antes de las dobles.
 *
 * Sólo con el mapa ENTERO ya guardado: antes, un corte a medias dejaría la zona sin lo viejo ni lo nuevo. Y sin
 * esperarla (24/12): eran tres lecturas de la lista de miles de teselas, muchos segundos en un móvil lento, y la pantalla
 * de carga daba por atascado un mapa que ya estaba completo.
 */
async function podarLoViejo(plan: string[]): Promise<void> {
  try {
    const enElPlan = new Set([...plan, urlDeEdificios()])
    const cache = await caches.open(TILE_CACHE_NAME)
    for (const peticion of await cache.keys()) {
      if (plan !== planVigente) return
      const { pathname, search } = new URL(peticion.url)
      const conVersion = pathname.startsWith('/dem-tiles/') || pathname === URL_EDIFICIOS
      if (conVersion ? enElPlan.has(pathname + search) : !esTeselaSencillaVieja(pathname)) continue
      await cache.delete(peticion).catch(() => false)
    }
  } catch {
    // Ocupa, pero no deja a nadie sin mapa.
  }
}

export function getOfflineMapTileSummary(): OfflineMapTileSummary | null {
  try {
    const raw = window.localStorage.getItem(TILE_SUMMARY_KEY)
    if (!raw) return null
    const resumen = JSON.parse(raw) as OfflineMapTileSummary
    // Un resumen de otro plan no cuenta: hay que volver a bajar lo que falte.
    if (resumen.firma !== firmaDelPlan()) return null
    return resumen
  } catch {
    return null
  }
}

function guardarResumen(summary: OfflineMapTileSummary): void {
  try {
    window.localStorage.setItem(TILE_SUMMARY_KEY, JSON.stringify(summary))
  } catch {
    // best effort
  }
}

/* ------------------------------------------------------------------ *
 * La red de caminos
 * ------------------------------------------------------------------ */

const URL_RED_DE_CAMINOS = '/api/road-graph'

/**
 * La versión de la red de caminos que tiene ahora el servidor (`road_graph_version`
 * de /api/config). Si el panel la reconstruye sin mover la ruta, la copia guardada
 * deja de valer: sin esto el móvil la conservaba para siempre.
 */
let versionRedEsperada: string | null = null

export function fijarVersionDeRedDeCaminos(version: string | null | undefined): void {
  versionRedEsperada = version ? String(version) : null
}

/** ¿Está la red de caminos en la caché del móvil, y es la versión de ahora? */
export async function redDeCaminosGuardada(): Promise<boolean> {
  if (typeof caches === 'undefined') return false
  try {
    const cache = await caches.open(ROAD_GRAPH_CACHE)
    const copia = await cache.match(URL_RED_DE_CAMINOS, { ignoreSearch: true })
    if (!copia) return false
    if (!versionRedEsperada) return true
    return copia.headers.get('x-road-graph-version') === versionRedEsperada
  } catch {
    return false
  }
}

/**
 * ¿Tiene el servidor una red de caminos? Pide la ruta y corta en cuanto llegan
 * las cabeceras: no se baja el fichero (7-21 MB) sólo para saber si existe.
 */
async function servidorTieneRedDeCaminos(): Promise<boolean> {
  const control = new AbortController()
  // Con la cobertura del monte una petición puede quedarse colgada: esto se
  // pregunta en la comprobación de la entrada, así que tiene su límite.
  const limite = window.setTimeout(() => control.abort(), 4000)
  try {
    // 05/12: directa a la red (`X-Saga-Carga`): el service worker sólo da la red de caminos guardada.
    const respuesta = await fetch(URL_RED_DE_CAMINOS, {
      cache: 'no-store',
      signal: control.signal,
      headers: CABECERA_DE_CARGA,
    })
    return respuesta.ok
  } catch {
    return false
  } finally {
    window.clearTimeout(limite)
    control.abort()
  }
}

/**
 * Baja la red de caminos y la GUARDA ella misma.
 *
 * Antes dependía de que el service worker ya estuviera al mando para que la
 * guardase: en la primera visita no lo estaba, y la red se «bajaba» sin
 * quedarse. Ahora la guarda esta función, con o sin worker, y sólo la vuelve a
 * bajar si el panel la reconstruyó (`road_graph_version`).
 */
async function descargarRedDeCaminos(
  onProgress?: (progress: OfflineMapTileProgress) => void
): Promise<EstadoDelGrafo> {
  if (typeof caches === 'undefined') return 'error'

  try {
    const cache = await caches.open(ROAD_GRAPH_CACHE)

    // La copia de otra versión se queda hasta que llega la nueva (la pisa el `put` del final): borrada antes, un corte
    // dejaba al jugador sin guía por senderos (24/12).
    if (await redDeCaminosGuardada()) return 'ok'

    onProgress?.({ label: 'Red de caminos', done: 0, total: 0, detail: 'Red de caminos para la guía…' })

    const respuesta = await fetchConLimite(URL_RED_DE_CAMINOS, { cache: 'reload', headers: CABECERA_DE_CARGA }, 30000)
    // Sin red construida en el servidor: la guía va recta, y no es un fallo.
    if (respuesta.status === 404) return 'no_disponible'
    if (!respuesta.ok || !respuesta.body) return 'error'
    if (!/json/i.test(respuesta.headers.get('content-type') || '')) return 'error'

    const paraGuardar = respuesta.clone()
    const lector = respuesta.body.getReader()
    let bytes = 0
    let avisados = 0
    for (;;) {
      const { done, value } = await lector.read()
      if (done) break
      bytes += value.byteLength
      if (bytes - avisados > 512 * 1024) {
        avisados = bytes
        const mb = (bytes / 1048576).toFixed(1).replace('.', ',')
        onProgress?.({ label: 'Red de caminos', done: 0, total: 0, bytes, detail: `Red de caminos · ${mb} MB` })
      }
    }

    await cache.put(URL_RED_DE_CAMINOS, paraGuardar)
    return 'ok'
  } catch (error) {
    // Sin sitio o sin red: no es «no disponible», es un fallo que se verá.
    if (esErrorDeCuota(error)) throw error
    return 'error'
  }
}

/* ------------------------------------------------------------------ *
 * Los edificios del Catastro (mapa 3D)
 * ------------------------------------------------------------------ */

const URL_EDIFICIOS = '/api/edificios'

/** La URL de los edificios con la versión del mapa 3D: es la que pide el mapa. */
export function urlDeEdificios(): string {
  return URL_EDIFICIOS + sufijoDelMapa3d()
}

/** ¿Están los edificios de la zona en la caché del mapa, y son de esta versión? */
export async function edificiosGuardados(): Promise<boolean> {
  if (typeof caches === 'undefined') return false
  try {
    const cache = await caches.open(TILE_CACHE_NAME)
    return Boolean(await cache.match(urlDeEdificios()))
  } catch {
    return false
  }
}

/**
 * Baja los edificios (un GeoJSON de ~0,2-1 MB comprimido) y los guarda en la
 * caché del mapa, donde el service worker los busca sin cobertura. Se vuelven a
 * bajar siempre que hay red: el panel puede haber preparado la zona otra vez.
 * Sin preparar, el servidor da una colección vacía y también vale.
 */
async function descargarEdificios(
  onProgress?: (progress: OfflineMapTileProgress) => void
): Promise<boolean> {
  if (typeof caches === 'undefined') return false
  try {
    onProgress?.({
      label: 'Edificios',
      done: 0,
      total: 0,
      detail: 'Casas del Catastro para el mapa 3D…',
    })
    const url = urlDeEdificios()
    // 30/11: directa a la red: por el service worker salía la copia guardada y «volver a bajarlos» no los cambiaba.
    const respuesta = await fetchConLimite(url, { cache: 'reload', headers: CABECERA_DE_CARGA }, 30000)
    if (!respuesta.ok || !/json/i.test(respuesta.headers.get('content-type') || '')) {
      return edificiosGuardados()
    }
    const cache = await caches.open(TILE_CACHE_NAME)
    await cache.put(url, respuesta)
    return true
  } catch (error) {
    if (esErrorDeCuota(error)) throw error
    return edificiosGuardados()
  }
}

/* ------------------------------------------------------------------ *
 * El plan de teselas
 * ------------------------------------------------------------------ */

export interface PlanDeTeselas {
  /** Las teselas, en orden de prioridad y ya con el tope aplicado. */
  urls: string[]
  /** Cuántas quedaron fuera del tope. */
  descartadas: number
  detalleDeNodos: number
  /** Puntos de la ruta con los que se hizo el plan (nodos + trazado). */
  puntos: number
  /** Firma de la ruta: cambia si se mueve o se añade un nodo. */
  firmaRuta: string
  /** Las primeras `esenciales` de `urls` son lo imprescindible para jugar (corredor y nodos). */
  esenciales: number
}

/**
 * 02/12 (descarga): lo imprescindible (rango 0) baja en dos tandas. Primero la base de toda la ruta (z15-z16: poca cosa, y
 * es lo que sale cuando el detalle aún no ha llegado). Después la foto de cerca (z17-z18 y el detalle de los nodos) por
 * TRAMOS de la ruta, del primero al último: con poca cobertura, quien sale a las 18:00 tiene el detalle de DONDE EMPIEZA
 * entero, no un poco de z17 en toda la ruta y nada de z18. El conjunto y el total de `esenciales` no cambian: sólo el orden.
 * Mismo orden en el servidor (`backend/app/runtime/plan_teselas.py`).
 */
export const TRAMOS_DE_SALIDA = 6

/** Puntos de la ruta cada ~`cadaM` metros (el primero y el último siempre): con qué se compara cada tesela. */
function muestrasDeSalida(points: Point[], cadaM: number): Point[] {
  if (points.length === 0) return []
  const salida: Point[] = [points[0]]
  let acumulado = 0
  for (let i = 1; i < points.length; i += 1) {
    acumulado += getDistanceMeters(points[i - 1], points[i])
    if (acumulado >= cadaM) {
      salida.push(points[i])
      acumulado = 0
    }
  }
  const ultimo = points[points.length - 1]
  if (salida[salida.length - 1] !== ultimo) salida.push(ultimo)
  return salida
}

/**
 * 1..TRAMOS_DE_SALIDA: el tramo de la ruta (por la muestra más cercana) al que pertenece una tesela. Distancia plana
 * (sin trigonometría por pareja): con ~550 puntos y ~4.000 teselas, la de Haversine costaba 4 s por cada `planificarTeselas`.
 */
function tramoDeSalida(url: string, muestras: Point[]): number {
  const t = /^\/map-tiles\/2x\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(url)
  if (!t || muestras.length === 0) return 1
  const n = 2 ** Number(t[1])
  const centro: Point = {
    lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * (Number(t[3]) + 0.5)) / n))) * 180) / Math.PI,
    lon: ((Number(t[2]) + 0.5) / n) * 360 - 180,
  }
  const cosLat = Math.cos((centro.lat * Math.PI) / 180)
  let mejor = 0
  let distancia = Infinity
  for (let k = 0; k < muestras.length; k += 1) {
    const dy = muestras[k].lat - centro.lat
    const dx = (muestras[k].lon - centro.lon) * cosLat
    const d = dx * dx + dy * dy
    if (d < distancia) {
      distancia = d
      mejor = k
    }
  }
  const avance = muestras.length > 1 ? mejor / (muestras.length - 1) : 0
  return 1 + Math.min(TRAMOS_DE_SALIDA - 1, Math.floor(avance * TRAMOS_DE_SALIDA))
}

/**
 * Importancia de cada tesela del plan (0 = imprescindible). 0: donde se camina (corredor y nodos a z18); 1: el
 * detalle máximo del nodo (z19) y la zona de misión de cerca; 2: el relieve de cerca (sin él el monte sale plano, pero se juega); 3: la zona amplia;
 * 4: el contexto lejano (comarca, región, país, continente) y su relieve.
 */
export function rangoDeTesela(etiqueta: string): number {
  // z19 va en segunda fila: se juega con z18 y es lo que más pesa del corredor.
  if (/^(node-z18|corridor-z1[5-8])/.test(etiqueta)) return 0
  if (/^(node-z19|corridor-z19|mission-z1[456])$/.test(etiqueta)) return 1
  if (/^relieve-z1[34]$/.test(etiqueta)) return 2
  if (/^(mission-|relieve-z12$|nivel-entorno)/.test(etiqueta)) return 3
  return 4
}

/** La firma de la ruta de estos nodos: dice si el mapa guardado es el suyo sin rehacer el plan entero. */
export function firmaDeLaRuta(stages: PlayerStage[]): string {
  return firmaDePuntos(uniqueStagePoints(stages))
}

/**
 * Qué teselas necesita una ruta. Puro: no toca red ni almacén, y por eso sirve
 * para COMPROBAR si el mapa guardado vale antes de decidir si hay que bajar algo.
 */
export function planificarTeselas(stages: PlayerStage[]): PlanDeTeselas {
  descartadasEnEstaVuelta = 0

  const routePoints = uniqueStagePoints(stages)
  const urls = new Map<string, string>()
  const center = routeCenter(routePoints)

  if (routePoints.length > 0 && center) {
    /**
     * Calidad por distancia, en cuatro niveles alrededor de la ruta.
     *
     * La idea es la de cualquier mapa que se lleva al monte: el continente
     * en calidad general, el país algo mejor, la región mejor, y la máxima
     * sólo donde se camina. Al desampliar sin cobertura nunca aparece un
     * hueco: siempre hay una tesela de algún nivel debajo.
     *
     * Alcances medidos para una ruta en Galicia (lat 42), cuadrados
     * centrados en la ruta:
     *   continente  z3-z5   ±1850..3700 km   43 teselas
     *   país        z6-z7   ±700..925 km     74 teselas
     *   región      z8-z9   ±290..460 km    202 teselas
     *   comarca     z10-z11 ±115..175 km    458 teselas
     * Total ~780 teselas, unos 23 MB de imagen. El presupuesto de cada
     * zoom es lo que fija el lado del cuadrado; el radio en km es el
     * máximo que se pide, por si algún día la ruta cae en otra latitud.
     */
    for (const [zoom, radioKm, presupuesto, etiqueta] of NIVELES) {
      addSquareAroundPointWithBudget(urls, center, zoom, radioKm, presupuesto, etiqueta)
    }

    // Zona amplia de misión.
    addBBoxTilesWithBudget(urls, routePoints, 12, MISSION_AREA_RADIUS_KM, 200, 'mission-z12')
    // 31/10: 15 km (era 10): a z12 el móvil ve ~35 km de alto. 30/11: 25 km y 800: inclinado desde z12-z13, el horizonte.
    addBBoxTilesWithBudget(urls, routePoints, 13, 25, 800, 'mission-z13')
    // 30/11: 13 km y 450 (eran 10 y 280), por el horizonte inclinado desde z13-z14.
    addBBoxTilesWithBudget(urls, routePoints, 14, 13, 450, 'mission-z14')

    // Zona de misión también a z15 y z16, con menos margen: es lo que el
    // mapa pide al desampliar hasta ver todos los nodos (ver FIRMA, plan 3).
    addBBoxTilesWithBudget(urls, routePoints, 15, Math.min(MISSION_AREA_RADIUS_KM, 3), 360, 'mission-z15')
    addBBoxTilesWithBudget(urls, routePoints, 16, Math.min(MISSION_AREA_RADIUS_KM, 1.8), 560, 'mission-z16')

    // Corredor ancho, no línea fina.
    // 31/10: anchos medidos sin red (scratchpad/sondaMapa): con la pantalla de un móvil e inclinada, cada zoom pide
    // teselas bastante más allá de la ruta; el ancho es lo que se ve a ese zoom más MARGEN_A_PIE_KM de desvío.
    // Antes eran ±0,7 km a z17 y z18 sólo junto a los nodos: miles de teselas en blanco al moverse.
    for (const [z, km, paso, tope] of CORREDORES) {
      const lado = 2 * Math.ceil((km * 1000) / metersPerTile(routePoints[0].lat, z)) + 1
      addRouteCorridor(urls, routePoints, z, km, paso, tope, `corridor-z${z}`, lado)
    }

    /**
     * Relieve: las gemelas de lo que ya se va a bajar.
     *
     * DESPUÉS del corredor, no antes: este bucle recorre lo que ya está
     * en la lista, y puesto antes del corredor no veía las teselas de
     * z15 -las que el terreno pide al caminar- y se quedaban sin gemela.
     *
     * Sin esto, el mapa 3D pide la elevación al entrar -y eso es
     * exactamente la tardanza que se notaba en el móvil-. Se hace aquí,
     * en la pantalla de carga, donde ya se está esperando a propósito.
     */
    const cajasLejanas = new Map(
      Object.entries(RELIEVE_LEJANO_KM).map(
        ([z, km]) => [Number(z), cajaDeTeselas(routePoints, Number(z), km)] as const
      )
    )
    for (const clave of Array.from(urls.keys())) {
      const trozos = /^\/map-tiles\/2x\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(clave)
      if (!trozos) continue
      const z = Number(trozos[1])
      if (!ZOOMS_RELIEVE.includes(z)) continue
      /**
       * Relieve para región, comarca, zona de misión y corredor: todo lo
       * que va de z8 hacia arriba. Continente y país (z3-z7) quedan sin
       * relieve, que a ese zoom no se lee y la fuente tampoco lo sirve
       * por debajo de z8.
       *
       * Son unos 50 MB más de paquete. Se decidió a propósito: el enlace
       * se da días antes de la salida y cada jugador entra en casa, con
       * wifi, a bajar todo; la cortina de cuenta atrás bloquea jugar hasta
       * la hora. A cambio, el monte es el mismo con o sin cobertura desde
       * la vista de toda Galicia hasta el camino.
       */
      const etiqueta = urls.get(clave) || ''
      // z12 entra también desde el nivel "entorno" (que ya la pone antes que
      // la zona de misión): es la que usa la forma del terreno.
      const esEntornoZ12 = z === 12 && etiqueta.startsWith('nivel-entorno')
      if (!esEntornoZ12 && !/^(mission|corridor|nivel-comarca|nivel-region)/.test(etiqueta)) continue
      const x = Number(trozos[2])
      const y = Number(trozos[3])
      // z11-z12 sólo cerca de la ruta (ver RELIEVE_LEJANO_KM).
      const caja = cajasLejanas.get(z)
      if (caja && (x < caja.minX || x > caja.maxX || y < caja.minY || y > caja.maxY)) continue
      const urlRelieve = demTileUrl(z, x, y)
      if (!urls.has(urlRelieve)) urls.set(urlRelieve, `relieve-z${z}`)
    }

    // Detalle alto solo cerca de nodos: z18 y, pegado al nodo, z19, que
    // es lo que el mapa pide con el jugador encima.
    for (const point of routePoints) {
      addSquareAroundPointWithBudget(urls, point, 18, NODE_DETAIL_RADIUS_KM, 25, 'node-z18')
    }
  }

  /**
   * 16/10: lo imprescindible PRIMERO. La lista iba del continente al nodo, así que con poca cobertura lo
   * último en bajar -y lo primero que faltaba al cortar- era justo el detalle de donde se camina. Ahora va
   * de cerca a lejos; con lo esencial guardado la pantalla de carga ofrece entrar ya (ver `esenciales`).
   * El conjunto de teselas es el mismo: sólo cambia el orden (y el tope, si se pasara, recorta lo lejano).
   */
  // 02/12 (descarga): y dentro de lo imprescindible, la foto de cerca (z17-z18) por TRAMOS de la ruta, el primero primero.
  const muestrasRuta = muestrasDeSalida(routePoints, 200)
  const porImportancia = Array.from(urls.entries())
    .map(([url, etiqueta], i) => ({
      url,
      rango: rangoDeTesela(etiqueta),
      i,
      tramo: /^(corridor-z1[78]|node-z18)/.test(etiqueta) ? tramoDeSalida(url, muestrasRuta) : 0,
    }))
    .sort((a, b) => a.rango - b.rango || a.tramo - b.tramo || a.i - b.i)
  const ordenadas = porImportancia.map((t) => t.url).slice(0, MAX_TILE_URLS)
  const esenciales = porImportancia.filter((t) => t.rango === 0).length
  const detalleDeNodos = Array.from(urls.values()).filter((p) => p === 'node-z18').length

  return {
    urls: ordenadas,
    esenciales: Math.min(esenciales, ordenadas.length),
    descartadas: descartadasEnEstaVuelta,
    detalleDeNodos,
    puntos: routePoints.length,
    firmaRuta: firmaDePuntos(routePoints),
  }
}

/* ------------------------------------------------------------------ *
 * La comprobación: ¿el mapa del móvil vale para ESTA ruta?
 * ------------------------------------------------------------------ */

export interface ComprobacionDeMapa {
  evaluacion: EvaluacionDeMapa
  /** Teselas que faltan de verdad (`null` = no hizo falta contarlas). */
  faltan: number | null
  grafo: 'ok' | 'falta' | 'no_disponible'
  /** Sin nodos con coordenadas no hay mapa que guardar. */
  sinRuta: boolean
  /** Ya estaba todo aunque la ruta cambiase: sólo se actualizó el resumen. */
  actualizadoSinBajar: boolean
}

/**
 * 31/12: contar el mapa entero son segundos de disco y batería en un iPhone (cada consulta lee la tesela): con la cuenta hecha y buena, no se repite
 * hasta dentro de 12 h por muchas veces que se abra la app en la ruta. Bajar algo del mapa la borra (el resumen se escribe de nuevo).
 */
const CUENTA_ENTERA_VALE_MS = 12 * 60 * 60 * 1000
export function mapaContadoHacePoco(ahora = Date.now()): boolean {
  const en = Date.parse(getOfflineMapTileSummary()?.contado_en || '')
  return Number.isFinite(en) && ahora >= en && ahora - en < CUENTA_ENTERA_VALE_MS
}

/** Cada cuánto se vuelve a mirar si el servidor ya tiene red de caminos. */
const REPASO_DEL_GRAFO_MS = 6 * 60 * 60 * 1000

/**
 * ¿El mapa guardado está entero y es de esta ruta?
 *
 * El arranque sólo miraba si el resumen decía «98 % guardado», sin mirar de qué
 * ruta: un nodo movido o añadido dejaba el mapa viejo dando por bueno. Aquí se
 * compara la firma de la ruta y, si el resumen dice que todo está, se comprueban
 * unas cuantas teselas de verdad — el navegador puede vaciar la caché sin avisar.
 *
 * Si algo no cuadra se cuentan las que faltan de verdad: cambiar la ruta un poco
 * suele dejarla cubierta por teselas que ya están, y en ese caso no hay nada que
 * bajar (se actualiza el resumen y no se molesta al jugador).
 */
export async function comprobarMapaGuardado(
  stages: PlayerStage[],
  opciones: { sinRed?: boolean; porMuestra?: boolean; despacio?: boolean } = {}
): Promise<ComprobacionDeMapa> {
  const plan = planificarTeselas(stages)

  if (plan.puntos === 0) {
    return {
      evaluacion: { estado: 'ok', motivo: null },
      faltan: 0,
      grafo: 'ok',
      sinRuta: true,
      actualizadoSinBajar: false,
    }
  }

  const resumen = getOfflineMapTileSummary()
  const inexistentes = leerInexistentes()
  let evaluacion = evaluarMapaPorResumen({ resumen, firmaRutaActual: plan.firmaRuta })

  const grafoGuardado = await redDeCaminosGuardada()
  let grafo: ComprobacionDeMapa['grafo'] = grafoGuardado ? 'ok' : 'falta'

  if (!grafoGuardado) {
    // Sin red de caminos guardada: ¿es que el servidor no tiene ninguna? Se
    // mira, pero sin una petición en cada arranque: si ya se vio que no había,
    // se vuelve a mirar de vez en cuando por si se construyó después.
    const sinRed =
      Boolean(opciones.sinRed) || (typeof navigator !== 'undefined' && navigator.onLine === false)
    const ultima = Date.parse(resumen?.grafo_comprobado_en || '')
    const reciente = Number.isFinite(ultima) && Date.now() - ultima < REPASO_DEL_GRAFO_MS

    if (resumen?.grafo === 'no_disponible' && (reciente || sinRed)) {
      grafo = 'no_disponible'
    } else if (!sinRed) {
      if (await servidorTieneRedDeCaminos()) {
        grafo = 'falta'
      } else {
        grafo = 'no_disponible'
        if (resumen) guardarResumen({ ...resumen, grafo: 'no_disponible', grafo_comprobado_en: new Date().toISOString() })
      }
    }
  }

  /**
   * El resumen dice que está todo: se comprueba de verdad.
   * 30/11 (offline total): TODAS las teselas del plan, no una muestra de 24. El resumen vive en localStorage y las
   * teselas en la caché: el navegador puede vaciar una sin la otra, una escritura pudo no llegar al disco, y con 24 de
   * ~2500 un hueco pasaba por «al día» y salía en blanco sin red. Con la red se puede arreglar: se cuentan todas
   * (consultas exactas en paralelo, ~1 s por cada 3000). Sin red no hay nada que bajar: basta la muestra para avisar.
   * 31/12 (cargas): contarlas costaba 5 s de los 13 de cada apertura, y en WebKit cada consulta lee la tesela entera del disco. Al entrar se mira la
   * muestra (`porMuestra`) y se cuentan todas ya dentro (`repasarMapa` en cargaCompleta.ts): el hueco se rellena igual, sin hacer esperar.
   */
  let guardadasYa: Set<string> | null = null
  if (evaluacion.estado === 'ok' && 'caches' in window) {
    try {
      const cache = await caches.open(TILE_CACHE_NAME)
      const delPlan = plan.urls.filter((url) => !inexistentes.has(url))
      const porMuestra = opciones.sinRed || opciones.porMuestra
      const mirar = porMuestra ? muestraDeTeselas(delPlan) : delPlan
      guardadasYa = await urlsYaGuardadas(cache, mirar, opciones.despacio)
      if (mirar.some((url) => !guardadasYa?.has(url))) evaluacion = { estado: 'incompleto', motivo: 'incompleto' }
      if (porMuestra) guardadasYa = null
    } catch {
      evaluacion = { estado: 'incompleto', motivo: 'incompleto' }
    }
  }

  if (evaluacion.estado === 'ok' && !(await edificiosGuardados())) {
    evaluacion = { estado: 'incompleto', motivo: 'incompleto' }
  }

  if (evaluacion.estado === 'ok') {
    const deAhora = getOfflineMapTileSummary()
    if (guardadasYa && deAhora) guardarResumen({ ...deAhora, contado_en: new Date().toISOString() })
    if (grafo !== 'falta') mapaVistoEn = Date.now()
    return {
      evaluacion: grafo === 'falta' ? { estado: 'incompleto', motivo: 'incompleto' } : evaluacion,
      faltan: null,
      grafo,
      sinRuta: false,
      actualizadoSinBajar: false,
    }
  }

  // Algo no cuadra: se cuentan las que faltan de verdad.
  let faltan = plan.urls.length
  if ('caches' in window) {
    try {
      const cache = await caches.open(TILE_CACHE_NAME)
      const guardadas = guardadasYa ?? (await urlsYaGuardadas(cache, plan.urls, opciones.despacio))
      recordarCuenta(plan.urls, guardadas)
      faltan = plan.urls.filter((url) => !guardadas.has(url) && !inexistentes.has(url)).length
    } catch {
      faltan = plan.urls.length
    }
  }

  if (faltan === 0 && grafo !== 'falta' && (await edificiosGuardados())) {
    // Ya estaba todo: la ruta cambió pero las teselas ya la cubrían.
    const enCache = plan.urls.filter((url) => !inexistentes.has(url)).length
    guardarResumen({
      firma: firmaDelPlan(),
      firma_ruta: plan.firmaRuta,
      completo: true,
      faltan: 0,
      inexistentes: plan.urls.length - enCache,
      grafo: grafo === 'no_disponible' ? 'no_disponible' : 'ok',
      grafo_comprobado_en: new Date().toISOString(),
      cached_at: resumen?.cached_at || new Date().toISOString(),
      requested: plan.urls.length,
      saved: enCache,
      zooms: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
      recortado: plan.descartadas > 0,
      descartadas: plan.descartadas,
      detalle_de_nodos: plan.detalleDeNodos,
      route_points: plan.puntos,
      regional_radius_km: REGIONAL_RADIUS_KM,
      mission_area_radius_km: MISSION_AREA_RADIUS_KM,
      route_corridor_km: ROUTE_CORRIDOR_KM,
      node_detail_radius_km: NODE_DETAIL_RADIUS_KM,
    })
    return {
      evaluacion: { estado: 'ok', motivo: null },
      faltan: 0,
      grafo,
      sinRuta: false,
      actualizadoSinBajar: true,
    }
  }

  return { evaluacion, faltan, grafo, sinRuta: false, actualizadoSinBajar: false }
}

/** Baja el mapa de la ruta y deja el resumen de cómo quedó. */
export async function prefetchMissionMapTiles(
  stages: PlayerStage[],
  onProgress?: (progress: OfflineMapTileProgress) => void,
  opciones: { redDeCaminos?: boolean; cancelado?: () => boolean } = {}
): Promise<OfflineMapTileSummary> {
  onProgress?.({
    label: 'Abriendo el mapa guardado',
    done: 0,
    total: 100,
    detail: 'Continente · país · región · zona de misión · corredor · nodos',
  })

  const plan = planificarTeselas(stages)
  planVigente = plan.urls
  const resultado = await fetchAndCacheUrls(plan.urls, onProgress, {
    cancelado: opciones.cancelado,
    esenciales: new Set(plan.urls.slice(0, plan.esenciales)),
    versionLotes: versionDeLotes(plan.firmaRuta),
  })

  /**
   * La red de caminos, DESPUÉS de las teselas y como fase propia. Así la
   * primera vez que se juega ya está guardada, y el mapa no tiene que bajar
   * 21 MB mientras pinta: eso dejaba el trazado y las fotos para después. No va
   * en la lista de teselas (la barra cuenta teselas y se quedaba "esperando
   * una tesela" durante minutos) ni lleva porcentaje: comprimida no se sabe
   * cuánto ocupa.
   */
  let grafo: EstadoDelGrafo = 'ok'
  let sinEspacio = resultado.sinEspacio
  if (opciones.redDeCaminos !== false && !sinEspacio && !(opciones.cancelado?.() ?? false)) {
    try {
      grafo = await descargarRedDeCaminos(onProgress)
    } catch {
      grafo = 'error'
      sinEspacio = true
    }
  } else if (opciones.redDeCaminos !== false && !(await redDeCaminosGuardada())) {
    grafo = 'error'
  }

  // Los edificios, también en la pantalla de carga (nunca mientras se juega).
  let edificios = true
  if (!sinEspacio && !(opciones.cancelado?.() ?? false)) {
    try {
      edificios = await descargarEdificios(onProgress)
    } catch {
      edificios = false
      sinEspacio = true
    }
  } else {
    edificios = await edificiosGuardados()
  }

  const completo = resultado.faltan.length === 0 && grafo !== 'error' && !sinEspacio && edificios

  const summary: OfflineMapTileSummary = {
    firma: firmaDelPlan(),
    firma_ruta: plan.firmaRuta,
    completo,
    faltan: resultado.faltan.length,
    inexistentes: resultado.inexistentes,
    grafo,
    grafo_comprobado_en: new Date().toISOString(),
    sin_espacio: sinEspacio || undefined,
    cached_at: new Date().toISOString(),
    requested: plan.urls.length,
    // Lo que hay guardado de esta ruta, no lo que se ha bajado en esta vuelta:
    // el panel de "antes de salir" tiene que decir si el mapa está o no está, y
    // saltarse las que ya estaban no puede parecer que se han perdido.
    saved: resultado.enCache,
    zooms: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
    recortado: plan.descartadas > 0,
    descartadas: plan.descartadas,
    detalle_de_nodos: plan.detalleDeNodos,
    route_points: plan.puntos,
    regional_radius_km: REGIONAL_RADIUS_KM,
    mission_area_radius_km: MISSION_AREA_RADIUS_KM,
    route_corridor_km: ROUTE_CORRIDOR_KM,
    node_detail_radius_km: NODE_DETAIL_RADIUS_KM,
  }

  guardarResumen(summary)
  if (completo) void podarLoViejo(plan.urls)

  // No se anuncia "listo" sin mirar si se corto: prometer un mapa completo
  // que no lo esta es peor que decir que falta detalle.
  const etiquetaFinal =
    summary.recortado ? 'Mapa guardado, sin todo el detalle'
    : completo ? 'Mapa listo'
    : sinEspacio ? 'Sin espacio para el mapa'
    : 'Mapa incompleto'

  onProgress?.({
    label: etiquetaFinal,
    done: plan.urls.length,
    total: plan.urls.length || 1,
    detail: summary.recortado
      ? `${summary.saved} teselas guardadas; ${summary.descartadas} no caben en esta ruta`
      : completo
        ? `${summary.saved}/${plan.urls.length} teselas guardadas`
        : `Faltan ${resultado.faltan.length} teselas${grafo === 'error' ? ' y la red de caminos' : ''}${edificios ? '' : ' y los edificios'}`,
  })

  return summary
}
