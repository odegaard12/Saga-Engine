// 03/12 (acciones críticas con cobertura mínima): la cola del panel con las acciones de misión (quitar la clave, dar la
// salida) y una ráfaga de acciones con una red 2G que pierde peticiones y respuestas. Servidor falso con la idempotencia de
// verdad (aplica UNA vez por op_id). Comprobaciones en tests/test_criticos_js_03_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const SRC = path.join(RAIZ, 'frontend', 'src')
const { crearCargador } = require('./cargarTs.cjs')

const REACT = {
  useSyncExternalStore: () => [],
  useEffect: () => undefined,
  useState: (i) => [typeof i === 'function' ? i() : i, () => undefined],
}
const externo = (spec) => {
  if (spec === 'react') return REACT
  if (spec === 'react/jsx-runtime') return { jsx: () => null, jsxs: () => null, Fragment: 'f' }
  throw new Error('módulo no resuelto: ' + spec)
}

function almacen(d = new Map()) {
  return { getItem: (k) => (d.has(k) ? d.get(k) : null), setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k), _d: d }
}

const json = (status, cuerpo) => ({ ok: status >= 200 && status < 300, status, json: async () => cuerpo, text: async () => JSON.stringify(cuerpo) })

/** Servidor falso: `servidor` se comparte entre «recargas» de la página. `paso()` decide qué pasa con cada petición. */
function nuevoServidor() {
  return { aplicadas: new Map(), cuentaPorOp: new Map(), niveles: {}, segundos: {}, clave: true, salida: '', llamadas: [] }
}

function montar({ servidor = nuevoServidor(), paso = () => 'ok', onLine = true, guardado = new Map() } = {}) {
  const fetchFalso = async (url, init) => {
    const cuerpo = JSON.parse(init.body)
    servidor.llamadas.push({ url, cuerpo, bytes: Buffer.byteLength(init.body) })
    const p = paso(servidor.llamadas.length)
    if (p === 'red') throw new TypeError('Failed to fetch')
    if (p === 'servidor') return json(502, {})
    let resultado
    let repetida = false
    if (servidor.aplicadas.has(cuerpo.op_id)) {
      resultado = servidor.aplicadas.get(cuerpo.op_id)
      repetida = true
    } else {
      servidor.cuentaPorOp.set(cuerpo.op_id, (servidor.cuentaPorOp.get(cuerpo.op_id) || 0) + 1)
      if (url === '/api/admin/accion-de-mision') {
        if (cuerpo.accion === 'quitar_clave') servidor.clave = false
        if (cuerpo.accion === 'salida') servidor.salida = '2026-12-03T10:00:00+01:00'
        resultado = { status: 'ok', accion: cuerpo.accion, mission_pass_enabled: servidor.clave, mission_pass_from_env: false, mission_launch_at: servidor.salida }
      } else if (url === '/api/admin/jugador/tiempo') {
        servidor.segundos[cuerpo.profile_id] = (servidor.segundos[cuerpo.profile_id] || 0) + cuerpo.segundos
        resultado = { status: 'ok', profile_id: cuerpo.profile_id }
      } else {
        if (cuerpo.action === 'level_next') servidor.niveles[cuerpo.profile_id] = (servidor.niveles[cuerpo.profile_id] || 0) + 1
        resultado = { status: 'ok', profile_id: cuerpo.profile_id, level: servidor.niveles[cuerpo.profile_id] || 0 }
      }
      servidor.aplicadas.set(cuerpo.op_id, resultado)
    }
    if (p === 'perdida') throw new TypeError('Failed to fetch') // se aplicó y la respuesta no llegó
    return json(200, { ...resultado, repetida })
  }
  const ctx = {
    fetch: fetchFalso,
    localStorage: almacen(guardado),
    navigator: { get onLine() { return onLine } },
    AbortController, setTimeout, clearTimeout,
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail } },
    window: { dispatchEvent() {}, addEventListener() {}, confirm: () => true },
    document: { visibilityState: 'visible', addEventListener() {} },
    crypto: { randomUUID: () => 'aaaaaaaa-bbbb-cccc-dddd-' + Math.random().toString(16).slice(2, 14) },
    Buffer,
  }
  ctx.globalThis = ctx
  const cargar = crearCargador({ console, ...ctx }, { externo })
  const mod = cargar(path.join(SRC, 'admin', 'lib', 'accionesDeJugador.ts'))
  mod.entorno.esperar = async () => undefined
  mod.entorno.tiempoEsperaMs = 40
  const eventos = []
  mod.suscribirOperaciones((e) => eventos.push(e.tipo + ':' + e.op.accion + (e.repetida ? ':repetida' : '')))
  return { mod, cargar, ctx, servidor, eventos, guardado, ponerOnLine: (v) => { onLine = v } }
}

const mision = (accion) => ({ tipo: 'mision', profileId: '*mision*', accion, cuerpo: { accion }, etiqueta: accion })
const salida = {}

