// 09/12: la barra de descarga que se queda parada. Imprime un JSON que comprueba tests/test_carga_atascada_09_12.py.
//
// Cubre las tres capas: la petición (cuerpo que se para), el motor (parte que no avanza) y la carga entera (entra sola
// con lo imprescindible y sigue de fondo). Los tiempos se encogen (decenas de ms) con los parámetros de prueba.
'use strict'

const { crearEntorno } = require('./entorno_navegador.cjs')
const { ServidorFalso } = require('./servidor_falso.cjs')

const pausa = (ms) => new Promise((r) => setTimeout(r, ms))
const clonar = (x) => JSON.parse(JSON.stringify(x))

/** Una respuesta con cabeceras buenas y un cuerpo que, como el del iPhone con mala cobertura, se queda parado. */
function respuestaParada(init, { trozosAntes = 1, tipo = 'application/javascript' } = {}) {
  let enviados = 0
  let cuerpo
  const flujo = new ReadableStream({
    start(c) {
      cuerpo = c
      if (init && init.signal) init.signal.addEventListener('abort', () => { try { c.error(new Error('AbortError')) } catch {} }, { once: true })
    },
    pull(c) {
      if (enviados < trozosAntes) {
        enviados += 1
        c.enqueue(new Uint8Array([1, 2, 3, 4]))
        return undefined
      }
      return new Promise(() => {}) // nunca más
    },
  })
  void cuerpo
  return new Response(flujo, { status: 200, headers: { 'content-type': tipo } })
}

/** Un cuerpo que llega despacio pero llega (trozos cada `cadaMs`). */
function respuestaGoteando(trozos, cadaMs) {
  let n = 0
  const flujo = new ReadableStream({
    async pull(c) {
      if (n >= trozos) return c.close()
      await pausa(cadaMs)
      n += 1
      c.enqueue(new Uint8Array(100))
    },
  })
  return new Response(flujo, { status: 200, headers: { 'content-type': 'application/javascript' } })
}

async function peticion() {
  const e = crearEntorno()
  const pet = e.cargar('src/player/offline/peticiones.ts')
  const res = {}

  // 1. Cuerpo parado: antes `cache.put(respuesta)` esperaba sin fin; ahora se corta al pasar el paron.
  e.servidor = (url, init) => respuestaParada(init)
  let t0 = Date.now()
  try {
    const r = await pet.fetchConLimite('/assets/x.js', {}, 1000, 80)
    res.cabeceras = r.ok
    await r.arrayBuffer()
    res.cuerpoParado = { corto: false }
  } catch (error) {
    res.cuerpoParado = { corto: true, ms: Date.now() - t0, mensaje: String(error && error.message) }
  }

  // 2. El mismo cuerpo llegando despacio (trozos más seguidos que el paron): se baja entero.
  e.servidor = () => respuestaGoteando(6, 25)
  t0 = Date.now()
  const lenta = await pet.fetchConLimite('/assets/x.js', {}, 1000, 80)
  const bytes = (await lenta.arrayBuffer()).byteLength
  res.cuerpoLento = { bytes, ms: Date.now() - t0 }

  // 3. Sin cuerpo (204) y errores de estado pasan igual que antes.
  e.servidor = () => new Response(null, { status: 204 })
  const vacia = await pet.fetchConLimite('/x', {}, 1000, 80)
  res.sinCuerpo = { status: vacia.status }
  e.servidor = () => new Response('no', { status: 502, headers: { 'content-type': 'text/plain' } })
  const mala = await pet.fetchConLimite('/x', {}, 1000, 80)
  res.estado502 = { ok: mala.ok, texto: await mala.text() }

  // 4. Se puede clonar (lo que hace pwaShell antes de `cache.put`) y la copia también lee.
  e.servidor = () => new Response('hola', { status: 200, headers: { 'content-type': 'text/plain' } })
  const original = await pet.fetchConLimite('/x', {}, 1000, 80)
  const copia = original.clone()
  res.clon = { a: await original.text(), b: await copia.text() }

  // 5. Quien llama puede abortar también tras las cabeceras (la pantalla se va).
  const externa = new AbortController()
  e.servidor = (url, init) => respuestaParada(init)
  const larga = await pet.fetchConLimite('/x', { signal: externa.signal }, 1000, 5000)
  const leyendo = larga.arrayBuffer().then(() => 'leyo', () => 'abortada')
  await pausa(30)
  externa.abort()
  res.abortarDespuesDeCabeceras = await Promise.race([leyendo, pausa(500).then(() => 'colgada')])

  // 6. El latido sube con cada trozo.
  e.servidor = () => respuestaGoteando(3, 20)
  const antes = pet.ultimoLatidoDeRed()
  await pausa(5)
  const g = await pet.fetchConLimite('/x', {}, 1000, 80)
  await g.arrayBuffer()
  res.latido = pet.ultimoLatidoDeRed() > antes

  // 7. La espera entre reintentos acaba antes si vuelve la red (o se cancela).
  t0 = Date.now()
  const espera = pet.esperarOReanudar(2000, () => false, 10)
  setTimeout(() => e.sandbox.dispatchEvent && e.sandbox.dispatchEvent({ type: 'online' }), 20)
  const venceTope = await Promise.race([espera.then(() => 'termino'), pausa(300).then(() => 'sigue')])
  res.esperaSeCancelaPorCancelado = await (async () => {
    let c = false
    setTimeout(() => (c = true), 30)
    const t = Date.now()
    await pet.esperarOReanudar(2000, () => c, 10)
    return Date.now() - t < 500
  })()
  res.esperaOnline = { alVolverLaRed: venceTope }
  return res
}

