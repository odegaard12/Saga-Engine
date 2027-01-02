import type { PlayerGamePayload, PlayerStage, PublicConfig } from '../../types/player'
import {
  devolverObjetoGastado,
  loadInventorySnapshot,
  markInventoryItemUsed,
  type InventoryItem,
  type InventorySnapshot,
} from './inventory'
import {
  esFalloDeRed,
  notarAccesoCaducado,
  notarPerfilNoExiste,
  notarAccesoValido,
  notarFalloDePeticion,
  notarRespuesta,
  sinCoberturaAhora,
} from './redEstado'
import { desfaseDeLaMuestra, horaDelServidorAhora, leerMuestraDeReloj } from './relojDelServidor'
import { marcarBajarAlServidor } from './bajarAlServidor'
import { cuerpoGzip } from './peticiones'
import { limpiarRevision, elegirConfigParaGuardar } from './revisiones'
import { countOwnedItems, readStageItemRequirement } from '../rewards/stageItemRequirement'
import { configDelNodo } from '../configDelNodo'
import { sha256Hex } from '../utils/sha256'
import { normalizarCodigo } from './clasificarQr'
import { esPartidaValida } from '../../shared/formaDeDatos'
import { textosDePantallasDe } from '../components/textosDePantallas'

const DB_NAME = 'saga-engine-offline-v1'
const DB_VERSION = 1

const STORE_MISSION_PACKS = 'mission_packs'
const STORE_LOCAL_PROGRESS = 'local_progress'
const STORE_EVENT_QUEUE = 'event_queue'

export type MissionPack = {
  id: string
  schema_version: 'v1'
  user: string
  downloaded_at: string
  source_url: string
  config: PublicConfig
  payload: PlayerGamePayload
  stage_count: number
  current_level: number
  finished: boolean
  /**
   * Revisión de la misión con la que se bajó este paquete (contrato 5).
   *
   * La pantalla de carga la compara con la que dice el servidor: si no coincide,
   * hay que volver a bajar los nodos. Sin ella (paquetes de antes) se baja una vez.
   */
  mission_revision?: string
  /** Hora del MÓVIL (ms) a la que llegó la configuración guardada. */
  config_recibida_en?: number
}

export type LocalProgressSnapshot = {
  id: string
  user: string
  updated_at: string
  level: number
  finished: boolean
  current_stage_id?: number | string
  completed_stage_count: number
}

export type OfflineEventStatus = 'pending' | 'syncing' | 'synced' | 'failed'

export type OfflineEvent = {
  id: string
  user: string
  type: string
  created_at: string
  /**
   * Número de orden de la cola: crece siempre, nunca depende del reloj.
   *
   * La cola se ordenaba por `created_at`, y el reloj del móvil SE CORRIGE al
   * volver la cobertura (la hora de red pisa la que se fue desviando). Con un
   * salto hacia atrás en mitad de un tramo, el nodo 3 podía quedar «antes»
   * que el 2, subir primero, y perderse. La hora original se sigue mandando
   * -es lo que se lee al revisar la partida-, pero el orden lo da esto.
   */
  seq?: number
  status: OfflineEventStatus
  retry_count: number
  payload: Record<string, unknown>
  source?: string
  team_id?: string
  node_id?: string | number
  backend_event_id?: string
  last_error?: string
  /**
   * El servidor lo rechazó DE FORMA DEFINITIVA y no es un eco: el organizador
   * cambió algo (código, objeto) y este nodo no se va a aceptar nunca. Sirve para
   * enseñar «N nodos no aceptados» en vez de dejar al jugador adelantado sin saberlo.
   */
  rechazado?: boolean
  /** Por qué, en castellano (contrato 6). */
  motivo?: string
  /** Nodo al que se refiere el rechazo (`stage_id`/`node_id` del servidor). */
  rechazo_nodo?: string
  /** El jugador ya lo vio y lo quitó de la lista. */
  descartado?: boolean
}

export type OfflineMissionSummary = {
  hasPack: boolean
  downloadedAt?: string
  stageCount: number
  currentLevel: number
  finished: boolean
  pendingEvents: number
  lastProgressAt?: string
}

function missionPackId(user: string) {
  return `mission:${user || 'PLAYER 1'}`
}

function progressId(user: string) {
  return `progress:${user || 'PLAYER 1'}`
}

function nowIso() {
  return new Date().toISOString()
}

/** Lo que se espera a que IndexedDB conteste al abrir, antes de darlo por colgado y reintentar una vez. */
export const LIMITE_APERTURA_IDB_MS = 5_000

function abrirUnaVez(
  nombre: string,
  version: number,
  preparar: (db: IDBDatabase) => void
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let acabado = false
    const acabar = (fn: () => void) => {
      if (acabado) return false
      acabado = true
      clearTimeout(reloj)
      fn()
      return true
    }
    const reloj = setTimeout(
      () => acabar(() => reject(new Error(`IndexedDB no contesta al abrir ${nombre}.`))),
      LIMITE_APERTURA_IDB_MS
    )

    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(nombre, version)
    } catch (error) {
      acabar(() => reject(error))
      return
    }

    request.onupgradeneeded = () => preparar(request.result)
    request.onsuccess = () => {
      const db = request.result
      // Llegó tarde, cuando ya se había dado por colgada: nadie la va a usar, y abierta bloquearía una versión nueva.
      if (!acabar(() => resolve(db))) {
        db.close()
        return
      }
      // Otra pestaña (o una versión nueva de la app) quiere cambiar la base: se suelta para no dejarla bloqueada.
      db.onversionchange = () => db.close()
    }
    request.onerror = () =>
      acabar(() => reject(request.error || new Error(`No se pudo abrir ${nombre}.`)))
    // Otra conexión vieja no suelta la base. Puede soltarla enseguida, así que no se corta aquí: si no, el límite.
    request.onblocked = () => undefined
  })
}

/**
 * Abre una base de IndexedDB con tiempo máximo y un reintento.
 *
 * Auditoría 23/10: en WebKit (iPhone) `indexedDB.open` a veces no contesta NUNCA tras volver de segundo plano. Sin
 * límite, la promesa se quedaba colgada y con ella los candados de la cola (`sincronizando`) y del refresco
 * (`running` en PlayerApp): la cola dejaba de subir hasta cerrar la app. Ahora se corta a los 5 s, se reintenta una
 * vez (la segunda suele contestar) y, si tampoco, falla como cualquier otro error: los candados se sueltan en sus
 * `finally` y el siguiente ciclo lo vuelve a intentar.
 */
export async function abrirBaseConLimite(
  nombre: string,
  version: number,
  preparar: (db: IDBDatabase) => void
): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    throw new Error('IndexedDB is not available on this device.')
  }
  try {
    return await abrirUnaVez(nombre, version, preparar)
  } catch {
    return abrirUnaVez(nombre, version, preparar)
  }
}

function openOfflineDb(): Promise<IDBDatabase> {
  return abrirBaseConLimite(DB_NAME, DB_VERSION, (db) => {
    if (!db.objectStoreNames.contains(STORE_MISSION_PACKS)) {
      db.createObjectStore(STORE_MISSION_PACKS, { keyPath: 'id' })
    }

    if (!db.objectStoreNames.contains(STORE_LOCAL_PROGRESS)) {
      db.createObjectStore(STORE_LOCAL_PROGRESS, { keyPath: 'id' })
    }

    if (!db.objectStoreNames.contains(STORE_EVENT_QUEUE)) {
      const queue = db.createObjectStore(STORE_EVENT_QUEUE, { keyPath: 'id' })
      queue.createIndex('status', 'status', { unique: false })
      queue.createIndex('user', 'user', { unique: false })
    }
  })
}

function readRecord<T>(storeName: string, id: string): Promise<T | null> {
  return openOfflineDb().then(
    (db) =>
      new Promise<T | null>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly')
        const store = tx.objectStore(storeName)
        const request = store.get(id)

        request.onerror = () => reject(request.error || new Error(`Could not read ${storeName}.`))
        request.onsuccess = () => resolve((request.result as T | undefined) || null)

        tx.oncomplete = () => db.close()
        tx.onerror = () => {
          db.close()
          reject(tx.error || new Error(`Transaction failed for ${storeName}.`))
        }
      })
  )
}

