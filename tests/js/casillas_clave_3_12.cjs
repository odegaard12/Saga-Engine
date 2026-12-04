// 3/12: cómo se reparte la clave en casillas según su largo (de 10 a 64 caracteres). Imprime un JSON que comprueba
// tests/test_casillas_de_clave_3_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')

const sandbox = { console }
sandbox.globalThis = sandbox
const m = crearCargador(sandbox)(path.join(RAIZ, 'frontend', 'src', 'shared', 'casillasDeClave.ts'))

const salida = { porLargo: {}, acertada: {}, partir: m.partir([1, 2, 3, 4, 5, 6, 7], 5), limites: [m.MIN_CASILLAS, m.MAX_EN_CASILLAS, m.POR_GRUPO] }
for (const n of [0, 1, 5, 9, 10, 11, 12, 15, 18, 19, 20, 21, 30, 64]) {
  const d = m.disposicion(n)
  salida.porLargo[n] = [d.modo, d.total, d.filas, d.grupos]
}
for (const n of [10, 19]) {
  const d = m.disposicion(n, true)
  salida.acertada[n] = [d.modo, d.total, d.filas]
}
console.log(JSON.stringify(salida))
