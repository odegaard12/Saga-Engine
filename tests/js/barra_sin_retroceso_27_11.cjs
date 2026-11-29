// 27/11: la barra de carga nunca va hacia atrás, tampoco al recargar a mitad de la descarga. Imprime un JSON que
// comprueba tests/test_barra_sin_retroceso_27_11.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')

const sandbox = { console, Math, Date, setTimeout, clearTimeout }
sandbox.globalThis = sandbox
const motor = crearCargador(sandbox)(path.join(RAIZ, 'frontend', 'src', 'player', 'offline', 'motorDeCarga.ts'))

const parte = (id, estado, hecho = 0, total = 0) => ({ ...motor.parteVacia(id), estado, hecho, total })
const carga = (app, mision, mapa) => ({ app, mision, mapa })

// Antes de recargar: app y misión bajadas en esta carga, el mapa a medias.
const antes = motor.porcentajeGeneral(
  carga(parte('app', 'listo', 10, 10), parte('mision', 'listo', 4, 4), parte('mapa', 'descargando', 30, 100))
)
// Tras recargar: app y misión ya están guardadas (al día) y el mapa sigue donde iba.
const despues = motor.porcentajeGeneral(
  carga(parte('app', 'al_dia'), parte('mision', 'al_dia'), parte('mapa', 'pendiente', 30, 100))
)
const salida = {
  antes,
  despues,
  primeraVez: motor.porcentajeGeneral(
    carga(parte('app', 'descargando', 5, 10), parte('mision', 'pendiente'), parte('mapa', 'pendiente'))
  ),
  visible: [
    motor.porcentajeVisible(null, 0),
    motor.porcentajeVisible(null, 30),
    motor.porcentajeVisible(16, 30),
    motor.porcentajeVisible(42, 30),
  ],
}
console.log(JSON.stringify(salida))
