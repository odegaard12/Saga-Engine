import * as THREE from 'three'
import * as maplibregl from 'maplibre-gl'
import { SOPORTE_DE_FOTO, pintarCuentaEnElSoporte, renderizarSoporteDeFoto, type SoporteDeFoto } from '../bolaRenderizada'
import { correccionDeRecorte, type ComplementoDeCapa, type ContextoDeFotograma, type ZonaEnPantalla } from '../nodosTresD'
import { BORDE_DE_SILUETA, VERTICES_DE_PIE, cuadroDePie, dondeNoHayNadieDelante, ponerDePie, rectasDeNodos, siluetasDeNodos, vistaDePie } from '../ocultarTrasNodos'
import { prefiereMenosMovimiento } from '../../avatares/celebracion'
import { ESTATURA_REAL_M, RADIO_CUERPO_M, ZOOM_MINIMO_CUERPOS, alturaVirtualM, curvaDeMezcla, factorDeTamanoDeNodo, pasoDeMezcla } from '../../avatares3d/mixamo/lodAvatares'
import { cargarImagen } from './cargarImagen'
import { plantarPoste, tamanoDeSoporte, type SitioDeCartel } from './cartelDeFoto'
import { cotaDelRelieve } from './cotaDelRelieve'

/**
 * 29/12 (el dueño: «la foto no es 3D como los nodos; hay que hacerlo igual, y que los personajes que pasan por detrás se difuminen»): con cuerpos 3D cada foto es
 * una pieza de la familia de los nodos: una imagen horneada con su misma luz y su misma cámara (`renderizarSoporteDeFoto`: peana, poste y marco con grosor), de
 * pie en su coordenada y del tamaño de los nodos, con la foto puesta en el hueco del marco. Se pinta en la escena de los cuerpos y se porta como un nodo:
 *  - su silueta se escribe en la profundidad y en la plantilla: a quien queda detrás se le ve como una sombra a través de ella (`fantasmasDe`);
 *  - su rectángulo va a `rectasDeNodos`: con él cada cuerpo decide si va entero por delante o por detrás (`cuerpoRespetaAlNodo`);
 *  - un nodo o una persona más cercanos la tapan.
 * No aparta a nadie y no depende de la cámara: clavada en su coordenada o, si alguien está parado justo ahí, a su lado (`plantarPoste`), con el marco por encima de las cabezas.
 *
 * La de un NODO no tiene poste propio: cuelga del suyo con un brazo (`SOPORTE_DE_FOTO.nodo`), a su derecha en la pantalla con cualquier rumbo, en su mismo plano. Su pie es
 * el que calcula la silueta de ese nodo en el mismo fotograma (`SiluetaDeNodo.pie`): no se despegan.
 */
export type CartelesDeFotos = ComplementoDeCapa & {
  /** Qué foto hay bajo un toque (px CSS) y dónde apoya en pantalla, para compararla con un cuerpo (`cuerpoTapaAlCartel`). */
  tocado: (x: number, y: number) => { sitio: SitioDeCartel; suelo: number } | null
  /** Dónde está clavado su poste ahora (el índice de grupo de `SitioDeCartel`), o null si no se dibuja. */
  plantada: (grupo: number) => { lat: number; lon: number } | null
  /** Para el banco: dónde se pintó cada una en el último fotograma (la pieza entera, su marco y su punto del suelo). */
  diagnostico: () => { clave: string; lat: number; lon: number; caja: ZonaEnPantalla | null; marco: ZonaEnPantalla | null; punta: [number, number]; estrenada: boolean }[]
  /** Cuánto se ven ahora (0-1): la miniatura 2D se apaga justo con eso, así siempre hay una y sólo una. */
  mezcla: () => number
  liberar: () => void
}

/**
 * 16/12: más lejos que esto del centro del mapa la foto ni se calcula ni se pinta (y suelta su textura). 25/12: por debajo de z17,5, el doble por nivel (lo que se ve).
 */
export const CARTEL_LEJOS_M = 500
/** Desde este zoom, y con el mapa quieto, las de alrededor se preparan ya en la vista 2D: al pasar a 3D no hay nada que compilar ni que subir a la gráfica. */
const ZOOM_DE_PREPARAR = 15
/** Lo que se espera, como mucho, a la cota de las que están a la vista antes de cambiar la miniatura por la pieza (mientras tanto sigue la miniatura). */
const ESPERA_MAXIMA_DE_COTA_MS = 2000
/** Lo que tarda en irse al hueco si alguien se para donde estaba el poste. */
const MUDANZA_MS = 180
/** Lado de la textura de la foto: su hueco mide como mucho ~190 px en pantalla. */
const LADO_TEXTURA = 256
/** Un dedo no acierta a menos. */
const TOCABLE_MIN_PX = 44

