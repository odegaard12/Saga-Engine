// 10/12/2026: con la red de vuelta, las fotos con cita lejana (espera creciente por mala cobertura) se adelantan a 15 s.
// tests/test_fotos_adelantan_reintento_10_12.py lo lanza. Salida: JSON.
'use strict'

const { crearEntorno } = require('./entorno_navegador.cjs')

async function main() {
  const e = crearEntorno()
  const lf = e.cargar('src/player/offline/localFirst.ts')
  const U = 'ENS'
  const lejos = Date.now() + 30 * 60_000
  await lf.saveOfflinePhoto({ user: U, image_data_url: 'data:image/jpeg;base64,AAAA', lat: 1, lon: 2, intentos: 6, proximo_intento_ms: lejos })
  await lf.saveOfflinePhoto({ user: U, image_data_url: 'data:image/jpeg;base64,BBBB', lat: 1, lon: 2 })
  await lf.saveOfflinePhoto({ user: U, image_data_url: 'data:image/jpeg;base64,CCCC', lat: 1, lon: 2, fallida: true, proximo_intento_ms: lejos })
  const n = await lf.adelantarReintentosDeFotos(U)
  const n2 = await lf.adelantarReintentosDeFotos(U)
  const fotos = await lf.listarFotosPendentes(U)
  const resumen = fotos.map((f) => ({
    fallida: !!f.fallida,
    intentos: f.intentos || 0,
    espera_s: f.proximo_intento_ms ? Math.round((f.proximo_intento_ms - Date.now()) / 1000) : null,
  }))
  console.log(JSON.stringify({ ok: true, n, n2, resumen }))
}
main().catch((err) => {
  console.error(err)
  process.exit(1)
})
