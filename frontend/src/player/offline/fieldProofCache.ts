import type { FieldProof } from '../../types/player'
import { esErrorDeCuota } from './almacenamiento'
import { descargarEnTrozos, olvidarPartes, type OpcionesDeTrozos } from './descargaReanudable'
import { fetchConLimite } from './peticiones'

const FIELD_PROOF_STORAGE_PREFIX = 'saga:field-proofs:'
// Mismo nombre que en frontend/public/sw.js: el service worker borra al activarse
// cualquier 'saga-field-proof-assets-*' distinta de la suya, y con ella se irían
// las fotos de ruta descargadas (la del mosaico, por ejemplo).
const FIELD_PROOF_ASSET_CACHE = 'saga-field-proof-assets-v3.9.6'

export type CachedFieldProofsPayload = {
  user: string
  cached_at: string
  proofs: FieldProof[]
}

function storageKey(user: string): string {
  return `${FIELD_PROOF_STORAGE_PREFIX}${String(user || 'anonymous').trim() || 'anonymous'}`
}

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage
  } catch {
    return false
  }
}

function safeJsonParse<T>(value: string | null, fallback: T): T {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function sameOriginPath(value?: string): string | null {
  if (!value || typeof window === 'undefined') return null

  try {
    const url = new URL(value, window.location.origin)
    if (url.origin !== window.location.origin) return null
    return `${url.pathname}${url.search}`
  } catch {
    return null
  }
}

export function cacheFieldProofs(user: string, proofs: FieldProof[]): CachedFieldProofsPayload {
  const payload: CachedFieldProofsPayload = {
    user,
    cached_at: new Date().toISOString(),
    proofs: Array.isArray(proofs) ? proofs : [],
  }

  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(storageKey(user), JSON.stringify(payload))
    } catch (e) {
      console.warn('Storage quota exceeded', e)
    }
  }

  return payload
}

export function getCachedFieldProofs(user: string): CachedFieldProofsPayload {
  const fallback: CachedFieldProofsPayload = {
    user,
    cached_at: '',
    proofs: [],
  }

  if (!hasLocalStorage()) return fallback

  const loaded = safeJsonParse<CachedFieldProofsPayload>(
    window.localStorage.getItem(storageKey(user)),
    fallback
  )

  return {
    user,
    cached_at: loaded.cached_at || '',
    proofs: Array.isArray(loaded.proofs) ? loaded.proofs : [],
  }
}

export interface ResultadoDeFotos {
  /** Cuántas fotos debería haber. */
  total: number
  /** Cuántas se bajaron ahora (las que ya estaban no cuentan). */
  nuevas: number
  /** Las que no se pudieron bajar. */
  fallos: number
  /** El navegador dijo que no cabía más. */
  sinEspacio: boolean
}

/**
 * Guarda las fotos de campo para verlas sin cobertura.
 *
 * SÓLO se llama desde la pantalla de carga o «Prepararse». Antes salía en cada
 * vuelta del ciclo de 15 s (y en cada carga del login, para catorce jugadores):
 * volvía a bajar TODAS las fotos con `cache: 'reload'` sin mirar cuáles ya
 * estaban, en plena partida y sin que nadie lo viera.
 *
 * Ahora lo que ya está guardado se salta. Las fotos nuevas de un compañero que
 * aparecen mientras se juega se guardan solas al pintarse (el service worker las
 * cachea al servirlas), que es descarga por uso y no de fondo.
 */
export async function cacheFieldProofAssets(
  proofs: FieldProof[],
  opciones: { cancelado?: () => boolean } = {}
): Promise<ResultadoDeFotos> {
  const vacio: ResultadoDeFotos = { total: 0, nuevas: 0, fallos: 0, sinEspacio: false }
  if (typeof window === 'undefined') return vacio
  if (!('caches' in window)) return vacio

  const urls = new Set<string>()

  for (const proof of proofs || []) {
    const thumb = sameOriginPath(proof.thumbnail_url)
    // Pantalla de carga = «modo ahorro»: miniatura + versión ligera (~800 px). La de calidad completa se baja después y
    // sola (`bajarCalidadCompleta`). Un servidor sin `preview_url` (antiguo) sigue dando la foto entera.
    const imagen = sameOriginPath(proof.preview_url) || sameOriginPath(proof.image_url)

    if (thumb) urls.add(thumb)
    if (imagen) urls.add(imagen)
  }

  if (urls.size === 0) return vacio

  return bajarYGuardar([...urls], opciones.cancelado)
}

