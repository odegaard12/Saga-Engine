import { esErrorDeCuota } from './almacenamiento'
import { CACHE_DE_PARTES } from './descargaReanudable'
import { CABECERA_DE_CARGA, esperarAQueSePuedaBajar, fetchConLimite } from './peticiones'
import { recargarCuandoSeaSeguro } from './recargaSegura'

/**
 * Nombre FIJO, el mismo que usa public/sw.js.
 *
 * Llevaba la versión del build dentro, así que cada despliegue estrenaba caché
 * vacía y el service worker tiraba la anterior en el mismo instante. Con red no
 * se nota. Sin red —abrir la aplicación en el aparcamiento el día después de un
 * despliegue— dejaba al jugador sin aplicación: la vieja borrada y la nueva sin
 * llenar. Los ficheros llevan su hash en la URL, así que dos versiones conviven
 * aquí sin pisarse.
 */
const PLAYER_SHELL_CACHE = 'saga-player-shell'

/** La caché de teselas, que va por su cuenta. Igual que en public/sw.js. */
const TILE_CACHE_NAME = 'saga-route-tile-coverage-v5.55-terrarium'

/** La de fotos de campo y avatares. Igual que en public/sw.js. */
const FIELD_PROOF_CACHE_NAME = 'saga-field-proof-assets-v3.9.6'
/** Tiene que coincidir con sw.js y mapTileCache.ts. */
const ROAD_GRAPH_CACHE = 'saga-road-graph-v2'

/**
 * Tira las cachés de SAGA que ya no usa nadie.
 *
 * La limpieza del service worker sólo corre al instalarse uno nuevo, y eso no
 * siempre pasa. Medido en el móvil: quedaban 1161 teselas duplicadas de una
 * versión antigua además de las actuales. En un teléfono justo de espacio el
 * navegador acaba tirando cachés enteras —incluida la buena— y el jugador se
 * queda sin mapa en el monte.
 *
 * ⚠️ Las viejas del shell NO se tocan aquí: de mudarlas se encarga el service
 * worker al activarse, copiando antes de borrar. Borrarlas desde aquí sería
 * volver al fallo de dejar a alguien sin aplicación.
 */
export async function purgeStaleCaches(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0

  try {
    const nombres = await caches.keys()

    const sobran = nombres.filter((nombre) => {
      if (!nombre.startsWith('saga-')) return false
      if (nombre === PLAYER_SHELL_CACHE) return false
      if (nombre === TILE_CACHE_NAME) return false
      if (nombre === FIELD_PROOF_CACHE_NAME) return false
      // La red de caminos (7-21 MB): sin esto se borraba en CADA arranque, también en modo avión (revisión 19/10).
      if (nombre === ROAD_GRAPH_CACHE) return false
      // Los trozos de una foto grande a medio bajar: se retoman al volver a abrir (24/12). Caducan solos a los 3 días.
      if (nombre === CACHE_DE_PARTES) return false
      // Las del shell con versión las muda el service worker.
      if (nombre.startsWith('saga-player-shell')) return false
      return true
    })

    await Promise.all(sobran.map((nombre) => caches.delete(nombre)))
    return sobran.length
  } catch {
    return 0
  }
}

let registroEnCurso: Promise<ServiceWorkerRegistration | null> | null = null

/**
 * Registra el service worker. Una vez por página, llámese desde donde se llame:
 * cada llamada de más añadía otro escuchador de `controllerchange`.
 */
export async function registerPlayerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!registroEnCurso) {
    registroEnCurso = registrar().then((registro) => {
      // Si no salió (sin worker, sin red al registrar) se puede volver a probar.
      if (!registro) registroEnCurso = null
      return registro
    })
  }
  return registroEnCurso
}

