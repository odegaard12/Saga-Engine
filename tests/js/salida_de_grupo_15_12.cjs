// 15/12/2026 (el dueño: «la transición entre el icono con número y los jugadores sueltos no es fluida»): al abrirse un grupo cada jugador
// sale del icono hacia SU sitio en ~500 ms y al formarse vuelve a él; sin saltos. Lo comprueba tests/test_salida_de_grupo_15_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const S = crearEntorno().cargar('src/player/components/mapa/salidaDeGrupo.ts')
const clave = (j) => j.user
const icono = { lat: 42.71, lon: -3.69 }
const sitio = { a: { lat: 42.7101, lon: -3.69 }, b: { lat: 42.71, lon: -3.6898 } }
const jugadores = [{ user: 'a' }, { user: 'b' }]
const grupo = [{ tipo: 'grupo', clave: 'grupo:a|b', ...icono, jugadores }]
const sueltos = jugadores.map((j) => ({ tipo: 'jugador', clave: j.user, ...sitio[j.user], jugadores: [j] }))
const m = (p, q) => Math.hypot((p.lat - q.lat) * 111320, (p.lon - q.lon) * 111320 * Math.cos((42.71 * Math.PI) / 180))

function recorrido(s, t0, desde, hasta, k) {
  // posición de `k` a pasos de 16,7 ms: salto máximo por fotograma (m), dónde empieza y dónde acaba
  let previo = null
  let salto = 0
  let inicio = null
  for (let t = t0; t <= t0 + 700; t += 16.7) {
    const p = s.posicion(k, sitio[k], t)
    if (inicio === null) inicio = p
    if (previo) salto = Math.max(salto, m(p, previo))
    previo = p
  }
  return { empiezaM: Math.round(m(inicio, desde) * 100) / 100, acabaM: Math.round(m(previo, hasta) * 100) / 100, saltoMaxM: Math.round(salto * 100) / 100, recorridoM: Math.round(m(desde, hasta) * 100) / 100 }
}

const out = { duracionMs: S.DURACION_SALIDA_GRUPO_MS }
{
  const s = S.crearSalidasDeGrupo(clave)
  s.cambiar(grupo, sueltos, () => icono, 1000, false)
  out.abre = recorrido(s, 1000, icono, sitio.a, 'a')
  out.activo = [s.activo(1000), s.activo(1499), s.activo(1500)]
  out.despues = m(s.posicion('a', sitio.a, 2000), sitio.a)
}
{
  const s = S.crearSalidasDeGrupo(clave)
  s.cambiar(sueltos, grupo, () => icono, 1000, false)
  out.cierra = recorrido(s, 1000, sitio.b, icono, 'b')
}
{
  const s = S.crearSalidasDeGrupo(clave)
  s.cambiar(grupo, sueltos, () => icono, 1000, true)
  out.reducido = m(s.posicion('a', sitio.a, 1000), sitio.a)
}
{
  // 29/12: hecho el vuelo y su fundido (600 ms), su sitio vuelve a ser el suyo aunque siga en el grupo
  const s = S.crearSalidasDeGrupo(clave)
  s.cambiar(sueltos, grupo, () => icono, 1000, false)
  out.alFundirse = m(s.posicion('b', sitio.b, 1600), icono)
  out.trasCerrar = m(s.posicion('b', sitio.b, 6000), sitio.b)
}
process.stdout.write(JSON.stringify(out))