const LEER = /* glsl */ `
uniform sampler2D soporte;
uniform vec4 hueco; // e, f, ka y kd de SoporteDeFoto
uniform vec2 resto; // kc y suelo
varying vec2 vUv;
// Dónde cae este píxel en la foto (0-1) y si está dentro de ella.
vec3 enLaFoto() {
  float a = (vUv.x - hueco.x) / hueco.z;
  vec2 q = vec2(a, (vUv.y - hueco.y - resto.x * a) / hueco.w);
  vec2 d = step(vec2(0.0), q) * step(q, vec2(1.0));
  return vec3(q, d.x * d.y);
}`
/** El soporte (sRGB, con el alfa ya multiplicado) sobre la foto. La escena trabaja con luz lineal y el volcado la pasa a sRGB: aquí, al revés, para que salga tal cual. */
const COLOR = /* glsl */ `${LEER}
uniform sampler2D foto;
uniform float conFoto;
void main() {
  vec4 s = texture2D(soporte, vUv);
  vec3 q = enLaFoto();
  float deLaFoto = q.z * (1.0 - s.a);
  float alfa = s.a + deLaFoto;
  vec3 c = (s.rgb + mix(vec3(0.58, 0.64, 0.72), texture2D(foto, q.xy).rgb, conFoto) * deLaFoto) / max(alfa, 0.001);
  gl_FragColor = vec4(mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)) * alfa, alfa);
}`
const SILUETA = /* glsl */ `${LEER}
${BORDE_DE_SILUETA}
void main() {
  float s = texture2D(soporte, vUv).a;
  float alfa = s + enLaFoto().z * (1.0 - s);
  if (vUv.y > resto.y) discard;
  gl_FragColor = bordeDeSilueta(alfa);
}`

type Pieza = {
  sitio: SitioDeCartel
  medidas: SoporteDeFoto
  grupo: THREE.Group
  color: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  silueta: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  url: string | undefined
  foto: THREE.Texture | null
  /** Dónde se clava y dónde se ve (camino de ahí), en anchos de cuerpo desde su coordenada (`plantarPoste`). */
  planta: { x: number; y: number }
  plantaVista: { x: number; y: number } | null
  cota: { el: number; en: number } | null
  /** 16/12: la cota con la que se dibuja: sigue a `cota` con un suavizado (el relieve se afina al orbitar y la foto se «reubicaba»). */
  cotaVista?: number
  cotaT?: number
  /** Desde cuándo el relieve da 0 en su sitio (ver `cotaDelRelieve`). */
  ceroDesde?: number
  /** Ya se dibujó una vez con lo que lleva (programa compilado y texturas en la gráfica). */
  estrenada: boolean
  caja: ZonaEnPantalla | null
  marco: ZonaEnPantalla | null
  punta: [number, number]
  suelo?: { lat: number; lon: number }
}

function textura(lienzo: HTMLCanvasElement): THREE.Texture {
  const t = new THREE.CanvasTexture(lienzo)
  t.flipY = false
  t.premultiplyAlpha = true
  return t
}

