/*
 * Trabajador del PANEL (28/12): que `/admin` abra sin cobertura, o con el servidor reiniciándose.
 *
 * Va aparte del sw.js del jugador y sólo manda en `/admin` (su alcance es el más concreto, así que gana al de `/`): no toca
 * la partida guardada de nadie. Sus cachés NO empiezan por `saga-`: pwaShell.ts borra las `saga-*` que no conoce.
 *
 *  - La página: primero la red; si en 3,5 s no ha llegado (o el servidor da un 5xx), la guardada.
 *  - El código (`/assets/`, con su huella en el nombre): primero lo guardado.
 *  - Las teselas ya vistas: primero lo guardado (también lo que bajó el juego en este móvil).
 *  - `/api/`: NUNCA pasa por aquí. Los últimos datos los guarda el propio panel, con su caducidad (lib/sinConexion.ts).
 *
 * La página sólo se guarda cuando el panel ya ha funcionado entero y con el código de ESA misma versión: guardarla al
 * pedirla dejaría, tras un despliegue, una página nueva sin su código.
 */
const APP = 'panel-app-v1'
const TESELAS = 'panel-teselas-v1'
const TESELAS_DEL_JUEGO = 'saga-route-tile-coverage-v5.55-terrarium'
const PAGINA = '/admin'
const VERSION = '/panel-version'
const PLAZO_PAGINA_MS = 3500
const TOPE_TESELAS = 900
const EXACTA = { ignoreVary: true }

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    if (/^\/admin(-react)?\/?$/.test(url.pathname)) event.respondWith(pagina(request))
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(guardadoPrimero(request))
  } else if (url.pathname.startsWith('/map-tiles/')) {
    event.respondWith(tesela(request))
  }
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.tipo === 'guardar') event.waitUntil(guardar(event.data).catch(() => undefined))
})

async function pagina(request) {
  const guardada = await caches.open(APP).then((c) => c.match(PAGINA, EXACTA)).catch(() => undefined)
  if (!guardada) return fetch(request)
  const red = fetch(request).then((r) => {
    if (r.status >= 500) throw new Error('servidor')
    return r
  })
  return Promise.race([red, new Promise((ok) => setTimeout(ok, PLAZO_PAGINA_MS, guardada))]).catch(() => guardada)
}

async function guardadoPrimero(request) {
  const cache = await caches.open(APP).catch(() => null)
  const hay = cache && (await cache.match(request, EXACTA))
  if (hay) return hay
  const r = await fetch(request)
  if (cache && r.ok && r.type === 'basic') cache.put(request, r.clone()).catch(() => undefined)
  return r
}

let nuevas = 0
async function tesela(request) {
  for (const nombre of [TESELAS, TESELAS_DEL_JUEGO]) {
    // `has`: abrir una caché que no existe la crea vacía.
    if (!(await caches.has(nombre).catch(() => false))) continue
    const hay = await caches.open(nombre).then((c) => c.match(request, EXACTA)).catch(() => undefined)
    if (hay) return hay
  }
  const r = await fetch(request)
  if (r.ok && (r.headers.get('content-type') || '').startsWith('image/')) {
    const copia = r.clone()
    caches
      .open(TESELAS)
      .then(async (cache) => {
        await cache.put(request, copia)
        nuevas += 1
        if (nuevas % 50 !== 1) return
        const claves = await cache.keys()
        await Promise.all(claves.slice(0, Math.max(0, claves.length - TOPE_TESELAS)).map((k) => cache.delete(k)))
      })
      .catch(() => undefined)
  }
  return r
}

/**
 * `entrada`: el fichero de arranque de la versión que está funcionando. `ficheros`: lo que hay que guardar ahora (con poca
 * red, sólo lo que el navegador ya tenía: 0 bytes). `todos`: los de esa versión, para tirar los de las anteriores.
 */
async function guardar({ entrada, ficheros, todos }) {
  if (typeof entrada !== 'string' || !entrada.startsWith('/assets/') || !Array.isArray(ficheros) || !Array.isArray(todos)) return
  const cache = await caches.open(APP)
  const tengo = new Set((await cache.keys()).map((k) => new URL(k.url).pathname))
  for (const f of ficheros) {
    if (typeof f !== 'string' || !f.startsWith('/assets/') || tengo.has(f)) continue
    const r = await fetch(f, { cache: 'force-cache' })
    if (!r.ok) return
    await cache.put(f, r)
  }
  const previa = await cache.match(VERSION)
  if (previa && (await previa.text()) === entrada) return
  const r = await fetch(PAGINA, { cache: 'force-cache', credentials: 'same-origin' })
  const html = r.ok ? await r.text() : ''
  // Se desplegó otra versión entre medias: se queda la página de antes, con su código, hasta la próxima vez.
  if (!html.includes(entrada)) return
  const cabeceras = new Headers(r.headers)
  for (const sobra of ['clear-site-data', 'content-encoding', 'content-length']) cabeceras.delete(sobra)
  await cache.put(PAGINA, new Response(html, { headers: cabeceras }))
  await cache.put(VERSION, new Response(entrada))
  for (const vieja of tengo) if (vieja.startsWith('/assets/') && !todos.includes(vieja)) await cache.delete(vieja)
}
