/**
 * Nombre FIJO a propósito.
 *
 * Llevaba la versión dentro, y el servidor se la reescribía en cada
 * despliegue. Eso significaba estrenar caché vacía y tirar la anterior a la
 * vez: quien abriera la aplicación sin cobertura justo después de un
 * despliegue se quedaba sin nada. Los ficheros llevan su hash en la URL, así
 * que dos versiones conviven aquí sin pisarse.
 */
const CACHE_NAME = 'saga-player-shell'
const TILE_CACHE_NAME = 'saga-route-tile-coverage-v5.55-terrarium'
const FIELD_PROOF_ASSET_CACHE = 'saga-field-proof-assets-v3.9.6'
// La red de caminos, aparte de las teselas: cambia cuando se reconstruye en
// el panel (v2: con la clase de cada vía) sin obligar a bajar el mapa entero.
const ROAD_GRAPH_CACHE = 'saga-road-graph-v2'

const DEFAULT_SHELL_URL = '/'
// 14/11: el icono de 512 px (162 KB) y el duplicado `-precomposed` (31 KB) ya no se bajan en la instalación (compiten
// con el arranque, y son solo para instalar la app): van al final de la lista de la pantalla de carga (vite.config.ts).
const CORE_URLS = [DEFAULT_SHELL_URL, '/manifest.webmanifest', '/sw.js', '/saga-app-icon.svg', '/saga-app-icon-180.png', '/saga-app-icon-192.png', '/apple-touch-icon.png', '/saga-header-mark.svg', '/login-fondo.jpg']

function shouldBypass(url) {
  return (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/admin') ||
    url.pathname.startsWith('/admin-react')
  )
}

function isShellAsset(url) {
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/player/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/sw.js' ||
    url.pathname === '/service-worker.js' ||
    url.pathname === '/saga-app-icon.svg' ||
    url.pathname === '/apple-touch-icon-precomposed.png' ||
    url.pathname === '/apple-touch-icon.png' ||
    url.pathname === '/saga-app-icon-180.png' ||
    url.pathname === '/saga-app-icon-192.png' ||
    url.pathname === '/saga-app-icon-512.png' ||
    url.pathname === '/saga-header-mark.svg' ||
    // 20/11: la foto de la bienvenida y de la portada, también sin red.
    url.pathname === '/login-fondo.jpg' ||
    url.pathname === '/favicon.ico'
  )
}

async function putCache(request, response) {
  if (!response || (!response.ok && response.type !== 'opaque')) return response
  // 13/11: con la cuota llena `put` lanza: antes la página recibía un error de red aunque el servidor hubiera contestado.
  try {
    const cache = await caches.open(CACHE_NAME)
    await cache.put(request, response.clone())
  } catch {
    // Sin sitio: se devuelve la respuesta de la red igualmente.
  }
  return response
}

/**
 * `ignoreSearch` es a propósito, y se ha revisado ruta por ruta (05/10):
 *  - los paquetes de /assets/ llevan el hash en el NOMBRE, no en la query;
 *  - los iconos se piden con `?v=redondo` / `?v=182-icono-redondo` y se guardan
 *    sin query al instalar: sin ignoreSearch el icono de la pantalla de carga
 *    salía roto sin cobertura;
 *  - la página del jugador se abre con `?depurar-mapa=1` u otros parámetros y
 *    tiene que casar con la copia guardada de `/player/NOMBRE`.
 * Lo ÚNICO que lleva la versión en la query son las fotos de perfil
 * (`/api/player-avatar/…?v=huella`), y esas buscan CON la query (ver abajo).
 */
const MATCH_OPTIONS = { ignoreSearch: true, ignoreMethod: true, ignoreVary: true };
/**
 * 20/11 (QA: abrir con el mapa guardado tardaba 88-138 s): `caches.match(..., { ignoreSearch: true })` recorre TODAS las
 * entradas de TODAS las cachés comparando la dirección a mano; con ~10 600 teselas guardadas eran 7-14 s por búsqueda
 * (sin ignoreSearch, 1 ms). Ahora: 1) la dirección exacta (rápida); 2) la misma sin query, en un índice en memoria
 * por caché (ruta → petición guardada, la MÁS NUEVA), que se construye una vez y se rehace, como mucho, cada 5 min.
 * `buscarRapido` no mira las cachés de teselas, caminos ni fotos: lo de la app nunca está ahí.
 */
const SIN_QUERY_OPCIONES = { ignoreMethod: true, ignoreVary: true }
const _indices = new Map()
function claveSinQuery(peticion) {
  const u = new URL(typeof peticion === 'string' ? peticion : peticion.url, self.location.origin)
  return u.origin + u.pathname
}
const _construyendo = new Map()
async function indiceDe(nombre, rehacer) {
  const hay = _indices.get(nombre)
  // 20/11 (6.12.5): una sola construcción a la vez por caché, y no más de una cada 5 min (en 6.12.4 cada tesela
  // que faltaba al alejar rehacía el índice de 10 600 entradas a la vez y el mapa no cargaba).
  if (hay && !(rehacer && Date.now() - hay.t > 300000)) return hay.mapa
  if (_construyendo.has(nombre)) return _construyendo.get(nombre)
  const promesa = construirIndice(nombre)
  _construyendo.set(nombre, promesa)
  try {
    return await promesa
  } finally {
    _construyendo.delete(nombre)
  }
}
async function construirIndice(nombre) {
  const mapa = new Map()
  try {
    const cache = await caches.open(nombre)
    for (const clave of await cache.keys()) mapa.set(claveSinQuery(clave.url), clave)
  } catch {
    // Sin acceso a la caché: índice vacío.
  }
  _indices.set(nombre, { t: Date.now(), mapa })
  return mapa
}
async function buscarEn(nombre, peticion) {
  const cache = await caches.open(nombre)
  const exacta = await cache.match(peticion, SIN_QUERY_OPCIONES)
  if (exacta) return exacta
  const clave = claveSinQuery(peticion)
  let guardada = (await indiceDe(nombre, false)).get(clave)
  if (!guardada) guardada = (await indiceDe(nombre, true)).get(clave)
  const hallada = guardada && (await cache.match(guardada, SIN_QUERY_OPCIONES))
  if (hallada || !guardada) return hallada
  // 22/11: la copia indexada se borró después (`quitarOtrasVariantes` tras guardar la variante nueva): el índice es
  // viejo. Se rehace UNA vez; antes se daba por no guardada y, sin red, salía la portada en vez de esta página.
  _indices.delete(nombre)
  guardada = (await indiceDe(nombre, false)).get(clave)
  return guardada ? cache.match(guardada, SIN_QUERY_OPCIONES) : undefined
}
const CACHES_SIN_APP = new Set([TILE_CACHE_NAME, ROAD_GRAPH_CACHE, FIELD_PROOF_ASSET_CACHE])
async function buscarRapido(peticion) {
  const nombres = (await caches.keys()).filter((n) => !CACHES_SIN_APP.has(n) && !n.startsWith('saga-route-tile'))
  for (const nombre of nombres) {
    const hallada = await buscarEn(nombre, peticion)
    if (hallada) return hallada
  }
  return undefined
}


async function cacheFirst(request) {
  const cached = await buscarRapido(request)
  if (cached) return cached
  // Con una barra, un fetch sin límite dejaba un import() de un minijuego colgado para siempre.
  // 30 s hasta la cabecera: un modelo de avatar (hasta 1,8 MB) o un trozo de código con 2G no llegaban en 15.
  // 29/11 (poca cobertura: «algunas páginas fallaron»): un 52x de Cloudflare o un corte se reintentan (1 s y 3 s) antes
  // de dar el paquete por perdido. Chrome y Safari recuerdan un import() fallido hasta recargar: un fallo pasajero de
  // un trozo de código dejaba esa parte de la app sin poder abrirse.
  for (let intento = 0; ; intento += 1) {
    let response
    try {
      response = await fetchWithTimeout(request, 30000)
    } catch (error) {
      if (intento >= 2 || (self.navigator && self.navigator.onLine === false)) throw error
    }
    if (response && (!esCaidaDelServidor(response) || intento >= 2)) {
      await putCache(request, response)
      return response
    }
    await new Promise((resolver) => setTimeout(resolver, 1000 * 3 ** intento))
  }
}

