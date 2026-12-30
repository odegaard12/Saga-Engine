// 30/11/2026: panel «¿Listo para salir?». Ejecuta los módulos TS tal cual y vuelca en JSON lo que pasa; lo comprueba
// tests/test_listos_panel_js.py.
// - El móvil (parteDePreparacion.ts + missionPack.ts, entorno_navegador.cjs): el parte se encola sin red, no se duplica,
//   no despierta nada (ni Background Sync ni una subida propia) y sale con su hora original al volver la red.
// - El panel (admin/lib/listos.ts): fusionar diferencias y los colores (verde, ámbar, gris, ¿?, viejo, misión cambiada).
// Con `node listos_panel.cjs <respuestas.json>` aplica además una secuencia real de respuestas del servidor (la de la
// simulación de 15 jugadores, tests/test_listos_15_jugadores.py) y devuelve el estado final de cada fila.
'use strict'

const fs = require('fs')
const vm = require('vm')
const { crearEntorno } = require('./entorno_navegador.cjs')
const { ServidorFalso } = require('./servidor_falso.cjs')
const { crearCargador } = require('./cargarTs.cjs')

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

function movil() {
  const e = crearEntorno()
  const srv = new ServidorFalso()
  let red = false
  const syncs = []
  e.servidor = (url, init) => {
    if (!red) return null
    if (url.pathname === '/api/events/sync') syncs.push(String(init.body))
    return srv.manejar(url, init)
  }
  let registrosDeFondo = 0
  e.sandbox.navigator.serviceWorker.ready = Promise.resolve({
    active: {},
    sync: { register: async () => void (registrosDeFondo += 1) },
  })
  vm.runInContext('(() => { const real = Date.now; globalThis.__salto = 0; Date.now = () => real() + globalThis.__salto })()', e.cargar.contexto)
  const parte = e.cargar('src/player/offline/parteDePreparacion.ts')
  const mp = e.cargar('src/player/offline/missionPack.ts')
  const enCola = async () => (await mp.getQueuedOfflineEvents('A')).filter((ev) => ev.type === 'preparacion')
  return {
    e,
    srv,
    parte,
    mp,
    enCola,
    syncs,
    conRed: (v) => void (red = v),
    pasar: (ms) => void (e.sandbox.__salto += ms),
    registrosDeFondo: () => registrosDeFondo,
  }
}

async function elMovil() {
  const m = movil()
  const peticionesAntes = m.e.peticiones.length
  // Sin red: se mide y se encola.
  const primera = await m.parte.anotarParte('A')
  const tras1 = await m.enCola()
  const horaMedida = tras1[0] && tras1[0].created_at
  // Igual otra vez: no se manda nada.
  const igual = await m.parte.anotarParte('A')
  // Cambia (cámara concedida) antes de 3 min: espera, sin duplicar en la cola.
  m.e.local.setItem('saga:permiso:camara', 'ok')
  m.pasar(60_000)
  const pronto = await m.parte.anotarParte('A')
  const tras2 = await m.enCola()
  // Pasados los 3 min sale solo (la espera vuelve a medir) y sustituye al que esperaba sin red.
  m.pasar(130_000)
  await esperar(700)
  const tras3 = await m.enCola()
  const pendientesDelJugador = await m.mp.contarPendientes('A')
  const peticionesSinRed = m.e.peticiones.slice(peticionesAntes).map((p) => p.ruta)
  // Vuelve la red: sale con el siguiente envío de la cola, una sola vez y con la hora en que se midió.
  m.pasar(20 * 60_000)
  m.conRed(true)
  const subida = await m.mp.syncPendingOfflineEvents('A')
  const cuerpo = JSON.parse(m.syncs[m.syncs.length - 1] || '{"events":[]}')
  const ev = cuerpo.events.find((x) => x.type === 'preparacion')
  const traslado = await m.mp.syncPendingOfflineEvents('A')
  return {
    primera,
    igual,
    pronto,
    enCola: [tras1.length, tras2.length, tras3.length],
    pcAntes: tras1[0] && tras1[0].payload.pc,
    pcDespues: tras3[0] && tras3[0].payload.pc,
    sustituido: tras3[0] && tras1[0] && tras3[0].id !== tras1[0].id,
    pendientesDelJugador,
    peticionesSinRed,
    registrosDeFondo: m.registrosDeFondo(),
    subidos: cuerpo.events.length,
    horaOriginal: ev && ev.payload.local_created_at === tras3[0].created_at,
    horaMedidaAntesDeSubir: ev && Date.parse(ev.payload.local_created_at) < cuerpo.client_sent_at_ms - 15 * 60_000,
    horaMedida,
    segundaSubida: traslado.attempted,
    bytesParte: Buffer.byteLength(JSON.stringify(tras3[0].payload)),
    bytesEvento: ev ? Buffer.byteLength(JSON.stringify(ev)) : 0,
    bytesCuerpo: Buffer.byteLength(m.syncs[m.syncs.length - 1] || ''),
    claves: Object.keys(tras3[0].payload).length,
    subida: { synced: subida.synced, failed: subida.failed },
  }
}

