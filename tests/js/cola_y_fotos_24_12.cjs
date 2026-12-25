// 24/12/2026: la cola y las fotos cuando algo va mal (móvil sin espacio, código rechazado, foto borrada mientras sube).
// tests/test_cola_y_fotos_24_12.py lo lanza. Salida: JSON.
'use strict'

const vm = require('vm')
const { crearEntorno } = require('./entorno_navegador.cjs')
const { ServidorFalso } = require('./servidor_falso.cjs')
const { arrancar } = require('./sw_22_11.cjs')
const U = 'A'
const pausa = (ms) => new Promise((r) => setTimeout(r, ms))
const avance = (nodo, nivel, user = U) => ({
  user, type: 'node_completed', node_id: String(nodo), payload: { code: 'OK', level_before: nivel, level_after: nivel + 1 },
})

/** Un móvil cuyo servidor contesta a cada evento con `estado`. */
function movil(estado) {
  const e = crearEntorno()
  const enviados = []
  e.servidor = (url, init) => {
    if (url.pathname !== '/api/events/sync') return null
    const { events } = JSON.parse(String(init.body))
    enviados.push(events.length)
    return new Response(JSON.stringify({ status: 'ok', events: events.map((ev) => ({ client_event_id: ev.client_event_id, ...estado })) }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  return { e, enviados, cola: e.cargar('src/player/offline/cola.ts') }
}

async function sinEspacio(fallo) {
  const m = movil({ status: 'synced' })
  await m.cola.encolar({ user: U, type: 'node_completed', payload: { code: 'OK', level_before: 0 }, node_id: '1' })
  m.e.cuota[fallo] = true
  await m.cola.subir(U).catch(() => null)
  return { enviados: m.enviados.length, pendientes: await m.cola.contarPendientes(U) }
}

async function codigoRechazado(fallo, error = 'invalid_completion_code') {
  const m = movil({ status: 'rejected', error })
  await m.cola.encolar({ user: U, type: 'node_completed', payload: { code: 'MAL', level_before: 0 }, node_id: '1' })
  if (fallo) m.e.cuota[fallo] = true
  await m.cola.subir(U).catch(() => null)
  return { baja: m.e.cargar('src/player/offline/bajarAlServidor.ts').hayQueBajarAlServidor(U), pendientes: await m.cola.contarPendientes(U) }
}

const FOTO = { user: U, image_data_url: 'data:image/jpeg;base64,AAAA', miniatura_data_url: 'data:image/jpeg;base64,BB', lat: 1, lon: 2 }

async function fotoBorradaMientrasSube() {
  const e = crearEntorno()
  const lf = e.cargar('src/player/offline/localFirst.ts')
  const id = await lf.saveOfflinePhoto(FOTO)
  let subidas = 0
  let enElServidor = false
  const red = async (url, init) => {
    if (init.method === 'DELETE') {
      const suya = enElServidor && String(url).includes(id)
      if (suya) enElServidor = false
      return new Response('{}', { status: suya ? 200 : 404 })
    }
    subidas += 1
    await lf.cancelarFotoPendente(U, id) // el jugador la borra
    await lf.flushOfflinePhotos(U, red) // el ciclo de 30 s: el borrado llega ANTES que la foto y da 404
    await pausa(20)
    enElServidor = true // la foto entra…
    throw new TypeError('Failed to fetch') // …y la respuesta se pierde
  }
  await lf.flushOfflinePhotos(U, red)
  await pausa(30)
  const quedan = (await lf.listarFotosPendentes(U)).length
  await lf.flushOfflinePhotos(U, red)
  await pausa(30)
  return { subidas, quedan, enElServidor }
}

/** Fotos esperando su cita, una rechazada y otra que sube la propia cámara: el ciclo no las lee ni las sube antes de tiempo. */
async function esperaDeFotos() {
  const e = crearEntorno()
  vm.runInContext('(() => { const real = Date.now; globalThis.__salto = 0; Date.now = () => real() + globalThis.__salto })()', e.cargar.contexto)
  const lf = e.cargar('src/player/offline/localFirst.ts')
  let subidas = 0
  let estado = 413
  const red = async () => {
    subidas += 1
    const r = new Response('{}', { status: estado })
    estado = 503
    return r
  }
  for (let i = 0; i < 3; i++) await lf.saveOfflinePhoto(FOTO)
  await lf.flushOfflinePhotos(U, red) // una rechazada para siempre y dos con cita
  const r = { primera: subidas }
  e.cuota.lecturas = 0
  for (let i = 0; i < 3; i++) await lf.flushOfflinePhotos(U, red)
  Object.assign(r, { esperando: subidas - r.primera, leidas: e.cuota.lecturas })
  e.sandbox.__salto += 60_000
  await lf.flushOfflinePhotos(U, red)
  r.conLaCita = subidas - r.primera
  // La cámara la sube ella misma: ni el ciclo ni un «ha vuelto la red» la mandan a la vez. Al acabar, libre.
  const antes = subidas
  const directa = lf.createClientEventId('photo')
  lf.apartarDeLaCola(directa, true)
  await lf.saveOfflinePhoto({ ...FOTO, id: directa })
  await lf.adelantarReintentosDeFotos(U)
  await lf.flushOfflinePhotos(U, red)
  r.conLaDirecta = subidas - antes
  lf.apartarDeLaCola(directa, false)
  await lf.flushOfflinePhotos(U, red)
  r.alAcabar = subidas - antes
  return r
}

/** Android con la app dormida: la cola la sube el service worker. Luego se abre la app, con la misma base de datos. */
async function subeElServiceWorker(estado, fallo, { conIntento = false, segundo = estado } = {}) {
  const e = crearEntorno()
  const mp = e.cargar('src/player/offline/missionPack.ts')
  await mp.queueOfflineEvent(avance(101, 0))
  await mp.queueOfflineEvent(avance(102, 1))
  if (conIntento) await mp.syncPendingOfflineEvents(U) // con una barra: la página lo intentó antes y no llegó
  const ids = (await mp.getQueuedOfflineEvents(U)).map((ev) => ev.id)
  const sw = arrancar()
  sw.contexto.indexedDB = e.indexedDB
  sw.estado.red = async () =>
    new Response(JSON.stringify({ events: ids.map((id, i) => ({ client_event_id: id, ...(i ? segundo : estado) })) }), { status: 200, headers: { 'content-type': 'application/json' } })
  if (fallo) e.cuota[fallo] = true
  const acaba = await Promise.race([vm.runInContext('vaciarColaEnSegundoPlano()', sw.contexto).then(() => true, () => true), pausa(3000).then(() => false)])
  e.cuota.idbCommitFalla = false
  const porSubir = (await mp.getQueuedOfflineEvents(U)).length
  await mp.podarColaSubida(U)
  const filas = e.indexedDB.filas('saga-engine-offline-v1', 'event_queue').length
  // El servidor salta al de respaldo antes de replicar: con los recibos se reponen los dos nodos.
  return { acaba, porSubir, filas, repuestos: await mp.reponerRecibos(U, 0) }
}

/** El móvil ya vio aceptados los nodos 1 y 2; salta la Raspberry de respaldo, que aún no los tiene, y se reabre la app. */
async function reabrirTrasElSalto(quitaElSegundo, porElServiceWorker = false) {
  const e = crearEntorno()
  const srv = new ServidorFalso()
  srv.nodos.push({ id: 3, lat: 42.514, lon: -3.714 })
  srv.nivel = 2
  e.servidor = (url, init) => srv.manejar(url, init)
  const mp = e.cargar('src/player/offline/missionPack.ts')
  const abrir = async () => {
    const r = await e.cargar('src/player/offline/cargaCompleta.ts').cargarTodo('TEST', {
      modo: 'entrada', playerUrl: '/player/TEST', cancelado: () => false, entrarIgualmente: () => false,
      alCambiar: () => undefined, payloadEnPantalla: () => null, esperasDeReintentoMs: [5, 5, 5],
    })
    if (r.seguir) await r.seguir
    return r
  }
  await abrir()
  if (porElServiceWorker) {
    // Los subió con la app cerrada: están en la base de datos como subidos y todavía sin recibo.
    for (const [nodo, nivel] of [[1, 0], [2, 1]]) await mp.queueOfflineEvent(avance(nodo, nivel, 'TEST'))
    for (const f of e.indexedDB.bases.get('saga-engine-offline-v1').stores.get('event_queue').filas.values()) f.status = 'synced'
  } else {
    mp.guardarRecibo('TEST', { id: 'r1', created_at: '2026-12-24T10:00:00.000Z', ...avance(1, 0, 'TEST') })
    mp.guardarRecibo('TEST', { id: 'r2', created_at: '2026-12-24T10:30:00.000Z', ...avance(2, 1, 'TEST') })
  }
  if (quitaElSegundo) srv.nodos.splice(1, 1) // el organizador quita un nodo ya hecho: el nivel del servidor baja a 1
  srv.nivel = quitaElSegundo ? 1 : 0
  srv.revision = 'R2'
  srv.sincronizacion = 'cae' // que se vea lo que queda en la cola
  const r = await abrir()
  return { nivel: r.payload?.level ?? null, enCola: (await mp.getQueuedOfflineEvents('TEST')).map((ev) => ev.node_id) }
}

async function main() {
  const salida = {
    swAceptado: await subeElServiceWorker({ status: 'synced' }),
    swSinEspacio: await subeElServiceWorker({ status: 'synced' }, 'idbCommitFalla'),
    swRechazoSinEspacio: await subeElServiceWorker({ status: 'rejected', error: 'invalid_completion_code' }, 'idbCommitFalla'),
    swTrasUnFallo: await subeElServiceWorker({ status: 'synced' }, null, { conIntento: true }),
    swUnoSiYOtroNo: await subeElServiceWorker({ status: 'synced' }, 'idbCommitFalla', { segundo: { status: 'rejected', error: 'invalid_completion_code' } }),
    respaldo: await reabrirTrasElSalto(false),
    respaldoDelSw: await reabrirTrasElSalto(false, true),
    nodoQuitado: await reabrirTrasElSalto(true),
    noCabe: await sinEspacio('idbPutFalla'),
    noSeConfirma: await sinEspacio('idbCommitFalla'),
    codigoRechazado: await codigoRechazado(),
    rechazadoSinEspacio: await codigoRechazado('idbPutFalla'),
    pasajeroSinEspacio: await codigoRechazado('idbPutFalla', 'mission_not_started_yet'),
    esperaDeFotos: await esperaDeFotos(),
    fotoBorrada: await fotoBorradaMientrasSube(),
  }
  // La carga deja temporizadores vivos: se sale a mano.
  process.stdout.write(JSON.stringify(salida), () => process.exit(0))
}
main().catch((err) => {
  console.error(err)
  process.exit(1)
})
