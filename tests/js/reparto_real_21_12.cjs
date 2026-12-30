// 21/12/2026 (el dueño: «sigue siendo crítico el posicionamiento de los jugadores en el mapa»): la escena de la hoja 10 (nodo con 50 m, otros
// tres nodos cerca, todos apiñados junto al poste) con el reparto TAL CUAL lo monta el mapa: `ponerSeparacion` de MapSurfaceGL.tsx (peanas
// sólidas, monedas, separación) recortada y transpilada, como tests/js/poner_separacion_15_12.cjs. Mide quién queda con el centro dentro de
// una peana (3D) o moneda (2D), solapes entre cuerpos y quién sale del rosa. Lo comprueba tests/test_reparto_real_21_12.py.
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

const base = { lat: 42.6903, lon: -3.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / mLat, lon: base.lon + e / mLon })
const em = (p) => [(p.lon - base.lon) * mLon, (p.lat - base.lat) * mLat]
const R = 50
const VECINOS = [[-70, 10, 'hecho'], [30, 25, 'siguiente'], [-20, 45, 'pendiente']]
const APINADOS = [[0, 0], [6, 3], [-5, -2], [3, -6], [-2, 5], [10, -8], [-8, 8], [4, 10], [-4, -10], [12, 4], [-14, 2], [1, 2], [15, 12], [-12, -4]]
const mapa = (zoom, pitch) => ({ getZoom: () => zoom, getPitch: () => pitch, getBearing: () => 0, getCenter: () => ({ lat: base.lat, lng: base.lon }), getCanvas: () => ({ clientWidth: 390, clientHeight: 800 }) })
const r2 = (x) => Math.round(x * 100) / 100

function medir(z, vista, n) {
  const fu = new F.FuentePosicion()
  const P = en(0, 0)
  fu.postes = [{ ...P, monedaPx: J.radioDeMonedaPx('actual'), toquePx: 36, entrada: { ...P, m: R } }, ...VECINOS.map(([e, k, s]) => ({ ...en(e, k), monedaPx: J.radioDeMonedaPx(s), toquePx: 36 }))]
  const tresD = vista === '3D'
  ponerSeparacion(fu, mapa(z, tresD ? 55 : 0), base.lat, tresD, [])
  fu.pesoMoneda = () => (tresD ? 0 : 1)
  fu.pesoCuerpo = () => (tresD ? 1 : 0)
  fu.reducido = true
  fu.fijar('yo', 'yo', en(1, 1), 0)
  const ids = APINADOS.slice(0, n - 1).map((_, i) => 'o' + String(i).padStart(2, '0'))
  ids.forEach((id, i) => fu.fijar(id, 'jugador', en(...APINADOS[i]), 0))
  fu.calcular(0)
  fu.calcular(100000)
  const t = 100000
  const h = J.huellasDelHaloM(z, base.lat)
  // lo que no se pisa: en 3D la peana (`h.podio`); en 2D la moneda menos la holgura de los pies (el disco de `ponerSeparacion`)
  const huellaAhora = fu.separacionM * fu.escalaApartado
  const obstaculo = (p) => (tresD ? h.podio : F.radioDeMonedaM(p, fu.monedas) - F.HOLGURA_PIES_PEANA * huellaAhora)
  const pts = []
  let grupo = 0
  for (const id of ids) {
    if (fu.abanico(id)) grupo += 1
    else pts.push([id, em(fu.dibujo(id, t)), fu.escala(id)])
  }
  pts.push(['yo', em(fu.retratoPropio('yo', t)), fu.escala('yo')])
  const H = J.radioDelHaloM(z, R, base.lat)
  let enPeana = 0, solapes = 0, fuera = 0, minPeana = Infinity
  // 30/12: «fuera» es que ni sus pies tocan el rosa. Desde que tú no cedes tu sitio, de 15 apiñados uno queda pisando la raya (2,4 m a z19, un cuarto de cuerpo)
  // cuerpos: se pisan si se tocan los pies (`h.pies` a su escala); retratos: su huella en pantalla (la de `ponerSeparacion`)
  const huella = tresD ? h.pies : huellaAhora / 2
  for (let i = 0; i < pts.length; i += 1) {
    const [, a, ea] = pts[i]
    for (const p of fu.postes) {
      const q = em(p)
      const d = Math.hypot(a[0] - q[0], a[1] - q[1]) - obstaculo(p)
      minPeana = Math.min(minPeana, d)
      if (d < -0.05) { enPeana += 1; (globalThis.quien ??= {})[`z${z}_${vista}_n${n}`] = [pts[i][0], a.map(r2), r2(d)] }
    }
    if (Math.hypot(...a) > H + huella + 0.05) fuera += 1
    for (let j = i + 1; j < pts.length; j += 1) {
      const [, b, eb] = pts[j]
      const dab = Math.hypot(a[0] - b[0], a[1] - b[1])
      if (dab < (ea + eb) * huella - 0.05) { solapes += 1; ((globalThis.pares ??= {})[`z${z}_${vista}_n${n}`] ??= []).push([pts[i][0], pts[j][0], r2(dab), r2((ea + eb) * huella), r2(ea), r2(eb)]) }
    }
  }
  return { sueltos: pts.length, grupo, enPeana, solapes, fuera, holguraPeanaM: r2(minPeana), podioM: r2(h.podio), piesM: r2(h.pies) }
}

const out = {}
for (const z of [16.5, 17.5, 19, 20]) for (const vista of ['2D', '3D']) for (const n of [10, 15]) out[`z${z}_${vista}_n${n}`] = medir(z, vista, n)
process.stdout.write(JSON.stringify({ out, quien: globalThis.quien, pares: globalThis.pares }))
