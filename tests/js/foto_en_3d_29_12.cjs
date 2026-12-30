// 29/12/2026 (iPhone, 6.14.0: «se veía el antiguo icono de la foto en 3D y de repente apareció el nuevo», «no es 3D como los nodos; que a los personajes que
// pasan por detrás se les difumine»). La foto en la vista 3D con las funciones REALES y three.js de verdad. Lo comprueba tests/test_foto_en_3d_29_12.py.
//   hueco: lo que se aparta (px de la imagen) el hueco calculado del que ve la cámara con la que se hornea el soporte;
//   libre: px entre la cabeza de quien está en el sitio de la foto y la foto (negativo: la tapa), z16,6-21 e inclinación 45-60;
//   nodo: dónde queda la foto de un nodo respecto a él, en 2D (prendida de su moneda) y en 3D (colgada de su poste), a varios zooms y rumbos;
//   entrada: cuánto tarda la foto en estar entera, sin ningún cuerpo; sin soporte, cuánto se apaga la miniatura (nada).
'use strict'
const fs = require('fs')
const path = require('path')
const FRONT = path.join(path.resolve(__dirname, '..', '..'), 'frontend')
const THREE = require(path.join(FRONT, 'node_modules', 'three', 'build', 'three.cjs')) // el aviso de three.cjs obsoleto va a la salida de errores
const { crearEntorno } = require('./entorno_navegador.cjs')
const ML = {
  MercatorCoordinate: {
    fromLngLat([lon, lat], alt = 0) {
      const m = 1 / (40075016.686 * Math.cos((lat * Math.PI) / 180))
      const y = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360
      return { x: (180 + lon) / 360, y, z: alt * m, meterInMercatorCoordinateUnits: () => m }
    },
  },
}
// Un lienzo que se deja pintar y no hace nada.
const g2d = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true } })
const imagenes = []
class Imagen { constructor() { imagenes.push(this) } }
const ent = crearEntorno({ externo: (n) => (n === 'three' ? THREE : n === 'maplibre-gl' ? ML : undefined) })
Object.assign(ent.sandbox, { Image: Imagen, document: { ...ent.sandbox.document, createElement: () => ({ width: 0, height: 0, getContext: () => g2d }) } })
const src = (r) => ent.cargar(`src/player/${r}`)
const B = src('components/bolaRenderizada.ts')
const C = src('components/mapa/cartelDeFoto.ts')
const L = src('avatares3d/mixamo/lodAvatares.ts')
const J = src('components/jugadoresEnMapa.ts')
const N = src('components/ocultarTrasNodos.ts')
const K = src('components/mapa/capas.ts')
const A = src('components/mapa/asientoDeSimbolos.ts')
const F = src('components/mapa/cartelesDeFotos.ts')
const LAT = 42.71
const out = {}

// --- el hueco del marco, contra la cámara de verdad ------------------------------------------------------------------------
{
  const t = fs.readFileSync(path.join(FRONT, 'src', 'player', 'components', 'bolaRenderizada.ts'), 'utf8')
  const n = (nombre) => Number(new RegExp(`const ${nombre} = (-?[\\d.]+)`).exec(t)[1])
  const PHI = (n('ELEVACION_CAMARA_GRADOS') * Math.PI) / 180
  const PX = 72 / 5.4
  out.hueco = 0
  out.dentro = true
  for (const [tipo, H] of Object.entries(B.SOPORTE_DE_FOTO)) {
    const abajo = -H.bajoElSuelo / PX
    const izquierda = -H.pieX / PX
    const camara = new THREE.OrthographicCamera(izquierda, izquierda + H.ancho / PX, abajo + H.alto / PX, abajo, 0.1, 100)
    camara.position.set(0, Math.sin(PHI) * 30, Math.cos(PHI) * 30)
    camara.lookAt(0, 0, 0)
    camara.updateMatrixWorld()
    const pieza = new THREE.Object3D()
    pieza.position.set(tipo === 'nodo' ? n('MARCO_EN_EL_NODO') : 0, n('BAJO_EL_MARCO') + n('LADO_MARCO') / 2, 0)
    pieza.rotation.y = n('GIRO_MARCO')
    pieza.updateMatrixWorld()
    for (const a of [0, 0.3, 1]) for (const b of [0, 0.6, 1]) {
      const lado = n('LADO_FOTO')
      const p = new THREE.Vector3((a - 0.5) * lado, (0.5 - b) * lado, 0).applyMatrix4(pieza.matrixWorld).project(camara)
      const u = (p.x + 1) / 2
      const v = (1 - p.y) / 2
      const qa = (u - H.e) / H.ka
      const qb = (v - H.f - H.kc * qa) / H.kd
      out.hueco = Math.max(out.hueco, Math.abs(qa - a) * lado * PX, Math.abs(qb - b) * lado * PX)
    }
    out.dentro &&= [H.marco.x0, H.marco.y0, H.marco.x1, H.marco.y1].every((v) => v > 0 && v < 1) && H.marco.y1 < H.suelo && H.suelo <= 1
  }
  const S = B.SOPORTE_DE_FOTO.campo
  const H = S

  // La foto (su borde de abajo, en el centro, que es donde queda la cabeza) y la cabeza de quien está en su sitio, en px sobre el suelo.
  const bordeV = H.f + H.kc * 0.5 + H.kd
  out.libre = {}
  for (const z of [16.6, 17, 17.5, 18, 18.6, 19.5, 20.5, 21]) {
    const foto = (S.alto * (1 - bordeV) - S.bajoElSuelo) * C.tamanoDeSoporte(z)
    const cabeza = L.alturaVirtualM(z, LAT) / L.metrosPorPixel(z, LAT)
    out.libre[z] = Math.min(...[45, 55, 60].map((g) => foto - cabeza * Math.sin((g * Math.PI) / 180)))
  }
}

