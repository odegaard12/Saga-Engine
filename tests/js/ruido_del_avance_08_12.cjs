// 08/12/2026: superar un nodo SIN red también suena y vibra (una sola vez), igual que con red.
// Ejecuta enviarCodigo.ts tal cual (entorno_navegador.cjs) con el móvil sin red y cuenta cuántas veces se llama a
// `sounds.success` y `haptics.success` de utils/haptics.ts. tests/test_ruido_del_avance_08_12.py lo lanza.
//
// Uso: node ruido_del_avance_08_12.cjs <partida.json>
'use strict'

const fs = require('fs')
const { crearEntorno } = require('./entorno_navegador.cjs')

async function main() {
  const partida = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
  const e = crearEntorno()
  e.sandbox.navigator.onLine = false
  const mp = e.cargar('src/player/offline/missionPack.ts')
  await mp.saveMissionPack({ user: partida.user, config: {}, payload: partida })

  const ruido = e.cargar('src/player/utils/haptics.ts')
  const cuenta = { sonidos: 0, vibraciones: 0 }
  ruido.sounds.success = () => {
    cuenta.sonidos += 1
  }
  ruido.haptics.success = () => {
    cuenta.vibraciones += 1
  }

  const ec = e.cargar('src/player/avance/enviarCodigo.ts')
  const avisos = []
  const entorno = {
    payload: partida,
    currentStage: partida.current_stage,
    esColeccionable: false,
    claveDelNodo: String(partida.current_stage.id),
    candado: { current: false },
    setSubmitting() {},
    setSubmitError() {},
    cerrarHoja() {},
    sumarAlMarcador() {}, mostrarObjeto() {},
    ponerPartidaSinServidor() {},
    refrescarPartida: async () => partida,
    aviso: (texto) => avisos.push(texto),
    pantalla() {},
  }
  const ok = await ec.enviarCodigo(entorno, { code: 'OK', timeSpentMs: 10_000, penaltyMs: 0 })
  console.log(JSON.stringify({ ok, ...cuenta, avisos }))
}

main().then(
  () => setTimeout(() => process.exit(0), 10),
  (error) => {
    console.error(String((error && error.stack) || error))
    process.exit(1)
  }
)
