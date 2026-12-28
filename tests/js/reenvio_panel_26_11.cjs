// 26/11: el panel reenvía sus últimas acciones si el servidor cambia. Carga accionesDeJugador.ts real con un `fetch`
// falso: un servidor idempotente por `op_id` al que se le puede «perder» lo último (la copia tras un cambio de servidor).
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const SRC = path.join(RAIZ, 'frontend', 'src')
const { crearCargador } = require('./cargarTs.cjs')

const externo = (spec) => {
  if (spec === 'react') return { useSyncExternalStore: () => [] }
  throw new Error('módulo no resuelto: ' + spec)
}

function almacen() {
  const d = new Map()
  return { getItem: (k) => (d.has(k) ? d.get(k) : null), setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k) }
}

const json = (status, cuerpo) => ({ ok: status >= 200 && status < 300, status, json: async () => cuerpo, text: async () => JSON.stringify(cuerpo) })

function montar() {
  const servidor = { aplicadas: new Map(), niveles: {}, plan: [] }
  const llamadas = []
  const fetchFalso = async (url, init) => {
    const cuerpo = JSON.parse(init.body)
    llamadas.push({ url, cuerpo })
    if (servidor.plan.shift() === 'red') throw new TypeError('Failed to fetch')
    const quien = cuerpo.profile_id || (cuerpo.jugadores || [])[0] || 'todos'
    const clave = quien + '|' + cuerpo.op_id
    if (servidor.aplicadas.has(clave)) return json(200, { ...servidor.aplicadas.get(clave), repetida: true })
    if (cuerpo.reenvio === true && typeof cuerpo.nivel_antes === 'number' && (servidor.niveles[quien] || 0) !== cuerpo.nivel_antes) {
      return json(409, { detail: 'stale' })
    }
    if (cuerpo.action === 'level_next') servidor.niveles[quien] = (servidor.niveles[quien] || 0) + 1
    const resultado = { status: 'ok', level: servidor.niveles[quien] || 0 }
    servidor.aplicadas.set(clave, resultado)
    return json(200, resultado)
  }
  const ctx = {
    fetch: fetchFalso,
    localStorage: almacen(),
    navigator: { onLine: true },
    AbortController,
    setTimeout,
    clearTimeout,
    window: { dispatchEvent() {}, addEventListener() {} },
    document: { visibilityState: 'visible', addEventListener() {} },
    crypto: { randomUUID: () => 'aaaaaaaa-bbbb-cccc-dddd-' + Math.random().toString(16).slice(2, 14) },
  }
  ctx.globalThis = ctx
  const mod = crearCargador({ console, ...ctx }, { externo })(path.join(SRC, 'admin', 'lib', 'accionesDeJugador.ts'))
  mod.entorno.esperar = async () => {}
  mod.entorno.tiempoEsperaMs = 40
  const eventos = []
  const avisos = []
  mod.suscribirOperaciones((e) => eventos.push(e.tipo))
  mod.suscribirReenvio((r) => avisos.push(r))
  return { mod, ctx, servidor, llamadas, eventos, avisos }
}

const nodo = (nivel) => ({ tipo: 'perfil', profileId: 'ANA', accion: 'level_next', cuerpo: { profile_id: 'ANA', action: 'level_next', nivel_antes: nivel }, etiqueta: 'un nodo adelante' })
const tiempo = () => ({ tipo: 'tiempo', profileId: 'ANA', accion: 'ajuste_de_tiempo', cuerpo: { profile_id: 'ANA', segundos: 60 }, etiqueta: 'sumar 1 min' })
const estrellas = () => ({ tipo: 'estrellas', profileId: 'ANA', accion: 'estrellas', cuerpo: { jugadores: ['ANA'], cantidad: 2 }, etiqueta: 'dar 2 estrellas' })
const olvidar = (s, op) => s.servidor.aplicadas.delete('ANA|' + op.opId)
const salida = {}

