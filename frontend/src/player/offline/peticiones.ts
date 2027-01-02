/**
 * 22/11 (cargas): las descargas de la pantalla de carga llevan esta cabecera y el service worker las deja pasar sin
 * tocarlas (ver `X-Saga-Carga` en public/sw.js). Pasaban por su «caché primero»: recorría las cachés buscándolas, las
 * guardaba él y después las guardaba otra vez esta página (cada modelo de avatar escrito dos veces en el disco).
 * 30/11: también las teselas sueltas, la red de caminos y las casas del mapa (ver mapTileCache.ts).
 */
export const CABECERA_DE_CARGA: Readonly<Record<string, string>> = { 'X-Saga-Carga': '1' }

/**
 * Una petición con límite de tiempo.
 *
 * Con la cobertura del monte una conexión no falla: se queda colgada. Sin límite,
 * un lote de teselas o un archivo de la aplicación esperaba lo que quisiera el
 * navegador (minutos) y la barra de la pantalla de carga se quedaba parada. El
 * límite cuenta hasta que llegan las CABECERAS de la respuesta: un cuerpo grande
 * (la red de caminos son varios MB) puede tardar lo que tarde en bajar.
 */
export async function fetchConLimite(
  input: RequestInfo | URL,
  init: RequestInit = {},
  limiteMs = 20000,
  paronMs = PARON_DEL_CUERPO_MS
): Promise<Response> {
  const control = new AbortController()
  const externa = init.signal
  const alAbortar = () => control.abort()

  if (externa) {
    if (externa.aborted) control.abort()
    else externa.addEventListener('abort', alAbortar, { once: true })
  }

  const temporizador = setTimeout(() => control.abort(), limiteMs)
  const soltar = () => externa?.removeEventListener('abort', alAbortar)

  try {
    const respuesta = await fetch(input, { ...init, signal: control.signal })
    latidoDeRed()
    // 09/12 (la barra parada al 95 %): el límite de arriba sólo cubría hasta las cabeceras. Con la cobertura mala del iPhone
    // llegaban las cabeceras y el cuerpo se paraba: `cache.put(respuesta)` esperaba SIN fin y con él toda la parte «App».
    // Ahora el cuerpo también se abandona si se queda `paronMs` sin recibir un byte (ver `conParonDelCuerpo`).
    return conParonDelCuerpo(respuesta, control, paronMs, soltar)
  } finally {
    clearTimeout(temporizador)
  }
}

/**
 * 09/12: la última vez que llegó un byte de la red a la pantalla de carga (cabeceras o trozos de cuerpo, de cualquier
 * petición). El vigilante de `descargarPartes` lo mira: una descarga que recibe datos no está atascada aunque su
 * progreso por archivos tarde en cambiar (un lote grande con poca cobertura).
 */
let ultimoLatido = Date.now()
export function latidoDeRed(): void {
  ultimoLatido = Date.now()
}
export function ultimoLatidoDeRed(): number {
  return ultimoLatido
}

/**
 * La misma respuesta, con un cuerpo que se corta (error de lectura) si pasan `paronMs` sin recibir nada. El temporizador
 * sólo corre mientras se espera un trozo: si quien lee tarda en consumirlo (escribiendo en el disco), no cuenta.
 * Sin ReadableStream o sin cuerpo se devuelve tal cual.
 */
function conParonDelCuerpo(
  respuesta: Response,
  control: AbortController,
  paronMs: number,
  soltar: () => void
): Response {
  const cuerpo = respuesta.body
  if (!cuerpo || typeof cuerpo.getReader !== 'function' || typeof ReadableStream === 'undefined') {
    soltar()
    return respuesta
  }
  const lector = cuerpo.getReader()
  const flujo = new ReadableStream<Uint8Array>({
    async pull(destino) {
      let parado = false
      const reloj = setTimeout(() => {
        parado = true
        control.abort()
        void lector.cancel().catch(() => undefined)
        soltar()
        destino.error(new Error('AbortError: cuerpo parado'))
      }, paronMs)
      try {
        const { done, value } = await lector.read()
        clearTimeout(reloj)
        if (parado) return
        if (done) {
          soltar()
          destino.close()
          return
        }
        latidoDeRed()
        destino.enqueue(value)
      } catch (error) {
        clearTimeout(reloj)
        soltar()
        if (!parado) destino.error(error)
      }
    },
    cancel(motivo) {
      soltar()
      return lector.cancel(motivo)
    },
  })
  return new Response(flujo, { status: respuesta.status, statusText: respuesta.statusText, headers: respuesta.headers })
}

/** 23/11: sin un byte durante este tiempo, el cuerpo se da por colgado. */
export const PARON_DEL_CUERPO_MS = 20000

/**
 * 23/11 (auditoría Slow 4G: la primera carga no terminaba): una petición que se aborta sólo si se PARA.
 *
 * El 22/11 el límite del lote pasó a cubrir también el cuerpo (30 s), pero a 1,44 Mbit/s un lote de relieve de 1,2 a
 * 3,1 MB tarda 45-80 s en bajar: se abortaba SIEMPRE, tres veces, y se bajaba de una en una (109 MB para 50).
 * Ahora: `esperaMs` hasta las cabeceras, y luego `paronMs` sin llegar NADA (cada trozo lo reinicia); `maximoMs` es
 * sólo un seguro. Devuelve la respuesta y el cuerpo entero; abortado o cortado, lanza: nunca sale un cuerpo a medias.
 * Salvo con `aMedias`: entonces un cuerpo parado o cortado tras las cabeceras sale con `cortado: true` y lo que llegó
 * (el lote: quien lo lee se queda con las teselas enteras y pide sólo las demás, en vez de bajarlo todo otra vez).
 */
