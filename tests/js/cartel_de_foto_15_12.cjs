// 15/12/2026 (el dueño elige la propuesta A): la foto es un CARTEL clavado en su coordenada, sólido como los cuerpos. Con las funciones REALES
// (cartelDeFoto.ts y las curvas de lodAvatares.ts) mide:
//   exacta: cuánto se aparta de su coordenada el cartel de una foto de campo sola (m), z16-20;
//   porSitio: cuántos postes y cuántas fotos en cada uno (8 de campo, 3 de un nodo), z16-20;
//   peana: carteles de un nodo dentro de su peana, z16-20;
//   alto, alza: cuánto sube la foto por encima de quien está en su sitio (3D, en cuerpos; 2D, px de miniatura).
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const C = ent.cargar('src/player/components/mapa/cartelDeFoto.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const capas = ent.cargar('src/player/components/mapa/capas.ts')

const LAT = 42.71
const foto = { lat: LAT, lon: -3.69 }
const kLon = 111320 * Math.cos((LAT * Math.PI) / 180)
const en = (e, n) => ({ lat: foto.lat + n / 111320, lon: foto.lon + e / kLon })
const em = (p) => [(p.lon - foto.lon) * kLon, (p.lat - foto.lat) * 111320]
const ZOOMS = [16, 16.5, 17, 17.5, 18, 18.5, 19, 19.5, 20]
const fotos = (n) => Array.from({ length: n }, (_, i) => ({ id: 'f' + i, url: 'u' + i }))
const out = { exacta: 0, plano: 0, peana: 0, porSitio: [] }

for (const z of ZOOMS) {
  const r = C.radioDeCartelM(z, LAT)
  const [solo] = C.sitiosDeCarteles([{ ...foto, nodo: false, grupo: 0, fotos: fotos(1) }], z, LAT)
  out.exacta = Math.max(out.exacta, Math.hypot(...em(solo)))
  for (const plano of [false, true]) {
    const s = C.sitiosDeCarteles([{ ...foto, nodo: false, grupo: 0, fotos: fotos(8) }, { ...foto, nodo: true, grupo: 1, fotos: fotos(3) }], z, LAT, plano)
    out.porSitio.push(s.map((c) => c.cuantas).join())
    out.exacta = Math.max(out.exacta, Math.hypot(...em(s[0])))
    const d = Math.hypot(...em(s[1]))
    if (plano) out.plano = Math.max(out.plano, Math.abs(d - capas.PILA_AL_ESTE_M))
    else if (d < J.radioDePeanaM(z, LAT) + r - 1e-6) out.peana += 1
  }
}

// 26/12: las cercanas, en un solo poste; el poste no se mueve al llegar una foto nueva.
{
  const A = ent.cargar('src/player/components/mapa/agruparFotos.ts')
  const f = (id, e, n, created_at) => ({ id, ...en(e, n), created_at })
  // Como llegan del servidor: la más nueva primero.
  const lista = [f('nueva', 20, 5, 4), f('c', 200, 0, 3), f('b', 0, 30, 2), f('a', 0, 0, 1)]
  const r = A.fotosPorPoste(lista, [])
  const antes = A.fotosPorPoste(lista.slice(1), [])
  const conNodo = A.fotosPorPoste(lista, [en(10, 0), en(210, 0)])
  out.postes = {
    grupos: r.map((p) => p.fotos.map((x) => x.id)), quieto: r[0].lat === antes[0].lat && r[0].lon === antes[0].lon, sitio: em(r[0]),
    nodo: conNodo.map((p) => [p.nodo, p.fotos.map((x) => x.id)]), nodoSitio: em(conNodo[0]), nada: A.fotosPorPoste([], []).length,
  }
}

// 23/12: la foto en alto por encima de quien está en su sitio, y la miniatura apoyada en tu retrato.
const H = 10 // la altura dibujada de un cuerpo (m)
const alto = (...d) => C.alturaDeCartelM(d, H) / H
out.alto = { nadie: alto(), encima: alto(0), alLado: alto(4.5), enElCorro: alto(15), lejos: alto(22), corro: alto(0, 4.5, 22) }
out.altoSalto = 0
for (let d = 0; d < 20; d += 0.1) out.altoSalto = Math.max(out.altoSalto, Math.abs(alto(d + 0.1) - alto(d)))
out.alza = {}
for (const z of [17, 18.5, 20]) {
  const px = (d) => C.alzaDeMiniaturaPx(z, d, LAT)
  out.alza[`z${z}`] = { encima: px(0), retrato: L.ladoDeRetratoPx(z) / 2 / capas.tamanoFoto(z), lejos: px(200 * L.metrosPorPixel(z, LAT)) }
}
out.nombres = { foto: C.leerIconoDeFoto('foto-a-b'), pila: C.leerIconoDeFoto('pila-a-b-3'), mala: C.leerIconoDeFoto('tallo-16') }
out.tamano = {}
for (const z of [12, 15, 17, 18.5, 20]) out.tamano[`z${z}`] = Math.round(capas.tamanoFoto(z) * C.LADO_FOTO_PX)
process.stdout.write(JSON.stringify(out))
