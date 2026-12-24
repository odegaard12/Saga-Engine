// 01/11: la poda de paquetes viejos no puede borrar los trozos que aún usa la página en marcha. Imprime un JSON que
// comprueba tests/test_revision_offline_30_10.py.
'use strict'
const { crearEntorno, ORIGEN } = require('./entorno_navegador.cjs')

async function caso(paginaEs) {
  const e = crearEntorno()
  const shell = e.cargar('src/player/offline/pwaShell.ts')
  const cache = await e.caches.open('saga-player-shell')
  const pon = (ruta) => cache.put(ruta, new Response('x', { headers: { 'content-type': 'application/javascript' } }))
  for (const r of ['/assets/index-vieja.js', '/assets/Mapa-viejo.js', '/assets/Ranking-viejo.js', '/assets/index-nueva.js', '/assets/Mapa-nuevo.js']) await pon(r)
  e.sandbox.document.querySelectorAll = (sel) => (sel.startsWith('script') ? [{ src: `${ORIGEN}/assets/index-${paginaEs}.js` }] : [])
  await shell.podarPaquetesViejos(cache, ['/assets/index-nueva.js', '/assets/Mapa-nuevo.js'])
  return e.caches.contenido('saga-player-shell').sort()
}

/** 24/12: al cambiar los personajes, los cuerpos viejos (7 MB) se quedaban en el móvil para siempre. */
async function personajes(lista) {
  const e = crearEntorno()
  const shell = e.cargar('src/player/offline/pwaShell.ts')
  const cache = await e.caches.open('saga-player-shell')
  for (const r of ['/assets/index-n.js', '/assets/avatares/Ch01.vieja.glb', '/assets/avatares/Ch01.nueva.glb'])
    await cache.put(r, new Response('x', { headers: { 'content-type': 'application/octet-stream' } }))
  e.sandbox.document.querySelectorAll = (sel) => (sel.startsWith('script') ? [{ src: `${ORIGEN}/assets/index-n.js` }] : [])
  await shell.podarPaquetesViejos(cache, ['/assets/index-n.js', ...lista])
  return e.caches.contenido('saga-player-shell').sort()
}

/**
 * 24/12: la página GUARDADA es de la versión anterior y la que corre ya es la nueva (el service worker no guarda una
 * página sin sus paquetes). La carga tiene que cambiarla ANTES de podar; si no llega, no se poda nada: si no, el móvil
 * se quedaba con el HTML viejo sin sus paquetes y sin red abría en blanco.
 */
async function carga({ paginaLlega = true, guardadaCon = '/player/ANA', paginaDelServidor = 'nueva' } = {}) {
  const e = crearEntorno()
  const html = (v) => `<html><script type="module" src="/assets/index-${v}.js"></script></html>`
  const lista = ['/assets/index-nueva.js', '/assets/Mapa-nuevo.js']
  e.servidor = (url) => {
    if (url.pathname === '/player-precache.json') return new Response(JSON.stringify({ files: lista }), { headers: { 'content-type': 'application/json' } })
    if (url.pathname === '/' || url.pathname.startsWith('/player/')) return paginaLlega ? new Response(html(paginaDelServidor), { headers: { 'content-type': 'text/html' } }) : null
    return new Response('x', { headers: { 'content-type': 'application/javascript' } })
  }
  const shell = e.cargar('src/player/offline/pwaShell.ts')
  const cache = await e.caches.open('saga-player-shell')
  const pagina = (r) => cache.put(r, new Response(html('vieja'), { headers: { 'content-type': 'text/html' } }))
  await pagina('/')
  await pagina(guardadaCon)
  for (const r of ['/assets/index-vieja.js', '/assets/Mapa-viejo.js']) await cache.put(r, new Response('x', { headers: { 'content-type': 'application/javascript' } }))
  e.sandbox.document.querySelectorAll = (sel) => (sel.startsWith('script') ? [{ src: `${ORIGEN}/assets/index-nueva.js` }] : [])
  const informe = await shell.descargarPaquetesDelJugador('/player/ANA', undefined, { intentos: 1 })
  const version = async (r) => /index-(\w+)\.js/.exec((await (await cache.match(r, { ignoreSearch: true }))?.text()) || '')?.[1] ?? 'ninguna'
  return {
    completo: informe.completo,
    raiz: await version('/'),
    jugador: await version('/player/ANA'),
    paquetesViejos: e.caches.contenido('saga-player-shell').filter((r) => /viej[ao]/.test(r)).length,
    paquetesNuevos: e.caches.contenido('saga-player-shell').filter((r) => /nuev[ao]\.js/.test(r)).length,
  }
}

;(async () => {
  console.log(JSON.stringify({
    paginaVieja: await caso('vieja'),
    paginaNueva: await caso('nueva'),
    personajesNuevos: await personajes(['/assets/avatares/Ch01.nueva.glb']),
    listaSinPersonajes: await personajes([]),
    cargaConPaginaVieja: await carga(),
    cargaConVariante: await carga({ guardadaCon: '/player/ANA?x=1' }),
    cargaSinPagina: await carga({ paginaLlega: false }),
    cargaEnPlenoDespliegue: await carga({ paginaDelServidor: 'siguiente' }),
  }))
})().catch((error) => { console.error(error); process.exit(1) })
