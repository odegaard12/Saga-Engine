// 02/01: el suelo pintado del relieve sólo se tira si cambia algo que va en él (mapa/sueloPintado.ts) y el radio de entrada no se
// toca en un cruce 2D <-> 3D (mapa/entradaDeNodos.ts). Lo comprueba tests/test_suelo_pintado_02_01.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const ent = crearEntorno()
const { conservarSueloPintado } = ent.cargar('src/player/components/mapa/sueloPintado.ts')
const E = ent.cargar('src/player/components/mapa/entradaDeNodos.ts')

function montar() {
  const capa = (type, source, paint, visibility) => ({ type, source, paint, visibility, serialize() { return { type, source, paint: this.paint, visibility: this.visibility } } })
  const oyentes = new Set()
  const estilo = {
    global: { entradaSuelo: 1, entradaNodos: 1 },
    _order: ['fondo', 'foto', 'radio', 'oculta', 'jugadores'],
    _layers: {
      fondo: capa('background'), foto: capa('raster', 'satelite', { o: 1 }), radio: capa('fill', 'radios', { o: ['global-state', 'entradaSuelo'] }),
      oculta: capa('line', 'hilos', { o: 1 }, 'none'), jugadores: capa('symbol', 'gente', { o: 1 }),
    },
    getGlobalState() { return this.global },
    on(_t, f) { oyentes.add(f) }, off(_t, f) { oyentes.delete(f) },
  }
  let pasan = 0
  const delMapa = {}
  let todo = 0
  const mapa = {
    style: estilo, _terrainDataCallback: (e) => { pasan += 1; if (e.dataType === 'style') todo += 1 }, getTerrain: () => ({ source: 'relieve' }),
    on(t, f) { delMapa[t] = f }, off(t) { delete delMapa[t] },
  }
  oyentes.add(mapa._terrainDataCallback)
  const avisa = (e) => { const antes = pasan; for (const f of [...oyentes]) f(e); return pasan - antes }
  return { mapa, estilo, avisa, delMapa, oyentes, todas: (e) => { const antes = todo; avisa(e); return todo - antes } }
}
const out = {}
{
  const { mapa, estilo, avisa, delMapa, oyentes, todas } = montar()
  const soltar = conservarSueloPintado(mapa)
  const estiloCambia = () => avisa({ dataType: 'style' })
  out.primero = estiloCambia() // de lo pintado antes no se sabe nada: pasa
  out.igual = estiloCambia()
  estilo._layers.jugadores.paint = { o: 0.5 }; out.jugadores = estiloCambia()
  estilo.global.entradaNodos = 0.3; out.globalAjeno = estiloCambia()
  estilo._layers.oculta.paint = { o: 0.2 }; out.capaOculta = estiloCambia()
  estilo._layers.foto.paint = { o: 0.5 }; out.foto = estiloCambia()
  estilo.global.entradaSuelo = 0.3; out.globalDelSuelo = estiloCambia()
  estilo._layers.oculta.visibility = 'visible'; out.seEnciende = estiloCambia()
  estilo._order = ['fondo', 'radio', 'foto', 'oculta', 'jugadores']; out.orden = estiloCambia()
  const tesela = (sourceId, tile = {}) => avisa({ dataType: 'source', sourceId, tile })
  out.teselas = { gente: tesela('gente'), satelite: tesela('satelite'), radios: tesela('radios'), relieve: tesela('relieve'), genteSinTesela: tesela('gente', null) }
  // la tesela ampliada por encima de su último nivel (y la de las sombras) tira todo; la normal, sólo lo suyo
  const con = (sourceId, overscaledZ, z) => todas({ dataType: 'source', sourceId, tile: { tileID: { overscaledZ, canonical: { z } } } })
  estilo._layers.sombras = { ...estilo._layers.foto, type: 'hillshade', source: 'sombras' }; estilo._order.push('sombras')
  out.todas = { normal: con('satelite', 16, 16), ampliada: con('radios', 17, 14), sombras: con('sombras', 12, 12), ajena: con('gente', 17, 14) }
  estilo._order.pop(); estiloCambia()
  // otro `setTerrain`: MapLibre quita el suyo y pone uno nuevo; el filtro se vuelve a poner una sola vez
  oyentes.clear(); let nuevos = 0
  mapa._terrainDataCallback = () => { nuevos += 1 }; oyentes.add(mapa._terrainDataCallback)
  delMapa.terrain(); delMapa.terrain()
  estiloCambia(); estiloCambia()
  out.trasOtroRelieve = [nuevos, oyentes.size]
  soltar(); out.suelto = Object.keys(delMapa).length
}
{
  // otra versión de MapLibre sin esos campos: no toca nada
  let puestos = 0
  conservarSueloPintado({ style: { on: () => { puestos += 1 }, off: () => { puestos += 1 } }, getTerrain: () => null, on() {}, off() {} })
  out.sinCampos = puestos
}
out.cruce = [0, 0.1, 0.37, 0.7, 0.9999, 1].map((k) => E.entradaDelSuelo(k, 1 - k))
out.fundido = [0, 0.5, 1].map((k) => E.entradaDelSuelo(k, 0))
process.stdout.write(JSON.stringify(out))