/* 3 h sin cambios: al abrir la app (o volver a primer plano) se reenvía igual; sin abrir, no. */
async function refresco() {
  const m = movil()
  const hora = async () => ((await m.enCola())[0] || {}).created_at
  const salida = { primera: await m.parte.anotarParte('A') }
  const h0 = await hora()
  salida.alAbrirEnseguida = await m.parte.anotarParte('A', { refrescar: true })
  m.pasar(2 * 3600_000)
  salida.alAbrirA2h = await m.parte.anotarParte('A', { refrescar: true })
  m.pasar(3600_000 + 60_000)
  salida.sinAbrirA3h = await m.parte.anotarParte('A')
  salida.alAbrirA3h = await m.parte.anotarParte('A', { refrescar: true })
  const h1 = await hora()
  salida.enCola = (await m.enCola()).length
  salida.horaNueva = Date.parse(h1) - Date.parse(h0) > 3 * 3600_000
  // Volver a primer plano pasadas otras 3 h: la medida programada lo reencola sola.
  m.pasar(3 * 3600_000 + 60_000)
  const alVolver = m.e.eventosDeDocumento.filter(([tipo]) => tipo === 'visibilitychange').map(([, fn]) => fn)
  alVolver.forEach((fn) => fn())
  await esperar(700)
  const h2 = await hora()
  salida.oyentes = alVolver.length
  salida.alVolverAPrimerPlano = Date.parse(h2) - Date.parse(h1) > 3 * 3600_000
  salida.enColaAlFinal = (await m.enCola()).length
  salida.peticiones = m.e.peticiones.filter((p) => p.ruta === '/api/events/sync').length
  salida.registrosDeFondo = m.registrosDeFondo()
  const d = m.parte.decidirEnvio
  salida.puro = [
    d({ f: 'x', e: 0 }, 'x', 3 * 3600_000 - 1, undefined, true).accion,
    d({ f: 'x', e: 0 }, 'x', 3 * 3600_000, undefined, true).accion,
    d({ f: 'x', e: 0 }, 'x', 9 * 3600_000).accion,
    d({ f: 'x', e: 0 }, 'y', 60_000, undefined, true).accion,
  ]
  return salida
}

function lib() {
  return crearCargador({ Math, Date, JSON })('src/admin/lib/listos.ts')
}

