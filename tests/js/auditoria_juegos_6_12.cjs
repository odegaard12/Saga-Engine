// 6/12/2026: auditoría de minijuegos antes de una partida. Pinta con react-dom/server lo que sale al montar (sin
// efectos). Entrada (SAGA_AUDITORIA_6_12): el nodo «Mapa mudo» proyectado por el servidor y el punto de verdad.
// Lo comprueba tests/test_auditoria_juegos_6_12.py.
'use strict'

const { crearEntorno, FRONT } = require('./entorno_navegador.cjs')

const { createElement } = require(require.resolve('react', { paths: [FRONT] }))
const { renderToStaticMarkup } = require(require.resolve('react-dom/server', { paths: [FRONT] }))
const nada = async () => true

function entorno() {
  const e = crearEntorno()
  e.conReact = true
  return e
}

/** «He llegado» del Mapa mudo con la posición de la app en `pos`: ¿se puede pulsar? */
function mapaMudo(stage, pos) {
  const e = entorno()
  const m = e.cargar('src/player/minigames/families/signalHunt/CheckpointRuntimeScreen.tsx')
  const html = renderToStaticMarkup(
    createElement(m.CheckpointRuntimeScreen, {
      resolved: { family: 'signal_hunt', config: stage.minigame.config },
      stage,
      helperText: '',
      submitting: false,
      onWin: nada,
      appPosition: pos,
      appAccuracy: 8,
    })
  )
  const boton = html.match(/<button[^>]*class="cp-btn"[^>]*>/)
  return { hayBoton: Boolean(boton), habilitado: Boolean(boton) && !/disabled/.test(boton[0]), distancia: html.includes('class="cp-distance"') }
}

/** Contrabando con C ya sin dados: su móvil tiene que poder seguir apuntando dudas (si no, no acaba nunca). */
function dudoEliminado() {
  const e = entorno()
  const g = e.cargar('src/player/minigames/families/grupo/grupo.ts')
  const mesa = [{ id: 'A', nombre: 'A' }, { id: 'B', nombre: 'B' }, { id: 'C', nombre: 'C' }]
  g.guardar('dudo', 'C', 403, { vivos: [2, 2, 0], log: [[3, 4, 0, 2, 2], [2, 5, 1, 2, 2]], ausentes: [], inicioMs: 1, empezado: true })
  const m = e.cargar('src/player/minigames/families/grupo/DudoRuntimeScreen.tsx')
  const html = renderToStaticMarkup(
    createElement(m.DudoRuntimeScreen, {
      resolved: { family: 'circuit_matrix', config: { game_id: 'dudo_contrabando', equipo: 'e', dados: 2, clave: 'k', solo: false, mesa, premio_estrellas: 1, premio_ganador: 1, rondas_max: 10 } },
      stage: { id: 403 },
      user: 'C',
      submitting: false,
      onWin: nada,
    })
  )
  const botones = [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((b) => ({ texto: b[1], deshabilitado: /disabled/.test(b[0]) }))
  return { mesa: html.includes('data-grupo-paso="mesa"'), botones }
}

function main() {
  const salida = {}
  const guarda = (k, f) => {
    try {
      salida[k] = f()
    } catch (error) {
      salida[k] = { __error: String((error && error.stack) || error).slice(0, 800) }
    }
  }
  const entrada = JSON.parse(process.env.SAGA_AUDITORIA_6_12 || '{}')
  if (entrada.mapaMudo) {
    const s = entrada.mapaMudo
    guarda('mapaMudoEnElCentroDifuso', () => mapaMudo(s, { lat: s.lat, lon: s.lon }))
    guarda('mapaMudoEnElPunto', () => mapaMudo(s, entrada.punto))
  }
  guarda('dudoEliminado', dudoEliminado)
  process.stdout.write(JSON.stringify(salida))
}

main()
