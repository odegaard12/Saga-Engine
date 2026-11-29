/** 29/11: medidas de la «estación» 2D del nodo (la dibuja `dibujarMoneda`, iconos.ts). Sin dependencias. */

export type EstadoDeFicha = 'hecho' | 'actual' | 'siguiente' | 'pendiente' | 'oro'

/** Radio (px a tamaño 1) del disco de la estación según su estado. */
export function radioDeFicha(estado: EstadoDeFicha): number {
  return estado === 'actual' ? 13.5 : estado === 'siguiente' ? 11 : estado === 'pendiente' ? 9 : 6.5
}

/** Grosor del anillo del color del tipo (el del nodo en juego es el borde blanco alrededor del disco de color). */
export function anilloDeFicha(estado: EstadoDeFicha): number {
  return estado === 'siguiente' ? 3.2 : estado === 'hecho' || estado === 'oro' ? 1.7 : 2.6
}

/**
 * Hasta dónde llega lo dibujado desde su centro (px a tamaño 1): el disco entero, sin nada que sobresalga.
 * `radioDeMonedaPx` (jugadoresEnMapa.ts, obstáculos del reparto y de `repartirPorElHalo`) no puede ser menor.
 */
export function alcanceDeFicha(estado: EstadoDeFicha): number {
  return radioDeFicha(estado)
}
