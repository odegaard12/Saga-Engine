// 6/12: limpieza de juegos sin React. Lo comprueba tests/test_juegos_grupo_6_12.py.
// Los nodos viejos de juegos retirados con su alias, los niveles que ofrece el panel y la salida al cerrar la app.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const FRONT = path.join(RAIZ, 'frontend', 'src')
const { crearCargador } = require('./cargarTs.cjs')
const cargar = crearCargador({ console, Math, Number, String, Array, Object, JSON, Date })
const R = cargar(path.join(FRONT, 'player', 'minigames', 'core', 'resolver.ts'))
const N = cargar(path.join(FRONT, 'player', 'minigames', 'core', 'nivel.ts'))
const S = cargar(path.join(FRONT, 'player', 'hooks', 'salidasDeLaApp.ts'))

const out = {}
out.alias = {
  relevo: R.aliasDeJuego('signal_hunt', { game_id: 'team_relay', required_members: 3 }),
  audio: R.aliasDeJuego('audio_challenge', { volume_threshold: 120 }),
  rumbo: R.aliasDeJuego('bearing_hunt', { target_bearing_deg: 270 }),
  faros: R.aliasDeJuego('bearing_hunt', { game_id: 'rumbo_doble', targets: [{ bearing_deg: 10 }] }),
}
out.resuelto = R.resolveMinigame({ type: 'audio_challenge', config: {} })?.config?.game_id ?? null
out.niveles = { mosaico: N.nivelesDe('place_mosaic'), mastermind: N.nivelesDe('mastermind'), balanza: N.nivelesDe('balanza') }
out.salida = {
  corta: S.salidaPendienteQueCuenta({ desde: 1000, motivo: 'salio_app' }, 1000 + S.SALIDA_MINIMA_MS - 1),
  larga: S.salidaPendienteQueCuenta({ desde: 1000, motivo: 'salio_app' }, 1000 + S.SALIDA_MINIMA_MS),
  nada: S.salidaPendienteQueCuenta(null, 99999),
}
process.stdout.write(JSON.stringify(out))
