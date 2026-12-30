// 29/12/2026: los personajes se leen ya en la pantalla de carga (avatares3d/adelantar.ts) y por una sola cola
// (mixamo/colaDePersonajes.ts). Lo comprueba tests/test_adelantar_29_12.py.
'use strict'
const path = require('path')
const vm = require('vm')
const { crearCargador, transpilar, SRC } = require('./cargarTs.cjs')

const HORA = 3600_000
const tic = () => new Promise((ok) => setTimeout(ok, 0))

/** La cola de verdad, con un cargador y un cuerpo de mentira que apuntan cuándo se les llama. */
function mundo() {
  const cargar = crearCargador({ console, window: { setTimeout: (f) => setTimeout(f, 0) } })
  const cargados = new Set()
  const fallos = new Set()
  const vistos = { aLaVez: 0, maximo: 0, leidos: [], mallas: 0, olvidos: 0 }
  const falsos = {
    './cargador': {
      cargarPersonaje: async (mx) => {
        vistos.leidos.push(mx)
        vistos.aLaVez += 1
        vistos.maximo = Math.max(vistos.maximo, vistos.aLaVez)
        await tic()
        vistos.aLaVez -= 1
        if (fallos.has(mx)) throw new Error('no está en el móvil')
        cargados.add(mx)
      },
      personajeCargado: (mx) => cargados.has(mx),
      olvidarFallos: () => (vistos.olvidos += 1),
    },
    './avatar': {
      simplificadorListo: Promise.resolve(),
      prepararCuerpoParaElMapa: (mx, n) => {
        vistos.mallas += 1
        return Math.max(0, 3 - n - 1)
      },
    },
  }
  return { cargar, falsos, cargados, fallos, vistos }
}

/** Carga la cola con sus dos vecinos sustituidos: los de verdad necesitan three y WebAssembly. */
function cola(m) {
  const fichero = path.join(SRC, 'player/avatares3d/mixamo/colaDePersonajes.ts')
  const mod = { exports: {} }
  vm.runInContext('(function (module, exports, require) {' + transpilar(fichero) + '\n})', m.cargar.contexto)(mod, mod.exports, (spec) =>
    spec in m.falsos ? m.falsos[spec] : m.cargar('src/player/avatares3d/mixamo/' + spec.replace('./', '') + '.ts')
  )
  return mod.exports
}

async function laCola() {
  const m = mundo()
  const c = cola(m)
  const ids = ['Ch01', 'Ch02', 'Ch08', 'Ch21', 'Ch22', 'Ch23', 'Ch26']
  const todos = ids.map((id) => c.leerPersonaje(id))
  const mismo = c.leerPersonaje('Ch01') === todos[0]
  await tic()
  await tic()
  // Leído, pero con mallas por preparar: aún no se puede montar sin tirón.
  const aMedias = ids.filter((id) => m.cargados.has(id) && !c.personajePreparado(id)).length
  await Promise.all(todos)
  const r = { mismo, aMedias, maximo: m.vistos.maximo, leidos: [...m.vistos.leidos], mallas: m.vistos.mallas, listos: ids.filter((id) => c.personajePreparado(id)).length }
  // Uno falla: los demás siguen, y se olvida para que el mapa lo pueda volver a intentar.
  m.fallos.add('Ch28')
  await c.adelantarPersonajes(['Ch28', 'Ch31', 'nadie', null])
  r.conFallo = [c.personajePreparado('Ch28'), c.personajePreparado('Ch31'), m.vistos.olvidos, m.vistos.leidos.includes('nadie')]
  m.fallos.clear()
  await c.leerPersonaje('Ch28')
  r.alRepetir = c.personajePreparado('Ch28')
  return r
}

async function alAbrir() {
  const probar = async (guardar, { version = '1.0.0', pasan = 0, falla = false } = {}) => {
    const d = new Map()
    let ahora = 1_800_000_000_000
    const ctx = {
      console,
      localStorage: { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)) },
      Date: { now: () => ahora },
      __SAGA_VERSION__: '1.0.0',
    }
    guardar(crearCargador({ ...ctx })('src/player/avatares3d/adelantar.ts'), d)
    ahora += pasan
    // La app se ha vuelto a abrir: módulo nuevo, quizá de otra versión.
    const otra = crearCargador({ ...ctx, __SAGA_VERSION__: version })('src/player/avatares3d/adelantar.ts')
    const pedido = []
    await otra.adelantarElMapa(
      async () => {
        pedido.push('mapa')
        if (falla) throw new Error('sin la pieza')
      },
      async () => ({ adelantarPersonajes: async (ids) => pedido.push(...ids) })
    )
    return pedido
  }
  const guardar = (m) => m.recordarPersonajes(['Ch22', 'Ch01', 'Ch22'])
  return {
    reciente: await probar(guardar, { pasan: 2 * HORA }),
    otroDia: await probar(guardar, { pasan: 13 * HORA }),
    otraVersion: await probar(guardar, { version: '1.0.1' }),
    primeraVez: await probar(() => undefined),
    roto: await probar((_, d) => d.set('saga:personajes-del-mapa', '{"ids":')),
    sinLaPieza: await probar(guardar, { falla: true }),
  }
}

;(async () => {
  process.stdout.write(JSON.stringify({ cola: await laCola(), alAbrir: await alAbrir() }))
  process.exit(0)
})().catch((e) => {
  process.stderr.write(String((e && e.stack) || e))
  process.exit(1)
})
