// 29/12/2026: «Importar misión» (src/admin/lib/importarMision.ts) contra un servidor de mentira, con las peticiones de verdad
// del panel. Lo comprueba tests/test_importar_mision_29_12.py. La misión es inventada: las de verdad no van al repositorio.
'use strict'
const { crearCargador } = require('./cargarTs.cjs')

const plano = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v))
const FOTO = 'data:image/png;base64,AAAA'

const nodo = (id, config = {}, extra = {}) => ({
  id,
  title: 'Nodo ' + id,
  content: 'Texto ' + id,
  type: 'signal_hunt',
  lat: 40 + id / 1000,
  lon: -3,
  radius: 25,
  config: { game_id: 'simple_checkpoint', objective: 'checkpoint', ...config },
  route_track: [[40 + (id - 1) / 1000, -3], [40 + id / 1000, -3]],
  ...extra,
})
const REGALO = { reward_item_id: 'llave', reward_item_label: 'Llave', reward_item_quantity: 1, reward_message: 'Para luego.' }
const NUEVA = [
  nodo(1, REGALO),
  nodo(2, { game_id: 'place_mosaic', image_data_url: FOTO, ...REGALO, reward_item_id: 'mapa' }),
  nodo(3, { game_id: 'qr_collectible' }, { qr_payload: 'saga:prueba:1' }),
]
const VIEJA = [nodo(1), nodo(2)]
const CONFIG = {
  site_name: 'Inventada',
  ui_lang: 'gl',
  prologue_title: 'Empieza',
  prologue_subtitle: 'aquí',
  prologue_body: 'Una historia.',
  map_center: [40.1, -3.1],
  map_zoom: 14,
}
const archivo = (extra = {}) =>
  JSON.stringify({ format: 'saga-mision', format_version: 1, config: { ...CONFIG, players: ['X'], mission_pass: 'no', login_title: 'no' }, stages: NUEVA, ...extra })

/** `al(ruta, cuerpo, srv)` puede contestar otra cosa, o lanzar para simular la red cortada. */
function mundo(al = () => undefined) {
  const srv = { stages: VIEJA, rev: 'r1', config: { site_name: 'Vieja', login_title: 'Portada', players: ['A'] }, pedidas: [], cuerpos: [] }
  const contesta = (status, cuerpo) => ({ ok: status < 300, status, headers: { get: () => 'application/json' }, json: async () => plano(cuerpo), text: async () => JSON.stringify(cuerpo) })
  const fetch = async (url, { body } = {}) => {
    const cuerpo = body ? JSON.parse(body) : {}
    const ruta = url.replace('/api/admin/', '') + (cuerpo.dry_run ? ':ensayo' : '')
    srv.pedidas.push(ruta)
    srv.cuerpos.push(cuerpo)
    const otra = al(ruta, cuerpo, srv)
    if (otra) return contesta(...otra)
    if (ruta === 'stages') return contesta(200, { status: 'ok', stages: srv.stages, stages_revision: srv.rev })
    if (ruta === 'save:ensayo') return contesta(200, { status: 'ok', dry_run: true, afectados: [], stages_revision: srv.rev, nodos_cercanos: [] })
    if (ruta === 'save') {
      srv.stages = cuerpo.stages
      srv.rev = 'r2'
      return contesta(200, { status: 'ok', stages_revision: srv.rev })
    }
    if (ruta === 'save-config') {
      srv.config = { ...srv.config, ...cuerpo.config }
      return contesta(200, { status: 'ok' })
    }
    throw new Error('ruta sin simular: ' + ruta)
  }
  // La cola de acciones de verdad: en memoria y sin esperar entre reintentos.
  const externo = (spec) => {
    if (spec === 'react') return { useSyncExternalStore: () => [] }
    throw new Error('módulo sin simular: ' + spec)
  }
  const cargar = crearCargador(
    {
      fetch, console, AbortController, setTimeout: (f, ms) => (ms > 5000 ? 0 : setTimeout(f, ms)), clearTimeout,
      navigator: { onLine: true }, window: { dispatchEvent: () => true }, CustomEvent: class {},
    },
    { externo }
  )
  const L = cargar('src/admin/lib/importarMision.ts')
  const api = cargar('src/admin/lib/adminApi.ts')
  const cola = cargar('src/admin/lib/accionesDeJugador.ts')
  cola.entorno.esperar = async () => {}
  const red = {
    leerNodos: () => api.fetchAdminStages(),
    guardarNodos: (s, o) => api.saveAdminStages(undefined, s, o),
    guardarAjustes: (c) => api.saveAdminConfig(undefined, c),
    leerAjustes: async () => srv.config,
    bajarCopia: async () => void srv.pedidas.push('copia'),
  }
  return { srv, L, red, cola }
}

