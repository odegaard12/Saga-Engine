// 29/12/2026: lo que salió al meter misiones de verdad en el motor. Lo comprueba tests/test_motor_29_12.py.
// Los datos son inventados: las misiones de verdad no van al repositorio.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const json = (cuerpo) => new Response(JSON.stringify(cuerpo), { headers: { 'content-type': 'application/json' } })
const plano = (v) => JSON.parse(JSON.stringify(v ?? null))

/* 1. Una hoja de estilos que no llega: se pide otra vez y el juego sigue. Un `.js` perdido sube como siempre. */
function hojaPerdida() {
  const e = crearEntorno()
  e.conReact = true
  const hojas = []
  const esperas = []
  e.sandbox.window = {
    addEventListener: (nombre) => (e.oye = nombre),
    setTimeout: (f, ms) => esperas.push({ f, ms }),
  }
  e.sandbox.document.createElement = () => ({ remove() { this.fuera = true } })
  e.sandbox.document.head = { appendChild: (h) => hojas.push(h) }
  const { rescatarHoja } = e.cargar('src/shared/lazySeguro.tsx')
  const evento = (mensaje) => ({ payload: new Error(mensaje), parado: false, preventDefault() { this.parado = true } })
  const css = evento('Unable to preload CSS for /assets/eco-abc.css')
  const js = evento('Failed to fetch dynamically imported module: https://x/assets/eco.js')
  const r = [rescatarHoja(css), rescatarHoja(js)]
  hojas[0].onerror()
  const primera = esperas[0].ms
  esperas[0].f()
  hojas[1].onerror()
  return { oye: e.oye, r, parado: [css.parado, js.parado], hojas: hojas.map((h) => h.href), fuera: hojas[0].fuera, esperas: [primera, esperas[1].ms] }
}

/* 2. El texto al llegar: el panel y el servidor tienen que decir lo mismo de los mismos nodos. */
function textoAlLlegar(casos) {
  const { textoAlLlegar: f } = crearEntorno().cargar('src/shared/gameRegistry.ts')
  return casos.map(([intro_body, content]) => f({ intro_body, content }).trim())
}

/* 3. El regalo con mensaje sale en su ventana y queda en la mochila; sin mensaje, el aviso de siempre. */
async function regalo(message) {
  const e = crearEntorno()
  e.sandbox.navigator.onLine = false
  const nodo = (id, extra = {}) => ({ id, index: id - 1, title: 'N' + id, lat: 40, lon: -3, minigame: { type: 'signal_hunt', config: {} }, ...extra })
  const primero = nodo(1, { reward: { item_id: 'llave', label: 'Llave', quantity: 1, message } })
  const partida = { user: 'A', level: 0, finished: false, stages: [primero, nodo(2)], current_stage: primero, live_status: {} }
  await e.cargar('src/player/offline/missionPack.ts').saveMissionPack({ user: 'A', config: {}, payload: partida })
  const { enviarCodigo } = e.cargar('src/player/avance/enviarCodigo.ts')
  const objetos = []
  const nada = () => undefined
  await enviarCodigo(
    {
      payload: partida, currentStage: primero, esColeccionable: false, claveDelNodo: '1', candado: { current: false },
      setSubmitting: nada, setSubmitError: nada, cerrarHoja: nada, sumarAlMarcador: nada, ponerPartidaSinServidor: nada,
      refrescarPartida: async () => partida, aviso: nada, mostrarObjeto: (o) => objetos.push(o), pantalla: nada,
    },
    { code: 'OK', timeSpentMs: 10_000, penaltyMs: 0 }
  )
  const { items } = e.cargar('src/player/offline/inventory.ts').loadInventorySnapshot('A')
  return { objetos, guardado: items[0]?.message ?? null }
}