function writeRecord<T>(storeName: string, record: T): Promise<T> {
  return openOfflineDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite')
        const store = tx.objectStore(storeName)
        const request = store.put(record)

        request.onerror = () => reject(request.error || new Error(`Could not write ${storeName}.`))

        // 07/12 (auditoría): «guardado» es cuando el navegador CONFIRMA la transacción, no cuando `put` contesta. Con el
        // disco lleno (iPhone, Android) el aviso de cuota llega al confirmar: `put` decía bien, la transacción se
        // abortaba y el avance o el evento se daban por guardados sin estarlo (el nodo salía como hecho y no subía nunca).
        tx.oncomplete = () => {
          db.close()
          resolve(record)
        }
        const fallo = () => {
          db.close()
          reject(tx.error || new Error(`Transaction failed for ${storeName}.`))
        }
        tx.onerror = fallo
        tx.onabort = fallo
      })
  )
}

/**
 * 04/12: varias filas en UNA transacción, y se da por hecho cuando el navegador la ha cerrado (`oncomplete`), no cuando
 * la petición contesta: si la app se cierra justo después, o se guarda todo o no se guarda nada (el paquete y su nivel
 * nunca quedan de dos versiones distintas).
 */
function writeRecordsAtomically(entradas: Array<[storeName: string, record: unknown]>): Promise<void> {
  return openOfflineDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(
          Array.from(new Set(entradas.map(([nombre]) => nombre))),
          'readwrite'
        )
        for (const [nombre, record] of entradas) tx.objectStore(nombre).put(record)
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        const fallo = () => {
          db.close()
          reject(tx.error || new Error('Transaction failed for the mission pack.'))
        }
        tx.onerror = fallo
        tx.onabort = fallo
      })
  )
}

function getAllRecords<T>(storeName: string): Promise<T[]> {
  return openOfflineDb().then(
    (db) =>
      new Promise<T[]>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly')
        const store = tx.objectStore(storeName)
        const request = store.getAll()

        request.onerror = () => reject(request.error || new Error(`Could not list ${storeName}.`))
        request.onsuccess = () => resolve((request.result as T[]) || [])

        tx.oncomplete = () => db.close()
        tx.onerror = () => {
          db.close()
          reject(tx.error || new Error(`Transaction failed for ${storeName}.`))
        }
      })
  )
}

function updateOfflineEvent(event: OfflineEvent) {
  return writeRecord(STORE_EVENT_QUEUE, event)
}

function eventToSyncPayload(event: OfflineEvent) {
  return {
    client_event_id: event.id,
    type: event.type,
    source: event.source || 'offline_queue',
    team_id: event.team_id,
    node_id: event.node_id,
    payload: {
      ...event.payload,
      local_event_id: event.id,
      local_created_at: event.created_at,
      retry_count: event.retry_count,
    },
  }
}

export async function getQueuedOfflineEvents(user: string) {
  const events = await getAllRecords<OfflineEvent>(STORE_EVENT_QUEUE)

  // Ordenados por cuándo se crearon, siempre.
  //
  // El servidor aplica los avances en el orden en que le llegan, así que el
  // orden aquí ES el progreso del jugador. IndexedDB devuelve por clave, y la
  // clave empieza por usuario y TIPO antes que por la fecha: mientras la cola
  // sólo llevaba nodos completados daba igual, pero al meter en ella también
  // los escaneos y la mochila, un evento posterior de otro tipo puede colarse
  // delante. Ordenar por fecha lo deja como pasó de verdad.
  return events
    .filter((event) => event.user === user && event.status !== 'synced')
    .sort(
      (a, b) =>
        (a.seq ?? 0) - (b.seq ?? 0) || String(a.created_at).localeCompare(String(b.created_at))
    )
}

/**
 * Cuántos nodos hay completados en el móvil que el servidor todavía no sabe.
 *
 * Es la única razón legítima para que el móvil vaya por delante del servidor.
 * Mientras haya alguno, una respuesta con un nivel más bajo no significa que el
 * jugador tenga que repetir nada: significa que falta sincronizar. Cuando la
 * cola se vacía, el servidor vuelve a ser la única verdad —incluido un reseteo
 * hecho desde administración, que SÍ tiene que poder devolver al nodo 0—.
 */
export async function contarAvancesPendentes(user: string): Promise<number> {
  const events = await getQueuedOfflineEvents(user).catch(() => [])
  return events.filter((event) => event.type === 'node_completed').length
}

/** Todo lo que falta por subir, del tipo que sea. Es lo que se le enseña. */
export async function contarPendientes(user: string): Promise<number> {
  const events = await getQueuedOfflineEvents(user).catch(() => [])
  // 30/11: el parte de preparación (panel del organizador) no es nada del jugador: no enciende «pendientes».
  return events.filter((event) => event.type !== 'preparacion').length
}

/**
 * Tira de la cola de este jugador lo que diga `sobra` (sin filtro, la cola entera). Se usa al reiniciarlo desde
 * administración: ver `aplicarResetDelServidor`, que sólo tira lo anterior a la marca que toca.
 */
export async function borrarColaOffline(
  user: string,
  sobra: (event: OfflineEvent) => boolean = () => true
): Promise<void> {
  const events = await getAllRecords<OfflineEvent>(STORE_EVENT_QUEUE).catch(() => [])
  const mios = events.filter((event) => event.user === user && sobra(event))
  if (!mios.length) return

  const db = await openOfflineDb()
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_EVENT_QUEUE, 'readwrite')
    const store = tx.objectStore(STORE_EVENT_QUEUE)
    mios.forEach((event) => store.delete(event.id))
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = tx.onabort = () => {
      db.close()
      resolve()
    }
  })
}

/**
 * Motivos por los que el servidor no va a aceptar un evento por mucho que se
 * insista. Reintentarlos es dejar la cola atascada para siempre y el aviso de
 * "pendientes" encendido toda la travesía.
 */
const RECHAZOS_DEFINITIVOS = [
  'invalid_completion_code',
  'missing_required_item',
  'mission_already_complete',
  'already_advanced',
  // «Exigir proximidad» encendido y GPS real lejos: reintentar da lo mismo.
  'too_far_from_node',
  // Detrás de un nodo rechazado para siempre: este avance ya no puede llegar (hay que repetir aquel).
  'after_rejected_node',
  // Un tipo de evento que el servidor no conoce: reenviarlo no cambia nada.
  'unsupported_event_type',
]

function esRechazoDefinitivo(motivo: string | undefined): boolean {
  const limpio = String(motivo || '')
    .trim()
    .toLowerCase()
  return RECHAZOS_DEFINITIVOS.some((rechazo) => limpio.includes(rechazo))
}

/** Lo que el servidor contesta por cada evento de una sincronización. */
export type RespuestaDeEvento = {
  id?: string
  type?: string
  status?: string
  client_event_id?: string
  error?: string
  duplicate?: boolean
  /** Nodo al que se refiere (contrato 6). */
  stage_id?: string | number
  node_id?: string | number
  /** Por qué, en castellano y para el jugador (contrato 6). */
  motivo?: string
  /** Con `error: 'behind'`, el nivel en que está el servidor (24/11). */
  server_level?: number | null
}

/**
 * Recibos de los avances que el servidor YA aceptó (24/11, auditoría «15 jugadores»).
 *
 * Si el servidor se restaura desde una copia o conmuta a un respaldo, puede volver con datos de hasta unos minutos antes.
 * Los avances de esos minutos —en línea o subidos de la cola— no están allí, y el móvil ya los dio por buenos: la cola
 * está vacía, el siguiente nodo llega «por delante» (`behind`) para siempre y el que acabó justo antes no termina
 * nunca. El servidor no puede adivinarlos; el móvil sí los tiene. Se guardan los últimos (sólo lo que hace falta para
 * volver a mandarlos, ~1 KB cada uno) y, cuando el servidor dice ir por detrás de ellos, se reponen en la cola con su
 * hora y su id de entonces: el servidor los valida como cualquier avance sin cobertura y lo que ya tenía es un eco.
 * Cada recibo se repone una vez por cada vez que el servidor lo acepta (02/01: con dos conmutaciones seguidas, la segunda
 * se quedaba sin recibos), con un tope por si acaso. Uno de antes de un reinicio desde administración lo tira el servidor
 * (`stale_before_reset`).
 */
