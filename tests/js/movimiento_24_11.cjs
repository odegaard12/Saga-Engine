// 24/11/2026 (el organizador: «que los jugadores se muevan con sentido: si alguien se mueve 5 o 10 m, que no se ponga a correr»).
// La lógica pura del movimiento, en Node y sin mapa: el clip (lodAvatares.ts `elegirMarcha`/`pasoDeMarcha`), la velocidad por
// ventana y el deslizamiento de los compañeros (fuentePosicion.ts `OPCIONES_COMPANERO`, movimientoSuave.ts `Deslizador`).
// Lo comprueba tests/test_movimiento_24_11.py. Medido en el navegador con el motor de verdad: scratchpad movimiento (banco).
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const base = { lat: 42.66, lon: -3.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: base.lat + n / mLat, lon: base.lon + e / mLon })
const r2 = (x) => Math.round(x * 100) / 100
const out = {}

// ---- 0. 01/01: la charla de dos que se paran juntos, en orden: [quién, clip, a los cuántos ms].
const charla = (si) => {
  const [a, b] = L.turnosDeCharla('a', 'b', 'hablar', 'si', 1000, si)
  const lista = []
  for (const [quien, t0] of [['a', a], ['b', b]]) for (let t = t0; t; t = t.luego) lista.push([quien, t.clip, t.en - 1000, t.con ?? null])
  return lista.sort((x, y) => x[2] - y[2])
}
out.charla = charla(true)
out.gestoSuelto = charla(false)
out.charlaMs = L.CHARLA_MS
// 02/01: la vista de quien escucha, un minuto a 30 por segundo, de dos personas.
out.vista = [0.2, 0.8].map((f) => {
  const v = Array.from({ length: 1800 }, (_, i) => L.vistaViva((i * 1000) / 30, f))
  return { max: r2(Math.max(...v.map(Math.abs))), paso: r2(Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i])))), fija: r2(v.filter((x) => Math.abs(x) < 0.06).length / v.length) }
})

// ---- 0 bis. 02/01: el muñeco va por el camino aunque el GPS falle unos metros, y se despega sin salto si de verdad se sale.
{
  const R = ent.cargar('src/player/avatares/rutaAndada.ts')
  const camino = [[en(0, -500), en(0, 500)]]
  const aparta = (d, r = 8) => r2((R.alCamino(camino, en(d, 3), r).lon - base.lon) * mLon)
  const pasos = Array.from({ length: 61 }, (_, i) => aparta(i / 2))
  out.alCamino = {
    dentro: [0, 4, 8].map((d) => aparta(d)),
    lejos: [24, 30, 300].map((d) => aparta(d)),
    mayorSalto: r2(Math.max(...pasos.slice(1).map((x, i) => x - pasos[i]))),
    nuncaAtras: pasos.slice(1).every((x, i) => x >= pasos[i] - 0.011),
    sinCamino: r2((R.alCamino([], en(4, 0), 8).lon - base.lon) * mLon),
  }
  // Andando al norte a 1,3 m/s con ±6 m de ruido: cuánto se aparta del camino lo que se dibuja, con y sin él.
  const lado = (conCamino, precisionM = 8, tipo = 'yo') => {
    let azar = 7
    const ruido = () => ((azar = (azar * 16807) % 2147483647) / 2147483647 - 0.5) * 12
    const f = new F.FuentePosicion()
    if (conCamino) f.camino = camino
    let peor = 0
    for (let s = 0; s < 120; s += 1) {
      f.fijar('x', tipo, en(ruido(), s * 1.3 + ruido()), s * 1000, { precisionM })
      if (s > 5) for (let k = 0; k < 4; k += 1) peor = Math.max(peor, Math.abs((f.deslizador('x', tipo).posicion(s * 1000 + k * 250).lon - base.lon) * mLon))
    }
    return r2(peor)
  }
  out.ladoAndando = { sin: lado(false), con: lado(true), companeroSin: lado(false, 8, 'jugador'), companeroCon: lado(true, 8, 'jugador'), prueba: lado(true, 0.1) }
}

