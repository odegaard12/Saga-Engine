import { loadInventorySnapshot } from './inventory'
import { abrirBaseConLimite, cuerpoDeSincronizacion } from './missionPack'
import { contarPendientes, subir } from './cola'
import { conexionAhorradora } from './redEstado'

export type SagaSyncStatus = 'online' | 'offline' | 'syncing' | 'error'

export type SagaQueuedEvent = {
  client_event_id: string
  type: string
  user: string
  node_id?: string
  team_id?: string
  source?: string
  payload?: Record<string, unknown>
  created_at: string
  /** Envíos hechos, incluidos los que se perdieron por no haber cobertura. */
  attempts: number
  /**
   * Veces que el SERVIDOR contestó rechazando este evento.
   *
   * Va aparte de `attempts` a propósito: quedarse sin red no es que el evento
   * esté mal, y tirar la cola por eso sería romper justo el modo sin conexión.
   */
  rejections?: number
  last_attempt_at?: string
  last_error?: string
}

export type SagaCachedGamePayload = {
  user: string
  cached_at: string
  payload: unknown
}

export type SagaOfflineSnapshot = {
  user: string
  sync_status: SagaSyncStatus
  updated_at: string
  last_successful_sync_at?: string
  cached_game?: SagaCachedGamePayload
  queued_events: SagaQueuedEvent[]
}

const STORAGE_PREFIX = 'saga:offline:'
const QUEUE_LIMIT = 200

function nowIso(): string {
  return new Date().toISOString()
}

function safeJsonParse<T>(value: string | null, fallback: T): T {
  if (!value) return fallback

  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage
  } catch {
    return false
  }
}

function storageKey(user: string): string {
  const normalized = String(user || 'anonymous').trim() || 'anonymous'
  return `${STORAGE_PREFIX}${normalized}`
}

