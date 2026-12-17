// 16/12/2026: el cuerpo ENTERO respeta la profundidad de las siluetas de los nodos si ningun plano que le tapa le cruza (ocultarTrasNodos.ts `cuerpoRespetaAlNodo`).
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const OC = crearEntorno().cargar('src/player/components/ocultarTrasNodos.ts')
const recta = { x0: 100, y0: 0, x1: 200, y1: 300, mx: 0, my: 0 }
const caja = { x0: 120, y0: 150, x1: 180, y1: 320 }
// la camara mira hacia +y (nx=0, ny=1): el nodo en (0,0); radio del cuerpo 1
const r = (bx, by, yaLoRespeta = false, c = caja) => OC.cuerpoRespetaAlNodo(c, bx, by, 0, 1, [recta], 1, yaLoRespeta)
const lejos = { x0: 400, y0: 150, x1: 460, y1: 320 }
console.log(JSON.stringify({
  detras: r(0, 5), // 5 m detras: el nodo le tapa por profundidad
  delante: r(0, -5), // delante: entero encima (tambien respeta: pasa la prueba)
  cruzado: r(0, 0.5), // el plano le cruza: va entero encima, nunca a trozos
  cruzadoAtras: r(0, 1.1), // justo pasado el radio con histeresis: aun cruza (umbral 1,15)
  histeresis: [r(0, 1.1, false), r(0, 1.1, true)], // quien ya respeta sigue respetando algo mas cerca (umbral 0,85)
  sinSolape: r(0, 0.2, false, lejos), // no se tocan en pantalla: da igual
  cruzaConOtroDelante: OC.cuerpoRespetaAlNodo(caja, 0, 0.5, 0, 1, [recta, { ...recta, mx: 0, my: -10 }], 1), // cruza el plano de uno pero otro nodo le queda delante: respeta
  sinNodos: OC.cuerpoRespetaAlNodo(caja, 0, 0, 0, 1, [], 1),
}))