// ---- 0 ter. 02/01: un compañero, con un punto cada 30 s, por un camino en escalera: va por la curva, a paso constante y mirando por donde va.
{
  const esquinas = [en(0, 0), en(40, 0), en(40, 40), en(80, 40), en(80, 80), en(120, 80)]
  const R = ent.cargar('src/player/avatares/rutaAndada.ts')
  const sobreElCamino = (m) => {
    const { andado } = R.cortarTrazado(esquinas, m)
    return andado[andado.length - 1] ?? esquinas[0]
  }
  const f = new F.FuentePosicion()
  f.camino = [esquinas.slice(0, 3), esquinas.slice(2)]
  for (let s = 0; s <= 120; s += 30) f.fijar('c', 'jugador', sobreElCamino(s * 1.3), s * 1000, { precisionM: 8 })
  const d = f.deslizador('c', 'jugador')
  const puntos = Array.from({ length: 33 }, (_, i) => d.posicion(120000 + i * 1000))
  const metros = puntos.slice(1).map((p, i) => Math.hypot((p.lon - puntos[i].lon) * mLon, (p.lat - puntos[i].lat) * mLat))
  out.porLaCurva = {
    fuera: r2(Math.max(...puntos.map((p) => R.proyectarEnTrazado(esquinas, p).distanciaM))),
    masRapido: r2(Math.max(...metros)),
    rumbos: [...new Set(puntos.slice(0, 32).map((_, i) => Math.round(d.rumbo(120000 + i * 1000))))],
    llega: r2(Math.hypot((puntos[32].lon - sobreElCamino(156).lon) * mLon, (puntos[32].lat - sobreElCamino(156).lat) * mLat)),
    // Y un salto de verdad a mitad de la curva se coloca en su sitio (no sigue por la de antes).
    trasSalto: (() => {
      f.fijar('c', 'jugador', en(900, 900), 130000, { precisionM: 8 })
      const p = d.posicion(130500)
      return [Math.round((p.lon - base.lon) * mLon), Math.round((p.lat - base.lat) * mLat)]
    })(),
    horquilla: R.porLaCurva([[en(0, 0), en(0, 200), en(8, 200), en(8, 0)]], en(0, 20), en(8, 20)),
  }
}

// ---- 1. El clip por la velocidad real: una secuencia de velocidades cada 100 ms -> marchas y cuándo cambian.
function secuencia(vs, reducido = false) {
  const s = { marcha: 'quieto', rapidaDesde: NaN }
  const marchas = []
  vs.forEach((v, i) => marchas.push(L.elegirMarcha(s, v, i * 100, reducido)))
  return marchas
}
const repetir = (v, segundos) => Array.from({ length: Math.round(segundos * 10) }, () => v)
{
  const andar = secuencia(repetir(1.3, 20))
  const correr = secuencia([...repetir(3, 10), ...repetir(2.2, 5), ...repetir(1.9, 2), ...repetir(0, 1)])
  const primera = correr.indexOf('correr')
  // Un tramo corto a 3,2 m/s (el que se pone al día: 10 m en 3 s) no es correr.
  const ponerseAlDia = secuencia([...repetir(0, 1), ...repetir(3.2, 3.1), ...repetir(0, 2)])
  // Bailando entre 2,4 y 2,6 m/s cada medio segundo: nunca sostenido, nunca corre.
  const baile = secuencia(Array.from({ length: 200 }, (_, i) => (Math.floor(i / 5) % 2 ? 2.6 : 2.4)))
  const cambios = (xs) => xs.reduce((n, x, i) => n + (i && x !== xs[i - 1] ? 1 : 0), 0)
  out.marcha = {
    andar: [...new Set(andar)],
    primeraCorridaS: primera / 10,
    sigueCorriendoA22: correr[140],
    dejaDeCorrerA19: correr[160],
    quietoA0: correr[correr.length - 1],
    cambiosCorrer: cambios(correr),
    ponerseAlDia: [...new Set(ponerseAlDia)],
    baile: [...new Set(baile)],
    reducido: [...new Set(secuencia(repetir(3, 20), true))],
  }
  out.paso = {
    quieto: L.pasoDeMarcha('quieto', 1, 17),
    andarLento: r2(L.pasoDeMarcha('andar', 0.6, 17)),
    andarDeCercaRapido: r2(L.pasoDeMarcha('andar', 3.2, 1)),
    correrDeLejos: r2(L.pasoDeMarcha('correr', 3, 17)),
    correrDeCerca: r2(L.pasoDeMarcha('correr', 4, 1)),
  }
}

