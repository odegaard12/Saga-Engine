// 30/11: la Cerradura de tres llaves sin React (player/minigames/families/cerradura/cerradura.ts). Salida: JSON.
// Lo comprueba tests/test_cerradura_tres_llaves.py (la llave del móvil = la del servidor, y el flujo sin red).
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')
const cargar = crearCargador({ Math, Number, String, Array, Object, JSON, TextEncoder, Uint8Array, Uint32Array, DataView, parseInt })
const C = cargar(path.join(RAIZ, 'frontend', 'src', 'player', 'minigames', 'families', 'cerradura', 'cerradura.ts'))

const semillas = JSON.parse(process.argv[2] || '[]')
const config = {
  mio: 0,
  penalizacion_prestada_s: 60,
  cerraduras: [
    { simbolo: 'rombo', libre: false, semilla: semillas[0] || 'a' },
    { simbolo: 'circulo', libre: false, semilla: semillas[1] || 'b' },
    { simbolo: 'triangulo', libre: true, semilla: semillas[2] || 'c' },
  ],
}
const out = { llaves: semillas.map((s) => C.llaveDeSemilla(s)) }
let e = C.estadoVacio()
e = C.ganarLlave(e, config, 0, 1000) // la mía
e = C.ganarLlave(e, config, 2, 2000) // sin dueño: gratis
e = C.ganarLlave(e, config, 1, 3000) // la de un compañero: +1 min
out.prestadas = e.prestadas
out.penalizacion = C.penalizacionMs(e, config)
const buena = C.combinacionDe(config)
const mala = buena.map((d) => (d + 1) % 10)
let r = C.probar(e, config, mala)
out.malaAbre = r.abre
out.fallos = r.estado.fallos
r = C.probar(r.estado, config, buena)
out.buenaAbre = r.abre
out.evidencia = C.evidenciaDeCofre(r.estado, config, buena)
out.esperas = [0, 2, 3, 4, 10].map((f) => C.esperaTrasFallos(f))
process.stdout.write(JSON.stringify(out))
