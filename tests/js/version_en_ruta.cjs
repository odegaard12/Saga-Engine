// 30/10: el vigilante de versión arranca ANTES de que la pantalla del jugador cargue la partida. Con la ruta a medias
// no puede bajar la versión nueva por no saberlo aún. Imprime un JSON que comprueba tests/test_revision_offline_30_10.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const { ServidorFalso } = require('./servidor_falso.cjs')

const pausa = (ms) => new Promise((r) => setTimeout(r, ms))

async function caso(enRuta, ruta = '/player/TEST') {
  const e = crearEntorno()
  e.sandbox.location.pathname = ruta
  const srv = new ServidorFalso()
  srv.versionDeLaApp = '2.0.0' // el servidor va por delante del bundle
  e.servidor = (url, init) => srv.manejar(url, init)
  const guardia = e.cargar('src/shared/versionGuard.ts')
  const seguro = e.cargar('src/player/offline/recargaSegura.ts')
  const vigilando = guardia.vixiarVersion()
  // La pantalla del jugador monta y carga la partida un rato después.
  await pausa(30)
  // 24/12: el icono instalado abre en '/' y la entrada directa cambia la dirección sin recargar.
  e.sandbox.location.pathname = '/player/TEST'
  seguro.registrarEnRuta(() => enRuta)
  seguro.marcarRutaConocida()
  await vigilando
  return { pide: e.peticiones.map((p) => p.ruta), recargas: e.recargas }
}

;(async () => {
  console.log(
    JSON.stringify({
      enRuta: await caso(true),
      sinEmpezar: await caso(false),
      desdeElIconoEnRuta: await caso(true, '/'),
      desdeElIconoSinEmpezar: await caso(false, '/'),
    })
  )
  // 14/12: el tope de 180 s de `versionGuard` deja un temporizador vivo; el guion ya tiene su resultado.
  process.exit(0)
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
