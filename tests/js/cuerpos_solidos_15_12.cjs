// 15/12/2026 (el dueño: «un jugador no puede estar dentro de otro; deben ser sólidos; pegados sí, fundidos no»). `separarCuerpos`:
// nadie a menos de la separación (tú no te mueves), también con todos en el mismo punto. Lo comprueba tests/test_cuerpos_solidos_15_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const yo = { lat: 42.71, lon: -8.69 }
const kLon = 111320 * Math.cos((yo.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: yo.lat + n / 111320, lon: yo.lon + e / kLon })

function minimo(gente, sep) {
  const r = F.separarCuerpos(yo, gente, sep)
  const p = [{ e: 0, n: 0 }, ...gente.map((g) => { const a = r.get(g.id); return { e: (g.real.lon - yo.lon) * kLon + a.este, n: (g.real.lat - yo.lat) * 111320 + a.norte } })]
  let m = Infinity
  for (let a = 0; a < p.length; a += 1) for (let b = a + 1; b < p.length; b += 1) m = Math.min(m, Math.hypot(p[a].e - p[b].e, p[a].n - p[b].n))
  return Math.round(m * 1000) / 1000
}
const cero = { este: 0, norte: 0 }
const out = {
  // dos a 0,5 m reales (el caso de la captura) con la separación de z19
  sep19: L.separacionEntreCuerposM(19, yo.lat),
  dosMedioMetro: minimo([{ id: 'a', real: en(0.5, 0), inicio: cero }], L.separacionEntreCuerposM(19, yo.lat)),
  mismoPunto: minimo([{ id: 'a', real: yo, inicio: cero }, { id: 'b', real: yo, inicio: cero }, { id: 'c', real: yo, inicio: cero }], 7),
  quinceEnDosMetros: minimo(Array.from({ length: 14 }, (_, i) => ({ id: 'j' + i, real: en(Math.cos(i) * 2, Math.sin(i * 1.7) * 2), inicio: cero })), 7),
  lejosNoSeMueven: [...F.separarCuerpos(yo, [{ id: 'a', real: en(30, 0), inicio: cero }], 7).values()][0],
  radio: L.RADIO_CUERPO_M,
  aire: L.AIRE_ENTRE_CUERPOS_M,
}
process.stdout.write(JSON.stringify(out))
