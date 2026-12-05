// 05/12 (batería): escrituras a localStorage que se repetían en cada render o en cada lectura del GPS. Con un
// localStorage y un reloj falsos. Salida: JSON con cuántas escrituras llegan.
const path = require('path')
const vm = require('vm')
const RAIZ = path.resolve(__dirname, '..', '..')
const { transpilar } = require('./cargarTs.cjs')

function cargar(rel, extra = {}) {
  const escrituras = []
  const datos = {}
  const localStorage = {
    getItem: (k) => (k in datos ? datos[k] : null),
    setItem: (k, v) => { escrituras.push(k); datos[k] = String(v) },
    removeItem: (k) => { escrituras.push('-' + k); delete datos[k] },
  }
  let ahora = 1_000_000
  const DateFalso = { now: () => ahora }
  const m = { exports: {} }
  const js = transpilar(path.join(RAIZ, 'frontend', 'src', ...rel))
  vm.runInNewContext(js, { module: m, exports: m.exports, require: () => extra, window: { localStorage }, Date: DateFalso, JSON, Math, Number, Set, Map, Infinity })
  return { m: m.exports, escrituras, datos, avanzar: (ms) => { ahora += ms } }
}

const salida = {}
{
  const r = cargar(['shared', 'jugadorRecordado.ts'])
  for (let i = 0; i < 5; i++) r.m.recordarJugador('Ana')
  r.m.recordarJugador('Bea')
  r.m.olvidarJugadorRecordado()
  r.m.recordarJugador('Ana')
  salida.recordado = { escrituras: r.escrituras, queda: r.datos.saga_remembered_player ?? null }
}
{
  const r = cargar(['player', 'utils', 'gpsStorage.ts'], { toFiniteNumber: (v) => (Number.isFinite(Number(v)) ? Number(v) : null) })
  r.datos['saga-gps-tracker'] = '{"state":{"route":[]}}'
  for (let i = 0; i < 4; i++) r.m.rememberGpsReady('Ana')
  const p = { lat: 1, lon: 2 }
  r.m.rememberGpsPosition('Ana', p) // la primera, siempre
  r.avanzar(5000)
  r.m.rememberGpsPosition('Ana', { lat: 1.1, lon: 2 }) // a los 5 s: no
  r.avanzar(11000)
  r.m.rememberGpsPosition('Ana', { lat: 1.2, lon: 2 }) // a los 16 s: sí
  salida.gps = {
    escrituras: r.escrituras,
    listo: r.m.hasRememberedGpsReady('Ana'),
    ultima: r.m.readStoredGpsPosition('Ana')?.lat ?? null,
    rastroBorrado: !('saga-gps-tracker' in r.datos),
  }
}
process.stdout.write(JSON.stringify(salida))
