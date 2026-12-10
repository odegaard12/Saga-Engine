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

const normal = correr({})
const out = {
  empieza: normal.valores[0],
  acaba: normal.valores[normal.valores.length - 1],
  monotono: normal.valores.every((v, i, a) => i === 0 || v >= a[i - 1]),
  duracion: normal.duracion,
  reducido: correr({ reducido: true }).valores.length,
  ahorro: correr({ ahorro: true }).valores.length,
  apagada: [E.opacidadApagada(0), E.opacidadApagada(E.conEntradaDeNodos(0)), E.opacidadApagada(1), E.opacidadApagada(E.conEntradaDeNodos(1))],
}
console.log(JSON.stringify(out))
