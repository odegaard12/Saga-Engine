import { prefiereMenosMovimiento } from '../avatares/celebracion'
import { encuadrarPuntos } from './movimientoDeCamara'

/**
 * Efectos puntuales del mapa (24/10, elegidos de las propuestas del 24/10):
 *
 * - Nodo hecho («sellar con un golpe»): un sello ✓ cae sobre el nodo y golpea una vez (1,65 s). Sustituye a la
 *   insignia verde del festejo, que tapaba el nodo justo cuando se celebraba.
 * - Tocar a un compañero («cámara que acompaña»): la cámara lo deja en el tercio de arriba, encima de su ficha
 *   (0,9 s), con un anillo que se abre una vez.
 * - Fin de ruta: la cámara se aleja para enseñar la ruta entera (2 s).
 *
 * Regla de batería: cada efecto dura como mucho unos 2 s y después NO queda nada vivo (ni rAF, ni capa, ni
 * animación en bucle). Las piezas DOM siguen al nodo con `project()` sólo mientras duran y luego se quitan.
 *
 * Con «reducir movimiento»: la cámara SALTA (0 ms), sin anillo y sin sello (el festejo deja su insignia quieta).
 */
export const ENCUADRE_MS = 900
export const VER_RUTA_MS = 2000
export const SELLO_MS = 1650

type Punto = { lat: number; lon: number }
type ConsultaDeMedios = ((consulta: string) => { matches: boolean }) | undefined
/** Lo justo de MapLibre (así se prueba en Node con un mapa de mentira). */
export type CamaraDeEfectos = {
  easeTo: (opciones: Record<string, unknown>) => unknown
  cameraForBounds: (
    caja: [[number, number], [number, number]],
    opciones: Record<string, unknown>
  ) => { center?: unknown; zoom?: number } | undefined
  getCanvas: () => { clientWidth: number; clientHeight: number }
  getZoom: () => number
  getPitch: () => number
  getBearing: () => number
  getContainer: () => HTMLElement
  project: (lngLat: [number, number]) => { x: number; y: number }
}

const consultaDeLaVentana = (): ConsultaDeMedios =>
  typeof window !== 'undefined' ? window.matchMedia?.bind(window) : undefined

/** Una pieza DOM pegada a un punto del mapa durante `ms` (alzada `alzar` px); luego se quita. */
function pieza(
  mapa: CamaraDeEfectos,
  estilo: string,
  donde: Punto,
  ms: number,
  alzar = 0,
  texto = ''
): HTMLElement {
  // 1/11: la posición va en un contenedor y el dibujo (lo que se anima) dentro. Con todo en el mismo elemento, la
  // propiedad `scale` se aplica DESPUÉS del `transform` que lo coloca y escalaba también su posición: el anillo que
  // crecía se iba de su sitio (y el sello caía desde otro punto de la pantalla).
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  el.dataset.sagaEfecto = ''
  el.style.cssText =
    'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:30;'
  const dibujo = document.createElement('div')
  dibujo.style.cssText = estilo
  dibujo.textContent = texto
  el.appendChild(dibujo)
  mapa.getContainer().appendChild(el)
  const fin = performance.now() + ms
  const seguir = () => {
    const p = mapa.project([donde.lon, donde.lat])
    el.style.transform = `translate(${p.x}px, ${p.y - alzar}px)`
    if (performance.now() < fin) window.requestAnimationFrame(seguir)
    else el.remove()
  }
  seguir()
  return dibujo
}

/** Nodo hecho: el sello ✓ golpea una vez. Devuelve si se puso (con «reducir movimiento», no). */
export function sellarNodo(
  mapa: CamaraDeEfectos,
  donde: Punto,
  matchMedia: ConsultaDeMedios = consultaDeLaVentana()
): boolean {
  if (prefiereMenosMovimiento(matchMedia)) return false
  const el = pieza(
    mapa,
    'width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:50%;display:grid;place-items:center;' +
      'background:rgb(var(--theme-done));color:#ffffff;font:900 30px/1 system-ui,sans-serif;' +
      'box-shadow:inset 0 0 0 3px rgba(255,255,255,.4),0 6px 14px rgba(var(--theme-ink-deep),.35);',
    donde,
    SELLO_MS + 50,
    70,
    '✓'
  )
  el.animate?.(
    [
      { opacity: 0, scale: '1.9' },
      { opacity: 1, scale: '0.92', offset: 0.28 },
      { opacity: 1, scale: '1', offset: 0.4 },
      { opacity: 1, scale: '1', offset: 0.82 },
      { opacity: 0, scale: '1' },
    ],
    { duration: SELLO_MS, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'forwards' }
  )
  return true
}