/**
 * Baja a la caché de fotos las direcciones que aún no estén, de 4 en 4, y cuenta lo que pasó.
 * La usan las fotos de campo y las caras del grupo: las dos son imágenes de mismo origen que el
 * service worker sirve luego sin red.
 */
async function bajarYGuardar(
  urls: string[],
  cancelado: () => boolean = () => false
): Promise<ResultadoDeFotos> {
  const cache = await caches.open(FIELD_PROOF_ASSET_CACHE)

  const pendientes: string[] = []
  for (const url of urls) {
    if (!(await cache.match(url))) pendientes.push(url)
  }

  const resultado: ResultadoDeFotos = {
    total: urls.length,
    nuevas: 0,
    fallos: 0,
    sinEspacio: false,
  }

  const cola = [...pendientes]
  const trabajador = async () => {
    for (let url = cola.shift(); url !== undefined; url = cola.shift()) {
      if (resultado.sinEspacio || cancelado()) return
      try {
        const response = await fetchConLimite(
          url,
          { method: 'GET', credentials: 'same-origin' },
          20000
        )
        if (response.ok) {
          await cache.put(url, response.clone())
          resultado.nuevas += 1
        } else {
          resultado.fallos += 1
        }
      } catch (error) {
        if (esErrorDeCuota(error)) resultado.sinEspacio = true
        resultado.fallos += 1
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, cola.length) }, trabajador))

  return resultado
}

const RUTA_DE_FOTO_DE_CAMPO = /^\/api\/field-proofs\/([^/]+)\/(?:thumb|preview|image)$/

/**
 * Quita de la caché del móvil las fotos de campo que el servidor ya no tiene.
 *
 * Una foto borrada por su autor, o purgada por el organizador, seguía guardada
 * en el móvil de cada compañero (el service worker la sirve «primero lo
 * guardado») y se podía volver a ver sin cobertura. Con la lista fresca del
 * servidor en la mano se borra lo que no está en ella. También se tira
 * cualquier zip de `/api/field-proofs/download` que hubiera quedado guardado.
 *
 * Sólo BORRA: no baja nada, así que puede ir en el ciclo de la partida.
 */
export async function olvidarFotosRetiradas(vigentes: readonly FieldProof[]): Promise<number> {
  if (typeof caches === 'undefined') return 0
  try {
    const ids = new Set((vigentes || []).map((f) => String(f?.id ?? '')).filter(Boolean))
    // 26/10: la URL de la foto lleva `?v=huella` y cambia cuando llega la original: la copia de la versión ligera
    // sobra en cuanto la lista trae la nueva.
    const imagenVigente = new Map<string, string>()
    for (const f of vigentes || []) {
      const ruta = sameOriginPath(f?.image_url)
      if (ruta && f?.id) imagenVigente.set(String(f.id), ruta)
    }
    const cache = await caches.open(FIELD_PROOF_ASSET_CACHE)
    const claves = await cache.keys()
    let borradas = 0
    for (const peticion of claves) {
      let ruta = ''
      let rutaConQuery = ''
      try {
        const url = new URL(peticion.url)
        ruta = url.pathname
        rutaConQuery = `${url.pathname}${url.search}`
      } catch {
        continue
      }
      const coincide = RUTA_DE_FOTO_DE_CAMPO.exec(ruta)
      const vigenteDeEsta = coincide && ruta.endsWith('/image') ? imagenVigente.get(decodeURIComponent(coincide[1])) : undefined
      const retirada = coincide
        ? !ids.has(decodeURIComponent(coincide[1])) || (vigenteDeEsta !== undefined && vigenteDeEsta !== rutaConQuery)
        : ruta === '/api/field-proofs/download'
      if (retirada && (await cache.delete(peticion))) borradas += 1
    }
    // Los trozos a medio bajar de fotos que ya no existen.
    borradas += await olvidarPartes((foto) => {
      const m = RUTA_DE_FOTO_DE_CAMPO.exec(sameOriginPath(foto)?.split('?')[0] ?? '')
      return !!m && ids.has(decodeURIComponent(m[1]))
    })
    return borradas
  } catch {
    return 0
  }
}

