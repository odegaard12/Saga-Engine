// 24/12 (descargas): el mapa no se baja dos veces, no se da por atascado estando entero, y nada bueno se borra antes de
// tener lo nuevo. Con el código real, el navegador falso y el servidor falso de siempre.
// Comprobaciones en tests/test_descargas_24_12.py.
'use strict'
globalThis.createImageBitmap = async () => ({ width: 2, height: 2, close() {} })
const { crearEntorno } = require('./entorno_navegador.cjs')
const { ServidorFalso } = require('./servidor_falso.cjs')
const vm = require('vm')
const pausa = (ms) => new Promise((r) => setTimeout(r, ms))
const GRAFO = 'saga-road-graph-v2'

/** Un móvil y su servidor. `alLote(teselas, init)` puede tardar o devolver `null` (petición cortada). */
function mundo(alLote) {
  const e = crearEntorno()
  const srv = new ServidorFalso()
  const m = { e, srv, pedidas: 0, plan: new Set(), red: { version: 'V1', pedida: 0, corta: false }, originales: 0 }
  e.servidor = async (url, init) => {
    if (url.pathname.startsWith('/api/teselas/lote/')) {
      const l = String(url.searchParams.get('t') || '').split(',').filter(Boolean)
      m.pedidas += l.length
      l.forEach((t) => m.plan.add(t))
      if (alLote && (await alLote(l, init, m)) === null) throw new Error('AbortError')
      return srv.lote(l)
    }
    if (url.pathname === '/api/config') {
      const config = await (await srv.manejar(url, init)).json()
      return new Response(JSON.stringify({ ...config, road_graph_version: m.red.version }), { headers: { 'content-type': 'application/json' } })
    }
    if (url.pathname === '/api/road-graph' && init.cache === 'reload') {
      m.red.pedida += 1
      if (m.red.corta) return null
      return new Response('{"nodes":[],"edges":[]}', { headers: { 'content-type': 'application/json', 'x-road-graph-version': m.red.version } })
    }
    if (/^\/api\/field-proofs\/[^/]+\/image$/.test(url.pathname)) m.originales += 1
    return srv.manejar(url, init)
  }
  m.cargar = async (extra = {}) => {
    const r = await e.cargar('src/player/offline/cargaCompleta.ts').cargarTodo('TEST', {
      modo: 'entrada', playerUrl: '/player/TEST', cancelado: () => false, entrarIgualmente: () => false,
      alCambiar: () => undefined, payloadEnPantalla: () => null, esperasDeReintentoMs: [5, 5, 5], ...extra,
    })
    if (r.seguir) await r.seguir
    return r
  }
  return m
}