/** Leer, ensayar e importar; devuelve lo que pasó y cómo quedó el servidor. */
async function entera(al, { texto = archivo(), tocarRed = () => undefined } = {}) {
  const m = mundo(al)
  tocarRed(m.red, m.srv)
  const mision = m.L.leerMision(texto)
  const ensayo = await m.L.ensayar(mision, m.red)
  const r = typeof ensayo === 'string' || ensayo.errores.length ? null : await m.L.importar(mision, ensayo, m.red)
  return { ...m, mision, ensayo: plano(ensayo), r: plano(r), puestos: m.srv.stages.length, nombre: m.srv.config.site_name }
}

;(async () => {
  const out = {}
  const { L } = mundo()

  // 1. El camino bueno: qué se pide, en qué orden y con qué.
  {
    const m = await entera()
    const [, ensayo, , guardar] = m.srv.pedidas.map((p, i) => m.srv.cuerpos[i > 2 ? i - 1 : i]) // la copia no lleva cuerpo
    out.buena = {
      pedidas: m.srv.pedidas,
      ensayo: [ensayo.dry_run, ensayo.stages_revision, ensayo.stages.length],
      guardar: [guardar.dry_run ?? null, guardar.stages_revision, plano(guardar.stages)],
      igual: JSON.stringify(plano(m.srv.stages)) === JSON.stringify(NUEVA),
      config: m.srv.config,
      nodosDeAhora: m.ensayo.nodosDeAhora,
      r: m.r,
    }
    out.enviada = NUEVA
    out.cuenta = plano(m.L.contar(m.mision.stages))
  }

  // 2. Archivos que no valen: se dice por qué y no se pide nada al servidor.
  out.malos = {
    noJson: L.leerMision('{"format":'),
    otro: L.leerMision('{"format":"otra-cosa","stages":[{"id":1}]}'),
    lista: L.leerMision('[]'),
    sinNodos: L.leerMision(archivo({ stages: [] })),
    sinId: L.leerMision(archivo({ stages: [NUEVA[0], { title: 'x' }] })),
    centro: L.leerMision(archivo({ config: { ...CONFIG, map_center: [400, 0] } })),
  }
  // La copia de respaldo vale (vuelta atrás), y lo que falta se queda como está; el prólogo no.
  out.copia = plano(L.leerMision(JSON.stringify({ format: 'saga-backup', config: { players: ['A'] }, stages: VIEJA, profiles: [], progress: {} })))

  // 3. El ensayo encuentra errores: con el nombre del nodo, en castellano, y no se guarda.
  {
    const m = await entera((ruta) =>
      ruta === 'save:ensayo'
        ? [400, { status: 'error', detail: 'invalid stages', errors: [{ index: 1, field: 'config.final_choices', detail: 'the final question needs at least 2 answers' }, { index: 0, field: 'raro', detail: 'something new' }] }]
        : undefined
    )
    out.conErrores = { errores: m.ensayo.errores, pedidas: m.srv.pedidas }
  }
  // Un servidor que no conoce el ensayo.
  out.sinEnsayo = (await entera((ruta) => (ruta === 'save:ensayo' ? [200, { status: 'ok' }] : undefined))).ensayo

  // 4. Sin copia no se toca nada.
  {
    const m = await entera(undefined, { tocarRed: (red) => (red.bajarCopia = async () => { throw new Error('disco lleno') }) })
    out.sinCopia = { r: m.r, puestos: m.puestos, nombre: m.nombre }
  }
  // 5. Otra persona guardó entre el ensayo y el guardado.
  {
    const m = await entera((ruta) => (ruta === 'save' ? [409, { status: 'conflict', reason: 'stages_changed', current_revision: 'r9' }] : undefined))
    out.conflicto = { r: m.r, puestos: m.puestos, nombre: m.nombre }
  }
  // 6. Se pierde la respuesta del guardado (o la pisa un 502 del camino): si sí llegó a guardar, sigue; si no, no ha cambiado nada.
  const cortar = (guarda, pisada) => (ruta, cuerpo, srv) => {
    if (ruta !== 'save') return undefined
    if (guarda) Object.assign(srv, { stages: cuerpo.stages, rev: 'r2' })
    if (pisada) return [502, {}]
    throw new TypeError('Failed to fetch')
  }
  for (const [clave, ...caso] of [['cortadaGuardada', true], ['cortadaSinGuardar', false], ['pisadaGuardada', true, true], ['pisadaSinGuardar', false, true]]) {
    const m = await entera(cortar(...caso))
    out[clave] = { r: m.r, puestos: m.puestos, nombre: m.nombre }
  }
  // 7. Fallan los ajustes: los nodos ya están y sólo se reintenta eso.
  {
    let mal = true
    const m = await entera((ruta) => (ruta === 'save-config' && mal ? [503, { status: 'error' }] : undefined))
    mal = false
    const antes = m.srv.pedidas.length
    const otra = await m.L.importar(m.mision, m.ensayo, m.red, true)
    out.aMedias = { r: m.r, puestos: m.puestos, reintento: m.srv.pedidas.slice(antes), otra: plano(otra), nombre: m.srv.config.site_name }
  }
  // 8. Lo guardado no es lo enviado: se dice qué. Una foto recodificada no cuenta; una perdida, sí.
  const cambia = (tocar) => (ruta, cuerpo, srv) => {
    if (ruta !== 'save') return undefined
    srv.stages = plano(cuerpo.stages)
    tocar(srv.stages)
    return [200, { status: 'ok' }]
  }
  out.fotoRecodificada = (await entera(cambia((s) => (s[1].config.image_data_url = 'data:image/png;base64,BBBB')))).r
  out.fotoPerdida = (await entera(cambia((s) => (s[1].config.image_data_url = '')))).r
  out.trazadoPerdido = (await entera(cambia((s) => { s[0].route_track = []; delete s[2].qr_payload }))).r

  // 9. Está puesta, pero no se pudo releer. 10. Un juego que esta versión no tiene.
  out.sinReleer = (await entera((ruta, _, srv) => (ruta === 'stages' && srv.rev === 'r2' ? [502, {}] : undefined))).r
  out.desconocidos = plano(L.contar([nodo(1), nodo(2, { game_id: 'juego_inventado' })]).desconocidos)

  // 11. Reiniciar a todos: si se corta la red a mitad se para, dice quién falta y no deja reinicios esperando en la cola.
  {
    const pedidos = []
    let red = 'va'
    const m = mundo((ruta, cuerpo) => {
      if (ruta !== 'profile-action') return undefined
      pedidos.push(cuerpo.profile_id)
      if (red === 'corta' && cuerpo.profile_id === 'C') throw new TypeError('Failed to fetch')
      return cuerpo.profile_id === 'B' && red === 'corta' ? [404, { detail: 'profile not found' }] : [200, { status: 'ok' }]
    })
    const cuatro = ['A', 'B', 'C', 'D'].map((id) => ({ id }))
    const pasos = []
    const ids = (lista) => plano(lista).map((p) => p.id)
    const vanBien = ids(await m.L.reiniciarATodos(cuatro, (n) => pasos.push(n)))
    red = 'corta'
    pedidos.length = 0
    const faltan = await m.L.reiniciarATodos(cuatro, () => undefined)
    out.reinicio = { vanBien, pasos, faltan: ids(faltan), pedidos: [...new Set(pedidos)], enCola: plano(m.cola.operacionesPendientes()).length }
    red = 'va'
    out.reinicio.alRepetir = ids(await m.L.reiniciarATodos(faltan, () => undefined))
  }

  process.stdout.write(JSON.stringify(out))
  process.exit(0)
})().catch((e) => {
  process.stdout.write(JSON.stringify({ __error: String((e && e.stack) || e) }))
  process.exit(0)
})