/**
 * 11/11 (auditoría): el servidor dice que este móvil ya no tiene acceso (401: clave de misión; 403: sesión). Las fotos
 * de campo y los retratos guardados se seguían viendo por su URL (el service worker sirve «primero lo guardado»),
 * p. ej. en un móvil prestado. Se quitan; las fotos de los nodos (contenido de la ruta, no personas) se quedan.
 * Sólo se llama con una respuesta del servidor en la mano: sin red no se borra nada.
 */
export async function olvidarFotosPersonales(): Promise<number> {
  if (typeof caches === 'undefined') return 0
  try {
    const cache = await caches.open(FIELD_PROOF_ASSET_CACHE)
    let borradas = 0
    for (const peticion of await cache.keys()) {
      const ruta = new URL(peticion.url).pathname
      const personal = ruta.startsWith('/api/field-proofs/') || ruta.startsWith('/api/player-avatar/')
      if (personal && (await cache.delete(peticion))) borradas += 1
    }
    // Y los trozos de fotos a medio bajar (ver descargaReanudable.ts): también son fotos de personas.
    borradas += await olvidarPartes()
    return borradas
  } catch {
    return 0
  }
}

/** Lo que hace falta de cada ficha para saber dónde está su foto. */
type FichaConFoto = { avatar_ref?: string; avatar_url?: string }

/**
 * Las direcciones de las FOTOS DE PERFIL del grupo (`/api/player-avatar/…?v=huella`), sin repetir. El
 * mapa 2D pinta a cada jugador con su foto (ver `retratoDeMapa.ts`); sólo se aceptan las del endpoint
 * de retratos del servidor (el que tiene puerta de acceso), nunca una dirección externa.
 */
export function urlsDeCarasDelGrupo(
  perfiles: readonly FichaConFoto[] | null | undefined
): string[] {
  const salida = new Set<string>()
  for (const p of perfiles || []) {
    const ruta = sameOriginPath(String(p?.avatar_ref || p?.avatar_url || '').trim())
    if (ruta && ruta.startsWith('/api/player-avatar/')) salida.add(ruta)
  }
  return [...salida]
}

const CLAVE_CARAS_INTENTADAS = 'saga:caras-intentadas'
/** Una foto que se intentó bajar no se vuelve a exigir en la pantalla de carga hasta pasado este tiempo. */
export const REINTENTO_DE_CARAS_MS = 6 * 3600 * 1000

function leerIntentos(): Record<string, number> {
  if (!hasLocalStorage()) return {}
  const crudo = safeJsonParse<unknown>(window.localStorage.getItem(CLAVE_CARAS_INTENTADAS), {})
  return crudo && typeof crudo === 'object' && !Array.isArray(crudo)
    ? (crudo as Record<string, number>)
    : {}
}

function anotarIntentos(urls: readonly string[]): void {
  if (!hasLocalStorage()) return
  try {
    const ahora = Date.now()
    const previos = leerIntentos()
    const vigentes: Record<string, number> = {}
    for (const [u, t] of Object.entries(previos))
      if (ahora - Number(t) < REINTENTO_DE_CARAS_MS) vigentes[u] = Number(t)
    for (const u of urls) vigentes[u] = ahora
    window.localStorage.setItem(CLAVE_CARAS_INTENTADAS, JSON.stringify(vigentes))
  } catch {
    // Sin almacenamiento: se reintenta en la siguiente carga y ya está.
  }
}

/**
 * Cuáles de esas fotos no están guardadas en el móvil todavía. Una que acaba de fallar (sin permiso,
 * o que el servidor ya no tiene) no se exige otra vez en cada carga: no puede dejar la pantalla de
 * carga pendiente para siempre.
 */
