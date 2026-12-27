import type { LayerSpecification, SourceSpecification, StyleSpecification } from 'maplibre-gl'
import { vigilarBajoConsumo } from './bajoConsumo'

/**
 * Conmutadores de DIAGNÓSTICO del estilo del mapa: `?mapa=esri,terreno12,…` en la dirección.
 *
 * Para aislar en un móvil de verdad (el iPhone de prueba, que no se puede emular) qué pieza del estilo nuevo deja el
 * mapa borroso, quitándolas de una en una. Sin el parámetro (ni nada guardado) el estilo es EXACTAMENTE el de
 * siempre: `aplicarConmutadores` devuelve el mismo objeto. Se guarda en `sessionStorage` para que sobreviva a
 * las recargas de la PWA (que vuelve a `/` sin la query); `?mapa=` vacío o `?mapa=normal` lo borra.
 */
export const CONMUTADORES_DEL_MAPA = {
  esri: 'satélite de Esri en vez de PNOA',
  terreno12: 'relieve 3D hasta z12 (como 5.51.1)',
  sinterreno: 'sin terreno 3D',
  sinsombra: 'sin sombreado de laderas',
  sincontraste: 'sin contraste, saturación ni brillo',
  fade: 'fundido de teselas por defecto (300 ms)',
  pr2: 'pixelRatio del mapa con tope 2',
  sinedificios: 'sin casas 3D',
} as const

export type ConmutadorDelMapa = keyof typeof CONMUTADORES_DEL_MAPA

export const NOMBRES_DE_CONMUTADORES = Object.keys(CONMUTADORES_DEL_MAPA) as ConmutadorDelMapa[]

export const CLAVE_DE_CONMUTADORES = 'saga:mapa-diagnostico'