const ESCENARIOS = {
  // «Volver a bajar el mapa»: 30 s sin red la cortan; el móvil bloqueado o en otra app, no.
  async paron() {
    const e = crearEntorno()
    vm.runInContext('(() => { const real = Date.now; globalThis.__salto = 0; Date.now = () => real() + globalThis.__salto })()', e.cargar.contexto)
    const { vigilarParon } = e.cargar('src/player/offline/peticiones.ts')
    const ver = (estado) => void (e.sandbox.document.visibilityState = estado)
    const cada = (segundos, parado) => {
      let r = false
      for (let s = 0; s < segundos; s++) {
        e.sandbox.__salto += 1000
        r = parado()
      }
      return r
    }
    const r = {}
    const sinRed = vigilarParon(30_000)
    r.sinRed = [cada(29, sinRed), cada(3, sinRed)]
    const enSegundoPlano = vigilarParon(30_000)
    ver('hidden')
    r.oculta = cada(60, enSegundoPlano)
    ver('visible')
    r.alVolver = [cada(5, enSegundoPlano), cada(30, enSegundoPlano)]
    const congelada = vigilarParon(30_000)
    e.sandbox.__salto += 120_000 // el iPhone la congela: nadie pregunta, y al volver ya está visible
    r.congelada = [congelada(), cada(5, congelada), cada(30, congelada)]
    return r
  },

  // Una tesela que el servidor nunca da: los reintentos piden esa, no el mapa entero otra vez.
  async unaTeselaMala() {
    const m = mundo((l, _init, yo) => {
      if (yo.mala) return
      yo.mala = l[7]
      yo.srv.loteSinDatos = yo.srv.teselaMala = (r) => r === yo.mala
    })
    await m.cargar()
    return { plan: m.plan.size, deMas: m.pedidas - m.plan.size }
  },

  // Leer la lista de miles de teselas tarda: con el mapa ya entero, eso no puede hacerlo pasar por atascado.
  async limpiezaLenta() {
    const m = mundo()
    let listas = 0
    const abrir = m.e.sandbox.caches.open.bind(m.e.sandbox.caches)
    m.e.sandbox.caches.open = async (nombre) => {
      const c = await abrir(nombre)
      if (nombre.startsWith('saga-route-tile') && !c.lenta) {
        c.lenta = true
        const keys = c.keys.bind(c)
        c.keys = async () => { listas += 1; await pausa(1500); return keys() }
      }
      return c
    }
    // Lo que sobra (de otra versión del relieve) y lo que no es de la limpieza (una tesela doble fuera del plan).
    const c = await abrir(/TILE_CACHE_NAME = '([^']+)'/.exec(require('fs').readFileSync(require('path').join(__dirname, '../../frontend/src/player/offline/mapTileCache.ts'), 'utf8'))[1])
    for (const u of ['/dem-tiles/12/1/1.png?v=vieja', '/api/edificios?v=vieja', '/map-tiles/9/1/1.png', '/map-tiles/9/1/1@2x.png'])
      await c.put(new URL(u, m.e.sandbox.location.origin).href, new Response('x'))
    let atascada = false
    const r = await m.cargar({ paronMs: 3000, alCambiar: (s) => { atascada ||= Boolean(s?.mapa.atascada) } })
    const alAcabar = listas
    await pausa(3500)
    const quedan = (await c.match('/dem-tiles/12/1/1.png?v=vieja') ? 1 : 0) + (await c.match('/api/edificios?v=vieja') ? 1 : 0) + (await c.match('/map-tiles/9/1/1.png') ? 1 : 0)
    return { mapa: r.partes.mapa.estado, atascada, listas, alAcabar, quedan, laDobleSigue: Boolean(await c.match('/map-tiles/9/1/1@2x.png')), deMas: m.pedidas - m.plan.size }
  },

  // La red se queda muda, la parte se da por atascada y se reintenta: lo anterior se corta, no siguen las dos a la vez.
  async atascada() {
    let servidos = 0
    let mudo = false
    let enVuelo = 0
    let maximo = 0
    const m = mundo(async (_l, init) => {
      let cortada = false
      init.signal?.addEventListener('abort', () => { cortada = true }, { once: true })
      enVuelo += 1
      maximo = Math.max(maximo, enVuelo)
      servidos += 1
      if (servidos === 12) mudo = true
      do await pausa(5); while (mudo && !cortada)
      enVuelo -= 1
      return cortada ? null : undefined
    })
    let atascos = 0
    let antes = false
    await m.cargar({
      paronMs: 1200,
      alCambiar: (s) => {
        const ahora = Boolean(s?.mapa.atascada)
        if (ahora && !antes) { atascos += 1; setTimeout(() => { mudo = false }, 300) }
        antes = ahora
      },
    })
    return { atascos, maximo, plan: m.plan.size, deMas: m.pedidas - m.plan.size }
  },

  // La red de caminos guardada sigue hasta tener la nueva entera, y no se pide si es la misma.
  async redDeCaminos() {
    const m = mundo()
    m.srv.nodos.length = 2 // ruta corta: aquí se carga cuatro veces
    const copia = async () => (await (await m.e.sandbox.caches.open(GRAFO)).match('/api/road-graph'))?.headers.get('x-road-graph-version') ?? null
    await m.cargar()
    const res = { primera: await copia() }
    m.red.pedida = 0
    m.srv.nodos[1].lat += 0.002 // el organizador mueve un nodo; la red de caminos es la misma
    m.srv.revision = 'R2'
    await m.cargar()
    res.nodoMovido = { copia: await copia(), pedida: m.red.pedida }
    Object.assign(m.red, { version: 'V2', corta: true, pedida: 0 })
    await m.cargar()
    res.nuevaCortada = { copia: await copia(), pedida: m.red.pedida > 0 }
    m.red.corta = false
    await m.cargar()
    res.nuevaEntera = await copia()
    return res
  },

  // Las originales del grupo (3-8 MB cada una) no van en la pantalla de carga, ni en iPhone ni con wifi.
  async fotosGrandes() {
    const res = {}
    for (const [caso, conexion] of [['iphone', undefined], ['wifi', { type: 'wifi', effectiveType: '4g', downlink: 10 }]]) {
      const m = mundo()
      if (conexion) m.e.sandbox.navigator.connection = conexion
      m.srv.fotosDeCampo = [1, 2, 3].map((i) => ({ id: 'f' + i, user: 'OTRO', image_url: `/api/field-proofs/f${i}/image`, preview_url: `/api/field-proofs/f${i}/preview`, thumbnail_url: `/api/field-proofs/f${i}/thumb` }))
      const r = await m.cargar()
      res[caso] = { originales: m.originales, mision: r.partes.mision.estado }
    }
    return res
  },

  // «Volver a bajar el mapa»: sin red se puede cancelar (la pantalla no tiene salida y esperaba la cobertura sin fin).
  async cancelarSinRed() {
    const m = mundo()
    m.e.sandbox.navigator.onLine = false
    m.e.servidor = () => null // sin red de verdad: nada contesta
    const t0 = Date.now()
    const r = await m.e.cargar('src/player/offline/mapTileCache.ts').prefetchMissionMapTiles(m.srv.partida(true).stages, () => undefined, { cancelado: () => Date.now() - t0 > 1500 })
    return { completo: r.completo, faltan: r.faltan > 0 }
  },

  // Al abrir la app se tiran las cachés viejas, no los trozos de una foto a medio bajar.
  async trozosDeFoto() {
    const e = crearEntorno()
    for (const n of ['saga-foto-partes-v1', 'saga-antigua-v1']) await (await e.sandbox.caches.open(n)).put('/x', new Response('x'))
    await e.cargar('src/player/offline/pwaShell.ts').purgeStaleCaches()
    return e.sandbox.caches.keys()
  },
}

;(async () => {
  const salida = {}
  for (const nombre of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ESCENARIOS)) {
    salida[nombre] = await ESCENARIOS[nombre]().catch((x) => ({ __error: String(x?.stack || x) }))
  }
  process.stdout.write(JSON.stringify(salida), () => process.exit(0))
})()
