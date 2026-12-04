// Final de la misión (04/12): medallas sólo para quien ha terminado y tiempo de equipo. Lo lanza tests/test_final_de_mision.py.
'use strict'

const assert = require('assert')
const { crearCargador } = require('./cargarTs.cjs')

const { medallaDe } = crearCargador()('src/player/components/clasificacion.ts')
assert.strictEqual(medallaDe(1, true), '🥇')
assert.strictEqual(medallaDe(3, true), '🥉')
assert.strictEqual(medallaDe(2, false), '#2')
assert.strictEqual(medallaDe(4, true), '#4')

// Tiempo de equipo: el mismo en el móvil y en el panel, sin «1:60» al redondear.
const { tiempoDeEquipo } = crearCargador()('src/shared/fechas.ts')
assert.strictEqual(tiempoDeEquipo(119_600), '2:00')
assert.strictEqual(tiempoDeEquipo(3_725_000), '1:02:05')
process.stdout.write('ok')
