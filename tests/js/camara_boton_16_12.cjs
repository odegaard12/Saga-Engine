// 16/12/2026: «centrar en mí» (la diana) y «ver el mapa completo»: duración según lo que recorre, zoom de juego conservado, sin saltos, con las funciones reales.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const K = crearEntorno().cargar('src/player/components/movimientoDeCamara.ts')

function mapaFalso({ zoom = 19, centro = [0, 0], px = 0 }) {
  const llamadas = []
  return {
    llamadas,
    easeTo: (o) => llamadas.push(['easeTo', o]),
    flyTo: (o) => llamadas.push(['flyTo', o]),
    getZoom: () => zoom,
    getPitch: () => 60,
    getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }),
    getCenter: () => ({ lng: centro[0], lat: centro[1] }),
    // el destino queda a `px` píxeles a la derecha del centro
    project: (p) => (Array.isArray(p) ? { x: 195 + px, y: 422 } : { x: 195, y: 422 }),
  }
}
const mm = (reducir) => () => ({ matches: reducir })
const caso = (cfg, opciones = {}, reducir = false) => {
  const m = mapaFalso(cfg)
  const d = K.centrarEnTi(m, [1, 1], opciones, mm(reducir))
  const [f, o] = m.llamadas[0]
  return { f, duracion: d, zoom: o.zoom, bearing: o.bearing, maxDuration: o.maxDuration ?? null, curva: typeof o.easing }
}
const out = {}
out.corto = caso({ zoom: 19, px: 40 })
out.medio = caso({ zoom: 19, px: 600 })
out.lejos = caso({ zoom: 19, px: 5000 })
out.zoomDeJuego = caso({ zoom: 18.2, px: 300 }).zoom
out.zoomLejano = caso({ zoom: 13, px: 300 }).zoom
out.zoomPrevio = caso({ zoom: 15, px: 300 }, { zoomPrevio: 18.5 }).zoom
out.reducido = caso({ zoom: 19, px: 5000 }, {}, true)
out.deGolpe = caso({ zoom: 19, px: 5000 }, { deGolpe: true })
out.duraciones = [0, 50, 200, 600, 2000, 8000].map((px) => K.duracionPorRecorrido(px, 0))
out.duracionZoom = K.duracionPorRecorrido(300, 4)
process.stdout.write(JSON.stringify(out))
