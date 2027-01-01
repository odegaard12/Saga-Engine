// Los permisos en la pantalla de carga, y la barra al reabrir. La lee tests/test_mision_en_la_carga_22_12.py.
'use strict'
const { crearEntorno, FRONT } = require('./entorno_navegador.cjs')

const e = crearEntorno()
e.conReact = true
delete e.sandbox.document // sin `document` no hay portales (react-dom/server no los soporta)
const React = require(require.resolve('react', { paths: [FRONT] }))
const { renderToStaticMarkup } = require(require.resolve('react-dom/server', { paths: [FRONT] }))
const { FieldPrepPanel } = e.cargar('src/player/components/FieldPrepPanel.tsx')
const nada = () => undefined

const lista = (extra, vistas) =>
  renderToStaticMarkup(
    React.createElement(FieldPrepPanel, {
      visible: true, vistas, hasBrowserGps: true, browserGpsStatus: 'live', onRequestGps: nada, onDismiss: nada,
      permisoCamara: 'ok', permisoMovimiento: 'ok', onRequestCamera: nada, onRequestMotion: nada, ...extra,
    })
  )
const resumen = (html) => ({
  filas: [...html.matchAll(/data-saga-permiso="(\w+)"/g)].map((m) => m[1]),
  html,
  frase: html.replace(/<[^>]+>/g, ''),
  botones: [...html.matchAll(/<button[^>]*>([^<]*)</g)].map((m) => m[1]),
  texto: html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|'),
})
const vistas = new Set()
const faltanTres = resumen(lista({ hasBrowserGps: false, browserGpsStatus: 'idle', permisoCamara: 'idle', permisoMovimiento: 'idle' }, vistas))
const dadaLaCamara = resumen(lista({ hasBrowserGps: false, browserGpsStatus: 'idle', permisoMovimiento: 'idle' }, vistas))
const todoDado = resumen(lista({}, vistas))
const soloMovimiento = resumen(lista({ permisoMovimiento: 'idle', movimientoDeAntes: true }, new Set()))
const camaraDenegada = resumen(lista({ permisoCamara: 'error', permisoMovimiento: 'idle' }, new Set()))
const enLaEspera = resumen(lista({ permisoCamara: 'idle', onDismiss: undefined }, new Set()))
// La barra al reabrir con parte del mapa ya en el móvil: 1.000 de 4.000 guardadas y ninguna nueva todavía.
const mapa = e.cargar('src/player/offline/mapTileCache.ts')
const pct = (p) => mapa.crearAvanceDelMapa()({ label: 'Mapa offline', ...p }).hecho / 8.5
const barra = { deCero: pct({ done: 0, total: 4000 }), reabrir: pct({ done: 0, total: 3000, yaEstaban: 1000 }), fin: pct({ done: 3000, total: 3000, yaEstaban: 1000 }) }

console.log(JSON.stringify({ barra, faltanTres, dadaLaCamara, todoDado, soloMovimiento, camaraDenegada, enLaEspera }))