function aleatorio(semilla) {
  let s = semilla >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

;(async () => {
  // 1. Quitar la clave: UNA petición de ~100 B, sin releer nada, y no se recuerda para reenviar tras un cambio de servidor.
  {
    const s = montar()
    const r = await s.mod.lanzarOperacion(mision('quitar_clave'))
    salida.feliz = {
      estado: r.estado, clave: s.servidor.clave, peticiones: s.servidor.llamadas.length, url: s.servidor.llamadas[0].url,
      bytes: s.servidor.llamadas[0].bytes, conOpId: /^op-/.test(s.servidor.llamadas[0].cuerpo.op_id),
      cola: s.mod.operacionesPendientes().length, eventos: s.eventos, confirmadas: s.mod.operacionesConfirmadas().length,
    }
  }

  // 2. La respuesta se pierde a mitad: el reintento lleva el MISMO op_id y el servidor no repite.
  {
    const s = montar({ paso: (n) => (n === 1 ? 'perdida' : 'ok') })
    const r = await s.mod.lanzarOperacion(mision('salida'))
    salida.perdida = {
      estado: r.estado, repetida: r.repetida, peticiones: s.servidor.llamadas.length,
      ids: new Set(s.servidor.llamadas.map((l) => l.cuerpo.op_id)).size, aplicaciones: [...s.servidor.cuentaPorOp.values()],
    }
  }

  // 3. Sin red: queda «sin red, se reintentará» sin gastar peticiones; vuelve la red y sale UNA vez.
  {
    const s = montar({ onLine: false })
    const r = await s.mod.lanzarOperacion(mision('quitar_clave'))
    const antes = { estado: r.estado, motivo: r.motivo, peticiones: s.servidor.llamadas.length, cola: s.mod.operacionesPendientes().length }
    s.ponerOnLine(true)
    await s.mod.procesarCola()
    salida.sinRed = { antes, despues: { peticiones: s.servidor.llamadas.length, clave: s.servidor.clave, cola: s.mod.operacionesPendientes().length, eventos: s.eventos } }
  }

  // 4. Se cierra el panel sin red y se reabre: la cola guardada sale sola, una vez.
  {
    const servidor = nuevoServidor()
    const guardado = new Map()
    const a = montar({ servidor, guardado, onLine: false })
    await a.mod.lanzarOperacion(mision('quitar_clave'))
    const b = montar({ servidor, guardado, onLine: true })
    b.mod.recargarColaGuardada()
    await b.mod.procesarCola()
    salida.recarga = { peticiones: servidor.llamadas.length, clave: servidor.clave, cola: b.mod.operacionesPendientes().length }
  }

  // 5. Ráfaga con 2G que pierde: 10 % de peticiones que no llegan, 10 % que llegan y pierden la respuesta, 5 % de 502.
  //    40 acciones de todo tipo, a veces con la red caída; al final cada una aplicada EXACTAMENTE una vez y la cola vacía.
  {
    const rnd = aleatorio(20261203)
    const s = montar({ paso: () => { const x = rnd(); return x < 0.1 ? 'red' : x < 0.2 ? 'perdida' : x < 0.25 ? 'servidor' : 'ok' } })
    let avances = 0
    let segundos = 0
    for (let i = 0; i < 40; i++) {
      s.ponerOnLine(rnd() > 0.15)
      const tipo = i % 4
      if (tipo === 0) { avances++; await s.mod.lanzarOperacion({ tipo: 'perfil', profileId: 'ANA', accion: 'level_next', cuerpo: { profile_id: 'ANA', action: 'level_next' }, etiqueta: '+1 nodo' }) }
      else if (tipo === 1) { segundos += 30; await s.mod.lanzarOperacion({ tipo: 'tiempo', profileId: 'ANA', accion: 'ajuste_de_tiempo', cuerpo: { profile_id: 'ANA', segundos: 30 }, etiqueta: '+30 s' }) }
      else if (tipo === 2) await s.mod.lanzarOperacion({ tipo: 'visto', profileId: 'BETO', accion: 'visto', cuerpo: { user: 'BETO', hora_ms: i }, etiqueta: 'visto' })
      else await s.mod.lanzarOperacion(mision(i % 8 === 3 ? 'quitar_clave' : 'salida'))
    }
    s.ponerOnLine(true)
    for (let vuelta = 0; vuelta < 200 && s.mod.operacionesPendientes().length; vuelta++) await s.mod.procesarCola()
    const cuentas = [...s.servidor.cuentaPorOp.values()]
    salida.rafaga = {
      acciones: 40, aplicadas: cuentas.length, duplicadas: cuentas.filter((c) => c > 1).length, cola: s.mod.operacionesPendientes().length,
      nivel: s.servidor.niveles.ANA, avances, segundos: s.servidor.segundos.ANA, segundosPedidos: segundos,
      peticiones: s.servidor.llamadas.length, maxBytes: Math.max(...s.servidor.llamadas.map((l) => l.bytes)),
    }
  }

  // 6. Lo que enseña el botón (AccionesDeMision.tsx): la puerta y los tres estados (enviado, confirmado, sin red).
  {
    const s = montar()
    const A = s.cargar(path.join(SRC, 'admin', 'components', 'AccionesDeMision.tsx'))
    const op = { tipo: 'mision', accion: 'quitar_clave' }
    salida.boton = {
      puerta: A.leerPuerta('2|2026-12-03T10:00:00+01:00'), vacia: A.leerPuerta(undefined), de: A.puertaDe(true, false, 'x'),
      etiqueta: A.ETIQUETA_DE_MISION.quitar_clave,
      enviando: A.textoDeEstado({ tipo: 'enviando', op }).fase,
      sinRed: A.textoDeEstado({ tipo: 'pendiente', op, motivo: 'sin_red' }).texto,
      confirmado: A.textoDeEstado({ tipo: 'hecha', op, data: { mission_pass_from_env: true }, repetida: false }).texto,
      rechazada: A.textoDeEstado({ tipo: 'rechazada', op, error: 'x' }).fase,
    }
  }

  // La cola deja relojes puestos (reintentos): se sale sin esperarlos.
  process.stdout.write(JSON.stringify(salida), () => process.exit(0))
})().catch((e) => {
  process.stderr.write(String(e && e.stack || e))
  process.exit(1)
})
