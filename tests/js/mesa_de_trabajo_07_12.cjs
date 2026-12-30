// Revisión del 07/12/2026: mesa de trabajo y objetos que se gastan, vistos desde el móvil.
// Ejecuta los módulos TS del jugador TAL CUAL (entorno_navegador.cjs) y vuelca JSON.
// tests/test_mesa_de_trabajo_07_12.py lo lanza y sube la cola que deja al servidor de verdad.
//
// Uso:
//   node mesa_de_trabajo_07_12.cjs fabricar  <partida.json> <consumir|solo_fabricar>
//   node mesa_de_trabajo_07_12.cjs hidratar  <estado.json>   (estado = {local, partida})
//   node mesa_de_trabajo_07_12.cjs rechazo   <partida.json>
'use strict'

const fs = require('fs')
const { crearEntorno } = require('./entorno_navegador.cjs')

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

async function jugar(e, payload, opciones = {}) {
  const ec = e.cargar('src/player/avance/enviarCodigo.ts')
  let actual = payload
  const entorno = {
    payload: actual,
    currentStage: actual.current_stage,
    esColeccionable: Boolean(opciones.coleccionable),
    claveDelNodo: String(actual.current_stage.id),
    candado: { current: false },
    setSubmitting() {},
    setSubmitError() {},
    cerrarHoja() {},
    sumarAlMarcador() {}, mostrarObjeto() {},
    ponerPartidaSinServidor(p) {
      actual = p
    },
    refrescarPartida: async () => actual,
    aviso() {},
    pantalla() {},
  }
  const ok = await ec.enviarCodigo(entorno, { code: 'OK', timeSpentMs: 10_000, penaltyMs: 0 })
  return { ok, payload: actual }
}

function items(e, user) {
  const inv = e.cargar('src/player/offline/inventory.ts')
  return inv.loadInventorySnapshot(user).items.map((i) => ({ id: i.item_id, n: i.quantity, estado: i.state }))
}

function volcarLocal(e) {
  const volcado = {}
  for (const k of Object.keys(e.local)) volcado[k] = e.local.getItem(k)
  return volcado
}

/** Tres coleccionables sin red, la mesa de trabajo y, si se pide, el nodo que gasta el sello. */
async function prepararMovil(partida, hastaElGasto) {
  const e = crearEntorno()
  e.sandbox.navigator.onLine = false
  const mp = e.cargar('src/player/offline/missionPack.ts')
  await mp.saveMissionPack({ user: partida.user, config: {}, payload: partida })

  let payload = partida
  for (let i = 0; i < 3; i++) {
    const r = await jugar(e, payload, { coleccionable: true })
    if (!r.ok) throw new Error('coleccionable ' + i + ' no avanzó')
    payload = r.payload
  }
  await esperar(250)

  const recetas = e.cargar('src/player/offline/recipes.ts')
  const fabricado = recetas.craftRecipe(partida.user, 'forge_seal')
  // Las siete líneas (3 recogidas, 3 gastos, 1 recogida) y el avance de los tres nodos.
  for (let i = 0; i < 100 && (await mp.getQueuedOfflineEvents(partida.user)).length < 10; i++) await esperar(30)

  let gasto = null
  if (hastaElGasto) {
    gasto = await jugar(e, payload)
    payload = gasto.payload
    await esperar(250)
  }
  return { e, mp, payload, fabricado, gasto }
}

function cuerpoDeSubida(e, mp, user) {
  const inv = e.cargar('src/player/offline/inventory.ts')
  return mp.getQueuedOfflineEvents(user).then((cola) => {
    const mochila = mp.reconstruirMochilaAntesDeConsumir(inv.loadInventorySnapshot(user), cola)
    return mp.cuerpoDeSincronizacion({
      user,
      events: cola.map((ev) => ({
        client_event_id: ev.id,
        type: ev.type,
        source: ev.source || 'offline_queue',
        node_id: ev.node_id,
        payload: { ...ev.payload, local_event_id: ev.id, local_created_at: ev.created_at },
      })),
      mochila,
    })
  })
}

async function fabricar(fichero, modo) {
  const partida = JSON.parse(fs.readFileSync(fichero, 'utf8'))
  const { e, mp, payload, fabricado, gasto } = await prepararMovil(partida, modo === 'consumir')
  return {
    fabricado,
    gasto_ok: gasto ? gasto.ok : null,
    nivel: payload.level,
    mochila_local: items(e, partida.user),
    cuerpo: await cuerpoDeSubida(e, mp, partida.user),
    local: volcarLocal(e),
  }
}

/** El móvil vuelve a abrir la app con red: /api/game trae la mochila del servidor y se incorpora. */
async function hidratar(fichero) {
  const { local, partida } = JSON.parse(fs.readFileSync(fichero, 'utf8'))
  const e = crearEntorno()
  for (const [k, v] of Object.entries(local)) e.local.setItem(k, v)
  const reseteo = e.cargar('src/player/offline/reseteoDelServidor.ts')
  await reseteo.aplicarResetDelServidor(partida.user, partida)
  // Una segunda vuelta (el refresco de cada 30 s): tampoco debe sumar nada.
  await reseteo.aplicarResetDelServidor(partida.user, partida)
  return { mochila_local: items(e, partida.user) }
}

/** El servidor rechaza para siempre el nodo que el móvil dio por bueno y cuyo objeto ya gastó. */
async function rechazo(fichero, motivo) {
  const partida = JSON.parse(fs.readFileSync(fichero, 'utf8'))
  const { e, mp } = await prepararMovil(partida, true)
  const antes = items(e, partida.user)
  e.sandbox.navigator.onLine = true
  e.servidor = async (url, init) => {
    if (new URL(url, 'http://x').pathname !== '/api/events/sync') return null
    const cuerpo = JSON.parse(init.body)
    return new Response(
      JSON.stringify({
        status: 'ok',
        events: cuerpo.events.map((ev) => ({
          client_event_id: ev.client_event_id,
          type: ev.type,
          status: ev.type === 'node_completed' && String(ev.node_id) === '604' ? 'failed' : 'synced',
          error: ev.type === 'node_completed' && String(ev.node_id) === '604' ? motivo : null,
        })),
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  }
  const resultado = await mp.syncPendingOfflineEvents(partida.user)
  // Una segunda vuelta de la cola: lo cerrado no se devuelve dos veces.
  await mp.syncPendingOfflineEvents(partida.user)
  return { antes, despues: items(e, partida.user), resultado }
}

async function main() {
  const [modo, fichero, extra] = process.argv.slice(2)
  const salida =
    modo === 'fabricar'
      ? await fabricar(fichero, extra)
      : modo === 'hidratar'
        ? await hidratar(fichero)
        : await rechazo(fichero, extra || 'missing_required_item')
  console.log(JSON.stringify(salida))
}

main().then(
  () => setTimeout(() => process.exit(0), 10),
  (error) => {
    console.error(String((error && error.stack) || error))
    process.exit(1)
  }
)
