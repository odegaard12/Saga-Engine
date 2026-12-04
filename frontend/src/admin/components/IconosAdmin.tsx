/**
 * Iconos de línea del admin (30/11, pulido): SVG en línea, sin dependencias ni emojis. Todos con el mismo trazo (2 px,
 * puntas redondas) y el color de `currentColor`; cada sitio les pone el suyo con una clase (`ico-directo`, ...).
 */
import type { ReactNode } from 'react'

const TRAZOS: Record<string, ReactNode> = {
  guardar: (
    <>
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <path d="M17 21v-8H7v8M7 3v5h8" />
    </>
  ),
  directo: (
    <>
      <circle cx="12" cy="12" r="2" />
      <path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19a10 10 0 0 1 0-14" />
    </>
  ),
  ruta: (
    <>
      <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
      <path d="M9 3v15M15 6v15" />
    </>
  ),
  juegos: (
    <>
      <path d="M6 12h4M8 10v4M15 13h.01M18 11h.01" />
      <path d="M17.3 5H6.7a4 4 0 0 0-3.9 3.1l-1.4 6.5a3 3 0 0 0 5.2 2.6L8.4 15h7.2l1.8 2.2a3 3 0 0 0 5.2-2.6l-1.4-6.5A4 4 0 0 0 17.3 5z" />
    </>
  ),
  tienda: (
    <>
      <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
      <path d="M3 6h18M16 10a4 4 0 0 1-8 0" />
    </>
  ),
  historia: (
    <>
      <path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" />
      <path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" />
    </>
  ),
  ajustes: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" />
    </>
  ),
  // Familias de juego (chips «Nodos por familia»)
  llegar_y_escanear: (
    <>
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
      <circle cx="12" cy="10" r="3" />
    </>
  ),
  puzles: <path d="M4 4h6v3a2 2 0 1 0 4 0V4h6v6h-3a2 2 0 1 0 0 4h3v6h-6v-3a2 2 0 1 0-4 0v3H4z" />,
  movimiento: (
    <>
      <rect x="8" y="3" width="8" height="18" rx="1" />
      <path d="M3 9v6M21 9v6" />
    </>
  ),
  orientacion: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M16 8l-2 6-6 2 2-6z" />
    </>
  ),
  sonido: (
    <>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v4" />
    </>
  ),
  desafio: <path d="M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z" />,
}

/** Nombre corto de cada familia para el chip (el título largo va en `title`). */
export const ETIQUETA_FAMILIA: Record<string, string> = {
  llegar_y_escanear: 'Llegar',
  puzles: 'Puzles',
  movimiento: 'Moverse',
  orientacion: 'Rumbo',
  sonido: 'Sonido',
  desafio: 'Reto',
}

export function IconoAdmin({ id }: { id: string }) {
  return (
    <svg
      className={`saga-ico ico-${id}`}
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {TRAZOS[id] ?? <circle cx="12" cy="12" r="4" />}
    </svg>
  )
}
