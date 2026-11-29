// 27/11: comprar una pieza no la deja como «nueva» (ni la anuncia el mapa al cerrar la tienda) y avisa al servidor de
// que ya se vio. Vuelca un JSON para tests/test_tienda_27_11.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const FRONT = path.join(RAIZ, 'frontend', 'src')
const { crearCargador } = require('./cargarTs.cjs')

const almacen = new Map()
const eventos = []
const peticiones = []
let respuesta = null
const sandbox = {
  console, Math, JSON, Date, Number, String, Array, Set, Map, Object, Boolean, Error, URL, Promise,
  AbortController,
  fetch: async (url, op) => {
    peticiones.push({ url, cuerpo: op && op.body ? JSON.parse(op.body) : null })
    const r = url.includes('/visto') ? { status: 200, cuerpo: { status: 'ok' } } : respuesta
    return { ok: r.status < 300, status: r.status, json: async () => r.cuerpo }
  },
  window: {
    location: { origin: 'https://juego.test', search: '' },
    localStorage: {
      getItem: (k) => (almacen.has(k) ? almacen.get(k) : null),
      setItem: (k, v) => almacen.set(k, String(v)),
      removeItem: (k) => almacen.delete(k),
    },
    dispatchEvent: (e) => eventos.push(e.detail),
    setTimeout, clearTimeout,
  },
  navigator: { onLine: true },
  document: { querySelector: () => null },
  CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail } },
}
sandbox.globalThis = sandbox
const cargar = crearCargador(sandbox)
const D = cargar(path.join(FRONT, 'player', 'avatares3d', 'mixamo', 'desbloqueosTienda.ts'))

const estado = (nuevos) => ({ activos: true, libres: [], bloqueados: ['hair:7', 'item:casco'], mios: ['hair:7', 'item:casco'], nuevos, pistas: {}, progreso: [], avisos: [], estrellas: { saldo: 10, ganadas: 12, gastadas: 2, precios: { 'hair:7': 2 } } })

;(async () => {
  const out = {}
  respuesta = { status: 200, cuerpo: { status: 'ok', comprada: true, estado: estado(['hair:7', 'item:casco']) } }
  const r = await D.comprarPieza('ENS01', 'hair:7')
  out.compra = { ok: r.ok, nuevos: r.estado && r.estado.nuevos, evento: eventos.map((e) => e && e.nuevos), peticiones: peticiones.map((p) => [p.url, p.cuerpo]) }
  eventos.length = 0
  peticiones.length = 0
  respuesta = { status: 409, cuerpo: { status: 'error', detail: 'faltan_estrellas', estado: estado(['item:casco']) } }
  const r2 = await D.comprarPieza('ENS01', 'item:monteira')
  out.sinEstrellas = { ok: r2.ok, detalle: r2.detalle, nuevos: r2.estado && r2.estado.nuevos, peticiones: peticiones.map((p) => p.url) }
  process.stdout.write(JSON.stringify(out))
})().catch((e) => {
  process.stderr.write(String(e && e.stack))
  process.exit(1)
})
