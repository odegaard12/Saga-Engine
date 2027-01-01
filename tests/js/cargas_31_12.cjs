// 31/12 (cargas): una sola configuración al abrir, el mapa guardado por muestra al entrar y entero ya jugando, y las teselas del lote guardadas a la vez.
// Comprobaciones en tests/test_cargas_31_12.py. Ruta inventada.
'use strict'
const vm = require('vm')
const { crearEntorno } = require('./entorno_navegador.cjs')
const path = require('path')
const { crearCargador, transpilar, SRC } = require('./cargarTs.cjs')
const { ServidorFalso } = require('./servidor_falso.cjs')

const CACHE = 'saga-route-tile-coverage-v5.55-terrarium'
const HORA = 3600_000

function mundo(alPedir) {
  const e = crearEntorno()
  const srv = new ServidorFalso()
  e.servidor = async (url, init) => (alPedir && (await alPedir(url, init, srv))) || srv.manejar(url, init)
  vm.runInContext('(() => { const real = Date.now; globalThis.__salto = 0; Date.now = () => real() + globalThis.__salto })()', e.cargar.contexto)
  return { e, srv, saltar: (ms) => (e.sandbox.__salto += ms), veces: (ruta) => e.peticiones.filter((p) => p.ruta === ruta).length }
}

