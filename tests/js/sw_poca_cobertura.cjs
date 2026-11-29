// 29/11 (poca cobertura): la cola de teselas del service worker, los reintentos y la página que no se queda muerta,
// con el arnés de sw_22_11.cjs (sw.js entero en un vm con cachés y red de mentira). Comprobaciones en
// tests/test_poca_cobertura.py.
const { arrancar, peticion, ok, ORIGEN, SHELL, TESELAS } = require('./sw_22_11.cjs')

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const ruta = (u) => new URL(typeof u === 'string' ? u : u.url, ORIGEN).pathname

/** Red que contesta cuando se le dice: `abiertas` son las peticiones en vuelo, `soltar(ruta, respuesta)` las acaba. */
function redAMano(sw) {
  const abiertas = []
  sw.estado.red = (req) =>
    new Promise((resolver) => {
      abiertas.push({ ruta: ruta(req), resolver })
    })
  const soltar = (r, respuesta) => {
    const i = abiertas.findIndex((a) => a.ruta === r)
    if (i < 0) throw new Error('no está en vuelo: ' + r + ' (' + abiertas.map((a) => a.ruta) + ')')
    abiertas.splice(i, 1)[0].resolver(respuesta)
  }
  return { abiertas, soltar }
}

const tesela = (bytes = 30000) =>
  new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'image/jpeg', 'content-length': String(bytes) } })

async function cola() {
  const r = {}
  const sw = arrancar()
  const red = redAMano(sw)
  // Sin medir: 4 a la vez. Llegan seis de z17 y, después, la de fondo (z15).
  const pedidas = []
  for (let i = 0; i < 6; i++) pedidas.push(sw.pedir(`/map-tiles/2x/17/${i}/1.png`))
  await esperar(20)
  pedidas.push(sw.pedir('/map-tiles/2x/15/0/0.png'))
  await esperar(20)
  r.enVueloSinMedir = red.abiertas.length
  // Acaba una (30 KB en 1,5 s ⇒ 20 KB/s, «lenta»: dos a la vez). Con tres en vuelo no sale ninguna; al acabar otras dos,
  // sale UNA y es la de z15, no la quinta de z17.
  sw.reloj.t += 1500 // el reloj del service worker es de mentira
  red.soltar('/map-tiles/2x/17/0/1.png', tesela())
  await esperar(30)
  r.enVueloTrasMedir = red.abiertas.length
  red.soltar('/map-tiles/2x/17/1/1.png', tesela(500))
  red.soltar('/map-tiles/2x/17/2/1.png', tesela(500))
  await esperar(30)
  r.enVueloLenta = red.abiertas.length
  r.siguiente = red.abiertas[red.abiertas.length - 1].ruta
  // Con la red lenta, una doble que no está se pide SENCILLA y se guarda con su dirección sencilla.
  sw.reloj.t += 1500
  for (const a of [...red.abiertas]) red.soltar(a.ruta, tesela())
  await esperar(30)
  for (const a of [...red.abiertas]) red.soltar(a.ruta, tesela())
  await Promise.all(pedidas)
  r.calidad = require('vm').runInContext('calidadDeLaRed()', sw.contexto)
  sw.limpiar()
  const otra = sw.pedir('/map-tiles/2x/16/9/9.png')
  await esperar(20)
  r.pedidaLenta = red.abiertas.map((a) => a.ruta)
  red.soltar('/map-tiles/16/9/9.png', tesela(15000))
  r.sencillaRespuesta = (await otra).estado
  r.guardadas = sw.abrir(TESELAS)._rutas().filter((x) => x.includes('/16/9/9'))
  // Y la de cerca (z19) no sale a la red con la red lenta: un píxel transparente, sin guardar.
  sw.limpiar()
  const cerca = await sw.pedir('/map-tiles/2x/19/5/5.png')
  r.cerca = { estado: cerca.estado, tipo: cerca.tipo, red: sw.cuenta.red.length }
  r.cercaGuardada = sw.abrir(TESELAS)._rutas().some((x) => x.includes('/19/5/5'))
  // Lo guardado sale doble aunque la red vaya lenta.
  await sw.abrir(TESELAS).put(peticion('/map-tiles/2x/16/1/1.png'), ok('DOBLE', 'image/jpeg'))
  r.guardadaDoble = (await sw.pedir('/map-tiles/2x/16/1/1.png')).cuerpo
  return r
}

async function soltadas() {
  const r = {}
  const sw = arrancar()
  const red = redAMano(sw)
  const controles = []
  const pedidas = []
  for (let i = 0; i < 6; i++) {
    const c = new AbortController()
    controles.push(c)
    pedidas.push(sw.pedir(`/map-tiles/2x/17/${i}/2.png`, { signal: c.signal }))
  }
  await esperar(20)
  // MapLibre suelta una que esperaba en la cola (la 5.ª) y una que ya bajaba (la 1.ª).
  controles[4].abort()
  controles[0].abort()
  await esperar(20)
  const res = await Promise.all([pedidas[0], pedidas[4]])
  r.soltadasFallan = res.every((x) => x.error)
  for (const a of [...red.abiertas]) red.soltar(a.ruta, tesela())
  await esperar(30)
  for (const a of [...red.abiertas]) red.soltar(a.ruta, tesela())
  await Promise.all(pedidas)
  r.red = sw.cuenta.red
  return r
}

