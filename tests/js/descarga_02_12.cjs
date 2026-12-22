// Descarga previa 02/12: las teselas de un lote se guardan de a seis (y todas llegan guardadas, con su tipo y sus bytes), y
// la cuenta de lo ya guardado de la comprobación se reutiliza en la descarga que viene detrás (una sola pasada de consultas,
// no dos). Imprime un JSON que comprueba tests/test_descarga_02_12.py.
'use strict'
globalThis.createImageBitmap = async () => ({ width: 2, height: 2, close() {} }) // 22/12: un móvil que lee AVIF (ver `leeAvif`)
const { crearEntorno } = require('./entorno_navegador.cjs')
const { ServidorFalso, PNG } = require('./servidor_falso.cjs')

const CACHE = 'saga-route-tile-coverage-v5.55-terrarium'
const stages = [
  { id: 1, lat: 42.5, lon: -8.7 },
  { id: 2, lat: 42.512, lon: -8.712 },
]

async function correr(conComprobacion) {
  const e = crearEntorno()
  const mapa = e.cargar('src/player/offline/mapTileCache.ts')
  const srv = new ServidorFalso()
  e.servidor = (url, init) => {
    if (url.pathname.startsWith('/api/teselas/lote/')) {
      return srv.lote(String(url.searchParams.get('t') || '').split(',').filter(Boolean))
    }
    return srv.manejar(url, init)
  }
  // Cuenta las consultas de tesela y los guardados a la vez.
  const medidas = { matchTesela: 0, putsAlaVez: 0, maxPuts: 0, puts: 0 }
  const abrir = e.caches.open.bind(e.caches)
  e.caches.open = async (nombre) => {
    const c = await abrir(nombre)
    if (nombre === CACHE && !c.__medida) {
      c.__medida = true
      const match = c.match.bind(c)
      const put = c.put.bind(c)
      c.match = async (req, opts) => {
        const url = typeof req === 'string' ? req : req.url
        if (url.includes('/map-tiles/') || url.includes('/dem-tiles/')) medidas.matchTesela += 1
        return match(req, opts)
      }
      c.put = async (req, res) => {
        medidas.putsAlaVez += 1
        medidas.puts += 1
        medidas.maxPuts = Math.max(medidas.maxPuts, medidas.putsAlaVez)
        await new Promise((r) => setImmediate(r)) // el disco tarda: los demás guardados se solapan
        try {
          return await put(req, res)
        } finally {
          medidas.putsAlaVez -= 1
        }
      }
    }
    return c
  }
  if (conComprobacion) await mapa.comprobarMapaGuardado(stages)
  const antes = medidas.matchTesela
  const resumen = await mapa.prefetchMissionMapTiles(stages, undefined, { redDeCaminos: false })
  const guardadas = e.caches.contenido(CACHE)
  const cache = await e.caches.open(CACHE)
  const primera = guardadas.find((k) => k.startsWith('/map-tiles/'))
  const respuesta = primera ? await cache.match(primera) : null
  return {
    completo: Boolean(resumen.completo || resumen.faltan === 0),
    requested: resumen.requested,
    guardadas: guardadas.length,
    consultasDeLaDescarga: medidas.matchTesela - antes,
    consultasTotales: medidas.matchTesela,
    maxPuts: medidas.maxPuts,
    puts: medidas.puts,
    tipo: respuesta ? respuesta.headers.get('content-type') : null,
    bytes: respuesta ? Buffer.from(await respuesta.arrayBuffer()).equals(PNG) : null,
    lotesPorGet: e.peticiones.filter((p) => p.ruta.startsWith('/api/teselas/lote/')).length,
  }
}

// Una carga que se corta y se reanuda: lo que ya está guardado no se vuelve a pedir y los lotes que salen son los MISMOS
// (misma dirección, byte a byte) que pide cualquier móvil, para que los tenga Cloudflare: sólo los que quedaron a medias
// salen más pequeños.
async function reanudar() {
  const e = crearEntorno()
  const mapa = e.cargar('src/player/offline/mapTileCache.ts')
  const srv = new ServidorFalso()
  e.servidor = (url, init) => {
    if (url.pathname.startsWith('/api/teselas/lote/')) {
      return srv.lote(String(url.searchParams.get('t') || '').split(',').filter(Boolean))
    }
    return srv.manejar(url, init)
  }
  const plan = mapa.planificarTeselas(stages)
  const cache = await e.caches.open(CACHE)
  const YA = 30 * 40 + 17 // 40 lotes y 17 teselas más: el corte cayó a mitad de un lote
  for (const url of plan.urls.slice(0, YA)) await cache.put(url, new Response(PNG, { headers: { 'content-type': 'image/png' } }))
  const canonicas = new Set(mapa.urlsDeLotesDelPlan(stages))
  const antes = e.peticiones.length
  await mapa.prefetchMissionMapTiles(stages, undefined, { redDeCaminos: false })
  const lotes = e.peticiones.slice(antes).filter((p) => p.ruta.startsWith('/api/teselas/lote/'))
  const urls = lotes.map((p) => p.ruta + p.busqueda)
  const pedidas = new Set(urls.flatMap((u) => decodeURIComponent(new URL(u, 'https://saga.test').searchParams.get('t')).split(',')))
  const guardadas = e.caches.contenido(CACHE)
  return {
    lotesPedidos: urls.length,
    canonicos: urls.filter((u) => canonicas.has(u)).length,
    pedidasQueYaEstaban: plan.urls.slice(0, YA).filter((u) => pedidas.has(u)).length,
    completo: plan.urls.every((u) => guardadas.includes(u)),
    lotesDelPlan: canonicas.size,
  }
}

;(async () => {
  const sola = await correr(false)
  const conCuenta = await correr(true)
  const reanuda = await reanudar()
  console.log(JSON.stringify({ sola, conCuenta, reanuda }))
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
