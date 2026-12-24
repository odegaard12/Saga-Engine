// Auditoría del 23/10/2026, app del jugador: la pantalla de error no deja al jugador sin app ni mapa sin red, y una
// IndexedDB que no contesta al abrir se corta y suelta el candado de la cola. Ejecuta los módulos TS tal cual
// (entorno_navegador.cjs) y vuelca en JSON lo que hacen; lo comprueba tests/test_auditoria_23_10_js.py.
'use strict'

const { crearEntorno } = require('./entorno_navegador.cjs')

const conTope = (promesa, ms) =>
  Promise.race([
    promesa.then(
      () => 'ok',
      () => 'fallo'
    ),
    new Promise((r) => setTimeout(() => r('colgada'), ms)),
  ])

/* 1. «Limpiar caché» no se ofrece sin red; la pila sólo con ?debug=1. */
async function pantallaDeError() {
  const e = crearEntorno()
  e.conReact = true
  e.sandbox.location.href = 'https://saga.test/player/TEST'
  const eb = e.cargar('src/shared/ErrorBoundary.tsx')
  const { renderToStaticMarkup } = require(require.resolve('react-dom/server', {
    paths: [require('./entorno_navegador.cjs').FRONT],
  }))

  const pintar = () => {
    const b = new eb.ErrorBoundary({ surface: 'Prueba', children: null })
    b.state = { hasError: true, message: 'roto', stack: 'Error: roto\n    at secreto.tsx:1' }
    return renderToStaticMarkup(b.render())
  }
  const conRed = pintar()
  e.sandbox.navigator.onLine = false
  const sinRed = pintar()
  const puedeSinRed = eb.puedeLimpiarCache()
  e.sandbox.navigator.onLine = true
  e.sandbox.location.href = 'https://saga.test/player/TEST?debug=1'
  const conDebug = pintar()

  return {
    puedeSinRed,
    conRedOfreceLimpiar: conRed.includes('Limpiar caché'),
    sinRedOfreceLimpiar: sinRed.includes('Limpiar caché'),
    sinRedOfreceRecargar: sinRed.includes('Recargar'),
    sinRedExplicaCobertura: sinRed.includes('cobertura'),
    pilaSinDebug: conRed.includes('secreto.tsx'),
    pilaConDebug: conDebug.includes('secreto.tsx'),
  }
}

/*
 * 24/12. Pulsar «Limpiar caché y recargar». Con antena pero sin internet se borraba la app y la recarga acababa en «SAGA
 * aún no está guardada en este móvil»: ahora se baja todo otra vez ENCIMA de lo guardado y no se borra nada.
 */
async function pulsarLimpiar() {
  const JS = { headers: { 'content-type': 'text/javascript' } }
  const HTML = { headers: { 'content-type': 'text/html' } }
  const pagina = '<script type="module" src="/assets/index-v1.js"></script>'
  const caso = async (servidor) => {
    const e = crearEntorno()
    e.conReact = true
    e.servidor = servidor
    let desregistros = 0
    e.sandbox.navigator.serviceWorker.getRegistrations = async () => [{ unregister: async () => (desregistros += 1) }]
    const app = await e.caches.open('saga-player-shell')
    await app.put('/', new Response(pagina, HTML))
    await app.put('/assets/index-v1.js', new Response('ROTO', JS))
    await app.put('/assets/PlayerApp-v1.js', new Response('BUENO', JS))
    for (const nombre of ['saga-player-shell-previa', 'saga-route-tile-coverage-1', 'saga-fotos']) await e.caches.open(nombre)
    const { ErrorBoundary } = e.cargar('src/shared/ErrorBoundary.tsx')
    const b = new ErrorBoundary({ children: null })
    const estados = []
    b.setState = (s) => estados.push(s)
    await b.clearCacheAndReload()
    const leer = async (r) => (await (await app.match(r))?.text()) ?? null
    return {
      quedan: (await e.caches.keys()).sort(),
      index: await leer('/assets/index-v1.js'),
      pantalla: await leer('/assets/PlayerApp-v1.js'),
      pagina: Boolean(await leer('/')),
      recargas: e.recargas,
      desregistros,
      avisa: estados.length > 0,
    }
  }
  // Como el service worker de verdad: sin `X-Saga-Carga` contesta con la copia guardada, que es la rota.
  const conInternet = (url, init) => {
    if (url.pathname === '/player-precache.json') return Response.json({ files: ['/assets/index-v1.js', '/assets/PlayerApp-v1.js'] })
    const directa = new Headers((init && init.headers) || {}).get('X-Saga-Carga') === '1'
    return url.pathname.startsWith('/assets/') ? new Response(directa ? 'NUEVO' : 'ROTO', JS) : new Response(pagina, HTML)
  }
  return {
    sinInternet: await caso(() => null),
    conInternet: await caso(conInternet),
    seCortaAMedias: await caso((url, init) => (url.pathname.includes('PlayerApp') ? null : conInternet(url, init))),
  }
}

