// 30/11 (offline total: «si lo tenemos descargado todo, ¿por qué no va a ir?»). TODO lo que el mapa puede pedir con el
// jugador en la ruta o en su margen (MARGEN_A_PIE_KM), de z11 al zoom máximo, en 2D y en 3D con cualquier rumbo, frente
// a lo que guarda la descarga (planificarTeselas). Sin inventar nada: las fuentes y las capas salen del estilo de verdad
// (estiloBase) y las teselas de cada vista, del `coveringTiles` de MapLibre (cubrirMapLibre.cjs), con sus mismas
// reglas: redondeo del zoom en las de imagen, el relieve del terreno a medio zoom (deltaZoom) con sus padres.
//
// Entrada (stdin): {"nodos": [...], "pantallas": [[430, 932], ...]?}. Imprime un JSON con, por fuente y zoom, cuántas
// teselas hacen falta y cuáles faltan en el plan. Lo comprueba tests/test_offline_total.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')
const { teselasDeLaVista, version } = require('./cubrirMapLibre.cjs')

const entrada = JSON.parse(require('fs').readFileSync(0, 'utf8'))
const e = crearEntorno()
const estiloMod = e.cargar('src/player/components/mapa/estilo.ts')
const cache = e.cargar('src/player/offline/mapTileCache.ts')
// Sin el protocolo de cerca (versiones de antes del 30/11) la de cerca va por su dirección, como las demás.
let cerca = { PROTOCOLO_CERCA: 'saga-cerca', fijarTeselasDeCerca() {}, cercaDelPlan: () => true, rutaDeCerca: () => '' }
try {
  cerca = e.cargar('src/player/components/mapa/teselasDeCerca.ts')
} catch {
  // Una versión anterior: sin protocolo.
}
const ORIGEN = e.sandbox.window.location.origin

const plan = cache.planificarTeselas(entrada.nodos)
cerca.fijarTeselasDeCerca(entrada.nodos)
const enPlan = new Set(plan.urls)
const estilo = estiloMod.estiloBase()
const MARGEN_M = cache.MARGEN_A_PIE_KM * 1000
const PANTALLAS = entrada.pantallas || [[430, 932]]
const ZOOM_MAXIMO = entrada.zoomMaximo ?? 19.5
const HOLGURA = entrada.holgura ?? 1
const PITCH_MAXIMO = 60 // el de MapLibre por defecto: el mapa no lo cambia
// Lo que ve el mapa de la app: la capa de cerca sólo con el mapa plano (MapSurfaceGL la apaga al inclinar).
const SOLO_EN_2D = new Set(entrada.soloEn2D || ['saga-raster-cerca-capa'])

/* ---------- las fuentes de teselas del estilo y cuándo se usan ---------- */
const fuentes = []
for (const [id, f] of Object.entries(estilo.sources)) {
  if ((f.type !== 'raster' && f.type !== 'raster-dem') || !f.tiles) continue
  const capas = estilo.layers.filter((c) => c.source === id)
  const terreno = estilo.terrain && estilo.terrain.source === id
  fuentes.push({
    id,
    plantilla: f.tiles[0].replace(ORIGEN, ''),
    minzoom: f.minzoom ?? 0,
    maxzoom: f.maxzoom ?? 22,
    // [minzoom, maxzoom, sólo en 2D] de cada capa que la pinta.
    capas: capas.map((c) => [c.minzoom ?? 0, c.maxzoom ?? 24, SOLO_EN_2D.has(c.id)]),
    terreno,
  })
}

// Con relieve en el estilo MapLibre baja el zoom de las teselas lejanas (ver cubrirMapLibre.cjs).
const CON_RELIEVE = Boolean(estilo.terrain)

/** Las peticiones de una fuente en una vista: [[z, x, y]]. */
function pedidas(fuente, vista) {
  const salida = []
  const plano = vista.pitch < 12
  const visible = fuente.capas.some(([a, b, solo2d]) => vista.zoom >= a && vista.zoom < b && (!solo2d || plano))
  if (visible) {
    // 25/12: el fondo (niveles de Esri) está debajo de la foto del IGN y sólo se ve donde la vista pide su nivel; el resto queda tapado, falte o no.
    const alFondo = fuente.id === 'saga-raster-fondo'
    const todas = teselasDeLaVista(vista, { tileSize: 256, minzoom: fuente.minzoom, maxzoom: alFondo ? cache.ZOOM_MAXIMO_INCLINADO : fuente.maxzoom, roundZoom: true, terreno: CON_RELIEVE })
    salida.push(...todas.filter(([z]) => z <= fuente.maxzoom))
  }
  if (fuente.terreno) {
    // terrain_tile_manager: teselas de 512 (deltaZoom 1) sin redondeo, y cada una con su padre y su antepasada de z≤5.
    for (const [z, x, y] of teselasDeLaVista(vista, { tileSize: 512, minzoom: fuente.minzoom, maxzoom: fuente.maxzoom, roundZoom: false, terreno: true })) {
      salida.push([z, x, y])
      if (z > fuente.minzoom) {
        salida.push([z - 1, x >> 1, y >> 1])
        const z2 = Math.max(fuente.minzoom, Math.min(z, 5))
        salida.push([z2, x >> (z - z2), y >> (z - z2)])
      }
    }
  }
  return salida
}

