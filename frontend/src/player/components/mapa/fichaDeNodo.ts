/** 29/11: medidas de la «estación» 2D del nodo (la dibuja `dibujarMoneda`, iconos.ts). Sin dependencias. */

export type EstadoDeFicha = 'hecho' | 'actual' | 'siguiente' | 'pendiente' | 'oro'

/** Radio (px a tamaño 1) del disco de la estación según su estado. */
export function radioDeFicha(estado: EstadoDeFicha): number {
  // 06/12 (Óscar: «tienen que poner también su número»): el hecho, del tamaño del pendiente para que su número se lea.
  // 10/12 (el organizador: «los completados son puntos muy pequeños»): el hecho, del tamaño del siguiente (11).
  // 11/12 (el organizador: «los completados en 2D, igual que el siguiente nodo»): el siguiente al que vas es el nodo en juego (13,5): el
  // hecho y el dorado de la celebración, de su mismo disco.
  return estado === 'actual' || estado === 'hecho' || estado === 'oro' ? 13.5 : estado === 'siguiente' ? 11 : 9
}

/** 06/12: la chapa verde ✓ del hecho, abajo a la derecha como en 3D: radio, borde blanco y desplazamiento en x e y (× radio). */
// 07/12: más pequeña y más hacia el borde (antes 4,6 y 0,74): el ✓ pisaba la esquina del número y de cerca sólo se veía la chapa.
export const CHAPA_DE_HECHO = { radio: 4.0, borde: 1.1, desfase: 0.86 } as const

/** Grosor del anillo del color del tipo (el del nodo en juego es el borde blanco alrededor del disco de color). */
export function anilloDeFicha(estado: EstadoDeFicha): number {
  return estado === 'siguiente' ? 3.2 : estado === 'hecho' || estado === 'oro' ? 2.2 : 2.6
}

/**
 * Hasta dónde llega lo dibujado desde su centro (px a tamaño 1): el disco entero y, en el hecho, su chapa ✓.
 * `radioDeMonedaPx` (jugadoresEnMapa.ts, obstáculos del reparto y de `repartirPorElHalo`) no puede ser menor.
 */
export function alcanceDeFicha(estado: EstadoDeFicha): number {
  const r = radioDeFicha(estado)
  if (estado !== 'hecho' && estado !== 'oro') return r
  return Math.max(r, r * CHAPA_DE_HECHO.desfase * Math.SQRT2 + CHAPA_DE_HECHO.radio + CHAPA_DE_HECHO.borde)
}
