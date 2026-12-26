import { cargarImagen } from './cargarImagen'
import * as THREE from 'three'
import * as maplibregl from 'maplibre-gl'
import type { ComplementoDeCapa, ContextoDeFotograma, ZonaEnPantalla } from '../nodosTresD'
import { cotaDelRelieve } from './cotaDelRelieve'
import { BIT_DE_FOTO, alturaVirtualM, curvaDeMezcla, pasoDeMezcla } from '../../avatares3d/mixamo/lodAvatares'
import { ALTO_TARJETA_PX, COLOR_ANCLA_DENTRO, LADO_FOTO_PX, MEDIA_BASE_PICO_PX, PICO_FOTO_PX, RADIO_ANCLA_PX, metrosPorPxDeTarjeta, RELLENO_FOTO_PX, pintarCuentaDelMonton, pintarDetrasDelMonton, alturaDeCartelM, radioDeCartelM, holguraCartelCuerpoM, type SitioDeCartel } from './cartelDeFoto'

/**
 * 15/12 (propuesta A): los carteles de las fotos con cuerpos 3D, en la MISMA escena three.js que los cuerpos (la profundidad es la de
 * verdad: un cuerpo delante lo tapa, uno detrás queda tapado). 16/12: cada uno es la MISMA tarjeta que la miniatura 2D (cuadrado de esquinas
 * redondeadas con su piquito, mismo tamaño en pantalla y misma ancla: sin salto al cambiar de vista; sin poste ni marco grueso), de cara a la
 * cámara (se inclina con la vista), con su sombrita en el suelo, en su sitio (`sitiosDeCarteles`).
 * `tocado(x, y)` dice qué cartel hay bajo un toque (px CSS) para abrir su foto, y dónde apoya en pantalla (`suelo`, px CSS) para compararlo con
 * un cuerpo (`cuerpoTapaAlCartel`). Nunca se mueve de su coordenada: con gente en su sitio sube por encima de ella (`alturaDeCartelM`).
 */
export type CartelesDeFotos = ComplementoDeCapa & {
  tocado: (x: number, y: number) => { sitio: SitioDeCartel; suelo: number } | null
  /** Para el banco: dónde se pintó cada cartel en el último fotograma (su sitio y su rectángulo en pantalla). */
  diagnostico: () => { clave: string; lat: number; lon: number; radio: number; caja: ZonaEnPantalla | null; orden: { fondoM: number; ladoM: number; medioM: number; holguraM: number } | null; punta: [number, number]; dibujado: [number, number] | null }[]
  /** Cuánto se ven ahora (0-1): la miniatura 2D se apaga justo con lo que falta. */
  mezcla: () => number
  /** 16/12: al desmontar, suelta texturas, materiales y geometrías (antes se quedaban en la GPU). */
  liberar: () => void
}

/**
 * 16/12: más lejos que esto del centro del mapa el cartel ni se calcula ni se pinta (y suelta su textura): antes cada foto de la
 * partida se dibujaba y proyectaba en cada fotograma aunque estuviera a kilómetros. 25/12: por debajo de z17,5, el doble por nivel (lo que se ve).
 */
export const CARTEL_LEJOS_M = 500

/** La textura de la tarjeta: los px de la miniatura (`dibujarFoto`) por TEX_K. */
const TEX_K = 8
const RADIO_ESQUINA_PX = 9
/** La placa con su relleno (el montón asoma por los lados y por arriba). */
const MEDIO_ANCHO = LADO_FOTO_PX / 2 + RELLENO_FOTO_PX
const ALTO_PLACA = ALTO_TARJETA_PX + RELLENO_FOTO_PX
const MARCO_PX = 3

