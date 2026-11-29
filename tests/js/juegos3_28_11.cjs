// 28/11/2026 (tercera pasada): los generadores del móvil (Matriz, Laberinto, Mosaico) para comparar con los del servidor
// (backend/app/runtime/patrones_servidor.py). Lo comprueba tests/test_juegos3_28_11.py.
'use strict'

const { crearEntorno } = require('./entorno_navegador.cjs')

function main() {
  const e = crearEntorno()
  const cp = e.cargar('src/player/minigames/families/circuitMatrix/circuitPath.ts')
  const tm = e.cargar('src/shared/tiltMaze.ts')
  const mo = e.cargar('src/player/minigames/families/placeMosaic/barajado.ts')
  const semilla = (i) => `p-${((i * 2654435761) >>> 0).toString(16)}:${i}${i % 5 === 0 ? 'ñ' : ''}`

  const circuitos = []
  for (let i = 0; i < 80; i += 1) {
    const filas = 4 + (i % 4)
    const cols = 4 + ((i >> 2) % 4)
    const largo = 6 + (i % 9)
    circuitos.push({ s: semilla(i), filas, cols, largo, camino: cp.buildCircuitPath(filas, cols, largo, semilla(i)) })
  }

  const laberintos = []
  for (let i = 0; i < 40; i += 1) {
    const filas = 9 + (i % 17)
    const cols = 9 + ((i * 7) % 17)
    const agujeros = i % 19
    const llaves = i % 7
    const tope = i % 3 === 0 ? 0 : 20 + (i % 60)
    const m = tm.generateTiltMaze({ rows: filas, cols, seed: semilla(i), holeCount: agujeros, collectibleCount: llaves, maxPasos: tope })
    laberintos.push({ s: semilla(i), filas, cols, agujeros, llaves, tope, meta: m.goal, llavesOut: m.collectibles, huecos: m.holes, paredes: m.cells.map((c) => c.walls) })
  }

  const mosaicos = []
  for (let i = 0; i < 60; i += 1) {
    const lado = 2 + (i % 4)
    mosaicos.push({ s: semilla(i), n: lado * lado, girar: i % 2 === 0, orden: mo.ordenDelMosaico(lado * lado, semilla(i)), giros: mo.girosDelMosaico(lado * lado, i % 2 === 0, semilla(i)) })
  }

  process.stdout.write(JSON.stringify({ circuitos, laberintos, mosaicos }))
  process.exit(0)
}

try {
  main()
} catch (error) {
  process.stdout.write(JSON.stringify({ __error: String((error && error.stack) || error) }))
  process.exit(0)
}
