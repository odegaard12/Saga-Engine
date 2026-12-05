/**
 * Arnés de rendimiento de los avatares del mapa.
 *
 * La capa three.js REAL del mapa (`nodosTresD`, con los nodos apagados como en el jugador) y su complemento de avatares
 * (`capaAvatares`), sobre un MapLibre sin teselas: lo que se mide es lo que cuestan los cuerpos, no el terreno.
 * Parámetros de la dirección: `n` (jugadores, contándote a ti), `modo` (`andando`: todos andan en círculo; `yo`: sólo
 * tú; `quietos`: nadie), `zoom`, `pitch`. Todo lo que se mide se lee desde `window.__h`.
 */
import 'maplibre-gl/dist/maplibre-gl.css'
import * as maplibregl from 'maplibre-gl'
import urlDelWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { crearCapaNodosTresD } from '@frontend/player/components/nodosTresD'
import { crearComplementoDeAvatares, type JugadorAvatar } from '@frontend/player/avatares3d/mixamo/capaAvatares'
import { cargarPersonaje } from '@frontend/player/avatares3d/mixamo/cargador'
import { ASPECTO_BASE, MX_IDS } from '@frontend/player/avatares3d/mixamo/catalogo'

maplibregl.setWorkerUrl(urlDelWorker)

const q = new URLSearchParams(location.search)
const N = Math.max(1, Number(q.get('n') || 1))
let modo = q.get('modo') || 'andando'
/** `fila=1`: todos en fila mirando a la cámara (rumbo del mapa 0), para mirar caras y pelo de cerca. */
const FILA = q.get('fila') === '1'
const CENTRO = { lat: 40.4153, lon: -3.6845 }
const M_LAT = 1 / 111320
const M_LON = 1 / (111320 * Math.cos((CENTRO.lat * Math.PI) / 180))
const VELOCIDAD = 1.3

const mapa = new maplibregl.Map({
  container: 'mapa',
  style: { version: 8, sources: {}, layers: [{ id: 'fondo', type: 'background', paint: { 'background-color': '#8fa77f' } }] },
  center: [CENTRO.lon, CENTRO.lat],
  zoom: Number(q.get('zoom') || 19),
  pitch: Number(q.get('pitch') || 55),
  bearing: FILA ? 0 : 20,
  attributionControl: false,
  fadeDuration: 0,
})

// Cada jugador gira en su propio círculo de 3 m alrededor de un punto del corro (tú, en el centro).
const jugadores = Array.from({ length: N }, (_, i) => {
  const angulo = (i / Math.max(1, N - 1)) * Math.PI * 2
  const r = i === 0 ? 0 : 5 + (i % 3) * 3
  return {
    clave: i === 0 ? 'yo' : `j${i}`,
    esYo: i === 0,
    x: FILA ? (i - (N - 1) / 2) * 1.1 : Math.cos(angulo) * r,
    y: FILA ? 0 : Math.sin(angulo) * r,
    fase: i * 0.7,
    aspecto: { ...ASPECTO_BASE, mx: MX_IDS[i % MX_IDS.length], items: {} },
  }
})
const lista: JugadorAvatar[] = []
function proveedor(): JugadorAvatar[] {
  lista.length = 0
  const t = performance.now() / 1000
  for (const j of jugadores) {
    const anda = !FILA && (modo === 'andando' || (modo === 'yo' && j.esYo))
    const a = anda ? j.fase + (t * VELOCIDAD) / 3 : j.fase
    const x = FILA ? j.x : j.x + Math.cos(a) * 3
    const y = FILA ? j.y : j.y + Math.sin(a) * 3
    // Rumbo (0 = norte, horario) de la tangente al círculo; en fila, al sur (hacia la cámara).
    const rumbo = FILA ? 180 : ((Math.atan2(-Math.sin(a), Math.cos(a)) * 180) / Math.PI + 360) % 360
    const p = { lat: CENTRO.lat + y * M_LAT, lon: CENTRO.lon + x * M_LON }
    lista.push({ clave: j.clave, ...p, real: p, rumbo, aspecto: j.aspecto, esYo: j.esYo, color: j.esYo ? '#f59e0b' : '#3b82f6', velocidad: anda ? VELOCIDAD : 0 })
  }
  return lista
}

const capa = crearCapaNodosTresD('saga-banco-3d')
capa.dibujarNodos(false)
const comp = crearComplementoDeAvatares({
  proveedor,
  alCambiar: () => undefined,
  pedirFotograma: () => capa.repintar(),
  vista3D: () => true,
})