// --- la foto de un nodo: prendida de su moneda en 2D, colgada de su poste en 3D ------------------------------------------------
{
  const nodo = { lat: LAT, lon: -3.69 }
  const puestoEn2D = (z, rumbo, elevacion) => {
    const puesto = {}
    const capa = (id) => ({ id, type: 'symbol', source: K.FUENTE_NODOS_ICONOS, layout: { 'symbol-height-offset': K.ALTURA_NODOS_M } })
    const mapa = {
      getStyle: () => ({ layers: [capa('moneda'), { ...capa(K.CAPA_FOTOS_NODO), source: K.FUENTE_FOTOS }] }),
      getPaintProperty: () => undefined, setPaintProperty: (id, prop, v) => { if (prop === 'icon-translate') puesto[id] = v },
      getLayersOrder: () => ['moneda', K.CAPA_FOTOS_NODO], getCenter: () => ({ lng: nodo.lon, lat: LAT }), getZoom: () => z, getPitch: () => 0, getBearing: () => rumbo,
      getCanvas: () => ({ clientWidth: 390, clientHeight: 664 }), getVerticalFieldOfView: () => 36.87, queryTerrainElevation: () => elevacion,
      // Las fotos de campo, en otro sitio: la de un nodo se compensa como su moneda y no como ellas.
      getSource: (id) => ({ serialize: () => ({ data: { features: [{ geometry: { type: 'Point', coordinates: [nodo.lon + (id === K.FUENTE_FOTOS ? 0.0005 : 0.0001), LAT] } }] } }) }),
      project: ([lon]) => ({ x: 195 + (lon - nodo.lon) * 1e5, y: 332 }),
    }
    A.crearAsientoDeSimbolos(mapa).poner()
    const [a, b] = [puesto[K.CAPA_FOTOS_NODO], puesto.moneda ?? [0, 0]]
    // Del plano del mapa (x al este, y al sur) a la pantalla.
    const r = (rumbo * Math.PI) / 180
    const [dx, dy] = [a[0] - b[0], a[1] - b[1]]
    return [dx * Math.cos(r) + dy * Math.sin(r), -dx * Math.sin(r) + dy * Math.cos(r)].map((v) => v / L.factorDeTamanoDeNodo(z))
  }
  const T = C.LADO_FOTO_PX / K.LADO_PRENDIDA_PX
  out.nodo2D = {
    corrida: [[16.6, 0], [17.5, 90], [18.3, 200], [19.5, 270]].map(([z, r]) => puestoEn2D(z, r, 300)),
    // El borde de arriba de la tarjeta y su centro, px a tamaño 1 desde el centro de la moneda.
    arriba: C.PRENDIDA_BAJO_EL_CENTRO_PX + (C.DESPLAZAMIENTO_DE_PRENDIDA[1] + C.MARGEN_DE_PRENDIDA.arriba) / T,
    izquierda: (C.DESPLAZAMIENTO_DE_PRENDIDA[0] - (C.MARGEN_DE_PRENDIDA.der - C.MARGEN_DE_PRENDIDA.izq) / 2) / T,
    lado: K.LADO_PRENDIDA_PX, alcance: C.ALCANCE_DE_PRENDIDA_PX, moneda: J.radioDeMonedaPx('actual'),
  }
  // En 3D: el marco, a la derecha de su nodo y a su altura, con cualquier rumbo y tamaño.
  const centro = ML.MercatorCoordinate.fromLngLat([nodo.lon, LAT])
  const mapa = { getCanvas: () => ({ clientWidth: 400, clientHeight: 800 }), getCenter: () => ({ lng: nodo.lon, lat: LAT }), getBounds: () => ({ contains: () => true }) }
  const hornear = B.renderizarSoporteDeFoto
  B.renderizarSoporteDeFoto = () => ({ width: 480, height: 368, data: new Uint8ClampedArray(4) })
  const sitios = C.sitiosDeCarteles([{ ...nodo, nodo: 2, fotos: [{ id: 'a', url: 'u' }] }])
  const c = F.crearCartelesDeFotos({ sitios: () => sitios, visibles: () => true, repintar() {} })
  out.nodo3D = [[16.3, 0], [17.5, 90], [18.6, 200], [19.5, 270]].map(([z, r], i) => {
    const p = new THREE.Vector3(0, 0, 0)
    N.siluetasDeNodos.splice(0, 9, { clave: '1', ...nodo, props: {}, pie: { x: 10, y: 10, p, mc: centro } }, { clave: '2', ...nodo, props: {}, pie: { x: 210 + i, y: 500, p, mc: centro } })
    N.rectasDeNodos.length = 0
    c.alRenderizar({ mapa, zoom: z, rumbo: (r * Math.PI) / 180, inclinacion: 1, conTerreno: false, enMovimiento: false, ahora: 1000 + i * 1000, proyeccion: new THREE.Matrix4().makeScale(1e5, 1e5, 1e5), origen: { x: centro.x, y: centro.y } })
    const { marco: m } = c.diagnostico()[0]
    const f = L.factorDeTamanoDeNodo(z)
    return { z, x0: (m.x0 - 210 - i) / f, abajo: (500 - m.y1) / f, arriba: (500 - m.y0) / f, recta: N.rectasDeNodos.length === 1 && N.rectasDeNodos[0].mx === centro.x }
  })
  // Sin saber dónde está su nodo (o si es de mapa mudo): nada.
  N.siluetasDeNodos.length = 0
  c.alRenderizar({ mapa, zoom: 18, rumbo: 0, inclinacion: 1, conTerreno: false, enMovimiento: false, ahora: 9000, proyeccion: new THREE.Matrix4(), origen: { x: 0, y: 0 } })
  out.nodo3DSinNodo = c.hayQueDibujar()
  c.liberar()
  B.renderizarSoporteDeFoto = hornear
}

