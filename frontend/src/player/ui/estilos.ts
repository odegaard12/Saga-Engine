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