export async function carasDelGrupoQueFaltan(urls: readonly string[]): Promise<string[]> {
  if (typeof window === 'undefined' || !('caches' in window) || urls.length === 0) return []
  try {
    const cache = await caches.open(FIELD_PROOF_ASSET_CACHE)
    const intentos = leerIntentos()
    const ahora = Date.now()
    const faltan: string[] = []
    for (const url of urls) {
      if (await cache.match(url)) continue
      if (ahora - Number(intentos[url] || 0) < REINTENTO_DE_CARAS_MS) continue
      faltan.push(url)
    }
    return faltan
  } catch {
    return []
  }
}

/**
 * Guarda las fotos de perfil del grupo para el mapa 2D, también sin cobertura. SÓLO desde la pantalla de
 * carga o «Prepararse»: nada se baja de fondo mientras se juega.
 */
export async function cacheCarasDelGrupo(
  urls: readonly string[],
  opciones: { cancelado?: () => boolean } = {}
): Promise<ResultadoDeFotos> {
  const vacio: ResultadoDeFotos = { total: 0, nuevas: 0, fallos: 0, sinEspacio: false }
  if (typeof window === 'undefined' || !('caches' in window) || urls.length === 0) return vacio
  const r = await bajarYGuardar([...urls], opciones.cancelado)
  anotarIntentos(urls)
  return r
}

// ---------------------------------------------------------------------------
// Calidad completa: la foto entera (resolución completa, 3-8 MB) se baja DESPUÉS, sola, por zonas y en trozos
// ---------------------------------------------------------------------------

type Bateria = { level: number; charging: boolean } | null

/**
 * ¿Toca bajar ahora las fotos enteras? Sólo con buena red (ni «ahorro de datos», ni 2G/3G, ni <1 Mbit/s), con cobertura,
 * con batería (≥ 25 % o cargando; sin API de batería se sigue) y sin avances del jugador esperando en la cola.
 * Pura: los datos se los pasa quien llama, para poder probarla.
 */
export function debeBajarCalidadCompleta(e: {
  redBuena: boolean
  sinCobertura: boolean
  bateria: Bateria
  pendientesEnCola: number
}): boolean {
  if (!e.redBuena || e.sinCobertura || e.pendientesEnCola > 0) return false
  return !e.bateria || e.bateria.charging || e.bateria.level >= 0.25
}

/** Las fotos por distancia al jugador: lo cercano primero; sin posición, tal cual vienen. */
export function ordenarPorCercania(proofs: readonly FieldProof[], desde: { lat: number; lon: number } | null): FieldProof[] {
  if (!desde) return [...proofs]
  const dist = (p: FieldProof) =>
    typeof p.lat === 'number' && typeof p.lon === 'number'
      ? Math.hypot((p.lat - desde.lat) * 111_000, (p.lon - desde.lon) * 111_000 * Math.cos((desde.lat * Math.PI) / 180))
      : Number.POSITIVE_INFINITY
  return [...proofs].sort((a, b) => dist(a) - dist(b))
}

let descargandoCompletas = false
let noAntesDeMs = 0
let fallosSeguidos = 0

/**
 * 7/12: baja la foto entera `url` en trozos reanudables (descargaReanudable.ts) y la deja en la caché de fotos como una
 * respuesta 200 normal: desde ahí la sirve el service worker. Una foto cortada a medias retoma por el trozo siguiente.
 */
export async function guardarFotoEntera(cache: Cache, url: string, opciones: OpcionesDeTrozos = {}): Promise<void> {
  const foto = await descargarEnTrozos(url, opciones)
  const cabeceras: Record<string, string> = { 'Content-Type': foto.tipo, 'Content-Length': String(foto.blob.size) }
  if (foto.etag) cabeceras.ETag = foto.etag
  await cache.put(url, new Response(foto.blob, { status: 200, headers: cabeceras }))
  await foto.limpiar()
}

/** Lo mismo abriendo la caché de fotos: para quien no la tiene a mano (el visor). */
export async function bajarFotoEntera(url: string, opciones: OpcionesDeTrozos = {}): Promise<void> {
  await guardarFotoEntera(await caches.open(FIELD_PROOF_ASSET_CACHE), url, opciones)
}