// ---- 1 bis (24/12). Los ratos: al pararse, cada uno hace algo una vez; después, sólo con el mapa despierto por otra cosa.
{
  const nuevo = () => ({ andaDesde: NaN, en: 0, vez: 0, alPararse: false })
  // Anda `andaS` y se para `paradoS` (el mapa pinta cada 250 ms): cuándo (s desde la parada) y qué hace.
  const parada = (clave, esYo, andaS, paradoS, despierto = false) => {
    const s = nuevo()
    const hechos = []
    for (let t = 1000; t <= 1000 + (andaS + paradoS) * 1000; t += 250) {
      const andando = t < 1000 + andaS * 1000
      const n = L.ratoAlPararse(s, { clave, esYo, andando, despierto, ahora: t })
      if (n !== null) hechos.push([(t - 1000) / 1000 - andaS, n % 3])
    }
    return hechos
  }
  const claves = Array.from({ length: 30 }, (_, i) => `jugador-${i}`)
  const mios = claves.map((k) => parada(k, true, 10, 60))
  const suyos = claves.map((k) => parada(k, false, 10, 60))
  const enCorro = claves.map((k) => parada(k, false, 0, 600, true))
  out.ratos = {
    uno: [...mios, ...suyos].every((h) => h.length === 1),
    mio: [Math.min(...mios.map((h) => h[0][0])), Math.max(...mios.map((h) => h[0][0]))],
    suyo: [Math.min(...suyos.map((h) => h[0][0])), Math.max(...suyos.map((h) => h[0][0]))],
    cuales: [0, 1, 2].map((c) => mios.filter((h) => h[0][1] === c).length),
    pasoCorto: claves.flatMap((k) => parada(k, true, 3, 600)).length,
    dormido: claves.flatMap((k) => parada(k, false, 0, 600)).length,
    andando: claves.flatMap((k) => parada(k, true, 600, 0, true)).length,
    despiertoEn10Min: [Math.min(...enCorro.map((h) => h.length)), Math.max(...enCorro.map((h) => h.length))],
    repite: enCorro.some((h) => h.some((x, i) => i > 0 && x[1] === h[i - 1][1])),
  }
}

// ---- 1 ter (28/12). A qué atiende quien se para: al compañero de al lado; si no, al nodo o a la foto. Distancias en altos de cuerpo.
{
  const yo = { x: 0, y: 0, alto: 2 }
  const s = (tipo, x, y, clave = tipo) => ({ tipo, clave, x: x * 2, y: y * 2 })
  const a = (...sitios) => { const f = L.aQueAtiende(yo, sitios); return f && [f.clave, Math.round(f.rumbo)] }
  out.atiende = {
    // La Y de Mercator crece hacia el sur: norte = -y, este = +x.
    norte: a(s('nodo', 0, -3)),
    este: a(s('nodo', 3, 0)),
    sur: a(s('foto', 0, 3)),
    oeste: a(s('foto', -3, 0)),
    companeroAntes: a(s('nodo', 1, 0), s('companero', 0, -3)),
    masCercano: a(s('companero', 3, 0, 'lejos'), s('companero', 0, 2, 'cerca')),
    lejos: a(s('companero', 9, 0), s('nodo', 0, 9), s('foto', 9, 9)),
    encima: a(s('nodo', 0, 0.1)),
    nada: a(),
  }
}

