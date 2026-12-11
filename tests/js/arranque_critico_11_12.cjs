// 11/12 (ensayo de resistencia): lo que la página necesitó para ARRANCAR se descarga el primero (antes caía en el 10 % final).
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ARRANQUE = ['/assets/index-aaaaaaaa.js', '/assets/rolldown-runtime-aaaaaaaa.js', '/assets/vendor-react-aaaaaaaa.js']
const LISTA = [
  '/assets/Mochila-aaaaaaaa.js',
  '/assets/avatares/Ch01.dddddddd.glb',
  ARRANQUE[0],
  '/assets/vendor-maplibre-aaaaaaaa.js',
  '/assets/zeta-aaaaaaaa.js',
  ARRANQUE[1],
  ARRANQUE[2],
]
const e = crearEntorno()
const pwa = e.cargar('src/player/offline/pwaShell.ts')
const orden = pwa.ordenarPendientes(LISTA, [], ARRANQUE)
const sinArranque = pwa.ordenarPendientes(LISTA)
console.log(JSON.stringify({ orden, sinArranque, vacio: pwa.paquetesDeArranque() }))