/**
 * ¿Esta respuesta merece quedarse guardada?
 *
 * Se guardaba lo que fuera con tal de que no fuese un error de red: un 429 del
 * proxy o un 502 de Cloudflare con cuerpo de imagen rota se quedaban como tesela
 * "buena" para siempre (y las respuestas opacas ni se podían mirar). Ahora cada
 * clase de recurso dice qué es una respuesta válida, y lo demás pasa de largo
 * sin guardarse: se vuelve a pedir la próxima vez.
 */
function tipoDe(response) {
  return String(response.headers.get('content-type') || '').toLowerCase()
}

function esTeselaValida(response) {
  // Una imagen, o un binario sin más; nunca la página de error de un proxy.
  // 11/11: tampoco el PNG en blanco que el servidor da fuera de la zona de la misión (`X-Saga-Tesela`): se guardaba
  // para siempre y, si luego se ampliaba la ruta, ese móvil seguía viendo la zona en blanco.
  return (
    response.ok &&
    response.headers.get('X-Saga-Tesela') !== 'fuera-de-zona' &&
    (tipoDe(response).startsWith('image/') || tipoDe(response).includes('octet-stream'))
  )
}

function esJsonValido(response) {
  return response.ok && tipoDe(response).includes('json')
}

// Fotos (de campo, de nodo, avatares): un éxito que no sea la página de salida.
function esFotoValida(response) {
  return response.ok && !tipoDe(response).includes('text/html')
}

function esFotoDeCampo(ruta) {
  return /^\/api\/field-proofs\/[^/]+\/(?:thumb|preview|image)$/.test(ruta)
}

async function putCustomCache(cacheName, request, response, esValida) {
  const valida = esValida
    ? Boolean(response) && esValida(response)
    : Boolean(response) && (response.ok || response.type === 'opaque')
  if (!valida) return response
  try {
    const cache = await caches.open(cacheName)
    await cache.put(request, response.clone())
  } catch {
    // Cuota llena: la respuesta de la red se devuelve igual.
  }
  return response
}

/**
 * Primero lo guardado, y si no está, red y guardar (sólo si vale).
 *
 * `opciones.buscar` cambia cómo se busca en la caché: los avatares llevan su
 * versión en `?v=`, y con `ignoreSearch` una foto cambiada nunca se refrescaba
 * porque la vieja seguía casando.
 */
async function customCacheFirst(cacheName, request, opciones) {
  const cache = await caches.open(cacheName)
  // 6.12.5: las teselas se guardan con su dirección exacta: se buscan así (1 ms). Ni ignoreSearch ni índice.
  const cached = await cache.match(request, (opciones && opciones.buscar) || SIN_QUERY_OPCIONES)
  // 01/11: sin un console.log por tesela (cientos en cada gesto, en el hilo del service worker).
  if (cached) return cached
  // 01/11: con tope (`opciones.tope`, ms). Con una barra, una tesela que no estaba se quedaba pidiendo para
  // siempre y ocupaba un hueco de los que MapLibre tiene para pedir: las guardadas esperaban detrás y el mapa
  // cargaba a saltos. Al cortar, MapLibre pinta la de un zoom menor que sí está.
  let response
  try {
    response = opciones && opciones.tope ? await fetchWithTimeout(request, opciones.tope) : await fetch(request)
  } catch (error) {
    // 22/11: sin red y sin ESTA versión (`?v=`) de una foto, la de otra versión que sí está (se cambió la foto
    // mientras el móvil estaba sin cobertura). Antes, imagen rota teniendo la anterior guardada.
    const otra = opciones && opciones.otraVersion ? await buscarEn(cacheName, request) : undefined
    if (otra) return otra
    throw error
  }
  await putCustomCache(cacheName, request, response, opciones && opciones.esValida)
  return response
}

/**
 * 29/11 (poca cobertura: «el mapa aparecía sin cargar, después cargó, pero no cargaba bien»). Las teselas que NO están
 * guardadas salen a la red por una sola cola:
 *  - por prioridad: primero los zooms bajos (la capa de fondo de estilo.ts, que con una tesela cubre la pantalla entera)
 *    y después los altos; el relieve, lo último. Dentro de un zoom, por orden de llegada (MapLibre pide antes el centro);
 *  - con tantas a la vez como aguanta la red MEDIDA: con una barra, dos (antes salían hasta 32 a la vez, se repartían el
 *    enlace y no acababa ninguna: pantalla en blanco hasta que llegaban todas);
 *  - la que MapLibre suelta al mover el mapa sale de la cola, o se corta si ya bajaba (antes seguía ocupando el enlace);
 *  - un 52x o un corte se reintentan dos veces con pausa: MapLibre no vuelve a pedir una tesela que falló, y quedaba un
 *    hueco hasta recargar;
 *  - con la red lenta (o el ahorro de datos del móvil) la doble que no está guardada se pide SENCILLA (un tercio de los
 *    bytes) y la de cerca (z19, el detalle de z20) no se pide. Lo guardado en la pantalla de carga sale siempre doble.
 * Nada de esto baja nada por su cuenta: sólo atiende lo que pide el mapa.
 */
const ENLACE = { bytes: 0, ms: 0, activas: 0, desde: 0, ultimaOk: 0 }
const A_LA_VEZ = { lenta: 2, media: 4, 'sin-medir': 4, buena: 10 }
const ZOOM_DE_CERCA = 19
// 14/12: RGBA (0, 0, 0, 0) de verdad; el de antes era azul al 50 % y teñía de morado el mapa plano de cerca.
const PIXEL_VACIO = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII='
const COLA_DE_TESELAS = []
let turnoDeTesela = 0
/**
 * Lo que se ha dado de menos: `fallos` (una tesela que no llegó) o `rebajadas` (sencilla o vacía por la red lenta).
 * MapLibre no las vuelve a pedir: cuando una tesela vuelve a llegar de la red tras un fallo, o la red se mide buena
 * tras haber rebajado, se avisa a las páginas (`saga-teselas-recuperadas`) y el mapa las vuelve a pedir
 * (mapa/repintarAlVolverLaRed.ts).
 */
const DE_MENOS = { fallos: false, rebajadas: false, avisadoEn: 0 }

function avisarSiVolvioLaRed() {
  const volvio = DE_MENOS.fallos || (DE_MENOS.rebajadas && calidadDeLaRed() === 'buena')
  if (!volvio || Date.now() - DE_MENOS.avisadoEn < 10000) return
  DE_MENOS.fallos = false
  DE_MENOS.rebajadas = false
  DE_MENOS.avisadoEn = Date.now()
  self.clients
    .matchAll({ type: 'window' })
    .then((clientes) => clientes.forEach((c) => c.postMessage({ tipo: 'saga-teselas-recuperadas' })))
    .catch(() => undefined)
}

function contarTiempoOcupado() {
  const ahora = Date.now()
  if (ENLACE.activas > 0) ENLACE.ms += ahora - ENLACE.desde
  ENLACE.desde = ahora
}

/** Bytes por segundo del enlace mientras había teselas bajando (null: aún sin medir). */
function velocidadMedida() {
  return ENLACE.ms >= 400 && ENLACE.bytes >= 24000 ? (ENLACE.bytes * 1000) / ENLACE.ms : null
}

function anotarBajada(bytes) {
  ENLACE.bytes += bytes
  ENLACE.ultimaOk = Date.now()
  // Memoria corta: manda lo de los últimos ~20 s de enlace ocupado (la cobertura cambia al andar).
  if (ENLACE.ms > 20000) {
    ENLACE.bytes /= 2
    ENLACE.ms /= 2
  }
}

function calidadDeLaRed(request) {
  const conexion = self.navigator && self.navigator.connection
  const ahorro = request && request.headers && request.headers.get('save-data') === 'on'
  if (ahorro || (conexion && conexion.saveData)) return 'lenta'
  const v = velocidadMedida()
  if (v === null) return conexion && /2g/.test(String(conexion.effectiveType || '')) ? 'lenta' : 'sin-medir'
  return v < 25000 ? 'lenta' : v < 150000 ? 'media' : 'buena'
}

function errorDeAborto() {
  const error = new Error('soltada')
  error.name = 'AbortError'
  return error
}

