// 28/12/2026: lo que quedó sin bajar se sigue bajando solo (offline/usePreparacion.ts `seguirBajando`).
// Lo comprueba tests/test_seguir_sola_28_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const pausa = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  const out = {}
  try {
    const mundo = (nav = {}) => {
      const e = crearEntorno()
      Object.assign(e.sandbox.navigator, { onLine: true }, nav)
      return { nav: e.sandbox.navigator, seguir: e.cargar('src/player/offline/usePreparacion.ts').seguirBajando }
    }
    // Esperando la salida: insiste más allá de las esperas previstas, y se para en cuanto lo tiene todo.
    {
      let n = 0
      await mundo().seguir({ siempre: true, cancelado: () => n >= 5, ronda: async () => void n++, esperasMs: [1, 1], arranqueMs: 1 })
      out.siempre = n
    }
    // Ya jugando: sólo un rato.
    {
      let n = 0
      await mundo().seguir({ siempre: false, cancelado: () => false, ronda: async () => void n++, esperasMs: [1, 1, 1], arranqueMs: 1 })
      out.unRato = n
    }
    // Sin red, o con datos móviles, no empieza ninguna ronda; al irse la condición, sí.
    for (const [clave, malo, bueno] of [
      ['sinRed', { onLine: false }, { onLine: true }],
      ['conDatos', { connection: { type: 'cellular' } }, { connection: { type: 'wifi' } }],
    ]) {
      const m = mundo(malo)
      let n = 0
      let fin = false
      const p = m.seguir({ siempre: true, cancelado: () => fin || n >= 1, ronda: async () => void n++, esperasMs: [1], arranqueMs: 1 })
      await pausa(300)
      const antes = n
      Object.assign(m.nav, bueno)
      await Promise.race([p, pausa(12000)])
      fin = true
      out[clave] = [antes, n]
    }
    // 30/12: ¿ya se puede jugar? Con la hora pasada, en el acto (si no, el velo de la carga se soltaba con el mapa sin hacer).
    {
      const e = crearEntorno()
      e.conReact = true
      const { salidaDada } = e.cargar('src/player/components/MissionLockScreen.tsx')
      const en = (min) => new Date(Date.now() + min * 60000).toISOString()
      const clave = { s: '00', h: 'ab'.repeat(32), i: 1 }
      out.salida = { sinHora: salidaDada('', null), pasada: salidaDada(en(-5), null), futura: salidaDada(en(5), clave) }
      e.local.setItem('saga:reloj-del-servidor', JSON.stringify({ serverTimeMs: Date.now() + 10 * 60000, recibidoEnMs: Date.now() }))
      out.salida.segunElServidor = salidaDada(en(5), null)
      e.cargar('src/player/offline/salidaLocal.ts').marcarSalidaLocal(clave)
      out.salida.conCodigo = salidaDada(en(60), clave)
    }
  } catch (e) {
    out.__error = String((e && e.stack) || e)
  }
  process.stdout.write(JSON.stringify(out))
  process.exit(0)
})()
