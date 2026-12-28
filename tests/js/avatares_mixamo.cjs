// Ejecuta en Node la lógica pura de los avatares 3D (catálogo, aspecto <-> parts, presupuesto
// por calidad, velocidad por ventana) y vuelca un JSON para tests/test_avatares_mixamo.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const SRC = path.join(RAIZ, 'frontend', 'src', 'player')
const { crearCargador } = require('./cargarTs.cjs')

const externo = (n) => {
  throw new Error('import no permitido en un módulo puro: ' + n)
}
const cargarDe = crearCargador({ Math, Number, String, Array, Set, Map, Boolean, Object, JSON, Infinity, Error, isFinite: Number.isFinite }, { externo })
const cargar = (ruta) => cargarDe(path.join(SRC, ruta + '.ts'))

const C = cargar('avatares3d/mixamo/catalogo')
const L = cargar('avatares3d/mixamo/lodAvatares')
// 23/11: estas pruebas miran el REPARTO por tope (modo antiguo, `siempre = false`); lo nuevo está en siempre_tres_d.cjs.
const _elegir = L.elegirEnTresD
L.elegirEnTresD = (c, q, t) => _elegir(c, q, t, false)
const T = cargar('avatares3d/mixamo/textosTienda')
const AC = cargar('avatares/avatarConfig')
const P = cargar('avatares/personajes')
const out = {}