function empezarLasQueQuepan() {
  const tope = A_LA_VEZ[calidadDeLaRed()]
  while (ENLACE.activas < tope && COLA_DE_TESELAS.length) {
    COLA_DE_TESELAS.sort((a, b) => a.prioridad - b.prioridad || a.turno - b.turno)
    COLA_DE_TESELAS.shift().empezar()
  }
}

/** `trabajo` ocupa un hueco del enlace hasta acabar (cabecera Y cuerpo). Sale de la cola si `senal` aborta. */
function enLaCola(prioridad, senal, trabajo) {
  return new Promise((resolver, rechazar) => {
    if (senal && senal.aborted) return rechazar(errorDeAborto())
    const tarea = { prioridad, turno: turnoDeTesela++, empezar: null }
    const soltar = () => {
      const i = COLA_DE_TESELAS.indexOf(tarea)
      if (i >= 0) COLA_DE_TESELAS.splice(i, 1)
      rechazar(errorDeAborto())
    }
    tarea.empezar = () => {
      if (senal) senal.removeEventListener('abort', soltar)
      contarTiempoOcupado()
      ENLACE.activas += 1
      Promise.resolve()
        .then(trabajo)
        .then(resolver, rechazar)
        .finally(() => {
          contarTiempoOcupado()
          ENLACE.activas -= 1
          empezarLasQueQuepan()
        })
    }
    if (senal) senal.addEventListener('abort', soltar, { once: true })
    COLA_DE_TESELAS.push(tarea)
    empezarLasQueQuepan()
  })
}

function esperarOSoltar(ms, senal) {
  return new Promise((resolver, rechazar) => {
    const reloj = setTimeout(resolver, ms)
    if (senal)
      senal.addEventListener(
        'abort',
        () => {
          clearTimeout(reloj)
          rechazar(errorDeAborto())
        },
        { once: true }
      )
  })
}

/**
 * Una bajada en la cola. Qué se pide (`elegir`) se decide al SALIR de la cola, con la red medida en ese momento: con
 * poca red, las que esperaban desde el arranque (aún sin medir) también salen sencillas. La red, con tope hasta la
 * cabecera y hasta el cuerpo entero (más largos si la red no se sabe buena: con HTTP/1.1 la petición puede esperar
 * conexión detrás de los paquetes de la app), y cortada si MapLibre la suelta. Guarda lo válido en `cache` bajo su
 * dirección y apunta los bytes para medir la red.
 */
async function bajarTesela({ elegir, cache, esValida, senal, prioridad }) {
  return enLaCola(prioridad, senal, async () => {
    const { peticion, ya, paciente } = await elegir()
    if (ya) return ya
    const clave = peticion
    const control = new AbortController()
    const cortar = () => control.abort()
    if (senal) senal.addEventListener('abort', cortar, { once: true })
    const cabecera = setTimeout(cortar, paciente ? 20000 : 8000)
    const entera = setTimeout(cortar, paciente ? 90000 : 45000)
    try {
      const response = await fetch(peticion, { signal: control.signal })
      clearTimeout(cabecera)
      if (esValida(response)) {
        // Con la cuota llena `put` lanza: la tesela de la red se da igual (si no, el mapa se quedaba sin ninguna).
        await cache.put(clave, response.clone()).catch(() => undefined)
        const largo =
          Number(response.headers.get('content-length')) || (await response.clone().arrayBuffer()).byteLength
        anotarBajada(largo)
        avisarSiVolvioLaRed()
      }
      return response
    } finally {
      clearTimeout(cabecera)
      clearTimeout(entera)
      if (senal) senal.removeEventListener('abort', cortar)
    }
  })
}

/** Dos reintentos con pausa (0,7 s y 2,1 s) para un 5xx, o para un corte con la red viva hace poco. Un 404 o un 429, no. */
async function conReintentos(intentar, senal) {
  for (let intento = 0; ; intento += 1) {
    try {
      const response = await intentar()
      if (intento < 2 && response.status >= 500) {
        await esperarOSoltar(700 * 3 ** intento, senal)
        continue
      }
      return response
    } catch (error) {
      // Soltada por el mapa, o sin red de verdad (nada bajó en 15 s): no se insiste, el mapa pinta la del zoom de abajo.
      if ((senal && senal.aborted) || intento >= 2 || Date.now() - ENLACE.ultimaOk > 15000) throw error
      await esperarOSoltar(700 * 3 ** intento, senal)
    }
  }
}

function teselaVacia() {
  const binario = atob(PIXEL_VACIO)
  const bytes = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i)
  return new Response(bytes, { headers: { 'Content-Type': 'image/png', 'X-Saga-Tesela': 'aplazada' } })
}

/** Las teselas de imagen y de relieve: lo guardado primero; si no, la cola de arriba. */
async function teselaPrimeroGuardada(request) {
  const cache = await caches.open(TILE_CACHE_NAME)
  // 6.12.5: las teselas se guardan con su dirección exacta: se buscan así (1 ms). Ni ignoreSearch ni índice.
  const guardada = await cache.match(request, SIN_QUERY_OPCIONES)
  if (guardada) return guardada
  const url = new URL(request.url)
  const senal = request.signal
  const doble = /^\/map-tiles\/2x\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(url.pathname)
  const zoom = Number((/\/(\d+)\/\d+\/\d+\.png$/.exec(url.pathname) || [])[1] || 0)
  const sencilla = doble ? new Request(`${url.origin}/map-tiles/${doble[1]}/${doble[2]}/${doble[3]}.png`) : null
  /**
   * 30/11 (offline total: «lo tenía descargado y el mapa cargó mal»): lo de ANTES sirve hasta tener lo nuevo. Con un
   * plan nuevo (las dobles del plan 11) la doble aún no está, pero la sencilla de la descarga anterior sí: sale YA de la
   * caché, sin esperar a una red que no se sabe buena (sin medir, con una barra, la doble se esperaba hasta 20 s por
   * tesela). Con la red medida buena se pide la doble; al medirse buena después, el mapa las vuelve a pedir (`rebajadas`).
   */
  if (sencilla && calidadDeLaRed(request) !== 'buena') {
    const vieja = await cache.match(sencilla, SIN_QUERY_OPCIONES)
    if (vieja) {
      DE_MENOS.rebajadas = true
      return vieja
    }
  }
  let pidioSencilla = false
  const elegir = async () => {
    const calidad = calidadDeLaRed(request)
    const paciente = calidad !== 'buena'
    if (!sencilla || (calidad !== 'lenta' && calidad !== 'media')) return { peticion: request, paciente }
    DE_MENOS.rebajadas = true
    // Debajo se ve la de z18, que es lo que cabe con poca red.
    if (zoom >= ZOOM_DE_CERCA) return { ya: teselaVacia() }
    const yaSencilla = await cache.match(sencilla, SIN_QUERY_OPCIONES)
    if (yaSencilla) return { ya: yaSencilla }
    pidioSencilla = true
    return { peticion: sencilla, paciente }
  }
  const prioridad = url.pathname.startsWith('/dem-tiles/') ? 100 + zoom : zoom
  try {
    const response = await conReintentos(
      () => bajarTesela({ elegir, cache, esValida: esTeselaValida, senal, prioridad }),
      senal
    )
    if (response.status >= 500) DE_MENOS.fallos = true
    return response
  } catch (error) {
    if (!(senal && senal.aborted)) DE_MENOS.fallos = true
    // Sin red: la sencilla de otro día con poca cobertura, si está. Si no, MapLibre pinta la del zoom de abajo.
    const otra = sencilla && !pidioSencilla ? await cache.match(sencilla, SIN_QUERY_OPCIONES) : undefined
    if (otra) {
      DE_MENOS.rebajadas = true
      return otra
    }
    throw error
  }
}

/**
 * Lo que lleva versión en la URL (`?v=`, el relieve y los edificios del mapa 3D):
 * primero la copia de ESA versión; si no está, la red; y sin red, la de cualquier
 * otra versión.
 *
 * Con `ignoreSearch` un relieve rehecho en el panel no llegaba nunca: la tesela
 * vieja casaba con la URL nueva. Y sin el último paso, el móvil que aún no ha
 * bajado la versión nueva se quedaba sin cobertura con el monte plano teniendo
 * el viejo guardado. Sin nada guardado, `vacio()` si se da (los edificios).
 */