// --- cuándo entra, cómo se porta ---------------------------------------------------------------------------------------------
{
  const LON = -3
  const sitio = { clave: '0:a', id: 'a', grupo: 0, nodo: null, lat: LAT, lon: LON, cuantas: 1, url: 'u' }
  const centro = ML.MercatorCoordinate.fromLngLat([LON, LAT])
  const mapa = { getCanvas: () => ({ clientWidth: 400, clientHeight: 800 }), getCenter: () => ({ lng: LON, lat: LAT }), getBounds: () => ({ contains: () => true }) }
  const ctx = (ahora, zoom = 18, enMovimiento = false) => ({
    mapa, zoom, rumbo: 0, inclinacion: 1, conTerreno: false, enMovimiento, ahora, proyeccion: new THREE.Matrix4().makeScale(1e5, 1e5, 1e5), origen: { x: centro.x, y: centro.y },
  })
  const nueva = (en3D, sitios = () => [sitio]) => F.crearCartelesDeFotos({ sitios, visibles: en3D, repintar: () => {} })
  // Sin poder hornear el soporte (sin WebGL): la miniatura no se apaga nunca.
  B.renderizarSoporteDeFoto = () => null
  const mala = nueva(() => true)
  for (let t = 0; t < 6000; t += 40) mala.alRenderizar(ctx(1000 + t))
  out.sinSoporte = { mezcla: mala.mezcla(), hay: mala.hayQueDibujar(), espera: mala.esperaHastaElSiguiente() }
  mala.liberar()

  let horneados = 0
  B.renderizarSoporteDeFoto = () => { horneados += 1; return { width: 320, height: 656, data: new Uint8ClampedArray(4) } }
  let en3D = false
  const c = nueva(() => en3D)
  let t = 1000
  const pasa = (ms, zoom = 18, mov = false) => { let dibujos = 0; for (const fin = t + ms; t < fin; t += 20) { c.alRenderizar(ctx(t, zoom, mov)); if (c.hayQueDibujar()) dibujos += 1 } return dibujos }
  // En la vista 2D y moviéndose: nada de hornear. Quieta: se estrena una vez (programa y texturas) y deja de pedir fotogramas.
  const moviendo = [pasa(400, 18, true), horneados]
  const quieta = [pasa(1000), horneados, c.esperaHastaElSiguiente(), c.mezcla()]
  // Llega la foto: se vuelve a estrenar con ella, una vez.
  Object.assign(imagenes.at(-1), { width: 640, height: 480 }).onload()
  const conImagen = [pasa(1000), c.esperaHastaElSiguiente()]
  // Entra la vista 3D: su propio fundido, sin esperar a ningún personaje.
  en3D = true
  const t0 = t
  while (c.mezcla() < 1 && t - t0 < 8000) pasa(20)
  const entrada = t - t0
  N.rectasDeNodos.length = 0
  c.alRenderizar(ctx(t))
  const d = c.diagnostico()[0]
  const m = d.marco
  const [p] = c.grupo.children
  const orden = p.children.map((x) => ({ orden: x.renderOrder, color: x.material.colorWrite, profundidad: x.material.depthWrite, plantilla: x.material.stencilWrite && x.material.stencilZPass === THREE.ReplaceStencilOp, cobertura: x.material.alphaToCoverage,
    // En la plantilla, 0 = nada, 1 = lo tapa un nodo o una foto, 2 = alguien que va por delante.
    pasaCon: [0, 1, 2].filter((v) => x.material.stencilWrite && x.material.stencilFunc === THREE.GreaterEqualStencilFunc && x.material.stencilRef >= v) }))
  // Quien va por delante marca su sitio al pintarse, y sólo entonces: su material puede ser también de otro.
  const deLaMano = new THREE.MeshStandardMaterial()
  const malla = new THREE.Mesh(new THREE.BufferGeometry(), deLaMano)
  const alPintar = () => { malla.onBeforeRender(null, null, null, null, deLaMano, null); const v = [deLaMano.stencilWrite, deLaMano.stencilRef, deLaMano.stencilZPass === THREE.ReplaceStencilOp]; malla.onAfterRender(null, null, null, null, deLaMano, null); return [...v, deLaMano.stencilWrite] }
  const sinTocar = alPintar()
  N.marcarDelante(malla, true)
  const delante = alPintar()
  N.marcarDelante(malla, false)
  const sombra = N.materialDelFantasma()
  out.marca = { sinTocar, delante, luego: alPintar()[0], sombra: [sombra.stencilRef, sombra.stencilFunc === THREE.EqualStencilFunc, sombra.stencilZPass === THREE.ZeroStencilOp] }
  out.vida = {
    moviendo, quieta, conImagen, entrada, orden, rectas: N.rectasDeNodos.map((r) => [r.mx === centro.x, r.my === centro.y, r.y1 > m.y1, r.x0 === m.x0]),
    punta: d.punta, tocadas: [c.tocado((m.x0 + m.x1) / 2, (m.y0 + m.y1) / 2)?.sitio.id, c.tocado(m.x0 - 40, m.y0), c.tocado((m.x0 + m.x1) / 2, d.punta[1])],
    esperaQuieta: (pasa(400), c.esperaHastaElSiguiente()), zona: c.zonaEnPantalla() !== null,
  }
  // 30/12: el poste no sale de nadie. `gente` en anchos de cuerpo; por la capa entera, en metros.
  {
    const P = C.plantarPoste, cero = { x: 0, y: 0 }
    const hueco = (g, q) => Math.min(...g.map((p) => Math.hypot(p.x - q.x, p.y - q.y)))
    const corro = [cero, { x: 0.96, y: 0 }, { x: -0.96, y: 0 }, { x: 0, y: 0.96 }, { x: 0, y: -0.96 }]
    const tuyo = P([cero], cero)
    let quien = []
    const pisada = F.crearCartelesDeFotos({ sitios: () => [sitio], gente: () => quien, visibles: () => true, repintar: () => {} })
    const donde = () => { const g = pisada.plantada(0); return [(g.lon - LON) * 111320 * Math.cos((LAT * Math.PI) / 180), (g.lat - LAT) * 111320].map((v) => Math.round(v * 100) / 100) }
    const rato = (ms) => { for (let i = 0; i < ms; i += 20) pisada.alRenderizar(ctx((t += 20))) }
    rato(2500)
    const sola = donde()
    quien = [{ lat: LAT, lon: LON }]
    rato(40)
    const saliendo = donde()
    rato(2500)
    const alLado = donde()
    quien = []
    rato(2500)
    out.poste = {
      vacio: P([], cero), lejos: P([{ x: 0.7, y: 0 }], cero), tuyo: [hueco([cero], tuyo), Math.hypot(tuyo.x, tuyo.y)], corro: hueco(corro, P(corro, cero)),
      seQueda: P([{ x: 0, y: 0.9 }], tuyo) === tuyo, sola, saliendo: Math.hypot(...saliendo), alLado: Math.hypot(...alLado), alIrse: Math.hypot(...donde()), quieta: pisada.esperaHastaElSiguiente(),
    }
    pisada.liberar()
  }
  en3D = false
  const t1 = t
  while (c.mezcla() > 0 && t - t1 < 8000) pasa(20)
  out.vida.salida = t - t1
  // Ampliando dentro de la vista 3D: la miniatura medía 0; la pieza sale ya entera y crece con el zoom (no asoma antes la miniatura).
  const lejos = nueva(() => en3D)
  en3D = false
  lejos.alRenderizar(ctx(t, 16.1))
  en3D = true
  lejos.alRenderizar(ctx((t += 20), 16.3))
  out.vida.alAmpliar = lejos.mezcla()
  lejos.liberar()
  // Ya en 3D asoma otra foto cuya cota aún no se sabe: las que se ven no se van, y se piden fotogramas hasta saberla.
  let lista = [sitio]
  let cota = 50
  const enMonte = { ...mapa, queryTerrainElevation: ({ lng }) => (lng === LON ? 50 : cota) }
  const ctxMonte = (ms) => ({ ...ctx(ms), mapa: enMonte, conTerreno: true })
  const monte = nueva(() => true, () => lista)
  for (let i = 0; i < 60; i += 1) monte.alRenderizar(ctxMonte((t += 20)))
  const antes = monte.mezcla()
  lista = [sitio, { ...sitio, clave: '1:b', id: 'b', lon: LON + 0.0004 }]
  cota = null
  monte.alRenderizar(ctxMonte((t += 20)))
  for (let i = 0; i < 20; i += 1) monte.alRenderizar(ctxMonte((t += 20)))
  out.vida.otraSinCota = [antes, monte.mezcla(), monte.esperaHastaElSiguiente(), monte.diagnostico().filter((d) => d.caja).length]
  monte.liberar()
  // Un montón que crece: sólo se guarda el soporte de su cuenta de ahora. Y al recuperar la gráfica, todo se estrena otra vez.
  let sueltas = 0
  const soltar = THREE.Texture.prototype.dispose
  THREE.Texture.prototype.dispose = function () { sueltas += 1; return soltar.call(this) }
  let cuantas = 2
  const crece = nueva(() => false, () => [{ ...sitio, url: undefined, cuantas }])
  const r1 = {}
  const r2 = {}
  for (cuantas = 2; cuantas < 7; cuantas += 1) for (let i = 0; i < 3; i += 1) crece.alRenderizar({ ...ctx((t += 20)), renderer: r1 })
  cuantas = 6
  crece.alRenderizar({ ...ctx((t += 20)), renderer: r1 })
  const quietaAntes = crece.hayQueDibujar()
  crece.alRenderizar({ ...ctx((t += 20)), renderer: r2 })
  out.vida.soportes = [sueltas, quietaAntes, crece.hayQueDibujar()]
  crece.liberar()
  THREE.Texture.prototype.dispose = soltar
  // Con «menos movimiento» entra de golpe, pero sale con su fundido: siempre hay una de las dos.
  ent.sandbox.matchMedia = () => ({ matches: true })
  en3D = true
  const calma = nueva(() => en3D)
  calma.alRenderizar(ctx((t += 20)))
  const entraDeGolpe = calma.mezcla()
  en3D = false
  calma.alRenderizar(ctx((t += 20)))
  out.vida.calma = [entraDeGolpe, calma.mezcla()]
  calma.liberar()
  // Lejos (z16) no hay pieza que enseñar aunque la vista sea 3D: sale del suelo al acercarse.
  out.tamanos = [16, 16.15, 16.3, 16.55, 17].map((z) => +C.tamanoDeSoporte(z).toFixed(3))
  out.factores = [16.55, 17].map((z) => +L.factorDeTamanoDeNodo(z).toFixed(3))
}
console.log(JSON.stringify(out))
