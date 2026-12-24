// 30/11 (offline total): el service worker con el mapa bajado y la red cortada, rota (52x) o sin medir, y tras un
// despliegue (plan o versión nuevos), con el arnés de sw_22_11.cjs. Comprobaciones en tests/test_offline_total.py.
const { arrancar, peticion, ok, SHELL, TESELAS } = require('./sw_22_11.cjs')

const tesela = (cuerpo = 'T', tipo = 'image/jpeg') =>
  new Response(cuerpo, { status: 200, headers: { 'content-type': tipo, 'content-length': String(cuerpo.length) } })
const caida = () => new Response('error code: 522', { status: 522, headers: { 'content-type': 'text/html' } })

async function conLaRed(red, fn) {
  const sw = arrancar({ escalado: true })
  if (red === 'cortada') sw.estado.sinRed = true
  else if (red === '52x') sw.estado.red = async () => caida()
  else if (red === 'colgada') sw.estado.red = () => new Promise(() => {})
  return fn(sw)
}

async function bajadoYSinRed() {
  const r = {}
  for (const red of ['cortada', '52x', 'colgada']) {
    r[red] = await conLaRed(red, async (sw) => {
      await sw.abrir(TESELAS).put(peticion('/map-tiles/2x/18/1/2.png'), tesela('DOBLE'))
      await sw.abrir(TESELAS).put(peticion('/map-tiles/2x/19/1/2.png'), tesela('CERCA'))
      await sw.abrir(TESELAS).put(peticion('/dem-tiles/12/1/2.png?v=r1'), tesela('RELIEVE', 'image/webp'))
      await sw.abrir(TESELAS).put(peticion('/dem-tiles/14/1/2.png'), tesela('SOMBRA', 'image/webp'))
      await sw.abrir(TESELAS).put(peticion('/api/edificios?v=m1'), ok('{"type":"FeatureCollection","features":[1]}', 'application/json'))
      sw.limpiar()
      const pedidas = await Promise.all([
        sw.pedir('/map-tiles/2x/18/1/2.png'),
        sw.pedir('/map-tiles/2x/19/1/2.png'),
        sw.pedir('/dem-tiles/12/1/2.png?v=r1'),
        sw.pedir('/dem-tiles/14/1/2.png'),
        sw.pedir('/api/edificios?v=m1'),
      ])
      return { cuerpos: pedidas.map((p) => p.cuerpo), red: sw.cuenta.red.length }
    })
  }
  return r
}

/** Tras un despliegue: lo de antes sirve YA hasta tener lo nuevo (sin esperar a una red que no se sabe buena). */
async function despliegue() {
  const r = {}
  for (const red of ['cortada', '52x', 'colgada']) {
    r[red] = await conLaRed(red, async (sw) => {
      // Lo de una descarga anterior: la sencilla (plan 10), el relieve de otra versión y los edificios sin versión.
      await sw.abrir(TESELAS).put(peticion('/map-tiles/18/1/2.png'), tesela('SENCILLA'))
      await sw.abrir(TESELAS).put(peticion('/dem-tiles/12/1/2.png?v=viejo'), tesela('RELIEVE_VIEJO', 'image/webp'))
      await sw.abrir(TESELAS).put(peticion('/api/edificios'), ok('{"casas":"viejas"}', 'application/json'))
      sw.limpiar()
      const t0 = Date.now()
      const pedidas = await Promise.all([
        sw.pedir('/map-tiles/2x/18/1/2.png'),
        sw.pedir('/dem-tiles/12/1/2.png?v=nuevo'),
        sw.pedir('/api/edificios?v=nuevo'),
        sw.pedir('/api/edificios'),
      ])
      return { cuerpos: pedidas.map((p) => p.cuerpo), red: sw.cuenta.red, ms: Date.now() - t0 }
    })
  }
  return r
}

/** Lo que baja la pantalla de carga (`X-Saga-Carga`) no lo toca el service worker: ni sencilla ni píxel vacío. */
async function descargaDirecta() {
  const sw = arrancar()
  await sw.abrir(TESELAS).put(peticion('/map-tiles/19/1/2.png'), tesela('SENCILLA'))
  const cabecera = { headers: new Headers({ 'X-Saga-Carga': '1' }) }
  return {
    teselaDoble: (await sw.pedir('/map-tiles/2x/19/1/2.png', cabecera)).interceptada,
    relieve: (await sw.pedir('/dem-tiles/12/1/2.png', cabecera)).interceptada,
    edificios: (await sw.pedir('/api/edificios?v=m1', cabecera)).interceptada,
    caminos: (await sw.pedir('/api/road-graph', cabecera)).interceptada,
    sinCabecera: (await sw.pedir('/map-tiles/2x/19/1/2.png')).interceptada,
  }
}

