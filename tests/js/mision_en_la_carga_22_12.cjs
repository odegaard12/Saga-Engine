// La fila «Misión offline» de la tarjeta de permisos, en la pantalla de carga. La lee tests/test_mision_en_la_carga_22_12.py.
'use strict'
const { crearEntorno, FRONT } = require('./entorno_navegador.cjs')

const e = crearEntorno()
e.conReact = true
delete e.sandbox.document // sin `document` no hay portales (react-dom/server no los soporta)
const React = require(require.resolve('react', { paths: [FRONT] }))
const { renderToStaticMarkup } = require(require.resolve('react-dom/server', { paths: [FRONT] }))
const { FieldPrepPanel } = e.cargar('src/player/components/FieldPrepPanel.tsx')
const nada = () => undefined

const fila = (misionEnLaCarga, permisoMovimiento = 'ok') => {
  const html = renderToStaticMarkup(
    React.createElement(FieldPrepPanel, {
      visible: true, mobile: true, incrustado: true, hasOfflineMission: true, misionEnLaCarga, hasBrowserGps: true,
      offlinePrepState: 'saved', browserGpsStatus: 'live', onPrepareOfflinePack: nada, onRequestGps: nada, onDismiss: nada,
      permisoCamara: 'ok', permisoMovimiento, onRequestCamera: nada, onRequestMotion: nada,
    })
  )
  return {
    enMarcha: (html.match(/data-saga-prep-en-marcha[^>]*>([^<]*)</) || [])[1] || null,
    vistos: (html.match(/>✓</g) || []).length,
    descargar: html.includes('>Descargar<'),
    texto: html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|'),
  }
}
// La barra al reabrir con parte del mapa ya en el móvil: 1.000 de 4.000 guardadas y ninguna nueva todavía.
const mapa = e.cargar('src/player/offline/mapTileCache.ts')
const pct = (p) => mapa.crearAvanceDelMapa()({ label: 'Mapa offline', ...p }).hecho / 8.5
const barra = { deCero: pct({ done: 0, total: 4000 }), reabrir: pct({ done: 0, total: 3000, yaEstaban: 1000 }), fin: pct({ done: 3000, total: 3000, yaEstaban: 1000 }) }

console.log(JSON.stringify({ barra, bajando: fila('bajando'), incompleta: fila('incompleta'), lista: fila('lista'), faltaUno: fila('bajando', 'idle') }))
