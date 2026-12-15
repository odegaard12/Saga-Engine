// 15/12: la cifra de la carga, continua y proporcional (sin mesetas largas ni saltos). Imprime un JSON que comprueba
// tests/test_carga_fluida_15_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')

const sandbox = { console, Math, Date, setTimeout, clearTimeout }
sandbox.globalThis = sandbox
const cargar = crearCargador(sandbox)
const motor = cargar(path.join(RAIZ, 'frontend', 'src', 'player', 'offline', 'motorDeCarga.ts'))

// Una serie a 100 ms (con el tope de paso) contra una real dada por una función del tiempo.
function serie(realDe, segundos, bajando, inicio = null) {
  const out = []
  let s = inicio
  for (let t = 0; t <= segundos * 10; t++) {
    s = motor.pasoConAvance(s, realDe(t / 10), 100, bajando)
    out.push(Math.floor(s))
  }
  return out
}
const maxSalto = (xs) => Math.max(0, ...xs.slice(1).map((x, i) => x - xs[i]))
const maxMeseta = (xs) => {
  let mejor = 0
  let n = 0
  for (let i = 1; i < xs.length; i++) {
    n = xs[i] === xs[i - 1] ? n + 1 : 0
    mejor = Math.max(mejor, n)
  }
  return mejor / 10
}

// 1. Tandas: lo real sube 3 puntos cada 8 s (el mapa por lotes). Sin el avance entre tandas, mesetas de 8 s.
const tandas = serie((t) => 30 + 3 * Math.floor(t / 8), 40, true, 30)
// 2. Todo guardado: lo real pasa de 0 a 90 (todo bajado) a los 2 s (2.ª apertura). Antes, 12/s: 8 s para llegar.
const guardado = serie((t) => (t < 2 ? 0 : 90), 6, false, 0)
// 3. Lo real llega por debajo de lo enseñado (suelo de 41, real 20 que sube a 100): repartido, sin meseta.
const ancla = { real: 20, ensenado: 41 }
const reescalado = [20, 30, 60, 97, 100].map((r) => motor.reescalar(r, ancla))

// 4. Un archivo grande: lo real quieto 12 s (frío, 932 px: la cifra parada en 37 % 10 s). Y una parada larga: hasta dónde se adelanta.
const parada = serie((t) => (t < 12 ? 35 : 40), 14, true, 35)
const larga = serie(() => 35, 120, true, 35)
// 5. Frío lento: lo real a ~0,2 puntos/s, a escalones de 2 cada 10 s, 5 min. A 0,3 de ritmo llegaba al tope y se paraba.
const lenta = serie((t) => 20 + 2 * Math.floor(t / 10), 300, true, 20)

const salida = {
  parada: { meseta: maxMeseta(parada), salto: maxSalto(parada) },
  lenta: { meseta: maxMeseta(lenta), adelanto: lenta[lenta.length - 1] - (20 + 2 * 30) },
  adelantoLargo: larga[larga.length - 1] - 35,
  tandas: { salto: maxSalto(tandas), meseta: maxMeseta(tandas), final: tandas[tandas.length - 1], nuncaBaja: tandas.every((x, i) => i === 0 || x >= tandas[i - 1]) },
  guardado: { salto: maxSalto(guardado), llegaEn: guardado.indexOf(90) / 10 - 2 },
  reescalado,
  suelo: [0, 6000, 30000, 120000].map((ms) => motor.avanceDesdeElSuelo(41, ms)),
  sinSuelo: motor.avanceDesdeElSuelo(0, 30000),
  noPasaElTope: motor.pasoConAvance(89.5, 89, 100000, true),
  tope: motor.TOPE_ANTES_DEL_MAPA,
}
console.log(JSON.stringify(salida))
