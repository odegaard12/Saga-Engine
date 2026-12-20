// 20/12/2026: la silueta del nodo no cuenta la peana (aro en el suelo): ocultarTrasNodos.ts `filaDelSuelo`.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const OC = crearEntorno().cargar('src/player/components/ocultarTrasNodos.ts')
const img = (filas, ancho = 20) => { const d = new Uint8Array(ancho * filas.length * 4); filas.forEach((c, y) => { for (let x = 0; x < c; x += 1) d[(y * ancho + x) * 4 + 3] = 255 }); return [d, ancho, filas.length] }
// poste, cubo, poste, peana, vacío
const nodo = [0, 2, 2, 16, 16, 2, 2, 18, 18, 0]
// la imagen real: el aro termina en filas estrechas (su borde de abajo)
const nodoConBorde = [0, 2, 2, 16, 16, 2, 2, 6, 18, 18, 4, 0]
// la moneda con bordes estrechos arriba y abajo
const monedaConBordes = [0, 3, 12, 18, 18, 12, 3, 0]
// moneda sola, sin poste
const moneda = [0, 12, 18, 18, 12, 0, 0, 0]
console.log(JSON.stringify({ nodo: OC.filaDelSuelo(...img(nodo)), moneda: OC.filaDelSuelo(...img(moneda)), nodoConBorde: OC.filaDelSuelo(...img(nodoConBorde)), monedaConBordes: OC.filaDelSuelo(...img(monedaConBordes)), vacia: OC.filaDelSuelo(...img([0, 0])) }))
