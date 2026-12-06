/**
 * Descarga de una foto entera en trozos que se reanudan (7/12).
 *
 * La foto entera ya no pesa 1-2 MB sino 3-8 MB (resolución completa del móvil). Con poca cobertura una petición así se
 * cortaba a los 45 s y, como una foto a medias no se guarda, volvía a empezar de cero: nunca terminaba. Ahora:
 *
 *  - se pide con `Range` en trozos de 512 KB (el servidor contesta 206 con un ETag estable, ver `/image` en field_proofs.py);
 *  - cada trozo bajado se guarda en la caché `saga-foto-partes-v1` (Cache API) con la huella (`ETag`) de la versión que
 *    es y cuántos van; si la descarga se corta (o se cierra la app), la siguiente retoma por el trozo siguiente;
 *  - cada trozo lleva `If-Range: <etag>`: si la foto cambió en el servidor (la original sustituyó a la ligera), el servidor
 *    contesta la foto NUEVA entera (200) y no un trozo de otra; y si un trozo llega con otro ETag se tiran los guardados y se
 *    empieza de cero. Nunca se mezclan trozos de versiones distintas;
 *  - al final se juntan, se comprueba que suman el total que dijo el servidor (y que un JPEG acaba en su marcador de final)
 *    y sólo entonces el llamador la deja guardada (`limpiar()` borra los trozos cuando ya está guardada de verdad).
 *
 * Va con `X-Saga-Carga`: el service worker deja pasar la petición directa a la red (un 206 no se puede guardar en su caché
 * ni contestar desde ella). La foto entera se guarda después como una respuesta 200 normal bajo su URL, y desde ahí el
 * service worker la sirve como siempre. Un servidor que no entienda `Range` contesta 200 con la foto entera y también vale.
 */
import { esErrorDeCuota } from './almacenamiento'
import { CABECERA_DE_CARGA, fetchSinParon } from './peticiones'

export const TROZO_BYTES = 512 * 1024
/** Dónde esperan los trozos ya bajados. Otro nombre que el de las fotos: el service worker no la toca ni la borra. */
export const CACHE_DE_PARTES = 'saga-foto-partes-v1'
/** Unos trozos que llevan tanto parados son de una foto que ya no importa. */
const CADUCIDAD_PARTES_MS = 3 * 24 * 60 * 60 * 1000
const INTENTOS_POR_TROZO = 2
const MAX_REINICIOS = 2

type Meta = { etag: string; total: number; hechos: number; trozo: number; tipo: string; ts: number }

export type FotoBajada = {
  blob: Blob
  tipo: string
  etag: string
  /** Bytes que ya estaban de una descarga anterior cortada (0 si empezó de cero). */
  reanudada: number
  /** Borra los trozos guardados: llamar cuando la foto ya está guardada o usada. */
  limpiar: () => Promise<void>
}

export type OpcionesDeTrozos = {
  trozo?: number
  cancelado?: () => boolean
  alProgreso?: (bajados: number, total: number) => void
}

const prefijo = (url: string) => `/__partes/${encodeURIComponent(url)}/`
const claveMeta = (url: string) => `${prefijo(url)}meta`
const claveTrozo = (url: string, n: number) => `${prefijo(url)}${n}`

async function leerMeta(cache: Cache, url: string): Promise<Meta | null> {
  try {
    const r = await cache.match(claveMeta(url))
    if (!r) return null
    const m = (await r.json()) as Meta
    return m && Number.isFinite(m.hechos) && Number.isFinite(m.total) && Number.isFinite(m.trozo) ? m : null
  } catch {
    return null
  }
}

/** Quita todos los trozos y la ficha de esta foto. */
async function borrarPartes(cache: Cache, url: string): Promise<void> {
  const p = prefijo(url)
  for (const peticion of await cache.keys()) {
    const ruta = new URL(peticion.url).pathname + new URL(peticion.url).search
    if (ruta.startsWith(p)) await cache.delete(peticion)
  }
}

type Trozo =
  | { clase: 'trozo'; cuerpo: ArrayBuffer; etag: string; total: number; tipo: string }
  | { clase: 'entera'; cuerpo: ArrayBuffer; etag: string; tipo: string }
  | { clase: 'reinicio' }

