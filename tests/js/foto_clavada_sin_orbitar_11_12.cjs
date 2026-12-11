// 11/12/2026 (tarde, Óscar en el iPhone: «las fotos giran alrededor del personaje, no están fijas; si amplío o desamplío se mueve»).
// Mide, con la fuente REAL (FuentePosicion) y la escena del arnés `sim/playwright-bench/harness/mapa-jugador`, dónde cae la foto de cada
// compañero (`dibujo`) respecto a su coordenada real, barriendo zoom 13-19,5, rumbo 0-315° (a pasos de 15° como los cuantiza el mapa)
// e inclinación 0/45/65°. Por escena: `mueve` = lo más que se aparta de su coordenada (m) y `deriva` = lo más que cambia su sitio en
// el SUELO (m) entre dos vistas cualesquiera: 0 = clavada al mismo punto del suelo con cualquier zoom, giro e inclinación.
// Con DETALLE=1 imprime una fila por vista. Lo comprueba tests/test_foto_clavada_sin_orbitar_11_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const LAT = 42.6
const LON = -8.7
const mLat = 111320
const mLon = (lat) => 111320 * Math.cos((lat * Math.PI) / 180)
const grados = (g) => (g * Math.PI) / 180
const r2 = (x) => Math.round(x * 100) / 100
const etapas = Array.from({ length: 12 }, (_, i) => ({ lat: LAT + i * 0.00045 * (i % 2 ? 1 : 0.6) + 0.0002 * Math.sin(i), lon: LON + i * 0.0007 }))
const EN_JUEGO = 4
const R = 30
const yoP = { lat: etapas[EN_JUEGO].lat + 0.00008, lon: etapas[EN_JUEGO].lon - 0.00008 }
const en = (p, e, n) => ({ lat: p.lat + n / mLat, lon: p.lon + e / mLon(p.lat) })
const metros = (a, b) => [(b.lon - a.lon) * mLon(a.lat), (b.lat - a.lat) * mLat]
// Escenas: compañeros (m este, m norte) desde TU posición, y desde dónde se mide (`desde`: tú, o un punto lejos de todo).
const LEJOS = { lat: LAT - 0.004, lon: LON + 0.004 }
const ESCENAS = {
  solo_lejos: { desde: LEJOS, otros: [[0, 0]], yo: false },
  uno_en_el_halo: { desde: yoP, otros: [[3, 2]] },
  dos_en_el_halo: { desde: yoP, otros: [[3, 2], [-2, 4]] },
  cinco_en_el_halo: { desde: yoP, otros: [[3, 2], [-2, 4], [6, -3], [-5, -5], [8, 6]] },
  dos_juntos_lejos: { desde: LEJOS, otros: [[0, 0], [3, 2]], yo: false },
  cinco_lejos: { desde: LEJOS, otros: [[0, 0], [2, 3], [-3, 1], [4, -2], [55, -65]], yo: false },
  esc5: { desde: yoP, otros: [[3, 2], [-2, 4], [70, 35], [-90, -45]] },
  esc10: { desde: yoP, otros: [[2, 3], [-3, 1], [4, -2], [-4, -5], [9, 8], [60, -70], [-80, 60], [140, 20], [-30, -130]] },
}
const ZOOMS = [13, 14, 15, 16, 17, 17.5, 18, 18.5, 19, 19.5]
const PITCHS = [0, 45, 65]
const RUMBOS = Array.from({ length: 24 }, (_, i) => i * 15)

function colocar(z, escena) {
  const fu = new F.FuentePosicion()
  fu.postes = etapas.map((p, i) => ({ ...p, monedaPx: J.radioDeMonedaPx(i < EN_JUEGO ? 'hecho' : i === EN_JUEGO ? 'actual' : i === EN_JUEGO + 1 ? 'siguiente' : 'pendiente'), toquePx: 36, ...(i === EN_JUEGO ? { entrada: { ...p, m: R } } : {}) }))
  fu.separacionM = F.SEPARACION_FIJA_M // lo que le da el mapa (`ponerSeparacion`): metros del suelo fijos
  fu.peanaM = J.radioDePeanaM(z, LAT)
  J.medirMonedas(z, LAT, fu.monedas)
  const h = J.huellasDelHaloM(z, LAT)
  fu.halo = { radioM: (r) => J.radioDelHaloM(z, r, LAT), huellaTresM: h.tres, huellaDosM: h.dos, aroM: h.aro, retratoM: h.retrato, podioM: h.podio, piesM: h.pies }
  // Los demás, con las medidas del zoom de referencia (lo que hace `ponerSeparacion` del mapa).
  const ZREF = 17.5
  const hr = J.huellasDelHaloM(ZREF, LAT)
  const monedasRef = { mpp: 0, escala: 0, retratoPx: 0 }
  J.medirMonedas(ZREF, LAT, monedasRef)
  fu.fijo = { peanaM: J.radioDePeanaM(ZREF, LAT), monedas: monedasRef, halo: { radioM: (r) => J.radioDelHaloM(ZREF, r, LAT), huellaTresM: hr.tres, huellaDosM: hr.dos, aroM: hr.aro, retratoM: hr.retrato, podioM: hr.podio, piesM: hr.pies } }
  fu.pesoMoneda = () => 1 // la vista 2D de las monedas: con `fijo` no cambia el reparto
  fu.pesoCuerpo = () => 1
  fu.reducido = true
  // El mapa ya no le da la cámara (inclinación ni rumbo): `inclinacion` y `rumbo` sólo se barren para comprobar que no importan.
  if (escena.yo !== false) fu.fijar('yo', 'yo', yoP, 0)
  const ids = escena.otros.map(([e, n], i) => {
    const id = 'o' + String(i).padStart(2, '0')
    fu.fijar(id, 'jugador', en(escena.desde, e, n), 0)
    return id
  })
  fu.calcular(0)
  fu.calcular(100000)
  // Lo que ve el mapa: el punto de la foto (`dibujo`) o, en la burbuja «+N», el de la burbuja.
  return ids.map((id) => {
    const real = fu.real(id, 100000)
    const a = fu.abanico(id)
    return { id, real, dibujo: a ? { lat: a.lat, lon: a.lon } : fu.dibujo(id, 100000), burbuja: Boolean(a) }
  })
}

const out = {}
for (const [nombre, escena] of Object.entries(ESCENAS)) {
  let mueve = 0
  let deriva = 0
  let burbujas = 0
  const sitios = new Map() // id -> [{e, n}] en metros desde su real
  for (const z of ZOOMS)
    for (const incl of PITCHS)
      for (const rumbo of incl ? RUMBOS : [0]) {
        for (const o of colocar(z, escena)) {
          const [e, n] = metros(o.real, o.dibujo)
          mueve = Math.max(mueve, Math.hypot(e, n))
          burbujas += o.burbuja ? 1 : 0
          if (!sitios.has(o.id)) sitios.set(o.id, [])
          sitios.get(o.id).push({ e, n })
          if (process.env.DETALLE) console.error(nombre, z, incl, rumbo, o.id, r2(e), r2(n), o.burbuja ? 'burbuja' : '')
        }
      }
  for (const lista of sitios.values())
    for (const a of lista) for (const b of lista) deriva = Math.max(deriva, Math.hypot(a.e - b.e, a.n - b.n))
  out[nombre] = { mueve: r2(mueve), deriva: r2(deriva), burbujas }
}
process.stdout.write(JSON.stringify(out))