/** La dirección que llega a la red (al service worker), o `null` si el mapa no la pide (la de cerca fuera del plan). */
function urlDe(fuente, [z, x, y]) {
  if (fuente.plantilla.startsWith(`${cerca.PROTOCOLO_CERCA}://`)) {
    informe.cercaQueNoSePide += cerca.cercaDelPlan(z, x, y) ? 0 : 1
    return cerca.cercaDelPlan(z, x, y) ? cerca.rutaDeCerca(z, x, y) : null
  }
  return fuente.plantilla.replace('{z}', z).replace('{x}', x).replace('{y}', y)
}
const informe = { maplibre: version, plan: plan.urls.length, descartadas: plan.descartadas, fuentes: {}, faltan: 0, hacenFalta: 0, ejemplos: [], cercaQueNoSePide: 0 }

// Con `vistas` (para contrastar el modelo con lo que pidió un navegador de verdad): las URL de cada vista, y nada más.
if (entrada.vistas) {
  const [ancho, alto] = PANTALLAS[0]
  console.log(JSON.stringify(entrada.vistas.map((v) => fuentes.flatMap((f) => pedidas(f, { ancho, alto, ...v }).map((t) => urlDe(f, t)).filter(Boolean)))))
  process.exit(0)
}

/* ---------- la ruta y su margen ---------- */
function puntosDeLaRuta(nodos) {
  const puntos = []
  for (const n of nodos) {
    if (typeof n.lat !== 'number' || typeof n.lon !== 'number') continue
    puntos.push([n.lat, n.lon])
    for (const p of n.route_track || []) {
      const lat = Array.isArray(p) ? p[0] : p.lat
      const lon = Array.isArray(p) ? p[1] : p.lon ?? p.lng
      if (Number.isFinite(lat) && Number.isFinite(lon)) puntos.push([lat, lon])
    }
  }
  return puntos
}
const ruta = puntosDeLaRuta(entrada.nodos)
const latMedia = ruta.reduce((s, p) => s + p[0], 0) / ruta.length
const mPorGradoLat = 111320
const mPorGradoLon = 111320 * Math.cos((latMedia * Math.PI) / 180)

function aTesela(lat, lon, z) {
  const n = 2 ** z
  const r = (lat * Math.PI) / 180
  return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n]
}

/** Las teselas de zoom `z` que tienen algún punto a menos de MARGEN_M de la ruta: donde puede estar el centro. */
function centrosPosibles(z) {
  const lado = (40075016.686 * Math.cos((latMedia * Math.PI) / 180)) / 2 ** z
  const paso = Math.min(lado / 2, 50)
  const muestras = []
  for (let i = 0; i < ruta.length; i += 1) {
    const [a, b] = [ruta[i], ruta[Math.min(i + 1, ruta.length - 1)]]
    const d = Math.hypot((b[0] - a[0]) * mPorGradoLat, (b[1] - a[1]) * mPorGradoLon)
    const n = Math.max(1, Math.ceil(d / paso))
    for (let k = 0; k < n; k += 1) muestras.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])
  }
  const centros = new Set()
  const r = Math.ceil(MARGEN_M / lado) + 1
  for (const [lat, lon] of muestras) {
    const [fx, fy] = aTesela(lat, lon, z)
    const cx = Math.floor(fx)
    const cy = Math.floor(fy)
    for (let dx = -r; dx <= r; dx += 1) {
      for (let dy = -r; dy <= r; dy += 1) {
        // Distancia del punto al rectángulo de la tesela, en metros.
        const ex = Math.max(cx + dx - fx, 0, fx - (cx + dx + 1)) * lado
        const ey = Math.max(cy + dy - fy, 0, fy - (cy + dy + 1)) * lado
        if (Math.hypot(ex, ey) <= MARGEN_M) centros.add(`${cx + dx}/${cy + dy}`)
      }
    }
  }
  return centros
}

