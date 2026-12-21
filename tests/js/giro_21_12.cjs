// 21/12/2026 (iPhone: «mi jugador se reubica si yo giro»): cuánto se mueve en el suelo cada uno (m, el que más) al dar la vuelta entera e inclinar,
// con el reparto TAL CUAL lo monta el mapa (`ponerSeparacion`): 7 alrededor, una foto en tu sitio y un nodo cerca. Lo comprueba tests/test_tope_y_grupo_21_12.py.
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
const fin = fuenteTsx.indexOf('\nconst ZOOM_DE_REFERENCIA', ini)
const js = ts.transpileModule(fuenteTsx.slice(ini, fin), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText
const deps = { ...J, ...L, ...C, ...F, ZOOM_DE_REFERENCIA: 17.5 }
const nombres = Object.keys(deps).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k))
const ponerSeparacion = new Function(...nombres, `${js}\nreturn ponerSeparacion`)(...nombres.map((k) => deps[k]))

const base = { lat: 42.6903, lon: -8.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / mLat, lon: base.lon + e / mLon })
const em = (p) => [(p.lon - base.lon) * mLon, (p.lat - base.lat) * mLat]
const GENTE = [[6, 3], [-5, -2], [3, -6], [-2, 5], [9, -7], [-8, 7], [4, 9]]
const mapa = (z, p, r) => ({ getZoom: () => z, getPitch: () => p, getBearing: () => r, getCenter: () => ({ lat: base.lat, lng: base.lon }), getCanvas: () => ({ clientWidth: 390, clientHeight: 800 }) })

function sitios(z, tresD, pitch, rumbo, nodo) {
  const fu = new F.FuentePosicion()
  fu.postes = nodo ? [{ ...en(8, -6), monedaPx: J.radioDeMonedaPx('actual'), toquePx: 36 }] : []
  ponerSeparacion(fu, mapa(z, pitch, rumbo), base.lat, tresD, [{ ...en(0, 0), nodo: false, grupo: 0, fotos: [{ id: 'f' }] }])
  fu.pesoMoneda = () => (tresD ? 0 : 1)
  fu.pesoCuerpo = () => (tresD ? 1 : 0)
  fu.reducido = true
  fu.fijar('yo', 'yo', en(0, 0), 0)
  GENTE.forEach((g, k) => fu.fijar('o' + k, 'jugador', en(...g), 0))
  fu.calcular(0)
  fu.calcular(1e5)
  return [em(fu.retratoPropio('yo', 1e5)), ...GENTE.map((_, k) => em(fu.dibujo('o' + k, 1e5)))]
}

const out = {}
for (const tresD of [false, true])
  for (const nodo of [false, true])
    for (const z of [17, 18, 19.5]) {
      const a = sitios(z, tresD, tresD ? 45 : 0, 0, nodo)
      let mayor = 0
      for (const pitch of tresD ? [45, 60] : [0])
        for (let r = 0; r < 360; r += 30) sitios(z, tresD, pitch, r, nodo).forEach((q, k) => { mayor = Math.max(mayor, Math.hypot(q[0] - a[k][0], q[1] - a[k][1])) })
      out[`${tresD ? '3D' : '2D'}_${nodo ? 'nodo' : 'solo'}_z${z}`] = Math.round(mayor * 1000) / 1000
    }
console.log(JSON.stringify(out))
