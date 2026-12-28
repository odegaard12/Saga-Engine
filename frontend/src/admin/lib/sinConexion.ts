/**
 * El panel sin cobertura (28/12): los últimos datos, guardados en este navegador, y el trabajador que guarda la página y el
 * código (`public/sw-panel.js`).
 *
 * La copia es lo último que se vio con la sesión abierta. Vale lo mismo que la sesión (caduca a la vez: nadie ve con ella nada
 * que no viera recargando la página) y se borra al salir, al caducar y si el servidor dice que la sesión ya no vale. No lleva
 * contraseñas. Va en Cache Storage y no en localStorage porque pesa ~100 KB y ahí ya vive la cola de acciones.
 */
import type { AdminArranqueRespuesta, AdminArranqueVivo, AdminReactOverviewResponse } from './adminApi'
import { exportarArranque } from './arranque'
import { getSessionClock } from './adminSessionClock'
import { ultimoEstadoEnVivo } from './estadoEnVivo'
import { calidadDeRed } from './calidadDeRed'
import { pocosDatosActivo } from './pocosDatos'

const CACHE = 'panel-datos-v1'
const CLAVE = '/panel-datos/ultimo'
const ALCANCE = '/admin'

export type CopiaDelPanel = {
  v: 1
  /** De cuándo son los datos (ms). */
  guardadaMs: number
  /** Cuándo deja de valer: el fin de la sesión con la que se vieron (ms). */
  caducaMs: number
  /** Lo que contestó el servidor, con sus huellas: al volver sólo manda lo que haya cambiado. */
  arranque: AdminArranqueRespuesta
  /** La vista general tal como estaba en pantalla. */
  vista: AdminReactOverviewResponse
  vivo: AdminArranqueVivo | null
  vivoMs: number
}

const almacen = () => (globalThis as { caches?: CacheStorage }).caches

/** Guarda lo que se está viendo. `desdeMs`: de cuándo son (sin red sigue siendo la hora de la última vez que hubo). */
export async function guardarCopia(vista: AdminReactOverviewResponse, desdeMs = Date.now()): Promise<boolean> {
  const arranque = exportarArranque()
  if (!arranque || !almacen()) return false
  const { perfiles, serverTs, pedidoMs, avisos } = ultimoEstadoEnVivo()
  try {
    const cache = await almacen()!.open(CACHE)
    // Se mira al final: si entretanto se ha salido, no se vuelve a escribir lo que se acaba de borrar.
    const caducaMs = getSessionClock().expiresAt * 1000
    if (caducaMs <= Date.now()) return false
    const copia: CopiaDelPanel = {
      v: 1,
      guardadaMs: desdeMs,
      caducaMs,
      arranque,
      vista,
      vivo: perfiles ? { status: 'ok', profiles: perfiles, server_ts: serverTs ?? undefined, a: avisos ?? undefined } : null,
      vivoMs: pedidoMs,
    }
    await cache.put(CLAVE, new Response(JSON.stringify(copia), { headers: { 'Content-Type': 'application/json' } }))
    return true
  } catch {
    return false // Sin sitio o en privado: el panel sigue igual, sólo que no abrirá sin red.
  }
}

/** La copia si aún vale; si caducó o no se entiende, se borra. */
export async function leerCopia(ahoraMs = Date.now()): Promise<CopiaDelPanel | null> {
  try {
    const caja = almacen()
    if (!caja || !(await caja.has(CACHE))) return null
    const r = await (await caja.open(CACHE)).match(CLAVE)
    const copia = r ? ((await r.json()) as CopiaDelPanel) : null
    if (copia?.v === 1 && copia.caducaMs > ahoraMs && copia.vista?.status === 'ok' && copia.arranque) return copia
  } catch {
    // Copia rota o almacenamiento bloqueado: como si no la hubiera.
  }
  await borrarCopia()
  return null
}

export async function borrarCopia() {
  try {
    await almacen()?.delete(CACHE)
  } catch {
    // Sin almacenamiento no hay nada guardado.
  }
}

let preparado = false

/**
 * Deja guardados la página y el código para abrir sin red. Se llama con el panel ya funcionando. Con buena red se guarda
 * entero (~420 KB en total, una vez por versión); con poca o con «Pocos datos», sólo lo que ya se había bajado.
 */
export async function prepararSinConexion() {
  if (preparado || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  const entrada = document.querySelector<HTMLScriptElement>('script[type="module"][src^="/assets/"]')?.getAttribute('src')
  const todos = (document.querySelector<HTMLMetaElement>('meta[name="panel-ficheros"]')?.content || '').split(' ').filter(Boolean)
  // En desarrollo, o entrando por la página del jugador, no hay lista: no se guarda nada.
  if (!entrada || todos.length === 0) return
  preparado = true
  try {
    // No vale `serviceWorker.ready`: en un móvil que también juega puede ser el trabajador del jugador (alcance `/`).
    const registro = await navigator.serviceWorker.register('/sw-panel.js', { scope: ALCANCE, updateViaCache: 'none' })
    const trabajador = registro.active ?? registro.waiting ?? registro.installing
    const entero = calidadDeRed() === 'buena' && !pocosDatosActivo()
    const bajados = new Set(performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname))
    const ficheros = entero ? todos : todos.filter((f) => bajados.has(f))
    trabajador?.postMessage({ tipo: 'guardar', entrada, ficheros, todos })
  } catch {
    preparado = false
  }
}
