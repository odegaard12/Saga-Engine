import * as THREE from 'three'
import * as maplibregl from 'maplibre-gl'
import type { ComplementoDeCapa, ContextoDeFotograma, ZonaEnPantalla } from '../nodosTresD'
import { cotaDelRelieve } from './cotaDelRelieve'
import { ALTO_CARTEL_M, ALTURA_POSTE_M, ANCHO_CARTEL_M, apartadoDelCuerpo, escalaDeCartel, radioDeCartelM, holguraCartelCuerpoM, type SitioDeCartel } from './cartelDeFoto'

/**
 * 15/12 (propuesta A): los carteles de las fotos con cuerpos 3D, en la MISMA escena three.js que los cuerpos (la profundidad es la de
 * verdad: un cuerpo delante lo tapa, uno detrás queda tapado). Cada uno: la foto con marco blanco de la altura de un cuerpo a la escala de
 * ahora, sobre un poste corto, con su sombra en el suelo, en su sitio (`sitiosDeCarteles`) y girando sólo en vertical para mirar a la cámara.
 * `tocado(x, y)` dice qué cartel hay bajo un toque (px CSS) para abrir su foto, y dónde apoya en pantalla (`suelo`, px CSS) para compararlo con
 * un cuerpo (`cuerpoTapaAlCartel`). Con tu cuerpo encima, se dibuja apartado de ti (`apartadoDelCuerpo`).
 */
export type CartelesDeFotos = ComplementoDeCapa & {
  tocado: (x: number, y: number) => { sitio: SitioDeCartel; suelo: number } | null
  /** Para el banco: dónde se pintó cada cartel en el último fotograma (su sitio y su rectángulo en pantalla). */
  diagnostico: () => { clave: string; lat: number; lon: number; radio: number; caja: ZonaEnPantalla | null }[]
  /** 16/12: al desmontar, suelta texturas, materiales y geometrías (antes se quedaban en la GPU). */
  liberar: () => void
}

/**
 * 16/12: más lejos que esto del centro del mapa el cartel ni se calcula ni se pinta (y suelta su textura): antes cada foto de la
 * partida se dibujaba y proyectaba en cada fotograma aunque estuviera a kilómetros.
 */
export const CARTEL_LEJOS_M = 500

/** Píxeles de la textura de una foto (4:3 con marco). */
const TEX_ANCHO = 512
const TEX_ALTO = Math.round((TEX_ANCHO * ALTO_CARTEL_M) / ANCHO_CARTEL_M)
const MARCO_PX = 18

function lienzoDeCartel(imagen: HTMLImageElement | null): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = TEX_ANCHO
  c.height = TEX_ALTO
  const g = c.getContext('2d')
  if (!g) return c
  g.fillStyle = '#f8fafc' // no-tema: marco horneado en la textura del cartel, como el de la miniatura
  g.fillRect(0, 0, TEX_ANCHO, TEX_ALTO)
  const w = TEX_ANCHO - 2 * MARCO_PX
  const h = TEX_ALTO - 2 * MARCO_PX
  if (imagen && imagen.width > 0) {
    // Recorte centrado, como `object-fit: cover`.
    const s = Math.max(w / imagen.width, h / imagen.height)
    g.save()
    g.beginPath()
    g.rect(MARCO_PX, MARCO_PX, w, h)
    g.clip()
    g.drawImage(imagen, MARCO_PX + (w - imagen.width * s) / 2, MARCO_PX + (h - imagen.height * s) / 2, imagen.width * s, imagen.height * s)
    g.restore()
  } else {
    g.fillStyle = '#94a3b8' // no-tema: hueco de foto sin cargar, como en la miniatura
    g.fillRect(MARCO_PX, MARCO_PX, w, h)
  }
  return c
}

type Pieza = {
  sitio: SitioDeCartel
  raiz: THREE.Group
  material: THREE.MeshBasicMaterial
  textura: THREE.CanvasTexture
  url: string | undefined
  cota: { el: number; en: number } | null
  /** Desde cuándo el relieve da 0 en su sitio (ver `cotaDelRelieve`). */
  ceroDesde?: number
  caja: ZonaEnPantalla | null
  /** Dónde apoya el poste en pantalla (px CSS, y). */
  suelo: number
}

