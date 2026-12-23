// 15/12: la previsión de la carga (propuesta A): frase de lluvia o seco y «Ofrecido por …» según quién contestó.
// Imprime un JSON; lo mira tests/test_prevision_a_15_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const e = crearEntorno()
const t = e.cargar('src/player/components/TiempoDelJuego.tsx')
const base = new Date(2026, 11, 15, 11, 0, 0).getTime()
const horas = (lluvias, extra = {}) =>
  lluvias.map((mm, i) => ({ hora: base + i * 3600_000, temp: 13, cielo: 'nubes', prob_lluvia: mm ? 80 : 5, lluvia_mm: mm, racha: 20 + i * 2, viento: 12, dir: 225, ...extra }))
const tiempo = (h, mas = {}) => ({ disponible: true, actualizado: base, fuente: 'modelo', fuentes: ['modelo'], marca: '', ahora: null, horas: h, avisos: [], ...mas })

const conLluvia = tiempo(horas([0, 0, 0, 2, 1, 0]))
const seco = tiempo(horas([0, 0, 0, 0, 0, 0]))
const r = (x, l = 'es') => t.resumenDePrevision(x, l)
const c = (x, l = 'es') => t.casillasDePrevision(x, l)
console.log(JSON.stringify({
  // 16/12 (opción B): dos casillas, cifra grande y texto pequeño
  casillas: {
    lluvia: c(conLluvia).lluvia, lluviaGl: c(conLluvia, 'gl').lluvia, ahora: c(tiempo(horas([0.7, 0, 0, 0, 0, 0]))).lluvia,
    prob: c(tiempo(horas([null, null, null, null, null, null], { prob_lluvia: 70 }))).lluvia, probSinAgua: c(tiempo(horas([0, 0, 0, 0, 0, 0], { prob_lluvia: 70 }))).lluvia.llueve, seco: c(seco).lluvia, viento: c(tiempo(horas([0, 0, 0, 0, 0, 0], { racha: 14 }))).viento, vientoGl: c(tiempo(horas([0], { racha: 14 })), 'gl').viento,
    rachas: c(seco).viento, sinDato: c(null),
  },
  // 23/12: unas décimas con probabilidad baja no son lluvia; de lo guardado, sólo lo que queda por venir
  decimas: [r(tiempo(horas([0, 0.3, 0, 0, 0, 0], { prob_lluvia: 14 }))).llueve, c(tiempo(horas([0, 0.3, 0, 0, 0, 0], { prob_lluvia: 14 }))).lluvia.cifra],
  vigente: {
    recien: t.loVigente(conLluvia, base + 60_000).horas.length, a4h: t.loVigente(conLluvia, base + 4.5 * 3600_000).horas.map((h) => h.lluvia_mm),
    ayer: t.loVigente(conLluvia, base + 19 * 3600_000), nada: t.loVigente(null),
  },
  lluvia: r(conLluvia).lluvia,
  lluviaGl: r(conLluvia, 'gl').lluvia,
  llueve: r(conLluvia).llueve,
  seco: r(seco).lluvia,
  secoGl: r(seco, 'gl').lluvia,
  ahora: r(tiempo(horas([0.4, 0, 0, 0, 0, 0]))).lluvia,
  viento: r(seco).viento,
  vientoGl: r(seco, 'gl').viento,
  sinDato: r(null),
  soloModelo: r(tiempo([], { marca: 'Marca' })).credito,
  ambas: r(tiempo(horas([0]), { fuentes: ['estacion', 'modelo'], marca: 'Marca' })).credito,
  estacionSinMarca: r(tiempo(horas([0]), { fuentes: ['estacion', 'modelo'] })).credito,
  servidorViejo: r(tiempo(horas([0]), { fuentes: undefined, fuente: 'estacion', marca: 'Marca' })).credito,
}))
