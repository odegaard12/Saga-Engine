/**
 * 30/11 (el organizador, en su iPhone: «el halo y el parpadeo del nodo activo van a tirones»): el aro de entrada del nodo en
 * juego dejó de latir cambiando una propiedad del estilo. Con el relieve puesto cada `setPaintProperty` hace que MapLibre
 * repinte TODO el mapa (terreno, sombreado, extrusiones): medido a CPU 4x, de 50 a 500 ms por cambio, y el latido eran
 * 16 cambios por segundo. Ahora la capa del mapa se queda quieta (la opacidad de reposo) y este marcador del DOM le suma un brillo
 * que respira con una animación CSS de OPACIDAD (la compone la tarjeta gráfica, sin tocar el hilo principal ni el mapa), con el
 * radio real en metros del aro. Sin bucle de fotogramas: un temporizador de «cuánto late» y los eventos del mapa.
 *
 * Late sólo un rato tras algo que llama la atención (`despiertoHasta`), y se PAUSA con la pestaña oculta, con algo tapando
 * el mapa o mientras el mapa se mueve; con «menos movimiento» no late nunca; con el modo ahorro, a pasos (menos fotogramas).
 */
import type * as maplibregl from 'maplibre-gl'

/** Opacidad del aro del mapa (capa CAPA_NODO_ENTRADA, fija): la del reposo del antiguo latido (0,6 + 0,35 × 0,75). */
export const OPACIDAD_BASE_DEL_ARO = 0.86
export type MotivoDePausa = 'oculta' | 'cubierta' | 'movimiento'

export type NodoDelPulso = {
  lat: number
  lon: number
  /** Color del tipo del nodo (#rrggbb), el del aro que dibuja `dibujarEntrada`. */
  color: string
  /** Lado (px) del aro a este zoom: el diámetro REAL del radio de entrada (con su mínimo). */
  ladoPx: (zoom: number) => number
}

type MarcadorMinimo = {
  setLngLat: (p: [number, number]) => unknown
  addTo: (m: maplibregl.Map) => unknown
  remove: () => unknown
}

export type DependenciasDelPulso = {
  crearMarcador: (el: HTMLElement) => MarcadorMinimo
  /** Hasta cuándo late (en la hora de `ahora()`); 0 = no late. */
  despiertoHasta: () => number
  ahora: () => number
  reducido: () => boolean
  ahorro: () => boolean
}

/**
 * El brillo que respira dentro del aro: un velo del color del tipo que crece hacia el borde y se apaga ANTES de él. A propósito sin
 * borde duro: el aro del mapa se dibuja en perspectiva y a 2 m del suelo, y un marcador del DOM no (con la inclinación no
 * coinciden al píxel), así que un segundo borde saldría como un aro doble.
 */
export function degradadoDelAro(hex: string): string {
  return `radial-gradient(closest-side, ${hex}14 0%, ${hex}24 55%, ${hex}59 80%, ${hex}73 90%, ${hex}00 100%)`
}

export function crearPulsoDelNodo(deps: DependenciasDelPulso) {
  let mapa: maplibregl.Map | null = null
  let nodo: NodoDelPulso | null = null
  let marcador: MarcadorMinimo | null = null
  let el: HTMLElement | null = null
  let aro: HTMLElement | null = null
  let temporizador = 0
  let color = ''
  const motivos = new Set<MotivoDePausa>()
  let ladoPuesto = ''

  const ajustar = () => {
    if (!mapa || !nodo || !el) return
    const lado = `${Math.max(1, Math.round(nodo.ladoPx(mapa.getZoom())))}px`
    if (lado !== ladoPuesto) {
      ladoPuesto = lado
      el.style.width = el.style.height = lado
    }
  }
  const alMover = () => pausar('movimiento', true)
  const alParar = () => pausar('movimiento', false)
  const alVisibilidad = () => pausar('oculta', document.visibilityState !== 'visible')

  /** Decide si late (despierto y sin «menos movimiento») y si está en pausa; sólo toca el DOM si algo cambia. */
  function refrescar() {
    window.clearTimeout(temporizador)
    if (!aro || !el) return
    const resto = deps.despiertoHasta() - deps.ahora()
    const late = resto > 0 && !deps.reducido()
    el.classList.toggle('late', late)
    el.classList.toggle('ahorro', deps.ahorro())
    el.classList.toggle('pausa', motivos.size > 0)
    if (late) temporizador = window.setTimeout(refrescar, resto + 20)
  }

  function pausar(motivo: MotivoDePausa, activa: boolean) {
    if (activa === motivos.has(motivo)) return
    if (activa) motivos.add(motivo)
    else motivos.delete(motivo)
    refrescar()
  }

  /** Pone (o quita, con `null`) el aro en el nodo en juego. Idempotente: llamarlo con lo mismo no hace nada. */
  function poner(m: maplibregl.Map, n: NodoDelPulso | null) {
    if (mapa && mapa !== m) destruir()
    if (!n) {
      if (el) el.style.display = 'none'
      nodo = null
      return
    }
    nodo = n
    if (!mapa) {
      mapa = m
      m.on('zoom', ajustar)
      m.on('movestart', alMover)
      m.on('moveend', alParar)
      document.addEventListener('visibilitychange', alVisibilidad)
      if (document.visibilityState !== 'visible') motivos.add('oculta')
    }
    if (!el || !aro || !marcador) {
      el = document.createElement('div')
      el.className = 'saga-nodo-pulso'
      el.setAttribute('aria-hidden', 'true')
      aro = document.createElement('span')
      el.appendChild(aro)
      marcador = deps.crearMarcador(el)
      marcador.setLngLat([n.lon, n.lat])
      marcador.addTo(m) // primero el sitio: sin él MapLibre falla al añadirlo
    }
    marcador.setLngLat([n.lon, n.lat])
    el.style.display = ''
    if (n.color !== color) {
      color = n.color
      aro.style.background = degradadoDelAro(n.color)
    }
    ajustar()
    refrescar()
  }

  function destruir() {
    window.clearTimeout(temporizador)
    mapa?.off('zoom', ajustar)
    mapa?.off('movestart', alMover)
    mapa?.off('moveend', alParar)
    document.removeEventListener('visibilitychange', alVisibilidad)
    marcador?.remove()
    mapa = null
    nodo = null
    marcador = null
    el = null
    aro = null
    color = ''
    ladoPuesto = ''
    motivos.clear()
  }

  return {
    poner,
    pausar,
    refrescar,
    destruir,
    estado: () => ({
      late: Boolean(el?.classList.contains('late')),
      pausa: motivos.size > 0,
      motivos: [...motivos],
    }),
  }
}

export type PulsoDelNodo = ReturnType<typeof crearPulsoDelNodo>
