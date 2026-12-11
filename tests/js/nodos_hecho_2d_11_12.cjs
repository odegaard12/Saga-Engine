// 11/12/2026 (el organizador: «los nodos completados en 2D, igual que el siguiente nodo»): el radio de cada estación 2D y lo que cabe en su
// obstáculo del reparto. Lo comprueba tests/test_nodos_hecho_2d_11_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const e = crearEntorno()
const F = e.cargar('src/player/components/mapa/fichaDeNodo.ts')
const J = e.cargar('src/player/components/jugadoresEnMapa.ts')
const out = {}
for (const est of ['hecho', 'oro', 'actual', 'siguiente', 'pendiente']) {
  out[est] = { radio: F.radioDeFicha(est), alcance: F.alcanceDeFicha(est), obstaculo: J.radioDeMonedaPx(est) }
}
process.stdout.write(JSON.stringify(out))
