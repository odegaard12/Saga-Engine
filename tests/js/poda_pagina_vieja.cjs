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

;(async () => {
  console.log(JSON.stringify({
    paginaVieja: await caso('vieja'),
    paginaNueva: await caso('nueva'),
    personajesNuevos: await personajes(['/assets/avatares/Ch01.nueva.glb']),
    listaSinPersonajes: await personajes([]),
  }))
})().catch((error) => { console.error(error); process.exit(1) })