async function versionadoPrimero(cacheName, request, esValida, vacio, prioridadEnCola) {
  const cache = await caches.open(cacheName)
  const exacta = await cache.match(request, { ignoreMethod: true, ignoreVary: true })
  if (exacta) return exacta
  // 30/11 (offline total): la de otra versión que ya está, ANTES que la red. La versión nueva la baja la pantalla de
  // carga (la versión va en la firma del plan); mientras, con una barra, cada tesela de relieve esperaba 8 s a la red
  // antes de caer a la que había y el monte salía plano a trozos.
  const guardada = await buscarEn(cacheName, request)
  if (guardada) return guardada
  try {
    // 13/11: con tope (8 s hasta la cabecera), como las teselas de imagen: una tesela de relieve que no estaba
    // guardada no se queda colgada ocupando un hueco de MapLibre.
    // 29/11: el relieve, por la cola de las teselas y detrás de la imagen (ver `teselaPrimeroGuardada`).
    const response = prioridadEnCola
      ? await enLaCola(prioridadEnCola, request.signal, () => fetchWithTimeout(request, 8000))
      : await fetchWithTimeout(request, 8000)
    if (esValida(response)) {
      await cache.put(request, response.clone()).catch(() => {})
      // Al índice sin query de esta caché (ver `buscarEn`), sin rehacerlo: rehacerlo por cada tesela nueva era 6.12.4.
      const indice = _indices.get(cacheName)
      if (indice) indice.mapa.set(claveSinQuery(request), request)
      return response
    }
    if (response.status === 404) return response
  } catch {
    // Sin red: abajo.
  }
  if (vacio) return vacio()
  return new Response('', { status: 504 })
}

async function fetchWithTimeout(request, timeoutMs = 2500) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  try {
    return await fetch(request, { signal: controller.signal })
  } finally {
    clearTimeout(timeoutId)
  }
}

/**
 * Lee el cuerpo entero con tope de tiempo. Si se corta a medias o se cuelga, LANZA: quien llama cae a la copia guardada.
 * 14/11 (prueba empírica): una respuesta cortada por una barra (Content-Length mayor que lo recibido) se tragaba el error
 * y se devolvía rota al navegador: la app quedaba en blanco aunque la copia buena estuviera en la caché.
 */
async function leerCuerpoConTope(response, ms) {
  let reloj
  const tope = new Promise((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error('cuerpo colgado')), ms)
  })
  try {
    return await Promise.race([response.text(), tope])
  } finally {
    clearTimeout(reloj)
  }
}

/**
 * Tras guardar una navegación, quita las copias de la MISMA ruta con otra query (`/player/ANA` y `/player/ANA?user=ANA`).
 * `ignoreSearch` devuelve la primera que casa, o sea la MÁS VIEJA: tras un despliegue la app abría sin red con el
 * HTML de la versión anterior y el aviso «Faltan N archivos de la aplicación». Si la nueva no llegó a guardarse
 * (cuota llena), no se tira la vieja.
 */
async function quitarOtrasVariantes(request) {
  try {
    const cache = await caches.open(CACHE_NAME)
    if (!(await cache.match(request, { ignoreMethod: true, ignoreVary: true }))) return
    const url = new URL(request.url)
    for (const clave of await cache.keys()) {
      const otra = new URL(clave.url)
      if (otra.origin === url.origin && otra.pathname === url.pathname && otra.search !== url.search) {
        await cache.delete(clave)
      }
    }
  } catch {
    // Sin caché no hay nada que limpiar.
  }
}

/**
 * Lo que se enseña si no hay copia de la app ni red. Sin inglés: castellano, o gallego si el móvil está en gallego.
 * `navegacion`: una página mínima con un botón de reintentar; para el resto de peticiones, una línea de texto.
 */
