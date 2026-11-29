// 27/11/2026: pasada de los minijuegos. Ejecuta las piezas puras tal cual (camino de la matriz, casos del
// interrogatorio, partidas guardadas, aviso «OK» sin red en un nodo QR). Recibe por SAGA_JUEGOS un JSON con los nodos;
// lo comprueba tests/test_juegos_27_11.py.
'use strict'

const { crearEntorno } = require('./entorno_navegador.cjs')

async function main() {
  const entrada = JSON.parse(process.env.SAGA_JUEGOS || '{}')
  const e = crearEntorno()
  const salida = {}

  // Matriz: un camino largo no cuelga el móvil, y en 7×7 el camino usa la última fila/columna.
  const cp = e.cargar('src/player/minigames/families/circuitMatrix/circuitPath.ts')
  const t0 = Date.now()
  const largo = cp.buildCircuitPath(6, 6, 34, 'largo-34')
  salida.largo = { ms: Date.now() - t0, casillas: largo.length, unicas: new Set(largo).size }
  let usaBorde = 0
  for (let i = 0; i < 40; i += 1) {
    const camino = cp.buildCircuitPath(7, 7, 13, `n4-${i}`)
    if (camino.some((k) => k.startsWith('6:') || k.endsWith(':6'))) usaBorde += 1
  }
  salida.sieteUsaBorde = usaBorde

  // Interrogatorio: el caso de reserva tiene una sola solución.
  const motor = e.cargar('src/player/minigames/families/logica/motor.ts')
  const reserva = [
    { tipo: 'tiene', sobre: 1 },
    { tipo: 'tiene', sobre: 0 },
    { tipo: 'tiene', sobre: 0 },
  ]
  salida.reserva = motor.soluciones(reserva, 'una_verdad')
  salida.codigo5de4 = motor.generarCodigo('s', 5, 4, false).length

  // Partidas guardadas: el reinicio de la partida también vacía la copia en memoria.
  const pg = e.cargar('src/player/minigames/core/partidasGuardadas.ts')
  const reloj = e.cargar('src/player/nodeClock.ts')
  const fallos = pg.partidasGuardadas('prueba')
  fallos.set('7', 3)
  const antes = fallos.get('7')
  reloj.limpiarRelojes('A')
  salida.partidas = { antes, despues: fallos.get('7') === undefined ? null : fallos.get('7') }

  // Sin red: «OK» supera un minijuego, pero no un nodo QR (como `stage_accepts_code`).
  const mp = e.cargar('src/player/offline/missionPack.ts')
  salida.sinRed = {}
  for (const [nombre, nodo] of Object.entries(entrada.nodos)) {
    const r = await mp.advanceLocalProgress({
      payload: { user: 'A', level: 0, stages: [nodo] },
      currentStage: nodo,
      code: 'OK',
      aMano: false,
    })
    salida.sinRed[nombre] = r.ok
  }

  process.stdout.write(JSON.stringify(salida))
  process.exit(0)
}

main().catch((error) => {
  process.stdout.write(JSON.stringify({ __error: String((error && error.stack) || error) }))
  process.exit(0)
})