async function registrar(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined') return null
  if (!('serviceWorker' in navigator)) return null

  const hadController = Boolean(navigator.serviceWorker.controller)

  const reloadKey = `${PLAYER_SHELL_CACHE}:controller-reload`

  if (hadController) {
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        try {
          if (window.sessionStorage.getItem(reloadKey) === '1') {
            return
          }

          try {
            window.sessionStorage.setItem(reloadKey, '1')
          } catch (e) {
            console.warn('Storage quota exceeded', e)
          }
        } catch {
          // Reload still works when sessionStorage is unavailable.
        }

        /**
         * Un worker nuevo tomó el control: la versión nueva se aplica cuando
         * no estorbe.
         *
         * Aquí se recargaba EN EL ACTO. Al desplegar, cada móvil con la
         * aplicación abierta se recargaba a la vez, a mitad de minijuego, con
         * el intento perdido. Ahora se espera a que la aplicación pase a
         * segundo plano y no haya nada abierto; si eso no ocurre, la versión
         * nueva llega en el siguiente arranque, que es lo que pasaría igual.
         * Los ficheros llevan su hash y conviven en la caché, así que la
         * página vieja sigue funcionando mientras tanto.
         */
        recargarCuandoSeaSeguro({ soloOculta: true })
      },
      { once: true }
    )
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    })

    // La comprobación de si hay un worker nuevo pide sw.js a la red: con la
    // cobertura justa puede quedarse colgada, y no puede retener a quien espera a
    // que la aplicación se registre (la descarga de la pantalla de carga).
    await Promise.race([
      registration.update().catch(() => undefined),
      new Promise<void>((resolver) => window.setTimeout(resolver, 4000)),
    ])

    /**
     * Un service worker nuevo puede quedarse ESPERANDO indefinidamente.
     *
     * Aunque el propio worker llama a skipWaiting al instalarse, se ha visto
     * quedarse en 'waiting' con el viejo todavía al mando: el jugador seguía con
     * la versión anterior aunque el servidor ya tuviese otra, y sólo cambiaba
     * cerrando todas las pestañas. Un despliegue el día del evento no llegaría
     * a los móviles que ya tuviesen la app abierta.
     *
     * Aquí se le manda tomar el control, y se repite cuando aparezca uno nuevo.
     */
    const activarSiEspera = () => {
      registration.waiting?.postMessage({ type: 'SAGA_SKIP_WAITING' })
    }

    activarSiEspera()

    registration.addEventListener('updatefound', () => {
      const entrante = registration.installing
      if (!entrante) return
      entrante.addEventListener('statechange', () => {
        if (entrante.state === 'installed') activarSiEspera()
      })
    })

    // Se hace aquí, en cada arranque, y no sólo al instalar un service worker
    // nuevo: es la única forma de que las cachés viejas desaparezcan de verdad.
    void purgeStaleCaches()

    return registration
  } catch {
    // Offline shell is best-effort; mission data remains local.
    return null
  }
}

/**
 * Espera a que haya un service worker activo, pero no para siempre.
 *
 * `serviceWorker.ready` no resuelve nunca si el registro falla (un 404 en
 * sw.js, un contexto no seguro): esperarlo a pelo dejaba colgada la descarga
 * de la aplicación entera.
 */
async function waitForServiceWorkerReady(
  limiteMs = 5000
): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined') return null
  if (!('serviceWorker' in navigator)) return null

  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolver) => window.setTimeout(() => resolver(null), limiteMs)),
    ])
  } catch {
    return null
  }
}

function sameOriginPath(value: string): string | null {
  try {
    const url = new URL(value, window.location.origin)
    if (url.origin !== window.location.origin) return null
    return `${url.pathname}${url.search}`
  } catch {
    return null
  }
}

function collectShellUrls(playerUrl: string): string[] {
  const urls = new Set<string>([
    sameOriginPath(playerUrl) || '/',
    '/manifest.webmanifest',
    // Aquí se precargaban opencv.js (11 MB) y su worker, que era lo más pesado
    // que tenía que bajarse un jugador antes de salir al monte. El lector nuevo
    // va dentro del propio paquete de la aplicación.
  ])

  document.querySelectorAll<HTMLScriptElement>('script[src]').forEach((script) => {
    const path = sameOriginPath(script.src)
    if (path) urls.add(path)
  })

  document.querySelectorAll<HTMLLinkElement>('link[href]').forEach((link) => {
    const rel = String(link.rel || '').toLowerCase()
    if (!['stylesheet', 'icon', 'manifest', 'apple-touch-icon'].includes(rel)) return
    const path = sameOriginPath(link.href)
    if (path) urls.add(path)
  })

  return Array.from(urls)
}

/**
 * Dónde se guarda, dentro de la caché del shell, la última lista de paquetes.
 *
 * Sin red no se puede pedir `/player-precache.json`, pero sí hace falta saber
 * QUÉ paquetes debería haber para comprobar que están todos. Por eso la copia
 * de la última vez que hubo red vive en la propia caché. El service worker no
 * intercepta esa ruta (no es de /assets/ ni es una navegación), así que este
 * duplicado sólo lo lee `verificarPaquetesDelJugador`.
 */
const CLAVE_LISTA_DE_PAQUETES = '/player-precache.json'

/**
 * Todos los paquetes del jugador, según la lista que escribe el build.
 *
 * `collectShellUrls` sólo ve lo que está en el HTML (el paquete de arranque).
 * Lo que se carga con import() —el mapa, cada minijuego, los paneles— no
 * aparece ahí, y sin esto sólo quedaba guardado si el jugador ya lo había
 * abierto con cobertura: un minijuego que aún no había tocado no cargaba sin
 * red. La lista sale del propio build (`/player-precache.json`) e incluye todo
 * lo que puede pedir el móvil del jugador, y nada del panel de administración.
 *
 * Con red se pide la lista de ahora (y se guarda una copia). Sin red se usa la
 * copia de la última vez (`deCopia`). `null` = no hay lista de ninguna clase (servidor
 * viejo, desarrollo): quien llama decide qué hacer, y no debe bloquear al jugador.
 */
