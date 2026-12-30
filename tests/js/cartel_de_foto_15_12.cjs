// 15/12/2026 (el dueño elige la propuesta A): la foto, clavada en su coordenada. Con las funciones REALES (cartelDeFoto.ts y las curvas de lodAvatares.ts) mide:
//   exacta: cuánto se aparta de su coordenada una foto (m); porSitio: cuántos postes, de qué nodo cuelga cada uno y cuántas fotos lleva;
//   alza: cuánto sube la miniatura (2D) por encima de tu retrato si estás en su sitio (px de miniatura). La vista 3D, en foto_en_3d_29_12.cjs.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const C = ent.cargar('src/player/components/mapa/cartelDeFoto.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const capas = ent.cargar('src/player/components/mapa/capas.ts')

const LAT = 42.71
const foto = { lat: LAT, lon: -3.69 }
const kLon = 111320 * Math.cos((LAT * Math.PI) / 180)
const en = (e, n) => ({ lat: foto.lat + n / 111320, lon: foto.lon + e / kLon })
const em = (p) => [(p.lon - foto.lon) * kLon, (p.lat - foto.lat) * 111320]
const fotos = (n) => Array.from({ length: n }, (_, i) => ({ id: 'f' + i, url: 'u' + i }))
const out = {}
{
  const s = C.sitiosDeCarteles([{ ...foto, nodo: -1, fotos: fotos(8) }, { ...foto, nodo: 4, fotos: fotos(3) }])
  out.porSitio = s.map((c) => [c.nodo, c.grupo, c.cuantas])
  out.exacta = Math.max(...s.map((c) => Math.hypot(...em(c))))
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

// 23/12: la miniatura, apoyada en tu retrato.
out.alza = {}
for (const z of [17, 18.5, 20]) {
  const px = (d) => C.alzaDeMiniaturaPx(z, d, LAT)
  out.alza[`z${z}`] = { encima: px(0), retrato: L.ladoDeRetratoPx(z) / 2 / capas.tamanoFoto(z), lejos: px(200 * L.metrosPorPixel(z, LAT)) }
}
out.nombres = { foto: C.leerIconoDeFoto('foto-a-b'), pila: C.leerIconoDeFoto('pila-a-b-3'), prendida: C.leerIconoDeFoto(C.iconoDePrendida('a-b', 1)), mala: C.leerIconoDeFoto('tallo-16') }
out.tamano = {}
for (const z of [12, 15, 17, 18.5, 20]) out.tamano[`z${z}`] = Math.round(capas.tamanoFoto(z) * C.LADO_FOTO_PX)
process.stdout.write(JSON.stringify(out))
