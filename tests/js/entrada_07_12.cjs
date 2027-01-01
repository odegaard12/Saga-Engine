// 07/12: la entrada (pantalla de carga) en los casos del iPhone de Óscar. Imprime un JSON que comprueba tests/test_entrada_07_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')

const sandbox = { console, Math, Date, setTimeout, clearTimeout }
sandbox.globalThis = sandbox
const cargar = crearCargador(sandbox)
const motor = cargar(path.join(RAIZ, 'frontend', 'src', 'player', 'offline', 'motorDeCarga.ts'))
const listos = cargar(path.join(RAIZ, 'frontend', 'src', 'admin', 'lib', 'listos.ts'))

const parte = (id, estado, hecho = 0, total = 0, extra = {}) => ({ ...motor.parteVacia(id), estado, hecho, total, ...extra })
const carga = (app, mision, mapa) => ({ app, mision, mapa })
const entrada = { entrada: true, mapaHecho: false }
const pintado = { entrada: true, mapaHecho: true }

// 98 en la bienvenida (porcentajeGeneral) = 95 en la barra (tope 97): la cuenta que la pantalla de carga ya usaba.
const casi = carga(parte('app', 'listo', 1, 1), parte('mision', 'listo', 1, 1), parte('mapa', 'descargando', 97, 100))
// Todo bajado, mapa sin pintar (el caso «se quedó en 98»).
const todo = carga(parte('app', 'listo', 1, 1), parte('mision', 'listo', 1, 1), parte('mapa', 'listo', 1, 1))
// «Entrar ya» con el mapa a medias.
const entrarYa = carga(parte('app', 'listo', 1, 1), parte('mision', 'listo', 1, 1), parte('mapa', 'descargando', 80, 100))

// Lo que enseñaría PantallaDeCarga con su `maximo` (nunca baja) a lo largo de un recorrido.
function recorrido(pasos) {
  let maximo = 0
  const vistos = []
  for (const paso of pasos) {
    const calculado = motor.porcentajeDeLaBarra(paso.partes, paso.args || entrada)
    if (calculado !== null && calculado > maximo) maximo = calculado
    const visible = motor.porcentajeVisible(calculado, maximo)
    maximo = Math.max(maximo, visible || 0)
    vistos.push(visible)
  }
  return vistos
}

const base = motor.porcentajeDeLaBarra(entrarYa, entrada)
const salida = {
  casi: motor.porcentajeDeLaBarra(casi, entrada),
  generalCasi: motor.porcentajeGeneral(casi),
  todoSinMapa: motor.porcentajeDeLaBarra(todo, entrada),
  todoConMapa: motor.porcentajeDeLaBarra(todo, pintado),
  recorrido: recorrido([{ partes: casi }, { partes: todo }, { partes: todo, args: pintado }]),
  recorridoEntrarYa: recorrido([{ partes: entrarYa }, { partes: entrarYa, args: pintado }]),
  baseEntrarYa: base,
  avance: [0, 4000, 8000, 16000, 60000].map((ms) => motor.avanceDelMapa(base, ms)),
  // 31/12: el tramo dura lo que tardó la última vez en este móvil.
  tramos: [motor.tramoDelMapaMs(5, '3.0/7.0/9.5'), motor.tramoDelMapaMs(5, null), motor.tramoDelMapaMs(5, '1.0/60.0/61.0'), motor.tramoDelMapaMs(90, '3.0/7.0/9.5')],
  avanceDesdeAlto: [0, 8000, 16000].map((ms) => motor.avanceDelMapa(97, ms)),
  mapaEnCurso: {
    entrarYa: motor.mapaEnPreparacion({ continuar: true, preparandoMapa: true, fallo: false }),
    sinVelo: motor.mapaEnPreparacion({ continuar: false, preparandoMapa: true, fallo: false }),
    mapaPintado: motor.mapaEnPreparacion({ continuar: true, preparandoMapa: false, fallo: false }),
    fallo: motor.mapaEnPreparacion({ continuar: true, preparandoMapa: true, fallo: true }),
  },
  suave: [motor.pasoSuave(85, 95, 100), motor.pasoSuave(85, 95, 10000), motor.pasoSuave(95, 90, 100), motor.pasoSuave(null, 40, 100)],
  frio: motor.porcentajeDeLaBarra(carga(parte('app', 'comprobando'), parte('mision', 'comprobando'), parte('mapa', 'comprobando')), entrada),
  alDia: motor.porcentajeDeLaBarra(carga(parte('app', 'al_dia'), parte('mision', 'al_dia'), parte('mapa', 'al_dia')), entrada),
  fallo: motor.porcentajeDeLaBarra(carga(parte('app', 'listo', 1, 1), parte('mision', 'listo', 1, 1), parte('mapa', 'error', 30, 100)), entrada),
  // Panel de campo: la misma regla que el móvil (antes el mínimo de las tres).
  panelMismaCuenta: motor.porcentajeDePartes({ app: 100, mision: 100, mapa: 31 }),
  panelSinApp: motor.porcentajeDePartes({ app: null, mision: 100, mapa: 100 }),
  panelCompleto: motor.porcentajeDePartes({ app: 100, mision: 100, mapa: 100 }),
  panelFila: listos.estadoDeFila(
    { id: 'a', nombre: 'A', contactoMs: 1000, medidoMs: 1000, vistoMs: null, parte: { v: '1', mr: 'x', a: 100, m: 100, t: 31, z: 17, mc: 0, pj: 0, s: 1, pu: 1, pc: 1, pm: 1, ps: 1 } },
    2000, { mr: 'x', v: '1' }
  ).descarga,
}
console.log(JSON.stringify(salida))
