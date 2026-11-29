import { SALIDA_MINIMA_MS } from '../../../hooks/salidasDeLaApp'

/**
 * 14/11 (auditoría de partidas): la ronda se PAUSA con la página oculta. El reloj es de pared (`inicioRef`, guardado
 * para que cerrar la hoja no regale el tiempo entero) y volver de una llamada o de un aviso la hacía caducar: +30 s y
 * una ronda extra, además de la salida de la app que ya cuenta el anti-trampas (doble castigo). Al volver se corre
 * `inicio` lo que se estuvo fuera; la salida en sí la sigue castigando el anti-trampas, que es su sitio.
 */
export function descontarTiempoOculto(inicio: number, ocultoDesde: number, ahora: number): number {
  const fuera = Math.max(0, ahora - ocultoDesde)
  // 27/11: sólo una salida que el anti-trampas cobra (>= 6 s). Las cortas eran gratis y paraban la ronda: salir 5 s
  // una y otra vez quitaba el límite de 12 s sin coste.
  return fuera >= SALIDA_MINIMA_MS ? inicio + fuera : inicio
}
