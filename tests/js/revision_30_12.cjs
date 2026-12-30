// 30/12: segunda revisión. Lo de cada caso está en tests/test_revision_30_12.py, que lo lanza.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const nodo = (id, lat, extra = {}) => ({ id, title: `Nodo ${id}`, lat, lon: 1.5, ...extra })

async function superar(code, aMano, stage) {
  const e = crearEntorno()
  const partida = { user: 'ana', level: 0, stages: [stage, nodo('2', 10.2)], current_stage: stage }
  await e.cargar('src/player/offline/missionPack.ts').saveMissionPack({ user: 'ana', config: {}, payload: partida })
  e.sandbox.navigator.onLine = false
  const mostrados = []
  const entorno = {
    payload: partida,
    currentStage: stage,
    esColeccionable: true,
    claveDelNodo: '1',
    candado: { current: false },
    setSubmitting() {}, setSubmitError() {}, cerrarHoja() {}, sumarAlMarcador() {},
    mostrarObjeto: (o) => mostrados.push(o),
    ponerPartidaSinServidor() {}, refrescarPartida: async () => partida, aviso() {}, pantalla() {},
  }
  const ok = await e.cargar('src/player/avance/enviarCodigo.ts').enviarCodigo(entorno, { code, aMano })
  const mochila = e.cargar('src/player/offline/inventory.ts').loadInventorySnapshot('ana')
  return { ok, mochila: mochila.items.map((i) => [i.item_id, i.quantity, i.message]), mostrados: mostrados.length }
}

;(async () => {
  const out = {}
  try {
    const objeto = nodo('1', 10.1, {
      physical_item_id: 'llave', physical_item_label: 'Llave', content: 'Abre la caja.',
      config: { is_map_collectible: true }, success: { conditions: [{ kind: 'code', value: 'PRUEBA7' }] },
    })
    out.recogido = await superar('OK', false, objeto)
    out.respaldo = await superar('PRUEBA7', true, objeto)

    const e = crearEntorno()
    const { firmaDeLaRuta } = e.cargar('src/player/offline/mapTileCache.ts')
    const ruta = [nodo('1', 10.1), nodo('2', 10.2)]
    out.firma = [firmaDeLaRuta(ruta) === firmaDeLaRuta(ruta.map((n) => ({ ...n }))), firmaDeLaRuta(ruta) === firmaDeLaRuta([nodo('1', 10.1), nodo('2', 10.9)])]

    const { elegirConfigParaGuardar } = e.cargar('src/player/offline/revisiones.ts')
    const cfg = (server_time_ms) => ({ site_name: 'X', server_time_ms })
    out.config = [[2, 1], [1, 2]].map(([a, b]) => elegirConfigParaGuardar(cfg(a), cfg(b))?.server_time_ms)

    const inv = e.cargar('src/player/offline/inventory.ts')
    const dar = (message) => inv.collectInventoryItem({ user: 'luz', item_id: 'pieza', label: 'Pieza', message, source: 'manual' })
    dar('Cifra: 4'); dar('Cifra: 7'); dar('Cifra: 7')
    out.mensajes = dar(undefined).items[0].message
    out.largo = inv.collectInventoryItem({ user: 'luz', item_id: 'carta', label: 'Carta', message: 'a'.repeat(900), source: 'manual' }).items[0].message.length

    const { premioDelNodo } = e.cargar('src/player/avance/decisiones.ts')
    out.relleno = premioDelNodo(nodo('3', 10, { reward: { item_id: 'x', label: 'X', message: '' }, config: { reward_item_id: 'x', reward_message: '¡Has recibido un objeto!' } })).message

    const imp = e.cargar('src/admin/lib/importarMision.ts')
    out.km = imp.contar([{ route_track: [[10, 1], { lat: 'mal', lon: null }, null, [10.01, 1]] }]).km

    const cola = e.cargar('src/admin/lib/accionesDeJugador.ts')
    const eventos = []
    cola.suscribirOperaciones((ev) => eventos.push(ev.tipo))
    cola.descartarOperacion('no-existe')
    e.local.clear?.()
    void cola.lanzarOperacion({ opId: 'op1', tipo: 'mision', profileId: '*mision*', accion: 'salida', cuerpo: {}, etiqueta: 'Salida', retenerMs: 60000 })
    cola.descartarOperacion('op1')
    out.descarte = [eventos.at(-1), eventos.filter((t) => t === 'descartada').length, cola.operacionesPendientes().length]
  } catch (error) {
    out.__error = String((error && error.stack) || error)
  }
  process.stdout.write(JSON.stringify(out))
  process.exit(0)
})()