async function pedirTrozo(url: string, desde: number, trozo: number, etag: string, o: OpcionesDeTrozos): Promise<Trozo> {
  let ultimo: unknown
  for (let intento = 0; intento < INTENTOS_POR_TROZO; intento += 1) {
    if (o.cancelado?.()) throw new Error('descarga cancelada')
    try {
      const headers: Record<string, string> = { ...CABECERA_DE_CARGA, Range: `bytes=${desde}-${desde + trozo - 1}` }
      if (etag) headers['If-Range'] = etag
      const { respuesta, cuerpo } = await fetchSinParon(
        url,
        { method: 'GET', credentials: 'same-origin', cache: 'no-store', headers },
        { esperaMs: 20000, paronMs: 15000, maximoMs: 120000 }
      )
      const tipo = respuesta.headers.get('Content-Type') || 'image/jpeg'
      const nuevoEtag = respuesta.headers.get('ETag') || ''
      if (respuesta.status === 206) {
        const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(respuesta.headers.get('Content-Range') || '')
        if (!m || Number(m[1]) !== desde || Number(m[2]) - Number(m[1]) + 1 !== cuerpo.byteLength) {
          throw new Error('trozo incompleto o desordenado')
        }
        return { clase: 'trozo', cuerpo, etag: nuevoEtag, total: Number(m[3]), tipo }
      }
      if (respuesta.status === 200) {
        // El servidor no entiende `Range`, o la foto cambió (If-Range): llega entera.
        const largo = Number(respuesta.headers.get('Content-Length'))
        if (Number.isFinite(largo) && largo > 0 && largo !== cuerpo.byteLength) throw new Error('foto entera cortada')
        return { clase: 'entera', cuerpo, etag: nuevoEtag, tipo }
      }
      if (respuesta.status === 416) return { clase: 'reinicio' }
      throw Object.assign(new Error(`http ${respuesta.status}`), { status: respuesta.status })
    } catch (error) {
      ultimo = error
      // Un estado definitivo del servidor no se repite; un corte, sí (retoma en este mismo trozo).
      const estado = (error as { status?: number } | null)?.status
      if (typeof estado === 'number' && estado !== 429 && estado < 500) throw error
    }
  }
  throw ultimo
}

/** ¿Un JPEG que empieza y acaba en sus marcadores? Otros formatos no se comprueban. */
async function jpegEntero(blob: Blob): Promise<boolean> {
  if (!/jpeg|jpg/i.test(blob.type)) return true
  if (blob.size < 4) return false
  const [ini, fin] = await Promise.all([blob.slice(0, 2).arrayBuffer(), blob.slice(blob.size - 2).arrayBuffer()])
  const a = new Uint8Array(ini)
  const b = new Uint8Array(fin)
  return a[0] === 0xff && a[1] === 0xd8 && b[0] === 0xff && b[1] === 0xd9
}

const enCurso = new Map<string, Promise<FotoBajada>>()

/**
 * Baja la foto `url` en trozos, retomando los que ya hubiera. Lanza si se corta (los trozos bajados quedan para la
 * próxima vez) o si el total no cuadra (se tiran). Dos llamadas a la vez para la misma foto comparten la descarga.
 */
export function descargarEnTrozos(url: string, opciones: OpcionesDeTrozos = {}): Promise<FotoBajada> {
  const previa = enCurso.get(url)
  if (previa) return previa
  const p = bajar(url, opciones).finally(() => enCurso.delete(url))
  enCurso.set(url, p)
  return p
}

