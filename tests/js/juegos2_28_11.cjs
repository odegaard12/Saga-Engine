// 28/11/2026: segunda pasada de los minijuegos. Pinta los juegos con react-dom/server a partir de lo guardado en el
// móvil (sin efectos: sólo lo que sale al montar) y ejecuta las piezas puras. Lo comprueba tests/test_juegos2_28_11.py.
'use strict'

const { crearEntorno, FRONT } = require('./entorno_navegador.cjs')

function entorno() {
  const e = crearEntorno()
  e.conReact = true
  return e
}

const { createElement } = require(require.resolve('react', { paths: [FRONT] }))
const { renderToStaticMarkup } = require(require.resolve('react-dom/server', { paths: [FRONT] }))
const nada = async () => true
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

function partidas() {
  const e = entorno()
  const pg = e.cargar('src/player/minigames/core/partidasGuardadas.ts')
  const p = pg.partidasGuardadas('prueba')
  pg.fijarJugadorDePartidas('ANA')
  p.set('7', 3)
  pg.fijarJugadorDePartidas('BEA')
  const deBea = p.get('7') === undefined ? null : p.get('7')
  pg.fijarJugadorDePartidas('ANA')
  return { deAna: p.get('7'), deBea }
}

function eco(enTurno) {
  const e = entorno()
  const pg = e.cargar('src/player/minigames/core/partidasGuardadas.ts')
  pg.fijarJugadorDePartidas('ANA')
  pg.partidasGuardadas('logica').set('sequence_code:7', {
    empezado: true, t0: 1, intento: 0, fallos: 0, datos: enTurno ? { enTurno: true } : {},
  })
  const m = e.cargar('src/player/minigames/families/sequenceCode/EcoRitmicoRuntimeScreen.tsx')
  const html = renderToStaticMarkup(
    createElement(m.EcoRitmicoRuntimeScreen, {
      resolved: { family: 'circuit_matrix', config: { game_id: 'sequence_code', levels: 3, seed: 's' } },
      stage: { id: 7 },
      submitting: false,
      onWin: nada,
    })
  )
  return { turno: html.includes('Tu turno'), empezar: html.includes('>Empezar<'), otraVez: html.includes('Verla otra vez'), reabierta: html.includes('Has vuelto a abrirla') }
}

function mosaico(guardado) {
  const e = entorno()
  const pg = e.cargar('src/player/minigames/core/partidasGuardadas.ts')
  pg.fijarJugadorDePartidas('ANA')
  if (guardado) {
    pg.partidasGuardadas('place_mosaic_tablero').set('8', {
      order: [8, 7, 6, 5, 4, 3, 2, 1, 0], giros: [0, 0, 0, 0, 0, 0, 0, 0, 0], moves: 17, phase: 'playing',
    })
  }
  const m = e.cargar('src/player/minigames/families/placeMosaic/RuntimeScreen.tsx')
  const html = renderToStaticMarkup(
    createElement(m.PlaceMosaicRuntimeScreen, {
      resolved: { family: 'circuit_matrix', config: { game_id: 'place_mosaic', image_data_url: PNG, grid_size: 3, preview_ms: 2500, require_question: false } },
      stage: { id: 8 },
      helperText: '',
      submitting: false,
      onWin: nada,
    })
  )
  return { diecisiete: html.includes('<strong>17</strong>'), cero: html.includes('<strong>0</strong>') }
}

function faros(guardado) {
  const e = entorno()
  const pg = e.cargar('src/player/minigames/core/partidasGuardadas.ts')
  pg.fijarJugadorDePartidas('ANA')
  if (guardado) {
    pg.partidasGuardadas('faros').set('9', {
      encendidos: [true, true, false], hundidos: [true, false], penalizacion: 10000,
    })
  }
  const m = e.cargar('src/player/minigames/families/bearingHunt/FarosRuntimeScreen.tsx')
  const html = renderToStaticMarkup(
    createElement(m.FarosRuntimeScreen, {
      resolved: { family: 'bearing_hunt', config: { game_id: 'rumbo_doble', faros: 3, senuelos: 2 } },
      stage: { id: 9 },
      helperText: '',
      submitting: false,
      onWin: nada,
    })
  )
  return { encendidos: (html.match(/class="faros-faro"/g) || []).length }
}


function trampa(guardada) {
  const e = entorno()
  const pg = e.cargar('src/player/minigames/core/partidasGuardadas.ts')
  pg.fijarJugadorDePartidas('ANA')
  if (guardada) pg.partidasGuardadas('trampa_palabras').set('10', { siguiente: 0, penalty: 0, fallos: 0, extras: 0, registro: [], inicio: 1 })
  const m = e.cargar('src/player/minigames/families/wordTrap/RuntimeScreen.tsx')
  let comezado = 0
  const html = renderToStaticMarkup(
    createElement(m.WordTrapRuntimeScreen, {
      resolved: { family: 'word_trap', config: { game_id: 'trampa_palabras', time_limit_s: 12, rounds: [
        { question: '¿Pregunta?', options: ['a', 'b', 'c', 'd'], salt: 's', answer_hash: 'x' },
      ] } },
      stage: { id: 10 },
      helperText: '',
      submitting: false,
      onWin: nada,
      onComezar: () => (comezado += 1),
    })
  )
  return { reglas: html.includes('>Empezar<'), pregunta: html.includes('¿Pregunta?'), comezado }
}

function generadores() {
  const e = entorno()
  const m = e.cargar('src/player/minigames/families/logica/motor.ts')
  const semillas = Array.from({ length: 60 }, (_, i) => `p-${(i * 2654435761 >>> 0).toString(16)}:${i % 3}${i % 2 ? ':r2' : ''}ñ`)
  return semillas.map((s, i) => ({
    s,
    codigo: m.generarCodigo(s, 3 + (i % 3), 4 + (i % 5), i % 4 === 0),
    bola: m.bolaPesada(s, 4 + (i % 24)),
    culpable: m.generarCaso(s, 3 + (i % 3), i % 2 === 0, i % 3 === 0).culpable,
    largo: 3 + (i % 3), simbolos: 4 + (i % 5), repetir: i % 4 === 0, bolas: 4 + (i % 24),
    sosp: 3 + (i % 3), meta: i % 2 === 0, mixta: i % 3 === 0,
  }))
}

function interrogatorioPropio(caso) {
  const e = entorno()
  const m = e.cargar('src/player/minigames/families/logica/InterrogatorioRuntimeScreen.tsx')
  return m.culpableDelCaso(caso)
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
  guarda('partidas', partidas)
  guarda('ecoEnTurno', () => eco(true))
  guarda('ecoNuevo', () => eco(false))
  guarda('mosaicoGuardado', () => mosaico(true))
  guarda('mosaicoNuevo', () => mosaico(false))
  guarda('farosGuardado', () => faros(true))
  guarda('farosNuevo', () => faros(false))
  guarda('trampaNueva', () => trampa(false))
  guarda('trampaGuardada', () => trampa(true))
  guarda('generadores', generadores)
  const entrada = JSON.parse(process.env.SAGA_JUEGOS2 || '{}')
  guarda('propio', () => (entrada.casoPropio ? interrogatorioPropio(entrada.casoPropio) : null))
  process.stdout.write(JSON.stringify(salida))
  process.exit(0)
}

main()