function respuestaSinCopia(navegacion, servidorCaido) {
  let gl = false
  try {
    gl = /^gl\b/i.test((self.navigator && self.navigator.language) || '')
  } catch {
    gl = false
  }
  const t = gl
    ? {
        titulo: servidorCaido ? 'SAGA non responde agora mesmo' : 'SAGA aínda non está gardada neste móbil',
        texto: servidorCaido
          ? 'Pode ser a cobertura ou o servidor. Vólvese tentar soa nuns segundos.'
          : 'Abre SAGA unha vez con cobertura e usa «Prepararse antes de saír» para poder xogar sen rede.',
        boton: 'Tentar de novo',
      }
    : {
        titulo: servidorCaido ? 'SAGA no contesta ahora mismo' : 'SAGA aún no está guardada en este móvil',
        texto: servidorCaido
          ? 'Puede ser la cobertura o el servidor. Se vuelve a intentar sola en unos segundos.'
          : 'Abre SAGA una vez con cobertura y usa «Prepararse antes de salir» para poder jugar sin red.',
        boton: 'Reintentar',
      }
  if (!navegacion) {
    return new Response(t.titulo + '. ' + t.texto, {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
  const html =
    '<!doctype html><html lang="' + (gl ? 'gl' : 'es') + '"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">' +
    '<title>SAGA</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;' +
    'box-sizing:border-box;font:16px/1.45 system-ui,sans-serif;text-align:center}main{max-width:26em}' +
    'h1{font-size:1.25em;margin:0 0 .6em}button{font:inherit;min-height:44px;padding:0 1.4em;margin-top:1em}' +
    '</style></head><body><main><h1>' + t.titulo + '</h1><p>' + t.texto + '</p>' +
    '<button type="button" onclick="location.reload()">' + t.boton + '</button></main>' +
    '<script>setTimeout(function(){location.reload()},10000)</script></body></html>'
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}

/**
 * Un 5xx del servidor cuenta como "no hay servidor".
 *
 * Con el servidor caído, Cloudflare devuelve su propia página de error 502.
 * Para el service worker eso es una respuesta correcta —la petición no falla—,
 * así que se la pasaba tal cual al jugador: en vez del juego descargado salía
 * "Bad gateway". Justo el caso para el que existe el modo offline.
 */
function esCaidaDelServidor(response) {
  return Boolean(response) && response.status >= 500 && response.status <= 599
}

/** Cuántos paquetes de arranque (/assets/*.js|css) de este HTML NO están en la caché (misma regla que versionGuard). */
async function paquetesQueFaltan(html) {
  const patron = /(?:src|href)\s*=\s*["'](\/assets\/[^"'?#]+\.(?:mjs|js|css))(?:\?[^"']*)?["']/gi
  let faltan = 0
  for (const encontrado of html.matchAll(patron)) {
    if (!(await buscarRapido(encontrado[1]))) faltan += 1
  }
  return faltan
}

/**
 * Baja y guarda los paquetes de arranque de este HTML que faltan (sólo JS/CSS de verdad, nunca una página de error) y
 * devuelve cuántos siguen faltando. Si uno no llega, no pasa nada: se sirve la copia guardada, como antes.
 */
async function bajarPaquetesDeArranque(html) {
  const patron = /(?:src|href)\s*=\s*["'](\/assets\/[^"'?#]+\.(?:mjs|js|css))(?:\?[^"']*)?["']/gi
  const rutas = [...new Set([...html.matchAll(patron)].map((m) => m[1]))]
  await Promise.all(
    rutas.map(async (ruta) => {
      if (await buscarRapido(ruta)) return
      try {
        const r = await fetchWithTimeout(ruta, 8000)
        if (!r.ok || (r.headers.get('content-type') || '').toLowerCase().includes('text/html')) return
        await (await caches.open(CACHE_NAME)).put(ruta, r)
      } catch {
        // Sin red a medias: sigue faltando.
      }
    })
  )
  return paquetesQueFaltan(html)
}

/**
 * 24/12 (revisión): ¿se puede cambiar ya la página guardada por esta? El HTML sólo nombra los paquetes de arranque: la
 * pantalla de juego, el mapa y los minijuegos se cargan después y no salen en él. Tras un despliegue, abrir con la red
 * justa guardaba la página nueva con sólo el arranque, y la siguiente apertura sin red no tenía con qué seguir teniendo la
 * versión anterior ENTERA en el móvil. Una versión entera sólo se cambia por otra entera (toda su lista de
 * `player-precache.json` en la caché); si aún no lo está, la guarda la pantalla de carga al terminar de bajarla.
 */
async function sePuedeCambiarLaPagina(request, html) {
  const copia = await copiaQueArranca(request)
  if (!copia) return true
  const paquetesDe = (h) => [...h.matchAll(/(?:src|href)\s*=\s*["'](\/assets\/[^"'?#]+\.(?:mjs|js|css))/gi)].map((m) => m[1])
  const estanTodos = async (rutas) => (await Promise.all(rutas.map((r) => buscarRapido(r)))).every(Boolean)
  const codigoDe = async (lista) =>
    JSON.parse(await leerCuerpoConTope(lista, 5000)).files.filter((f) => /^\/assets\/[^/]+\.(?:mjs|js|css)$/.test(f))
  try {
    const antes = paquetesDe(await copia.text())
    if (antes.join() === paquetesDe(html).join() || !(await estanTodos(antes))) return true
    // La guardada tampoco está entera (su carga no terminó): mejor la que el servidor sí puede completar.
    const listaDeAntes = await buscarRapido('/player-precache.json')
    if (!listaDeAntes) return true
    const codigoDeAntes = await codigoDe(listaDeAntes)
    if (antes.every((r) => codigoDeAntes.includes(r)) && !(await estanTodos(codigoDeAntes))) return true
    const codigoNuevo = await codigoDe(await fetchWithTimeout('/player-precache.json', 5000))
    return codigoNuevo.length > 0 && (await estanTodos(codigoNuevo))
  } catch {
    return false
  }
}

/**
 * 23/11 («al abrir SAGA aparece 5 s en blanco»): la página se pedía a la red con 5 s de tope ANTES de enseñar nada. Con la
 * conexión recién despertada (o el proxy dormido) la petición se quedaba colgada y el iPhone pintaba blanco hasta que
 * saltaba el tope y entraba la copia guardada (medido: 5,1 s hasta la primera imagen, igual en 6.12.14).
 *
 * Ahora, si hay copia de la página, la red tiene `ESPERA_DE_LA_PAGINA_MS` para contestar: si llega antes, manda la red
 * (las versiones nuevas siguen entrando solas); si no, se enseña ya la copia y la red sigue por detrás, guardando la
 * página nueva para la próxima apertura (`event.waitUntil`). Sin copia (primera visita) se espera a la red como antes.
 * La copia sólo se guarda con sus paquetes de arranque ya en la caché (`paquetesQueFaltan`), así que arranca siempre, y
 * nunca en lugar de una versión entera si ella no lo está (`sePuedeCambiarLaPagina`).
 */
const ESPERA_DE_LA_PAGINA_MS = 800

/**
 * 30/11 (offline total): la copia de la página que ARRANCA con lo guardado. La de esta dirección exacta puede ser de
 * otra versión (`/player/ANA?user=ANA`, guardada en otra apertura) mientras la pantalla de carga guardó la nueva como
 * `/player/ANA`: sin red se abría la vieja, sus trozos ya podados y su mapa viejo. Se prefiere, por orden, la exacta,
 * la de la misma ruta sin query y la portada, la primera con todos sus paquetes de arranque en la caché.
 */
async function copiaQueArranca(request) {
  const url = new URL(typeof request === 'string' ? request : request.url, self.location.origin)
  let primera
  for (const candidata of [request, url.origin + url.pathname, DEFAULT_SHELL_URL]) {
    const copia = await buscarRapido(candidata)
    if (!copia) continue
    if (!primera) primera = copia
    try {
      if ((await paquetesQueFaltan(await copia.clone().text())) === 0) return copia
    } catch {
      // Una copia ilegible: la siguiente.
    }
  }
  return primera
}

async function navegarConCopiaALaVista(request, event) {
  const porLaRed = navigationNetworkFirst(request)
  const copia = await copiaQueArranca(request)
  if (!copia) return porLaRed
  if (event) event.waitUntil(porLaRed.catch(() => undefined))
  let reloj
  const tope = new Promise((resolver) => {
    reloj = setTimeout(() => resolver(copia), ESPERA_DE_LA_PAGINA_MS)
  })
  try {
    return await Promise.race([porLaRed, tope])
  } finally {
    clearTimeout(reloj)
  }
}

async function navigationNetworkFirst(request) {
  try {
    const response = await fetchWithTimeout(
      request,
      5000,
    )

    if (esCaidaDelServidor(response)) {
      const guardada = await copiaQueArranca(request)
      if (guardada) return guardada
      // 29/11: sin copia, la página de error de Cloudflare era una página muerta: ahora la de reintentar sola.
      return respuestaSinCopia(true, true)
    }

    // 25/10 (auditoría): el HTML sólo se guarda si sus paquetes de arranque ya están en la caché. Antes se guardaba
    // siempre: con una barra en el monte, tras un despliegue, el HTML nuevo (2 KB) llegaba y sus ~700 KB de paquetes
    // no, y desde entonces la app abría en blanco sin red. Si faltan, se sirve la copia guardada (si la hay); la
    // nueva se guardará en una navegación posterior, cuando cacheFirst ya haya bajado sus paquetes.
    if (response && response.ok) {
      // 14/11: sin `.catch`: si el cuerpo viene roto o se cuelga, cae al `catch` de abajo y se sirve la copia guardada.
      const html = await leerCuerpoConTope(response.clone(), 8000)
      let faltan = await paquetesQueFaltan(html)
      // 14/12 (iPhone, tras desplegar 6.12.56: la SEGUNDA apertura aún corría la 6.12.55): los paquetes de arranque de la
      // versión nueva sólo se guardaban al terminar la pantalla de carga; quien la cerraba a medias seguía con la vieja una
      // apertura más. Con la red contestando se bajan aquí (unos cientos de KB) y, si llegan todos, entra la nueva.
      if (faltan > 0) faltan = await bajarPaquetesDeArranque(html)
      if (faltan > 0) {
        const guardada = await copiaQueArranca(request)
        if (guardada) return guardada
        return response
      }
      if (!(await sePuedeCambiarLaPagina(request, html))) return response
    }
    await putCache(request, response)
    if (response && response.ok) await quitarOtrasVariantes(request)
    return response
  } catch {
    return (await copiaQueArranca(request)) || respuestaSinCopia(true)
  }
}

/**
 * Instalación MÍNIMA: sólo lo imprescindible para que la aplicación abra.
 *
 * Aquí se bajaban en segundo plano TODOS los paquetes del jugador (mapa,
 * minijuegos, paneles), sin pantalla y sin que nadie lo viera. Esa descarga vive
 * ahora en la pantalla de carga de la aplicación (parte «App»), que enseña el
 * progreso, comprueba el resultado y avisa si algo no cabe. Un worker nuevo,
 * que se instala en plena partida, ya no baja nada por su cuenta.
 */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      // 30/10: la página '/' sólo si no hay ninguna. Un worker nuevo (cada cambio de sw.js) la pisaba con el HTML
      // de la versión nueva sin sus paquetes, y la app instalada (start_url '/') abría en blanco sin red. La cambia
      // `navigationNetworkFirst` cuando sus paquetes ya están, o la pantalla de carga.
      .then((cache) =>
        Promise.all(
          CORE_URLS.map((url) =>
            (url === DEFAULT_SHELL_URL
              ? cache.match(url, MATCH_OPTIONS).then((hay) => hay || cache.add(url))
              : cache.add(url)
            ).catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
  )
})

/**
 * Al activarse: primero MUDAR, y sólo después tirar la caché vieja.
 *
 * Aquí se borraba de golpe cualquier caché de shell que no fuera la de esta
 * versión. Como el nombre llevaba la versión dentro, cada despliegue estrenaba
 * caché vacía y tiraba la anterior en el mismo instante. Con red no se nota:
 * se vuelve a bajar todo. Sin red —un jugador que abre la aplicación en el
 * aparcamiento el día después de un despliegue— se queda literalmente sin
 * aplicación, con la anterior ya borrada y la nueva sin llenar.
 *
 * Ahora el nombre es fijo. Los ficheros de la aplicación llevan su hash en la
 * URL, así que dos versiones pueden convivir en la misma caché sin pisarse y
 * ya no hace falta vaciarla para estrenar. Lo que quede de las cachés viejas se
 * copia antes de borrarlas, y si la copia falla no se borra nada: es preferible
 * gastar unos megas de más a dejar a alguien sin juego en el monte.
 */
async function mudarCachesViejas() {
  const nombres = await caches.keys()
  const viejas = nombres.filter(
    (n) => n.startsWith('saga-player-shell-v') && n !== CACHE_NAME
  )

  if (!viejas.length) return

  const destino = await caches.open(CACHE_NAME)

  for (const nombre of viejas) {
    try {
      const origen = await caches.open(nombre)
      const claves = await origen.keys()

      for (const peticion of claves) {
        // Lo que ya está no se pisa: lo de la caché nueva es más reciente.
        if (await destino.match(peticion, MATCH_OPTIONS)) continue
        const respuesta = await origen.match(peticion)
        if (respuesta) await destino.put(peticion, respuesta)
      }

      await caches.delete(nombre)
    } catch {
      // Se queda donde está. Ocupa, pero no deja a nadie sin aplicación.
    }
  }
}

/**
 * 01/11: copia de la versión que había al activarse un worker nuevo.
 *
 * La PRIMERA entrada tras actualizar corre la página vieja (el HTML guardado), y la pantalla de carga de esa página
 * poda al terminar los trozos perezosos que no están en la lista nueva (mapa, ranking, mochila, hojas). Cada import()
 * de la página vieja daba 404: mapa en gris y botones muertos hasta salir y volver a entrar. Esa poda la hace el
 * código de la página vieja, que no se puede cambiar; sí se puede dejar aquí una copia que `caches.match` encuentra
 * (busca en todas las cachés) y que se rehace en cada activación, así que no crece.
 * ponytail: duplica los paquetes de /assets/ (unos 7 MB); si pesa, copiar sólo los de la versión anterior.
 */
const CACHE_PREVIA = 'saga-player-shell-previa'

async function copiarLoQueHayParaLaPaginaViva() {
  // 14/12: sólo lo que falta (y fuera lo que ya no está): tras el primer despliegue son los trozos de UNA versión, no 7 MB.
  const origen = await caches.open(CACHE_NAME)
  const destino = await caches.open(CACHE_PREVIA)
  const enOrigen = new Set()
  for (const peticion of await origen.keys()) {
    const ruta = new URL(peticion.url).pathname
    if (!ruta.startsWith('/assets/') || ruta.startsWith('/assets/avatares/')) continue
    enOrigen.add(peticion.url)
    if (await destino.match(peticion)) continue
    const respuesta = await origen.match(peticion)
    if (respuesta) await destino.put(peticion, respuesta)
  }
  for (const peticion of await destino.keys()) {
    if (!enOrigen.has(peticion.url)) await destino.delete(peticion)
  }
}

/**
 * 14/12 (iPhone con 6.12.57: el mapa se portaba como con el worker viejo al mando): la activación copiaba ~7 MB
 * (`copiarLoQueHayParaLaPaginaViva`) ANTES de `clients.claim()`, dentro de `waitUntil`. Mientras un worker está
 * «activating» el navegador retiene todas las peticiones de la página hasta que acabe, y el control no pasaba al nuevo
 * hasta el final: la segunda apertura llegaba con el viejo (o esperando). Ahora la activación sólo limpia lo ligero y toma
 * el control; la copia (para la página vieja, que poda al terminar SU carga, decenas de segundos después) va después,
 * fuera de la activación. ponytail: si el sistema mata el worker a mitad de la copia, la siguiente activación la completa.
 */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.resolve()
      .then(() =>
        caches.keys().then((keys) =>
          Promise.all(
            keys
              .filter((key) => {
                // Las teselas y las fotos siguen su propio ciclo: cuestan mucho
                // de descargar y no cambian entre versiones.
                if (key.startsWith('saga-route-tile-coverage-') && key !== TILE_CACHE_NAME) return true
                if (key.startsWith('saga-field-proof-assets-') && key !== FIELD_PROOF_ASSET_CACHE) return true
                if (key.startsWith('saga-road-graph-') && key !== ROAD_GRAPH_CACHE) return true
                return false
              })
              .map((key) => caches.delete(key))
          )
        )
      )
      // La red vivía en la caché de teselas hasta la v2: fuera de ahí.
      .then(() =>
        caches
          .open(TILE_CACHE_NAME)
          // 22/11: con su dirección exacta. Con `ignoreSearch` el navegador recorría las ~10 600 teselas guardadas
          // (7-14 s) en CADA activación, y la primera carga tras un despliegue esperaba a que terminase.
          .then((cache) => cache.delete('/api/road-graph', SIN_QUERY_OPCIONES))
          .catch(() => undefined)
      )
      .then(() => self.clients.claim())
      .then(() => {
        void copiarLoQueHayParaLaPaginaViva()
          .catch(() => undefined)
          .then(() => mudarCachesViejas())
          .catch(() => undefined)
      })
  )
})

self.addEventListener('message', (event) => {
  const data = event.data || {}

  // La app pide tomar el control cuando detecta que hay un worker esperando.
  // El skipWaiting del install no siempre basta: se ha visto quedarse en
  // 'waiting' con el viejo al mando, y el jugador seguía con la versión antigua.
  if (data.type === 'SAGA_SKIP_WAITING') {
    self.skipWaiting()
    return
  }

  // (Antes aquí llegaba `SAGA_CACHE_PLAYER_SHELL`: la app pedía al worker que
  // bajara sus paquetes. Ahora los baja ella misma, con barra de progreso.)
})

/* ------------------------------------------------------------------ *
 * El ultimo eslabon: vaciar la cola con la aplicacion CERRADA.
 *
 * Con la pantalla apagada y la pagina viva la cola ya sube sola (4.9.10).
 * Pero si Android CONGELA la pestania -la aplicacion en segundo plano un rato
 * largo- ahi no corre nada: ni el ciclo de 30 s ni ningun temporizador. El
 * jugador acaba la ruta, guarda el movil, y su ultimo nodo puede no llegar
 * nunca. Background Sync es lo unico que despierta al service worker cuando
 * vuelve la red aunque la pagina no este abierta.
 *
 * POR QUE ES SEGURO TENER DOS CAMINOS HACIA /api/events/sync: porque el
 * servidor aguanta que le llegue lo mismo dos veces o lo de una partida ya
 * borrada, y las dos cosas estan verificadas contra produccion:
 *
 *     client_event_id      duplicados -> se contestan como duplicados
 *     stale_before_reset   anterior a un reinicio -> se ignora
 *
 * Sin esos dos candados esto seria una forma nueva de contar dos veces.
 *
 * ALCANCE: Background Sync es de Chromium (Chrome y Edge en Android). En iOS no
 * existe. Cubre a la mayoria, no a todos, y por eso el ciclo de 30 s de la
 * aplicacion se queda donde esta: esto se SUMA, no sustituye.
 * ------------------------------------------------------------------ */

const ETIQUETA_COLA = 'saga-cola-offline'
const BASE_OFFLINE = 'saga-engine-offline-v1'
const ALMACEN_COLA = 'event_queue'

function abrirBaseOffline() {
  return new Promise((resolve, reject) => {
    // Sin numero de version a proposito: si se abre con uno mas alto se
    // dispararia una migracion desde aqui, y quien crea el esquema es la
    // aplicacion, no el service worker.
    const peticion = indexedDB.open(BASE_OFFLINE)
    // Si la base aún no existe, NO se crea vacía en la versión 1: la app ya no correría su migración y se quedaría
    // sin almacenes para siempre. Se aborta y la app la creará bien al abrirse.
    peticion.onupgradeneeded = () => peticion.transaction.abort()
    peticion.onsuccess = () => resolve(peticion.result)
    peticion.onerror = () => reject(peticion.error)
  })
}

function leerPendientes(db) {
  return new Promise((resolve) => {
    if (!db.objectStoreNames.contains(ALMACEN_COLA)) {
      resolve([])
      return
    }
    const peticion = db.transaction(ALMACEN_COLA).objectStore(ALMACEN_COLA).getAll()
    peticion.onsuccess = () => {
      const filas = peticion.result || []
      resolve(
        filas
          .filter((fila) => fila && fila.status !== 'synced')
          // El orden ES el progreso del jugador: el servidor aplica los avances
          // segun le llegan. Manda `seq` (crece siempre); la hora del movil se
          // corrige al volver la cobertura y no sirve para ordenar.
          .sort(
            (a, b) =>
              (a.seq || 0) - (b.seq || 0) || String(a.created_at).localeCompare(String(b.created_at)),
          )
      )
    }
    peticion.onerror = () => resolve([])
  })
}

// Como `rechazoQueSeAvisa` de la app: un nodo rechazado para siempre se cierra, pero con su motivo, para que la app
// enseñe «N nodos no aceptados» (antes el SW lo cerraba sin más y el jugador no se enteraba nunca).
const RECHAZOS_SIN_AVISO = ['already_advanced', 'mission_already_complete']
function rechazoQueSeAvisa(evento, respuesta) {
  if (evento.type !== 'node_completed' || !respuesta) return null
  const tecnico = String(respuesta.error || '').toLowerCase()
  if (!tecnico || !RECHAZOS_DEFINITIVOS.some((r) => tecnico.includes(r))) return null
  if (RECHAZOS_SIN_AVISO.some((r) => tecnico.includes(r))) return null
  return {
    rechazado: true,
    motivo: String(respuesta.motivo || '').trim() || 'El servidor no lo aceptó.',
    rechazo_nodo: String(respuesta.stage_id ?? respuesta.node_id ?? evento.node_id ?? ''),
    last_error: tecnico,
  }
}

function marcarSubidos(db, ids, rechazos = new Map(), recibos = new Set()) {
  return new Promise((resolve) => {
    if (!ids.length || !db.objectStoreNames.contains(ALMACEN_COLA)) {
      resolve()
      return
    }
    const tx = db.transaction(ALMACEN_COLA, 'readwrite')
    const almacen = tx.objectStore(ALMACEN_COLA)
    ids.forEach((id) => {
      const lectura = almacen.get(id)
      lectura.onsuccess = () => {
        const fila = lectura.result
        if (!fila) return
        // Lo subido sin un rechazo que enseñar se BORRA (22/10): marcado `synced` se quedaba para siempre si la
        // página no volvía a subir nada (sólo podaba tras mandar algo, y sólo lo de su jugador).
        if (rechazos.has(id)) almacen.put({ ...fila, status: 'synced', ...rechazos.get(id) })
        // 24/12: un nodo aceptado espera aquí a que la página guarde su recibo y lo borre (`podarColaSubida`): si el
        // servidor salta al de respaldo antes de replicar, con el recibo se repone; sin él, el jugador se quedaba atascado.
        // Sin el error de un intento anterior: con él, la página lo daba por no aceptado y no guardaba el recibo.
        else if (recibos.has(id)) almacen.put({ ...fila, status: 'synced', last_error: undefined })
        else almacen.delete(id)
      }
    })
    tx.oncomplete = () => resolve()
    // Sin espacio, un `put` echa atrás la transacción entera: se repite sólo con los aceptados, que se borran (un rechazo
    // se queda para que lo cierre la página). Y `onabort` siempre: sin él esto no acababa nunca, con el candado cogido.
    let acabada = false
    tx.onerror = tx.onabort = () => {
      if (acabada) return
      acabada = true
      resolve(recibos.size || rechazos.size ? marcarSubidos(db, ids.filter((id) => !rechazos.has(id))) : undefined)
    }
  })
}

function aFormatoDeEnvio(evento) {
  return {
    client_event_id: evento.id,
    type: evento.type,
    source: evento.source || 'offline_queue',
    team_id: evento.team_id,
    node_id: evento.node_id,
    payload: {
      ...(evento.payload || {}),
      local_event_id: evento.id,
      // Esta fecha es la que deja al servidor distinguir un avance de la
      // partida de ahora de uno de una partida ya reiniciada. Sin ella, el
      // candado del reinicio no puede hacer su trabajo.
      local_created_at: evento.created_at,
      retry_count: evento.retry_count,
      // Para poder ver en el registro del servidor que vino por aqui.
      via: 'background_sync',
    },
  }
}

// Igual que en la aplicacion (missionPack.ts): un rechazo definitivo no se
// reintenta jamas, y una tanda no pasa de 50 para no chocar con el tope del
// servidor (400 y la cola atascada para siempre).
const RECHAZOS_DEFINITIVOS = [
  'invalid_completion_code',
  'missing_required_item',
  'mission_already_complete',
  'already_advanced',
  'too_far_from_node',
  'after_rejected_node',
  'unsupported_event_type',
]
// La app sube tandas de 100 porque van comprimidas (revisión 19/10); aquí van sin comprimir y se quedan en 50.
const TANDA_DE_ENVIO = 50

function aceptado(respuestaDelEvento) {
  if (!respuestaDelEvento) return false
  // Un duplicado trae el estado con que se guardó la primera vez: si aquella se rechazó, no es un «sí» (revisión 19/10).
  const estado = String(respuestaDelEvento.status || '').toLowerCase()
  if (['pending', 'synced', 'ok', 'applied', 'ignored'].includes(estado)) return true
  const motivo = String(respuestaDelEvento.error || '').toLowerCase()
  return RECHAZOS_DEFINITIVOS.some((rechazo) => motivo.includes(rechazo))
}

async function vaciarColaEnSegundoPlano() {
  // Sin base todavía (la crea la app) no hay nada que subir.
  const db = await abrirBaseOffline().catch(() => null)
  if (!db) return
  try {
    const pendientes = await leerPendientes(db)
    if (!pendientes.length) return

    // Cada jugador, su peticion: el endpoint recibe un `user` y este movil
    // podria tener cola de mas de uno si se cambio de jugador.
    const porJugador = new Map()
    pendientes.forEach((evento) => {
      const quen = evento.user
      if (!quen) return
      if (!porJugador.has(quen)) porJugador.set(quen, [])
      porJugador.get(quen).push(evento)
    })

    let hayRechazados = false

    for (const [quen, todos] of porJugador) {
      // Un nodo que pide un objeto necesita la mochila del móvil, y la mochila vive en el almacenamiento de la página,
      // que aquí no se ve: sin ella el servidor lo rechaza para siempre (missing_required_item). Desde ese nodo, la cola
      // la sube la propia aplicación, que sí la manda (revisión 19/10).
      // OJO: todo `node_completed` lleva `requirement` (sin objeto, `{required:false}`): sólo cuenta si pide uno.
      const corte = todos.findIndex(
        (evento) => evento.type === 'node_completed' && evento.payload?.requirement?.itemId,
      )
      const eventos = corte < 0 ? todos : todos.slice(0, corte)
      for (let desde = 0; desde < eventos.length; desde += TANDA_DE_ENVIO) {
        const tanda = eventos.slice(desde, desde + TANDA_DE_ENVIO)

        const response = await fetch('/api/events/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // El endpoint exige pase de jugador; sin cookie son 403.
          credentials: 'include',
          // Con límite (revisión 19/10): colgada con una barra, retenía el candado de la cola y la app no subía.
          // Al cortarse lanza y el navegador reintenta el sync solo.
          signal:
            typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
              ? AbortSignal.timeout(30000)
              : undefined,
          // `client_sent_at_ms`: la hora del móvil al enviar (contrato 7), para que
          // el servidor pueda corregir las horas de los eventos de la cola.
          body: JSON.stringify({
            user: quen,
            events: tanda.map(aFormatoDeEnvio),
            client_sent_at_ms: Date.now(),
          }),
        })

        // Si no lo acepta NO se marca nada: marcarlo antes de tiempo perderia el
        // avance para siempre. Al lanzar, el navegador reintenta el sync solo.
        if (!response.ok) {
          throw new Error('el servidor no acepto la cola: ' + response.status)
        }

        // Un 200 NO quiere decir que todos los eventos entraron: el servidor
        // contesta por cada uno, y uno rechazado por algo pasajero (la mision
        // aun no ha empezado, por ejemplo) hay que dejarlo para otro intento.
        // Antes se marcaba TODO como subido con solo ver el 200.
        const cuerpo = await response.json().catch(() => ({}))
        const respuestas = Array.isArray(cuerpo.events) ? cuerpo.events : []
        const porIdCliente = new Map(
          respuestas.filter((r) => r && r.client_event_id).map((r) => [String(r.client_event_id), r]),
        )

        const subidos = []
        const rechazos = new Map()
        const recibos = new Set()
        tanda.forEach((evento, indice) => {
          const suya = porIdCliente.get(evento.id) || respuestas[indice]
          if (aceptado(suya)) {
            subidos.push(evento.id)
            const rechazo = rechazoQueSeAvisa(evento, suya)
            if (rechazo) rechazos.set(evento.id, rechazo)
            else if (evento.type === 'node_completed' && String(suya.status).toLowerCase() === 'synced') recibos.add(evento.id)
          } else hayRechazados = true
        })

        await marcarSubidos(db, subidos, rechazos, recibos)
      }
    }

    if (hayRechazados) throw new Error('quedan eventos sin aceptar: se reintenta')
  } finally {
    db.close()
  }
}

// El mismo candado que la app (missionPack.ts, `conCandadoDeCola`; revisión 19/10): al volver la red el SW y la
// página subían la misma cola a la vez. Aquí SÍ se espera a la página, y la cola se lee después, ya subida.
function conCandadoDeCola(trabajo) {
  const candados = self.navigator && self.navigator.locks
  if (!candados || typeof candados.request !== 'function') return trabajo()
  return candados.request('saga-cola', () => trabajo())
}

self.addEventListener('sync', (event) => {
  if (event.tag !== ETIQUETA_COLA) return
  event.waitUntil(conCandadoDeCola(vaciarColaEnSegundoPlano))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  /**
   * 30/11 (offline total): lo que baja la pantalla de carga (`X-Saga-Carga`) va DIRECTO a la red, sea lo que sea. Las
   * teselas sueltas de la descarga pasaban por la cola de abajo: con la red medida lenta o media, el service worker
   * contestaba a la `/map-tiles/2x/…` con la SENCILLA (o, a z19, con un píxel vacío) y la pantalla de carga lo guardaba
   * bajo la dirección doble para siempre: sin red, menos calidad o un hueco teniendo el mapa «completo».
   */
  if (request.headers.get('X-Saga-Carga') === '1') return

  const url = new URL(request.url)

  /**
   * Teselas de imagen Y de elevación, las dos desde la caché primero.
   *
   * Aquí sólo estaban las de imagen. Sin red, el mapa 3D pedía la
   * elevación (/dem-tiles/), el service worker la dejaba pasar a la red,
   * la red no estaba, y el monte salía PLANO: "sin cobertura era otro
   * mapa, no tenía el mismo desnivel". Las teselas de imagen sí llegaban,
   * lo que lo hacía aún más raro. Es la misma caché en la que la pantalla
   * de carga las guarda.
   */
  // La red de caminos va con las teselas: misma caché, mismo "primero lo
  // guardado", para que la guía redirija por carreteras sin cobertura.
  // 05/12 (poca cobertura): SÓLO lo guardado. Pesa 7-21 MB y la baja la pantalla de carga (con `X-Saga-Carga`, que ya
  // salió arriba directa a la red); si allí no se guardó, el mapa la pedía en plena partida y la bajaba de fondo (o 30 s
  // de ella, cortada y vuelta a empezar en cada reintento) compitiendo con la cola de avances. Sin ella, la guía va recta.
  if (url.pathname === '/api/road-graph') {
    event.respondWith(
      caches
        .open(ROAD_GRAPH_CACHE)
        .then((cache) => cache.match(request, SIN_QUERY_OPCIONES))
        .then((guardada) => guardada || new Response('', { status: 503, headers: { 'X-Saga-Solo-Cache': '1' } }))
    )
    return
  }

  // Los edificios del mapa 3D: primero lo guardado (5.53: con versión; 30/11: también sin ella, cuando el panel aún no
  // preparó el mapa 3D: iban red primero y con una barra esperaban 4 s a cada apertura). Los baja y los renueva la
  // pantalla de carga. Si no hay nada, una colección vacía: el mapa sigue sin casas, sin errores.
  if (url.pathname === '/api/edificios') {
    event.respondWith(
      versionadoPrimero(TILE_CACHE_NAME, request, esJsonValido, () =>
        new Response('{"type":"FeatureCollection","features":[]}', {
          headers: { 'Content-Type': 'application/json' },
        })
      )
    )
    return
  }

  // Satélite de Esri del conmutador de diagnóstico `?mapa=esri`: siempre de la red, nunca a la caché del mapa.
  if (url.pathname.startsWith('/map-tiles/esri/')) return

  // 23/11: el relieve suelto en WebP (`f=webp`) lo pide la descarga del mapa y lo guarda ella bajo la dirección `.png`:
  // directo a la red, sin una segunda copia con la dirección `f=webp`.
  if (url.pathname.startsWith('/dem-tiles/') && url.searchParams.get('f') === 'webp') return

  if (url.pathname.startsWith('/dem-tiles/') && url.searchParams.has('v')) {
    event.respondWith(versionadoPrimero(TILE_CACHE_NAME, request, esTeselaValida, undefined, 120))
    return
  }

  if (
    url.pathname.startsWith('/map-tiles/') ||
    url.pathname.startsWith('/dem-tiles/')
  ) {
    event.respondWith(teselaPrimeroGuardada(request))
    return
  }

  if (url.origin !== self.location.origin) return

  /**
   * Fotos de campo: SÓLO la miniatura y la foto. Aquí entraba todo
   * `/api/field-proofs/*`, también el zip de `/download` (todas las fotos de la
   * ruta, decenas de megas) que se quedaba guardado en el móvil para siempre.
   * Las fotos borradas o purgadas las quita la app de esta caché al llegar la
   * lista nueva (`olvidarFotosRetiradas`).
   */
  if (esFotoDeCampo(url.pathname)) {
    // 26/10: se busca CON la query. La foto lleva `?v=<huella>`: cuando la original sustituye a la ligera la URL
    // cambia y, con `ignoreSearch`, la copia guardada de la ligera seguiría casando para siempre.
    event.respondWith(
      customCacheFirst(FIELD_PROOF_ASSET_CACHE, request, {
        esValida: esFotoValida,
        buscar: { ignoreMethod: true, ignoreVary: true },
        otraVersion: true,
        tope: 30000,
      })
    )
    return
  }

  /**
   * Fotos de los jugadores.
   *
   * Van por su propio endpoint en vez de dentro de la tabla de equipo, que se
   * pide cada 5 segundos. Se cachean como las fotos de ruta: se bajan una vez y
   * siguen ahí sin cobertura, así que en el monte las caras del equipo se ven
   * igual.
   *
   * La versión de la foto va en `?v=`, así que aquí se busca CON la query: con
   * `ignoreSearch` una foto cambiada desde administración nunca se refrescaba,
   * porque la copia vieja seguía casando con la URL nueva.
   */
  if (url.pathname.startsWith('/api/player-avatar/') && request.method === 'GET') {
    event.respondWith(
      customCacheFirst(FIELD_PROOF_ASSET_CACHE, request, {
        buscar: { ignoreMethod: true, ignoreVary: true },
        esValida: esFotoValida,
        // 22/11: como /media/nodo/: con una barra, sin tope la foto se quedaba pidiendo para siempre.
        otraVersion: true,
        tope: 30000,
      })
    )
    return
  }

  /**
   * La foto de un nodo.
   *
   * Mismo trato que los avatares: la URL trae la huella del contenido, asi que
   * se puede guardar y no caduca nunca; si la foto cambia, cambia la URL y se
   * baja sola. Esto es lo que permite que el mosaico del nodo final se juegue
   * sin cobertura ahora que la foto no viaja dentro del JSON de la partida.
   */
  if (url.pathname.startsWith('/media/nodo/')) {
    event.respondWith(customCacheFirst(FIELD_PROOF_ASSET_CACHE, request, { esValida: esFotoValida, tope: 30000 }))
    return
  }

  if (shouldBypass(url)) return

  if (request.mode === 'navigate') {
    event.respondWith(navegarConCopiaALaVista(request, event))
    return
  }

  // 22/11: lo que baja la pantalla de carga (con `X-Saga-Carga`) ya salió directo a la red al principio.
  if (isShellAsset(url)) {
    event.respondWith(cacheFirst(request))
  }
})
