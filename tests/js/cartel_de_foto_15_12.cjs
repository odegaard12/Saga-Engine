// 15/12/2026 (el dueño elige la propuesta A): la foto es un CARTEL clavado en su coordenada, sólido como los cuerpos. Con las funciones REALES
// (cartelDeFoto.ts y las curvas de lodAvatares.ts) mide:
//   exacta: cuánto se aparta de su coordenada el cartel de una foto de campo sola (m), z16-20;
//   pisados: pares de carteles de un mismo sitio (8 de campo, 8 de un nodo) a menos de dos huellas, z16-20;
//   peana: carteles de un nodo dentro de su peana, z16-20;
//   huellaMal: huellas (para el reparto de cuerpos) fuera del sitio de su cartel o con otro radio.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const C = ent.cargar('src/player/components/mapa/cartelDeFoto.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')

const LAT = 42.71
const foto = { lat: LAT, lon: -8.69 }
const kLon = 111320 * Math.cos((LAT * Math.PI) / 180)
const en = (e, n) => ({ lat: foto.lat + n / 111320, lon: foto.lon + e / kLon })
const em = (p) => [(p.lon - foto.lon) * kLon, (p.lat - foto.lat) * 111320]
const ZOOMS = [16, 16.5, 17, 17.5, 18, 18.5, 19, 19.5, 20]
const fotos = (n) => Array.from({ length: n }, (_, i) => ({ id: 'f' + i, url: 'u' + i }))
const out = { exacta: 0, pisados: 0, peana: 0, huellaMal: 0 }

for (const z of ZOOMS) {
  const r = C.radioDeCartelM(z, LAT)
  const [solo] = C.sitiosDeCarteles([{ ...foto, nodo: false, grupo: 0, fotos: fotos(1) }], z, LAT)
  out.exacta = Math.max(out.exacta, Math.hypot(...em(solo)))
  for (const nodo of [false, true]) {
    const s = C.sitiosDeCarteles([{ ...foto, nodo, grupo: 0, fotos: fotos(8) }], z, LAT).map(em)
    for (let a = 0; a < s.length; a += 1) {
      if (nodo && Math.hypot(...s[a]) < J.radioDePeanaM(z, LAT) + r - 1e-6) out.peana += 1
      for (let b = a + 1; b < s.length; b += 1) if (Math.hypot(s[a][0] - s[b][0], s[a][1] - s[b][1]) < 2 * r - 1e-6) out.pisados += 1
    }
  }
}

// La huella para el reparto (obstáculo fijo): en el sitio del cartel y con su radio.
for (const z of ZOOMS) {
  const g = [{ ...foto, nodo: true, grupo: 0, fotos: fotos(3) }]
  const h = C.huellasDeCarteles(g, z, LAT)
  const s = C.sitiosDeCarteles(g, z, LAT)
  if (h.length !== s.length || h.some((x, i) => x.lat !== s[i].lat || x.lon !== s[i].lon || x.radioM !== C.radioDeCartelM(z, LAT))) out.huellaMal += 1
}
out.nombres = { foto: C.leerIconoDeFoto('foto-a-b'), pila: C.leerIconoDeFoto('pila-a-b-3'), mala: C.leerIconoDeFoto('tallo-16') }
out.tamano = {}
const capas = ent.cargar('src/player/components/mapa/capas.ts')
for (const z of [12, 15, 17, 18.5, 20]) out.tamano[`z${z}`] = Math.round(capas.tamanoFoto(z) * C.LADO_FOTO_PX)
process.stdout.write(JSON.stringify(out))