/* 4. En partida y con la misión cambiada: quien empieza de cero baja la nueva; quien va a medias, no. */
async function misionNueva(level, reinicio) {
  const e = crearEntorno()
  const ms = e.cargar('src/player/offline/missionSync.ts')
  const nodo = (id, titulo) => ({ id, title: titulo, lat: 40, lon: -3, minigame: { type: 'x', config: { completo: true } } })
  await e.cargar('src/player/offline/missionPack.ts').saveMissionPack({
    user: 'A', config: {}, mission_revision: 'R1',
    payload: { user: 'A', level, stages: [nodo(1, 'vieja'), nodo(2, 'vieja')], stages_rev: 'H1', mission_revision: 'R1' },
  })
  const estado = { user: 'A', level, mission_revision: 'R2', inventory_snapshot: { items: [], reset_at: reinicio, progress_reset_at: reinicio } }
  e.servidor = (url) =>
    url.pathname !== '/api/game/A'
      ? null
      : url.search.includes('offline_pack')
        ? json({ ...estado, stages: [nodo(1, 'nueva'), nodo(2, 'nueva')] })
        : json({ ...estado, stages: [{ id: 1 }, { id: 2 }], stages_rev: 'H2' })
  const r = await ms.pedirPartidaCompleta('A', { enPartida: true })
  return [r.payload.stages[0].title, r.bajoElPaquete]
}

/* 5. Un nodo importado trae `messages`: lo que se cambia en el editor tiene que llegar ahí. */
function pistaEditada() {
  const { mergeStageForSave } = crearEntorno().cargar('src/admin/lib/adminStagePersistence.ts')
  const base = { id: 1, title: 'N', type: 'signal_hunt', lat: 40, lon: -3, radius: 25, config: { game_id: 'simple_checkpoint' } }
  const editado = { ...base, messages: { hint: 'nueva', gps_unavailable: 'sin', locked: 'no' }, entry_mode: 'free', require_proximity: false }
  const con = mergeStageForSave({ ...base, messages: { hint: 'vieja', otro: 1 }, entry: { mode: 'gps', require_proximity: true } }, editado)
  const sin = mergeStageForSave(base, editado)
  return { con: plano([con.messages, con.entry]), sin: ['messages' in sin, 'entry' in sin, sin.hint] }
}

/* 6. Guardar Ajustes manda sólo lo que se tocó en este panel. */
function ajustes() {
  const { soloLoTocado } = crearEntorno().cargar('src/admin/lib/adminConfigVerify.ts')
  const base = { site_name: 'A', prologue_body: 'viejo', map_center_lat: '40', map_center_lon: '-3' }
  const payload = { site_name: 'B', prologue_body: 'viejo', map_center: [40, -3], mission_pass: 'x' }
  return {
    uno: soloLoTocado(payload, { ...base, site_name: 'B' }, base),
    mapaYClave: Object.keys(soloLoTocado(payload, { ...base, map_center_lon: '-3.1', mission_pass: 'x' }, base)),
    nada: soloLoTocado(payload, base, base),
  }
}

/* 7. «Cómo se juega» en una línea: también los juegos de grupo. */
function guia(juegos) {
  const { claveDeJuego } = crearEntorno().cargar('src/player/guia/guia.ts')
  const { JUEGOS_EN_UNA_LINEA } = crearEntorno().cargar('src/player/minigames/core/textos.ts')
  return juegos.map((id) => {
    const clave = claveDeJuego({ minigame: { config: { game_id: id } } })
    return [id, clave, plano(JUEGOS_EN_UNA_LINEA[clave])]
  })
}

/* 8. Reiniciar a un jugador se lleva lo que guardaron el cofre y los juegos de grupo: el nodo se abría ya resuelto. */
function reinicio() {
  const e = crearEntorno()
  const claves = ['saga-cofre:ANA:4', 'saga-grupo:semaforo_brazos:ANA:2', 'saga-cofre:ANA2:4', 'saga-grupo:semaforo_brazos:LUZ:2', 'saga-tema-jugador']
  claves.forEach((k) => e.local.setItem(k, '{"fin":1}'))
  e.cargar('src/player/nodeClock.ts').limpiarRelojes('ANA')
  return claves.filter((k) => e.local.getItem(k) !== null)
}

;(async () => {
  const { textos, grupo } = JSON.parse(process.argv[2])
  const out = {
    hoja: hojaPerdida(),
    textos: textoAlLlegar(textos),
    conMensaje: await regalo('La cifra es 7.'),
    sinMensaje: await regalo(''),
    aMedias: await misionNueva(1, 0),
    sinEmpezar: await misionNueva(0, 0),
    reiniciado: await misionNueva(1, 5_000),
    pista: pistaEditada(),
    ajustes: plano(ajustes()),
    guia: guia(grupo),
    reinicio: reinicio(),
  }
  process.stdout.write(JSON.stringify(out))
  process.exit(0)
})().catch((error) => {
  process.stderr.write(String((error && error.stack) || error))
  process.exit(1)
})