const RECIBOS_MAXIMOS = 30
const REPOSICIONES_MAXIMAS = 5
const claveDeRecibos = (user: string) => `saga:recibos:${user}`
type Recibo = Pick<OfflineEvent, 'id' | 'type' | 'node_id' | 'payload' | 'created_at'> & { repuesto?: boolean; veces?: number }

function leerRecibos(user: string): Recibo[] {
  try {
    const guardados = JSON.parse(localStorage.getItem(claveDeRecibos(user)) || '[]')
    return Array.isArray(guardados) ? guardados : []
  } catch {
    return []
  }
}

function escribirRecibos(user: string, recibos: Recibo[]): void {
  try {
    localStorage.setItem(claveDeRecibos(user), JSON.stringify(recibos.slice(-RECIBOS_MAXIMOS)))
  } catch {
    // Sin almacenamiento no hay recibos: queda el «saltar nodo» del organizador.
  }
}

export function guardarRecibo(user: string, avance: Recibo): void {
  const recibos = leerRecibos(user)
  const conocido = recibos.find((recibo) => recibo.id === avance.id)
  if (conocido) {
    if (!conocido.repuesto || (conocido.veces ?? 1) >= REPOSICIONES_MAXIMAS) return
    conocido.repuesto = false
    escribirRecibos(user, recibos)
    return
  }
  const { id, type, node_id, payload, created_at } = avance
  escribirRecibos(user, [...recibos, { id, type, node_id, payload, created_at }])
}

export function olvidarRecibos(user: string): void {
  try {
    localStorage.removeItem(claveDeRecibos(user))
  } catch {
    // Nada que borrar.
  }
}

/**
 * Repone en la cola los avances aceptados desde `nivelDelServidor` que el servidor ya no tiene. Cuántos.
 * `sinHacer`: sólo los de esos nodos (al abrir la app: si el organizador quitó un nodo ya hecho, el suyo no vuelve).
 */
export async function reponerRecibos(user: string, nivelDelServidor: number, sinHacer?: Set<string>): Promise<number> {
  if (!Number.isFinite(nivelDelServidor)) return 0
  const recibos = leerRecibos(user)
  const faltan = recibos.filter(
    (recibo) =>
      !recibo.repuesto &&
      Number(recibo.payload?.level_before) >= nivelDelServidor &&
      (!sinHacer || sinHacer.has(String(recibo.node_id)))
  )
  for (const recibo of faltan) {
    await queueOfflineEvent({
      user,
      type: recibo.type,
      payload: { ...recibo.payload, recibo: true },
      source: 'offline_queue',
      node_id: recibo.node_id,
      id: recibo.id,
      created_at: recibo.created_at,
    })
    recibo.repuesto = true
    recibo.veces = (recibo.veces ?? 0) + 1
  }
  if (faltan.length) escribirRecibos(user, recibos)
  return faltan.length
}

/**
 * De los rechazos definitivos, los que hay que ENSEÑAR.
 *
 * `already_advanced` y `mission_already_complete` son ecos: el servidor ya tenía
 * ese nodo, no hay nada que el organizador tenga que arreglar. Lo que sí importa
 * es un código que ya no cuadra o un objeto que falta: ese nodo no se va a
 * aceptar nunca y el jugador tiene que saberlo.
 */
const RECHAZOS_SIN_AVISO = ['already_advanced', 'mission_already_complete']

/**
 * Se guardan en castellano, como los que manda el servidor: se traducen al enseñarlos (`rechazos.motivo`).
 * 22/11: los textos viven en el catálogo (textosDePantallas.ts).
 */
const RECHAZOS = textosDePantallasDe('es').rechazos
const MOTIVO_HUMANO: Record<string, string> = {
  invalid_completion_code: RECHAZOS.codigoNoCoincide,
  missing_required_item: RECHAZOS.objetoNoVisto,
  too_far_from_node: RECHAZOS.lejos,
  after_rejected_node: RECHAZOS.trasRechazado,
}

export function rechazoQueSeAvisa(
  evento: Pick<OfflineEvent, 'type' | 'node_id' | 'payload'>,
  respuesta: RespuestaDeEvento | undefined
): { motivo: string; nodo: string } | null {
  if (evento.type !== 'node_completed') return null

  const tecnico = String(respuesta?.error || '').toLowerCase()
  if (!esRechazoDefinitivo(tecnico)) return null
  if (RECHAZOS_SIN_AVISO.some((eco) => tecnico.includes(eco))) return null

  const claveConocida = Object.keys(MOTIVO_HUMANO).find((clave) => tecnico.includes(clave))
  const delServidor = String(respuesta?.motivo || '').trim()
  const nodo = String(respuesta?.stage_id ?? respuesta?.node_id ?? evento.node_id ?? '').trim()

  return {
    motivo:
      delServidor || (claveConocida ? MOTIVO_HUMANO[claveConocida] : RECHAZOS.noLoAcepto),
    nodo,
  }
}

export type RechazoDefinitivo = {
  /** Id del evento en la cola local. */
  id: string
  /** Nodo (id de `stage`) al que se refiere; vacío si no se supo. */
  nodo: string
  titulo: string
  motivo: string
  creado: string
}

/**
 * Los nodos que el servidor no aceptó de forma definitiva y que el jugador aún
 * no ha visto. Sirve para «N nodos no aceptados — avisa al organizador».
 */
export async function listarRechazosDefinitivos(user: string): Promise<RechazoDefinitivo[]> {
  const eventos = await getAllRecords<OfflineEvent>(STORE_EVENT_QUEUE).catch(() => [])
  return eventos
    .filter((e) => e.user === user && e.rechazado === true && !e.descartado)
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
    .map((e) => ({
      id: e.id,
      nodo: String(e.rechazo_nodo || e.node_id || ''),
      titulo: String(e.payload?.stage_title || ''),
      motivo: String(e.motivo || RECHAZOS.noLoAcepto),
      creado: e.created_at,
    }))
}

/** El jugador ya vio estos rechazos: dejan de contarse. */
export async function descartarRechazos(user: string, ids: string[]): Promise<void> {
  if (!ids.length) return
  const eventos = await getAllRecords<OfflineEvent>(STORE_EVENT_QUEUE).catch(() => [])
  const aDescartar = eventos.filter((e) => e.user === user && ids.includes(e.id))
  await Promise.all(aDescartar.map((e) => updateOfflineEvent({ ...e, descartado: true })))
}

/**
 * Una sincronización cada vez, y con espera creciente tras fallar.
 *
 * Esto lo llaman el ciclo de refresco, el reintento del avance y la vuelta de
 * la cobertura, y a veces los tres a la vez. Sin candado se mandaban colas
 * solapadas al mismo endpoint y el servidor aplicaba los avances en el orden en
 * que llegaran: el nivel resultante dependía de cuál contestase antes.
 *
 * Y con cobertura intermitente —la del monte— reintentar cada ciclo contra una
 * red que no va es gastar batería y llenar el registro. Tras un fallo se espera,
 * doblando hasta un minuto.
 */
let sincronizando = false
let esperaTrasFallo = 0
let siguienteIntento = 0

const ESPERA_MINIMA_MS = 3_000
const ESPERA_MAXIMA_MS = 60_000

/** 22/11: volvió la red: la espera tras el último fallo (hasta 1 min) ya no tiene sentido; la siguiente subida sale ya. */
export function olvidarEsperaTrasFallo(): void {
  esperaTrasFallo = 0
  siguienteIntento = 0
}

