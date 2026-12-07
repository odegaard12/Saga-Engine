// 07/12: mapa del jugador en la 6.12.32 (gesto de dos dedos 3D->2D, fotos bajo los pies). Vuelca un JSON para
// tests/test_mapa_jugador_07_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const cam = ent.cargar('src/player/components/movimientoDeCamara.ts')
const capas = ent.cargar('src/player/components/mapa/capas.ts')
const out = {}

// modoAlSoltarInclinacion(tresD, pitchAlEmpezar, pitchAlSoltar): true = 3D.
const casos = [
  [true, 55, 55],
  [true, 55, 45],
  [true, 55, 38],
  [true, 55, 31],
  [true, 55, 25],
  [true, 55, 10],
  [true, 40, 36],
  [true, 70, 50],
  [false, 0, 0],
  [false, 0, 7],
  [false, 0, 14],
  [false, 3, 11.5],
  [false, 0, 40],
]
out.gesto = casos.map(([t, a, b]) => [t, a, b, cam.modoAlSoltarInclinacion(t, a, b)])

out.fotos = {
  bajo: capas.BAJO_LOS_PIES_FOTO,
  sola: capas.huecoDeFoto(false, 1, 0),
  grupoFuera: [0, 1, 2].map((i) => capas.huecoDeFoto(false, 3, i)),
  enNodo: capas.huecoDeFoto(true, 1, 0),
}
console.log(JSON.stringify(out))
