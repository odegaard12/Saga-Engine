// 16/12/2026: orden de profundidad del cartel de foto respecto a TU cuerpo al ampliar y girar, con las funciones REALES (y la regla vieja, copiada,
// para el «antes»). La cámara mira al rumbo; `fondo` = lo que estás más lejos que la placa (+: la placa queda DELANTE de ti, te tapa).
// Con la placa apartada, se cuenta por fotograma (zoom 16-20 con el rumbo fijo, y rumbo 0-360 con el zoom fijo) cuántas veces cambia delante/detrás
// mientras te solapa en pantalla, y cuántos fotogramas te tapa. Antes: cambia y te tapa; ahora: nunca te tapa ni cambia.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const C = ent.cargar('src/player/components/mapa/cartelDeFoto.ts')
const LAT = 42.7

// La regla de 15/12 (rampa que cruzaba tu profundidad con la placa algo por delante).
function viejo(c, rumbo, medio, h) {
  const fe = Math.sin(rumbo), fn = Math.cos(rumbo)
  const fondo = c.este * fe + c.norte * fn
  const lado = Math.abs(c.este * fn - c.norte * fe)
  const cuanto = Math.max(0, h - Math.abs(fondo)) * Math.min(1, Math.max(0, (medio + 2 * h - lado) / h))
  return { este: fe * cuanto, norte: fn * cuanto }
}

function medir(regla, desplazamientos) {
  const r = { fotogramas: 0, tapa: 0, cambios: 0 }
  const pasa = (c0, rumbo, zoom, hist) => {
    const medio = (C.LADO_FOTO_PX / 2) * C.metrosPorPxDeTarjeta(zoom, LAT)
    const h = C.holguraCartelCuerpoM(zoom, LAT)
    const a = regla(c0, rumbo, medio, h)
    const c = { este: c0.este - a.este, norte: c0.norte - a.norte }
    const fondo = c.este * Math.sin(rumbo) + c.norte * Math.cos(rumbo)
    const lado = Math.abs(c.este * Math.cos(rumbo) - c.norte * Math.sin(rumbo))
    if (lado > medio + C.RADIO_CUERPO_M * C.escalaDeCartel(zoom, LAT)) return // no se solapan en pantalla
    r.fotogramas++
    const delante = fondo > 0.05 // más de 5 cm por delante
    if (delante) r.tapa++
    if (hist.prev !== null && hist.prev !== delante) r.cambios++
    hist.prev = delante
  }
  for (const [de, dn] of desplazamientos) {
    for (let g = 0; g < 360; g += 45) {
      const h = { prev: null }
      for (let z = 16; z <= 20; z += 0.01) pasa({ este: de, norte: dn }, (g * Math.PI) / 180, z, h)
    }
    for (const z of [16, 17, 18, 19, 20]) {
      const h = { prev: null }
      for (let g = 0; g <= 360; g += 0.5) pasa({ este: de, norte: dn }, (g * Math.PI) / 180, z, h)
    }
  }
  return r
}
// Dónde está tu cuerpo respecto a la placa (m este/norte): encima, y a 1-5 m en cada dirección (la placa clavada cerca de ti).
const casos = []
for (const d of [0, 1, 2, 3, 5]) for (const a of [0, 90, 180, 270]) casos.push([d * Math.sin((a * Math.PI) / 180), d * Math.cos((a * Math.PI) / 180)])
const out = { antes: medir(viejo, casos), ahora: medir((c, r, m, h) => C.apartadoDelCuerpo(c, r, m, h), casos) }

// 2D: la tarjeta sube sobre tu retrato (punta a un retrato o más por encima, hacia arriba en pantalla) con la misma holgura que el 3D.
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
out.dosD = { peorHuecoPx: Infinity, saltoPx: 0, mismaHolgura: true, mismoTamanoPx: 0 }
for (let z = 12; z <= 20; z += 0.25) {
  const mpp = L.metrosPorPixel(z, LAT)
  const a = C.apartadoDeMiniatura({ este: 0, norte: 0 }, 0, z, LAT)
  const radioPx = L.ladoDeRetratoPx(z) / 2
  out.dosD.peorHuecoPx = Math.min(out.dosD.peorHuecoPx, a.norte / mpp - radioPx)
  out.dosD.mismaHolgura = out.dosD.mismaHolgura && Math.abs(C.holguraCartelCuerpoM(z, LAT) - a.norte) < 1e-9
  // tamaño de la tarjeta 3D en pantalla (metros por px de tarjeta × lado) = el de la miniatura (lado × tamaño del icono)
  const px3d = (C.LADO_FOTO_PX * C.metrosPorPxDeTarjeta(z, LAT)) / mpp
  const px2d = C.LADO_FOTO_PX * ent.cargar('src/player/components/mapa/capas.ts').tamanoFoto(z)
  out.dosD.mismoTamanoPx = Math.max(out.dosD.mismoTamanoPx, Math.abs(px3d - px2d))
}
for (const k of ['peorHuecoPx', 'mismoTamanoPx']) out.dosD[k] = Math.round(out.dosD[k] * 100) / 100
// a un lado / lejos: nada se mueve
out.dosD.lejos = C.apartadoDeMiniatura({ este: 0, norte: -50 }, 0, 17, LAT)
process.stdout.write(JSON.stringify(out))
