'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const { coincide } = crearEntorno().cargar('src/admin/lib/filtrarTexto.ts')
console.log(JSON.stringify([
  coincide('', 'Algo'), coincide('  ', 'Algo'), coincide('RIO', 'El río'), coincide('facil río', 'El Río', null, 'Fácil'),
  coincide('mar', 'El río'), coincide('3', 3, 'Nodo'),
]))
