// 12/12/2026: la foto de campo es más pequeña al alejar (13/12: ya no se aparta de los jugadores). Mide con las funciones REALES de capas.ts.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const capas = crearEntorno().cargar('src/player/components/mapa/capas.ts')
const filas = []
for (let z = 12; z <= 20; z += 1) {
  const tarjeta = capas.LADO_TARJETA_FOTO_PX * capas.tamanoFoto(z)
  filas.push({ z, tarjeta })
}
console.log(JSON.stringify(filas))