async function leerListaDePaquetes(
  soloCopia = false
): Promise<{ rutas: string[]; deCopia: boolean } | null> {
  if (typeof window === 'undefined') return null

  const aRutas = (cuerpo: unknown): string[] | null => {
    const files = (cuerpo as { files?: unknown } | null)?.files
    if (!Array.isArray(files)) return null
    return files
      .filter((f): f is string => typeof f === 'string')
      .map((f) => sameOriginPath(f))
      // 14/11: además de los paquetes de /assets/, los dos iconos grandes de instalación (ver ICONOS_DE_INSTALACION).
      .filter((f): f is string => Boolean(f && (f.startsWith('/assets/') || ICONOS_DE_INSTALACION.has(f))))
  }

  // 01/11: `soloCopia`: la que guardó la carga hace un momento; sin pedirla otra vez a la red (con el mapa pidiendo
  // teselas a la vez, esa petición esperaba ~20 s en la cola del navegador).
  if (!soloCopia)
    try {
      const respuesta = await fetchConLimite(
        '/player-precache.json',
        { cache: 'no-store', credentials: 'same-origin' },
        6000
      )
      if (respuesta.ok) {
        const texto = await respuesta.text()
        const rutas = aRutas(JSON.parse(texto))
        if (rutas) {
          try {
            const cache = await caches.open(PLAYER_SHELL_CACHE)
            await cache.put(
              CLAVE_LISTA_DE_PAQUETES,
              new Response(texto, { headers: { 'Content-Type': 'application/json' } })
            )
          } catch {
            // Sin la copia, sin red no se podrá verificar; el resto sigue igual.
          }
          return { rutas, deCopia: false }
        }
      }
    } catch {
      // Sin red: se prueba con la copia guardada.
    }

  try {
    if (!('caches' in window)) return null
    const cache = await caches.open(PLAYER_SHELL_CACHE)
    const guardada = await cache.match(CLAVE_LISTA_DE_PAQUETES)
    if (!guardada) return null
    const rutas = aRutas(await guardada.json())
    return rutas ? { rutas, deCopia: true } : null
  } catch {
    return null
  }
}

/**
 * Los paquetes de /assets/ que carga ESTA página (el script de módulo que está corriendo, sus precargas y su hoja de
 * estilo): son de la versión que está corriendo, esté o no en la lista.
 */
function paquetesDeEstaPagina(): string[] {
  if (typeof document === 'undefined') return []
  const rutas = new Set<string>()
  document.querySelectorAll<HTMLScriptElement>('script[src]').forEach((script) => {
    const ruta = sameOriginPath(script.src)
    if (ruta?.startsWith('/assets/')) rutas.add(ruta.split('?')[0])
  })
  document.querySelectorAll<HTMLLinkElement>('link[href]').forEach((link) => {
    if (!['stylesheet', 'modulepreload'].includes(String(link.rel || '').toLowerCase())) return
    const ruta = sameOriginPath(link.href)
    if (ruta?.startsWith('/assets/')) rutas.add(ruta.split('?')[0])
  })
  return [...rutas]
}

