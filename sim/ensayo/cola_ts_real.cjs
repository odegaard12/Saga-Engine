// La cola del móvil de VERDAD (los módulos TS de frontend/src/player/offline, ejecutados tal cual con el entorno de
// tests/js/entorno_navegador.cjs) contra el servidor de VERDAD (sim/ensayo/servidor.py), con quince móviles a la vez,
// cortes de red, respuestas perdidas, 502 y la app cerrada a mitad (se vuelve a cargar con el mismo IndexedDB).
//
//   python sim/ensayo/servidor.py --datos DIR --sembrar --jugadores 15 --tipica
//   python sim/ensayo/servidor.py --datos DIR --puerto 18820            # en otra terminal
//   node sim/ensayo/cola_ts_real.cjs DIR 18820 [semilla]
//
// Escribe un JSON con, por jugador: nivel final en el servidor, lo que quedó en la cola, rechazos y 500.
'use strict'

const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { crearEntorno } = require('../../tests/js/entorno_navegador.cjs')

const [, , DIR, PUERTO = '18820', SEMILLA = '1'] = process.argv
const BASE = `http://127.0.0.1:${PUERTO}`
const plan = JSON.parse(fs.readFileSync(path.join(DIR, 'ensayo.json'), 'utf8'))
const ETAPAS = plan.etapas
const JUGADORES = Object.keys(plan.tokens)

function azar(semilla) {
  let s = Number(semilla) >>> 0 || 1
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32)
}

const cincos = []

class Movil {
  constructor(user, rnd) {
    this.user = user
    this.rnd = rnd
    this.red = true
    this.pierdeRespuesta = Number(process.env.PIERDE || 0.12)
    this.cuelga502 = 0.05
    this.bases = null
    this.nivel = 0
    this.peticionesDeSync = 0
    this.quinientos = []
    this.cargar()
  }

  cargar(deAntes) {
    const e = crearEntorno()
    if (deAntes) {
      // La app se cerró y se vuelve a abrir: IndexedDB y localStorage siguen, la memoria no.
      for (const [k, v] of deAntes.indexedDB.bases) e.indexedDB.bases.set(k, v)
      for (const k of Object.keys(deAntes.local)) e.local.setItem(k, deAntes.local[k])
    }
    this.e = e
    e.servidor = (url, init) => this.servidor(url, init)
    vm.runInContext(
      '(() => { const real = Date.now; globalThis.__salto = 0; Date.now = () => real() + globalThis.__salto })()',
      e.cargar.contexto
    )
    if (deAntes) e.sandbox.__salto = deAntes.sandbox.__salto
    this.cola = e.cargar('src/player/offline/cola.ts')
    this.pack = e.cargar('src/player/offline/missionPack.ts')
  }

  pasarTiempo(ms) {
    this.e.sandbox.__salto += ms
  }

  async servidor(url, init) {
    if (!this.red) return null
    const esSync = url.pathname === '/api/events/sync'
    if (esSync) this.peticionesDeSync += 1
    const cabeceras = { ...(init.headers || {}), Cookie: `${plan.cookie}=${plan.tokens[this.user]}`, Origin: BASE }
    let r
    try {
      r = await fetch(BASE + url.pathname + url.search, { method: init.method || 'GET', headers: cabeceras, body: init.body })
    } catch {
      return null
    }
    if (r.status >= 500) this.quinientos.push([url.pathname, r.status])
    if (esSync) {
      const crudo = await r.arrayBuffer()
      if (this.rnd() < this.pierdeRespuesta) return null // el servidor lo aplicó; al móvil no le llega nada
      if (this.rnd() < this.cuelga502) return new Response('bad gateway', { status: 502 })
      return new Response(crudo, { status: r.status, headers: r.headers })
    }
    return r
  }

