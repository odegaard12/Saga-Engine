// 05/12/2026: al entrar en un móvil sin cookie de jugador (sin PIN, la deja /api/game), `/api/personaje` salía antes
// que la partida y daba 403: quien ya había elegido personaje volvía a ver «Elige tu personaje». Ahora reintenta UNA
// vez en cuanto llega la partida. Lo comprueba tests/test_sesion_personaje_05_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const json = (cuerpo, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } })

async function escenario(conPartida) {
  const e = crearEntorno()
  let conSesion = false
  e.servidor = async (url) => {
    if (url.pathname.startsWith('/api/game/')) {
      conSesion = true
      return json({ user: 'ANA', stages: [], level: 0 })
    }
    if (url.pathname.startsWith('/api/personaje/')) {
      return conSesion
        ? json({ status: 'ok', character_chosen: true, avatar: { character: 'iria' } })
        : json({ detail: 'player session required' }, 403)
    }
    return null
  }
  const api = e.cargar('src/shared/api.ts')
  const estado = api.fetchEstadoPersonaje('ANA', 8000).then(
    (d) => ({ ok: true, elegido: d.character_chosen }),
    (err) => ({ ok: false, error: String(err && err.message) })
  )
  if (conPartida) await api.fetchPlayerGame('ANA')
  const r = await estado
  return { ...r, peticiones: e.peticiones.filter((p) => p.ruta.startsWith('/api/personaje/')).length }
}

;(async () => {
  const out = { conPartida: await escenario(true), sinPartida: await escenario(false) }
  process.stdout.write(JSON.stringify(out))
})().catch((err) => {
  process.stderr.write(String((err && err.stack) || err))
  process.exit(1)
})