export async function syncPendingOfflineEvents(user: string): Promise<ResultadoDeEnvio> {
  const nada: ResultadoDeEnvio = { status: 'ok', attempted: 0, synced: 0, failed: 0 }

  if (sincronizando) return nada
  if (Date.now() < siguienteIntento) return nada

  // El candado se toma ANTES de leer la cola (revisión 19/10): dos llamadas seguidas podían leerla las dos durante
  // esa espera y mandar la misma tanda dos veces.
  sincronizando = true

  try {
    return await conCandadoDeCola(async () => {
      const events = await getQueuedOfflineEvents(user)
      // 'syncing' también: aquí se tiene el candado, así que un evento que sigue
      // «subiendo» es de una sincronización que se cortó (app cerrada, móvil sin
      // batería). Antes se quedaba así para siempre y ese nodo no subía nunca.
      const syncable = events.filter(
        (event) =>
          event.status === 'pending' || event.status === 'failed' || event.status === 'syncing'
      )

      if (syncable.length === 0) {
        // Sin nada que mandar no hay por qué seguir castigando la espera.
        esperaTrasFallo = 0
        return nada
      }

      return enviarCola(user, syncable)
    })
  } finally {
    sincronizando = false
    // Siempre, no sólo si esta vuelta mandó algo: lo que subió el service worker queda `synced` y, sin cobertura en la
    // página o con el candado en manos del SW, aquí nunca se mandaba nada y la cola sólo crecía.
    await podarColaSubida(user).catch(() => undefined)
  }
}

/**
 * La página y el service worker suben la MISMA cola (revisión 19/10). Al volver la red los dos salían a la vez y
 * cada evento viajaba dos veces por la barra que acababa de aparecer. Con Web Locks sólo sube uno; el otro espera y
 * lee la cola DESPUÉS, ya subida. Sin Web Locks, como antes: el servidor no duplica (client_event_id).
 *
 * 02/01: la página espera `ESPERA_AL_SW_MS` y sube igual. Antes se saltaba la vuelta entera, y un SW colgado en una petición
 * que salió sin red (hasta 30 s) dejaba la cola 25-40 s parada con la cobertura ya de vuelta.
 */
const ESPERA_AL_SW_MS = 4_000
async function conCandadoDeCola<T>(trabajo: () => Promise<T>): Promise<T> {
  const candados = typeof navigator !== 'undefined' ? navigator.locks : undefined
  if (!candados?.request) return trabajo()
  const espera = new AbortController()
  const reloj = setTimeout(() => espera.abort(), ESPERA_AL_SW_MS)
  let empezado = false
  try {
    return await candados.request('saga-cola', { signal: espera.signal }, () => {
      empezado = true
      clearTimeout(reloj)
      return trabajo()
    })
  } catch (error) {
    if (empezado) throw error
    return trabajo()
  } finally {
    clearTimeout(reloj)
  }
}

/**
 * Lo ya subido sale de la cola (revisión 19/10). Antes se quedaba para siempre como `synced`: la cola sólo crecía y
 * cada ciclo de 30 s la leía ENTERA (cientos de posiciones de una ruta de tres horas). Se quedan sólo los rechazos que
 * el jugador aún no ha visto, que son los que enseña el aviso «N nodos no aceptados».
 */
export async function podarColaSubida(user: string): Promise<number> {
  const eventos = await getAllRecords<OfflineEvent>(STORE_EVENT_QUEUE)
  const sobran = eventos.filter(
    (e) => e.user === user && e.status === 'synced' && (!e.rechazado || e.descartado)
  )
  if (!sobran.length) return 0
  // 24/12: los que subió el service worker con la app dormida llegan aquí sin recibo (él no puede guardarlo).
  for (const e of sobran) if (e.type === 'node_completed' && !e.rechazado && !e.last_error) guardarRecibo(user, e)
  const db = await openOfflineDb()
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_EVENT_QUEUE, 'readwrite')
    const store = tx.objectStore(STORE_EVENT_QUEUE)
    sobran.forEach((e) => store.delete(e.id))
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = tx.onabort = () => {
      db.close()
      resolve()
    }
  })
  return sobran.length
}

/**
 * Cuántos eventos suben en cada llamada.
 *
 * Un tramo largo sin cobertura deja decenas de eventos en cola (nodos, QR,
 * mochila, posiciones). Mandarlos todos juntos chocaba con el tope del
 * servidor (400) y la cola se atascaba para siempre. En tandas, y en orden.
 */
const TANDA_DE_ENVIO = 100
/** Límite de una tanda, contando también la lectura de la respuesta (no sólo hasta las cabeceras). */
const LIMITE_TANDA_MS = 25_000

type ResultadoDeEnvio = {
  status: 'ok' | 'error'
  attempted: number
  synced: number
  failed: number
  message?: string
  /** No llegó a la red: no tiene sentido probar la tanda siguiente. */
  sinRed?: boolean
  /** La mochila viajó con la cola y todo entró: no hace falta subirla aparte (revisión 19/10). */
  mochilaSubida?: boolean
  /** La llamada falló con un error de transporte o un estado HTTP (429, 403, 5xx): el resto de tandas no se prueba. */
  errorDeEnvio?: boolean
}

/**
 * La mochila tal y como estaba ANTES de gastar nada en los nodos de la cola.
 *
 * Un nodo que exige un objeto y lo consume lo gasta en el móvil al superarse. La
 * mochila que sube con la cola es la de después: ya sin el objeto, así que el
 * servidor validaba el nodo contra una mochila sin él, decía «falta objeto» y
 * ese rechazo es definitivo. Con un objeto FORJADO sin cobertura era
 * determinista, y el rescate desde administración no lo arreglaba: el nodo
 * estaba perdido y el móvil, adelantado sin saberlo.
 *
 * Cada nodo anota qué gastó (`consumed_item`). Aquí se devuelve a la mochila lo
 * que gastaron los nodos que van a subir: el servidor los valida uno a uno y
 * gasta él lo que toque. Los que no exigen nada dejan la mochila como está.
 */
export function reconstruirMochilaAntesDeConsumir(
  mochila: InventorySnapshot,
  eventos: Array<Pick<OfflineEvent, 'type' | 'payload'>>
): InventorySnapshot {
  const gastos = new Map<string, { cantidad: number; etiqueta: string }>()

  for (const evento of eventos) {
    if (evento.type !== 'node_completed') continue
    const gastado = asRecord(evento.payload?.consumed_item)
    const itemId = String(gastado.item_id || '').trim()
    const cantidad = Math.round(Number(gastado.quantity) || 0)
    if (!itemId || cantidad <= 0) continue
    const previo = gastos.get(itemId)
    gastos.set(itemId, {
      cantidad: (previo?.cantidad || 0) + cantidad,
      etiqueta: previo?.etiqueta || String(gastado.label || itemId),
    })
  }

  if (gastos.size === 0) return mochila

  const ahora = new Date().toISOString()
  const items: InventoryItem[] = mochila.items.map((item) => ({ ...item }))

  for (const [itemId, gasto] of gastos) {
    const existente = items.find((item) => item.item_id === itemId)
    if (existente) {
      existente.quantity = Math.max(0, existente.quantity) + gasto.cantidad
      existente.state = 'collected'
      existente.updated_at = ahora
    } else {
      items.push({
        item_id: itemId,
        label: gasto.etiqueta,
        state: 'collected',
        quantity: gasto.cantidad,
        source: 'system',
        updated_at: ahora,
      })
    }
  }

  return { ...mochila, items }
}

/**
 * El cuerpo de una llamada a `/api/events/sync`.
 *
 * `client_sent_at_ms` viaja a nivel de la llamada (contrato 7): la hora del móvil
 * en el momento de enviar. Con ella el servidor sabe cuánto va desviado el reloj
 * del teléfono y puede corregir las horas de los eventos de la cola, que se
 * crearon con ese reloj. La mochila sólo va si tiene algo.
 */
export function cuerpoDeSincronizacion(args: {
  user: string
  events: unknown[]
  mochila?: InventorySnapshot | null
  ahoraMs?: number
}) {
  return {
    user: args.user,
    events: args.events,
    ...(args.mochila && args.mochila.items?.length ? { inventory_snapshot: args.mochila } : {}),
    client_sent_at_ms: args.ahoraMs ?? Date.now(),
  }
}