// ---- 2. La ventana: a 0,6 m/s anda (antes hacía falta 0,9 y patinaba quieto); a 0,2 m/s, quieto.
{
  const v = (mps) => {
    const ms = []
    for (let t = 0; t <= 3000; t += 100) L.anadirMuestra(ms, { t, x: (t / 1000) * mps, y: 0 })
    return r2(L.velocidadPorVentana(ms, 3000))
  }
  out.ventana = { a06: v(0.6), a02: v(0.2), a13: v(1.3) }
}

// ---- 3. Un compañero: quieto 150 s (el mapa le repite el fix cada segundo) y luego se mueve. La velocidad máxima de su
// punto (fotogramas de 100 ms) y cuándo llega.
function compa(pasos, hasta = 400000) {
  const fu = new F.FuentePosicion()
  let i = 0
  let ultimo = null
  let prev = null
  let vMax = 0
  let fundido = 1
  const llegadas = []
  for (let t = 0; t <= hasta; t += 100) {
    while (i < pasos.length && pasos[i].t <= t) {
      ultimo = pasos[i]
      llegadas.push(null)
      i += 1
    }
    if (ultimo && t % 1000 === 0) fu.fijar('C', 'jugador', ultimo.p, t)
    const p = fu.real('C', t)
    if (prev && p) {
      const v = F.metrosEntre(prev, p) / 0.1
      if (v < 50) vMax = Math.max(vMax, v)
    }
    if (p && ultimo && llegadas[llegadas.length - 1] === null && F.metrosEntre(p, ultimo.p) < 0.05) llegadas[llegadas.length - 1] = (t - ultimo.t) / 1000
    fundido = Math.min(fundido, fu.desvanecer('C', t))
    prev = p
  }
  return { vMax: r2(vMax), llegaEnS: llegadas[llegadas.length - 1], fundido: r2(fundido) }
}
{
  const quieto = [{ t: 0, p: en(0, 0) }]
  out.compa = {
    // 39 m (andaba 1,3 m/s) tras 150 s quieto: antes 3,2 m/s en 12 s.
    m39: compa([...quieto, { t: 150000, p: en(39, 0) }]),
    // Latido de 90 s y 30 m por latido (0,33 m/s): anda despacio (0,6 m/s) en vez de patinar quieto 89 s.
    lento: compa([...quieto, { t: 90000, p: en(30, 0) }, { t: 180000, p: en(60, 0) }]),
    // 200 m en 30 s: a pie no se llega -> fundido, sin deslizar.
    m200: compa([...quieto, { t: 30000, p: en(200, 0) }]),
    // Corriendo 3 m/s con latido de 60 s: 180 m, se desliza (no es teleport).
    m180: compa([...quieto, { t: 30000, p: en(0, 30) }, { t: 90000, p: en(180, 30) }]),
    // 10 min sin señal y 300 m: fundido.
    offline: compa([...quieto, { t: 30000, p: en(0, 30) }, { t: 630000, p: en(300, 30) }], 700000),
  }
}

// ---- 4. Andando, un fix suelto que retrocede (ruido) no para el ancla; dos seguidos, sí. El mismo fix repetido no cuenta.
{
  const S = ent.cargar('src/player/avatares/movimientoSuave.ts')
  const andar = (pasosE) => {
    const an = new S.Anclas()
    an.fijar('A', en(0, 0), 5)
    an.fijar('A', en(12, 0), 5) // sale del ruido (>= 2 × 5 m): echa a andar
    let a = null
    for (const e of pasosE) {
      a = an.fijar('A', en(e, 0), 5)
      an.fijar('A', en(e, 0), 5) // el mapa repite el mismo fix
    }
    return r2((a.lon - base.lon) * mLon)
  }
  out.anclas = { unoAtras: andar([13.5, 13, 14.6, 16]), dosAtras: andar([13.5, 13, 12.8, 16]) }
}

process.stdout.write(JSON.stringify(out))
