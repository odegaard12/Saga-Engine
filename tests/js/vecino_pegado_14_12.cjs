// 14/12/2026 (iPhone: «en 2D mi retrato pisa al de la otra jugadora, a ~40 px; en 3D ella sale como retrato pegado a mi cuerpo»):
// un vecino a 0-6 m de ti, de z16 a z20 y con la cámara cenital o inclinada 60°. Mide la distancia EN PANTALLA entre su retrato y tu pie
// (ANTES: sólo los 6 m fijos; DESPUÉS: `separacionYoM`, un retrato o un aro de cuerpo). Lo comprueba tests/test_vecino_pegado_14_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const J = ent.cargar('src/player/components/jugadoresEnMapa.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')

const base = { lat: 42.71, lon: -3.69 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const out = []
for (const incl of [0, 60]) {
  const cI = Math.cos((incl * Math.PI) / 180)
  for (const z of [16, 17.5, 19, 20]) {
    for (const d of [0, 1, 3, 6]) {
      const yo = base
      const otro = { lat: base.lat + d / mLat, lon: base.lon }
      const retratoPx = J.anchoDeRetratoPx(z)
      const cuerpoPx = L.huellaDeCuerpoPx(z, base.lat)
      const mpp = J.metrosPorPixel(z, base.lat)
      const filas = {}
      for (const despues of [false, true]) {
        const vista = incl ? { inclinacion: (incl * Math.PI) / 180, rumbo: 0 } : undefined
        const r = F.apartadosDelMundo({
          yo, otros: [{ id: 'b', real: otro }], postes: [], separacionM: F.SEPARACION_FIJA_M, vista,
          ...(despues ? { separacionYoM: Math.ceil(Math.max(retratoPx, cuerpoPx) * mpp * 2) / 2 } : {}),
        }).get('b')
        const dn = d + r.norte
        const px = Math.hypot(r.este / mpp, (dn * cI) / mpp)
        filas[despues ? 'despues' : 'antes'] = Math.round(px)
      }
      out.push({ incl, z, d, ...filas, minPx: Math.round(Math.max(retratoPx, cuerpoPx)) })
    }
  }
}
console.log(JSON.stringify(out))