export function createClientEventId(prefix = 'evt'): string {
  const cryptoObj = typeof crypto !== 'undefined' ? crypto : undefined
  const random =
    cryptoObj && 'randomUUID' in cryptoObj
      ? cryptoObj.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`

  return `${prefix}_${random}`
}

export function emptyOfflineSnapshot(user: string): SagaOfflineSnapshot {
  return {
    user,
    sync_status:
      typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online',
    updated_at: nowIso(),
    queued_events: [],
  }
}

export function loadOfflineSnapshot(user: string): SagaOfflineSnapshot {
  const fallback = emptyOfflineSnapshot(user)

  if (!hasLocalStorage()) {
    return fallback
  }

  const loaded = safeJsonParse<SagaOfflineSnapshot>(
    window.localStorage.getItem(storageKey(user)),
    fallback
  )

  return {
    ...fallback,
    ...loaded,
    user,
    queued_events: Array.isArray(loaded.queued_events) ? loaded.queued_events : [],
  }
}

export function saveOfflineSnapshot(snapshot: SagaOfflineSnapshot): SagaOfflineSnapshot {
  const cleanSnapshot: SagaOfflineSnapshot = {
    ...snapshot,
    updated_at: nowIso(),
    queued_events: snapshot.queued_events.slice(-QUEUE_LIMIT),
  }

  if (hasLocalStorage()) {
    try {
    window.localStorage.setItem(storageKey(cleanSnapshot.user), JSON.stringify(cleanSnapshot))
    } catch (e) { console.warn('Storage quota exceeded', e); }
  }

  return cleanSnapshot
}

// Aqui vivian el encolado, los reintentos y el armado del envio de la
// SEGUNDA cola, la de localStorage. La cola es una: se usa por cola.ts (que
// también muda lo que quedase en la vieja) y la guarda missionPack.ts.
// Lo que queda de este fichero es el estado de sincronizacion que se pinta
// en pantalla, la partida guardada y las fotos pendientes.

let nextAllowedSyncTime = 0;

export async function flushOfflineEvents(
  user: string,
  _syncEndpoint = '/api/events/sync',
  fetchImpl: typeof fetch = fetch
): Promise<SagaOfflineSnapshot> {
  // La cola primero, y siempre: tiene su propia espera tras un fallo de red (missionPack.ts, de 3 s a 1 min). Antes
  // la de aquí abajo la saltaba también, y por eso el reintento de un avance y «Sincronizar» subían antes la cola
  // por su cuenta: dos subidas seguidas.
  const resultado: { status: 'ok' | 'error'; mochilaSubida?: boolean } =
    await subir(user).catch(() => ({ status: 'error' as const }))

  // La mochila ya viajó con la cola y entró todo (revisión 19/10): subirla otra vez justo detrás era otra petición
  // con la mochila entera por la misma barra. Se apunta como subida la de AHORA, que es la que queda en el
  // servidor tras gastar él lo que gastaron los nodos.
  if (resultado.mochilaSubida) mochilaYaSubida.set(user, huellaDeLaMochila(loadInventorySnapshot(user)))

  // Debouncing: si estamos en cooldown por fallo de red, ni fotos ni mochila
  if (Date.now() < nextAllowedSyncTime) {
    return loadOfflineSnapshot(user)
  }

  if (resultado.status === 'error') {
    nextAllowedSyncTime = Date.now() + 15000 // Cooldown de 15 segundos
  } else {
    nextAllowedSyncTime = 0
  }

  // Las fotos y la mochila van por su cuenta y no bloquean: si fallan, se
  // reintentan en el siguiente ciclo.
  void flushOfflinePhotos(user, fetchImpl).catch(() => {})
  // 26/10: las fotos originales (máxima calidad) que esperan buena red, después de las ligeras.
  void import('./fotoEnDosPasos').then((m) => m.subirOriginalesPendientes(user, fetchImpl)).catch(() => {})
  void syncInventoryToServer(user, fetchImpl).catch(() => {})

  const updatedSnapshot = loadOfflineSnapshot(user)

  return saveOfflineSnapshot({
    ...updatedSnapshot,
    sync_status: resultado.status === 'ok' ? 'online' : 'error',
    last_successful_sync_at:
      resultado.status === 'ok' ? nowIso() : updatedSnapshot.last_successful_sync_at,
  })
}

/**
 * Sync the player's inventory snapshot to the server independently of event queues.
 * This ensures the Admin panel can always see current inventory even when offline events are empty.
 */
/**
 * Huella de la mochila ya subida, para no volver a mandar lo mismo.
 *
 * Vive en memoria a propósito: tras recargar la aplicación se sube una vez y
 * ya, que es barato y evita depender de que el servidor y el móvil coincidan
 * en algo guardado.
 */
const mochilaYaSubida = new Map<string, string>()

function huellaDeLaMochila(snapshot: unknown): string {
  try {
    return JSON.stringify(snapshot)
  } catch {
    // Si no se puede serializar, se manda: más vale de sobra que de menos.
    return `sin-huella-${Date.now()}`
  }
}

/**
 * Sube la mochila, y sólo si ha cambiado.
 *
 * Esto salía en CADA vuelta del ciclo de sincronización —cada 30 segundos— con
 * la mochila entera dentro, cambiara o no. Una mochila no cambia sola: cambia
 * al recoger un objeto o al forjar, y eso pasa un puñado de veces en toda la
 * ruta. El resto eran 120 peticiones por hora y por móvil para decirle al
 * servidor exactamente lo que ya sabía.
 *
 * `forzar` lo usa el avance de un nodo que exige objeto: ahí sí hay que
 * asegurarse de que el servidor tiene la última, porque valida con ella.
 */
export async function syncInventoryToServer(
  user: string,
  fetchImpl: typeof fetch = fetch,
  { forzar = false }: { forzar?: boolean } = {}
): Promise<void> {
  const inventorySnapshot = loadInventorySnapshot(user)
  if (!inventorySnapshot || !inventorySnapshot.items?.length) return

  const huella = huellaDeLaMochila(inventorySnapshot)
  if (!forzar && mochilaYaSubida.get(user) === huella) return
  // Con avances en cola, la mochila sube con ellos (en la misma llamada): subirla también aparte es gastar datos
  // dos veces (revisión 19/10).
  if (!forzar && (await contarPendientes(user)) > 0) return

  // Un nodo que exige objeto espera a que esto termine antes de validar, así
  // que si se cuelga se cuelga el avance. Se corta pronto: la mochila vuelve a
  // subir en la siguiente sincronización.
  const abortar = new AbortController()
  const corte = setTimeout(() => abortar.abort(), 6000)

  try {
    const respuesta = await fetchImpl('/api/events/sync', {
      method: 'POST',
      signal: abortar.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        cuerpoDeSincronizacion({ user, events: [], mochila: inventorySnapshot })
      ),
    })

    // Sólo se da por subida si el servidor dijo que sí. Con un fallo se
    // reintenta en la siguiente vuelta, que es justo lo que hace falta cuando
    // se forja algo sin cobertura.
    if (respuesta.ok) mochilaYaSubida.set(user, huella)
  } catch {
    // Silencio a propósito: es de fondo y se reintenta.
  } finally {
    clearTimeout(corte)
  }
}

// ==========================================
// OFFLINE PHOTOS (INDEXEDDB)
// ==========================================

export type OfflinePhoto = {
  id: string
  user: string
  image_data_url: string
  /** 200 px de la misma foto: es lo que pinta el mapa mientras espera (la entera pesa ~50 MB al decodificarla). */
  miniatura_data_url?: string
  /** Sin GPS al hacerla: sin coordenadas, el servidor usa la última posición en vivo. */
  lat?: number
  lon?: number
  note?: string
  stage_id?: string
  stage_title?: string
  /** Intentos de subida fallidos (red, servidor caído, sin posición). */
  intentos?: number
  /** No se vuelve a intentar antes de esta hora (ms). */
  proximo_intento_ms?: number
  /** El servidor la rechazó y no la va a aceptar nunca: no se reintenta. */
  fallida?: boolean
  motivo_fallo?: MotivoDeFotoFallida
}

export type MotivoDeFotoFallida = 'rechazada' | 'demasiado_grande' | 'cupo_lleno'

/** Lo que se hace con una foto de la cola según lo que contestó el servidor. */
export type DecisionDeSubida =
  | { accion: 'borrar' }
  | { accion: 'fallida'; motivo: MotivoDeFotoFallida }
  | { accion: 'esperar_sesion'; esperaMs: number }
  | { accion: 'reintentar'; esperaMs: number }

/** Cuánto se espera tras el primer fallo; se dobla en cada intento. */
export const ESPERA_FOTO_INICIAL_MS = 15_000
/** Nunca más de esto entre dos intentos de la misma foto. */
export const ESPERA_FOTO_MAXIMA_MS = 30 * 60_000
/** Con la sesión caducada se espera a que la app la renueve (lo hace al cargar la partida). */
export const ESPERA_SESION_MS = 60_000
/** Una subida de foto por la cola no puede tener el candado más que esto. */
export const TIEMPO_SUBIDA_FOTO_MS = 45_000

/**
 * Qué hacer con una foto de la cola según el estado HTTP (`null` = no llegó:
 * sin red o se cortó por tiempo).
 *
 * Antes cualquier fallo se reintentaba en cada ciclo, para siempre: una foto
 * demasiado grande (413), rechazada (400) o con el cupo lleno (429) atascaba la
 * cola entera y gastaba datos y batería cada 30 s toda la ruta, sin que el
 * jugador supiera nada. Ahora:
 *
 * - 2xx: subida, se borra del móvil.
 * - 400/413/415/422/429: el servidor no la va a aceptar nunca. Fallida, se
 *   avisa y no se reintenta.
 * - 401/403: la sesión caducó. No cuenta como intento: se espera a que la app
 *   la renueve.
 * - El resto (sin red, 409 sin posición todavía, 5xx): se reintenta con espera
 *   creciente (15 s, 30 s, 1 min… hasta 30 min).
 *
 * 22/10: un 429 no siempre es el cupo. También lo da el limitador general por IP
 * (main.py, «rate limit exceeded» con Retry-After), que se pasa solo; darlo por
 * definitivo dejaba sin subir fotos buenas tras una ráfaga. Sólo es «cupo lleno»
 * con el detalle del cupo (field_proofs.py) o sin saber nada más (como antes).
 */
export const DETALLE_CUPO_DE_FOTOS = 'photo quota exceeded'

export function decidirTrasSubida(
  estado: number | null,
  intentosPrevios: number,
  respuesta: { detalle?: string | null; retryAfterMs?: number | null } = {}
): DecisionDeSubida {
  if (estado !== null && estado >= 200 && estado < 300) return { accion: 'borrar' }
  if (estado === 413) return { accion: 'fallida', motivo: 'demasiado_grande' }
  const esElCupo =
    respuesta.retryAfterMs == null && (!respuesta.detalle || respuesta.detalle === DETALLE_CUPO_DE_FOTOS)
  if (estado === 429 && esElCupo) return { accion: 'fallida', motivo: 'cupo_lleno' }
  if (estado === 400 || estado === 415 || estado === 422) return { accion: 'fallida', motivo: 'rechazada' }
  if (estado === 401 || estado === 403) return { accion: 'esperar_sesion', esperaMs: ESPERA_SESION_MS }
  const intentos = Math.max(0, Math.round(intentosPrevios || 0))
  const creciente = Math.min(ESPERA_FOTO_MAXIMA_MS, ESPERA_FOTO_INICIAL_MS * 2 ** Math.min(intentos, 12))
  return { accion: 'reintentar', esperaMs: Math.max(creciente, respuesta.retryAfterMs || 0) }
}

// Con tiempo máximo y un reintento, como la de la cola (auditoría 23/10: en iPhone `open` a veces no contesta).
// 14/11: CADA operación abre su conexión y TIENE que cerrarla al acabar (`tx.oncomplete` / `onerror` / `onabort`): ninguna lo hacía
// y cada sondeo de fotos dejaba una conexión de IndexedDB abierta (medido: +6 conexiones cada 100 s con la app quieta).
function getPhotoDb(): Promise<IDBDatabase> {
  return abrirBaseConLimite('SagaOfflinePhotos', 1, (db) => {
    if (!db.objectStoreNames.contains('photos')) {
      db.createObjectStore('photos', { keyPath: 'id' })
    }
  })
}

/**
 * Guarda una foto para subirla después.
 *
 * `id` es el `client_proof_id`: si la subida directa ya lo usó, la de la cola
 * manda el MISMO y el servidor reconoce la foto en vez de duplicarla (por si la
 * primera sí llegó y sólo se perdió la respuesta).
 */
export async function saveOfflinePhoto(
  photo: Omit<OfflinePhoto, 'id'> & { id?: string }
): Promise<string> {
  const id = photo.id && eFotoPendente(photo.id) ? photo.id : createClientEventId('photo')
  const miniatura =
    photo.miniatura_data_url ?? (await import('./fotoEnDosPasos').then((m) => m.miniaturaDeFoto(photo.image_data_url)).catch(() => ''))
  const db = await getPhotoDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite')
    const store = tx.objectStore('photos')
    store.put({ ...photo, ...(miniatura ? { miniatura_data_url: miniatura } : {}), id })
    tx.oncomplete = () => {
      db.close()
      resolve(id)
    }
    tx.onerror = tx.onabort = () => {
      db.close()
      reject(tx.error || new Error('Transaction aborted'))
    }
  })
}

/**
 * Las fotos que aun no han subido.
 *
 * Se pintan igual que las demas mientras esperan: sin esto el jugador hace la
 * foto en el monte, no aparece por ningun lado, y da por hecho que ha fallado.
 */
export async function listarFotosPendentes(user: string): Promise<OfflinePhoto[]> {
  const db = await getPhotoDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readonly')
    const store = tx.objectStore('photos')
    const request = store.getAll()
    request.onsuccess = () => {
      const all = request.result as OfflinePhoto[]
      resolve(all.filter((p) => p.user === user))
    }
    request.onerror = () => reject(request.error)
    tx.oncomplete = () => db.close()
    tx.onerror = tx.onabort = () => {
      db.close()
      reject(tx.error || new Error('Transaction aborted'))
    }
  })
}

/** Los ids de las fotos pendientes, sin leer las fotos (24/12: cada 30 s se leían enteras: 35 MB con cinco). */
export async function idsDeFotosPendentes(): Promise<string[]> {
  const db = await getPhotoDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readonly')
    const request = tx.objectStore('photos').getAllKeys()
    tx.oncomplete = () => {
      db.close()
      resolve(request.result.map(String))
    }
    tx.onerror = tx.onabort = () => {
      db.close()
      reject(tx.error || new Error('Transaction aborted'))
    }
  })
}

/** UNA foto pendiente, entera. */
async function leerFotoPendente(id: string): Promise<OfflinePhoto | undefined> {
  const db = await getPhotoDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readonly')
    const request = tx.objectStore('photos').get(id)
    tx.oncomplete = () => {
      db.close()
      resolve(request.result as OfflinePhoto | undefined)
    }
    tx.onerror = tx.onabort = () => {
      db.close()
      reject(tx.error || new Error('Transaction aborted'))
    }
  })
}

/** La foto entera de una pendiente ('' si ya no está). La lista del mapa sólo lleva su miniatura: para verla o bajarla, esto. */
export async function enteraDeLaPendiente(id: string): Promise<string> {
  if (!eFotoPendente(id)) return ''
  return leerFotoPendente(id).then((foto) => foto?.image_data_url || '').catch(() => '')
}

/**
 * Hasta cuándo no toca cada foto de la cola, para no leerla (4-10 MB) cada 30 s sólo por verlo. `Infinity`: el servidor
 * la rechazó, o la está subiendo la propia cámara.
 */
const noAntesDe = new Map<string, number>()
const citaDe = (foto: OfflinePhoto) => (foto.fallida ? Infinity : foto.proximo_intento_ms || 0)

/** 24/12: mientras la cámara la sube directa, la cola no la toca: con una barra, dos subidas a la vez no llegan ninguna. */
export function apartarDeLaCola(id: string, apartada: boolean): void {
  if (apartada) noAntesDe.set(id, Infinity)
  else noAntesDe.delete(id)
}

async function updateOfflinePhoto(photo: OfflinePhoto): Promise<void> {
  noAntesDe.set(photo.id, citaDe(photo))
  const db = await getPhotoDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite')
    const store = tx.objectStore('photos')
    // 24/12: sólo si sigue ahí. La borró el jugador (o ya subió por otro lado) mientras se intentaba subir, y apuntar el
    // fallo la resucitaba: una foto borrada acababa subiendo y a la vista del grupo.
    const previa = store.get(photo.id)
    previa.onsuccess = () => {
      if (previa.result) store.put(photo)
    }
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = tx.onabort = () => {
      db.close()
      reject(tx.error || new Error('Transaction aborted'))
    }
  })
}

async function deleteOfflinePhoto(id: string): Promise<void> {
  const db = await getPhotoDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite')
    const store = tx.objectStore('photos')
    store.delete(id)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = tx.onabort = () => {
      db.close()
      reject(tx.error || new Error('Transaction aborted'))
    }
  })
}

/**
 * Fotos pendientes que el jugador borró. Si una estaba subiendo en ese momento, la subida terminaba igual y la foto
 * quedaba en el servidor (el borrado por el id local `photo_…` da 404) y se volvía a pintar. Quien sube mira aquí al
 * acabar: si estaba cancelada, la borra con el id del servidor y no la pinta. En memoria: una subida en marcha muere
 * con la página.
 */
const fotosCanceladas = new Set<string>()

/** ¿El jugador borró esta foto pendiente? Contesta una vez: después ya no queda nada que hacer. */
export function consumirCancelacionDeFoto(id: string): boolean {
  return fotosCanceladas.delete(id)
}

/** Borra una foto que todavia no habia subido: no existe en el servidor. */
export async function borrarFotoPendente(id: string): Promise<void> {
  await deleteOfflinePhoto(id).catch(() => {})
}

/**
 * El JUGADOR borra una foto pendiente. Aparte de `borrarFotoPendente`, que también la usa la propia subida al quitar
 * la copia que ya sobra: si eso la apuntase como cancelada, la cola que la estuviera subiendo a la vez (el servidor
 * no la duplica) borraría en el servidor una foto buena.
 */
export async function cancelarFotoPendente(user: string, id: string): Promise<void> {
  fotosCanceladas.add(id)
  // Pudo llegar en un intento cuya respuesta se perdió: en el servidor se borra con este mismo id (si no está, da 404).
  encolarBorradoDeFoto(user, id)
  await borrarFotoPendente(id)
}

/** Los ids de las fotos guardadas en el movil empiezan asi. */
export function eFotoPendente(id: string): boolean {
  return String(id || '').startsWith('photo_')
}

// ---- Borrados que no llegaron al servidor -----------------------------
//
// Borrar una foto sin cobertura daba "load failed" y no borraba nada, asi que
// el jugador lo intentaba una y otra vez. Se apuntan y se ejecutan cuando
// vuelva la red.
const CLAVE_BORRADOS = 'saga:fotos-por-borrar:'

function lerBorradosPendentes(user: string): string[] {
  if (!hasLocalStorage()) return []
  return safeJsonParse<string[]>(window.localStorage.getItem(CLAVE_BORRADOS + user), [])
}

function gardarBorradosPendentes(user: string, ids: string[]) {
  if (!hasLocalStorage()) return
  try {
    window.localStorage.setItem(CLAVE_BORRADOS + user, JSON.stringify(ids.slice(-100)))
  } catch {
    /* sin sitio: se pierde el apunte, no la partida */
  }
}

export function encolarBorradoDeFoto(user: string, proofId: string) {
  const ids = lerBorradosPendentes(user)
  if (ids.includes(proofId)) return
  gardarBorradosPendentes(user, [...ids, proofId])
}

/**
 * Revisión 19/10: con espera creciente y sin insistir en lo imposible. Antes un 403 o un 5xx que no se arreglaba
 * repetía los DELETE en cada ciclo de 30 s toda la ruta.
 */
let borradosEsperaMs = 0
let borradosSiguiente = 0
const BORRADOS_ESPERA_MAXIMA_MS = 15 * 60_000

/** Un DELETE colgado (una barra que no contesta) no puede dejar la vuelta abierta para siempre. */
const TIEMPO_BORRADO_FOTO_MS = 15_000

async function flushBorradosDeFotos(user: string, fetchImpl: typeof fetch = fetch) {
  const ids = lerBorradosPendentes(user)
  if (!ids.length || Date.now() < borradosSiguiente) return

  const quedan: string[] = []
  let fallo = false
  let borradas = 0
  for (const id of ids) {
    if (fallo) {
      // Sin red a la primera: los demás ni se intentan (cada uno despertaría la radio para nada).
      quedan.push(id)
      continue
    }
    const abortar = new AbortController()
    const corte = setTimeout(() => abortar.abort(), TIEMPO_BORRADO_FOTO_MS)
    try {
      const res = await fetchImpl(
        `/api/field-proofs/${encodeURIComponent(id)}?user=${encodeURIComponent(user)}`,
        { method: 'DELETE', signal: abortar.signal }
      )
      // Hecho (2xx), ya no está (404) o no vale (otros 4xx): no se reintenta. Sí 401/403 (la sesión vuelve), 408 y 429.
      const reintentable = [401, 403, 408, 429].includes(res.status) || res.status >= 500
      const definitivo = res.ok || (res.status >= 400 && !reintentable)
      if (res.ok) borradas += 1
      if (!definitivo) {
        quedan.push(id)
        fallo = true
      }
    } catch {
      quedan.push(id)
      fallo = true
    } finally {
      clearTimeout(corte)
    }
  }
  // Se relee al final: mientras iban los DELETE el jugador pudo apuntar otro borrado, y escribir sólo `quedan` lo
  // pisaba (la foto volvía a salir y no se borraba nunca). Se quitan los hechos de la lista de AHORA.
  const hechos = new Set(ids.filter((id) => !quedan.includes(id)))
  gardarBorradosPendentes(
    user,
    lerBorradosPendentes(user).filter((id) => !hechos.has(id))
  )
  borradosEsperaMs = fallo ? Math.min(BORRADOS_ESPERA_MAXIMA_MS, borradosEsperaMs ? borradosEsperaMs * 2 : 30_000) : 0
  borradosSiguiente = fallo ? Date.now() + borradosEsperaMs : 0
  if (borradas) avisarCambioDeFotos(user)
}

/** La lista de fotos ha cambiado: la pantalla la vuelve a leer. */
function avisarCambioDeFotos(user: string) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('saga:foto-subida', { detail: { user } }))
}

/**
 * Una subida cada vez.
 *
 * Esto lo llaman varios sitios a la vez -el ciclo de sincronizacion, el final
 * de la cola de eventos, el refresco-. Sin candado, dos vueltas simultaneas
 * subian la MISMA foto antes de que la primera llegase a borrarla del movil, y
 * en el servidor aparecia repetida dos y tres veces. Y la copia de mas ya no se
 * podia quitar desde el movil.
 *
 * El candado caduca: cada subida tiene su tiempo máximo, pero si algo se queda
 * colgado por debajo (IndexedDB que no contesta) la cola no puede quedarse
 * cerrada para siempre.
 */
let subindoFotosDesde = 0
// 24/12: se renueva con cada foto (la más lenta tarda hasta 3 min): antes era para todas, y a la cuarta entraba otra vuelta.
const CANDADO_DE_FOTOS_MAXIMO_MS = 4 * 60_000

/** Avisa a la pantalla de que hay fotos que no van a subir. */
function avisarFotoFallida(user: string, foto: OfflinePhoto) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent('saga:foto-fallida', {
      detail: { user, id: foto.id, motivo: foto.motivo_fallo },
    })
  )
}

/** Las fotos que el servidor rechazó para siempre, para enseñárselas al jugador. */
export async function listarFotosFallidas(user: string): Promise<OfflinePhoto[]> {
  const fotos = await listarFotosPendentes(user).catch(() => [])
  return fotos.filter((foto) => foto.fallida)
}

type SubidaDeFoto = {
  /** Estado HTTP, o null si no llegó. */
  estado: number | null
  /** El id que le dio el servidor: con él se borra si el jugador la canceló mientras subía. */
  idDelServidor?: string
  detalle?: string | null
  retryAfterMs?: number | null
  /** No se intentó (2G/ahorro de datos y sin versión ligera): se queda en la cola sin gastar un intento. */
  saltada?: boolean
}

/** Subida de UNA foto de la cola, con su tiempo máximo. */
async function subirFotoDeLaCola(photo: OfflinePhoto, fetchImpl: typeof fetch): Promise<SubidaDeFoto> {
  const abortar = typeof AbortController !== 'undefined' ? new AbortController() : null
  // 26/10: primero la LIGERA, binaria; la original queda apuntada y sube sola con buena red (fotoEnDosPasos.ts).
  const dosPasos = await import('./fotoEnDosPasos')
  const binaria = await dosPasos
    .prepararSubidaBinaria({ ...photo, client_proof_id: photo.id })
    .catch(() => null)
  // 15/11: con 2G / ahorro de datos sube la LIGERA (poca cosa); sólo se espera si no hay ligera y habría que mandar la
  // foto entera en JSON (la original pesada la gobierna fotoEnDosPasos con `redBuenaParaOriginales`).
  if (!binaria && conexionAhorradora()) return { estado: null, saltada: true }
  const corte = setTimeout(() => abortar?.abort(), binaria ? binaria.tiempoMs : TIEMPO_SUBIDA_FOTO_MS)
  try {
    const cuerpo: Record<string, unknown> = {
      user: photo.user,
      image_data_url: photo.image_data_url,
      note: photo.note,
      stage_id: photo.stage_id,
      stage_title: photo.stage_title,
      client_proof_id: photo.id,
    }
    if (typeof photo.lat === 'number' && typeof photo.lon === 'number') {
      cuerpo.lat = photo.lat
      cuerpo.lon = photo.lon
    }
    const response = binaria
      ? await fetchImpl(binaria.url, {
          method: 'POST',
          headers: { 'Content-Type': binaria.blob.type || 'image/jpeg', Accept: 'application/json' },
          body: binaria.blob,
          signal: abortar?.signal,
        })
      : await fetchImpl('/api/field-proofs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cuerpo),
          signal: abortar?.signal,
        })
    const respuesta = (await response.json().catch(() => null)) as {
      detail?: unknown
      proof?: { id?: unknown; es_original?: unknown }
    } | null
    // La ligera llegó: la original (la que está en la cola) se apunta ANTES de que la cola borre la foto.
    if (binaria?.ligera && response.ok && respuesta?.proof?.es_original !== true) {
      await dosPasos.guardarOriginalPendiente(photo.user, photo.id, photo.image_data_url).catch(() => {})
    }
    const retryAfter = Number(response.headers?.get('Retry-After'))
    return {
      estado: response.status,
      idDelServidor: typeof respuesta?.proof?.id === 'string' ? respuesta.proof.id : undefined,
      detalle: typeof respuesta?.detail === 'string' ? respuesta.detail : null,
      retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : null,
    }
  } catch {
    return { estado: null }
  } finally {
    clearTimeout(corte)
  }
}

/**
 * 10/12: volvió la red (o una petición llegó tras un fallo): las fotos que esperaban una cita lejana (hasta 30 min de
 * espera creciente tras intentos con mala cobertura) se citan para dentro de `ESPERA_FOTO_INICIAL_MS` como mucho. Sin
 * esto, un rato de barra mala dejaba fotos buenas esperando media hora con la red ya disponible. Los intentos ya hechos
 * se conservan (un fallo vuelve a alargar la espera) y una ráfaga de «online» no mete más de un intento cada 15 s.
 * Devuelve cuántas adelantó.
 */
export async function adelantarReintentosDeFotos(user: string): Promise<number> {
  const photos = await listarFotosPendentes(user).catch(() => [])
  const tope = Date.now() + ESPERA_FOTO_INICIAL_MS
  let adelantadas = 0
  for (const photo of photos) {
    if (photo.fallida || !photo.proximo_intento_ms || photo.proximo_intento_ms <= tope) continue
    await updateOfflinePhoto({ ...photo, proximo_intento_ms: tope }).catch(() => {})
    adelantadas += 1
  }
  return adelantadas
}

export async function flushOfflinePhotos(user: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  void flushBorradosDeFotos(user, fetchImpl).catch(() => {})

  // Primero los avances (revisión 19/10): una foto son cientos de KB, y con una barra de 2G se comía la poca red que
  // había mientras el nodo del jugador seguía sin subir. Con «ahorro de datos» o 2G sólo sube la ligera (ver arriba).
  if ((await contarPendientes(user).catch(() => 0)) > 0) return

  const ahora = Date.now()
  if (subindoFotosDesde && ahora - subindoFotosDesde < CANDADO_DE_FOTOS_MAXIMO_MS) return
  subindoFotosDesde = ahora

  try {
    // 24/12: de una en una, leída justo antes de subirla: todas a la vez son decenas de MB en memoria.
    for (const id of await idsDeFotosPendentes().catch(() => [])) {
      if (Date.now() < (noAntesDe.get(id) ?? 0)) continue
      const photo = await leerFotoPendente(id).catch(() => undefined)
      if (!photo || photo.user !== user) continue
      noAntesDe.set(id, citaDe(photo))
      if (Date.now() < citaDe(photo)) continue
      // La borró el jugador y su fila sigue ahí: no se sube.
      if (consumirCancelacionDeFoto(photo.id)) {
        await deleteOfflinePhoto(photo.id).catch(() => {})
        continue
      }

      subindoFotosDesde = Date.now()
      const subida = await subirFotoDeLaCola(photo, fetchImpl)
      if (subida.saltada) continue // esperando mejor red: ni cuenta intento ni se da por fallida
      // El jugador la borró mientras subía. Haya llegado o no (la respuesta se pierde con una barra), se borra también
      // allí: con el id del servidor o, sin respuesta, con el del móvil. Y no se pinta.
      if (consumirCancelacionDeFoto(photo.id)) {
        await deleteOfflinePhoto(photo.id).catch(() => {})
        encolarBorradoDeFoto(user, subida.idDelServidor || photo.id)
        void flushBorradosDeFotos(user, fetchImpl).catch(() => {})
        continue
      }
      const estado = subida.estado
      const decision = decidirTrasSubida(estado, photo.intentos || 0, subida)

      if (decision.accion === 'borrar') {
        await deleteOfflinePhoto(photo.id).catch(() => {})

        /**
         * Avisar en cuanto sube, o se ve dos veces.
         *
         * La copia local se pinta mientras espera, y la de verdad llega
         * cuando sube. Si nadie avisa, la pantalla se queda con las dos
         * -"fotos de campo 1/2", la misma foto repetida- hasta el siguiente
         * refresco, o para siempre si ya no viene ninguno.
         */
        avisarCambioDeFotos(user)
        continue
      }

      if (decision.accion === 'fallida') {
        const fallida = { ...photo, fallida: true, motivo_fallo: decision.motivo }
        await updateOfflinePhoto(fallida).catch(() => {})
        avisarFotoFallida(user, fallida)
        continue
      }

      if (decision.accion === 'esperar_sesion') {
        // Sin contar intento, y sin probar las demás: todas darían lo mismo.
        await updateOfflinePhoto({ ...photo, proximo_intento_ms: Date.now() + decision.esperaMs }).catch(
          () => {}
        )
        break
      }

      await updateOfflinePhoto({
        ...photo,
        intentos: (photo.intentos || 0) + 1,
        proximo_intento_ms: Date.now() + decision.esperaMs,
      }).catch(() => {})
      // Sin red no tiene sentido seguir con las demás en esta vuelta.
      if (estado === null) break
    }
  } finally {
    subindoFotosDesde = 0
  }
}