async function motor() {
  const e = crearEntorno()
  const m = e.cargar('src/player/offline/motorDeCarga.ts')
  const res = {}
  const parte = (id, descargar, comprobar) => ({
    id,
    comprobar: comprobar || (async () => ({ pendiente: true, motivo: 'primera_vez', detalle: '', hecho: 0, total: 10 })),
    descargar,
  })
  const inicial = () => {
    const s = m.cargaInicial()
    for (const id of m.PARTES) s[id] = { ...s[id], estado: 'pendiente', motivo: 'primera_vez', hecho: 0, total: 10 }
    return s
  }
  const estados = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.estado]))

  // 1. Una parte que no responde nunca no bloquea a las demás ni a la salida.
  {
    const vistas = []
    const t0 = Date.now()
    const final = await m.descargarPartes(
      [
        parte('app', () => new Promise(() => {})),
        parte('mision', async (av) => { av({ hecho: 10, total: 10, detalle: 'ok' }); return { ok: true } }),
        parte('mapa', async () => ({ ok: true })),
      ],
      inicial(),
      { paronMs: 120, alCambiar: (s) => vistas.push(clonar(s)) }
    )
    res.colgada = {
      ms: Date.now() - t0,
      estados: estados(final),
      atascada: final.app.atascada === true,
      error: final.app.error,
      algunaFallo: m.algunaFallo(final),
      otrasListas: final.mision.estado === 'listo' && final.mapa.estado === 'listo',
    }
  }

  // 2. Una parte que avanza (aunque despacio) no se da por atascada.
  {
    const t0 = Date.now()
    const final = await m.descargarPartes(
      [
        parte('app', async (av) => {
          for (let i = 1; i <= 10; i += 1) {
            await pausa(150)
            av({ hecho: i, total: 10, detalle: `archivo ${i}` })
          }
          return { ok: true }
        }),
        parte('mision', async () => ({ ok: true })),
        parte('mapa', async () => ({ ok: true })),
      ],
      inicial(),
      { paronMs: 1000 } // 23/12: con 120 ms, un temporizador retrasado por el PC cargado contaba como atasco (en la app son 30 s)
    )
    res.avanzando = { ms: Date.now() - t0, app: final.app.estado, atascada: final.app.atascada === true }
  }

  // 3. Una parte callada pero con datos llegando de la red (`vida`) tampoco; y sin red (`enPausa`) no cuenta el tiempo.
  {
    let vivo = Date.now()
    const ticker = setInterval(() => (vivo = Date.now()), 20)
    const tardona = (ms) => parte('app', async () => { await pausa(ms); return { ok: true } })
    const conVida = await m.descargarPartes([tardona(1500), parte('mision', async () => ({ ok: true })), parte('mapa', async () => ({ ok: true }))], inicial(), { paronMs: 1000, vida: () => vivo })
    clearInterval(ticker)
    const enPausa = await m.descargarPartes([tardona(1500), parte('mision', async () => ({ ok: true })), parte('mapa', async () => ({ ok: true }))], inicial(), { paronMs: 1000, enPausa: () => true })
    res.conVida = { app: conVida.app.estado }
    res.enPausa = { app: enPausa.app.estado }
  }

  // 4. Lo que llega de una parte abandonada ya no cuenta, y no lanza sin recoger.
  {
    let tarde
    const final = await m.descargarPartes(
      [
        parte('app', (av) => new Promise((_, rechazar) => { tarde = { av, rechazar } })),
        parte('mision', async () => ({ ok: true })),
        parte('mapa', async () => ({ ok: true })),
      ],
      inicial(),
      { paronMs: 80 }
    )
    tarde.av({ hecho: 10, total: 10, detalle: 'tarde' })
    tarde.rechazar(new Error('tarde'))
    await pausa(20)
    res.abandonada = { estado: final.app.estado, detalle: final.app.detalle }
  }

  // 5. Reabrir una atascada la deja pendiente, sin marca de atasco y con su reintento.
  {
    const e2 = m.cargaInicial()
    e2.app = { ...e2.app, estado: 'error', atascada: true, error: '' }
    e2.mision = { ...e2.mision, estado: 'listo' }
    const r = m.reabrirFallidas(e2, { ronda: 2, de: 3 })
    res.reabrir = { app: r.app.estado, atascada: r.app.atascada === undefined, marca: r.app.reintento, mision: r.mision.estado }
  }

  // 6. Cuándo se puede entrar sola.
  {
    const base = () => {
      const s = m.cargaInicial()
      s.app = { ...s.app, estado: 'error', hecho: 130, total: 137, esencialListo: true }
      s.mision = { ...s.mision, estado: 'listo' }
      s.mapa = { ...s.mapa, estado: 'error', esencialListo: true, hecho: 5, total: 10 }
      return s
    }
    const con = (cambio) => { const s = base(); cambio(s); return m.puedeEntrarSola(s) }
    res.entrarSola = {
      conLoImprescindible: con(() => {}),
      sinMision: con((s) => (s.mision.estado = 'error')),
      sinRutaDelMapa: con((s) => (s.mapa.esencialListo = false)),
      mapaEnteroSinEsencial: con((s) => { s.mapa.estado = 'listo'; s.mapa.esencialListo = false }),
      appSinSerEsencial: con((s) => (s.app.esencialListo = false)),
      sinEspacio: con((s) => (s.mapa.sinEspacio = true)),
    }
  }
  return res
}

