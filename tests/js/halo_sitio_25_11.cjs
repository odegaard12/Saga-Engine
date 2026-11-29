// 25/11/2026 (el organizador, al ver la hoja 7: «que se ubiquen más acordes a sus ubicaciones»; «¿cuántos caben bien?»). Dentro del halo
// cada uno conserva su rumbo real desde el nodo y su distancia en proporción; sólo se mueve lo justo para no pisarse. Mide el
// error de rumbo (medio y máximo), los solapes, la capacidad cómoda del anillo y el paso por fotograma al entrar y salir andando.
// Lo comprueba tests/test_halo_sitio_25_11.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const base = { lat: 42.71, lon: -8.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / mLat, lon: base.lon + e / mLon })
const enM = (p) => ({ e: (p.lon - base.lon) * mLon, n: (p.lat - base.lat) * mLat })
const m = (a, b) => Math.hypot((a.lon - b.lon) * mLon, (a.lat - b.lat) * mLat)
const r2 = (x) => Math.round(x * 100) / 100
const C = en(0, 0)
const poste = (R) => ({ ...C, monedaPx: J.radioDeMonedaPx('actual'), toquePx: 36, entrada: { ...C, m: R } })

function fuente(z, vista, R, k = 1) {
  const fu = new F.FuentePosicion()
  fu.postes = [poste(R)]
  fu.separacionM = J.separacionEntreJugadoresM(z, base.lat) * k
  fu.peanaM = J.radioDePeanaM(z, base.lat)
  J.medirMonedas(z, base.lat, fu.monedas)
  const h = J.huellasDelHaloM(z, base.lat)
  fu.halo = { radioM: (r) => J.radioDelHaloM(z, r, base.lat), huellaTresM: h.tres * k, huellaDosM: h.dos * k }
  fu.pesoMoneda = () => (vista === '2D' ? 1 : 0)
  fu.pesoCuerpo = () => (vista === '3D' ? 1 : 0)
  return { fu, huella: (vista === '3D' ? h.tres : h.dos) * k }
}

// Sitios reales repartidos sin orden dentro del radio (semilla fija): rumbos y distancias variados.
function sitios(n, R, semilla) {
  let s = semilla
  const azar = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  return Array.from({ length: n }, () => {
    const a = azar() * 2 * Math.PI
    const d = Math.sqrt(azar()) * R * 0.97
    return [Math.cos(a) * d, Math.sin(a) * d]
  })
}

const angulo = (p) => { const q = enM(p); return Math.atan2(q.n, q.e) }
const difAng = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * (180 / Math.PI)

const out = { rumbo: {}, capacidad: {}, paseo: {} }
for (const R of [30, 50]) for (const z of [16, 17.5, 19]) for (const vista of ['3D', '2D']) {
  for (const [n, k] of [[6, 1], [14, 1], [14, 0.8]]) {
    let suma = 0, cuenta = 0, max = 0, solapes = 0, radial = 0
    for (const semilla of [7, 11, 23, 41, 97]) {
      const { fu, huella } = fuente(z, vista, R, k)
      fu.fijar('yo', 'yo', en(-200, -200), 0)
      const reales = sitios(n, R, semilla).map(([e, k]) => en(e, k))
      reales.forEach((p, i) => fu.fijar('o' + i, 'jugador', p, 0))
      fu.calcular(0)
      fu.calcular(100000)
      const dib = reales.map((_, i) => fu.dibujo('o' + i, 100000))
      reales.forEach((p, i) => {
        const e = difAng(angulo(p), angulo(dib[i]))
        suma += e
        cuenta += 1
        max = Math.max(max, e)
      })
      // Orden de distancias: ¿el que está más cerca del poste se ve más cerca? (pares invertidos)
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const dr = m(reales[i], C) - m(reales[j], C)
        const dd = m(dib[i], C) - m(dib[j], C)
        if (Math.abs(dr) > 5 && dr * dd < 0) radial += 1
        if (m(dib[i], dib[j]) < 2 * huella - 0.05) solapes += 1
      }
    }
    out.rumbo[`R${R}_z${z}_${vista}_n${n + 1}${k < 1 ? '_80' : ''}`] = { medio: r2(suma / cuenta), max: r2(max), solapes: solapes / 5, radialInvertidos: radial / 5 }
  }
  // Capacidad cómoda: lo más que caben dentro sin pisarse (las huellas no se tocan) en los 5 repartos al azar.
  const capacidad = (k) => {
    let mejor = 0
    for (let n = 2; n <= 40; n += 1) {
      let ok = true
      for (const semilla of [7, 11, 23, 41, 97]) {
        const { fu, huella } = fuente(z, vista, R, k)
        fu.fijar('yo', 'yo', en(-300, -300), 0)
        const reales = sitios(n, R, semilla).map(([e, q]) => en(e, q))
        reales.forEach((p, i) => fu.fijar('o' + i, 'jugador', p, 0))
        fu.calcular(0)
        fu.calcular(100000)
        const dib = reales.map((_, i) => fu.dibujo('o' + i, 100000))
        for (let i = 0; i < n && ok; i++) for (let j = i + 1; j < n && ok; j++) if (m(dib[i], dib[j]) < 2 * huella - 0.05) ok = false
        if (!ok) break
      }
      if (!ok) break
      mejor = n
    }
    return mejor
  }
  const { fu, huella } = fuente(z, vista, R)
  const H = J.radioDelHaloM(z, R, base.lat)
  const a = vista === '3D' ? fu.peanaM : Math.max(fu.peanaM, F.radioDeMonedaM(poste(R), fu.monedas))
  out.capacidad[`R${R}_z${z}_${vista}`] = { haloM: r2(H), anilloM: [r2(a), r2(Math.max(a, H - huella))], huellaM: r2(huella), caben: capacidad(1), caben80: capacidad(0.8) }
}
// Paseo: uno entra andando desde 90 m hasta el poste y vuelve a salir (1,4 m/s, un fix por segundo), a z17,5 en 3D y 2D.
for (const vista of ['3D', '2D']) {
  const z = 17.5
  const R = 50
  const { fu } = fuente(z, vista, R)
  const mpp = (78271.517 * Math.cos((base.lat * Math.PI) / 180)) / 2 ** z
  fu.fijar('yo', 'yo', en(-300, -300), 0)
  let t = 0
  let prev = null
  let peor = 0
  let peorEn = null
  const ruta = []
  for (let d = 90; d >= 0; d -= 1.4) ruta.push(d)
  for (let d = 0; d <= 90; d += 1.4) ruta.push(d)
  for (const d of ruta) {
    fu.fijar('a', 'jugador', en(d * 0.8, d * 0.6), t, { precisionM: 5 })
    for (let k = 0; k < 60; k++) {
      t += 1000 / 60
      fu.calcular(t)
      const p = fu.dibujo('a', t)
      if (prev) {
        const paso = m(p, prev) / mpp
        if (paso > peor) { peor = paso; peorEn = r2(m(fu.real('a', t), C)) }
      }
      prev = p
    }
  }
  out.paseo[vista] = { peorPasoPx: r2(peor), aDistanciaRealM: peorEn }
}
process.stdout.write(JSON.stringify(out))
