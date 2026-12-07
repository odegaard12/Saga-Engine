// 07/12: el agrupado de fotos de campo de lejos (mapa/agruparFotos.ts). Lo comprueba tests/test_agrupar_fotos_07_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const m = ent.cargar('src/player/components/mapa/agruparFotos.ts')
const base = { lat: 42.7, lon: -8.7 }
const mLat = 111320
const mLon = 111320 * Math.cos((base.lat * Math.PI) / 180)
const en = (x, y, fotos) => ({ lat: base.lat + y / mLat, lon: base.lon + x / mLon, fotos })
const resumen = (gs) => gs.map((g) => ({ sitios: g.sitios, fotos: g.fotos }))
const out = {}

out.constantes = { suelta: m.ZOOM_FOTOS_SUELTAS, abrir: m.ZOOM_AL_ABRIR_GRUPO, metros: m.DISTANCIA_DE_GRUPO_M }
// 1 foto: un sitio solo, nunca grupo.
out.una = resumen(m.agruparSitiosDeFotos([en(0, 0, 1)], 12))
// 2 fotos en dos sitios a 90 m / a 110 m (norte-sur y este-oeste).
out.a90 = resumen(m.agruparSitiosDeFotos([en(0, 0, 1), en(0, 90, 1)], 12))
out.a110 = resumen(m.agruparSitiosDeFotos([en(0, 0, 1), en(110, 0, 1)], 12))
// Con el zoom de suelta (13) o más, nada se agrupa; justo por debajo, sí.
out.z13 = resumen(m.agruparSitiosDeFotos([en(0, 0, 1), en(0, 90, 1)], 13))
out.z1299 = resumen(m.agruparSitiosDeFotos([en(0, 0, 1), en(0, 90, 1)], 12.99))
out.z17 = resumen(m.agruparSitiosDeFotos([en(0, 0, 1), en(0, 90, 1)], 17))
// 25 fotos en 7 sitios (los del prototipo): tres grupos (9, 7 y 6 fotos) y un sitio suelto.
const sitios = [
  [0, 0, 5], [60, 20, 4], [-40, 150, 3], [400, 300, 4], [450, 330, 3], [-500, -250, 3], [-520, -190, 3],
].map(([x, y, n]) => en(x, y, n))
const g25 = m.agruparSitiosDeFotos(sitios, 12)
out.v25 = { grupos: resumen(g25), totalFotos: sitios.reduce((t, s) => t + s.fotos, 0), enGrupos: g25.reduce((t, g) => t + g.fotos, 0) }
// El centro del grupo cae entre sus sitios, más cerca del que tiene más fotos.
out.centro = { lat: g25[0].lat, lon: g25[0].lon, entreLat: [sitios[0].lat, sitios[1].lat], entreLon: [sitios[0].lon, sitios[1].lon] }
// Vacío.
out.vacio = m.agruparSitiosDeFotos([], 5)
process.stdout.write(JSON.stringify(out))