/* ---------- la huella de las vistas, en teselas alrededor de la del centro ---------- */
// La misma vista en otro sitio pide las mismas teselas desplazadas: se calcula una vez por zoom, inclinación, rumbo y
// posición del centro dentro de su tesela (las cuatro esquinas y el medio), y se estampa en cada centro posible.
const zoomsDelMapa = []
for (let z = entrada.zoomMinimo ?? 11; z <= ZOOM_MAXIMO + 1e-9; z += 0.5) zoomsDelMapa.push(Math.min(z, ZOOM_MAXIMO))
if (zoomsDelMapa[zoomsDelMapa.length - 1] < ZOOM_MAXIMO) zoomsDelMapa.push(ZOOM_MAXIMO)
const inclinaciones = (entrada.inclinaciones || [0, 55, PITCH_MAXIMO]).map((p) => [p, p > 0 ? [] : [0, 45]])
for (const fila of inclinaciones) if (fila[0] > 0) for (let b = 0; b < 360; b += 15) fila[1].push(b)

const sello = new Map() // `${fuente}|${zt}` -> {zm, offsets:Set} ; zm = zoom del mapa más bajo con esa tesela
const base = aTesela(latMedia, ruta[0][1], 0)
for (const zm of zoomsDelMapa) {
  for (const [pitch, rumbos] of inclinaciones) {
    for (const bearing of rumbos) {
      for (const [ancho, alto] of PANTALLAS) {
        for (const [sx, sy] of [[0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98], [0.5, 0.5]]) {
          // Centro en (sx, sy) dentro de su tesela de zoom 20 (la más fina que se baja es z19).
          const n20 = 2 ** 20
          const tx = Math.floor(base[0] * n20) + sx
          const ty = Math.floor(base[1] * n20) + sy
          const lon = (tx / n20) * 360 - 180
          const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n20))) * 180) / Math.PI
          const vista = { lon, lat, zoom: zm, pitch, bearing, ancho, alto }
          for (const f of fuentes) {
            for (const [z, x, y] of pedidas(f, vista)) {
              const [fx, fy] = aTesela(lat, lon, z)
              const clave = `${f.id}|${z}`
              if (!sello.has(clave)) sello.set(clave, new Set())
              // HOLGURA: una tesela más alrededor de cada una, por lo que el modelo no ve (la altura del monte, el
              // reparto de la pantalla con la interfaz encima, un centro a medio píxel).
              for (let hx = -HOLGURA; hx <= HOLGURA; hx += 1) {
                for (let hy = -HOLGURA; hy <= HOLGURA; hy += 1) {
                  sello.get(clave).add(`${x - Math.floor(fx) + hx}/${y - Math.floor(fy) + hy}`)
                }
              }
            }
          }
        }
      }
    }
  }
}

/* ---------- lo que hace falta frente a lo que hay ---------- */
for (const [clave, offsets] of sello) {
  const [id, zt] = [clave.split('|')[0], Number(clave.split('|')[1])]
  const fuente = fuentes.find((f) => f.id === id)
  const necesarias = new Set()
  for (const c of centrosPosibles(zt)) {
    const [cx, cy] = c.split('/').map(Number)
    for (const o of offsets) {
      const [dx, dy] = o.split('/').map(Number)
      const lado = 2 ** zt
      const url = urlDe(fuente, [zt, ((cx + dx) % lado + lado) % lado, cy + dy])
      if (url) necesarias.add(url)
    }
  }
  const faltan = [...necesarias].filter((u) => !enPlan.has(u))
  informe.fuentes[clave] = { hacenFalta: necesarias.size, faltan: faltan.length }
  informe.faltan += faltan.length
  informe.hacenFalta += necesarias.size
  if (faltan.length) informe.ejemplos.push(...faltan.slice(0, 3))
}
// Lo que se pide por URL fuera de las teselas: el estilo no puede depender de nada que no se baje.
informe.otras = {
  glyphs: estilo.glyphs || null,
  sprite: estilo.sprite || null,
  geojsonPorUrl: Object.values(estilo.sources)
    .filter((f) => f.type === 'geojson' && typeof f.data === 'string')
    .map((f) => f.data.replace(ORIGEN, '')),
}
informe.edificiosEnPlanDeCarga = informe.otras.geojsonPorUrl.every((u) => u === cache.urlDeEdificios())
console.log(JSON.stringify(informe))
