// 12/12/2026: la foto de campo cuelga APARTE de los jugadores (en suelo) y es más pequeña al alejar. Mide con las funciones REALES de capas.ts.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const capas = crearEntorno().cargar('src/player/components/mapa/capas.ts')
const lod = crearEntorno().cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const filas = []
for (let z = 12; z <= 20; z += 1) {
  const tarjeta = capas.LADO_TARJETA_FOTO_PX * capas.tamanoFoto(z)
  const radioRetrato = 25 * lod.tamanoJugador(z)
  const bajo = capas.bajoElRetratoFotoPx(z)
  filas.push({ z, tarjeta, radioRetrato, bajo, holgura: bajo - radioRetrato - tarjeta })
}
console.log(JSON.stringify(filas))
