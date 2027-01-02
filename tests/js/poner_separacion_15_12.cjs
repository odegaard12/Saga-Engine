// 15/12/2026 (revisión de `ponerSeparacion` de MapSurfaceGL.tsx): se ejecuta la función tal cual (recortada del componente y transpilada)
// con un mapa de mentira. Sin carteles a la vista no hay obstáculos; la separación, la misma en las dos vistas (02/01). Lo comprueba tests/test_poner_separacion_15_12.py.
'use strict'
const fs = require('fs')
const path = require('path')
const ts = require(path.join(__dirname, '..', '..', 'frontend', 'node_modules', 'typescript'))
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const C = ent.cargar('src/player/components/mapa/cartelDeFoto.ts')
const fuenteTsx = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'player', 'components', 'MapSurfaceGL.tsx'), 'utf8')
const ini = fuenteTsx.indexOf('function ponerSeparacion(')
const fin = fuenteTsx.indexOf('\n}\n', ini) + 2
const js = ts.transpileModule(fuenteTsx.slice(ini, fin), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText
const deps = { ...J, ...L, ...C, ...F }
const nombres = Object.keys(deps).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k))
const ponerSeparacion = new Function(...nombres, `${js}\nreturn ponerSeparacion`)(...nombres.map((k) => deps[k]))

const lat = 42.71
const mapa = (zoom, pitch) => ({
  getZoom: () => zoom,
  getPitch: () => pitch,
  getBearing: () => 0,
  getCenter: () => ({ lat, lng: -3.69 }),
  getCanvas: () => ({ clientWidth: 390, clientHeight: 800 }),
})
const carteles = [{ lat, lon: -3.69, nodo: null, grupo: 0, fotos: [{ id: 'f1' }] }]
const poner = (zoom, pitch, vista3D) => {
  const f = new F.FuentePosicion()
  ponerSeparacion(f, mapa(zoom, pitch), lat, vista3D, carteles)
  return { sep: f.separacionM, obstaculos: f.obstaculosFijos.length }
}
process.stdout.write(JSON.stringify({
  en2D: poner(17, 0, false),
  inclinado: poner(17, 50, undefined),
  cuerpoRef: L.separacionEntreCuerposM(L.ZOOM_DEL_SUELO, lat),
}))
