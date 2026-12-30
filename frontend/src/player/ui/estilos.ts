import type { CSSProperties } from 'react'

/**
 * Piezas de estilo compartidas por varias pantallas del jugador (ver docs/lenguaje-de-diseno.md).
 * Sólo variables del tema: ningún color ni radio escrito a mano.
 */

/**
 * La cruz que cierra una hoja o un visor: cuadrado de esquina suave de 44 px (el área de toque), azul noche como en el HUD,
 * la clasificación y la ficha. Antes cada panel llevaba la suya (redonda, gris, translúcida, con sombra).
 */
export const botonCerrarHoja: CSSProperties = {
  position: 'relative',
  zIndex: 10,
  flex: '0 0 auto',
  minWidth: 'var(--saga-toque)',
  width: 'var(--saga-toque)',
  height: 'var(--saga-toque)',
  padding: 0,
  display: 'grid',
  placeItems: 'center',
  borderRadius: 'var(--saga-radio-chico)',
  border: '1px solid var(--saga-pizarra-borde)',
  background: 'var(--saga-pizarra-noche)',
  color: '#ffffff', // no-tema: texto sobre el azul noche, igual en los tres temas
  fontSize: 17,
  fontWeight: 900,
  lineHeight: 1,
  cursor: 'pointer',
}

/** Pestañas de una hoja: se reparten el ancho y la activa lleva el subrayado del acento. Sin píldoras. */
export const filaDePestanas: CSSProperties = {
  flex: 1,
  minWidth: 0,
  display: 'flex',
  alignItems: 'stretch',
  borderBottom: '1px solid rgba(var(--theme-line), .18)',
}

export const pestana: CSSProperties = {
  flex: 1,
  border: 'none',
  borderBottom: '2px solid transparent',
  background: 'transparent',
  padding: '9px 0 7px',
  // 44 de alto DE VERDAD, no sólo la capa invisible de `.saga-toque`: un toque cerca del subrayado caía en lo de debajo.
  minHeight: 44,
  marginBottom: -1,
  color: 'var(--s-texto-2)',
  fontSize: 13,
  fontWeight: 800,
  letterSpacing: '.01em',
  cursor: 'pointer',
}

export const pestanaActiva: CSSProperties = {
  ...pestana,
  color: 'var(--s-texto)',
  borderBottom: '2px solid var(--theme-primary)',
}