  async completarSiguiente() {
    if (this.nivel >= ETAPAS.length) return
    const et = ETAPAS[this.nivel]
    if (et.physical_item_id) {
      await this.cola.encolar({
        user: this.user,
        type: 'inventory_item_collected',
        source: 'qr',
        node_id: String(et.id),
        payload: { item_id: et.physical_item_id, label: et.physical_item_label || '', quantity: 1, grant_id: `qr-nodo:${et.id}`, inventory_action: 'collected' },
      })
    }
    await this.cola.encolar({
      user: this.user,
      type: 'node_completed',
      source: 'offline_queue',
      node_id: String(et.id),
      payload: {
        code: et.qr_payload || 'OK',
        manual: false,
        local_progress: true,
        level_before: this.nivel,
        level_after: this.nivel + 1,
        time_spent_ms: 20_000 + Math.floor(this.rnd() * 90_000),
        penalty_ms: 0,
        evidence: { v: 1, via: et.qr_payload ? 'qr' : 'juego', abierto_ms: Date.now() - 60_000 },
      },
    })
    this.nivel += 1
  }

  async posiciones() {
    await this.cola.encolar({
      user: this.user,
      type: 'position_track',
      source: 'offline_queue',
      payload: { samples: [{ t: Date.now(), lat: ETAPAS[Math.min(this.nivel, ETAPAS.length - 1)].lat, lon: ETAPAS[Math.min(this.nivel, ETAPAS.length - 1)].lon, acc: 9, src: 'real' }], sample_count: 1 },
    })
  }

  matar() {
    // Un móvil que se cierra con una subida en vuelo: lo que estaba subiendo queda como `syncing` en IndexedDB.
    const viejo = this.e
    this.cargar(viejo)
  }
}

async function jugar(m, rondas) {
  for (let r = 0; r < rondas; r++) {
    const x = m.rnd()
    if (x < 0.30) await m.completarSiguiente()
    else if (x < 0.45) await m.posiciones()
    else if (x < 0.60) m.red = !m.red
    else if (x < 0.85) {
      m.pasarTiempo(5_000 + Math.floor(m.rnd() * 70_000))
      await m.cola.subir(m.user).catch(() => undefined)
    } else if (x < 0.93) {
      // Cierra la app con una subida a medias.
      const subida = m.cola.subir(m.user).catch(() => undefined)
      await new Promise((r2) => setImmediate(r2))
      m.matar()
      await subida
    } else m.pasarTiempo(60_000)
    await new Promise((r2) => setTimeout(r2, Math.floor(m.rnd() * 15)))
  }
  // Se acaba la ruta: en casa, con red buena.
  while (m.nivel < ETAPAS.length) await m.completarSiguiente()
  m.red = true
  m.pierdeRespuesta = 0
  m.cuelga502 = 0
}

async function vaciar(m) {
  for (let i = 0; i < 40; i++) {
    m.pasarTiempo(70_000)
    await m.cola.subir(m.user).catch(() => undefined)
    if ((await m.cola.contarPendientes(m.user)) === 0) return i
    await new Promise((r) => setTimeout(r, 1500)) // el límite del servidor (12/min) corre en tiempo real
  }
  return -1
}

async function main() {
  const t0 = Date.now()
  const moviles = JUGADORES.map((u, i) => new Movil(u, azar(Number(SEMILLA) * 1000 + i)))
  // La pantalla de entrada: sin la sesión abierta el servidor no conoce al jugador.
  await Promise.all(
    moviles.map(async (m) => {
      await fetch(`${BASE}/api/game/${m.user}`, { headers: { Cookie: `${plan.cookie}=${plan.tokens[m.user]}`, Origin: BASE } })
    })
  )
  await Promise.all(moviles.map((m) => jugar(m, 60)))
  const vueltas = await Promise.all(moviles.map((m) => vaciar(m)))
  const salida = []
  for (const [i, m] of moviles.entries()) {
    const r = await fetch(`${BASE}/api/game/${m.user}`, { headers: { Cookie: `${plan.cookie}=${plan.tokens[m.user]}`, Origin: BASE } })
    const j = await r.json()
    salida.push({
      user: m.user,
      nivelServidor: j.level,
      terminado: Boolean(j.finished),
      vueltasParaVaciar: vueltas[i],
      enCola: await m.cola.contarPendientes(m.user),
      atascados: (await m.pack.getQueuedOfflineEvents(m.user)).map((x) => `${x.type}:${x.status}:${x.last_error || ''}`),
      rechazos: (await m.pack.listarRechazosDefinitivos(m.user)).map((x) => x.motivo || x),
      quinientos: m.quinientos,
      peticionesDeSync: m.peticionesDeSync,
    })
  }
  process.stdout.write(JSON.stringify({ segundos: Math.round((Date.now() - t0) / 1000), jugadores: salida }, null, 1))
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