/* 24/12. Una pieza que falta, sin ninguna señal: el aviso con «Recargar», no un hueco vacío para siempre. */
async function piezaSinSenal() {
  const { Writable } = require('stream')
  const pintar = async (onLine) => {
    const e = crearEntorno()
    e.conReact = true
    e.sandbox.navigator.onLine = onLine
    const React = require(require.resolve('react', { paths: [require('./entorno_navegador.cjs').FRONT] }))
    const { renderToPipeableStream } = require(require.resolve('react-dom/server', {
      paths: [require('./entorno_navegador.cjs').FRONT],
    }))
    const Pieza = e.cargar('src/shared/lazySeguro.tsx').lazySeguro(async () => {
      throw new Error('Failed to fetch dynamically imported module')
    })
    return new Promise((resolver, rechazar) => {
      let html = ''
      const salida = new Writable({ write: (t, _, listo) => ((html += t), listo()), final: (listo) => (listo(), resolver(html)) })
      const flujo = renderToPipeableStream(React.createElement(React.Suspense, { fallback: 'cargando' }, React.createElement(Pieza)), {
        onAllReady: () => flujo.pipe(salida),
        onError: rechazar,
      })
    })
  }
  return { sinSenal: (await pintar(false)).includes('No se pudo cargar esta parte'), conSenal: (await pintar(true)).includes('No se pudo cargar') }
}

/* 6. Una apertura que no contesta se corta, se reintenta una vez y suelta el candado `sincronizando`. */
async function aperturaColgada() {
  const salida = {}

  // Nunca contesta: la sincronización termina (falla) y la siguiente vuelve a intentarlo, no se queda bloqueada.
  {
    const e = crearEntorno()
    let aperturas = 0
    e.sandbox.indexedDB.open = () => {
      aperturas += 1
      return {}
    }
    const mp = e.cargar('src/player/offline/missionPack.ts')
    salida.primera = await conTope(mp.syncPendingOfflineEvents('A'), 4000)
    salida.aperturasPrimera = aperturas
    salida.segunda = await conTope(mp.syncPendingOfflineEvents('A'), 4000)
    salida.aperturasSegunda = aperturas
  }

  // La primera no contesta y la segunda sí: el reintento salva la escritura, y la base atiende `versionchange`.
  {
    const e = crearEntorno()
    const original = e.sandbox.indexedDB.open.bind(e.sandbox.indexedDB)
    let aperturas = 0
    let base = null
    e.sandbox.indexedDB.open = (...args) => {
      aperturas += 1
      if (aperturas === 1) return {}
      const req = original(...args)
      const exito = () => req.__onsuccess && req.__onsuccess()
      Object.defineProperty(req, 'onsuccess', {
        set(fn) {
          req.__onsuccess = fn
        },
        get() {
          return () => {
            base = req.result
            exito()
          }
        },
      })
      return req
    }
    const mp = e.cargar('src/player/offline/missionPack.ts')
    salida.reintento = await conTope(mp.queueOfflineEvent({ user: 'A', type: 'node_completed', payload: {} }), 4000)
    salida.enCola = await mp.contarPendientes('A')
    salida.atiendeVersionchange = Boolean(base && typeof base.onversionchange === 'function')
  }

  return salida
}

async function main() {
  const salida = {}
  const casos = { pantallaDeError, pulsarLimpiar, piezaSinSenal, aperturaColgada }
  for (const [nombre, fn] of Object.entries(casos)) {
    try {
      salida[nombre] = await fn()
    } catch (error) {
      salida[nombre] = { __error: String((error && error.stack) || error) }
    }
  }
  process.stdout.write(JSON.stringify(salida))
  process.exit(0)
}

main()
