// 06/12/2026 (datos por acción): pulsar varias veces lo mismo no puede pedir lo mismo varias veces.
// Lo comprueba tests/test_datos_por_accion.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const json = (cuerpo, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } })
const espera = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  const out = {}

  // 1. unaALaVez: en vuelo se comparte, fresco no se repite, y el fallo también se recuerda.
  {
    const e = crearEntorno()
    const { unaALaVez, olvidarUnaALaVez } = e.cargar('src/player/offline/unaALaVez.ts')
    let reloj = 1000
    const ahora = () => reloj
    let llamadas = 0
    const hacer = async () => {
      llamadas++
      await espera(20)
      return llamadas
    }
    const a = await Promise.all(Array.from({ length: 10 }, () => unaALaVez('x', hacer, 5000, ahora)))
    const tras = await unaALaVez('x', hacer, 5000, ahora)
    reloj += 6000
    const caducada = await unaALaVez('x', hacer, 5000, ahora)
    olvidarUnaALaVez('x')
    const olvidada = await unaALaVez('x', hacer, 5000, ahora)
    let fallos = 0
    const falla = async () => {
      fallos++
      throw new Error('sin red')
    }
    const resultados = []
    for (let i = 0; i < 4; i++) resultados.push(await unaALaVez('f', falla, 5000, ahora).then(() => 'ok', () => 'fallo'))
    out.unaALaVez = { iguales: new Set(a).size, tras, caducada, olvidada, llamadas, fallos, resultados }
  }

  // 2. Reacciones: ocho pulsaciones seguidas = una petición; pasado el intervalo, otra.
  {
    const e = crearEntorno()
    e.servidor = async (url) => (url.pathname === '/api/reaccion' ? json({ status: 'ok', id: '1' }) : null)
    const api = e.cargar('src/shared/api.ts')
    const r = []
    for (let i = 0; i < 8; i++) r.push((await api.enviarReaccion({ user: 'ANA', mensaje: 'hola' })).status)
    const primeras = e.peticiones.filter((p) => p.ruta === '/api/reaccion').length
    await espera(api.MIN_ENTRE_REACCIONES_MS + 100)
    await api.enviarReaccion({ user: 'ANA', mensaje: 'vamos' })
    out.reacciones = { estados: r, primeras, total: e.peticiones.filter((p) => p.ruta === '/api/reaccion').length }
  }

  // 3. Desbloqueos de la tienda: abrir y cerrar en bucle = una petición; `forzar` (tras comprar) pregunta de verdad.
  {
    const e = crearEntorno()
    e.servidor = async (url) => (url.pathname.startsWith('/api/desbloqueos/') ? json({ status: 'ok' }) : null)
    const t = e.cargar('src/player/avatares3d/mixamo/desbloqueosTienda.ts')
    for (let i = 0; i < 6; i++) await t.pedirDesbloqueos('ANA')
    const seguidas = e.peticiones.filter((p) => p.ruta.startsWith('/api/desbloqueos/')).length
    await t.pedirDesbloqueos('ANA', 4000, true)
    out.desbloqueos = { seguidas, conForzar: e.peticiones.filter((p) => p.ruta.startsWith('/api/desbloqueos/')).length }
  }

  // 4. El visor de fotos: miniatura mientras pasa, grande si se queda.
  {
    const e = crearEntorno()
    const v = e.cargar('src/player/components/fotoDelVisor.ts')
    const foto = { image_url: '/api/field-proofs/a/image', thumbnail_url: '/api/field-proofs/a/thumb' }
    out.visor = {
      pasa: v.urlDeLaFoto(foto, false),
      seQueda: v.urlDeLaFoto(foto, true),
      sinMiniatura: v.urlDeLaFoto({ image_url: '/g' }, false),
      pendiente: v.urlDeLaFoto({ image_url: 'data:image/jpeg;base64,AAAA', thumbnail_url: '/t' }, false),
      espera: v.ESPERA_DE_LA_GRANDE_MS,
    }
  }

  process.stdout.write(JSON.stringify(out))
})().catch((err) => {
  process.stderr.write(String((err && err.stack) || err))
  process.exit(1)
})