async function bajar(url: string, o: OpcionesDeTrozos): Promise<FotoBajada> {
  if (typeof caches === 'undefined') throw new Error('sin Cache API')
  const cache = await caches.open(CACHE_DE_PARTES)
  const trozo = o.trozo ?? TROZO_BYTES
  const limpiar = () => borrarPartes(cache, url).catch(() => undefined)

  let meta = await leerMeta(cache, url)
  if (meta && (Date.now() - meta.ts > CADUCIDAD_PARTES_MS || meta.trozo !== trozo)) {
    await borrarPartes(cache, url)
    meta = null
  }
  const reanudada = meta ? Math.min(meta.total, meta.hechos * meta.trozo) : 0
  let reinicios = 0

  for (;;) {
    if (o.cancelado?.()) throw new Error('descarga cancelada')
    if (meta && meta.hechos * meta.trozo >= meta.total) break

    const desde = (meta?.hechos ?? 0) * trozo
    const r = await pedirTrozo(url, desde, trozo, meta?.etag ?? '', o)

    if (r.clase === 'entera') {
      // Llega la foto entera: vale por sí sola y los trozos viejos (si había) sobran.
      await borrarPartes(cache, url).catch(() => undefined)
      const blob = new Blob([r.cuerpo], { type: r.tipo })
      if (!(await jpegEntero(blob))) throw new Error('foto cortada')
      o.alProgreso?.(blob.size, blob.size)
      return { blob, tipo: r.tipo, etag: r.etag, reanudada: 0, limpiar: async () => undefined }
    }
    if (r.clase === 'reinicio' || (meta && meta.etag && r.etag && r.etag !== meta.etag)) {
      // La foto cambió en el servidor: lo guardado es de otra versión. Se empieza de cero, sin mezclar.
      reinicios += 1
      if (reinicios > MAX_REINICIOS) throw new Error('la foto no deja de cambiar')
      await borrarPartes(cache, url)
      meta = null
      continue
    }
    if (meta && r.total !== meta.total) {
      reinicios += 1
      if (reinicios > MAX_REINICIOS) throw new Error('la foto no deja de cambiar')
      await borrarPartes(cache, url)
      meta = null
      continue
    }

    const hechos = (meta?.hechos ?? 0) + 1
    const nueva: Meta = { etag: r.etag || meta?.etag || '', total: r.total, hechos, trozo, tipo: r.tipo, ts: Date.now() }
    try {
      // Primero el trozo y luego la ficha: si se corta entre medias, el trozo se vuelve a escribir y ya.
      await cache.put(claveTrozo(url, hechos - 1), new Response(r.cuerpo))
      await cache.put(claveMeta(url), new Response(JSON.stringify(nueva)))
    } catch (error) {
      // Sin sitio para los trozos: se tiran los que hay (ocupan lo que se quería guardar) y se avisa como cuota.
      if (esErrorDeCuota(error)) await borrarPartes(cache, url).catch(() => undefined)
      throw error
    }
    meta = nueva
    o.alProgreso?.(Math.min(meta.total, meta.hechos * trozo), meta.total)
  }

  if (!meta) throw new Error('sin trozos')
  const partes: Blob[] = []
  for (let i = 0; i < meta.hechos; i += 1) {
    const r = await cache.match(claveTrozo(url, i))
    if (!r) {
      await borrarPartes(cache, url)
      throw new Error('faltan trozos guardados')
    }
    partes.push(await r.blob())
  }
  const blob = new Blob(partes, { type: meta.tipo })
  if (blob.size !== meta.total || !(await jpegEntero(blob))) {
    // No cuadra (un trozo guardado se estropeó): se tira todo y la próxima vez empieza de cero.
    await borrarPartes(cache, url)
    throw new Error('la foto bajada no cuadra con el total')
  }
  return { blob, tipo: meta.tipo, etag: meta.etag, reanudada, limpiar }
}

/** Quita los trozos de las fotos que ya no están (borradas o purgadas). Sin lista de vigentes, los quita todos. */
export async function olvidarPartes(vigentes?: (url: string) => boolean): Promise<number> {
  if (typeof caches === 'undefined') return 0
  try {
    const cache = await caches.open(CACHE_DE_PARTES)
    let borradas = 0
    for (const peticion of await cache.keys()) {
      const url = new URL(peticion.url)
      const m = /^\/__partes\/([^/]+)\//.exec(url.pathname)
      const foto = m ? decodeURIComponent(m[1]) : ''
      if (vigentes && foto && vigentes(foto)) continue
      if (await cache.delete(peticion)) borradas += 1
    }
    return borradas
  } catch {
    return 0
  }
}