/**
 * Tocar a un compañero: la cámara lo deja en el tercio de arriba (la ficha tapa la mitad de abajo) y un anillo se
 * abre una vez. Sin cambiar la inclinación (el 2D/3D es del jugador). Devuelve si la cámara se anima.
 */
export function encuadrarJugador(
  mapa: CamaraDeEfectos,
  donde: Punto,
  matchMedia: ConsultaDeMedios = consultaDeLaVentana()
): boolean {
  const reducido = prefiereMenosMovimiento(matchMedia)
  mapa.easeTo({
    center: [donde.lon, donde.lat],
    zoom: Math.max(mapa.getZoom(), 18),
    offset: [0, -mapa.getContainer().clientHeight * 0.22],
    duration: reducido ? 0 : ENCUADRE_MS,
  })
  if (reducido) return false
  pieza(
    mapa,
    'width:90px;height:90px;margin:-45px 0 0 -45px;border-radius:50%;border:3px solid var(--theme-primary);',
    donde,
    1250
  ).animate?.(
    [
      { scale: '0.3', opacity: 0.9 },
      { scale: '1.6', opacity: 0 },
    ],
    { duration: 1200, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' }
  )
  return true
}

/**
 * Fin de ruta: la cámara se aleja hasta que se ven todos los nodos (2 s; con «reducir movimiento», de golpe). 06/12: con el
 * mismo encuadre que «ver la ruta» (`encuadrarPuntos`): con `fitBounds`, en 3D la ruta quedaba apretada en el centro.
 */
export function verRutaEntera(
  mapa: CamaraDeEfectos,
  nodos: ReadonlyArray<{ lat?: unknown; lon?: unknown }>,
  matchMedia: ConsultaDeMedios = consultaDeLaVentana()
): boolean {
  const puntos = nodos.filter(
    (n) => typeof n.lat === 'number' && typeof n.lon === 'number'
  ) as Punto[]
  if (puntos.length < 2) return false
  return encuadrarPuntos(mapa, puntos.map((p) => [p.lon, p.lat] as [number, number]), {
    maxZoom: 17.5,
    duracion: prefiereMenosMovimiento(matchMedia) ? 0 : VER_RUTA_MS,
  })
}

/**
 * Llegas al radio del nodo: dos anillos de su color salen de la peana, a ras de suelo, y se apagan en el borde de su
 * radio, que es donde estás tú al llegar: no te pasan por encima (1,3 s, una vez por nodo).
 */
export const ONDA_MS = 1300
export function ondaDeLlegada(
  mapa: CamaraDeEfectos,
  donde: Punto,
  color: string,
  radioPx: number,
  matchMedia: ConsultaDeMedios = consultaDeLaVentana()
): boolean {
  if (prefiereMenosMovimiento(matchMedia)) return false
  const k = Math.max(0.3, Math.cos((mapa.getPitch() * Math.PI) / 180))
  const hasta = Math.min(4, Math.max(0.9, radioPx / 60))
  for (const retraso of [0, 260]) {
    pieza(
      mapa,
      `width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;opacity:0;border:4px solid #ffffff;box-shadow:0 0 0 4px ${color},0 0 20px ${color};`, // no-tema: blanco sobre el suelo del mapa
      donde,
      ONDA_MS + 50
    ).animate?.(
      [
        { opacity: 0.95, scale: `${0.6} ${0.6 * k}` },
        { opacity: 0, scale: `${hasta} ${hasta * k}` },
      ],
      { duration: ONDA_MS - 260, delay: retraso, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }
    )
  }
  return true
}

export const PULSO_MS = 2000
const ORO = '251, 191, 36'
/** Cuánto va dorada la moneda del nodo recién hecho antes de volver a su gris de siempre (un solo cambio de icono). */
export const ORO_MONEDA_MS = 2400
export const DESTELLO_MS = 700

/**
 * 23/11: destello sobre la MONEDA del nodo recién hecho (pop de la moneda dorada): un disco dorado con núcleo claro
 * que crece (scale .4 → 1.8) y se apaga (opacity) en 700 ms, una vez, y se quita solo. `alzar` = lo que flota la
 * moneda sobre su punto (0 en 2D). Quien llama decide si hay ahorro de batería (no se llama); con «reducir
 * movimiento» no se pone nada (la moneda dorada queda fija un instante).
 */
export function destelloDeMoneda(
  mapa: CamaraDeEfectos,
  donde: Punto,
  alzar = 0,
  matchMedia: ConsultaDeMedios = consultaDeLaVentana()
): boolean {
  if (prefiereMenosMovimiento(matchMedia)) return false
  const el = pieza(
    mapa,
    'width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;opacity:0;' +
      `background:radial-gradient(circle,rgba(255,255,255,.95) 0%,rgba(${ORO},.85) 38%,rgba(${ORO},0) 72%);`, // no-tema: dorado fijo del festejo, igual en los 3 temas
    donde,
    DESTELLO_MS + 50,
    alzar
  )
  el.animate?.(
    [
      { opacity: 0, scale: '0.4' },
      { opacity: 0.95, scale: '1', offset: 0.22 },
      { opacity: 0, scale: '1.8' },
    ],
    { duration: DESTELLO_MS, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' }
  )
  return true
}

/**
 * Nodo hecho (31/10; 1/11 sólo en el suelo): pulso dorado. Tres anillos que se abren desde la BASE del poste, a ras de
 * suelo y aplastados según la inclinación, y un resplandor bajo la peana. Sustituye a la onda, el brillo y las chispas de la fuente de celebración: aquellas se
 * repintaban con `setData` a 20 por segundo y el mapa las maquetaba con medio segundo o más de retraso, así que el
 * festejo (1 s) acababa antes de verse. Esto son piezas DOM animadas por el compositor: no tocan el mapa ni retrasan
 * el vuelo (empiezan a la vez y duran 1,5 s). Con «reducir movimiento», nada (queda la insignia quieta).
 */
export function pulsoDorado(
  mapa: CamaraDeEfectos,
  donde: Punto,
  matchMedia: ConsultaDeMedios = consultaDeLaVentana()
): boolean {
  if (prefiereMenosMovimiento(matchMedia)) return false
  // El anillo va en el suelo: se aplasta con la inclinación de la cámara.
  const k = Math.max(0.3, Math.cos((mapa.getPitch() * Math.PI) / 180))
  for (const retraso of [0, 180, 360]) {
    pieza(
      mapa,
      'width:96px;height:96px;margin:-48px 0 0 -48px;border-radius:50%;opacity:0;' +
        `border:6px solid rgb(255,204,51);background:radial-gradient(circle,rgba(${ORO},0) 52%,rgba(${ORO},.35) 70%,rgba(${ORO},0) 72%);` +
        `box-shadow:0 0 26px rgba(${ORO},1),inset 0 0 16px rgba(${ORO},.8);`,
      donde,
      PULSO_MS + 50
    ).animate?.(
      [
        { opacity: 1, scale: `${0.3} ${0.3 * k}` },
        { opacity: 0.9, scale: `${1.6} ${1.6 * k}`, offset: 0.45 },
        { opacity: 0, scale: `${3.2} ${3.2 * k}` },
      ],
      { duration: 1100, delay: retraso, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' }
    )
  }
  // Un resplandor en el suelo, bajo la peana: también tumbado (1/11: nada en la chincheta ni en el jugador).
  pieza(
    mapa,
    'width:150px;height:150px;margin:-75px 0 0 -75px;border-radius:50%;opacity:0;' +
      `background:radial-gradient(circle,rgba(255,236,170,.85) 0%,rgba(${ORO},.5) 30%,rgba(${ORO},0) 66%);`,
    donde,
    1000
  ).animate?.(
    [
      { opacity: 0, scale: `${0.4} ${0.4 * k}` },
      { opacity: 1, scale: `${1.1} ${1.1 * k}`, offset: 0.3 },
      { opacity: 0, scale: `${1.6} ${1.6 * k}` },
    ],
    { duration: 950, easing: 'ease-out', fill: 'both' }
  )
  return true
}