/** La tarjeta como la miniatura 2D: cuadrado de esquinas redondeadas con marco fino y el piquito abajo (alfa fuera de la forma). */
function lienzoDeCartel(imagen: HTMLImageElement | null, cuantas: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  // 26/12: con sitio alrededor (`RELLENO_FOTO_PX`) para el montón: las tarjetas de detrás y la cuenta, como en la miniatura.
  c.width = 2 * MEDIO_ANCHO * TEX_K
  c.height = ALTO_PLACA * TEX_K
  const g = c.getContext('2d')
  if (!g) return c
  g.scale(TEX_K, TEX_K)
  g.translate(RELLENO_FOTO_PX, RELLENO_FOTO_PX)
  const lado = LADO_FOTO_PX
  pintarDetrasDelMonton(g, lado / 2, lado / 2, cuantas)
  g.beginPath()
  g.roundRect(0, 0, lado, lado, RADIO_ESQUINA_PX)
  g.moveTo(lado / 2 - MEDIA_BASE_PICO_PX, lado - 1)
  g.lineTo(lado / 2, lado + PICO_FOTO_PX)
  g.lineTo(lado / 2 + MEDIA_BASE_PICO_PX, lado - 1)
  g.closePath()
  g.fillStyle = '#f8fafc' // no-tema: marco horneado en la textura del cartel, como el de la miniatura
  g.fill()
  g.beginPath()
  g.roundRect(MARCO_PX, MARCO_PX, lado - 2 * MARCO_PX, lado - 2 * MARCO_PX, Math.max(2, RADIO_ESQUINA_PX - MARCO_PX))
  g.save()
  g.clip()
  if (imagen && imagen.width > 0) {
    // Recorte centrado, como `object-fit: cover`.
    const w = lado - 2 * MARCO_PX
    const s = Math.max(w / imagen.width, w / imagen.height)
    g.drawImage(imagen, MARCO_PX + (w - imagen.width * s) / 2, MARCO_PX + (w - imagen.height * s) / 2, imagen.width * s, imagen.height * s)
  } else {
    g.fillStyle = '#94a3b8' // no-tema: hueco de foto sin cargar, como en la miniatura
    g.fillRect(0, 0, lado, lado)
  }
  g.restore()
  pintarCuentaDelMonton(g, lado / 2, lado / 2, cuantas)
  return c
}

type Pieza = {
  sitio: SitioDeCartel
  raiz: THREE.Group
  material: THREE.MeshBasicMaterial
  textura: THREE.CanvasTexture
  url: string | undefined
  cuantas: number
  cota: { el: number; en: number } | null
  /** 16/12: la cota con la que se dibuja: sigue a `cota` con un suavizado (el relieve se afina al orbitar y el cartel se «reubicaba»). */
  cotaVista?: number
  cotaT?: number
  /** Desde cuándo el relieve da 0 en su sitio (ver `cotaDelRelieve`). */
  ceroDesde?: number
  caja: ZonaEnPantalla | null
  /** 23/12: el poste y lo que sube la tarjeta por encima de la gente (px de tarjeta; sigue a su objetivo con un suavizado). */
  poste: THREE.Mesh
  alto: number
  /** La tarjeta sola en pantalla (sin el poste): lo que se toca. */
  toque: ZonaEnPantalla | null
  /** Dónde apoya el piquito en pantalla (px CSS, y). */
  suelo: number
  /** Dónde apoya el piquito en pantalla (px CSS, x). */
  sueloX: number
  /** Tarjeta (se inclina con la vista) y la medida de orden respecto a tu cuerpo del último fotograma. */
  tarjeta: THREE.Mesh
  orden: { fondoM: number; ladoM: number; medioM: number; holguraM: number } | null
  /** Dónde se dibujó el pie del cartel (lon, lat) en el último fotograma: para medir que no se mueve. */
  dibujado?: [number, number]
}