type Almacen = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Los nombres válidos de una lista separada por comas, sin repetir y en el orden de `CONMUTADORES_DEL_MAPA`. */
export function interpretarConmutadores(texto: string | null | undefined): ConmutadorDelMapa[] {
  const pedidos = new Set(
    String(texto || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
  )
  return NOMBRES_DE_CONMUTADORES.filter((n) => pedidos.has(n))
}

export function guardarConmutadores(
  lista: readonly ConmutadorDelMapa[],
  almacen: Almacen | null
): void {
  try {
    if (lista.length) almacen?.setItem(CLAVE_DE_CONMUTADORES, lista.join(','))
    else almacen?.removeItem(CLAVE_DE_CONMUTADORES)
  } catch {
    // Sin almacenamiento (privado): vale sólo para esta carga.
  }
}

/** `?mapa=` manda (y se guarda); sin él, lo guardado de esta sesión; sin nada, ninguno. */
export function leerConmutadores(buscar: string, almacen: Almacen | null): ConmutadorDelMapa[] {
  let parametro: string | null = null
  try {
    parametro = new URLSearchParams(buscar).get('mapa')
  } catch {
    parametro = null
  }
  if (parametro !== null) {
    const lista = interpretarConmutadores(parametro)
    guardarConmutadores(lista, almacen)
    return lista
  }
  try {
    return interpretarConmutadores(almacen?.getItem(CLAVE_DE_CONMUTADORES))
  } catch {
    return []
  }
}

/** `sessionStorage`, o null si el navegador no lo deja tocar. */
export function almacenDeSesion(): Almacen | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

const PINTURA_DE_COLOR = ['raster-contrast', 'raster-saturation', 'raster-brightness-min'] as const

/**
 * El estilo con los conmutadores aplicados. Sin ninguno, el MISMO objeto (nada cambia). Las capas se reconocen por
 * su tipo (raster, hillshade, fill-extrusion) y el terreno por `terrain.source`, no por su id.
 */
export function aplicarConmutadores(
  estilo: StyleSpecification,
  activos: readonly ConmutadorDelMapa[]
): StyleSpecification {
  if (!activos.length) return estilo
  const on = new Set(activos)
  const sources: Record<string, SourceSpecification> = { ...estilo.sources }
  let layers: LayerSpecification[] = estilo.layers
  let terrain = estilo.terrain
  const fuentesQuitadas = new Set<string>()

  if (on.has('esri')) {
    for (const [id, fuente] of Object.entries(sources)) {
      if (fuente.type !== 'raster' || !fuente.tiles) continue
      sources[id] = {
        ...fuente,
        tiles: fuente.tiles.map((u) => u.replace(/\/map-tiles\/(2x\/)?/, '/map-tiles/esri/')),
        attribution: 'Imágenes &copy; Esri',
      }
    }
  }
  if (on.has('terreno12') && terrain && sources[terrain.source]) {
    sources[terrain.source] = { ...sources[terrain.source], maxzoom: 12 } as SourceSpecification
  }
  if (on.has('sinterreno') && terrain) {
    fuentesQuitadas.add(terrain.source)
    terrain = undefined
  }
  const quitar = (sobra: (capa: LayerSpecification) => boolean) => {
    for (const capa of layers) if (sobra(capa) && 'source' in capa) fuentesQuitadas.add(String(capa.source))
    layers = layers.filter((capa) => !sobra(capa))
  }
  if (on.has('sinsombra')) quitar((capa) => capa.type === 'hillshade')
  // Sólo las casas (la fuente que se baja de /api/edificios): el volumen de los nodos también es fill-extrusion.
  if (on.has('sinedificios')) {
    quitar((capa) => {
      const fuente = 'source' in capa ? sources[String(capa.source)] : undefined
      return capa.type === 'fill-extrusion' && fuente?.type === 'geojson' && String(fuente.data).includes('/api/edificios')
    })
  }
  if (on.has('sincontraste') || on.has('fade')) {
    layers = layers.map((capa) => {
      if (capa.type !== 'raster' || !capa.paint) return capa
      const paint: Record<string, unknown> = { ...capa.paint }
      if (on.has('sincontraste')) for (const p of PINTURA_DE_COLOR) delete paint[p]
      if (on.has('fade')) delete paint['raster-fade-duration']
      return { ...capa, paint } as LayerSpecification
    })
  }
  // Una fuente que ya no usa nadie, fuera: una GeoJSON sin capa se descargaría igual.
  for (const id of fuentesQuitadas) {
    const enUso = terrain?.source === id || layers.some((c) => 'source' in c && c.source === id)
    if (!enUso) delete sources[id]
  }

  const resultado: StyleSpecification = { ...estilo, sources, layers }
  if (terrain) resultado.terrain = terrain
  else delete resultado.terrain
  return resultado
}

/** `pixelRatio` para el constructor del mapa: sólo con `pr2`; si no, undefined (MapLibre usa el del dispositivo). */
export function pixelRatioDelMapa(
  activos: readonly ConmutadorDelMapa[],
  dpr: number
): number | undefined {
  return activos.includes('pr2') ? Math.min(dpr || 1, 2) : undefined
}

/**
 * 30/10 · MODO AHORRO DE BATERÍA: lo que más gasta el mapa es dibujarlo a la densidad del móvil con casas 3D y laderas.
 * Con la batería por debajo del 20 % (y sin cargar) o activado a mano en Herramientas, el mapa se crea con tope de
 * densidad 2, sin casas 3D y sin sombreado de laderas: el relieve, los nodos y los jugadores siguen igual.
 * `saga:ahorro-bateria` = '1' sí, '0' no (a mano); sin valor = automático según `saga:bateria-baja`.
 * Se aplica al crear el mapa (al abrir la app o volver a él).
 */
export const CLAVE_AHORRO = 'saga:ahorro-bateria'
export const CLAVE_BATERIA_BAJA = 'saga:bateria-baja'
/** Cuándo se apuntó la batería baja. Un «batería baja» de AYER no es de hoy: sin esta marca reciente no cuenta. */
export const CLAVE_BATERIA_BAJA_T = 'saga:bateria-baja-t'

/** 20/11: ahorro «Auto» por rendimiento (ahorroPorFps.ts): se apunta con la hora y vale 30 min. */
export const CLAVE_FPS_BAJOS = 'saga:fps-bajos'
export const CLAVE_FPS_BAJOS_T = 'saga:fps-bajos-t'
export const VALIDEZ_FPS_BAJOS_MS = 30 * 60 * 1000
export function fpsBajosVigente(almacen: Pick<Storage, 'getItem'> | null, ahoraMs: number = Date.now()): boolean {
  try {
    if (almacen?.getItem(CLAVE_FPS_BAJOS) !== '1') return false
    const t = Number(almacen?.getItem(CLAVE_FPS_BAJOS_T))
    return Number.isFinite(t) && t > 0 && ahoraMs - t < VALIDEZ_FPS_BAJOS_MS
  } catch {
    return false
  }
}

export function anotarFpsBajos(almacen: Pick<Storage, 'setItem'> | null, ahoraMs: number = Date.now()): void {
  try {
    almacen?.setItem(CLAVE_FPS_BAJOS, '1')
    almacen?.setItem(CLAVE_FPS_BAJOS_T, String(ahoraMs))
  } catch {
    // sin almacenamiento: no se activa
  }
}
export function olvidarFpsBajos(almacen: Pick<Storage, 'removeItem'> | null): void {
  try {
    almacen?.removeItem(CLAVE_FPS_BAJOS)
    almacen?.removeItem(CLAVE_FPS_BAJOS_T)
  } catch {
    // sin almacenamiento: nada que olvidar
  }
}
// 22/11: los fps bajos de la vez anterior no se heredan (eran 30 min en ahorro tras un rato malo): al cargar la página
// se olvidan y se vuelven a medir (VigilanteDeFps, capaAvatares). Lo medido en esta carga sigue valiendo si el mapa se rehace.
if (typeof window !== 'undefined') olvidarFpsBajos(window.localStorage)
/** Cuánto vale un «batería baja» apuntado (la API de batería se reevalúa en cada apertura). */
export const VALIDEZ_BATERIA_BAJA_MS = 30 * 60 * 1000
/**
 * 11/11 (auditoría): el modo se leía una sola vez, al montar; si la batería bajaba del 20 % a mitad de ruta, o se
 * activaba en Herramientas, no cambiaba nada hasta recargar. Este evento (en `window`) avisa de cada cambio: el
 * latido rehace su intervalo al momento. El mapa sigue aplicándolo al volver a abrirlo (y Herramientas lo dice).
 */
export const EVENTO_AHORRO = 'saga:ahorro'
export function avisarCambioDeAhorro(): void {
  try {
    aplicarClaseDeAhorro()
    window.dispatchEvent(new Event(EVENTO_AHORRO))
  } catch {
    // sin `window` (pruebas): nadie a quien avisar
  }
}

/**
 * 13/11: con el ahorro puesto (a mano o por batería baja), `saga-ahorro` en `html` y `body`: el CSS apaga el desenfoque del
 * cristal (un `backdrop-filter` sobre un lienzo WebGL que cambia, en la barra, el reloj y las hojas) y pausa los latidos
 * infinitos. Se nota algo menos de cristal, sólo con ahorro. Se aplica al momento, sin esperar a reabrir el mapa.
 */
export function aplicarClaseDeAhorro(): void {
  try {
    if (typeof document === 'undefined') return
    const activo = ahorroActivo(window.localStorage)
    document.documentElement.classList.toggle('saga-ahorro', activo)
    document.body?.classList.toggle('saga-ahorro', activo)
  } catch {
    // sin almacenamiento o sin documento: queda como está
  }
}
export const CONMUTADORES_DE_AHORRO: readonly ConmutadorDelMapa[] = ['pr2', 'sinedificios', 'sinsombra']

export function ahorroActivo(almacen: Pick<Storage, 'getItem'> | null): boolean {
  try {
    const manual = almacen?.getItem(CLAVE_AHORRO)
    if (manual === '1') return true
    if (manual === '0') return false
    // 20/11: en Auto también cuenta el RENDIMIENTO (ahorroPorFps.ts): Safari no da la batería, y el móvil lento se nota en los fps.
    if (almacen?.getItem(CLAVE_BATERIA_BAJA) !== '1') return fpsBajosVigente(almacen)
    // 14/11: arrancaba con la batería de AYER (el móvil se quedó al 15 % anoche y hoy está al 90 %): sin marca de hora
    // reciente, no cuenta. Al abrir, `vigilarBateria` vuelve a leer la batería de verdad.
    const t = Number(almacen?.getItem(CLAVE_BATERIA_BAJA_T))
    if (Number.isFinite(t) && t > 0 && Date.now() - t < VALIDEZ_BATERIA_BAJA_MS) return true
    return fpsBajosVigente(almacen)
  } catch {
    return false
  }
}

/** ¿Está el modo automático (sin elección a mano)? Sólo entonces el rendimiento puede activar el ahorro. */
export function ahorroEnAutomatico(almacen: Pick<Storage, 'getItem'> | null): boolean {
  try {
    const manual = almacen?.getItem(CLAVE_AHORRO)
    return manual !== '1' && manual !== '0'
  } catch {
    return false
  }
}

/** Los conmutadores de diagnóstico más los del ahorro, sin repetir y en el orden de siempre. */
export function conAhorro(activos: readonly ConmutadorDelMapa[], ahorro: boolean): ConmutadorDelMapa[] {
  if (!ahorro) return [...activos]
  const juntos = new Set<ConmutadorDelMapa>([...activos, ...CONMUTADORES_DE_AHORRO])
  return NOMBRES_DE_CONMUTADORES.filter((n) => juntos.has(n))
}

let vigilandoBajoConsumo = false

/**
 * Apunta si la batería está baja (< 20 % y sin cargar), y lo vuelve a apuntar cuando cambia. Sin la API (iPhone), se
 * apunta lo mismo cuando el móvil está en Modo de bajo consumo (bajoConsumo.ts).
 */
export function vigilarBateria(almacen: Pick<Storage, 'setItem'> | null): void {
  // Al abrir: el ahorro que ya estuviera puesto (a mano, o la batería baja de la vez anterior) se aplica ya.
  aplicarClaseDeAhorro()
  const nav = navigator as Navigator & {
    getBattery?: () => Promise<{ level: number; charging: boolean; addEventListener: (e: string, f: () => void) => void }>
  }
  let ultimo = ''
  const anotar = (valor: '0' | '1') => {
    try {
      almacen?.setItem(CLAVE_BATERIA_BAJA, valor)
      almacen?.setItem(CLAVE_BATERIA_BAJA_T, String(Date.now()))
    } catch {
      // sin almacenamiento: el ahorro automático no se activa
    }
    if (ultimo && ultimo !== valor) avisarCambioDeAhorro()
    else aplicarClaseDeAhorro()
    ultimo = valor
  }
  if (!nav.getBattery) {
    // Una sola vigilancia por carga: el mapa se puede montar varias veces.
    if (vigilandoBajoConsumo || typeof requestAnimationFrame !== 'function') return
    vigilandoBajoConsumo = true
    ultimo = '0' // se empieza sin ahorro: la primera medida que diga que sí ya avisa al latido
    vigilarBajoConsumo((bajo) => anotar(bajo ? '1' : '0'))
    return
  }
  void nav.getBattery()
    .then((b) => {
      const apuntar = () => anotar(!b.charging && b.level < 0.2 ? '1' : '0')
      apuntar()
      b.addEventListener('levelchange', apuntar)
      b.addEventListener('chargingchange', apuntar)
    })
    .catch(() => undefined)
}
