// 15/12/2026 (el dueño: «un jugador no puede estar dentro de otro; deben ser sólidos; pegados sí, fundidos no»; y por la noche: «si uno
// está más al norte / más adelante que yo, tiene que verse más adelante»). `separarPorFranjas`: nadie a menos de la separación (tú no te
// mueves), también con todos en el mismo punto; el orden norte-sur / este-oeste de todos los pares, igual que el real; nadie dentro de
// un obstáculo fijo (la foto). Lo comprueba tests/test_cuerpos_solidos_15_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const yo = { lat: 42.71, lon: -3.69 }
const kLon = 111320 * Math.cos((yo.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: yo.lat + n / 111320, lon: yo.lon + e / kLon })
const aM = (q) => ({ e: (q.lon - yo.lon) * kLon, n: (q.lat - yo.lat) * 111320 })

function medir(gente, sep, obstaculos = [], conYo = true) {
  const r = F.separarPorFranjas(conYo ? yo : null, gente, sep, obstaculos)
  const p = [...(conYo ? [{ r: { e: 0, n: 0 }, d: { e: 0, n: 0 } }] : []), ...gente.map((g) => { const a = r.get(g.id); const q = aM(g.real); return { r: q, d: { e: q.e + a.este, n: q.n + a.norte } } })]
  let m = Infinity
  let cruces = 0
  for (let a = 0; a < p.length; a += 1)
    for (let b = a + 1; b < p.length; b += 1) {
      m = Math.min(m, Math.hypot(p[a].d.e - p[b].d.e, p[a].d.n - p[b].d.n))
      for (const k of ['e', 'n']) if (Math.abs(p[a].r[k] - p[b].r[k]) > 0.01 && Math.sign(p[a].r[k] - p[b].r[k]) !== Math.sign(p[a].d[k] - p[b].d[k])) cruces += 1
    }
  const fuera = Math.min(...obstaculos.flatMap((o) => p.slice(conYo ? 1 : 0).map((q) => Math.hypot(q.d.e - aM(o).e, q.d.n - aM(o).n) - o.radioM - sep / 2)), Infinity)
  return { minimo: Math.round(m * 1000) / 1000, cruces, fueraDeObstaculos: Math.round(fuera * 1000) / 1000 }
}
const quince = Array.from({ length: 14 }, (_, i) => ({ id: 'j' + i, real: en(Math.cos(i) * 2, Math.sin(i * 1.7) * 2) }))
const out = {
  // dos a 0,5 m reales (el caso de la captura) con la separación de z19
  sep19: L.separacionEntreCuerposM(19, yo.lat),
  dosMedioMetro: medir([{ id: 'a', real: en(0.5, 0) }], L.separacionEntreCuerposM(19, yo.lat)),
  mismoPunto: medir([{ id: 'a', real: yo }, { id: 'b', real: yo }, { id: 'c', real: yo }], 7),
  quinceEnDosMetros: medir(quince, 7),
  // en fila hacia el norte, a 1 m, sin ti: el de delante sigue delante
  fila: medir(Array.from({ length: 5 }, (_, i) => ({ id: 'f' + i, real: en(0, 20 + i) })), 7, [], false),
  // con la foto (un obstáculo fijo de 3 m) en medio del grupo
  conFoto: medir(quince, 7, [{ ...en(1, 1), radioM: 3 }]),
  lejosNoSeMueven: [...F.separarPorFranjas(yo, [{ id: 'a', real: en(30, 0) }], 7).values()][0],
  // tú no te mueves: el inflado sale de ti (k = 7 / 2 = 3,5 para uno a 2 m al norte)
  unoAlNorte: [...F.separarPorFranjas(yo, [{ id: 'a', real: en(0, 2) }], 7).values()][0],
  radio: L.RADIO_CUERPO_M,
  aire: L.AIRE_ENTRE_CUERPOS_M,
}
process.stdout.write(JSON.stringify(out))
