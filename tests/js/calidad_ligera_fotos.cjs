// Calidad completa de las fotos: cuándo se baja y en qué orden. Carga el .ts real.
const path = require('path')
const SRC = path.join(path.resolve(__dirname, '..', '..'), 'frontend', 'src')
const { crearCargador } = require('./cargarTs.cjs')
const cargar = crearCargador({ console }, { externo: (s) => { throw new Error('módulo no resuelto: ' + s) } })
const F = cargar(path.join(SRC, 'player', 'offline', 'fieldProofCache.ts'))
const ok = { redBuena: true, sinCobertura: false, bateria: null, pendientesEnCola: 0 }
const p = (id, lat, lon) => ({ id, lat, lon })
console.log(JSON.stringify({
  buena: F.debeBajarCalidadCompleta(ok),
  sinRed: F.debeBajarCalidadCompleta({ ...ok, redBuena: false }),
  sinCobertura: F.debeBajarCalidadCompleta({ ...ok, sinCobertura: true }),
  colaPendiente: F.debeBajarCalidadCompleta({ ...ok, pendientesEnCola: 2 }),
  bateriaBaja: F.debeBajarCalidadCompleta({ ...ok, bateria: { level: 0.1, charging: false } }),
  bateriaBajaCargando: F.debeBajarCalidadCompleta({ ...ok, bateria: { level: 0.1, charging: true } }),
  orden: F.ordenarPorCercania([p('lejos', 42.30, -8.60), p('cerca', 42.2701, -8.6), p('media', 42.28, -8.6), p('sinsitio')], { lat: 42.27, lon: -8.6 }).map((x) => x.id),
  sinPosicion: F.ordenarPorCercania([p('a', 1, 1), p('b', 2, 2)], null).map((x) => x.id),
}))