/** Un mundo con una app de 40 archivos (pocos fallos no la hacen «a medias») y el asset `colgado` que se para. */
function mundoConAssetColgado({ cuelgan }) {
  const e = crearEntorno()
  const srv = new ServidorFalso()
  srv.archivos = ['/assets/index-aaa.js', '/assets/index-ccc.css'].concat(Array.from({ length: 38 }, (_, i) => `/assets/trozo${i}-h${i}.js`))
  const veces = {}
  e.servidor = (url, init) => {
    if (url.pathname === '/assets/trozo7-h7.js') {
      veces.n = (veces.n || 0) + 1
      if (veces.n <= cuelgan) return respuestaParada(init)
    }
    return srv.manejar(url, init)
  }
  return { e, srv, veces, carga: e.cargar('src/player/offline/cargaCompleta.ts') }
}

function opcionesDeCarga(extra = {}) {
  const vistas = []
  return {
    vistas,
    opts: {
      modo: 'entrada',
      playerUrl: '/player/TEST',
      alCambiar: (estado, detalle) => vistas.push({ estado: estado ? clonar(estado) : null, detalle }),
      cancelado: () => false,
      entrarIgualmente: () => false,
      payloadEnPantalla: () => null,
      paronMs: 150,
      esperasDeReintentoMs: [10, 20, 30],
      ...extra,
    },
  }
}

