import type { CSSProperties } from 'react'

/**
 * 24/10 «Pizarra unificada» (variante B elegida): la barra de arriba, el reloj de la pegatina, la hoja de abajo y el chip
 * del tiempo son el mismo material: el cristal del tema, desenfocando el mapa. En fuego sigue siendo la placa opaca de
 * siempre, en su color.
 *
 * 04/12 (arranque): aparte de PlayerShell. La Bienvenida (primera pantalla) usa la previsión, que sólo necesita este
 * estilo; importarlo de PlayerShell arrastraba sus textos (textosDePantallas, 9 KB comprimidos) al arranque.
 */
export const pizarra = {
  background: 'var(--saga-glass-bg, var(--theme-card))',
  border: '1px solid var(--saga-glass-border, var(--theme-hairline))',
  backdropFilter: 'var(--theme-blur)',
  WebkitBackdropFilter: 'var(--theme-blur)',
  boxShadow: 'var(--theme-card-shadow)',
} satisfies CSSProperties

/** El radio de la pizarra (la hoja de abajo se queda en 20: acompaña la curva de la pantalla, ver PlayerHud). */
export const RADIO_PIZARRA = 16