export async function fetchSinParon(
  input: RequestInfo | URL,
  init: RequestInit,
  tiempos: { esperaMs: number; paronMs?: number; maximoMs: number; aMedias?: boolean; alRecibir?: (bytes: number) => void }
): Promise<{ respuesta: Response; cuerpo: ArrayBuffer; cortado: boolean }> {
  const control = new AbortController()
  // 29/11: y la señal de quien llama (la descarga del mapa al pulsar «Entrar igualmente»), que corta lo que esté en vuelo.
  if (init.signal?.aborted) control.abort()
  init.signal?.addEventListener('abort', () => control.abort(), { once: true })
  let paron = setTimeout(() => control.abort(), tiempos.esperaMs)
  const tope = setTimeout(() => control.abort(), tiempos.maximoMs)
  const latido = () => {
    latidoDeRed()
    clearTimeout(paron)
    paron = setTimeout(() => control.abort(), tiempos.paronMs ?? PARON_DEL_CUERPO_MS)
  }
  try {
    // 02/01: lo gordo, detrás de la cola y del latido
    const respuesta = await fetch(input, { priority: 'low', ...init, signal: control.signal })
    latido()
    if (!respuesta.body) return { respuesta, cuerpo: await respuesta.arrayBuffer(), cortado: false }
    const lector = respuesta.body.getReader()
    // Si el navegador no corta el cuerpo al abortar, se corta aquí (y abajo se ve que fue abortado).
    control.signal.addEventListener('abort', () => void lector.cancel().catch(() => undefined), { once: true })
    const trozos: Uint8Array[] = []
    let total = 0
    let cortado = false
    for (;;) {
      let leido: ReadableStreamReadResult<Uint8Array>
      try {
        leido = await lector.read()
      } catch (error) {
        if (!tiempos.aMedias) throw error
        cortado = true
        break
      }
      if (leido.done) break
      if (leido.value?.byteLength) {
        trozos.push(leido.value)
        total += leido.value.byteLength
        latido()
        tiempos.alRecibir?.(leido.value.byteLength)
      }
    }
    if (control.signal.aborted) {
      if (!tiempos.aMedias) throw new Error('AbortError: cuerpo parado')
      cortado = true
    }
    const cuerpo = new Uint8Array(total)
    let o = 0
    for (const t of trozos) {
      cuerpo.set(t, o)
      o += t.byteLength
    }
    return { respuesta, cuerpo: cuerpo.buffer as ArrayBuffer, cortado }
  } finally {
    clearTimeout(paron)
    clearTimeout(tope)
  }
}

/**
 * 22/11 (cargas): ¿ahora mismo no se puede bajar nada? Sin red, o con la pantalla apagada/la app en segundo plano: el
 * iPhone congela la página y cada petición falla, aunque la cobertura sea buena. Un fallo en ese estado no es de la
 * red: la pantalla de carga espera a que vuelva en vez de gastar sus reintentos (y, en el mapa, pasar a pedir las
 * teselas de una en una, diez veces más lento).
 */
export function noSePuedeBajarAhora(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

/**
 * «¿Lleva la red `limiteMs` sin mandar nada?», para preguntárselo cada poco. El rato con el móvil bloqueado o en otra app
 * no cuenta: con la página congelada no llega nada aunque la cobertura sea buena. Ese rato se nota porque está oculta o
 * porque nadie ha preguntado en unos segundos (al despertar puede preguntar antes de saberse visible).
 */
export function vigilarParon(limiteMs: number): () => boolean {
  let desde = Date.now()
  let ultima = desde
  return () => {
    const ahora = Date.now()
    if (ahora - ultima > 3000 || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) desde = ahora
    ultima = ahora
    return ahora - Math.max(desde, ultimoLatidoDeRed()) > limiteMs
  }
}

/** Espera (sin límite) a que se pueda bajar otra vez, o a que se cancele. */
export async function esperarAQueSePuedaBajar(cancelado: () => boolean = () => false, cadaMs = 2000): Promise<void> {
  while (!cancelado() && noSePuedeBajarAhora()) await new Promise<void>((resolver) => setTimeout(resolver, cadaMs))
}

/**
 * 09/12: espera `ms` (cancelable, comprobando cada `cadaMs`) y se despierta antes si vuelve la red: es la espera entre
 * reintentos de lo que quedó sin bajar. Con la red de vuelta no tiene sentido seguir esperando el resto.
 */
export function esperarOReanudar(ms: number, cancelado: () => boolean = () => false, cadaMs = 250): Promise<void> {
  return new Promise<void>((resolver) => {
    const fin = () => {
      clearInterval(reloj)
      clearTimeout(tope)
      if (typeof window !== 'undefined') window.removeEventListener('online', fin)
      resolver()
    }
    const reloj = setInterval(() => cancelado() && fin(), cadaMs)
    const tope = setTimeout(fin, ms)
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('online', fin)
  })
}

/**
 * Un cuerpo JSON comprimido con gzip si el navegador sabe (`CompressionStream`); si no, el texto tal cual.
 *
 * Nació en la caja negra; la cola de avances lo usa también desde la revisión 19/10: con una barra de 2G, una tanda
 * de eventos (JSON muy repetitivo) baja a una fracción y sale antes de que se corte la cobertura. Quien lo usa pone
 * `Content-Encoding: gzip` sólo si `gzip` es verdadero: el servidor acepta las dos cosas.
 */
export async function cuerpoGzip(texto: string): Promise<{ body: BodyInit; gzip: boolean }> {
  if (typeof CompressionStream === 'undefined') return { body: texto, gzip: false }
  try {
    const flujo = new Blob([texto]).stream().pipeThrough(new CompressionStream('gzip'))
    return { body: await new Response(flujo).blob(), gzip: true }
  } catch {
    return { body: texto, gzip: false }
  }
}
