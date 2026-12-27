'use strict'
// 27/12: el Modo de bajo consumo del iPhone (bajoConsumo.ts) con reloj y fotogramas falsos. Salida: JSON.
const path = require('path')
const vm = require('vm')
const { transpilar } = require('./cargarTs.cjs')

let ahora = 0
let ids = 0
let cola = []
let periodo = 33.4
let visible = 'visible'
let oyentes = []
const poner = (ms, f) => { ids += 1; cola.push({ id: ids, t: ahora + ms, f }); return ids }
const quitar = (id) => { cola = cola.filter((c) => c.id !== id) }
const m = { exports: {} }
vm.runInNewContext(transpilar(path.resolve(__dirname, '../../frontend/src/player/components/bajoConsumo.ts')), {
  module: m,
  exports: m.exports,
  window: { setTimeout: (f, ms) => poner(ms, f), clearTimeout: quitar },
  document: {
    get visibilityState() { return visible },
    addEventListener: (_, f) => oyentes.push(f),
    removeEventListener: (_, f) => { oyentes = oyentes.filter((x) => x !== f) },
  },
  requestAnimationFrame: (f) => poner(periodo, () => f(ahora)),
  cancelAnimationFrame: quitar,
})
const { ritmoDeBajoConsumo: ritmo, vigilarBajoConsumo } = m.exports
const serie = (f) => Array.from({ length: 40 }, (_, i) => f(i))
const out = {
  bajo: ritmo(serie((i) => 33 + (i % 3) * 0.6)),
  bajoConTirones: ritmo(serie((i) => (i % 4 === 0 ? 66.7 : 33.3))),
  cargadoSinTope: ritmo(serie((i) => (i % 8 === 0 ? 16.7 : 33.3))),
  a60: ritmo(serie(() => 16.7)),
  a120: ritmo(serie(() => 8.3)),
  tirones: ritmo(serie((i) => (i % 2 ? 17 : 50))),
  lento: ritmo(serie((i) => 40 + (i % 5) * 9)),
  pocos: ritmo([33, 33]),
}
const correr = (hasta) => {
  for (;;) {
    cola.sort((a, b) => a.t - b.t)
    if (!cola.length || cola[0].t > hasta) break
    const c = cola.shift()
    ahora = c.t
    c.f()
  }
  ahora = hasta
}
const avisos = []
const parar = vigilarBajoConsumo((b) => avisos.push(b))
correr(60_000)
out.puesto = [...avisos]
periodo = 16.7
correr(400_000)
out.quitado = avisos[avisos.length - 1]
visible = 'hidden'
oyentes.forEach((f) => f())
out.pendientesOculta = cola.length
parar()
out.oyentes = oyentes.length
console.log(JSON.stringify(out))