// --- catálogo ---
out.ids = [...C.MX_IDS]
out.nombres = C.MX_NOMBRES
out.legacy = C.MX_LEGACY
out.deLegacy = C.MX_DE_LEGACY
out.deLegacyInyectivo = new Set(Object.values(C.MX_DE_LEGACY)).size === Object.keys(C.MX_DE_LEGACY).length
out.legacyValidos = Object.values(C.MX_LEGACY).every((p) => P.esPersonaje(p))
out.coloresRopa = C.COLORES_DE_ROPA.length
out.coloresPelo = C.COLORES_DE_PELO.length
out.coloresCalzado = C.COLORES_DE_CALZADO.length
out.estilos = C.ESTILOS_DE_ROPA.length
out.hexValidos = [...C.COLORES_DE_ROPA, ...C.COLORES_DE_PELO].every((c) => /^#[0-9a-f]{6}$/.test(c.tint) && (c.amt > 0 || c.es === 'Original') && c.amt <= 1)
out.huecos = Object.fromEntries(C.HUECOS.map((h) => [h.clave, [...h.items]]))
out.complementos = Object.fromEntries(Object.entries(C.COMPLEMENTOS).map(([k, v]) => [k, { hueco: v.hueco, ocupa: [...v.ocupa] }]))
out.gestos = C.GESTOS.map((g) => g.clip)
out.festejo = [...C.GESTOS_DE_FESTEJO]
out.conjuntos = C.CONJUNTOS.length
out.nombresEsGl = C.GESTOS.every((g) => g.es && g.gl) && C.CONJUNTOS.every((c) => c.es && c.gl) &&
  C.COLORES_DE_ROPA.every((c) => c.es && c.gl) && Object.values(C.COMPLEMENTOS).every((c) => c.es && c.gl)

// --- aspecto <-> parts ---
const base = { mx: 'Ch22', top: 3, pants: 10, hair: 4, items: { cabeza: 'boina', manoD: 'bordon' } }
const parts = C.aspectoAParts(base)
out.parts = parts
out.roundTrip = C.partsAAspecto(parts)
out.config = C.configDeAspecto(base)
out.configNormaliza = AC.normalizarAvatar(C.configDeAspecto(base))
out.claveDistintaPorColor = AC.claveDeAvatar(C.configDeAspecto(base)) !== AC.claveDeAvatar(C.configDeAspecto({ ...base, top: 4 }))
out.claveIgual = AC.claveDeAvatar(C.configDeAspecto(base)) === AC.claveDeAvatar(C.configDeAspecto({ ...base, items: { manoD: 'bordon', cabeza: 'boina' } }))
const rechazar = (p) => C.partsAAspecto(p) === null
out.rechazos = {
  sinMx: rechazar({ top: 1 }),
  mxFalso: rechazar({ mx: 'Ch99' }),
  colorFuera: rechazar({ mx: 'Ch01', top: 22 }),
  colorNegativo: rechazar({ mx: 'Ch01', pants: -1 }),
  colorFraccion: rechazar({ mx: 'Ch01', hair: 1.5 }),
  pelo: rechazar({ mx: 'Ch01', hair: 9 }),
  objetoInventado: rechazar({ mx: 'Ch01', cabeza: 'corona' }),
  objetoEnOtroHueco: rechazar({ mx: 'Ch01', cabeza: 'bordon' }),
  noObjeto: rechazar('Ch01'),
  nulo: rechazar(null),
}
out.valido = !rechazar({ mx: 'Ch01' }) // sólo mx: el resto, de serie
out.deSerie = C.partsAAspecto({ mx: 'Ch01' })

// --- manos ---
const ocupa = (items) => [...C.manosOcupadas(items)].sort()
out.manos = {
  gaita: ocupa({ dos: 'gaita' }),
  bordon: ocupa({ manoD: 'bordon' }),
  dos: ocupa({ manoD: 'bordon', manoI: 'cesta' }),
  gorro: ocupa({ cabeza: 'boina', espalda: 'mochila' }),
}
out.bloqueos = {
  gaitaConBordon: C.bloqueadoPor('gaita', { manoD: 'bordon' }),
  gaitaConCesta: C.bloqueadoPor('gaita', { manoI: 'cesta' }),
  bordonConGaita: C.bloqueadoPor('bordon', { dos: 'gaita' }),
  cestaConBordon: C.bloqueadoPor('cesta', { manoD: 'bordon' }),
  cambiarBordonPorParaguas: C.bloqueadoPor('paraguas', { manoD: 'bordon' }),
  boina: C.bloqueadoPor('boina', { dos: 'gaita' }),
}
// Al azar: 2000 elecciones seguidas (poner/quitar) y nunca dos objetos en la misma mano.
let azarSinChoques = true
{
  let items = {}, s = 7
  const todos = Object.keys(C.COMPLEMENTOS)
  for (let i = 0; i < 2000; i += 1) {
    s = (s * 1103515245 + 12345) >>> 0
    const c = todos[s % todos.length]
    items = items[C.COMPLEMENTOS[c].hueco] === c && (s >> 8) % 3 === 0 ? C.sinComplemento(items, c) : C.conComplemento(items, c)
    const usadas = []
    for (const v of Object.values(items)) usadas.push(...C.COMPLEMENTOS[v].ocupa)
    if (new Set(usadas).size !== usadas.length || C.partsAAspecto(C.aspectoAParts({ mx: 'Ch01', top: 0, pants: 0, hair: 0, items })) === null) azarSinChoques = false
  }
}
out.conComplemento = {
  gaitaSustituyeBordon: C.conComplemento({ manoD: 'bordon' }, 'gaita'),
  gaitaSustituyeBordonYCesta: C.conComplemento({ manoD: 'bordon', manoI: 'cesta', cabeza: 'boina' }, 'gaita'),
  bordonSustituyeGaita: C.conComplemento({ dos: 'gaita' }, 'bordon'),
  cestaSustituyeGaita: C.conComplemento({ dos: 'gaita' }, 'cesta'),
  paraguasSustituyeBordon: C.conComplemento({ manoD: 'bordon' }, 'paraguas'),
  cestaConBordonCaben: C.conComplemento({ manoD: 'bordon' }, 'cesta'),
  queQuita: C.sustituidosPor('gaita', { manoD: 'bordon', manoI: 'cesta', cabeza: 'boina' }),
  quitar: C.sinComplemento({ manoD: 'bordon', cabeza: 'boina' }, 'bordon'),
  azarSinChoques,
  saneado: C.partsAAspecto({ mx: 'Ch01', dos: 'gaita', manoD: 'bordon' }),
}
out.fichas = Object.fromEntries(Object.entries(C.COMPLEMENTOS).map(([k, v]) => [k, { id: v.id, categoria: v.categoria, tema: v.tema }]))

// --- conjuntos ---
out.conjuntosValidos = C.CONJUNTOS.every((c) => {
  const a = C.aplicarConjunto({ mx: 'Ch01', top: 0, pants: 0, hair: 0, items: {} }, c)
  return C.partsAAspecto(C.aspectoAParts(a)) !== null
})
out.conjuntoNoCambiaElPersonaje = C.aplicarConjunto({ mx: 'Ch37', top: 0, pants: 0, hair: 0, items: {} }, C.CONJUNTOS[2]).mx === 'Ch37'
// 22/11: ponerse un conjunto (ropa) no cambia el color de pelo elegido.
out.conjuntoNoCambiaElPelo = C.CONJUNTOS.every((c) => C.aplicarConjunto({ mx: 'Ch01', top: 0, pants: 0, hair: 5, items: {} }, c).hair === 5)

// --- por defecto: estable, válido y repartido ---
const ids = ['Ana', 'prueba1', 'prueba2', 'Úrsula', 'niño-ñ', '']
out.defectos = ids.map((i) => [i, C.aspectoPorDefecto(i)])
out.defectoEstable = JSON.stringify(C.aspectoPorDefecto('Ana')) === JSON.stringify(C.aspectoPorDefecto('Ana'))
out.defectosValidos = Array.from({ length: 300 }, (_, i) => C.aspectoPorDefecto('jugador-' + i)).every(
  (a) => C.partsAAspecto(C.aspectoAParts(a)) !== null && Object.keys(a.items).length === 0
)
out.defectoReparte = new Set(Array.from({ length: 300 }, (_, i) => C.aspectoPorDefecto('jugador-' + i).mx)).size
out.aspectoDe = {
  conAvatar: C.aspectoDe({ user: 'x', avatar: { character: 'peregrino', parts } }).mx,
  // Quien no ha elegido: el que le toca por su id, aunque el servidor le ponga un `character` de defecto.
  sinElegir: C.aspectoDe({ user: 'Ana', character_chosen: false, character: 'can', avatar: { character: 'can' } }).mx === C.aspectoPorDefecto('Ana').mx,
  partsMalos: C.aspectoDe({ user: 'Ana', character_chosen: true, avatar: { character: 'can', parts: { mx: 'Ch99' } } }).mx === 'Ch28',
  // Quien eligió en la versión 2D (sólo `character`) pasa a su personaje 3D, con los colores de serie.
  deLaVersion2D: C.aspectoDe({ user: 'Ana', character_chosen: true, avatar: { character: 'vikingo' } }),
  deLaVersion2DPlano: C.aspectoDe({ user: 'Ana', character_chosen: true, character: 'bruxa' }).mx,
}

// --- calidad y reparto 2D/3D ---
out.tope = L.TOPE_DE_AVATARES
out.calidadInicial = {
  movilViejo: L.calidadInicial({ memoriaGB: 2, nucleos: 4 }),
  nucleosJustos: L.calidadInicial({ memoriaGB: null, nucleos: 4 }),
  medio: L.calidadInicial({ memoriaGB: 4, nucleos: 8 }),
  potente: L.calidadInicial({ memoriaGB: 8, nucleos: 8 }),
  sinDatos: L.calidadInicial({}),
  // Safari en iOS: sin memoria y pocos núcleos. iPhone con muesca -> media; Plus viejo (736) y otros -> baja.
  iphoneModerno: L.calidadInicial({ memoriaGB: null, nucleos: 4, densidad: 3, ladoLargo: 844, ios: true }),
  iphonePlusViejo: L.calidadInicial({ memoriaGB: null, nucleos: 2, densidad: 3, ladoLargo: 736, ios: true }),
  iphoneDensidad2: L.calidadInicial({ memoriaGB: null, nucleos: 4, densidad: 2, ladoLargo: 667, ios: true }),
  androidIgual: L.calidadInicial({ memoriaGB: null, nucleos: 4, densidad: 3, ladoLargo: 844, ios: false }),
}
out.forma = {
  lejos: L.formaQuePermiteTresD(13, 55),
  justo: L.formaQuePermiteTresD(17, 55),
  cenital: L.formaQuePermiteTresD(17, 0),
  cerca: L.formaQuePermiteTresD(19, 55),
}
const cand = (clave, distancia, extra = {}) => ({ clave, esYo: false, distancia, disponible: true, ...extra })
const grupo = [cand('lejos', 9), cand('cerca', 1), cand('yo', 5, { esYo: true }), cand('medio', 3), cand('sinModelo', 0.1, { disponible: false }),
  cand('otro1', 4), cand('otro2', 6), cand('otro3', 7), cand('otro4', 8)]
out.lod = {
  baja: L.elegirEnTresD(grupo, 'baja'),
  media: L.elegirEnTresD(grupo, 'media'),
  alta: L.elegirEnTresD(grupo, 'alta'),
  yoSinModelo: L.elegirEnTresD([cand('yo', 0, { esYo: true, disponible: false }), cand('a', 1)], 'baja'),
  vacio: L.elegirEnTresD([], 'alta'),
}
out.lodMuchos = L.elegirEnTresD(Array.from({ length: 40 }, (_, i) => cand('j' + i, i)), 'alta').tresD.length
// 22/11: tope por tareas largas (ventanas de 5 s): >50 % recorta uno; tres ventanas seguidas <25 % devuelven uno.
{
  const t = new L.TopePorTareasLargas()
  let k = 0
  const v = (ocupado) => {
    t.anotar(ocupado)
    return t.tope(6, (k += 5000))
  }
  t.tope(6, 0)
  out.topeLargas = [v(4000), v(4000), v(3000), v(500), v(500), v(500), v(500), v(0)]
  for (let i = 0; i < 30; i++) v(5000)
  out.topeLargasMinimo = t.tope(6, k)
  out.lodConTope = L.elegirEnTresD(grupo, 'media', 2).tresD
}

// --- velocidad por ventana ---
const ruta = (vx, ms, paso = 100) => {
  const m = []
  for (let t = 0; t <= ms; t += paso) L.anadirMuestra(m, { t, x: (vx * t) / 1000, y: 0 })
  return m
}
out.velocidad = {
  parado: L.velocidadPorVentana(ruta(0, 4000), 4000),
  ruidoGps: L.velocidadPorVentana(ruta(0.2, 4000), 4000),
  andando: Math.round(L.velocidadPorVentana(ruta(1.4, 4000), 4000) * 10) / 10,
  corriendo: Math.round(L.velocidadPorVentana(ruta(3.4, 4000), 4000) * 10) / 10,
  unaMuestra: L.velocidadPorVentana([{ t: 0, x: 0, y: 0 }], 0),
  topeAbsurdo: L.velocidadPorVentana(ruta(60, 4000), 4000),
}
// El GPS manda un punto cada pocos segundos y el muñeco se desliza a ritmo constante hasta el siguiente: la velocidad no debe parpadear.
{
  const m = []
  for (let t = 0; t <= 12000; t += 100) L.anadirMuestra(m, { t, x: (1.4 * t) / 1000, y: 0 })
  const lecturas = []
  for (let t = 8000; t <= 12000; t += 500) lecturas.push(L.velocidadPorVentana(m.filter((s) => s.t <= t), t, undefined, true))
  out.velocidad.sinParpadeo = lecturas.every((v) => v > 0.5)
}
{
  const m = []
  for (let t = 0; t < 30000; t += 100) L.anadirMuestra(m, { t, x: 1, y: 1 })
  out.muestrasAcotadas = m.length
}

// --- gobernador de calidad: mide el EXCESO sobre la espera pedida al mapa ---
{
  const correr = (calidad, dt, espera, hasta = 12000) => {
    const g = new L.GobernadorDeCalidad(calidad)
    const cambios = []
    for (let now = 0; now < hasta; now += dt) {
      const r = g.muestra(dt, now, espera)
      if (r) cambios.push(r)
    }
    return cambios
  }
  out.gobernador = {
    // A ritmo (33 ms pedidos, 33 reales) y en reposo (53 pedidos, 55 reales): nada que bajar.
    sano: correr('alta', 33, 33),
    reposo: correr('alta', 55, 53),
    // Tarda 100 ms con 40 pedidos: baja de uno en uno hasta el suelo.
    lento: correr('alta', 100, 40),
    // Con el mapa en marcha (rAF, 16 ms) aunque no se pida espera: no es lentitud.
    mapaEnMarcha: correr('alta', 16, 40),
    sigueBaja: correr('baja', 200, 40).length === 0,
    // Pestaña oculta: no es lentitud.
    pausa: correr('alta', 5000, 33),
  }
}

const claves = (o) => Object.keys(o).sort()
out.textos = {
  tienda: [claves(T.TEXTOS_TIENDA.es), claves(T.TEXTOS_TIENDA.gl)],
  pestanas: [claves(T.TEXTOS_TIENDA.es.pestanas), claves(T.TEXTOS_TIENDA.gl.pestanas)],
  gestos: [claves(T.TEXTOS_MENU_GESTOS.es), claves(T.TEXTOS_MENU_GESTOS.gl)],
  vacios: Object.values(T.TEXTOS_TIENDA.es).concat(Object.values(T.TEXTOS_TIENDA.gl)).filter((v) => v === '').length,
  idiomas: [T.idiomaDeTienda('es'), T.idiomaDeTienda('gl'), T.idiomaDeTienda('en'), T.idiomaDeTienda('')],
}
// --- 24/10: el saludo al llegar al nodo, una vez por nodo ---
{
  const vistos = new Set()
  const s = (nodo, dentro) => C.saludoDeLlegada(vistos, nodo, dentro)
  out.llegada = {
    fuera: s('7', false),
    entra: s('7', true),
    sigueDentro: s('7', true),
    saleYVuelve: [s('7', false), s('7', true)],
    otroNodo: s('8', true),
    sinNodo: s(null, true),
    gestoAlTocarlo: C.gestoVigente(C.GESTO_AL_TOCARLO),
    llegada: C.GESTO_DE_LLEGADA,
  }
}

// --- 24/10: la cámara (vuelo al nodo y 2D/3D) salta con «reducir movimiento» ---
{
  const K = cargar('components/movimientoDeCamara')
  const camara = (reducir) => {
    const llamadas = []
    const mapa = {
      easeTo: (o) => llamadas.push(['easeTo', o]),
      flyTo: (o) => llamadas.push(['flyTo', o]),
      getZoom: () => 16,
    }
    const mm = () => ({ matches: reducir })
    K.volarA(mapa, [-3.6, 42.6], false, mm)
    K.volarA(mapa, [-3.6, 42.6], true, mm)
    K.inclinar(mapa, 60, K.ZOOM_AL_INCLINAR, mm)
    K.inclinar(mapa, 0, 0, mm)
    return llamadas.map(([f, o]) => ({ f, duration: o.duration, maxDuration: o.maxDuration, zoom: o.zoom, pitch: o.pitch, curva: typeof o.easing }))
  }
  out.camara = { normal: camara(false), reducido: camara(true), curva: [K.curvaSuave(0), K.curvaSuave(0.5), K.curvaSuave(1)] }
  const X = cargar('components/textosDePantallas')
  out.reloj = ['es', 'gl', 'en'].map((l) => X.textosDePantallasDe(l).mapa.buscaPegatina)
}

out.alturaVirtual = { z13: L.alturaVirtualM(13), z17: L.alturaVirtualM(17), z19: L.alturaVirtualM(19), z25: L.alturaVirtualM(25) }
// --- 05/12: la capa pinta sólo el rectángulo donde hay alguien ---
{
  const z = L.zonaDelCuerpo({ x: 200, pies: 500, cabeza: 400, ancho: 30 })
  out.zonaCuerpo = z
  out.zonaAroAncho = L.zonaDelCuerpo({ x: 200, pies: 500, cabeza: 480, ancho: 60 })
  out.zonaDesdeArriba = L.zonaDelCuerpo({ x: 200, pies: 500, cabeza: 495, ancho: 60 })
  const W = 824
  const H = 1720
  out.recorteUno = L.recorteDelObjetivo(z, W, H, 2, null)
  out.recorteSigue = L.recorteDelObjetivo({ ...z, x1: z.x1 + 10 }, W, H, 2, { w: out.recorteUno.w, h: out.recorteUno.h })
  out.recorteGrande = L.recorteDelObjetivo({ x0: 0, y0: 0, x1: 400, y1: 700 }, W, H, 2, null)
  out.recorteBorde = L.recorteDelObjetivo({ x0: -50, y0: 800, x1: 40, y1: 900 }, W, H, 2, null)
  out.recorteFuera = L.recorteDelObjetivo({ x0: 500, y0: 100, x1: 600, y1: 200 }, W, H, 2, null)
}

process.stdout.write(JSON.stringify(out))