async function reintentos() {
  const r = {}
  const sw = arrancar({ escalado: true })
  let n = 0
  sw.estado.red = async () => (++n < 3 ? new Response('error code: 522', { status: 522, headers: { 'content-type': 'text/html' } }) : tesela())
  const x = await sw.pedir('/map-tiles/2x/17/3/3.png')
  r.tesela52x = { estado: x.estado, intentos: n }
  // Un 404 no se reintenta.
  n = 0
  sw.estado.red = async () => {
    n += 1
    return new Response('', { status: 404 })
  }
  await sw.pedir('/map-tiles/2x/17/4/4.png')
  r.tesela404 = n
  // Con la cuota llena (`put` lanza), la tesela de la red se da igual.
  const llena = arrancar()
  llena.abrir(TESELAS).put = async () => {
    throw new Error('QuotaExceededError')
  }
  llena.estado.red = async () => tesela()
  r.cuotaLlena = (await llena.pedir('/map-tiles/2x/17/6/6.png')).estado
  // Un paquete de la app: un 502 y luego bien ⇒ el bueno, guardado.
  n = 0
  sw.estado.red = async () => (++n < 2 ? new Response('bad gateway', { status: 502 }) : ok('CODIGO', 'text/javascript'))
  const p = await sw.pedir('/assets/MapaX-abc123.js')
  r.paquete = { cuerpo: p.cuerpo, intentos: n, guardado: sw.abrir(SHELL)._rutas().includes('/assets/MapaX-abc123.js') }
  // La navegación sin copia y con el servidor dando 52x: la página de reintentar sola, no la de Cloudflare.
  sw.estado.red = async () => new Response('error code: 524', { status: 524, headers: { 'content-type': 'text/html' } })
  const nav = await sw.pedir('/player/ANA', { mode: 'navigate' })
  r.navegacion = { estado: nav.estado, reintentaSola: /setTimeout\(function\(\)\{location\.reload\(\)\},10000\)/.test(nav.cuerpo), cloudflare: nav.cuerpo.includes('error code') }
  return r
}

// El «después»: sin red las teselas fallan; al volver, la primera que llega avisa a la página para que el mapa vuelva a
// pedir lo que falló (y lo que salió sencillo, cuando la red ya va bien).
async function recuperacion() {
  const r = {}
  const sw = arrancar()
  sw.estado.sinRed = true
  r.sinRed = (await sw.pedir('/map-tiles/2x/17/1/1.png')).error ? 'falla' : 'no falla'
  r.avisosSinRed = sw.cuenta.avisos.length
  sw.estado.sinRed = false
  sw.estado.red = async () => tesela()
  await sw.pedir('/map-tiles/2x/17/2/2.png')
  await esperar(10)
  r.avisosAlVolver = sw.cuenta.avisos.map((a) => a.tipo)
  // Sin nada de menos, otra que llega no vuelve a avisar.
  sw.reloj.t += 60000
  await sw.pedir('/map-tiles/2x/17/3/3.png')
  await esperar(10)
  r.avisosDespues = sw.cuenta.avisos.length
  return r
}

// La página: tras un fallo de tesela, a los 8 s (16, 32…) vuelve a pedir las fuentes de teselas; al aviso del service
// worker o al volver la red, en el acto. Sólo las de imagen y relieve, y con su misma dirección.
async function pagina() {
  const { crearCargador } = require('./cargarTs.cjs')
  const relojes = []
  const cargar = crearCargador({ setTimeout: (fn, ms) => (relojes.push({ fn, ms }), relojes.length), clearTimeout: () => {} })
  const m = cargar('src/player/components/mapa/repintarAlVolverLaRed.ts')
  const pedidas = []
  const fuente = (id, type) => ({ type, tiles: [`/${id}/{z}/{x}/{y}.png`], setTiles: (t) => pedidas.push([id, t[0]]) })
  const fuentes = { sat: fuente('sat', 'raster'), dem: fuente('dem', 'raster-dem'), ruta: { type: 'geojson' } }
  const oyentes = {}
  const mapa = {
    getStyle: () => ({ sources: fuentes }),
    getSource: (id) => fuentes[id],
    on: (t, fn) => (oyentes[t] = fn),
    off: (t) => delete oyentes[t],
  }
  const ventana = { o: {}, addEventListener(t, fn) { this.o[t] = fn }, removeEventListener(t) { delete this.o[t] } }
  const sw = { o: {}, addEventListener(t, fn) { this.o[t] = fn }, removeEventListener(t) { delete this.o[t] } }
  const soltar = m.repintarAlVolverLaRed(mapa, { ventana, sw })
  const r = {}
  oyentes.error({ sourceId: 'sat', tile: {} })
  oyentes.error({ sourceId: 'sat', tile: {} }) // un segundo fallo no programa otro reloj
  oyentes.error({ error: new Error('estilo') }) // un error que no es de tesela, nada
  r.relojes = relojes.map((x) => x.ms)
  relojes[0].fn()
  r.trasFallo = pedidas.splice(0)
  oyentes.error({ sourceId: 'sat', tile: {} })
  r.segundaEspera = relojes[relojes.length - 1].ms
  sw.o.message({ data: { tipo: m.AVISO_TESELAS_RECUPERADAS } })
  r.alAviso = pedidas.splice(0).length
  ventana.o.online()
  r.alVolver = pedidas.splice(0).length
  soltar()
  r.soltado = !oyentes.error && !ventana.o.online && !sw.o.message
  return r
}

;(async () => {
  const salida = {
    cola: await cola(), soltadas: await soltadas(), reintentos: await reintentos(), recuperacion: await recuperacion(),
    pagina: await pagina(),
  }
  process.stdout.write(JSON.stringify(salida) + '\n', () => process.exit(0))
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
