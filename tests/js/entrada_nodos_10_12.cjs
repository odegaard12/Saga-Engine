// 10/12/2026: el fundido de entrada de los nodos (mapa/entradaDeNodos.ts). Lo comprueba tests/test_nodos_entrada_10_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const E = ent.cargar('src/player/components/mapa/entradaDeNodos.ts')

function correr({ reducido = false, ahorro = false }) {
  let t = 0
  const valores = []
  const cola = []
  const e = E.crearEntradaDeNodos({
    poner: (k) => valores.push(k),
    ahora: () => t,
    pedirFotograma: (f) => cola.push(f),
    reducido: () => reducido,
    ahorro: () => ahorro,
  })
  e.arrancar()
  while (cola.length && t < 2000) {
    t += 16
    cola.shift()()
  }
  return { valores, duracion: t }
}

// 16/12: cambiar QUE nodos hay con fundido: baja a 0, se aplica con todo apagado y sube a 1
function cambio({ reducido = false } = {}) {
  let t = 0
  const valores = []
  const cola = []
  let aplicadoEn = null
  const e = E.crearEntradaDeNodos({ poner: (k) => valores.push(k), ahora: () => t, pedirFotograma: (f) => cola.push(f), reducido: () => reducido, ahorro: () => false })
  e.arrancar()
  while (cola.length && t < 2000) { t += 16; cola.shift()() }
  valores.length = 0
  e.cambiarConFundido(() => { aplicadoEn = valores.length ? valores[valores.length - 1] : 'sin-fundido' })
  e.cambiarConFundido(() => { aplicadoEn = valores.length ? valores[valores.length - 1] : 'sin-fundido' }) // una segunda llamada en plena salida no duplica
  while (cola.length && t < 4000) { t += 16; cola.shift()() }
  const i0 = valores.indexOf(0)
  return { aplicadoEn, baja: valores.slice(0, i0 + 1).every((v, i, a) => i === 0 || v <= a[i - 1]), sube: valores.slice(i0).every((v, i, a) => i === 0 || v >= a[i - 1]), acaba: valores[valores.length - 1], empiezaEn: valores[0] }
}
const normal = correr({})
const out = {
  empieza: normal.valores[0],
  acaba: normal.valores[normal.valores.length - 1],
  monotono: normal.valores.every((v, i, a) => i === 0 || v >= a[i - 1]),
  duracion: normal.duracion,
  reducido: correr({ reducido: true }).valores.length,
  ahorro: correr({ ahorro: true }).valores.length,
  cambio: cambio(), cambioReducido: cambio({ reducido: true }),
  apagada: [E.opacidadApagada(0), E.opacidadApagada(E.conEntradaDeNodos(0)), E.opacidadApagada(1), E.opacidadApagada(E.conEntradaDeNodos(1))],
}
console.log(JSON.stringify(out))