/** Sin nada guardado y la red buena: la tesela llega de la red (no se rompe el caso normal). */
async function sinNadaConRed() {
  const sw = arrancar()
  sw.estado.red = async () => tesela('DE_LA_RED')
  const p = await sw.pedir('/map-tiles/2x/17/1/2.png')
  return { cuerpo: p.cuerpo, guardada: Boolean(await sw.abrir(TESELAS).match(peticion('/map-tiles/2x/17/1/2.png'))) }
}

/** Sin red, la página que arranca: la de la misma ruta recién bajada, no la de otra query y otra versión. */
async function paginaQueArranca() {
  const sw = arrancar({ escalado: true })
  sw.estado.sinRed = true
  const html = (js) => `<!doctype html><script type="module" src="/assets/${js}.js"></script>`
  await sw.guardar('saga-player-shell', '/player/ANA?user=ANA', html('index-viejo'), 'text/html')
  await sw.guardar('saga-player-shell', '/player/ANA', html('index-nuevo'), 'text/html')
  await sw.guardar('saga-player-shell', '/assets/index-nuevo.js', 'NUEVO', 'application/javascript')
  const p = await sw.pedir('/player/ANA?user=ANA', { mode: 'navigate' })
  return p.cuerpo.includes('index-nuevo') ? 'nueva' : p.cuerpo.includes('index-viejo') ? 'vieja' : p.cuerpo.slice(0, 60)
}

/**
 * 24/12: tras un despliegue, abrir con la red justa cambiaba la página guardada por la nueva con sólo sus paquetes de
 * arranque (los que nombra el HTML). La siguiente apertura sin red no tenía la pantalla de juego de ninguna de las dos.
 * `retraso`: lo que tarda la página en llegar. `sinPantalla`: la carga de la v1 tampoco terminó.
 */
async function despliegueAMedias() {
  const JS = 'application/javascript'
  const html = (v) => `<!doctype html><script type="module" src="/assets/index-${v}.js"></script>`
  const lista = (v) => JSON.stringify({ files: ['/', `/assets/index-${v}.js`, `/assets/PlayerApp-${v}.js`, '/assets/avatares/a.glb'] })
  const caso = async ({ ruta = '/', retraso = 900, v2Bajada = false, sinPantalla = false, sinLista = false }) => {
    const sw = arrancar()
    for (const r of ['/', '/player/ANA']) await sw.guardar(SHELL, r, html('v1'), 'text/html')
    await sw.guardar(SHELL, '/player-precache.json', lista('v1'), 'application/json')
    await sw.guardar(SHELL, '/assets/index-v1.js', 'V1', JS)
    if (!sinPantalla) await sw.guardar(SHELL, '/assets/PlayerApp-v1.js', 'V1', JS)
    if (v2Bajada) for (const n of ['index', 'PlayerApp']) await sw.guardar(SHELL, `/assets/${n}-v2.js`, 'V2', JS)
    sw.estado.red = async (req) => {
      const { pathname } = new URL(typeof req === 'string' ? req : req.url, 'https://saga.test')
      if (pathname === '/player-precache.json') return sinLista ? new Response('', { status: 404 }) : ok(lista('v2'), 'application/json')
      // El servidor sólo tiene los ficheros de la versión de ahora.
      if (pathname.startsWith('/assets/')) return pathname.includes('-v2') ? ok('V2', JS) : new Response('', { status: 404 })
      await new Promise((r) => setTimeout(r, retraso))
      return ok(html('v2'), 'text/html')
    }
    const conRed = await sw.pedir(ruta, { mode: 'navigate' })
    await new Promise((r) => setTimeout(r, retraso + 150))
    sw.estado.sinRed = true
    const sinRed = await sw.pedir(ruta, { mode: 'navigate' })
    const v = /index-(v\d)/.exec(sinRed.cuerpo)[1]
    const pantalla = await sw.pedir(`/assets/PlayerApp-${v}.js`)
    return `${/index-(v\d)/.exec(conRed.cuerpo)[1]} ${v} ${pantalla.error ? 'rota' : pantalla.estado}`
  }
  const [desdeElIcono, desdeLaPartida, conRedRapida, yaBajada, viejaAMedias, sinLista] = await Promise.all([
    caso({}),
    caso({ ruta: '/player/ANA' }),
    caso({ retraso: 20 }),
    caso({ v2Bajada: true }),
    caso({ sinPantalla: true }),
    caso({ sinLista: true }),
  ])
  return { desdeElIcono, desdeLaPartida, conRedRapida, yaBajada, viejaAMedias, sinLista }
}

;(async () => {
  console.log(
    JSON.stringify({
      bajadoYSinRed: await bajadoYSinRed(),
      despliegue: await despliegue(),
      descargaDirecta: await descargaDirecta(),
      sinNadaConRed: await sinNadaConRed(),
      paginaQueArranca: await paginaQueArranca(),
      despliegueAMedias: await despliegueAMedias(),
    })
  )
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
