// 10/12: la pantalla de carga del iPhone (feedback del dueño): sin saltos de 0 a 97 cuando no hay nada que bajar.
// Imprime un JSON que comprueba tests/test_pantalla_de_carga_10_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')

const sandbox = { console, Math, Date, setTimeout, clearTimeout }
sandbox.globalThis = sandbox
const cargar = crearCargador(sandbox)
const motor = cargar(path.join(RAIZ, 'frontend', 'src', 'player', 'offline', 'motorDeCarga.ts'))

const parte = (id, estado, hecho = 0, total = 0) => ({ ...motor.parteVacia(id), estado, hecho, total })
const carga = (app, mision, mapa) => ({ app, mision, mapa })
const entrada = { entrada: true, mapaHecho: false }
const pintado = { entrada: true, mapaHecho: true }

const alDia = motor.cargaAlDia()
const bajado = carga(parte('app', 'listo', 1, 1), parte('mision', 'listo', 1, 1), parte('mapa', 'listo', 1, 1))
const mitad = carga(parte('app', 'al_dia'), parte('mision', 'al_dia'), parte('mapa', 'descargando', 40, 100))

// Lo que enseña la barra del velo sin descarga: parte del 0 y sube con el tiempo del mapa; con el mapa pintado, 100.
const base = motor.porcentajeDeLaBarra(alDia, entrada)
const serie = [0, 2000, 8000, 16000].map((ms) => motor.avanceDelMapa(base, ms))
serie.push(motor.porcentajeDeLaBarra(alDia, pintado))

const salida = {
  alDiaEntrada: base,
  alDiaPintado: motor.porcentajeDeLaBarra(alDia, pintado),
  bajadoEntrada: motor.porcentajeDeLaBarra(bajado, entrada),
  mitadEntrada: motor.porcentajeDeLaBarra(mitad, entrada),
  sinDescarga: { alDia: motor.sinDescarga(alDia), bajado: motor.sinDescarga(bajado), mitad: motor.sinDescarga(mitad), inicial: motor.sinDescarga(motor.cargaInicial()) },
  todoListoAlDia: motor.todoListo(alDia),
  serie,
  // Comprobando sigue sin cifra (barra indeterminada), no un 0 mentiroso.
  comprobando: motor.porcentajeDeLaBarra(motor.cargaInicial(), entrada),
  suave: { lento: motor.pasoSuave(40, 100, 1000), alCerrar: motor.pasoSuave(40, 100, 1000, motor.VELOCIDAD_AL_CERRAR), nuncaPasa: motor.pasoSuave(95, 100, 10000, motor.VELOCIDAD_AL_CERRAR) },
}
console.log(JSON.stringify(salida))
