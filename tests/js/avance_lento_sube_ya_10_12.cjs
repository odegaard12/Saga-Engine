// 10/12/2026: un nodo guardado en el móvil porque el servidor iba LENTO (no sin cobertura) pide subir la cola ya.
// Ejecuta enviarCodigo.ts tal cual (entorno_navegador.cjs) y cuenta los 'saga:subir-cola' lanzados.
// tests/test_avance_lento_sube_ya_10_12.py lo lanza.
//
// Uso: node avance_lento_sube_ya_10_12.cjs <partida.json> <lenta|sin_red|aceptado>
'use strict'

const fs = require('fs')
const { crearEntorno } = require('./entorno_navegador.cjs')

async function main() {
  const partida = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
  const modo = process.argv[3]
  const e = crearEntorno()
  const lanzados = []
  e.sandbox.window.dispatchEvent = (ev) => {
    lanzados.push(ev && ev.type)
    return true
  }
  const mp = e.cargar('src/player/offline/missionPack.ts')
  await mp.saveMissionPack({ user: partida.user, config: {}, payload: partida })
  const red = e.cargar('src/player/offline/redEstado.ts')
  if (modo === 'sin_red') e.sandbox.navigator.onLine = false
  else if (modo === 'aceptado') {
    // 02/01/2027: el servidor acepta el nodo y la partida entera no llega nunca.
    e.sandbox.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ status: 'ok', finished: false }), text: async () => '{"status":"ok","finished":false}' })
  } else red.notarRedLenta() // la petición se cortó por tiempo: lenta, no «sin cobertura»
  const ec = e.cargar('src/player/avance/enviarCodigo.ts')
  const pintadas = []
  const entorno = {
    payload: partida,
    currentStage: partida.current_stage,
    esColeccionable: false,
    claveDelNodo: String(partida.current_stage.id),
    candado: { current: false },
    setSubmitting() {},
    setSubmitError() {},
    cerrarHoja() {},
    mostrarObjeto() {},
    ponerPartidaSinServidor(p) { pintadas.push({ nivel: p.level, nodo: p.current_stage && p.current_stage.id, ms: p.live_status && p.live_status.total_time_ms }) },
    refrescarPartida: modo === 'aceptado' ? () => new Promise(() => {}) : async () => partida,
    aviso() {},
    pantalla() {},
  }
  const ok = await ec.enviarCodigo(entorno, { code: 'OK', timeSpentMs: 10_000, penaltyMs: 0 })
  await new Promise((r) => setTimeout(r, 50))
  const guardado = await mp.getStoredMissionPack(partida.user)
  console.log(JSON.stringify({ ok, pintadas, guardado: guardado && guardado.payload.level, antes: partida.level || 0, esperado: partida.stages[(partida.level || 0) + 1].id, subidas: lanzados.filter((t) => t === 'saga:subir-cola').length }))
}

main().then(
  () => setTimeout(() => process.exit(0), 10),
  (error) => {
    console.error(String((error && error.stack) || error))
    process.exit(1)
  }
)
