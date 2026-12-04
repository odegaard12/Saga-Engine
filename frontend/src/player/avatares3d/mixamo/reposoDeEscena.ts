/**
 * Cuándo la escena de la tienda y de la elección de personaje (escenaTienda.ts) tiene que dibujarse.
 *
 * 2/12 (el organizador: «optimizar al máximo»): el bucle dibujaba el personaje cada ~30 ms aunque estuviera quieto (sin giro
 * automático, con las animaciones paradas): un render de un cuerpo con esqueleto a ~33 fps durante todo el rato que la tienda
 * está abierta, en un móvil que además mueve el resto de la app. Ahora se dibuja sólo si algo cambia: el dedo, la inercia, el
 * giro corto, el acercamiento de la cámara, un gesto, una prenda recién puesta (ventana de vigilia) o la mirada y el parpadeo
 * del personaje (`mirarA` avisa cuando mueven algo). Un latido por segundo cubre lo que llega tarde (una textura que termina de
 * bajar). Sin cambios no hay dibujo; con ellos, el ritmo de siempre.
 */
export const VIGILIA_MS = 2500
export const LATIDO_DE_SEGURIDAD_MS = 1000
/** Por debajo de esta velocidad (rad/s) la inercia ya no se ve. */
export const VELOCIDAD_QUIETA = 0.02

export interface EstadoDeEscena {
  ahora: number
  /** Hasta cuándo se sigue dibujando tras un cambio de fuera (prenda, gesto, tamaño, entrada del personaje). */
  vigilHasta: number
  ultimoDibujo: number
  arrastrando: boolean
  velocidad: number
  pulsoDeGiro: boolean
  /** La cámara se está acercando o alejando. */
  zoomEnCurso: boolean
  /** Gestos del personaje en curso. */
  gestos: number
  /** De cerca, el cuerpo todavía se está girando hacia la cámara. */
  volviendoAlFrente: boolean
}

/** Algo se mueve por sí solo o por el jugador: hay que avanzar el motor y dibujar. */
export function hayMovimiento(e: EstadoDeEscena): boolean {
  return (
    e.arrastrando ||
    Math.abs(e.velocidad) > VELOCIDAD_QUIETA ||
    e.pulsoDeGiro ||
    e.zoomEnCurso ||
    e.gestos > 0 ||
    e.volviendoAlFrente ||
    e.ahora < e.vigilHasta
  )
}

/** ¿Dibujar este fotograma? `cambioDeMirada`: la mirada o el parpadeo han movido algo. */
export function hayQueDibujar(e: EstadoDeEscena, cambioDeMirada: boolean): boolean {
  return hayMovimiento(e) || cambioDeMirada || e.ahora - e.ultimoDibujo >= LATIDO_DE_SEGURIDAD_MS
}
