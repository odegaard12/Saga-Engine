// 12/12/2026: la cola de carga de personajes (de uno en uno) se pide por cercanía, tú primero; antes, en el orden de la lista.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const L = crearEntorno().cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const mxs = ['Ch37', 'Ch01', 'Ch02', 'Ch08', 'Ch21', 'Ch22', 'Ch23', 'Ch26', 'Ch28', 'Ch31']
// Diez personajes distintos; tú (Ch37) primero de la lista como en el mapa, el más cercano al centro (Ch28) casi al final.
const dist = { Ch01: 380, Ch02: 300, Ch08: 340, Ch21: 220, Ch22: 260, Ch23: 180, Ch26: 400, Ch28: 20, Ch31: 150, Ch37: 90 }
const pendientes = mxs.map((mx) => ({ mx, distancia: dist[mx], esYo: mx === 'Ch37' }))
const fifo = mxs.slice()
const orden = L.ordenDeCarga(pendientes)
// Dos jugadores con el mismo personaje: cuenta el más cercano. Distancias raras no rompen el orden.
const repetido = L.ordenDeCarga([
  { mx: 'Ch01', distancia: 500, esYo: false },
  { mx: 'Ch02', distancia: 300, esYo: false },
  { mx: 'Ch01', distancia: 100, esYo: false },
  { mx: 'Ch08', distancia: Number.NaN, esYo: false },
  { mx: 'Ch21', distancia: Number.POSITIVE_INFINITY, esYo: false },
])
process.stdout.write(JSON.stringify({ fifo, orden, posCercano: { antes: fifo.indexOf('Ch28'), despues: orden.indexOf('Ch28') }, repetido, vacio: L.ordenDeCarga([]) }))
