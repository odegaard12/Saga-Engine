// 27/11/2026 (noche, el organizador con la hoja 10: «abajo vacío; dos o tres en las peanas de los nodos 4 y 5; uno tocando la del 3»).
// La escena de la hoja: el nodo en juego con 50 m y otros dos nodos dentro de su halo rosa, y todos los jugadores apiñados a
// menos de 20 m del poste. Mide, en 2D y 3D, a z16/z17,5/z19, con 10 y 15 dentro: solapes, quien pisa una peana o moneda
// (del nodo en juego o de los demás), quien se sale del rosa, cuántos quedan sueltos y cuántos en la burbuja, cómo se reparten
// (mitad exterior del anillo, mitad sur), si el resultado depende del orden de llegada, y cuántos caben a tamaño completo sin
// nodos vecinos. Lo comprueba tests/test_reparto_halo_27_11.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const base = { lat: 42.6903, lon: -3.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / mLat, lon: base.lon + e / mLon })
const em = (p) => [(p.lon - base.lon) * mLon, (p.lat - base.lat) * mLat]
const R = 50
const VECINOS = [[-70, 10, 'hecho'], [30, 25, 'siguiente'], [-20, 45, 'pendiente']]
const APINADOS = [[0, 0], [6, 3], [-5, -2], [3, -6], [-2, 5], [10, -8], [-8, 8], [4, 10], [-4, -10], [12, 4], [-14, 2], [1, 2], [15, 12], [-12, -4]]
const r2 = (x) => Math.round(x * 100) / 100

function escena(z, vista, n, { vecinos = true, orden = null, sitios = APINADOS } = {}) {
  const fu = new F.FuentePosicion()
  const C = en(0, 0)
  fu.postes = [{ ...C, monedaPx: J.radioDeMonedaPx('actual'), toquePx: 36, entrada: { ...C, m: R } }, ...(vecinos ? VECINOS.map(([e, k, s]) => ({ ...en(e, k), monedaPx: J.radioDeMonedaPx(s), toquePx: 36 })) : [])]
  fu.separacionM = J.separacionEntreJugadoresM(z, base.lat)
  fu.peanaM = J.radioDePeanaM(z, base.lat, vista === '2D' ? 1 / ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts').AMPLIACION_CUERPO : 1) // como el mapa
  J.medirMonedas(z, base.lat, fu.monedas)
  const h = J.huellasDelHaloM(z, base.lat)
  fu.halo = { radioM: (r) => J.radioDelHaloM(z, r, base.lat), huellaTresM: h.tres, huellaDosM: h.dos, aroM: h.aro, retratoM: h.retrato, podioM: h.podio, piesM: h.pies }
  fu.pesoMoneda = () => (vista === '2D' ? 1 : 0)
  fu.pesoCuerpo = () => (vista === '3D' ? 1 : 0)
  fu.reducido = true
  fu.fijar('yo', 'yo', en(1, 1), 0)
  const ids = sitios.slice(0, n - 1).map((_, i) => i)
  for (const i of orden ? orden(ids) : ids) fu.fijar('o' + String(i).padStart(2, '0'), 'jugador', en(...sitios[i]), 0)
  fu.calcular(0)
  fu.calcular(100000)
  return { fu, h, ids }
}

function medir(z, vista, n, opciones) {
  const { fu, h, ids } = escena(z, vista, n, opciones)
  const t = 100000
  const H = J.radioDelHaloM(z, R, base.lat)
  // 17/12: los demás dentro de un halo repleto encogen en 3D (`escalaGente`): su huella y su aro, a esa escala
  const e = fu.escalaGente
  const huella = vista === '2D' ? h.dos - (1 - e) * h.retrato : h.tres - (1 - e) * h.aro
  const borde = vista === '2D' ? h.dos - (1 - e) * h.retrato : h.pies - (1 - e) * h.aro / 2
  // Lo que no se pisa: en 2D la moneda con el retrato; en 3D la peana con el aro entero del cuerpo.
  const obstaculo = (p) => (vista === '2D' ? F.radioDeMonedaM(p, fu.monedas) : h.podio + h.aro * e)
  const yo = em(vista === '2D' ? fu.retratoPropio('yo', t) : fu.dibujo('yo', t))
  const pts = []
  let burbuja = 0
  const sitio = {}
  for (const i of ids) {
    const id = 'o' + String(i).padStart(2, '0')
    const a = fu.abanico(id)
    if (a) burbuja += 1
    else pts.push(em(fu.dibujo(id, t)))
    sitio[id] = a ? 'burbuja' : em(fu.dibujo(id, t)).map(r2)
  }
  const lo = obstaculo(fu.postes[0])
  const hi = H - borde
  let solapes = 0, conTigo = 0, enPeana = 0, fuera = 0, exterior = 0, sur = 0
  for (let i = 0; i < pts.length; i += 1) {
    const d = Math.hypot(...pts[i])
    if (d + borde > H + 0.05) fuera += 1
    for (const p of fu.postes) {
      const q = em(p)
      if (Math.hypot(pts[i][0] - q[0], pts[i][1] - q[1]) < obstaculo(p) - 0.05) enPeana += 1
    }
    if (d * d > (lo * lo + hi * hi) / 2) exterior += 1
    if (pts[i][1] < 0) sur += 1
    if (Math.hypot(pts[i][0] - yo[0], pts[i][1] - yo[1]) < 2 * huella - 0.05) conTigo += 1
    for (let j = i + 1; j < pts.length; j += 1) if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < 2 * huella - 0.05) solapes += 1
  }
  return { escala: r2(e), sueltos: pts.length, burbuja, solapes, conTigo, enPeana, fuera, exterior, sur, sitio }
}

const out = { casos: {}, orden: {}, caben: {} }
for (const z of [16, 17.5, 19]) for (const vista of ['2D', '3D']) for (const n of [10, 15]) {
  const m = medir(z, vista, n)
  const alReves = medir(z, vista, n, { orden: (ids) => [...ids].reverse() })
  delete m.sitio
  out.casos[`z${z}_${vista}_n${n}`] = m
  out.orden[`z${z}_${vista}_n${n}`] = JSON.stringify(medir(z, vista, n).sitio) === JSON.stringify(alReves.sitio)
}
// Cuántos caben a tamaño completo (15 dentro contigo, sin nodos vecinos), repartidos sin orden por todo el radio real.
let s = 13
const azar = () => ((s = (s * 16807) % 2147483647) / 2147483647)
const repartidos = Array.from({ length: 14 }, () => {
  const a = azar() * 2 * Math.PI
  const d = Math.sqrt(azar()) * R * 0.97
  return [Math.cos(a) * d, Math.sin(a) * d]
})
for (const z of [16, 17.5, 19]) for (const vista of ['2D', '3D']) {
  const sin = medir(z, vista, 15, { vecinos: false, sitios: repartidos })
  const con = medir(z, vista, 15)
  out.caben[`z${z}_${vista}`] = { sinVecinos: sin.sueltos, conVecinos: con.sueltos }
}
process.stdout.write(JSON.stringify(out))