async function enviarCola(user: string, syncable: OfflineEvent[]): Promise<ResultadoDeEnvio> {
  const total: ResultadoDeEnvio = { status: 'ok', attempted: 0, synced: 0, failed: 0 }

  // De TODA la cola, no sólo de la primera tanda: la mochila viaja una vez, con
  // la primera, y el servidor valida con ella los nodos de todas.
  const mochila = reconstruirMochilaAntesDeConsumir(loadInventorySnapshot(user), syncable)

  for (let desde = 0; desde < syncable.length; desde += TANDA_DE_ENVIO) {
    const tanda = syncable.slice(desde, desde + TANDA_DE_ENVIO)
    const resultado = await enviarTanda(user, tanda, desde === 0 ? mochila : null)
    if (desde === 0 && mochila.items?.length && resultado.status === 'ok')
      total.mochilaSubida = true

    total.attempted += resultado.attempted
    total.synced += resultado.synced
    total.failed += resultado.failed
    if (resultado.message) total.message = resultado.message
    if (resultado.status === 'error') total.status = 'error'

    // Sin red, o con un 429/403/5xx del servidor, no se sigue: el resto se queda pendiente, intacto y en orden.
    // 13/11: antes sólo cortaba sin red, y con la cola grande las demás tandas se mandaban igual contra un servidor
    // que ya había dicho que no (y se gastaban los 12 envíos por minuto).
    if (resultado.sinRed || resultado.errorDeEnvio) break
  }

  return total
}

async function enviarTanda(
  user: string,
  syncable: OfflineEvent[],
  /** La mochila que sube con esta tanda (sólo la primera lleva). */
  mochila: InventorySnapshot | null
): Promise<ResultadoDeEnvio> {
  const syncing = await Promise.all(
    syncable.map((event) => {
      const marcado = { ...event, status: 'syncing' as const, last_error: undefined }
      // 24/12: con el móvil sin espacio la marca no cabe, y se envía igual. Antes no salía nada (ni las fotos que lo
      // llenan, que esperan a que la cola quede vacía) y el jugador se quedaba clavado con cobertura.
      return updateOfflineEvent(marcado).catch(() => marcado)
    })
  )

  // Con límite (revisión 19/10): sin él, con una barra, la subida podía colgarse minutos y con ella el avance que
  // la espera («Avanzando…» tras ganar) y cualquier otra sincronización (el candado `sincronizando`). Cubre también
  // la lectura del cuerpo: con una barra, las cabeceras llegaban y el JSON se quedaba colgado.
  const control = new AbortController()
  const corte = setTimeout(() => control.abort(), LIMITE_TANDA_MS)

  try {
    // La mochila viaja en la MISMA llamada, antes que los eventos: un nodo que
    // exige un objeto forjado sin cobertura se valida contra ella. Subirla
    // aparte y después hacía que el servidor rechazara el nodo por «falta
    // objeto» y ese rechazo se daba por definitivo.
    // Comprimida con gzip (revisión 19/10): una tanda de eventos es JSON muy repetitivo y baja a una fracción.
    const { body, gzip } = await cuerpoGzip(
      JSON.stringify(
        cuerpoDeSincronizacion({ user, events: syncing.map(eventToSyncPayload), mochila })
      )
    )
    const response = await fetch('/api/events/sync', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(gzip ? { 'Content-Encoding': 'gzip' } : {}),
      },
      body,
      signal: control.signal,
      // 02/01: por delante de las teselas que se piden a la vez al volver la red
      priority: 'high',
    })

    // Contestó. 13/11: por su código (`notarRespuesta`), no «hay red, diga lo que diga»: un 502 de Cloudflare era «red
    // ok» y el chip decía «Sincronizando…» para siempre; un 401/403 apunta que el acceso ha caducado.
    notarRespuesta(response.status)
    if (response.status === 403) {
      // 14/11: «unknown player» (el jugador ya no existe) no es un acceso caducado: el chip dice otra cosa.
      const detalle = await response
        .clone()
        .json()
        .then((d) => String((d as { detail?: unknown } | null)?.detail ?? ''))
        .catch(() => '')
      if (detalle === 'unknown player') notarPerfilNoExiste()
      else notarAccesoCaducado()
    } else if (response.status === 401) notarAccesoCaducado()

    if (!response.ok) {
      // Con `status`: un 429, 403 o 5xx es el servidor, no la cobertura (antes ponía el móvil en «sin red» 45 s).
      throw Object.assign(new Error(`Sync failed: HTTP ${response.status}`), {
        status: response.status,
      })
    }

    const payload = (await response.json()) as {
      status?: string
      events?: RespuestaDeEvento[]
    }

    if (payload.status !== 'ok') {
      throw new Error('Sync failed: backend rejected the event queue.')
    }

    let syncedCount = 0
    let failedCount = 0
    /** El servidor dice que va por detrás de un avance de la cola: desde qué nivel (ver `reponerRecibos`). */
    let servidorDetras: number | null = null
    let hayRechazosNuevos = false
    /** Contestados y sin nada que enseñar: salen de la cola (borrar no necesita espacio; reescribirlos, sí). */
    const cerrados = new Set<string>()

    const backendByClientId = new Map(
      (payload.events || [])
        .filter((event) => Boolean(event?.client_event_id))
        .map((event) => [String(event.client_event_id), event] as const)
    )

    await Promise.all(
      syncing.map((event, index) => {
        const backendEvent = backendByClientId.get(event.id) || payload.events?.[index]

        const backendStatus = String(backendEvent?.status || '').toLowerCase()

        // Un duplicado trae el estado con que se guardó la primera vez: si aquella se rechazó, NO es un «sí» y su
        // motivo decide (antes cualquier duplicado contaba como subido y el rechazo no se avisaba; revisión 19/10).
        const isSynced = ['pending', 'synced', 'ok', 'applied', 'ignored'].includes(backendStatus)

        if (isSynced) syncedCount += 1
        else failedCount += 1

        const motivo = backendEvent?.error || backendStatus || 'Backend did not accept this event.'

        /**
         * Un rechazo definitivo se marca como cerrado, no como fallo.
         *
         * Con `failed` volvía a entrar en la siguiente sincronización, y otra
         * vez, y otra: la cola no bajaba nunca y el aviso de "pendientes" se
         * quedaba encendido toda la travesía aunque no hubiera nada que hacer.
         *
         * Pero cerrado NO es «olvidado»: un nodo que el servidor no acepta deja
         * al móvil adelantado, y al arrancar volvería atrás sin que el jugador
         * supiera por qué. Se anota para enseñar «N nodos no aceptados».
         */
        const definitivo = !isSynced && esRechazoDefinitivo(motivo)
        // El nodo no se aceptó nunca: el objeto que el móvil gastó al darlo por bueno sin cobertura vuelve a la mochila
        // (el jugador repite el nodo). Un eco («ya avanzado») no: ahí el servidor sí lo gastó.
        if (definitivo && event.type === 'node_completed' && !RECHAZOS_SIN_AVISO.some((eco) => motivo.toLowerCase().includes(eco))) {
          const gastado = asRecord(event.payload?.consumed_item)
          if (gastado.item_id) {
            try {
              devolverObjetoGastado(user, event.id, {
                item_id: String(gastado.item_id),
                quantity: Number(gastado.quantity) || 1,
                label: String(gastado.label || ''),
              })
            } catch {
              // Sin almacenamiento: queda el «Dar objeto» del organizador.
            }
          }
        }
        if (event.type === 'node_completed') {
          // Aplicado (también un duplicado de una subida cuya respuesta se perdió): queda su recibo.
          if (backendStatus === 'synced') guardarRecibo(user, event)
          const nivel = Number(backendEvent?.server_level)
          if (backendEvent?.error === 'behind' && Number.isFinite(nivel))
            servidorDetras = servidorDetras === null ? nivel : Math.min(servidorDetras, nivel)
        }
        const aviso = definitivo ? rechazoQueSeAvisa(event, backendEvent) : null
        if (aviso) hayRechazosNuevos = true
        if ((isSynced || definitivo) && !aviso) {
          cerrados.add(event.id)
          return undefined
        }

        return updateOfflineEvent({
          ...event,
          status: isSynced || definitivo ? 'synced' : 'failed',
          backend_event_id: backendEvent?.id,
          last_error: isSynced ? undefined : motivo,
          ...(aviso ? { rechazado: true, motivo: aviso.motivo, rechazo_nodo: aviso.nodo } : null),
        }).catch(() => {
          // Sin sitio ni para apuntar el motivo: sale igual (el jugador baja al nivel bueno, sin el aviso). Si se queda, se
          // reenvía sin fin y tampoco suben las fotos, que son las que llenan el móvil. Los pasajeros sí esperan.
          if (aviso) cerrados.add(event.id)
          return undefined
        })
      })
    )
    if (cerrados.size) await borrarColaOffline(user, (event) => cerrados.has(event.id))

    // Le faltan avances que este móvil ya vio aceptados (conmutación por fallo): suben en la próxima vuelta de la cola.
    if (servidorDetras !== null) await reponerRecibos(user, servidorDetras).catch(() => 0)
    if (hayRechazosNuevos && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('saga:rechazos', { detail: { user } }))
    }
    // 13/11: el móvil quedó adelantado de un nodo que el servidor no acepta: en el próximo refresco, con la cola
    // vacía, baja al nivel del servidor (y el aviso «repite el nodo» es verdad). 24/12: por CUALQUIER rechazo que se
    // avisa, no sólo por no abrirlo: con un código o un objeto que no valían, seguía hasta la meta sin que nada contase.
    if (hayRechazosNuevos) marcarBajarAlServidor(user)
    // La sincronización llegó y se aceptó: el acceso vale.
    notarAccesoValido()

    // Llegó y contestó: se vuelve a intentar en cuanto haga falta.
    esperaTrasFallo = 0
    siguienteIntento = 0

    return {
      status: failedCount ? ('error' as const) : ('ok' as const),
      attempted: syncing.length,
      synced: syncedCount,
      failed: failedCount,
      message: failedCount ? `${failedCount} offline event(s) need review.` : undefined,
    }
  } catch (error) {
    // No llegó: se espera antes de volver a intentarlo, doblando hasta un
    // minuto. Con la cobertura del monte, insistir cada ciclo contra una red
    // que no va sólo gasta batería.
    esperaTrasFallo = esperaTrasFallo
      ? Math.min(esperaTrasFallo * 2, ESPERA_MAXIMA_MS)
      : ESPERA_MINIMA_MS
    siguienteIntento = Date.now() + esperaTrasFallo

    const sinRed = esFalloDeRed(error)
    // 22/11: el corte por tiempo (`corte`) es red lenta, no «sin cobertura».
    if (sinRed) notarFalloDePeticion(error)
    // Sólo ahora se le pide al navegador que la suba con la app cerrada (revisión 19/10): antes se pedía en cada
    // evento y, al volver la red, el SW y la página subían la misma cola a la vez.
    void rexistrarSyncDeFondo()

    const message = error instanceof Error ? error.message : 'Unknown sync error'

    await Promise.all(
      syncing.map((event) =>
        updateOfflineEvent({
          ...event,
          status: 'failed',
          retry_count: event.retry_count + 1,
          last_error: message,
        }).catch(() => undefined)
      )
    )

    return {
      status: 'error' as const,
      attempted: syncing.length,
      synced: 0,
      failed: syncing.length,
      message,
      sinRed,
      errorDeEnvio: true,
    }
  } finally {
    clearTimeout(corte)
  }
}

