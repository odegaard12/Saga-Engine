// 3/12: el teclado propio de la clave. Qué teclas lleva, cuándo basta, y el almacenamiento de la elección (que nunca lanza).
// Imprime un JSON que comprueba tests/test_teclado_propio_3_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')

const sandbox = { console }
sandbox.globalThis = sandbox
const m = crearCargador(sandbox)(path.join(RAIZ, 'frontend', 'src', 'shared', 'alfabetoDeClave.ts'))

const lanza = () => {
  throw new Error('SecurityError')
}
const almacen = (valor) => ({ getItem: () => valor, setItem: (_k, v) => (almacen.ultimo = v) })

const salida = {
  alfabeto: m.ALFABETO_TECLADO,
  filas: m.FILAS_DE_LETRAS,
  numeros: m.NUMEROS_ULTIMA_FILA,
  fuera: {},
  anadir: [m.anadirLetra('ACD', 'E', 10), m.anadirLetra('ACDEFGHJKM', 'N', 10), m.anadirLetra('', 'A', 10), m.anadirLetra('AB', '7', 3)],
  quitar: [m.quitarUltima('ACD'), m.quitarUltima(''), m.quitarUltima('A'), m.quitarUltima('A\u{1F600}')],
  inicial: {},
  almacen: {},
}
for (const [k, v] of Object.entries({
  vacia: '',
  generada: 'ACDEF34MQR',
  generada_larga: 'ACDEFGHJKMNPQRTWXY347',
  minusculas: 'acdef34mqr',
  guion: 'ACDEF-34MQR',
  espacio: 'ACDEF 34MQR',
  cero: 'ACDEF0HJKM',
  confundible_O: 'ACDEFOHJKM',
  acento: 'ACDEFÑHJKM',
  emoji: 'A\u{1F600}',
}))
  salida.fuera[k] = m.fueraDelAlfabeto(v)

salida.inicial = {
  sin_eleccion: m.tecladoInicial('', null),
  eleccion_movil: m.tecladoInicial('', 'movil'),
  eleccion_propio: m.tecladoInicial('ACD', 'propio'),
  fuera_gana_a_la_eleccion: m.tecladoInicial('Faro-de-Cabo-26', 'propio'),
  fuera_sin_eleccion: m.tecladoInicial('acdef', null),
}
salida.almacen = {
  lee_propio: m.leerEleccionDeTeclado(almacen('propio')),
  lee_movil: m.leerEleccionDeTeclado(almacen('movil')),
  lee_basura: m.leerEleccionDeTeclado(almacen('otra cosa')),
  lee_nada: m.leerEleccionDeTeclado(almacen(null)),
  lee_lanza: m.leerEleccionDeTeclado({ getItem: lanza }),
  lee_sin_almacen: m.leerEleccionDeTeclado(null),
}
almacen.ultimo = null
m.guardarEleccionDeTeclado('movil', almacen(null))
salida.almacen.guarda = almacen.ultimo
let lanzo = false
try {
  m.guardarEleccionDeTeclado('propio', { setItem: lanza })
} catch {
  lanzo = true
}
salida.almacen.guarda_no_lanza = !lanzo
console.log(JSON.stringify(salida))
