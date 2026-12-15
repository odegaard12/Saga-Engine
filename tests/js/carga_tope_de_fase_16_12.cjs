// 16/12: con suelo guardado (recarga a media carga) lo real se reparte hacia el tope de la FASE (90 en la entrada), no hacia 100.
// Simula la pantalla de carga: lo medido (topado en 90 hasta el mapa) -> reescalar -> pasoConAvance. Lo comprueba
// tests/test_carga_tope_de_fase_16_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')

const sandbox = { console, Math, Date, setTimeout, clearTimeout }
sandbox.globalThis = sandbox
const motor = crearCargador(sandbox)(path.join(RAIZ, 'frontend', 'src', 'player', 'offline', 'motorDeCarga.ts'))
const TOPE = motor.TOPE_ANTES_DEL_MAPA

// Lo enseñado cada 100 ms con lo real de 20 a 90 en 14 s y luego 6 s más con la descarga hecha (antes del mapa), tal como la
// pantalla: ancla al primer medido por debajo del suelo y reescalar con el tope de la fase.
function abrir(suelo) {
  const ancla = { real: 20, ensenado: suelo }
  const out = []
  let s = suelo
  for (let t = 0; t <= 200; t++) {
    const medido = Math.min(TOPE, 20 + t * 0.5)
    const calculado = motor.reescalar(medido, ancla, TOPE)
    s = motor.pasoConAvance(s, Math.max(suelo, calculado), 100, medido < TOPE)
    out.push({ medido, calculado, s: Math.floor(s) })
  }
  return out
}
const maxMeseta = (xs) => {
  let mejor = 0
  let n = 0
  for (let i = 1; i < xs.length; i++) {
    n = xs[i] === xs[i - 1] ? n + 1 : 0
    mejor = Math.max(mejor, n)
  }
  return mejor / 10
}
const resumen = (serie) => {
  const hasta = serie.findIndex((x) => x.medido >= TOPE)
  const bajando = serie.slice(0, hasta + 1).map((x) => x.s)
  return {
    alAcabar: serie[hasta].calculado,
    maxCalculado: Math.max(...serie.map((x) => x.calculado)),
    mesetaBajando: maxMeseta(bajando),
    nuncaBaja: serie.every((x, i) => i === 0 || x.s >= serie[i - 1].s),
  }
}
console.log(
  JSON.stringify({
    tope: TOPE,
    suelo41: resumen(abrir(41)),
    suelo93: resumen(abrir(93)),
    // Con el mapa pintado lo medido es 100 y pasa tal cual.
    conMapa: motor.reescalar(100, { real: 20, ensenado: 41 }, 100),
    conMapaSueloAlto: motor.reescalar(100, { real: 20, ensenado: 93 }, 100),
    // En «Prepararse» (sin fase de mapa) sigue hacia 100.
    prepararse: [20, 60, 100].map((r) => motor.reescalar(r, { real: 20, ensenado: 41 }, 100)),
  })
)