export function buildMissionPack(args: {
  user: string
  config: PublicConfig
  payload: PlayerGamePayload
}): MissionPack {
  const sourceUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${window.location.search}`
      : ''

  return {
    id: missionPackId(args.user),
    schema_version: 'v1',
    user: args.user,
    downloaded_at: nowIso(),
    source_url: sourceUrl,
    config: args.config,
    payload: args.payload,
    stage_count: Array.isArray(args.payload.stages) ? args.payload.stages.length : 0,
    current_level: args.payload.level || 0,
    finished: Boolean(args.payload.finished),
  }
}

/**
 * Guarda el paquete de la misión de un jugador.
 *
 * - La configuración de respaldo NO pisa a la buena (J8): si `config` es la que
 *   se fabrica cuando `/api/config` no contesta, se conserva la que había.
 * - La revisión de la misión (`mission_revision`) se conserva si no llega una
 *   nueva: quien sólo actualiza el nivel no ha bajado nodos nuevos.
 * - Los errores NO se tragan aquí: un fallo de cuota tiene que llegar a quien
 *   pregunta, o la pantalla decía «listo» con el paquete sin guardar.
 */
export async function saveMissionPack(args: {
  user: string
  config: PublicConfig | null | undefined
  payload: PlayerGamePayload
  mission_revision?: string
  /** Hora del móvil (ms) a la que llegó `config`. Sin ella, la de ahora. */
  config_recibida_en?: number
}) {
  // 14/11: lo que no tiene la forma de una partida NO sobrescribe el paquete bueno (un proxy o una versión mezclada
  // pueden dar un 200 con otro JSON). El error llega a quien pregunta, como el de cuota.
  if (!esPartidaValida(args.payload)) throw new Error('Mission pack not saved: unexpected payload shape')
  const existente = await getStoredMissionPack(args.user).catch(() => null)
  const config = elegirConfigParaGuardar(args.config, existente?.config)
  const laNuevaEsLaBuena = config === args.config

  // La hora a la que llegó la configuración va emparejada con ELLA: si no se sabe
  // (quien guarda sólo actualiza el nivel), se conserva la de la que ya estaba
  // siempre que la configuración no haya cambiado, y si no, se deja sin dato. Un
  // dato inventado (la hora de guardar) haría pasar por reciente una hora del
  // servidor de hace días.
  const mismaConfigQueAntes =
    laNuevaEsLaBuena &&
    typeof existente?.config?.server_time_ms === 'number' &&
    existente.config.server_time_ms === args.config?.server_time_ms

  const pack: MissionPack = {
    ...buildMissionPack({ user: args.user, config, payload: args.payload }),
    mission_revision:
      limpiarRevision(args.mission_revision) || existente?.mission_revision || undefined,
    config_recibida_en: !laNuevaEsLaBuena
      ? existente?.config_recibida_en
      : (args.config_recibida_en ??
        (mismaConfigQueAntes ? existente?.config_recibida_en : undefined)),
  }

  // 04/12: el paquete y su nivel, juntos y del todo (ver writeRecordsAtomically): una versión nueva sustituye a la vieja
  // entera, sin dejar un paquete de una y el nivel de otra.
  await writeRecordsAtomically([
    [STORE_MISSION_PACKS, pack],
    [STORE_LOCAL_PROGRESS, snapshotDeProgreso(args.payload)],
  ])
  return pack
}

export function getStoredMissionPack(user: string) {
  return readRecord<MissionPack>(STORE_MISSION_PACKS, missionPackId(user)).then((pack) => {
    // 14/11: un paquete guardado con otra forma (corrupto, de una versión rara) no se pinta: como si no hubiera paquete.
    if (pack && !esPartidaValida(pack.payload)) {
      console.warn('[misión] paquete guardado con forma inesperada: se ignora')
      return null
    }
    return pack
  })
}

/** Los paquetes que hay en ESTE móvil: uno por jugador que lo haya usado. */
export function listarPacksGuardados(): Promise<MissionPack[]> {
  return getAllRecords<MissionPack>(STORE_MISSION_PACKS)
}

function snapshotDeProgreso(payload: PlayerGamePayload): LocalProgressSnapshot {
  return {
    id: progressId(payload.user),
    user: payload.user,
    updated_at: nowIso(),
    level: payload.level || 0,
    finished: Boolean(payload.finished),
    current_stage_id: payload.current_stage?.id,
    completed_stage_count: Math.max(0, payload.level || 0),
  }
}

export function saveLocalProgressSnapshot(payload: PlayerGamePayload) {
  return writeRecord(STORE_LOCAL_PROGRESS, snapshotDeProgreso(payload))
}

export function getLocalProgressSnapshot(user: string) {
  return readRecord<LocalProgressSnapshot>(STORE_LOCAL_PROGRESS, progressId(user))
}

/**
 * La siguiente hora para un evento de la cola: nunca igual ni anterior a la de
 * la anterior. Dos eventos en el mismo milisegundo no deben poder cambiar de
 * orden, y un reloj que se corrige hacia atrás tampoco.
 */
let ultimaHoraMs = 0

/**
 * Servidor - móvil en el momento de crear el evento (6.11.2). Si el reloj salta antes de subirlo, la tanda ya no se
 * puede corregir con un solo desfase: el servidor usa este sello por evento. Sólo con una hora del servidor reciente y
 * coherente (si no, `horaDelServidorAhora` cae al móvil y no se sella; vale el desfase de la tanda).
 */
function selloDelReloj(): { clock_offset_at_creation_ms?: number } {
  const muestra = leerMuestraDeReloj()
  if (!muestra || horaDelServidorAhora(muestra).fuente !== 'servidor') return {}
  return { clock_offset_at_creation_ms: Math.round(desfaseDeLaMuestra(muestra)) }
}

function horaMonotona(): string {
  const ahora = Date.now()
  ultimaHoraMs = ahora > ultimaHoraMs ? ahora : ultimaHoraMs + 1
  return new Date(ultimaHoraMs).toISOString()
}

let ultimaSeq = 0
let colaDeSeq: Promise<unknown> = Promise.resolve()

/**
 * El número de orden del siguiente evento, EN EL ORDEN EN QUE SE PIDE.
 *
 * La primera vez hay que leer la cola de IndexedDB (asíncrono). Dos eventos
 * encolados seguidos —la recogida de un coleccionable y el avance del nodo que
 * la sigue— podían salir de esa espera en cualquier orden y el avance subir
 * ANTES que la recogida: el servidor validaba el nodo siguiente sin el objeto
 * y el rechazo («falta objeto») es definitivo. Ahora las peticiones se ponen
 * en fila: quien pide antes, recibe antes.
 */
function siguienteSeq(): Promise<number> {
  const turno = colaDeSeq.then(async () => {
    if (ultimaSeq === 0) {
      const existentes = await getAllRecords<OfflineEvent>(STORE_EVENT_QUEUE).catch(() => [])
      const mayor = existentes.reduce((max, evento) => Math.max(max, Number(evento.seq) || 0), 0)
      ultimaSeq = Math.max(ultimaSeq, mayor)
    }
    ultimaSeq += 1
    return ultimaSeq
  })
  colaDeSeq = turno.catch(() => undefined)
  return turno
}

export async function queueOfflineEvent(args: {
  user: string
  type: string
  payload: Record<string, unknown>
  source?: string
  team_id?: string
  node_id?: string | number
  /** El id de cliente, si ya lo tenía (la mudanza de la cola vieja, en cola.ts). */
  id?: string
  /** La hora en que PASÓ, si no es ahora (un recibo que se repone: ver `reponerRecibos`). */
  created_at?: string
  /** 30/11: sin Background Sync: sale con el siguiente envío de la cola, sin despertar nada (el parte de preparación). */
  sinDespertar?: boolean
}) {
  const seq = await siguienteSeq()

  const event: OfflineEvent = {
    id: args.id || `${args.user}:${args.type}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`,
    user: args.user,
    type: args.type,
    created_at: args.created_at || horaMonotona(),
    seq,
    status: 'pending',
    retry_count: 0,
    payload: {
      ...args.payload,
      // Si al crearse no había cobertura. Para el Registro de partida: es lo
      // que marca los tramos sin cobertura al revisar la ruta en casa.
      offline_at_creation: sinCoberturaAhora(),
      seq,
      // Con hora de antes, el sello del reloj que ya traía (el de ahora no corrige aquella hora).
      ...(args.created_at ? null : selloDelReloj()),
    },
    source: args.source,
    team_id: args.team_id,
    node_id: args.node_id,
  }

  // Pedirle al navegador que lo suba aunque la aplicación se cierre.
  //
  // El ciclo de 30 s sólo corre con la página viva. Si Android la congela —la
  // aplicación en segundo plano un rato largo— no corre nada, y el jugador que
  // acaba la ruta y guarda el móvil puede dejar su último nodo sin subir.
  // Background Sync despierta al service worker cuando vuelve la red.
  //
  // Va después de escribir, no antes: si el registro falla, el evento ya está
  // guardado y lo recogerá el ciclo normal. Esto se SUMA, no sustituye.
  // 25/10 (auditoría): SIEMPRE. Se registraba sólo sin cobertura (19/10, para que el SW no subiera la cola a la vez
  // que la página), pero un avance que fallaba por tiempo con la red «buena» quedaba en cola sin registro y, si se
  // guardaba el móvil al acabar, no subía hasta volver a abrir. El candado de la cola, compartido por la página y el
  // SW, ya impide subirla dos veces a la vez.
  const escrito = await writeRecord(STORE_EVENT_QUEUE, event)
  if (!args.sinDespertar) void rexistrarSyncDeFondo()
  return escrito
}

/**
 * Background Sync es de Chromium (Chrome y Edge en Android); en iOS no existe.
 * Por eso todo va detrás de comprobaciones y nada de esto puede tirar nada: si
 * no está disponible, sencillamente no se registra y queda el ciclo de siempre.
 */
async function rexistrarSyncDeFondo() {
  try {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const registro = await navigator.serviceWorker.ready
    const sync = (
      registro as ServiceWorkerRegistration & { sync?: { register(t: string): Promise<void> } }
    ).sync
    if (!sync) return
    await sync.register('saga-cola-offline')
  } catch {
    // Sin permiso, sin soporte o sin service worker: no pasa nada, el ciclo de
    // 30 s sigue estando.
  }
}

export async function getOfflineMissionSummary(user: string): Promise<OfflineMissionSummary> {
  const [pack, progress, events] = await Promise.all([
    getStoredMissionPack(user),
    getLocalProgressSnapshot(user),
    getAllRecords<OfflineEvent>(STORE_EVENT_QUEUE),
  ])

  const pendingEvents = events.filter(
    (event) => event.user === user && event.status !== 'synced'
  ).length

  return {
    hasPack: Boolean(pack),
    downloadedAt: pack?.downloaded_at,
    stageCount: pack?.stage_count || 0,
    currentLevel: progress?.level ?? pack?.current_level ?? 0,
    finished: progress?.finished ?? pack?.finished ?? false,
    pendingEvents,
    lastProgressAt: progress?.updated_at,
  }
}

function cleanCode(value: unknown) {
  return String(value || '')
    .trim()
    .toUpperCase()
}

/**
 * 24/11: la respuesta o el código de respaldo sin tildes (la Ñ queda N) ni espacios, guiones, puntos o comillas. La
 * MISMA función que `codigo_canonico` del servidor (runtime/mision.py): «portico viejo» vale por «Pórtico Viejo».
 */
export function codigoCanonico(value: unknown): string {
  return cleanCode(value)
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[\s_.,;:'"´`¡!¿?\\-]+/g, '')
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/** La configuración del nodo. Ver player/configDelNodo.ts para el porqué. */
function readStageConfig(stage: PlayerStage | null): Record<string, unknown> {
  return configDelNodo(stage)
}

