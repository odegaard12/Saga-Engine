// 27/11/2026 (el organizador: «con mucha gente en el nodo, que se encojan y quepan todos; en 2D deben caber; con animación»). Con más de 7
// dentro del halo los demás encogen poco a poco (hasta 0,7 con 15), tú no; si ni así caben, los más apretados van a una burbuja
// «+N» en el anillo. Mide: solapes (huellas que se pisan, contando la burbuja) con 7/10/15 dentro a z16/z17,5/z19 en 2D y 3D,
// el tamaño al que llegan, el paso por fotograma mientras encogen y el coste del cálculo. Lo comprueba tests/test_encoger_27_11.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const base = { lat: 42.71, lon: -8.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / mLat, lon: base.lon + e / mLon })
const m = (a, b) => Math.hypot((a.lon - b.lon) * mLon, (a.lat - b.lat) * mLat)
const r2 = (x) => Math.round(x * 100) / 100
const C = en(0, 0)
const poste = (R) => ({ ...C, monedaPx: J.radioDeMonedaPx('actual'), toquePx: 36, entrada: { ...C, m: R } })

function fuente(z, vista, R, reducido = false) {
  const fu = new F.FuentePosicion()
  fu.postes = [poste(R)]
  fu.separacionM = J.separacionEntreJugadoresM(z, base.lat)
  fu.peanaM = J.radioDePeanaM(z, base.lat)
  J.medirMonedas(z, base.lat, fu.monedas)
  const h = J.huellasDelHaloM(z, base.lat)
  fu.halo = { radioM: (r) => J.radioDelHaloM(z, r, base.lat), huellaTresM: h.tres, huellaDosM: h.dos, aroM: h.aro, retratoM: h.retrato, podioM: h.podio, piesM: h.pies }
  fu.pesoMoneda = () => (vista === '2D' ? 1 : 0)
  fu.pesoCuerpo = () => (vista === '3D' ? 1 : 0)
  fu.reducido = reducido
  return { fu, h }
}

function sitios(n, R, semilla) {
  let s = semilla
  const azar = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  return Array.from({ length: n }, () => {
    const a = azar() * 2 * Math.PI
    const d = Math.sqrt(azar()) * R * 0.97
    return [Math.cos(a) * d, Math.sin(a) * d]
  })
}

const out = { casos: {}, transicion: {}, coste: {} }
for (const R of [50, 30]) for (const z of [16, 17.5, 19]) for (const vista of ['2D', '3D']) for (const n of [7, 10, 15]) {
  let solapes = 0, burbuja = 0, escala = 1, fueraDelHalo = 0, yoEscala = 1
  for (const semilla of [7, 11, 23, 41, 97]) {
    const { fu, h } = fuente(z, vista, R, true)
    const yo = en(1, 1)
    fu.fijar('yo', 'yo', yo, 0)
    const reales = sitios(n, R, semilla).map(([e, k]) => en(e, k))
    reales.forEach((p, i) => fu.fijar('o' + i, 'jugador', p, 0))
    fu.calcular(0)
    fu.calcular(100000)
    const t = 100000
    escala = Math.min(escala, ...reales.map((_, i) => fu.escala('o' + i)))
    yoEscala = Math.min(yoEscala, fu.escala('yo'))
    const huella = (vista === '2D' ? h.dos - h.retrato : h.tres - h.aro) + (vista === '2D' ? h.retrato : h.aro) * fu.escalaGente
    const sueltos = []
    const burbujas = new Map()
    reales.forEach((_, i) => {
      const a = fu.abanico('o' + i)
      if (a) burbujas.set(a.id, a)
      else sueltos.push(fu.dibujo('o' + i, t))
    })
    burbuja = Math.max(burbuja, n - sueltos.length)
    const obst = [...sueltos.map((p) => ({ p, r: huella })), ...[...burbujas.values()].map((b) => ({ p: b, r: huella }))]
    for (let i = 0; i < obst.length; i++) for (let j = i + 1; j < obst.length; j++) if (m(obst[i].p, obst[j].p) < obst[i].r + obst[j].r - 0.05) solapes += 1
    const H = J.radioDelHaloM(z, R, base.lat)
    for (const p of sueltos) if (m(p, C) > H + 0.05) fueraDelHalo += 1
  }
  out.casos[`R${R}_z${z}_${vista}_n${n}`] = { solapes: solapes / 5, escala: r2(escala), burbujaMax: burbuja, fueraDelHalo, yoEscala }
}
// Transición: entran de 7 a 15 de golpe y luego salen; 60 fotogramas por segundo, paso de cada dibujo en px y del tamaño.
for (const vista of ['2D', '3D']) {
  const z = 17.5
  const R = 50
  const { fu } = fuente(z, vista, R, false)
  const mpp = (78271.517 * Math.cos((base.lat * Math.PI) / 180)) / 2 ** z
  fu.fijar('yo', 'yo', en(-300, -300), 0)
  const dentro = sitios(15, R, 13).map(([e, k]) => en(e, k))
  const lejos = dentro.map((_, i) => en(200 + i * 30, 200))
  dentro.forEach((p, i) => fu.fijar('o' + i, 'jugador', i < 7 ? p : lejos[i], 0))
  let t = 0
  fu.calcular(t)
  for (let k = 0; k < 120; k++) fu.calcular((t += 1000 / 60))
  let peorPx = 0, peorEscala = 0, prev = null, prevE = null, fotogramasEnLlegar = 0
  const paso = () => {
    t += 1000 / 60
    fu.calcular(t)
    const ps = dentro.map((_, i) => fu.dibujo('o' + i, t))
    const es = dentro.map((_, i) => fu.escala('o' + i))
    if (prev) ps.forEach((p, i) => { if (p && prev[i] && !fu.abanico('o' + i)) peorPx = Math.max(peorPx, m(p, prev[i]) / mpp) })
    // Sólo quien ya estaba (quien aparece o se va lo hace con su fundido de entrada/salida).
    if (prevE) es.forEach((e, i) => { if (ps[i] && prev[i]) peorEscala = Math.max(peorEscala, Math.abs(e - prevE[i])) })
    prev = ps
    prevE = es
  }
  // Los 8 que faltan aparecen dentro (un fix de golpe: se funden), y el tamaño anima.
  dentro.forEach((p, i) => { if (i >= 7) { fu.olvidar('o' + i); fu.fijar('o' + i, 'jugador', p, t) } })
  for (let k = 0; k < 120; k++) { paso(); if (Math.abs(fu.escalaGente - F.escalaPorGente(15)) > 0.002) fotogramasEnLlegar = k + 1 }
  // Y se van: vuelve a crecer.
  dentro.forEach((p, i) => { if (i >= 7) fu.olvidar('o' + i) })
  for (let k = 0; k < 120; k++) paso()
  out.transicion[vista] = { peorPasoPx: r2(peorPx), peorPasoDeTamano: Math.round(peorEscala * 1000) / 1000, msHastaLlegar: Math.round(fotogramasEnLlegar * 1000 / 60), escalaCon15: r2(F.escalaPorGente(15)), escalaCon10: r2(F.escalaPorGente(10)) }
  // Coste por cálculo con 15 dentro.
  dentro.forEach((p, i) => fu.fijar('o' + i, 'jugador', p, t))
  const t0 = process.hrtime.bigint()
  for (let k = 0; k < 200; k++) fu.calcular((t += 1000 / 60))
  out.coste[vista] = r2(Number(process.hrtime.bigint() - t0) / 1e6 / 200)
}
process.stdout.write(JSON.stringify(out))
