// 30/11 (offline total): la pantalla de carga y la comprobación del mapa, con el módulo de verdad (mapTileCache.ts) en
// el navegador de mentira. Ruta inventada (no es de ninguna misión). Comprobaciones en tests/test_offline_total.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const { ServidorFalso } = require('./servidor_falso.cjs')

const CACHE = 'saga-route-tile-coverage-v5.55-terrarium'

function mundo() {
  const e = crearEntorno()
  const srv = new ServidorFalso()
  e.servidor = (url, init) => srv.manejar(url, init)
  return {
    e,
    srv,
    mapa: e.cargar('src/player/offline/mapTileCache.ts'),
    cerca: e.cargar('src/player/components/mapa/teselasDeCerca.ts'),
  }
}

// Unos 600 m inventados, con su trazado.
const nodos = Array.from({ length: 4 }, (_, i) => ({ id: i + 1, lat: 39.3 + 0.0012 * i, lon: -2.7 + 0.0011 * i }))

;(async () => {
  const r = {}
  const { e, srv, mapa, cerca } = mundo()
  const plan = mapa.planificarTeselas(nodos)

  // 1. Descarga entera, con el lote roto: las teselas sueltas van con `X-Saga-Carga` (el service worker no las toca).
  srv.loteRoto = true
  let resumen = await mapa.prefetchMissionMapTiles(nodos, undefined, {})
  const sueltas = e.peticiones.filter((p) => p.ruta.startsWith('/map-tiles/') || p.ruta.startsWith('/dem-tiles/'))
  r.descarga = {
    completo: resumen.completo,
    sueltas: sueltas.length,
    sinCabecera: sueltas.filter((p) => p.carga !== '1').length,
    edificiosConCabecera: e.peticiones.filter((p) => p.ruta === '/api/edificios').every((p) => p.carga === '1'),
  }

  // 2. «Comprobando lo que ya tienes»: con TODO guardado, al día.
  r.alDia = (await mapa.comprobarMapaGuardado(nodos)).evaluacion.estado

  // 3. Falta UNA tesela que no está en la muestra de 24 (el navegador la perdió): ya no pasa por buena.
  const muestra = new Set(e.cargar('src/player/offline/revisiones.ts').muestraDeTeselas(plan.urls))
  const perdida = plan.urls.find((u) => !muestra.has(u) && u.startsWith('/map-tiles/2x/18/'))
  await (await e.sandbox.caches.open(CACHE)).delete(perdida)
  const c = await mapa.comprobarMapaGuardado(nodos)
  r.unaPerdida = { estado: c.evaluacion.estado, faltan: c.faltan }

  // 4. Se baja SÓLO esa (lo que ya está no se vuelve a pedir).
  srv.loteRoto = false
  const marca = e.peticiones.length
  resumen = await mapa.prefetchMissionMapTiles(nodos, undefined, {})
  const pedidas = e.peticiones
    .slice(marca)
    .filter((p) => p.ruta === '/api/teselas/lote' || p.ruta.startsWith('/map-tiles/'))
    .flatMap((p) => (p.ruta === '/api/teselas/lote' ? JSON.parse(String(p.cuerpo)).teselas : [p.ruta]))
  r.reparada = { completo: resumen.completo, pedidas, perdida }

  // 5. Un despliegue con plan nuevo (otra firma): el resumen viejo no vale, pero si las teselas siguen ahí no se baja
  //    nada: se comprueban y ya.
  e.sandbox.localStorage.removeItem('saga:offline-map-tiles:v3')
  const marca2 = e.peticiones.length
  const tras = await mapa.comprobarMapaGuardado(nodos)
  r.planNuevo = {
    estado: tras.evaluacion.estado,
    actualizadoSinBajar: tras.actualizadoSinBajar,
    peticionesDeTeselas: e.peticiones.slice(marca2).filter((p) => /^\/(map|dem)-tiles\/|lote/.test(p.ruta)).length,
  }

  // 6. Sin red, la comprobación mira una muestra (no hay nada que bajar) y no se cuelga.
  e.servidor = null
  r.sinRed = (await mapa.comprobarMapaGuardado(nodos, { sinRed: true })).evaluacion.estado

  // 7. El satélite de cerca: sólo las z19 del plan; la de fuera, transparente y sin pedir nada.
  e.sandbox.atob = atob
  cerca.fijarTeselasDeCerca(nodos)
  const z19 = plan.urls.find((u) => u.startsWith('/map-tiles/2x/19/'))
  const [, , , z, x, yPng] = z19.split('/')
  const y = Number(yPng.replace('.png', ''))
  e.servidor = (url, init) => srv.manejar(url, init)
  const antes = e.peticiones.length
  const dentro = await cerca.cargarDeCerca({ url: `saga-cerca://cerca/${z}/${x}/${y}` }, new AbortController())
  const fuera = await cerca.cargarDeCerca({ url: `saga-cerca://cerca/${z}/${Number(x) + 500}/${y}` }, new AbortController())
  r.cerca = {
    delPlan: cerca.cercaDelPlan(Number(z), Number(x), y),
    fueraDelPlan: cerca.cercaDelPlan(Number(z), Number(x) + 500, y),
    pedidas: e.peticiones.slice(antes).map((p) => p.ruta),
    bytesDentro: dentro.data.byteLength,
    bytesFuera: fuera.data.byteLength,
  }
  // 8. Tras bajar una versión nueva, la pantalla de carga abre la nueva (una vez por versión: sin bucles).
  const carga = e.cargar('src/player/offline/cargaCompleta.ts')
  const almacen = new Map()
  const falso = { getItem: (k) => almacen.get(k) ?? null, setItem: (k, v) => almacen.set(k, String(v)) }
  let recargas = 0
  const recargar = () => (recargas += 1)
  r.versionNueva = {
    primera: carga.recargarEnLaVersionNueva({ almacen: falso, recargar, huella: 'vieja' }),
    otraVezLaVieja: carga.recargarEnLaVersionNueva({ almacen: falso, recargar, huella: 'vieja' }),
    recargas,
  }
  console.log(JSON.stringify(r))
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