/**
 * ¿Vale este código para superar el nodo, sin conexión?
 *
 * `aMano` marca que lo ha escrito el jugador en una casilla de respaldo. El
 * aviso interno con el que los minijuegos dicen "superado" lo acepta cualquier
 * nodo: escrito a mano saltaba el que fuera sin jugar. Mismo criterio que en el
 * servidor (ver stage_accepts_code en main.py), para que offline y online no
 * acepten cosas distintas.
 */
function stageAcceptsLocalCode(stage: PlayerStage | null, code: string, aMano = false) {
  const submitted = cleanCode(code)
  if (!stage || !submitted) return false

  const raw = asRecord(stage)
  const success = asRecord(raw.success)
  const conditions = Array.isArray(success.conditions) ? success.conditions : []
  // 27/11: un nodo QR se supera con su pegatina o su respaldo, nunca con el aviso de los minijuegos (`stage_accepts_code`
  // en mision.py). Sin red se aceptaba «OK» y al subir llegaba un rechazo definitivo.
  const sinAviso = aMano || raw.kind === 'qr'

  for (const condition of conditions) {
    const cond = asRecord(condition)
    if (sinAviso && cond.kind === 'minigame_ok') continue
    // Desde 5.49 los códigos de respaldo llegan con hash salado, nunca en
    // claro (ver `exito_para_el_jugador` en runtime/mision.py).
    if (typeof cond.hash === 'string' && typeof cond.salt === 'string') {
      if (sha256Hex(`${cond.salt}:${submitted}`) === cond.hash) return true
      if (
        typeof cond.hash_canonico === 'string' &&
        sha256Hex(`${cond.salt}:${codigoCanonico(submitted)}`) === cond.hash_canonico
      )
        return true
      continue
    }
    const expected = cleanCode(cond.value)
    if (expected && expected === submitted) return true
    if (expected && codigoCanonico(expected) && codigoCanonico(expected) === codigoCanonico(submitted)) return true
  }

  const config = readStageConfig(stage)
  for (const key of ['answer', 'rune', 'code', 'success_code']) {
    const expected = cleanCode(config[key])
    if (expected && expected === submitted) return true
  }

  // El código impreso en la pegatina ES el código del nodo, igual que en el
  // servidor (ver stage_accepts_code en main.py). Sin esto el nodo no se
  // completaba al escanear ni al teclear el código de respaldo.
  // Desde 15/10 la pegatina llega como hash salado (`qr_hashes`), igual que los códigos de respaldo.
  // También la forma plana (sin espacios, guiones ni guiones bajos), la misma que acepta el servidor (`_plano` en
  // stage_accepts_code): sin red «SAGA-01» o «saga 01» se rechazaban para una pegatina «SAGA_01» y con red valían.
  const plano = normalizarCodigo(submitted)
  if (Array.isArray(raw.qr_hashes) && raw.id !== undefined && raw.id !== null) {
    const hashes = raw.qr_hashes as unknown[]
    for (const variante of new Set([submitted, plano])) {
      if (variante && hashes.includes(sha256Hex(`${String(raw.id)}:codigo:${variante}`)))
        return true
    }
  }
  // Paquetes viejos guardados con el código en claro.
  const physicalQr = asRecord(raw.physical_qr)
  for (const value of [raw.qr_payload, config.qr_payload, physicalQr.payload]) {
    const expected = cleanCode(value)
    if (expected && (expected === submitted || normalizarCodigo(expected) === plano)) return true
  }

  return sinAviso ? false : submitted === 'OK'
}

