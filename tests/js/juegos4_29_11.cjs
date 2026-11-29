// 29/11/2026: cuarta pasada de los minijuegos. La victoria se envía una sola vez al ganar (core/victoriaAlMomento.ts).
// Lo comprueba tests/test_juegos4_29_11.py.
'use strict'

const { crearEntorno } = require('./entorno_navegador.cjs')

async function caso(respuestas) {
  const v = crearEntorno().cargar('src/player/minigames/core/victoriaAlMomento.ts')
  const estados = []
  const victoria = v.crearVictoria((e) => estados.push(e))
  let envios = 0
  const enviar = async () => {
    const r = respuestas[envios]
    envios += 1
    await new Promise((ok) => setTimeout(ok, 5))
    return r
  }
  // Ganar dispara el envío; un «Continuar» a la vez no manda otro.
  await Promise.all([victoria.mandar(enviar), victoria.mandar(enviar)])
  const trasGanar = { envios, estado: victoria.estado() }
  // «Continuar» tras el envío: con él aceptado no se manda nada; rechazado, se reintenta.
  await victoria.mandar(enviar)
  return { trasGanar, envios, estado: victoria.estado(), estados }
}

async function main() {
  const salida = {
    aceptada: await caso([true]),
    otroEnMarcha: await caso([undefined]),
    rechazada: await caso([false, true]),
  }
  process.stdout.write(JSON.stringify(salida))
  process.exit(0)
}

main().catch((error) => {
  process.stdout.write(JSON.stringify({ __error: String((error && error.stack) || error) }))
  process.exit(0)
})
