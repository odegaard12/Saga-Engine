// 05/12/2026: el tiempo que se le pasa al motor de un cuerpo lejano no puede perder fotogramas.
// Con calidad baja se avanza uno de cada 3 fotogramas; si el tope del motor es menor que lo acumulado, su paso va más
// lento que el suelo (el pie patina) y el reposo respira a cámara lenta. Lo comprueba tests/test_animacion_05_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const L = crearEntorno().cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
// Lo más que deja pasar nodosTresD en un fotograma (dt = min(0.1, …)).
const DT_FOTOGRAMA_MAX = 0.1
let peor = 0
const casos = []
for (const calidad of ['baja', 'media', 'alta']) {
  for (const barato of [false, true]) for (const parado of [false, true]) for (const rango of [0, 5]) {
    const { cada } = L.tratoDelCuerpo({ esYo: false, barato, parado, rango, calidad })
    if (cada === null) continue
    const nominal = cada * (L.MS_ENTRE_FOTOGRAMAS[calidad] / 1000)
    peor = Math.max(peor, cada * DT_FOTOGRAMA_MAX)
    casos.push({ calidad, barato, parado, rango, cada, nominal, avanza: Math.min(L.DT_MAXIMO_DEL_MOTOR_S, nominal) / nominal })
  }
}
process.stdout.write(JSON.stringify({ tope: L.DT_MAXIMO_DEL_MOTOR_S, peor, casos }))