function buildPayloadWithLocalLevel(
  payload: PlayerGamePayload,
  nextLevel: number
): PlayerGamePayload {
  const stages = Array.isArray(payload.stages) ? payload.stages : []
  const finished = nextLevel >= stages.length

  return {
    ...payload,
    level: nextLevel,
    finished,
    current_stage: finished ? null : stages[nextLevel] || null,
  }
}

/**
 * 02/01: el servidor ya dio el nodo por hecho. La pantalla pasaba de nodo sólo cuando volvía la partida entera: con poca cobertura seguía diciendo «Abrir
 * nodo» en el que acababas de superar, y si se cerraba la app ahí, al abrirla sin red había que repetirlo (el paquete guardado llevaba el nivel de antes).
 * Sin los nodos en la mano (partida ligera) devuelve null y se espera a la del servidor.
 */
export function pasarAlSiguiente(payload: PlayerGamePayload): PlayerGamePayload | null {
  if (!payload.stages?.length) return null
  const siguiente = buildPayloadWithLocalLevel(payload, Math.max(0, Number(payload.level || 0)) + 1)
  void saveMissionPackPayloadProgress(siguiente).catch(() => undefined)
  return siguiente
}

/**
 * 13/11 (auditoría offline): el nivel que dice el paquete guardado, SUBIDO con los avances que aún esperan en la cola.
 * Con IndexedDB casi lleno, `saveMissionPackPayloadProgress` puede fallar (se traga a propósito: el avance sube igual) y
 * el paquete conserva el nivel viejo: tras un reinicio sin red, el jugador repetía nodos que ya había superado. La cola
 * sí los tiene (con `level_after`), así que al abrir se aplica sobre el paquete.
 */
export async function conAvancesPendientes(user: string, payload: PlayerGamePayload): Promise<PlayerGamePayload> {
  const eventos = await getQueuedOfflineEvents(user).catch(() => [])
  const nivel = eventos
    .filter((evento) => evento.type === 'node_completed')
    .reduce((mayor, evento) => Math.max(mayor, Number(evento.payload?.level_after) || 0), 0)
  return nivel > Number(payload.level || 0) ? buildPayloadWithLocalLevel(payload, nivel) : payload
}

async function saveMissionPackPayloadProgress(payload: PlayerGamePayload) {
  const existing = await getStoredMissionPack(payload.user)
  const pack: MissionPack = existing
    ? {
        ...existing,
        payload,
        current_level: payload.level || 0,
        finished: Boolean(payload.finished),
        stage_count: Array.isArray(payload.stages) ? payload.stages.length : existing.stage_count,
      }
    : buildMissionPack({
        user: payload.user,
        config: {} as PublicConfig,
        payload,
      })

  await writeRecord(STORE_MISSION_PACKS, pack)
  await saveLocalProgressSnapshot(payload)
  return pack
}

export async function advanceLocalProgress(args: {
  payload: PlayerGamePayload
  currentStage: PlayerStage | null
  code: string
  timeSpentMs?: number
  /** Penalización del reto o del respaldo: viaja aparte del tiempo del nodo. */
  penaltyMs?: number
  /** Cómo se ganó el nodo, para que el servidor lo revise al sincronizar. */
  evidence?: Record<string, unknown>
  /** Escrito a mano en una casilla de respaldo. */
  aMano?: boolean
}) {
  const payload = args.payload
  const stage = args.currentStage
  const code = cleanCode(args.code)

  if (!stage) return { ok: false as const, reason: 'missing_stage' }
  if (!stageAcceptsLocalCode(stage, code, args.aMano))
    return { ok: false as const, reason: 'invalid_code' }

  const requirement = readStageItemRequirement(stage)
  const owned = requirement ? countOwnedItems(payload.user, requirement.itemId) : 0

  if (requirement && owned < requirement.quantity) {
    return {
      ok: false as const,
      reason: 'missing_required_item',
      requirement: { ...requirement, owned, ok: false },
    }
  }

  // Qué se gasta, apuntado ANTES de gastarlo: viaja con el evento y deja que al
  // subir la cola se devuelva a la mochila que ve el servidor (ver
  // `reconstruirMochilaAntesDeConsumir`). Sin esto, un objeto forjado sin
  // cobertura y gastado aquí no existía para el servidor y el nodo se perdía.
  const consumido = requirement?.consume
    ? { item_id: requirement.itemId, quantity: requirement.quantity, label: requirement.label }
    : null

  const currentLevel = Math.max(0, Number(payload.level || 0))
  const nextPayload = buildPayloadWithLocalLevel(payload, currentLevel + 1)

  // El objeto se gasta DESPUÉS de encolar el avance, no antes: si IndexedDB falla (sin espacio, Safari en privado) el
  // error sube a quien llama y la mochila queda como estaba. Al revés, el objeto quedaba gastado sin avance y el
  // jugador, bloqueado en el nodo con «te falta un objeto».
  await queueOfflineEvent({
    user: payload.user,
    type: 'node_completed',
    source: 'offline_queue',
    node_id: stage.id,
    payload: {
      code,
      manual: Boolean(args.aMano),
      local_progress: true,
      stage_title: stage.title,
      level_before: currentLevel,
      level_after: currentLevel + 1,
      ...(consumido ? { consumed_item: consumido } : null),
      time_spent_ms: args.timeSpentMs,
      // Sin esto una penalización ganada sin cobertura (código de respaldo,
      // fallos en el reto) se perdía: el servidor nunca la llegaba a saber.
      penalty_ms: Math.max(0, Math.round(args.penaltyMs || 0)),
      evidence: args.evidence,
      requirement: requirement
        ? { ...requirement, owned, ok: true }
        : { required: false, ok: true },
    },
  })

  if (requirement?.consume) {
    markInventoryItemUsed(payload.user, requirement.itemId, requirement.quantity)
  }

  // Con el avance ya en la cola, no poder guardar el paquete no impide avanzar: el avance sube igual y la pantalla
  // sigue con `nextPayload`. Tirarlo aquí era decir «no se ha podido» de un nodo que sí quedó superado.
  await saveMissionPackPayloadProgress(nextPayload).catch(() => undefined)

  return {
    ok: true as const,
    payload: nextPayload,
    requirement: requirement ? { ...requirement, owned, ok: true } : null,
  }
}