export function crearCartelesDeFotos(opciones: {
  sitios: () => readonly SitioDeCartel[]
  /** Quien está parado, donde se le dibuja, y los nodos: donde no se puede clavar un poste. */
  gente?: () => readonly { lat: number; lon: number }[]
  visibles: () => boolean
  repintar: () => void
}): CartelesDeFotos {
  const grupo = new THREE.Group()
  grupo.name = 'carteles-de-fotos'
  const cuadro = cuadroDePie()
  const soportes = new Map<string, THREE.Texture>()
  const piezas = new Map<string, Pieza>()
  const imagenes = new Map<string, HTMLImageElement>()
  const reducido = typeof window !== 'undefined' && prefiereMenosMovimiento(window.matchMedia?.bind(window))
  let hay = false
  let liberado = false
  let sigue = false
  let pedidaEn = Number.NaN
  // 16/12: su propio fundido 0-1 con la misma curva y duración que el de los cuerpos: la pieza crece desde el suelo al entrar la vista 3D y encoge al salir.
  let vis = 0
  let visT = 0
  /** El zoom del fotograma anterior: por debajo de `ZOOM_MINIMO_CUERPOS` la miniatura medía 0 y no hay nada que fundir. */
  let zoomAntes = 0
  let rendererVisto: THREE.WebGLRenderer | null = null
  const _v = new THREE.Vector4()
  const _p = new THREE.Vector3()

  const pieDelNodo = (s: SitioDeCartel) => siluetasDeNodos.find((n) => n.clave === s.nodo)?.pie
  const claveDeSoporte = (s: SitioDeCartel): string => `${s.nodo === null ? 'campo' : 'nodo'}-${Math.min(100, s.cuantas)}`
  /** El soporte con su cuenta, o null si este navegador no puede hornearlo (se queda la miniatura). */
  function soporte(s: SitioDeCartel): THREE.Texture | null {
    const datos = renderizarSoporteDeFoto(s.cuantas, s.nodo !== null)
    if (!datos) return null
    const lienzo = document.createElement('canvas')
    lienzo.width = datos.width
    lienzo.height = datos.height
    const g = lienzo.getContext('2d')
    if (!g) return null
    g.putImageData(datos, 0, 0)
    pintarCuentaEnElSoporte(g, Math.min(100, s.cuantas), SOPORTE_DE_FOTO[s.nodo === null ? 'campo' : 'nodo'])
    // Cada foto que se suma a un montón estrena soporte (~2 MB): los que ya no lleva ningún sitio, fuera.
    const enUso = new Set(opciones.sitios().map(claveDeSoporte))
    for (const [clave, vieja] of soportes) {
      if (enUso.has(clave)) continue
      vieja.dispose()
      soportes.delete(clave)
    }
    const t = textura(lienzo)
    soportes.set(claveDeSoporte(s), t)
    return t
  }

  function ponerImagen(p: Pieza, imagen: HTMLImageElement) {
    const lienzo = document.createElement('canvas')
    lienzo.width = lienzo.height = LADO_TEXTURA
    const g = lienzo.getContext('2d')
    if (!g || !(imagen.width > 0)) return
    // Recorte centrado, como `object-fit: cover`.
    const s = Math.max(LADO_TEXTURA / imagen.width, LADO_TEXTURA / imagen.height)
    g.drawImage(imagen, (LADO_TEXTURA - imagen.width * s) / 2, (LADO_TEXTURA - imagen.height * s) / 2, imagen.width * s, imagen.height * s)
    p.foto?.dispose()
    p.foto = textura(lienzo)
    p.color.material.uniforms.foto.value = p.foto
    p.color.material.uniforms.conFoto.value = 1
    p.estrenada = false
    opciones.repintar()
  }

  function pieza(s: SitioDeCartel): Pieza {
    let p = piezas.get(s.clave)
    if (!p) {
      const m = SOPORTE_DE_FOTO[s.nodo === null ? 'campo' : 'nodo']
      const comunes = {
        rect: { value: new THREE.Vector4() },
        profundidad: { value: new THREE.Vector4() },
        corr: { value: correccionDeRecorte },
        soporte: { value: null as THREE.Texture | null },
        hueco: { value: new THREE.Vector4(m.e, m.f, m.ka, m.kd) },
        resto: { value: new THREE.Vector2(m.kc, m.suelo) },
      }
      const color = new THREE.Mesh(
        cuadro,
        new THREE.ShaderMaterial({
          vertexShader: VERTICES_DE_PIE,
          fragmentShader: COLOR,
          uniforms: { ...comunes, foto: { value: null }, conFoto: { value: 0 } },
          // En la lista opaca (se ordena por `renderOrder`), con su propia mezcla: el alfa ya viene multiplicado.
          blending: THREE.CustomBlending,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
          depthWrite: false,
          side: THREE.DoubleSide,
          ...dondeNoHayNadieDelante(),
        })
      )
      const silueta = new THREE.Mesh(
        cuadro,
        new THREE.ShaderMaterial({
          vertexShader: VERTICES_DE_PIE,
          fragmentShader: SILUETA,
          uniforms: comunes,
          colorWrite: false,
          alphaToCoverage: true,
          side: THREE.DoubleSide,
          // Como la de los nodos: donde la foto tapa a alguien, y sólo ahí, se pinta su fantasma.
          ...dondeNoHayNadieDelante(),
          stencilZPass: THREE.ReplaceStencilOp,
        })
      )
      // Tras las siluetas de los nodos (-100) y antes de los fantasmas (-50) y de los cuerpos (0).
      silueta.renderOrder = -80
      color.frustumCulled = silueta.frustumCulled = false
      const raiz = new THREE.Group()
      raiz.add(color, silueta)
      raiz.visible = false
      grupo.add(raiz)
      p = { sitio: s, medidas: m, grupo: raiz, color, silueta, url: undefined, foto: null, planta: { x: 0, y: 0 }, plantaVista: null, cota: null, estrenada: false, caja: null, marco: null, punta: [0, -Infinity] }
      piezas.set(s.clave, p)
    }
    if (p.sitio.cuantas !== s.cuantas) p.estrenada = false
    p.sitio = s
    if (p.url !== s.url) {
      p.url = s.url
      const url = s.url
      const lista = url ? imagenes.get(url) : undefined
      if (lista) ponerImagen(p, lista)
      else if (url) {
        cargarImagen(url, (imagen) => {
          if (liberado) return
          imagenes.set(url, imagen)
          for (const q of piezas.values()) if (q.url === url) ponerImagen(q, imagen)
        })
      }
    }
    return p
  }

  /** Su punto del suelo ahora: su coordenada o, con alguien parado encima, el hueco de al lado. */
  function enElSuelo(p: Pieza, gente: readonly { lat: number; lon: number }[], cuerpoM: number, dt: number): { lat: number; lon: number } {
    const { lat, lon } = p.sitio
    const kx = (111320 * Math.cos((lat * Math.PI) / 180)) / cuerpoM
    const ky = 111320 / cuerpoM
    const cerca = gente.map((g) => ({ x: (g.lon - lon) * kx, y: (g.lat - lat) * ky })).filter((g) => Math.hypot(g.x, g.y) < 3)
    p.planta = plantarPoste(cerca, p.planta)
    const v = (p.plantaVista ??= { ...p.planta })
    const falta = Math.hypot(p.planta.x - v.x, p.planta.y - v.y)
    if (falta > 0.005 && !reducido) {
      const k = 1 - Math.exp(-dt / MUDANZA_MS)
      p.plantaVista = { x: v.x + (p.planta.x - v.x) * k, y: v.y + (p.planta.y - v.y) * k }
      sigue = true
    } else p.plantaVista = { ...p.planta }
    return { lat: lat + p.plantaVista.y / ky, lon: lon + p.plantaVista.x / kx }
  }

  function quitar(clave: string) {
    const p = piezas.get(clave)
    if (!p) return
    grupo.remove(p.grupo)
    p.foto?.dispose()
    p.color.material.dispose()
    p.silueta.material.dispose()
    piezas.delete(clave)
  }

  return {
    grupo,
    mezcla: () => curvaDeMezcla(vis),
    activo: () => true,
    hayQueDibujar: () => hay,
    // Mientras entra, sale, se prepara o se asienta; quieta, ningún fotograma.
    esperaHastaElSiguiente: () => (sigue ? 33 : null),
    zonaEnPantalla: () => {
      let zona: ZonaEnPantalla | null = null
      for (const { grupo: g, caja: c } of piezas.values()) {
        if (!g.visible || !c) continue
        zona = zona ? { x0: Math.min(zona.x0, c.x0), y0: Math.min(zona.y0, c.y0), x1: Math.max(zona.x1, c.x1), y1: Math.max(zona.y1, c.y1) } : c
      }
      return zona
    },
    alRenderizar(ctx: ContextoDeFotograma) {
      const mapa = ctx.mapa
      const pedida = !liberado && opciones.visibles()
      if (!pedida) pedidaEn = Number.NaN
      else if (Number.isNaN(pedidaEn)) pedidaEn = ctx.ahora
      const dt = Math.min(40, Math.max(0, ctx.ahora - visT))
      visT = ctx.ahora
      // El sistema se llevó la gráfica y la ha devuelto (volver de la cámara): programas y texturas, otra vez en ratos libres.
      if (rendererVisto && rendererVisto !== ctx.renderer) for (const p of piezas.values()) p.estrenada = false
      rendererVisto = ctx.renderer
      hay = false
      sigue = false

      // Sólo las cercanas al centro del mapa; las demás, fuera (se rehacen al acercarse: la foto ya está bajada).
      const centro = mapa.getCenter()
      const kCentro = 111320 * Math.cos((centro.lat * Math.PI) / 180)
      const radio = CARTEL_LEJOS_M * (pedida || vis > 0 ? Math.max(1, 2 ** (17.5 - ctx.zoom)) : 1)
      const sitios =
        liberado || (!pedida && vis <= 0 && ctx.zoom < ZOOM_DE_PREPARAR)
          ? []
          : opciones.sitios().filter((s) => Math.hypot((s.lon - centro.lng) * kCentro, (s.lat - centro.lat) * 111320) <= radio)
      const vivos = new Set(sitios.map((s) => s.clave))
      for (const clave of [...piezas.keys()]) if (!vivos.has(clave)) quitar(clave)

      const vista = ctx.conTerreno ? mapa.getBounds() : null
      const cuerpoM = alturaVirtualM(ctx.zoom, centro.lat) / ESTATURA_REAL_M
      let faltaCota = false
      let sinSoporte = false
      for (const s of sitios) {
        const p = pieza(s)
        p.grupo.visible = false
        p.caja = p.marco = null
        // Hornearlo (sólo la primera vez en este móvil) no se hace en medio de un gesto de la vista 2D.
        const t = soportes.get(claveDeSoporte(s)) ?? (ctx.enMovimiento && !pedida ? null : soporte(s))
        p.color.material.uniforms.soporte.value = t
        if (!t) sinSoporte = true
        // La de un nodo va con él, a su cota.
        if (s.nodo !== null) {
          if (!pieDelNodo(s) && vista?.contains([s.lon, s.lat])) faltaCota = true
          continue
        }
        // La cota del suelo: al instante si no se conoce y luego sólo en reposo (cada medio segundo): moviendo la vista el relieve se afina y
        // movía la foto; además se dibuja con un suavizado de ~0,3 s. 16/12: sin cota de verdad (el 0 de MapLibre sin su tesela) no se pinta.
        if (ctx.conTerreno && (!p.cota || (!ctx.enMovimiento && ctx.ahora - p.cota.en > 500))) {
          const el = cotaDelRelieve(mapa, s.lon, s.lat, p, ctx.ahora, vista)
          if (el !== null) p.cota = { el, en: ctx.ahora }
          else if (!p.cota && vista?.contains([s.lon, s.lat])) faltaCota = true
        }
        if (p.cota) {
          p.cotaVista = p.cotaVista === undefined || p.cotaT === undefined ? p.cota.el : p.cotaVista + (p.cota.el - p.cotaVista) * (1 - Math.exp(-Math.max(0, ctx.ahora - p.cotaT) / 300))
          p.cotaT = ctx.ahora
        }
      }

      // La miniatura no se cambia por nada: la pieza entra cuando puede pintarse (y si no puede, se queda la miniatura).
      // Ya dentro, una que asome sin cota no echa a las demás: sale cuando la tenga.
      const entra = pedida && !sinSoporte && (vis > 0 || !faltaCota || ctx.ahora - pedidaEn > ESPERA_MAXIMA_DE_COTA_MS)
      // Con «menos movimiento» entra de golpe, pero sale con su fundido: la miniatura tarda un par de fotogramas en volver a estar.
      vis = entra && vis === 0 && zoomAntes <= ZOOM_MINIMO_CUERPOS ? 1 : pasoDeMezcla(vis, entra ? 1 : 0, dt, reducido && entra)
      zoomAntes = ctx.zoom
      if (vis !== (pedida && !sinSoporte ? 1 : 0) || (pedida && faltaCota)) sigue = true
      const e = curvaDeMezcla(vis)
      const k = tamanoDeSoporte(ctx.zoom) * e

      if (!(k > 0.02)) {
        // Aún en 2D: se estrena una por fotograma, con el mapa quieto, dibujándola sin tamaño (compila su programa y sube sus texturas).
        const nueva = [...piezas.values()].find((p) => !p.estrenada && p.color.material.uniforms.soporte.value)
        if (nueva) sigue = true
        if (nueva && !ctx.enMovimiento) {
          nueva.color.material.uniforms.rect.value.set(0, 0, 0, 0)
          nueva.caja = { x0: 0, y0: 0, x1: 1, y1: 1 }
          nueva.grupo.visible = nueva.estrenada = true
          hay = true
        }
        return
      }

      const de = vistaDePie(ctx)
      const gente = opciones.gente?.() ?? []
      const alFondo: { p: Pieza; a: number }[] = []
      for (const s of sitios) {
        const p = piezas.get(s.clave)
        if (!p?.color.material.uniforms.soporte.value || (s.nodo === null && ctx.conTerreno && !p.cota)) continue
        let x: number
        let y: number
        let mc: maplibregl.MercatorCoordinate
        if (s.nodo === null) {
          const suelo = (p.suelo = enElSuelo(p, gente, cuerpoM, dt))
          mc = maplibregl.MercatorCoordinate.fromLngLat([suelo.lon, suelo.lat], ctx.conTerreno ? (p.cotaVista ?? 0) : 0)
          _p.set(mc.x - ctx.origen.x, mc.y - ctx.origen.y, mc.z)
          _v.set(_p.x, _p.y, _p.z, 1).applyMatrix4(ctx.proyeccion)
          if (_v.w <= 0) continue
          x = (0.5 + _v.x / _v.w / 2) * de.ancho
          y = (0.5 - _v.y / _v.w / 2) * de.alto
        } else {
          const pie = pieDelNodo(s)
          if (!pie) continue
          ;({ x, y, mc } = pie)
          _p.copy(pie.p)
        }
        const S = p.medidas
        const w = S.ancho * k
        const h = S.alto * k
        // Crece desde el suelo o, la de un nodo, desde su sitio en el poste (que está a su tamaño de siempre).
        const x0 = x - S.pieX * k
        const y0 = y - S.pivote * factorDeTamanoDeNodo(ctx.zoom) + (S.pivote + S.bajoElSuelo) * k - h
        p.punta = [x, y]
        const u = p.color.material.uniforms
        // La de un nodo, en su plano y un pelo por delante, para no pelearse con él.
        if (s.nodo !== null) _p.addScaledVector(de.n, -0.3 * cuerpoM * RADIO_CUERPO_M * mc.meterInMercatorCoordinateUnits())
        if (!ponerDePie(u.rect.value, u.profundidad.value, x0, y0, x0 + w, y0 + h, _p, de)) continue
        const m = S.marco
        p.caja = { x0, y0, x1: x0 + w, y1: y0 + h }
        p.marco = { x0: x0 + m.x0 * w, y0: y0 + m.y0 * h, x1: x0 + m.x1 * w, y1: y0 + m.y1 * h }
        rectasDeNodos.push({ x0: p.marco.x0, y0: p.marco.y0, x1: p.marco.x1, y1: y0 + S.suelo * h, mx: mc.x, my: mc.y })
        p.grupo.visible = p.estrenada = true
        hay = true
        if (p.cota && Math.abs(p.cota.el - (p.cotaVista ?? p.cota.el)) > 0.1) sigue = true
        alFondo.push({ p, a: _p.dot(de.n) })
      }
      // La más lejana, primero: la de delante la tapa.
      alFondo.sort((a, b) => b.a - a.a).forEach(({ p }, i) => (p.color.renderOrder = -95 + i * 0.001))
    },
    tocado(x, y) {
      // La más cercana a la cámara primero (la que apoya más abajo en pantalla).
      let mejor: Pieza | null = null
      for (const p of piezas.values()) {
        const c = p.marco
        if (!p.grupo.visible || !c) continue
        const mx = Math.max(6, (TOCABLE_MIN_PX - (c.x1 - c.x0)) / 2)
        const my = Math.max(6, (TOCABLE_MIN_PX - (c.y1 - c.y0)) / 2)
        if (x < c.x0 - mx || x > c.x1 + mx || y < c.y0 - my || y > c.y1 + my) continue
        if (!mejor || p.punta[1] > mejor.punta[1]) mejor = p
      }
      return mejor ? { sitio: mejor.sitio, suelo: mejor.punta[1] } : null
    },
    liberar() {
      liberado = true
      for (const clave of [...piezas.keys()]) quitar(clave)
      for (const t of soportes.values()) t.dispose()
      soportes.clear()
      cuadro.dispose()
      imagenes.clear()
      hay = false
    },
    plantada: (grupo) => {
      for (const p of piezas.values()) if (p.sitio.grupo === grupo && p.grupo.visible) return p.suelo ?? null
      return null
    },
    diagnostico: () =>
      [...piezas.values()].map((p) => ({ clave: p.sitio.clave, lat: (p.suelo ?? p.sitio).lat, lon: (p.suelo ?? p.sitio).lon, caja: p.caja, marco: p.marco, punta: p.punta, estrenada: p.estrenada })),
  }
}