/** Los paquetes de /assets/ que pide un HTML (sus `src`/`href`). */
function paquetesDelHtml(html: string): string[] {
  return [...html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"?]+)/g)]
    .map((m) => sameOriginPath(m[1])?.split('?')[0])
    .filter((r): r is string => Boolean(r?.startsWith('/assets/')))
}

/**
 * Tira de la caché del shell los paquetes de versiones viejas (22/10). El nombre es fijo y los ficheros llevan su
 * hash, así que cada despliegue sumaba la versión nueva sin quitar ninguna: unos 5,5 MB más cada vez. Sólo tras una
 * carga completa con la lista de AHORA (no la copia: ésa puede ser de otra versión), y nunca lo que usa esta página.
 * 24/12: los personajes también (su nombre lleva la huella: al cambiarlos, los 7 MB viejos se quedaban para siempre);
 * si la lista no trae ninguno, no dice nada de ellos y no se tocan.
 */
export async function podarPaquetesViejos(cache: Cache, lista: string[]): Promise<void> {
  const enLista = new Set(lista.map((r) => r.split('?')[0]))
  // 01/11 (fallo de la primera entrada tras actualizar): el service worker sirve el HTML GUARDADO (el de la versión
  // vieja) hasta que sus paquetes nuevos están, así que esta página puede ser la vieja mientras se baja la nueva. Sus
  // trozos perezosos (mapa, ranking, mochila, hojas) no salen en el HTML: se borraban aquí y cada import() daba 404,
  // con el mapa en gris y los botones muertos hasta salir y volver a entrar. Si lo que corre no es de la lista
  // nueva, no se poda: se hará en la primera carga completa con la página ya nueva.
  if (paquetesDeEstaPagina().some((r) => !enLista.has(r.split('?')[0]))) return
  const vigentes = new Set([...enLista, ...paquetesDeEstaPagina().map((r) => r.split('?')[0])])
  const traePersonajes = lista.some((r) => r.startsWith(RUTA_DE_AVATARES))
  for (const peticion of await cache.keys()) {
    const ruta = sameOriginPath(peticion.url)?.split('?')[0]
    if (!ruta?.startsWith('/assets/') || vigentes.has(ruta)) continue
    if (ruta.startsWith(RUTA_DE_AVATARES) && !traePersonajes) continue
    await cache.delete(peticion).catch(() => false)
  }
}

/** Resultado de comprobar qué paquetes del jugador están de verdad en el móvil. */
export interface InformeDePaquetes {
  /** Cuántos debería haber: la página, el manifiesto y todos los paquetes de la lista. */
  total: number
  guardados: number
  /** Rutas que faltan (vacío = todo guardado). */
  faltan: string[]
  /** Todo lo necesario está guardado. `true` también si no hay lista que comprobar. */
  completo: boolean
  /** No había lista (servidor viejo o desarrollo): no se pudo comprobar nada. */
  sinLista: boolean
}

function rutasEsperadas(playerUrl: string, lista: string[]): string[] {
  return Array.from(
    new Set(['/', sameOriginPath(playerUrl) || '/', '/manifest.webmanifest', ...lista])
  )
}

/**
 * 31/12 (cargas): por su dirección exacta, que es inmediato. Sin mirar lo que va detrás de «?» Chrome recorre la caché entera en cada consulta: al
 * abrir eran 173 recorridos a la vez y los modelos de los personajes esperaban detrás. Así sólo si no sale por la directa, y nunca con los de
 * /assets/ (llevan su huella en el nombre y se guardan sin «?»): tras una versión nueva faltan cien, y eran cien recorridos por ronda.
 */
const buscarGuardado = async (cache: Cache, ruta: string) =>
  (await cache.match(ruta)) || (ruta.startsWith('/assets/') ? undefined : await cache.match(ruta, { ignoreSearch: true }))

/** 31/12: en el mismo minuto preguntan lo mismo la carga, su resumen y el parte para el panel: si estaba todo, vale lo que se acaba de ver. */
const VALE_LO_VISTO_MS = 2 * 60_000
let todoEstaba: { url: string; en: number; informe: InformeDePaquetes } | null = null

/**
 * ¿Están en la caché TODOS los paquetes que puede pedir el jugador?
 *
 * Es lo que decide si el panel «Prepararse antes de saír» puede decir que está
 * listo: no basta con que la misión y el mapa estén guardados si al abrir un
 * minijuego el paquete de su familia sigue sin bajar. Comprueba uno a uno con
 * `cache.match`, no se fía de que la descarga «haya terminado».
 */
export async function verificarPaquetesDelJugador(
  playerUrl = '/',
  opciones: { soloCopia?: boolean } = {}
): Promise<InformeDePaquetes> {
  const vacio: InformeDePaquetes = {
    total: 0,
    guardados: 0,
    faltan: [],
    completo: true,
    sinLista: true,
  }
  if (typeof window === 'undefined' || !('caches' in window)) return vacio
  if (opciones.soloCopia && todoEstaba?.url === playerUrl && Math.abs(Date.now() - todoEstaba.en) < VALE_LO_VISTO_MS)
    return todoEstaba.informe
  todoEstaba = null

  const leida = await leerListaDePaquetes(Boolean(opciones.soloCopia))
  if (!leida) return vacio
  const lista = leida.rutas

  try {
    const cache = await caches.open(PLAYER_SHELL_CACHE)
    const esperados = rutasEsperadas(playerUrl, lista)
    // 01/11: en paralelo. Una a una (con ignoreSearch, que recorre la caché) eran >20 s con el mapa pintándose.
    const estan = await Promise.all(esperados.map((ruta) => buscarGuardado(cache, ruta).then(Boolean)))
    const faltan: string[] = esperados.filter((_, i) => !estan[i])
    // Sin red la lista es la copia de la última vez. Si un despliegue se bajó el HTML nuevo (el service worker lo
    // guarda al abrir con cobertura) y la red se cayó antes de bajar sus paquetes, la copia es de la versión VIEJA y
    // salía «todo guardado» con los paquetes nuevos sin bajar. Si lo que carga esta página no está en la lista, la
    // lista no es de esta versión: no se puede dar por completa.
    // 06/11 (móvil de prueba, 6.4.1 → 6.4.2): al revés también pasa. El service worker sirve la página VIEJA mientras
    // la carga baja la versión nueva y guarda su lista; la comprobación final (`soloCopia`) veía los paquetes de esta
    // página vieja fuera de la lista nueva y decía «Falta por bajar: app 12» con todo bajado. Lo que se abrirá la
    // próxima vez es la página GUARDADA (se guarda la última, con sus paquetes ya dentro): si sus paquetes están en la
    // lista, la lista es de esa versión y la página que corre ahora no cuenta. Sin pedir nada a la red (ver soloCopia).
    if (leida.deCopia) {
      const listados = new Set(lista.map((r) => r.split('?')[0]))
      const guardada =
        (await cache.match(sameOriginPath(playerUrl) || '/', { ignoreSearch: true })) ||
        (await cache.match('/'))
      const deLaGuardada = guardada ? paquetesDelHtml(await guardada.text()) : []
      if (!deLaGuardada.length || deLaGuardada.some((ruta) => !listados.has(ruta))) {
        faltan.push(...paquetesDeEstaPagina().filter((ruta) => !listados.has(ruta)))
      }
    }
    const informe = {
      total: esperados.length,
      guardados: esperados.length - faltan.length,
      faltan,
      completo: faltan.length === 0,
      sinLista: false,
    }
    if (informe.completo) todoEstaba = { url: playerUrl, en: Date.now(), informe }
    return informe
  } catch {
    return { ...vacio, sinLista: false, completo: false }
  }
}

/**
 * ¿La respuesta es lo que dice su nombre?
 *
 * Un servidor con salida a `index.html` para cualquier ruta contesta 200 con
 * HTML a un `/assets/x.js` que no existe. Guardar eso como si fuera el paquete
 * deja la aplicación rota hasta vaciar el navegador, y el 200 lo hacía pasar
 * por bueno. Es el fallo que se caza aquí; el tipo exacto de cada fichero no
 * importa (varía según el servidor) mientras no sea una página.
 */
export function contentTypeCuadra(ruta: string, tipo: string | null | undefined): boolean {
  const t = String(tipo || '').toLowerCase()
  const limpia = ruta.split('?')[0]

  // La página del jugador TIENE que ser HTML.
  if (limpia === '/' || limpia.startsWith('/player/') || limpia.endsWith('.html')) {
    return t.includes('text/html')
  }

  // Todo lo demás (paquetes, hojas de estilo, fuentes, imágenes...) puede llegar
  // con el tipo que ponga cada servidor —`text/javascript`, `application/javascript`,
  // `text/plain` en algunas máquinas—, pero NUNCA puede ser la página de salida.
  return !t.includes('text/html')
}

/** Dónde están los modelos y retratos de los avatares 3D (ver avatares3d/mixamo/rutas.ts). */
const RUTA_DE_AVATARES = '/assets/avatares/'

/**
 * Cuántas descargas a la vez: con cobertura justa, 40 en paralelo se ahogan entre sí. 31/12: 8 (eran 4): son ficheros de 1 a 100 KB y casi todo el
 * tiempo se va en esperar la respuesta de cada uno.
 */
const DESCARGAS_A_LA_VEZ = 8

export { CABECERA_DE_CARGA }

/**
 * Cómo pedir cada fichero de la pantalla de carga. Los de /assets/ llevan su huella en el nombre: la primera ronda
 * acepta la copia de la caché HTTP del navegador (los paquetes de arranque ya llegaron al abrir la página: se bajaban
 * dos veces). Los reintentos y las páginas van siempre a la red.
 */
export function modoDeCache(ruta: string, ronda: number): RequestCache {
  return ronda === 0 && ruta.split('?')[0].startsWith('/assets/') ? 'default' : 'reload'
}

/**
 * 14/11 (medido a 4G con «Entrar igualmente»): la lista va en orden alfabético y los modelos de los avatares
 * (`/assets/avatares/`, 12 MB) iban ANTES que el motor del mapa (`vendor-*`), así que MapLibre tardaba 14 s en
 * bajar lo que solo son 1,4 s y el mapa salía 15 s después del HUD. El orden de descarga (no QUÉ se baja ni cuándo se
 * da por completa la carga) pasa a ser:
 *  0. el motor del mapa; 1. lo primero del avatar propio (animaciones, su personaje y su agarre);
 *  2. el resto de la aplicación; 3. el resto de modelos de avatares; 4. los iconos grandes (solo para instalar).
 * Dentro de cada grupo se respeta el orden de la lista (el `sort` de los arrays es estable).
 */
const MOTOR_DEL_MAPA = /^\/assets\/(vendor-maplibre|maplibre-gl-worker|vendor-three|cargador|MapSurfaceGL)[.-]/
const ICONOS_DE_INSTALACION = new Set(['/saga-app-icon-512.png', '/apple-touch-icon-precomposed.png'])

export function prioridadDeDescarga(
  ruta: string,
  primeros: ReadonlySet<string>,
  arranque: ReadonlySet<string> = new Set()
): number {
  const limpia = ruta.split('?')[0]
  // 11/12 (ensayo de resistencia): con «falta ≤ 10 %» la app entra y la descarga se corta; en orden alfabético ese 10 %
  // eran justo `index-*`, `rolldown-runtime` y `vendor-react`: el móvil que se recargaba después sin red se quedaba en
  // «No se ha podido descargar todo» para siempre. Lo que la página ya necesitó para arrancar va el PRIMERO.
  if (arranque.has(limpia)) return -1
  if (MOTOR_DEL_MAPA.test(limpia)) return 0
  if (primeros.has(limpia)) return 1
  if (ICONOS_DE_INSTALACION.has(limpia)) return 4
  if (limpia.startsWith(RUTA_DE_AVATARES)) return 3
  return 2
}

/** Las mismas rutas, en el orden en que conviene bajarlas (ver `prioridadDeDescarga`). */
export function ordenarPendientes(
  rutas: readonly string[],
  primeros: readonly string[] = [],
  arranque: readonly string[] = []
): string[] {
  const enPrimeros = new Set(primeros.map((r) => r.split('?')[0]))
  const enArranque = new Set(arranque.map((r) => r.split('?')[0]))
  return rutas
    .map((ruta, i) => ({ ruta, i, p: prioridadDeDescarga(ruta, enPrimeros, enArranque) }))
    .sort((a, b) => a.p - b.p || a.i - b.i)
    .map((x) => x.ruta)
}

/** Los paquetes (JS y CSS de /assets/) que esta página ya ha pedido para arrancar: el HTML y lo que cargó después. */
export function paquetesDeArranque(): string[] {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return []
  const rutas = new Set<string>()
  for (const e of performance.getEntriesByType('resource')) {
    try {
      const ruta = new URL(e.name, 'http://x').pathname
      if (/^\/assets\/[^/]+\.(js|css)$/.test(ruta)) rutas.add(ruta)
    } catch {
      // una URL rara no es un paquete
    }
  }
  return [...rutas]
}

export interface ProgresoDeApp {
  hecho: number
  total: number
  detalle: string
  /** Bytes bajados en esta vuelta (para los MB de la pantalla de carga). */
  bytes?: number
  /** 09/12: de lo obligatorio (sin avatares, que son opcionales) falta como mucho el 10 %: la app puede entrar y seguir de fondo. */
  esencialListo?: boolean
}

export interface InformeDeDescarga extends InformeDePaquetes {
  /** El navegador dijo que no cabía más. */
  sinEspacio: boolean
  /**
   * Modelos de avatares que el servidor SÍ tiene pero no llegaron (red caída, tiempo agotado):
   * sin ellos los compañeros se ven como retratos. Los 404 no cuentan (el servidor no los tiene).
   */
  avataresSinBajar: string[]
  /**
   * 30/11: la lista bajada es de OTRA versión que la de esta página (sus paquetes no están en ella): la versión nueva
   * ya está guardada, pero lo que corre ahora es la vieja (ver `estaPaginaEsDeOtraVersion`).
   */
  paginaVieja?: boolean
}

/**
 * 30/11 (offline total): las páginas recién guardadas mandan. Una copia de la MISMA página con otra query
 * (`/player/ANA?x=1`, de otra apertura) es de otra versión, y el service worker la sirve antes por casar exacta: sin
 * red se abría la versión vieja, con su mapa viejo. Como `quitarOtrasVariantes` de sw.js, pero tras la descarga.
 */
async function quitarOtrasVariantesDe(cache: Cache, paginas: ReadonlySet<string>): Promise<void> {
  for (const clave of await cache.keys()) {
    const url = new URL(clave.url)
    if (url.search && paginas.has(url.pathname)) await cache.delete(clave)
  }
}

/**
 * 30/11 (offline total): ¿esta página es de otra versión que la lista de paquetes? Tras un despliegue la primera
 * apertura corre la página GUARDADA (la vieja) mientras la pantalla de carga baja la nueva: lo que se comprueba y baja
 * del mapa es lo de la vieja (su plan de teselas), y la nueva, al abrirla sin red, pedía lo que nadie había bajado.
 */
export function estaPaginaEsDeOtraVersion(lista: readonly string[]): boolean {
  const listados = new Set(lista.map((r) => r.split('?')[0]))
  const mios = paquetesDeEstaPagina()
  return mios.length > 0 && mios.some((ruta) => !listados.has(ruta))
}

const pausa = (ms: number) => new Promise<void>((resolver) => window.setTimeout(resolver, ms))

/**
 * Baja los paquetes del jugador que faltan, ENSEÑANDO el progreso, y comprueba
 * el resultado contra la caché.
 *
 * Es la parte «App» de la pantalla de carga. Se bajaba en segundo plano (al
 * instalarse el service worker y en cada arranque), sin pantalla y sin
 * avisar; ahora sólo se baja aquí, con la barra a la vista, y sólo lo que falta:
 * los ficheros de /assets/ llevan su hash en el nombre, así que uno guardado es
 * idéntico y no se vuelve a pedir.
 *
 * Los que fallan se reintentan (con cobertura justa alguna petición se pierde),
 * y un fallo de cuota se cuenta en el informe en vez de tragarse: no se dice
 * «listo» con la descarga a medias.
 */
export async function descargarPaquetesDelJugador(
  playerUrl: string,
  alProgreso?: (progreso: ProgresoDeApp) => void,
  opciones: { cancelado?: () => boolean; intentos?: number; primeros?: readonly string[] } = {}
): Promise<InformeDeDescarga> {
  const sinNada: InformeDeDescarga = {
    total: 0,
    guardados: 0,
    faltan: [],
    completo: true,
    sinLista: true,
    sinEspacio: false,
    avataresSinBajar: [],
  }
  if (typeof window === 'undefined' || !('caches' in window)) return sinNada

  const cancelado = opciones.cancelado ?? (() => false)
  const intentos = Math.max(1, opciones.intentos ?? 3)

  await registerPlayerServiceWorker()
  await waitForServiceWorkerReady()

  const leida = await leerListaDePaquetes()
  const lista = leida?.rutas ?? null
  const esperados = lista ? rutasEsperadas(playerUrl, lista) : collectShellUrls(playerUrl)
  const cache = await caches.open(PLAYER_SHELL_CACHE)
  const arranque = paquetesDeArranque()
  const enArranque = new Set(arranque)

  // 25/10 (auditoría): las páginas (HTML) se guardan las ÚLTIMAS y sólo con todos sus paquetes ya guardados. Iban las
  // primeras: con «Entrar igualmente» o la pestaña muerta a medias quedaba un HTML nuevo sin sus paquetes, y sin red
  // la app abría en blanco. La ronda de más es para ellas.
  const paginas = new Set(['/', sameOriginPath(playerUrl) || '/'])
  // 24/12: una página guardada de OTRA versión cuenta como que falta. El service worker ya no guarda una página hasta
  // tener sus paquetes, y aquí se daba por buena con sólo existir: se podaban los paquetes viejos y quedaba el HTML
  // viejo sin ellos (sin red, en blanco). Con la lista de copia no se mira: puede ser de otra versión.
  const listados = lista && !leida?.deCopia ? new Set(lista.map((r) => r.split('?')[0])) : null
  const esDeEstaVersion = async (pagina: Response) =>
    !listados || paquetesDelHtml(await pagina.clone().text()).every((r) => listados.has(r))

  // 31/12: tras cada ronda se miran los que faltaban, no otra vez todos.
  const quedanPorGuardar = async (rutas = esperados): Promise<string[]> => {
    // 01/11: en paralelo (ver verificarPaquetesDelJugador).
    const estan = await Promise.all(
      rutas.map(async (ruta) => {
        const copia = await buscarGuardado(cache, ruta)
        return Boolean(copia) && (!paginas.has(ruta) || (await esDeEstaVersion(copia!)))
      })
    )
    return rutas.filter((_, i) => !estan[i])
  }

  // Los modelos de los avatares 3D viajan con la parte «App»: se cuentan aparte en el detalle.
  const esDeAvatar = (ruta: string) => ruta.startsWith(RUTA_DE_AVATARES)
  const totalAvatares = esperados.filter(esDeAvatar).length
  let avataresFaltan = totalAvatares

  let bytes = 0
  // 09/12: cuántos archivos OBLIGATORIOS faltan (los avatares no cuentan: sin ellos la app sigue con el retrato 2D).
  let obligatoriosFaltan = 0
  const avisar = (faltan: number) => {
    const hecho = esperados.length - faltan
    const avatares =
      totalAvatares > 0 ? ` · avatares ${totalAvatares - avataresFaltan} de ${totalAvatares}` : ''
    alProgreso?.({
      hecho,
      total: esperados.length,
      bytes,
      detalle: `${hecho} de ${esperados.length} archivos de la aplicación${avatares}`,
      esencialListo: obligatoriosFaltan * 10 <= esperados.length,
    })
  }

  // Los avatares son OPCIONALES: si el servidor no los tiene (404) o no llegan, la app sigue con el
  // retrato 2D y no se bloquea la carga ni se reintenta en balde.
  const ausentes = new Set<string>()
  const pendientesDe = (lista: string[]) => lista.filter((r) => !ausentes.has(r))

  let sinEspacio = false
  let faltan = await quedanPorGuardar()
  avataresFaltan = faltan.filter(esDeAvatar).length
  obligatoriosFaltan = pendientesDe(faltan).filter((r) => !esDeAvatar(r)).length
  avisar(faltan.length)

  const faltaAlgoNoPagina = () => faltan.some((r) => !paginas.has(r) && !esDeAvatar(r))
  for (
    let ronda = 0;
    ronda <= intentos && pendientesDe(faltan).length > 0 && !sinEspacio && !cancelado();
    ronda += 1
  ) {
    if (ronda === intentos && faltaAlgoNoPagina()) break
    // La ronda que sólo baja las páginas va seguida, sin pausa (son 2 KB).
    if (ronda > 0 && faltaAlgoNoPagina()) await pausa(800 * ronda)
    // 22/11: sin red o con la pantalla apagada, cada ronda fallaba entera y se gastaban los reintentos.
    if (ronda > 0) await esperarAQueSePuedaBajar(cancelado)

    const pendientes = ordenarPendientes(
      pendientesDe(faltan).filter((r) => !paginas.has(r) || !faltaAlgoNoPagina()),
      opciones.primeros,
      arranque
    )
    let restantes = faltan.length
    const trabajador = async () => {
      for (let ruta = pendientes.shift(); ruta !== undefined; ruta = pendientes.shift()) {
        // «Entrar igualmente» corta la descarga, pero NO lo de arranque (van los primeros y suelen estar ya en la caché HTTP):
        // sin ellos, recargar sin red deja la app muerta.
        if (sinEspacio || (cancelado() && !enArranque.has(ruta.split('?')[0]))) return
        try {
          const respuesta = await fetchConLimite(
            ruta,
            { method: 'GET', cache: modoDeCache(ruta, ronda), credentials: 'same-origin', headers: CABECERA_DE_CARGA },
            // Un modelo de avatar pesa hasta 1,8 MB: con cobertura justa 20 s no bastan.
            esDeAvatar(ruta) ? 90000 : 20000
          )
          if (respuesta.ok && contentTypeCuadra(ruta, respuesta.headers.get('content-type'))) {
            // En pleno despliegue llega la página de la versión siguiente: sin sus paquetes no se guarda.
            if (paginas.has(ruta) && !(await esDeEstaVersion(respuesta))) continue
            await cache.put(ruta, respuesta.clone())
            bytes += Number(respuesta.headers.get('content-length')) || 0
            restantes -= 1
            if (esDeAvatar(ruta)) avataresFaltan -= 1
            else obligatoriosFaltan -= 1
            avisar(restantes)
          } else if (esDeAvatar(ruta) && respuesta.status === 404) {
            ausentes.add(ruta)
          }
        } catch (error) {
          if (esErrorDeCuota(error)) sinEspacio = true
          // Cualquier otro fallo: se reintenta en la ronda siguiente.
        }
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(DESCARGAS_A_LA_VEZ, pendientes.length) }, trabajador)
    )

    faltan = await quedanPorGuardar(faltan)
    avataresFaltan = faltan.filter(esDeAvatar).length
    obligatoriosFaltan = pendientesDe(faltan).filter((r) => !esDeAvatar(r)).length
    avisar(faltan.length)
  }

  // Lo que falta de verdad: los avatares no cuentan (son opcionales, ver arriba).
  const obligatorios = faltan.filter((r) => !esDeAvatar(r))
  if (lista && leida && !leida.deCopia && obligatorios.length === 0 && !cancelado()) {
    await podarPaquetesViejos(cache, lista).catch(() => undefined)
    await quitarOtrasVariantesDe(cache, paginas).catch(() => undefined)
  }
  return {
    total: esperados.length,
    guardados: esperados.length - faltan.length,
    faltan: obligatorios,
    // Sin lista no hay con qué comparar: no se bloquea al jugador por eso.
    completo: obligatorios.length === 0 || !lista,
    sinLista: !lista,
    sinEspacio,
    avataresSinBajar: faltan.filter((r) => esDeAvatar(r) && !ausentes.has(r)),
    paginaVieja: Boolean(lista && leida && !leida.deCopia && estaPaginaEsDeOtraVersion(lista)),
  }
}

