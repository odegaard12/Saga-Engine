'use strict'
// 27/12: lo que dice el menú del ordenador (resumenDelMenu.ts). Salida: JSON.
const { crearEntorno } = require('./entorno_navegador.cjs')
const R = crearEntorno().cargar('src/admin/lib/resumenDelMenu.ts')
const L = crearEntorno().cargar('src/admin/lib/listos.ts')
const ahora = new Date(2030, 0, 10, 12, 0).getTime()
const iso = (h) => new Date(2030, 0, 10, h, 30).toISOString()
const tabla = { ...L.tablaVacia(), s: ahora, filas: [{ id: 'a', nombre: 'A', contactoMs: null, medidoMs: null, parte: null, vistoMs: null }] }
console.log(JSON.stringify({
  sinDato: R.estadoDePartida(undefined, ahora),
  sinHora: R.estadoDePartida('0||', ahora),
  marcha: R.estadoDePartida(`0|${iso(9)}|`, ahora),
  luego: R.estadoDePartida(`1|${iso(15)}|123456`, ahora),
  linea: R.lineaDeJugadores(3, [{ user: 'a', last_seen: 1000 }, { user: 'b', last_seen: 500 }, { user: 'c' }], 1050),
  lineaSinRed: R.lineaDeJugadores(1, null, null),
  datos: R.datosDelMenu({ jugadores: 3, conTexto: 2, nodos: 5, avisos: 1, tabla, ahoraMs: ahora }),
  vacio: R.datosDelMenu({ jugadores: 0, conTexto: 0, nodos: 0, avisos: null, tabla: null, ahoraMs: ahora }),
}))