export function crearCartelesDeFotos(opciones: {
  sitios: () => readonly SitioDeCartel[]
  visibles: () => boolean
  repintar: () => void
  /** Dónde se dibuja TU cuerpo (lat/lon), o null si no se dibuja. */
  tuCuerpo?: () => { lat: number; lon: number } | null
  /** 23/12: dónde se dibuja cada cuerpo (tú incluido): la foto sube por encima de quien está en su sitio (`alturaDeCartelM`). */
  gente?: () => readonly { lat: number; lon: number; escala: number }[]
}): CartelesDeFotos {
  const grupo = new THREE.Group()
  grupo.name = 'carteles-de-fotos'
  // Geometría común, en px de miniatura (a tamaño 1): `metrosPorPxDeTarjeta` la lleva a metros. La tarjeta de pie sobre el piquito (z = 0).
  const placa = new THREE.PlaneGeometry(2 * MEDIO_ANCHO, ALTO_PLACA)
  placa.rotateX(Math.PI / 2) // de pie, de cara al sur del marco local (ver la colocación)
  placa.translate(0, 0, ALTO_PLACA / 2)
  /** 23/12: el poste, de 1 px de alto (se estira a lo que suba la tarjeta), del color del marco. */
  const vara = new THREE.PlaneGeometry(2.4, 1)
  vara.rotateX(Math.PI / 2)
  vara.translate(0, 0, 0.5)
  const sombra = new THREE.CircleGeometry(0.5, 24)
  sombra.scale(RADIO_ANCLA_PX * 4.4, RADIO_ANCLA_PX * 3, 1)
  sombra.translate(0, 0, 0.02)
  // 16/12: el remate de la chincheta: anillo blanco y centro oscuro en el suelo (opacos), la coordenada es su centro; como en la miniatura 2D.
  const ancla = new THREE.RingGeometry(RADIO_ANCLA_PX * 0.68, RADIO_ANCLA_PX, 24)
  ancla.translate(0, 0, 0.06)
  const anclaDentro = new THREE.CircleGeometry(RADIO_ANCLA_PX * 0.68, 24)
  anclaDentro.translate(0, 0, 0.05)
  // 16/12 (el dueño, iPhone: «el punto del terreno está cortado»): el anillo, el centro y la sombra yacen a ras del suelo y comparten la profundidad del mapa:
  // la malla del relieve (más basta que la cota que se mide) los cortaba a trozos y entre sí (z-fighting). Se acercan a la cámara con `polygonOffset`
  // (factor para la pendiente, unidades para el plano) y se pintan en orden fijo: sombra, anillo, centro.
  /** Antes que todo: los cuerpos que van por encima de los nodos llevan −1000 (capaAvatares, `ordenarFrenteANodos`). */
  const ORDEN_DE_LA_PLACA = -2000
  // 21/12: donde hay foto se marca un bit de la plantilla: los aros de los jugadores (planos en el suelo) no se pintan encima de ella (`crearAro`).
  const MARCA_DE_FOTO = { stencilWrite: true, stencilRef: BIT_DE_FOTO, stencilWriteMask: BIT_DE_FOTO, stencilZPass: THREE.ReplaceStencilOp }
  const SOBRE_EL_SUELO ={ polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -60 } as const
  const matAncla = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide, ...SOBRE_EL_SUELO }) // no-tema: anclaje, como el marco de la miniatura
  const matVara = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide, depthWrite: false }) // no-tema: poste, como el marco de la miniatura
  const matAnclaDentro = new THREE.MeshBasicMaterial({ color: COLOR_ANCLA_DENTRO, side: THREE.DoubleSide, ...SOBRE_EL_SUELO })
  // El marco local tiene el norte invertido (escala −y): sin `DoubleSide` las caras quedarían de espaldas.
  const matSombra = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, ...SOBRE_EL_SUELO }) // no-tema: sombra
  const piezas = new Map<string, Pieza>()
  const imagenes = new Map<string, HTMLImageElement>()
  let hay = false
  let liberado = false
  let zoom = 0
  // 16/12 (el dueño: "desaparece de golpe cuando desampliamos"): su propio fundido 0-1 con la misma curva y duración que el de los cuerpos
  // (`FUNDIDO_VISTA_MS`, `curvaDeMezcla`, como mucho 40 ms por fotograma): el cartel crece desde su piquito al entrar la vista 3D y encoge hacia él al salir.
  let vis = 0
  let visT = 0
  const _m = new THREE.Matrix4()
  const _s = new THREE.Matrix4()
  const _r = new THREE.Matrix4()
  const _v = new THREE.Vector4()
  const _p = new THREE.Vector3()

  function pieza(s: SitioDeCartel): Pieza {
    let p = piezas.get(s.clave)
    if (!p) {
      const textura = new THREE.CanvasTexture(lienzoDeCartel(imagenes.get(s.url ?? '') ?? null, s.cuantas))
      textura.anisotropy = 4
      // 16/12 (el dueño: «la tarjeta en 3D se ve translúcida»): el lienzo es sRGB; sin decirlo, three lo trata como lineal y el volcado a pantalla
      // lo vuelve a codificar: todo sale lavado, como un velo. Con sRGB la tarjeta sale con los colores de la foto.
      textura.colorSpace = THREE.SRGBColorSpace
      // 21/12 (el dueño, iPhone: «la foto nunca puede ponerse encima de un personaje»): la placa se inclina hacia atrás con la vista y tapaba
      // los pies de quien estaba detrás (tú, si la foto es de donde estás). Se pinta la primera (`ORDEN_DE_LA_PLACA`) y sin escribir
      // profundidad: cualquier cuerpo, delante o detrás, queda siempre encima de ella.
      const material = new THREE.MeshBasicMaterial({ map: textura, side: THREE.DoubleSide, transparent: false, alphaTest: 0.5, depthWrite: false, ...MARCA_DE_FOTO }) // 100 % opaco: el alfa sólo recorta la forma
      const raiz = new THREE.Group()
      raiz.matrixAutoUpdate = false
      const tarjeta = new THREE.Mesh(placa, material)
      const poste = new THREE.Mesh(vara, matVara)
      raiz.add(new THREE.Mesh(sombra, matSombra), new THREE.Mesh(anclaDentro, matAnclaDentro), new THREE.Mesh(ancla, matAncla), tarjeta, poste)
      raiz.children[0].renderOrder = 1
      raiz.children[1].renderOrder = 2
      raiz.children[2].renderOrder = 2
      tarjeta.renderOrder = ORDEN_DE_LA_PLACA
      poste.renderOrder = ORDEN_DE_LA_PLACA - 1 // detrás de todos: asoma sólo por encima de las cabezas
      for (const m of raiz.children) m.frustumCulled = false
      grupo.add(raiz)
      p = { sitio: s, raiz, material, textura, url: undefined, cuantas: s.cuantas, cota: null, caja: null, suelo: -Infinity, sueloX: 0, tarjeta, orden: null, poste, alto: 0, toque: null }
      piezas.set(s.clave, p)
    }
    p.sitio = s
    if (p.url !== s.url || p.cuantas !== s.cuantas) {
      p.url = s.url
      p.cuantas = s.cuantas
      const url = s.url
      const lista = url ? imagenes.get(url) : undefined
      if (lista) ponerImagen(p, lista)
      else if (url) {
        cargarImagen(url, (img) => {
          if (liberado) return
          imagenes.set(url, img)
          for (const q of piezas.values()) if (q.url === url) ponerImagen(q, img)
        })
      }
    }
    return p
  }
  function ponerImagen(p: Pieza, img: HTMLImageElement) {
    p.textura.image = lienzoDeCartel(img, p.cuantas)
    p.textura.needsUpdate = true
    opciones.repintar()
  }
  function quitar(clave: string) {
    const p = piezas.get(clave)
    if (!p) return
    grupo.remove(p.raiz)
    p.textura.dispose()
    p.material.dispose()
    piezas.delete(clave)
  }

  return {
    grupo,
    mezcla: () => curvaDeMezcla(vis),
    activo: () => true,
    hayQueDibujar: () => hay,
    esperaHastaElSiguiente: () => null,
    zonaEnPantalla: () => {
      let zona: ZonaEnPantalla | null = null
      for (const p of piezas.values()) {
        if (!p.raiz.visible) continue
        if (!p.caja) return 'todo'
        zona = zona ? { x0: Math.min(zona.x0, p.caja.x0), y0: Math.min(zona.y0, p.caja.y0), x1: Math.max(zona.x1, p.caja.x1), y1: Math.max(zona.y1, p.caja.y1) } : p.caja
      }
      return zona
    },
    alRenderizar(ctx: ContextoDeFotograma) {
      const mapa = ctx.mapa
      // Sólo los cercanos al centro del mapa (`CARTEL_LEJOS_M`); los demás, fuera (se rehacen al acercarse: la foto ya está bajada).
      const centro = mapa.getCenter()
      const kCentro = 111320 * Math.cos((centro.lat * Math.PI) / 180)
      const cerca = (s: SitioDeCartel) => Math.hypot((s.lon - centro.lng) * kCentro, (s.lat - centro.lat) * 111320) <= CARTEL_LEJOS_M * Math.max(1, 2 ** (17.5 - ctx.zoom))
      const quiere = !liberado && opciones.visibles()
      const dt = Math.min(40, Math.max(0, ctx.ahora - visT))
      vis = pasoDeMezcla(vis, quiere ? 1 : 0, dt)
      visT = ctx.ahora
      const sitios = liberado || (!quiere && vis <= 0) ? [] : opciones.sitios().filter(cerca)
      const vivos = new Set(sitios.map((s) => s.clave))
      for (const clave of [...piezas.keys()]) if (!vivos.has(clave)) quitar(clave)
      const vista = ctx.conTerreno ? mapa.getBounds() : null
      hay = false
      zoom = ctx.zoom
      const lienzo = mapa.getCanvas()
      const ancho = lienzo.clientWidth || 1
      const alto = lienzo.clientHeight || 1
      const yo = opciones.tuCuerpo?.() ?? null
      const gente = opciones.gente?.() ?? []
      const cuerpoM = alturaVirtualM(ctx.zoom, centro.lat)
      for (const s of sitios) {
        const p = pieza(s)
        // La cota del suelo: al instante si no se conoce y luego sólo en reposo (cada medio segundo): moviendo la vista el relieve se afina y
        // movía el cartel; además se dibuja con un suavizado de ~0,3 s.
        if (ctx.conTerreno && (!p.cota || (!ctx.enMovimiento && ctx.ahora - p.cota.en > 500))) {
          const el = cotaDelRelieve(mapa, s.lon, s.lat, p, ctx.ahora, vista)
          if (el !== null) p.cota = { el, en: ctx.ahora }
        }
        // 16/12: sin cota de verdad (el 0 de MapLibre sin tesela de relieve) no se pinta ni se toca: era una zona fantasma a 0 m.
        if (ctx.conTerreno && !p.cota) {
          p.raiz.visible = false
          p.caja = null
          continue
        }
        if (p.cota) {
          p.cotaVista = p.cotaVista === undefined || p.cotaT === undefined ? p.cota.el : p.cotaVista + (p.cota.el - p.cotaVista) * (1 - Math.exp(-Math.max(0, ctx.ahora - p.cotaT) / 300))
          p.cotaT = ctx.ahora
        }
        const kLon = 111320 * Math.cos((s.lat * Math.PI) / 180)
        const mPx = metrosPorPxDeTarjeta(ctx.zoom, s.lat)
        const holguraM = holguraCartelCuerpoM(ctx.zoom, s.lat)
        const medioM = (LADO_FOTO_PX / 2) * mPx
        const relYo = yo && { este: (yo.lon - s.lon) * kLon, norte: (yo.lat - s.lat) * 111320 }
        p.orden = relYo
          ? {
              // Lo que estás más lejos que la placa (+: placa delante de ti) y a qué lado.
              fondoM: relYo.este * Math.sin(ctx.rumbo) + relYo.norte * Math.cos(ctx.rumbo),
              ladoM: Math.abs(relYo.este * Math.cos(ctx.rumbo) - relYo.norte * Math.sin(ctx.rumbo)),
              medioM,
              holguraM,
            }
          : null
        p.dibujado = [s.lon, s.lat]
        const mc = maplibregl.MercatorCoordinate.fromLngLat(p.dibujado, ctx.conTerreno && p.cota ? p.cotaVista ?? p.cota.el : 0)
        const u = mc.meterInMercatorCoordinateUnits() * mPx
        // De cara a la cámara como la miniatura (viewport): la tarjeta se inclina hacia atrás lo que se inclina la vista.
        const inclin = (mapa.getPitch() * Math.PI) / 180
        p.tarjeta.rotation.x = -inclin
        // 26/12: con el tamaño al que se dibuja CADA uno (`escala`): en un corro los cuerpos encogen, y los postes, calculados con el cuerpo
        // entero, medían casi tres y se metían bajo la brújula.
        const hasta = gente.reduce((m, g) => Math.max(m, alturaDeCartelM([Math.hypot((g.lon - s.lon) * kLon, (g.lat - s.lat) * 111320)], cuerpoM * g.escala)), 0) / mPx
        // Al aparecer (aún sin tamaño) nace ya en su altura; luego la sigue en ~0,2 s.
        p.alto = p.raiz.visible ? p.alto + (hasta - p.alto) * (1 - Math.exp(-dt / 120)) : hasta
        p.tarjeta.position.z = p.alto
        p.poste.scale.z = Math.max(0.01, p.alto)
        p.poste.visible = p.alto > 1
        // Marco local: x al este, y al norte, z arriba (de ahí la escala −y en Mercator). De cara a la cámara: gira −rumbo.
        // Crece desde su piquito cuando se enseñan los cuerpos (`visibles`) y encoge al salir de la vista 3D.
        // 25/12 (iPhone: «si giro o amplío desaparece la foto y no vuelve hasta pasar por la vista 2D»): sólo con la suya. Antes también con la de TU
        // cuerpo, que vale 0 en cuanto te sales de la pantalla: se iban todas las fotos contigo.
        const e = curvaDeMezcla(vis)
        if (e < 0.02) {
          p.raiz.visible = false
          p.caja = null
          hay = true // sigue pidiendo fotogramas hasta que entre
          continue
        }
        _s.makeScale(u * e, -u * e, u * e)
        _r.makeRotationZ(-ctx.rumbo)
        _m.makeTranslation(mc.x - ctx.origen.x, mc.y - ctx.origen.y, mc.z).multiply(_s).multiply(_r)
        p.raiz.matrix.copy(_m)
        p.raiz.matrixWorldNeedsUpdate = true
        p.raiz.visible = true
        hay = true
        // Su rectángulo en pantalla (para tocarlo y para pintar sólo ese trozo): las esquinas de la placa y de la sombra.
        let caja: ZonaEnPantalla | null = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
        const toque: ZonaEnPantalla = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
        p.suelo = -Infinity
        const sen = Math.sin(inclin)
        const cos = Math.cos(inclin)
        for (const [x, y, z] of [
          [0, 0, 0],
          [0, 0, p.alto],
          [-MEDIO_ANCHO, ALTO_PLACA * sen, p.alto + ALTO_PLACA * cos],
          [MEDIO_ANCHO, ALTO_PLACA * sen, p.alto + ALTO_PLACA * cos],
          [-LADO_FOTO_PX / 2, LADO_FOTO_PX * 0.2, 0],
          [LADO_FOTO_PX / 2, -LADO_FOTO_PX * 0.2, 0],
          [LADO_FOTO_PX / 2, LADO_FOTO_PX * 0.2, 0],
          [-LADO_FOTO_PX / 2, -LADO_FOTO_PX * 0.2, 0],
        ]) {
          _p.set(x, y, z).applyMatrix4(_m)
          _v.set(_p.x, _p.y, _p.z, 1).applyMatrix4(ctx.proyeccion)
          if (_v.w <= 0) {
            caja = null
            break
          }
          const sx = (0.5 + _v.x / _v.w / 2) * ancho
          const sy = (0.5 - _v.y / _v.w / 2) * alto
          if (x === 0 && y === 0 && z === 0) {
            p.suelo = sy
            p.sueloX = sx
          }
          // Se toca la tarjeta; el poste no (pasa por delante de quien esté ahí).
          if (z > 0 || p.alto < 1) {
            toque.x0 = Math.min(toque.x0, sx)
            toque.y0 = Math.min(toque.y0, sy)
            toque.x1 = Math.max(toque.x1, sx)
            toque.y1 = Math.max(toque.y1, sy)
          }
          caja = { x0: Math.min(caja.x0, sx), y0: Math.min(caja.y0, sy), x1: Math.max(caja.x1, sx), y1: Math.max(caja.y1, sy) }
        }
        p.caja = caja
        p.toque = caja && toque
      }
    },
    tocado(x, y) {
      // El más cercano a la cámara primero (el que apoya más abajo en pantalla).
      let mejor: Pieza | null = null
      for (const p of piezas.values()) {
        const c = p.toque
        if (!p.raiz.visible || !c || x < c.x0 || x > c.x1 || y < c.y0 || y > c.y1) continue
        if (!mejor || p.suelo > mejor.suelo) mejor = p
      }
      // En alto no la tapa nadie: gana el toque aunque sus pies queden detrás.
      return mejor ? { sitio: mejor.sitio, suelo: mejor.alto > 1 ? Infinity : mejor.suelo } : null
    },
    liberar() {
      liberado = true
      for (const clave of [...piezas.keys()]) quitar(clave)
      for (const g of [placa, vara, sombra, ancla, anclaDentro]) g.dispose()
      matAncla.dispose()
      matAnclaDentro.dispose()
      matVara.dispose()
      matSombra.dispose()
      imagenes.clear()
      hay = false
    },
    diagnostico: () => [...piezas.values()].map((p) => ({ clave: p.sitio.clave, lat: p.sitio.lat, lon: p.sitio.lon, radio: radioDeCartelM(zoom, p.sitio.lat), caja: p.caja, orden: p.orden, punta: [p.sueloX, p.suelo] as [number, number], dibujado: p.dibujado ?? null })),
  }
}