/** La foto entera como bytes: de la caché si ya está guardada; si no, bajada en trozos (sin guardarla). */
export async function obtenerFotoEntera(url: string, opciones: OpcionesDeTrozos = {}): Promise<Blob> {
  if (typeof caches !== 'undefined') {
    const guardada = await caches
      .open(FIELD_PROOF_ASSET_CACHE)
      .then((c) => c.match(url))
      .catch(() => undefined)
    if (guardada?.ok) return guardada.blob()
  }
  const foto = await descargarEnTrozos(url, opciones)
  await foto.limpiar()
  return foto.blob
}

/**
 * Baja a la caché las fotos de calidad completa que faltan, UNA a una y de la más cercana a la más lejana. Lo guardado se
 * salta (reanudar no repite); una foto cortada a medias conserva los trozos bajados y retoma por el siguiente. Tras un fallo espera 2, 4... hasta
 * 30 minutos. Devuelve cuántas bajó. Nunca lanza: nada de esto debe estorbar al juego.
 */
export async function bajarCalidadCompleta(
  proofs: readonly FieldProof[],
  opciones: { desde?: { lat: number; lon: number } | null; cancelado?: () => boolean } = {}
): Promise<number> {
  if (descargandoCompletas || Date.now() < noAntesDeMs) return 0
  if (typeof window === 'undefined' || !('caches' in window)) return 0
  descargandoCompletas = true
  let bajadas = 0
  try {
    const { redBuenaParaOriginales, sinCoberturaAhora } = await import('./redEstado')
    const { contarPendientes } = await import('./cola')
    const usuario = proofs.find((p) => p.user)?.user ?? ''
    const estado = async () => {
      const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean }> }
      const bateria = await (nav.getBattery?.() ?? Promise.resolve(null)).catch(() => null)
      return {
        redBuena: redBuenaParaOriginales(),
        sinCobertura: sinCoberturaAhora(),
        bateria,
        pendientesEnCola: usuario ? await contarPendientes(usuario).catch(() => 0) : 0,
      }
    }
    if (!debeBajarCalidadCompleta(await estado())) return 0

    const cache = await caches.open(FIELD_PROOF_ASSET_CACHE)
    for (const proof of ordenarPorCercania(proofs, opciones.desde ?? null)) {
      const url = sameOriginPath(proof.image_url)
      if (!url || opciones.cancelado?.() || (await cache.match(url))) continue
      // Se vuelve a mirar entre foto y foto: la red o la batería pueden haber cambiado.
      if (bajadas > 0 && !debeBajarCalidadCompleta(await estado())) break
      try {
        // 7/12: en trozos de 512 KB que se retoman: una original de 3-8 MB no cabe entera en un corte de 45 s.
        await guardarFotoEntera(cache, url, {
          // Entre trozo y trozo se vuelve a mirar la red: si se va, se para y los trozos quedan para retomar.
          cancelado: () => Boolean(opciones.cancelado?.()) || !redBuenaParaOriginales() || sinCoberturaAhora(),
        })
        bajadas += 1
        fallosSeguidos = 0
      } catch (error) {
        if (!esErrorDeCuota(error)) fallosSeguidos += 1
        noAntesDeMs = Date.now() + Math.min(30 * 60_000, 120_000 * 2 ** Math.max(0, fallosSeguidos - 1))
        break
      }
    }
  } catch {
    // Nada de esto estorba al juego.
  } finally {
    descargandoCompletas = false
  }
  return bajadas
}

/**
 * Para la pantalla de carga: true si TODAS las fotos enteras ya están guardadas y aún no se avisó de este conjunto de
 * fotos (una sola vez: se apunta con la lista de ids).
 */
export async function avisoDeCalidadCompleta(user: string, proofs: readonly FieldProof[]): Promise<boolean> {
  try {
    const urls = proofs.map((p) => sameOriginPath(p.image_url)).filter((u): u is string => !!u)
    if (!urls.length || typeof caches === 'undefined' || !hasLocalStorage()) return false
    const cache = await caches.open(FIELD_PROOF_ASSET_CACHE)
    for (const url of urls) if (!(await cache.match(url))) return false
    const marca = `saga:calidad-completa:${String(user || 'anonymous')}`
    const huella = [...urls].sort().join('|')
    if (window.localStorage.getItem(marca) === huella) return false
    window.localStorage.setItem(marca, huella)
    return true
  } catch {
    return false
  }
}
