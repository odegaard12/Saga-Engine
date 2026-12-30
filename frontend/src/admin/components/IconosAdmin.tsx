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
  campo: (
    <>
      <circle cx="12" cy="12" r="3" />
      <circle cx="12" cy="12" r="9" />
    </>
  ),
  listos: <path d="M20 6L9 17l-5-5" />,
  jugadores: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2 21a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M22 21a7 7 0 0 0-4-6.3" />
    </>
  ),
  actividad: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  registro: (
    <>
      <path d="M5 3h11l3 3v15H5z" />
      <path d="M9 9h6M9 13h6M9 17h4" />
    </>
  ),
  tiempos: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2.5M9 2h6" />
    </>
  ),
  verificar: (
    <>
      <path d="M7 3h10v7a5 5 0 0 1-10 0zM12 15v4M8 21h8" />
      <path d="M7 5H3.5v2A3.5 3.5 0 0 0 7 10.5M17 5h3.5v2a3.5 3.5 0 0 1-3.5 3.5" />
    </>
  ),
  exportar: (
    <>
      <path d="M12 3v12M7 10l5 5 5-5" />
      <path d="M4 17v3h16v-3" />
    </>
  ),
  anadir: <path d="M12 5v14M5 12h14" />,
  plantillas: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 17.5h7M17.5 14v7" />
    </>
  ),
  rastros: <path d="M3 17c3-8 6 2 9-6s6 2 9-4" />,
  trazado: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  trazadoLibre: <path d="M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z" />,
  objetos: (
    <>
      <path d="M6 8a6 6 0 0 1 12 0v12H6z" />
      <path d="M9 13h6M9 8h6" />
    </>
  ),
  avisos: (
    <>
      <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </>
  ),
  red: <path d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0M12 20h.01" />,
  simular: (
    <>
      <path d="M9 3h6M10 3v6L4 20h16L14 9V3" />
      <path d="M7 15h10" />
    </>
  ),
  refrescar: <path d="M21 12a9 9 0 0 1-15.5 6.2M3 12A9 9 0 0 1 18.5 5.8M18 2v4h-4M6 22v-4h4" />,
  copia: (
    <>
      <path d="M12 3v12M7 10l5 5 5-5" />
      <path d="M4 17v3h16v-3" />
    </>
  ),
  importar: (
    <>
      <path d="M12 15V3M7 8l5-5 5 5" />
      <path d="M4 17v3h16v-3" />
    </>
  ),
  novedades: (
    <>
      <path d="M5 3h11l3 3v15H5z" />
      <path d="M9 8h4M9 12h6M9 16h6" />
    </>
  ),
  salir: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M16 17l5-5-5-5M21 12H9" />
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
  llave: <path d="M14.5 9.5a4.5 4.5 0 1 0-4 4L4 20v1h4v-2h2v-2h2l1.5-3.5M8 8h.01" />,
  regalo: <path d="M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7S10 3 8 4s0 3 4 3zM12 7s2-4 4-3 0 3-4 3z" />,
  qr: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v2M14 20h2M18 18h2v2" />,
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