async function elPanel() {
  const L = lib()
  const ahora = 1_800_000_000_000
  const s = ahora
  const min = 60_000
  const ok = { v: '6.13.0', mr: 'R1', a: 100, m: 100, t: 100, z: 18, mc: 1, pj: 0, s: 1, pu: 1, pc: 1, pm: 1, ps: 1 }
  let t = L.tablaVacia()
  t = L.fusionar(t, {
    s,
    h: 'h1',
    mr: 'R1',
    mc: 0,
    v: '6.13.0',
    jug: [['a', 'Jugador A'], ['b', 'Jugador B'], ['n', 'Jugador N'], ['u', 'Jugador U'], ['x', 'Jugador X'], ['i', 'Jugador I'], ['m', 'Jugador M']],
    f: [
      { i: 0, t: ahora - 3 * min, d: ok },
      { i: 1, t: ahora - 20 * min, d: ok },
      { i: 2, t: ahora - 11 * 60 * min, d: ok },
      { i: 4, t: ahora - 2 * min, d: { ...ok, t: 64 } },
      { i: 5, t: ahora - 12 * min, d: { ...ok, v: '6.12.21' } },
      { i: 6, t: ahora - 9 * min, d: ok },
    ],
    c: [[0, 60], [1, 240], [2, 11 * 3600], [4, 120], [5, 720], [6, 540]],
  })
  const estado = (id, cuando = ahora, tabla = t) => {
    const f = tabla.filas.find((x) => x.id === id)
    const e = L.estadoDeFila(f, cuando, tabla)
    return { contacto: e.contacto, grises: e.cifrasGrises, clase: e.clase, mision: e.misionCambiada, version: e.versionVieja, descarga: e.descarga, problemas: e.problemas }
  }
  const antes = Object.fromEntries(t.filas.map((f) => [f.id, estado(f.id)]))
  const cuenta = L.resumen(t.filas.map((f) => L.estadoDeFila(f, ahora, t)))
  // Un 100 % de hace 7 h con el móvil vivo: gris, nunca verde.
  const viejo = L.fusionar(t, { s: s + min, f: [{ i: 0, t: ahora - 7 * 60 * min }], c: [[0, 0]] })
  // Cambia la misión: los partes de antes, ámbar.
  const t2 = L.fusionar(t, { s: s + 30_000, mr: 'R2', mc: Math.floor((ahora + 20_000) / 1000), v: '6.13.0' })
  // Diferencias: sólo B cambia; los demás se quedan como estaban.
  const t3 = L.fusionar(t, { s: s + 60_000, f: [{ i: 1, t: ahora + 50_000, d: { ...ok, pu: 0 } }], c: [[1, 5]] })
  // «Lo he visto en su móvil» a N.
  const t4 = L.fusionar(t, { s: s + 60_000, f: [{ i: 2, vi: ahora + 30_000 }] })
  // 4/12: después de verlo, su móvil manda un parte MÁS NUEVO con la versión vieja: manda el parte, no el «visto».
  const t5 = L.fusionar(t4, { s: s + 120_000, f: [{ i: 2, t: ahora + 90_000, d: { ...ok, v: '6.12.21' } }], c: [[2, 5]] })
  // 29/12: se importa otra misión después de verlo: lo que se vio en ese móvil era la de antes.
  const t6 = L.fusionar(t4, { s: s + 120_000, mr: 'R2', mc: Math.floor((ahora + 90_000) / 1000) })
  return {
    nVistaYOtraMision: estado('n', ahora + 120_000, t6),
    antes,
    cuenta,
    viejo: estado('a', ahora + min, viejo),
    misionCambiada: estado('a', ahora + 30_000, t2),
    bCambiado: estado('b', ahora + 60_000, t3),
    aSinTocar: t3.filas[0] === t.filas[0] ? 'misma' : JSON.stringify(t3.filas[0]) === JSON.stringify(t.filas[0]) ? 'igual' : 'cambiada',
    nVista: estado('n', ahora + 60_000, t4),
    nVistaYParteNuevo: estado('n', ahora + 120_000, t5),
    peticion: L.peticionDe(t3),
    horas: [L.horaCorta(ahora, ahora), L.horaCorta(ahora - 24 * 3600_000, ahora)].map((h) => h.replace(/\d/g, '9')),
  }
}

/** Aplica una secuencia de respuestas reales y devuelve el estado de cada fila a la hora del servidor de la última. */
function aplicar(ruta) {
  const L = lib()
  const { respuestas, ahoraMs } = JSON.parse(fs.readFileSync(ruta, 'utf8'))
  let t = L.tablaVacia()
  for (const r of respuestas) t = L.fusionar(t, r)
  return t.filas.map((f) => {
    const e = L.estadoDeFila(f, ahoraMs ?? t.s, t)
    return { id: f.id, contacto: e.contacto, clase: e.clase, grises: e.cifrasGrises, mision: e.misionCambiada, descarga: e.descarga, medidoMs: f.medidoMs, contactoMs: f.contactoMs, parte: f.parte }
  })
}

async function main() {
  if (process.argv[2]) {
    process.stdout.write(JSON.stringify(aplicar(process.argv[2])))
    process.exit(0)
  }
  const salida = {}
  for (const [nombre, fn] of Object.entries({ elMovil, elPanel, refresco })) {
    try {
      salida[nombre] = await fn()
    } catch (error) {
      salida[nombre] = { __error: String((error && error.stack) || error) }
    }
  }
  process.stdout.write(JSON.stringify(salida))
  process.exit(0)
}

main()
