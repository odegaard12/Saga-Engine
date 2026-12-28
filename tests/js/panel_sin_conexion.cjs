// 28/12: el panel sin cobertura. Corre public/sw-panel.js y admin/lib/sinConexion.ts de verdad, con una Cache Storage y una
// red de mentira.
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const FRONT = path.resolve(__dirname, '..', '..', 'frontend')
const ts = require(path.join(FRONT, 'node_modules', 'typescript'))
const ORIGEN = 'https://ejemplo.test'

function cachesFalsas() {
  const cajas = new Map()
  const ruta = (k) => new URL(typeof k === 'string' ? k : k.url, ORIGEN).href
  const caja = (m) => ({
    match: async (k) => m.get(ruta(k))?.clone(),
    put: async (k, r) => void m.set(ruta(k), r),
    delete: async (k) => m.delete(ruta(k)),
    keys: async () => [...m.keys()].map((url) => ({ url })),
  })
  return {
    has: async (n) => cajas.has(n),
    open: async (n) => caja(cajas.get(n) ?? cajas.set(n, new Map()).get(n)),
    delete: async (n) => cajas.delete(n),
    keys: async () => [...cajas.keys()],
    _rutas: (n) => [...(cajas.get(n)?.keys() ?? [])].map((u) => new URL(u).pathname).sort(),
  }
}

async function trabajador() {
  const caches = cachesFalsas()
  const red = { modo: 'bien', version: 'a', pedidos: [] }
  const fetch = async (entrada) => {
    const u = new URL(typeof entrada === 'string' ? entrada : entrada.url, ORIGEN).pathname
    red.pedidos.push(u)
    if (red.modo === 'sin') throw new TypeError('Failed to fetch')
    if (red.modo === 'caido') return new Response('mal', { status: 503 })
    if (red.modo === 'colgada') return new Promise(() => {})
    const cuerpo = u === '/admin' ? `<script src="/assets/${red.version}.js"></script>` : `cuerpo de ${u}`
    const r = new Response(cuerpo, { headers: { 'content-type': u.startsWith('/map-tiles/') ? 'image/webp' : 'text/html', 'clear-site-data': '"cache"' } })
    Object.defineProperty(r, 'type', { value: 'basic' })
    return r
  }
  const oyentes = {}
  const self = { location: { origin: ORIGEN }, addEventListener: (t, f) => (oyentes[t] = f), skipWaiting() {}, clients: { claim() {} } }
  // El plazo de 3,5 s pasa en el acto: lo que se comprueba es que haya plazo, no cuánto dura.
  vm.runInNewContext(fs.readFileSync(path.join(FRONT, 'public', 'sw-panel.js'), 'utf8'), {
    self, caches, fetch, Response, Headers, URL, Promise, Set, setTimeout: (f, _ms, ...a) => setTimeout(f, 20, ...a),
  })
  const pide = async (u, mode = 'no-cors', method = 'GET') => {
    let r
    oyentes.fetch({ request: { url: ORIGEN + u, mode, method }, respondWith: (p) => (r = p) })
    if (r === undefined) return 'no pasa por aquí'
    try {
      const x = await r
      return `${x.status} ${await x.text()}`
    } catch {
      return 'falla'
    }
  }
  const guarda = async (v, ficheros, todos = ficheros) => {
    let p
    oyentes.message({ data: { tipo: 'guardar', entrada: `/assets/${v}.js`, ficheros, todos }, waitUntil: (x) => (p = x) })
    await p
  }
  const s = {}
  s.ajeno = [await pide('/api/admin/overview'), await pide('/', 'navigate'), await pide('/admin', 'navigate', 'POST')]
  red.modo = 'sin'
  s.sinGuardarNada = await pide('/admin', 'navigate')
  red.modo = 'bien'
  await guarda('a', ['/assets/a.js', '/assets/a2.js'])
  s.guardado = caches._rutas('panel-app-v1')
  s.cabeceras = (await (await caches.open('panel-app-v1')).match('/admin')).headers.has('clear-site-data')
  for (const modo of ['sin', 'caido', 'colgada']) {
    red.modo = modo
    s[modo] = [await pide('/admin', 'navigate'), await pide('/assets/a2.js')]
  }
  // Se ha desplegado la «b», pero el panel abierto sigue siendo la «a»: su página no se cambia por otra sin código.
  red.modo = 'bien'
  red.version = 'b'
  await guarda('a', ['/assets/a.js', '/assets/a2.js'])
  red.modo = 'sin'
  s.trasDesplegar = await pide('/admin', 'navigate')
  // La «b» abierta entera: entra la nueva y se tira el código de la vieja.
  red.modo = 'bien'
  await guarda('b', ['/assets/b.js'])
  s.version_b = caches._rutas('panel-app-v1')
  // Teselas: la segunda vez no se piden, y valen las que bajó el juego.
  await (await caches.open('saga-route-tile-coverage-v5.55-terrarium')).put('/map-tiles/1/1/1.png', new Response('del juego'))
  await pide('/map-tiles/2/2/2.png')
  await new Promise((r) => setTimeout(r, 20))
  red.modo = 'sin'
  s.teselas = [await pide('/map-tiles/1/1/1.png'), await pide('/map-tiles/2/2/2.png'), await pide('/map-tiles/3/3/3.png')]
  return s
}

async function copia() {
  const caches = cachesFalsas()
  let hora = 1_000_000_000_000
  const reloj = { expiresAt: 0, absoluteAt: 0 }
  class Fecha extends Date {
    static now() {
      return hora
    }
  }
  const falsos = {
    './arranque': { exportarArranque: () => ({ status: 'ok', huellas: { config: 'x' } }) },
    './adminSessionClock': { getSessionClock: () => reloj },
    './estadoEnVivo': { ultimoEstadoEnVivo: () => ({ perfiles: null, serverTs: null, pedidoMs: 0, avisos: null }) },
    './calidadDeRed': { calidadDeRed: () => 'buena' },
    './pocosDatos': { pocosDatosActivo: () => false },
  }
  const fuente = fs.readFileSync(path.join(FRONT, 'src', 'admin', 'lib', 'sinConexion.ts'), 'utf8')
  const { outputText } = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: 'ES2022' } })
  const m = {}
  vm.runInNewContext(outputText, { exports: m, require: (spec) => falsos[spec], caches, Date: Fecha, Response })
  const vista = { status: 'ok', stages: [{ id: 1 }] }
  const s = {}
  s.sinSesion = await m.guardarCopia(vista)
  reloj.expiresAt = hora / 1000 + 3600
  s.conSesion = await m.guardarCopia(vista, hora - 5000)
  const leida = await m.leerCopia()
  s.leida = [leida.vista.stages.length, hora - leida.guardadaMs, leida.arranque.huellas.config]
  hora += 3601_000
  s.caducada = await m.leerCopia()
  s.trasCaducar = await caches.keys()
  hora -= 3601_000
  await m.guardarCopia(vista)
  await m.borrarCopia()
  s.alSalir = [await caches.keys(), await m.leerCopia()]
  return s
}

Promise.all([trabajador(), copia()]).then(([sw, c]) => console.log(JSON.stringify({ sw, copia: c })))