const ESCENARIOS = {
  async config() {
    let falla = false
    const m = mundo((url) => {
      if (url.pathname === '/api/mission/unlock') return new Response('{}', { headers: { 'content-type': 'application/json' } })
      if (url.pathname === '/api/config' && falla) throw new TypeError('sin red')
      return null
    })
    const api = m.e.cargar('src/shared/api.ts')
    const r = {}
    const veces = () => m.veces('/api/config')
    const [puerta, portada, carga] = await Promise.all([api.configDeApertura(), api.configDeApertura(), api.configDeApertura(true)])
    r.alAbrir = { veces: veces(), laMisma: puerta === portada && portada === carga, conHora: typeof carga.recibidaEn === 'number' }
    await api.configDeApertura()
    r.laFichaDetras = veces()
    await api.configDeApertura(true)
    r.otraCarga = veces()
    m.saltar(16_000)
    await api.configDeApertura()
    r.pasadoUnRato = veces()
    await api.unlockMission('x')
    await api.configDeApertura()
    r.trasPonerLaClave = veces()
    m.saltar(16_000)
    falla = true
    r.fallo = await api.configDeApertura().then(() => 'ok', () => 'fallo')
    falla = false
    r.trasElFallo = await api.configDeApertura(true).then((c) => c.config.site_name, () => 'fallo')
    return r
  },

  async mapa() {
    const orden = []
    const m = mundo(async (url, init, srv) => {
      if (url.pathname === '/api/config') orden.push('config')
      if (!url.pathname.startsWith('/api/game/')) return null
      const partida = await srv.manejar(url, init)
      await new Promise((listo) => setTimeout(listo, 40))
      orden.push('partida')
      return partida
    })
    const { e } = m
    const mapa = e.cargar('src/player/offline/mapTileCache.ts')
    const abrir = (modo = 'entrada') =>
      e.cargar('src/player/offline/cargaCompleta.ts').cargarTodo('TEST', {
        modo, playerUrl: '/player/TEST', cancelado: () => false, entrarIgualmente: () => false,
        alCambiar: () => undefined, payloadEnPantalla: () => null, esperasDeReintentoMs: [5, 5, 5],
      })
    // Lo que se guarda a la vez y lo que se consulta en la caché del mapa.
    const cache = await e.sandbox.caches.open(CACHE)
    const cuenta = { enVuelo: 0, aLaVez: 0, consultas: 0 }
    const [guardar, mirar] = [cache.put.bind(cache), cache.match.bind(cache)]
    cache.put = async (...a) => {
      cuenta.aLaVez = Math.max(cuenta.aLaVez, ++cuenta.enVuelo)
      await new Promise((listo) => setTimeout(listo, 1))
      await guardar(...a).finally(() => (cuenta.enVuelo -= 1))
    }
    cache.match = (...a) => ((cuenta.consultas += 1), mirar(...a))
    const contando = async (f) => {
      cuenta.consultas = 0
      const v = await f()
      return { v, consultas: cuenta.consultas }
    }

    const r = {}
    const primera = await abrir()
    const plan = mapa.planificarTeselas(primera.payload.stages)
    r.primera = { faltan: primera.faltan, pantalla: primera.huboPantalla, aLaVez: cuenta.aLaVez, teselas: plan.urls.length }
    r.contadoTrasBajar = mapa.mapaContadoHacePoco()

    orden.length = 0
    const segunda = await contando(() => abrir())
    r.segunda = { pantalla: segunda.v.huboPantalla, faltan: segunda.v.faltan, consultas: segunda.consultas, primeroLaConfig: orden[0] }
    const repaso = await contando(() => segunda.v.repasarMapa())
    r.repaso = { entero: repaso.v, consultas: repaso.consultas, contado: mapa.mapaContadoHacePoco() }
    const otra = await contando(() => segunda.v.repasarMapa())
    r.repasoRepetido = { entero: otra.v, consultas: otra.consultas }

    // El navegador perdió una que no está en la muestra: se entra igual, y el repaso (al caducar la cuenta) la echa en falta.
    const muestra = new Set(e.cargar('src/player/offline/revisiones.ts').muestraDeTeselas(plan.urls))
    const perdida = plan.urls.find((u) => !muestra.has(u) && u.startsWith('/map-tiles/2x/18/'))
    await cache.delete(perdida)
    m.saltar(13 * HORA)
    const tercera = await abrir()
    r.unaPerdida = { pantalla: tercera.huboPantalla, entero: await tercera.repasarMapa() }
    // Lo que hace después la descarga de fondo: «Prepararse» cuenta todas y baja sólo esa.
    const marca = e.peticiones.length
    const fondo = await abrir('preparacion')
    r.deFondo = {
      faltan: fondo.faltan,
      sinRepaso: fondo.repasarMapa === undefined,
      soloEsa: e.peticiones.slice(marca).filter((p) => p.ruta === '/api/teselas/lote').flatMap((p) => JSON.parse(String(p.cuerpo)).teselas).join() === perdida,
    }
    return r
  },

  /** Los ficheros de la app: por su dirección exacta y una sola vez por apertura. */
  async app() {
    const m = mundo()
    const { e } = m
    await e.cargar('src/player/offline/cargaCompleta.ts').cargarTodo('TEST', {
      modo: 'entrada', playerUrl: '/player/TEST', cancelado: () => false, entrarIgualmente: () => false,
      alCambiar: () => undefined, payloadEnPantalla: () => null, esperasDeReintentoMs: [5, 5, 5],
    })
    const app = e.cargar('src/player/offline/pwaShell.ts')
    const cache = await e.sandbox.caches.open('saga-player-shell')
    const cuenta = { exactas: 0, recorridos: 0 }
    const mirar = cache.match.bind(cache)
    cache.match = (ruta, op) => ((cuenta[op?.ignoreSearch ? 'recorridos' : 'exactas'] += 1), mirar(ruta, op))
    const ver = async (op) => {
      cuenta.exactas = cuenta.recorridos = 0
      const { total, faltan } = await app.verificarPaquetesDelJugador('/player/TEST', op)
      return { faltan: faltan.length, unaPorFichero: cuenta.exactas >= total, recorridos: cuenta.recorridos, consultas: cuenta.exactas }
    }
    const r = { alAbrir: await ver({}) }
    r.elResumen = await ver({ soloCopia: true })
    // Falta uno: lo ve quien mira de verdad, y desde entonces también el resumen (no se guarda un «está todo» viejo).
    const uno = (await cache.keys()).map((p) => new URL(p.url).pathname).find((x) => x.startsWith('/assets/'))
    await cache.delete(uno)
    r.sinUno = await ver({}).then((x) => x.faltan)
    r.elResumenSinUno = await ver({ soloCopia: true }).then((x) => x.faltan)
    return r
  },

  /** Los modelos de los personajes: de la copia del móvil, sin volver a pedirla, y sus piezas a la vez. */
  async modelos() {
    const mundoDeModelos = ({ estan = () => true, sw = true } = {}) => {
      const visto = { delMovil: [], porLaRed: [], enVuelo: 0, aLaVez: 0 }
      const bases = new Set()
      const abrir = async (lista, url) => {
        lista.push(url)
        visto.aLaVez = Math.max(visto.aLaVez, ++visto.enVuelo)
        await new Promise((listo) => setTimeout(listo, 5))
        visto.enVuelo -= 1
        return { animations: [], scene: { traverse: () => undefined } }
      }
      class GLTFLoader {
        setMeshoptDecoder() {}
        register() {}
        load(url, ok, _avance, no) {
          abrir(visto.porLaRed, url).then(ok, no)
        }
        parseAsync(bytes) {
          return abrir(visto.delMovil, bytes)
        }
      }
      const falsos = {
        three: { Mesh: class {}, TextureLoader: class {} },
        'three/examples/jsm/loaders/GLTFLoader.js': { GLTFLoader },
        'three/examples/jsm/libs/meshopt_decoder.module.js': { MeshoptDecoder: {} },
        './motor/motor': { crearCompartido: () => ({}), leerAgarre: () => ({}) },
        './motor/stage': { hayBase: (id) => bases.has(id), registrarBase: (id) => bases.add(id) },
        './rugosidad': { prepararRugosidades: async () => undefined },
        './rutas': { urlDeAgarre: (id) => `mano-${id}`, urlDeAnimaciones: () => 'anims', urlDeObjetosDeMano: () => 'objetos', urlDePersonaje: (id) => id },
      }
      // El «contenido» de cada fichero guardado es su propio nombre: así se ve cuál se abre.
      const caches = { open: async () => ({ match: async (url) => (estan(url) ? { arrayBuffer: async () => url } : undefined) }) }
      const cargar = crearCargador({ console, caches, navigator: { serviceWorker: { controller: sw ? {} : null } } })
      const mod = { exports: {} }
      const fichero = path.join(SRC, 'player/avatares3d/mixamo/cargador.ts')
      vm.runInContext('(function (module, exports, require) {' + transpilar(fichero) + '\n})', cargar.contexto)(mod, mod.exports, (spec) => falsos[spec])
      return { visto, c: mod.exports }
    }
    const r = {}
    const a = mundoDeModelos()
    await Promise.all([a.c.cargarPersonaje('Ch01'), a.c.cargarPersonaje('Ch02')])
    const { delMovil } = a.visto
    r.delMovil = {
      ficheros: [...delMovil].sort(), porLaRed: a.visto.porLaRed, aLaVez: a.visto.aLaVez > 2,
      manoTrasObjetos: delMovil.indexOf('objetos') < delMovil.indexOf('mano-Ch01'),
      listos: [a.c.personajeCargado('Ch01'), a.c.personajeCargado('Ch02')],
    }
    const b = mundoDeModelos({ estan: (url) => url !== 'Ch01' })
    r.noEsta = { error: await b.c.cargarPersonaje('Ch01').then(() => '', (x) => x.message), porLaRed: b.visto.porLaRed, listo: b.c.personajeCargado('Ch01') }
    const d = mundoDeModelos({ estan: (url) => !url.startsWith('mano') })
    await d.c.cargarPersonaje('Ch01')
    r.sinAgarre = d.c.personajeCargado('Ch01')
    const t = mundoDeModelos()
    await t.c.cargarPersonaje('Ch01', { permitirRed: true })
    r.tienda = { porLaRed: t.visto.porLaRed, aLaVez: t.visto.aLaVez }
    const s = mundoDeModelos({ estan: () => false, sw: false })
    await s.c.cargarPersonaje('Ch01')
    r.sinServiceWorker = s.visto.porLaRed.length
    return r
  },
}

ESCENARIOS[process.argv[2]]().then(
  (r) => {
    console.log(JSON.stringify(r))
    process.exit(0)
  },
  (error) => {
    console.error(error)
    process.exit(1)
  }
)
