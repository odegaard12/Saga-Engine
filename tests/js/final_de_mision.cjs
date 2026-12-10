// Final de la misión (04/12): metales (oro, plata, bronce) sólo para quien ha terminado y tiempo de equipo. Lo lanza tests/test_final_de_mision.py.
'use strict'

const assert = require('assert')
const { crearCargador } = require('./cargarTs.cjs')

const { metalDe } = crearCargador()('src/player/components/clasificacion.ts')
assert.strictEqual(metalDe(1, true), 'oro')
assert.strictEqual(metalDe(2, true), 'plata')
assert.strictEqual(metalDe(3, true), 'bronce')
assert.strictEqual(metalDe(2, false), null)
assert.strictEqual(metalDe(4, true), null)

// Tiempo de equipo: el mismo en el móvil y en el panel, sin «1:60» al redondear.
const { tiempoDeEquipo } = crearCargador()('src/shared/fechas.ts')
assert.strictEqual(tiempoDeEquipo(119_600), '2:00')
assert.strictEqual(tiempoDeEquipo(3_725_000), '1:02:05')
// Filas de la pantalla final (4/12): puesto entre los que acabaron, diferencia, empate, «?» sin confirmar y cierre.
const { filasDelFinal, ordenarClasificacion } = crearCargador()('src/player/components/clasificacion.ts')
// Los arrays vienen de otro contexto (vm): se comparan como JSON.
const igual = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b))
const j = (user, ms, finished, presence = 'live', level = 3) => ({ user, display_name: user, total_time_ms: ms, finished, presence, level })
const orden = ordenarClasificacion([j('c', 0, false, 'stale', 2), j('b', 2_467_000, true), j('a', 2_296_000, true), j('d', 2_467_000, true), j('e', 900_000, false)])
igual(orden.map((x) => x.user), ['a', 'b', 'd', 'e', 'c'])
let filas = filasDelFinal(orden, { yo: 'b' })
igual(filas.map((f) => f.puesto), [1, 2, 3, null, null])
igual(filas.map((f) => f.dif), ['', '+2:51', 'empate', '', ''])
igual(filas.map((f) => f.estado), ['hecho', 'hecho', 'hecho', 'jugando', 'sin_senal'])
filas = filasDelFinal(orden, { yo: 'b', yoSinConfirmar: true })
igual(filas.map((f) => f.puesto), [1, null, 3, null, null])
filas = filasDelFinal(orden, { cerrada: true })
igual(filas.map((f) => f.estado), ['hecho', 'hecho', 'hecho', 'no_termino', 'no_termino'])
process.stdout.write('ok')