// Contadores: fotogramas del mapa, tiempo del complemento (colocar y animar) y de la capa entera (incluye el render de three.js).
const medida = { fotogramas: 0, msComplemento: 0, msCapa: 0, desde: performance.now() }
const alRenderizar = comp.alRenderizar.bind(comp)
comp.alRenderizar = (ctx) => {
  const t0 = performance.now()
  alRenderizar(ctx)
  medida.msComplemento += performance.now() - t0
}
// Tiempo de GPU de la capa, si el navegador da el temporizador (EXT_disjoint_timer_query_webgl2).
const gpu = { ms: 0, n: 0, pendientes: [] as WebGLQuery[] }
const renderDeCapa = capa.capa.render.bind(capa.capa)
capa.capa.render = (gl, opciones) => {
  const g = gl as WebGL2RenderingContext
  const ext = g?.getExtension?.('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null
  for (const qq of [...gpu.pendientes]) {
    if (!g.getQueryParameter(qq, g.QUERY_RESULT_AVAILABLE)) continue
    if (ext && !g.getParameter(ext.GPU_DISJOINT_EXT)) {
      gpu.ms += g.getQueryParameter(qq, g.QUERY_RESULT) / 1e6
      gpu.n += 1
    }
    g.deleteQuery(qq)
    gpu.pendientes.splice(gpu.pendientes.indexOf(qq), 1)
  }
  const consulta = ext && gpu.pendientes.length < 4 ? g.createQuery() : null
  if (consulta && ext) g.beginQuery(ext.TIME_ELAPSED_EXT, consulta)
  const t0 = performance.now()
  renderDeCapa(gl, opciones)
  medida.msCapa += performance.now() - t0
  if (consulta && ext) {
    g.endQuery(ext.TIME_ELAPSED_EXT)
    gpu.pendientes.push(consulta)
  }
}
mapa.on('render', () => void (medida.fotogramas += 1))

const cargas: Record<string, number> = {}
let listo = false
mapa.on('load', async () => {
  mapa.addLayer(capa.capa)
  // Los modelos, antes de colgar la capa: así el tiempo de leerlos (descomprimir y decodificar) se mide aparte.
  for (const mx of new Set(jugadores.map((j) => j.aspecto.mx))) {
    const t0 = performance.now()
    await cargarPersonaje(mx, { permitirRed: true })
    cargas[mx] = Math.round(performance.now() - t0)
  }
  capa.anadirComplemento(comp)
  capa.arrancarAnimacion()
  listo = true
})

function reiniciar() {
  medida.fotogramas = 0
  medida.msComplemento = 0
  medida.msCapa = 0
  medida.desde = performance.now()
  gpu.ms = 0
  gpu.n = 0
}
function leer() {
  const s = (performance.now() - medida.desde) / 1000
  const f = Math.max(1, medida.fotogramas)
  const r = capa.renderizador()
  return {
    segundos: s,
    fotogramas: medida.fotogramas,
    fps: medida.fotogramas / s,
    msComplementoPorFotograma: medida.msComplemento / f,
    msCapaPorFotograma: medida.msCapa / f,
    msCapaPorSegundo: medida.msCapa / s,
    msGpuCapaPorFotograma: gpu.n ? gpu.ms / gpu.n : null,
    lienzo: `${mapa.getCanvas().width}x${mapa.getCanvas().height}`,
    recorte: (capa.estadisticas() as { recorte?: unknown }).recorte ?? null,
    llamadas: r?.info.render.calls ?? null,
    triangulos: r?.info.render.triangles ?? null,
    memoria: r ? { ...r.info.memory, programas: r.info.programs?.length ?? null } : null,
    heapMB: (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize
      ? Math.round((performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1e5) / 10
      : null,
  }
}
/** Simula la pestaña oculta (pantalla apagada o la app en segundo plano) o visible otra vez. */
function ocultar(oculta: boolean) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (oculta ? 'hidden' : 'visible') })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => oculta })
  document.dispatchEvent(new Event('visibilitychange'))
}
/** La imagen del lienzo del mapa tal y como acaba de pintarse (con la GPU sin ventana, `page.screenshot` se cuelga). */
function foto(): Promise<string> {
  return new Promise((ok) => {
    mapa.once('render', () => ok(mapa.getCanvas().toDataURL('image/png')))
    mapa.triggerRepaint()
  })
}

;(window as unknown as { __h: unknown }).__h = {
  mapa,
  capa,
  comp,
  listo: () => listo,
  cargas: () => cargas,
  visibles: () => (comp.estadisticas() as { visibles: number }).visibles,
  modo: (m: string) => {
    modo = m
    capa.repintar()
  },
  reiniciar,
  leer,
  ocultar,
  foto,
}
