// 11/12/2026 (el organizador: «la animación al aparecer los nodos entre 2D y 3D, más lenta; y que el cambio 2D <-> 3D sea continuo»): el
// fundido de entrada de los nodos dura ~600 ms con una curva suave y, en el cruce 2D <-> 3D, lo que se apaga baja a la vez que lo
// otro sube. Lo comprueba tests/test_nodos_cruce_11_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const E = ent.cargar('src/player/components/mapa/entradaDeNodos.ts')

function correr({ reducido = false, ahorro = false, cruce = false, despues = null }) {
  let t = 0
  const pasos = []
  const cola = []
  let acabo = 0
  const e = E.crearEntradaDeNodos({
    poner: (k, salida) => pasos.push([k, salida]),
    alAcabar: () => {
      acabo += 1
    },
    ahora: () => t,
    pedirFotograma: (f) => cola.push(f),
    reducido: () => reducido,
    ahorro: () => ahorro,
  })
  const hay = e.arrancar(cruce)
  let primero = true
  while (cola.length && t < 3000) {
    t += 16
    cola.shift()()
    if (primero && despues) {
      primero = false
      despues(e)
    }
  }
  return { pasos, duracion: t, hay, acabo }
}

const cruce = correr({ cruce: true })
const sin = correr({})
// Un cruce al que le llega un fundido simple (z13) a medias: el cruce sigue (lo que se iba no se corta de golpe).
const pegado = correr({ cruce: true, despues: (e) => e.arrancar(false) })
const k = (r) => r.pasos.map((p) => p[0])
const out = {
  duracion: cruce.duracion,
  empieza: cruce.pasos[0],
  acaba: cruce.pasos[cruce.pasos.length - 1],
  monotono: k(cruce).every((v, i, a) => i === 0 || v >= a[i - 1]),
  sumaUno: cruce.pasos.every(([a, b]) => Math.abs(a + b - 1) < 1e-9),
  sinCruceSalida: sin.pasos.every((p) => p[1] === 0),
  hay: [cruce.hay, sin.hay],
  acabo: [cruce.acabo, sin.acabo],
  reducido: [correr({ reducido: true, cruce: true }).pasos.length, correr({ reducido: true, cruce: true }).hay],
  ahorro: [correr({ ahorro: true, cruce: true }).pasos.length, correr({ ahorro: true, cruce: true }).hay],
  curva: [0, 0.05, 0.25, 0.5, 0.75, 0.95, 1].map((t) => E.curvaDeEntrada(t)),
  pegadoAcaba: pegado.pasos[pegado.pasos.length - 1],
  pegadoReinicio: pegado.pasos[2],
  expresiones: {
    salida: E.conSalidaDeNodos(0.5),
    saliendo: [E.opacidadSaliendo(E.conSalidaDeNodos(1)), E.opacidadSaliendo(E.conEntradaDeNodos(1)), E.opacidadSaliendo(0), E.opacidadSaliendo(undefined)],
    apagada: [E.opacidadApagada(0), E.opacidadApagada(E.conEntradaDeNodos(0)), E.opacidadApagada(E.conSalidaDeNodos(1))],
  },
}
console.log(JSON.stringify(out))
