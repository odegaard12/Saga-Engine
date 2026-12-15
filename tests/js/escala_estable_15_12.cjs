// 15/12/2026 (revisión de la escala de los corros en `FuentePosicion`): la escala no cambia al hacer zoom (aunque el cartel cambie de sitio y de
// tamaño con él), no se rehace a cada fotograma con gente andando, `calcular` corre una vez por fotograma, encoger desde 1 también se anima
// y quien va dentro de un grupo no empuja a nadie. Lo comprueba tests/test_escala_estable_15_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const yo = { lat: 42.71, lon: -8.69 }
const kLon = 111320 * Math.cos((yo.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: yo.lat + n / 111320, lon: yo.lon + e / kLon })
const aM = (q) => ({ e: (q.lon - yo.lon) * kLon, n: (q.lat - yo.lat) * 111320 })
const corro = (k = 0) => Array.from({ length: 14 }, (_, i) => ({ id: 'j' + i, real: en(Math.cos(i) * 3 + k, Math.sin(i * 1.7) * 3) }))

function nueva(cabe = { radioM: 8, t: 1 }) {
  const f = new F.FuentePosicion()
  f.separacionM = 3
  f.separacionYoM = 3
  f.inflar = true
  f.separacionYoEnSuelo = true
  f.cabe = cabe
  f.reducido = true
  f.fijar('yo', 'yo', yo, 0)
  for (const g of corro()) f.fijar(g.id, 'jugador', g.real, 0)
  return f
}
const escalas = (f) => ['yo', ...corro().map((g) => g.id)].map((id) => f.escala(id))

// 1) dos zooms: el cartel en otro sitio y de otro tamaño (como `huellasDeCarteles` al zoom de ahora); su huella fija, la misma
const zoomA = nueva()
zoomA.obstaculosEscala = [{ ...en(0, 0.5), radioM: 4 }]
let t = 1000
const pasos = (f, n, cada = 400) => { for (let i = 0; i < n; i += 1) f.calcular((t += cada)) }
zoomA.obstaculosFijos = [{ ...en(0, 0.5), radioM: 4 }]
zoomA.escalaApartado = 1
pasos(zoomA, 5)
const antes = escalas(zoomA)
zoomA.obstaculosFijos = [{ ...en(40, 0), radioM: 0.8 }]
zoomA.escalaApartado = 0.2
pasos(zoomA, 5)
const despues = escalas(zoomA)

// 2) gente andando (1,4 m/s) a 60 fotogramas por segundo durante 2 s, y el mapa pidiendo `calcular` dos veces por fotograma
const anda = nueva()
let rehechas = 0
let calculos = 0
let s0 = null
let c0 = null
for (let i = 0; i < 120; i += 1) {
  t += 16.7
  if (i % 30 === 0) for (const g of corro(15 * (i / 30 + 1))) anda.fijar(g.id, 'jugador', g.real, t)
  for (const ahora of [t, t + 2]) {
    anda.calcular(ahora)
    if (anda.sObjetivo !== s0) { rehechas += 1; s0 = anda.sObjetivo }
    if (anda.calculadoEn !== c0) { calculos += 1; c0 = anda.calculadoEn }
  }
}

// 3) al encoger desde 1 (el corro deja de caber), el primer fotograma no salta a la escala nueva
const encoge = nueva({ radioM: 1000, t: 1 })
encoge.reducido = false
pasos(encoge, 30, 100)
const enUno = encoge.escala('j0')
encoge.cabe = { radioM: 6, t: 1 }
pasos(encoge, 1, 400)
const meta = encoge.sObjetivo.get('j0') ?? 1
pasos(encoge, 1, 16)
const tras16ms = encoge.escala('j0')

// 4) quien va dentro de un grupo no empuja: tú, b a 3 m al norte y a (en un grupo) entre los dos
function apartadoDeB(enGrupo) {
  const f = new F.FuentePosicion()
  f.separacionM = 7
  f.separacionYoM = 7
  f.inflar = true
  f.separacionYoEnSuelo = true
  f.reducido = true
  f.fijar('yo', 'yo', yo, 0)
  f.fijar('a', 'jugador', en(0, 1.5), 0)
  f.fijar('b', 'jugador', en(0, 3), 0)
  if (enGrupo) f.enGrupo = new Set(['a'])
  f.calcular(5000)
  const d = aM(f.dibujo('b', 5000))
  return Math.round((d.n - 3) * 1000) / 1000
}

process.stdout.write(JSON.stringify({
  antes, despues, rehechas, calculos, enUno, meta, tras16ms,
  bConAEnGrupo: apartadoDeB(true),
  bConASuelto: apartadoDeB(false),
}))
