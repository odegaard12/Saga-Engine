/**
 * Por qué no abre la cámara y cómo se le explica al jugador (sin DOM: se prueba en Node, tests/js/camara_de_campo.cjs).
 */

export type FalloDeCamara = 'sinPermiso' | 'ocupada' | 'sinCamara' | 'noSeAbre'

/** Del `name` del error de `getUserMedia` (nombres de la especificación y los viejos de Chrome/Edge) al motivo. */
export function falloDeCamara(nombre?: string): FalloDeCamara {
  if (nombre === 'NotAllowedError' || nombre === 'SecurityError' || nombre === 'PermissionDeniedError') return 'sinPermiso'
  if (nombre === 'NotReadableError' || nombre === 'TrackStartError' || nombre === 'AbortError') return 'ocupada'
  if (nombre === 'NotFoundError' || nombre === 'DevicesNotFoundError') return 'sinCamara'
  return 'noSeAbre'
}

export type PlataformaDeMovil = 'ios' | 'android' | 'otra'

/** iPadOS se presenta como Mac con pantalla táctil: `toquesMaximos` > 1 lo distingue de un Mac de verdad. */
export function plataformaDe(userAgent: string, toquesMaximos = 0): PlataformaDeMovil {
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && toquesMaximos > 1)) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  return 'otra'
}

/** Cortes seguidos (la cámara se cierra a los pocos segundos de abrir) a partir de los cuales se deja de reabrirla sola. */
export const CORTES_SEGUIDOS_MAXIMOS = 3
/** Una cámara que dura menos que esto antes de cortarse cuenta como corte «seguido». */
export const VIDA_MINIMA_MS = 1500

/** Cuenta los cortes seguidos: una cámara que aguantó más de `VIDA_MINIMA_MS` empieza la cuenta de nuevo. */
export function cortesTrasCorte(cortesAntes: number, vidaMs: number): number {
  return vidaMs < VIDA_MINIMA_MS ? cortesAntes + 1 : 1
}