/**
 * Guarda en la caché del móvil estas rutas de avatares (modelos, agarres, retratos). Lo usa el aviso
 * «Faltan personajes por descargar» del mapa: una acción que la persona pide y ve, con su barra.
 * Nunca lanza: devuelve cuántas quedaron guardadas y cuáles no.
 */
export async function descargarRutasDeAvatares(
  rutas: string[],
  alProgreso?: (hecho: number, total: number) => void,
  opciones: { cancelado?: () => boolean } = {}
): Promise<{ guardadas: number; fallidas: string[]; sinEspacio: boolean }> {
  const unicas = [...new Set(rutas)].filter((r) => r.startsWith(RUTA_DE_AVATARES))
  if (typeof window === 'undefined' || !('caches' in window) || unicas.length === 0) {
    return { guardadas: 0, fallidas: unicas, sinEspacio: false }
  }
  const cancelado = opciones.cancelado ?? (() => false)
  let cache: Cache
  try {
    cache = await caches.open(PLAYER_SHELL_CACHE)
  } catch {
    return { guardadas: 0, fallidas: unicas, sinEspacio: false }
  }
  let guardadas = 0
  let sinEspacio = false
  const fallidas: string[] = []
  const cola = [...unicas]
  const hechas = () => guardadas + fallidas.length
  const trabajador = async () => {
    for (let ruta = cola.shift(); ruta !== undefined; ruta = cola.shift()) {
      if (cancelado()) return
      try {
        if (await buscarGuardado(cache, ruta)) {
          guardadas += 1
        } else {
          const r = await fetchConLimite(
            ruta,
            { method: 'GET', cache: 'reload', credentials: 'same-origin', headers: CABECERA_DE_CARGA },
            90000
          )
          if (r.ok && contentTypeCuadra(ruta, r.headers.get('content-type'))) {
            await cache.put(ruta, r.clone())
            guardadas += 1
          } else {
            fallidas.push(ruta)
          }
        }
      } catch (error) {
        if (esErrorDeCuota(error)) sinEspacio = true
        fallidas.push(ruta)
      }
      alProgreso?.(hechas(), unicas.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(DESCARGAS_A_LA_VEZ, unicas.length) }, trabajador))
  return { guardadas, fallidas, sinEspacio }
}

/**
 * Guarda los paquetes y REINTENTA los que fallen, hasta comprobar que están.
 * Igual que `descargarPaquetesDelJugador`, sin barra de progreso.
 */
export async function asegurarPaquetesDelJugador(
  playerUrl: string,
  intentos = 3
): Promise<InformeDePaquetes> {
  return descargarPaquetesDelJugador(playerUrl, undefined, { intentos })
}