;(async () => {
  // 1. La primera vez sólo se apunta el servidor; el mismo no reenvía nada; otro distinto reenvía lo confirmado.
  {
    const s = montar()
    const primeraVez = s.mod.servidorVisto('srv-a')
    const mismo = s.mod.servidorVisto('srv-a')
    s.servidor.niveles.ANA = 1
    await s.mod.lanzarOperacion(nodo(1))
    await s.mod.lanzarOperacion(tiempo())
    await s.mod.lanzarOperacion(estrellas())
    const confirmadas = s.mod.operacionesConfirmadas()
    // Cambio de servidor: la copia no tiene el «+1 nodo» y el jugador sigue en el nodo de antes.
    olvidar(s, confirmadas[0])
    s.servidor.niveles.ANA = 1
    const antes = s.llamadas.length
    const resumen = await s.mod.servidorVisto('srv-b')
    const reenvios = s.llamadas.slice(antes)
    salida.cambio = {
      primeraVez,
      mismo,
      confirmadas: confirmadas.length,
      resumen,
      peticiones: reenvios.length,
      todasConReenvio: reenvios.every((c) => c.cuerpo.reenvio === true),
      mismosOpId: reenvios.every((c, i) => c.cuerpo.op_id === confirmadas[i].opId),
      nivelFinal: s.servidor.niveles.ANA,
      avisos: s.avisos.length,
    }
  }

  // 2. Lo que ya no cuadra (el jugador ya va más allá) se olvida sin ruido; lo que no llega (sin red) pasa a la cola.
  {
    const s = montar()
    s.mod.servidorVisto('srv-a')
    await s.mod.lanzarOperacion(nodo(0))
    await s.mod.lanzarOperacion(tiempo())
    const confirmadas = s.mod.operacionesConfirmadas()
    confirmadas.forEach((op) => olvidar(s, op))
    s.servidor.niveles.ANA = 3
    s.servidor.plan = ['ok', 'red']
    s.eventos.length = 0
    const resumen = await s.mod.servidorVisto('srv-b')
    salida.rechazo = {
      resumen,
      confirmadasDespues: s.mod.operacionesConfirmadas().length,
      cola: s.mod.operacionesPendientes().length,
      eventosDeOperacion: s.eventos.slice(),
    }
  }

  // 3. Sólo lo reciente: como mucho 30 y de los últimos 10 min.
  {
    const s = montar()
    for (let i = 0; i < 40; i += 1) await s.mod.lanzarOperacion(tiempo())
    const tras40 = s.mod.operacionesConfirmadas().length
    const ahora = Date.now()
    s.mod.entorno.ahora = () => ahora + 11 * 60_000
    salida.limites = { tras40, traslosDiezMinutos: s.mod.operacionesConfirmadas().length }
  }

  // 4. 28/12: «+1 nodo» pulsado sin cobertura. Si al volver la red el jugador ya pasó ese nodo jugando, no se le salta otro;
  // si sigue en él, se aplica, y dos pulsaciones seguidas suben dos.
  {
    const yaPaso = montar()
    yaPaso.ctx.navigator.onLine = false
    await yaPaso.mod.lanzarOperacion(nodo(2))
    yaPaso.servidor.niveles.ANA = 3
    yaPaso.ctx.navigator.onLine = true
    await yaPaso.mod.procesarCola()
    const sigue = montar()
    sigue.ctx.navigator.onLine = false
    await sigue.mod.lanzarOperacion(nodo(2))
    await sigue.mod.lanzarOperacion(nodo(3))
    sigue.servidor.niveles.ANA = 2
    sigue.ctx.navigator.onLine = true
    await sigue.mod.procesarCola()
    salida.sinCobertura = {
      yaPaso: yaPaso.servidor.niveles.ANA,
      sigue: sigue.servidor.niveles.ANA,
      pendientes: yaPaso.mod.operacionesPendientes().length + sigue.mod.operacionesPendientes().length,
    }
  }

  console.log(JSON.stringify(salida))
  process.exit(0)
})().catch((e) => { console.error(e); process.exit(1) })
