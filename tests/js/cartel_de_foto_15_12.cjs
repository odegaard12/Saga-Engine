// 15/12/2026 (el dueño elige la propuesta A): la foto es un CARTEL clavado en su coordenada, sólido como los cuerpos. Con las funciones REALES
// (cartelDeFoto.ts y las curvas de lodAvatares.ts) mide:
//   exacta: cuánto se aparta de su coordenada el cartel de una foto de campo sola (m), z16-20;
//   pisados: pares de carteles de un mismo sitio (8 de campo, 8 de un nodo) a menos de dos huellas, z16-20;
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
const out = { exacta: 0, pisados: 0, peana: 0 }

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

// 26/12: cada foto donde se hizo, separadas solo lo justo.
{
  const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1])
  const reales = [{ este: 0, norte: 0 }, { este: 18, norte: 5 }, { este: -9, norte: 12 }, { este: 0, norte: 0 }]
  const p = C.acomodarFotos(reales)
  const minimo = (l) => Math.min(...l.flatMap((q, i) => l.slice(i + 1).map((r) => d(q, r))))
  const iguales = C.acomodarFotos(Array.from({ length: 8 }, () => ({ este: 0, norte: 0 })))
  const tres = C.acomodarFotos(reales.slice(0, 1).concat(reales.slice(0, 1), reales.slice(0, 1)))
  let salto = 0
  for (let m = 22; m < 60; m += 0.25) C.acomodarFotos(reales, m).forEach((q, i) => (salto = Math.max(salto, d(q, C.acomodarFotos(reales, m + 0.25)[i]))))
  out.acomodo = {
    tresCorrida: Math.max(...tres.map((q) => d(q, [0, 0]))),
    sola: C.acomodarFotos([{ este: 0, norte: 0 }])[0], minimo: minimo(p), corrida: Math.max(...p.map((q, i) => d(q, [reales[i].este, reales[i].norte]))),
    ochoMinimo: minimo(iguales), ochoCorrida: Math.max(...iguales.map((q) => d(q, [0, 0]))), lejos: C.acomodarFotos([{ este: 0, norte: 0 }, { este: 30, norte: 0 }])[1], salto,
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