export function crearCartelesDeFotos(opciones: {
  sitios: () => readonly SitioDeCartel[]
  visibles: () => boolean
  repintar: () => void
  /** Dónde se dibuja TU cuerpo (lat/lon), o null si no se dibuja. */
  tuCuerpo?: () => { lat: number; lon: number } | null
}): CartelesDeFotos {
  const grupo = new THREE.Group()
  grupo.name = 'carteles-de-fotos'
  // Geometría común (en metros de un cuerpo de 1,75 m; el marco escala con los cuerpos).
  const placa = new THREE.PlaneGeometry(ANCHO_CARTEL_M, ALTO_CARTEL_M)
  placa.rotateX(Math.PI / 2) // de pie, de cara al sur del marco local (ver la colocación)
  placa.translate(0, 0, ALTURA_POSTE_M + ALTO_CARTEL_M / 2)
  const poste = new THREE.BoxGeometry(0.07, 0.07, ALTURA_POSTE_M + 0.1)
  poste.translate(0, 0.04, (ALTURA_POSTE_M + 0.1) / 2)
  const sombra = new THREE.CircleGeometry(0.5, 32)
  sombra.scale(ANCHO_CARTEL_M * 0.9, 0.5, 1)
  sombra.translate(0, 0, 0.02)
  const matPoste = new THREE.MeshBasicMaterial({ color: 0x3b3530 }) // no-tema: madera del poste, horneada en la escena
  // El marco local tiene el norte invertido (escala −y): sin `DoubleSide` las caras quedarían de espaldas.
  const matSombra = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }) // no-tema: sombra
  const piezas = new Map<string, Pieza>()
  const imagenes = new Map<string, HTMLImageElement>()
  let hay = false
  let liberado = false
  let zoom = 0
  const _m = new THREE.Matrix4()
  const _s = new THREE.Matrix4()
  const _r = new THREE.Matrix4()
  const _v = new THREE.Vector4()
  const _p = new THREE.Vector3()

  function pieza(s: SitioDeCartel): Pieza {
    let p = piezas.get(s.clave)
    if (!p) {
      const textura = new THREE.CanvasTexture(lienzoDeCartel(imagenes.get(s.url ?? '') ?? null))
      textura.anisotropy = 4
      const material = new THREE.MeshBasicMaterial({ map: textura, side: THREE.DoubleSide })
      const raiz = new THREE.Group()
      raiz.matrixAutoUpdate = false
      raiz.add(new THREE.Mesh(sombra, matSombra), new THREE.Mesh(poste, matPoste), new THREE.Mesh(placa, material))
      for (const m of raiz.children) m.frustumCulled = false
      grupo.add(raiz)
      p = { sitio: s, raiz, material, textura, url: undefined, cota: null, caja: null, suelo: -Infinity }
      piezas.set(s.clave, p)
    }
    p.sitio = s
    if (p.url !== s.url) {
      p.url = s.url
      const url = s.url
      const lista = url ? imagenes.get(url) : undefined
      if (lista) ponerImagen(p, lista)
      else if (url) {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => {
          if (liberado) return
          imagenes.set(url, img)
          for (const q of piezas.values()) if (q.url === url) ponerImagen(q, img)
        }
        img.src = url
      }
    }
    return p
  }
  function ponerImagen(p: Pieza, img: HTMLImageElement) {
    p.textura.image = lienzoDeCartel(img)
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
      const cerca = (s: SitioDeCartel) => Math.hypot((s.lon - centro.lng) * kCentro, (s.lat - centro.lat) * 111320) <= CARTEL_LEJOS_M
      const sitios = liberado || !opciones.visibles() ? [] : opciones.sitios().filter(cerca)
      const vivos = new Set(sitios.map((s) => s.clave))
      for (const clave of [...piezas.keys()]) if (!vivos.has(clave)) quitar(clave)
      const vista = ctx.conTerreno ? mapa.getBounds() : null
      hay = false
      zoom = ctx.zoom
      const lienzo = mapa.getCanvas()
      const ancho = lienzo.clientWidth || 1
      const alto = lienzo.clientHeight || 1
      const yo = opciones.tuCuerpo?.() ?? null
      for (const s of sitios) {
        const p = pieza(s)
        // La cota del suelo, como la de los cuerpos: al instante si no se conoce, y luego cada medio segundo.
        if (ctx.conTerreno && (!p.cota || ctx.ahora - p.cota.en > (ctx.enMovimiento ? 250 : 500))) {
          const el = cotaDelRelieve(mapa, s.lon, s.lat, p, ctx.ahora, vista)
          if (el !== null) p.cota = { el, en: ctx.ahora }
        }
        // 16/12: sin cota de verdad (el 0 de MapLibre sin tesela de relieve) no se pinta ni se toca: era una zona fantasma a 0 m.
        if (ctx.conTerreno && !p.cota) {
          p.raiz.visible = false
          p.caja = null
          continue
        }
        const kLon = 111320 * Math.cos((s.lat * Math.PI) / 180)
        const aparte = apartadoDelCuerpo(yo && { este: (yo.lon - s.lon) * kLon, norte: (yo.lat - s.lat) * 111320 }, ctx.rumbo, radioDeCartelM(ctx.zoom, s.lat), holguraCartelCuerpoM(ctx.zoom, s.lat))
        const mc = maplibregl.MercatorCoordinate.fromLngLat([s.lon + aparte.este / kLon, s.lat + aparte.norte / 111320], ctx.conTerreno && p.cota ? p.cota.el : 0)
        const u = mc.meterInMercatorCoordinateUnits() * escalaDeCartel(ctx.zoom, s.lat)
        // Marco local: x al este, y al norte, z arriba (de ahí la escala −y en Mercator). De cara a la cámara: gira −rumbo.
        _s.makeScale(u, -u, u)
        _r.makeRotationZ(-ctx.rumbo)
        _m.makeTranslation(mc.x - ctx.origen.x, mc.y - ctx.origen.y, mc.z).multiply(_s).multiply(_r)
        p.raiz.matrix.copy(_m)
        p.raiz.matrixWorldNeedsUpdate = true
        p.raiz.visible = true
        hay = true
        // Su rectángulo en pantalla (para tocarlo y para pintar sólo ese trozo): las esquinas de la placa y de la sombra.
        let caja: ZonaEnPantalla | null = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
        p.suelo = -Infinity
        for (const [x, y, z] of [
          [0, 0, 0],
          [-ANCHO_CARTEL_M / 2, 0, ALTURA_POSTE_M + ALTO_CARTEL_M],
          [ANCHO_CARTEL_M / 2, 0, ALTURA_POSTE_M + ALTO_CARTEL_M],
          [-ANCHO_CARTEL_M / 2, 0.3, 0],
          [ANCHO_CARTEL_M / 2, -0.3, 0],
          [ANCHO_CARTEL_M / 2, 0.3, 0],
          [-ANCHO_CARTEL_M / 2, -0.3, 0],
        ]) {
          _p.set(x, y, z).applyMatrix4(_m)
          _v.set(_p.x, _p.y, _p.z, 1).applyMatrix4(ctx.proyeccion)
          if (_v.w <= 0) {
            caja = null
            break
          }
          const sx = (0.5 + _v.x / _v.w / 2) * ancho
          const sy = (0.5 - _v.y / _v.w / 2) * alto
          if (x === 0 && y === 0 && z === 0) p.suelo = sy
          caja = { x0: Math.min(caja.x0, sx), y0: Math.min(caja.y0, sy), x1: Math.max(caja.x1, sx), y1: Math.max(caja.y1, sy) }
        }
        p.caja = caja
      }
    },
    tocado(x, y) {
      // El más cercano a la cámara primero (el que apoya más abajo en pantalla).
      let mejor: Pieza | null = null
      for (const p of piezas.values()) {
        const c = p.caja
        if (!p.raiz.visible || !c || x < c.x0 || x > c.x1 || y < c.y0 || y > c.y1) continue
        if (!mejor || p.suelo > mejor.suelo) mejor = p
      }
      return mejor ? { sitio: mejor.sitio, suelo: mejor.suelo } : null
    },
    liberar() {
      liberado = true
      for (const clave of [...piezas.keys()]) quitar(clave)
      for (const g of [placa, poste, sombra]) g.dispose()
      matPoste.dispose()
      matSombra.dispose()
      imagenes.clear()
      hay = false
    },
    diagnostico: () => [...piezas.values()].map((p) => ({ clave: p.sitio.clave, lat: p.sitio.lat, lon: p.sitio.lon, radio: radioDeCartelM(zoom, p.sitio.lat), caja: p.caja })),
  }
}