async function cargaEntera() {
  const res = {}
  const resumen = (r, t0) => ({
    ms: Date.now() - t0,
    entroSola: r.entroSola === true,
    entroIgualmente: r.entroIgualmente,
    faltan: r.faltan,
    hayPayload: Boolean(r.payload),
    estados: r.partes ? Object.fromEntries(Object.entries(r.partes).map(([k, v]) => [k, v.estado])) : null,
  })

  const completarDeFondo = async (r) => {
    const fin = r.seguir ? await Promise.race([r.seguir, pausa(6000).then(() => 'colgado')]) : null
    return {
      finalApp: fin === 'colgado' ? fin : fin && fin.app ? fin.app.estado : typeof fin,
      sinFaltas: !fin || fin === 'colgado' ? null : Object.values(fin).every((p) => p.estado === 'listo' || p.estado === 'al_dia'),
    }
  }

  // 1. Un recurso se cuelga UNA vez (la conexión se arregla): la parte se abandona, la app ENTRA sola (misión y ruta ya
  // están) y el reintento de fondo lo completa.
  {
    const { carga, veces } = mundoConAssetColgado({ cuelgan: 1 })
    const { opts } = opcionesDeCarga()
    const t0 = Date.now()
    const r = await carga.cargarTodo('TEST', opts)
    const dentro = resumen(r, t0)
    res.cuelgaUnaVez = { ...dentro, ...(await completarDeFondo(r)), peticionesAlColgado: veces.n }
  }

  // 2. Se cuelga SIEMPRE: entra sola igual, y lo de fondo no bloquea ni se repite sin fin (rondas acotadas).
  {
    const { carga, veces } = mundoConAssetColgado({ cuelgan: 1000 })
    const { opts } = opcionesDeCarga()
    const t0 = Date.now()
    const r = await carga.cargarTodo('TEST', opts)
    const dentro = resumen(r, t0)
    const alEntrar = veces.n
    res.cuelgaSiempre = { ...dentro, peticionesAlEntrar: alEntrar, ...(await completarDeFondo(r)), peticionesAlColgado: veces.n }
  }

  // 3. Se cuelga unas cuantas veces y luego se arregla: lo de fondo lo completa solo, tras varias rondas.
  {
    const { carga, veces } = mundoConAssetColgado({ cuelgan: 3 })
    const { opts } = opcionesDeCarga()
    const t0 = Date.now()
    const r = await carga.cargarTodo('TEST', opts)
    res.seArreglaEnSegundoPlano = { ...resumen(r, t0), ...(await completarDeFondo(r)), peticionesAlColgado: veces.n }
  }

  // 4. Si lo imprescindible NO está (el mapa no baja nada de la ruta), no entra sola: espera a «Entrar igualmente».
  {
    const e = crearEntorno()
    const srv = new ServidorFalso()
    srv.loteSinDatos = () => true
    srv.teselaMala = () => true
    e.servidor = (url, init) => srv.manejar(url, init)
    const carga = e.cargar('src/player/offline/cargaCompleta.ts')
    // El jugador pulsa «Entrar igualmente» en cuanto ve el aviso de reintento (y no antes de 1,5 s).
    const inicio = Date.now()
    let vistasRef = []
    const entrar = () =>
      Date.now() - inicio > 1500 && vistasRef.some((v) => v.estado && Object.values(v.estado).some((p) => p.reintento))
    const { opts, vistas } = opcionesDeCarga({ entrarIgualmente: entrar })
    vistasRef = vistas
    const t0 = Date.now()
    const r = await carga.cargarTodo('TEST', opts)
    res.sinLoImprescindible = {
      ...resumen(r, t0),
      seguir: r.seguir === undefined,
      sePusoReintento: vistas.some((v) => v.estado && Object.values(v.estado).some((p) => p.reintento)),
    }
  }

  // 5. Sin atasco ni fallo: nada cambia (no entra «sola», no hay fondo).
  {
    const e = crearEntorno()
    const srv = new ServidorFalso()
    e.servidor = (url, init) => srv.manejar(url, init)
    const carga = e.cargar('src/player/offline/cargaCompleta.ts')
    const { opts } = opcionesDeCarga()
    const t0 = Date.now()
    const r = await carga.cargarTodo('TEST', opts)
    res.todoBien = { ...resumen(r, t0), seguir: r.seguir === undefined }
  }
  return res
}

const ESCENARIOS = { peticion, motor, cargaEntera }
// SOLO=cargaEntera node ...: un escenario suelto (para depurar).
if (process.env.SOLO) for (const k of Object.keys(ESCENARIOS)) if (k !== process.env.SOLO) delete ESCENARIOS[k]

async function main() {
  const salida = {}
  for (const nombre of Object.keys(ESCENARIOS)) {
    try {
      salida[nombre] = await ESCENARIOS[nombre]()
    } catch (error) {
      salida[nombre] = { __error: String((error && error.stack) || error) }
    }
  }
  console.log(JSON.stringify(salida))
}

main().then(() => setTimeout(() => process.exit(0), 10))
