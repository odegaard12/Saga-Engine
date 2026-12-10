import type { CSSProperties } from 'react'

/**
 * Iconos de trazo, no emoji.
 *
 * Los emoji (📷 📖 🏆 🧭) los rechazó el organizador en la ronda de maquetas: "no me
 * gustan sus iconos". El motivo de fondo, aunque no lo dijera así, es real:
 * un emoji lo dibuja la fuente del sistema operativo -Apple, Google,
 * Samsung tienen cada uno el suyo, con su propio color y su propio grosor-,
 * así que nunca se ve igual en dos móviles y nunca combina con el resto de
 * la interfaz, que sí es nuestro. Estos son SVG propios: trazo de 1.8px,
 * sin relleno, `currentColor` -heredan el color que les ponga quien los use,
 * como cualquier otro texto-.
 *
 * Inline y no una fuente de iconos: una fuente añade una petición de red y
 * un parpadeo mientras carga (FOUT/FOIT), y en una PWA que promete "juega
 * sin cobertura" depender de una fuente externa es justo el tipo de cosa
 * que un día falla en el peor momento. Esto ya está en el bundle.
 */

interface IconoProps {
  size?: number
  style?: CSSProperties
}

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

export function IconoCamara({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="14" r="3.5" />
    </svg>
  )
}

/** Mapa que se guarda: una flecha que baja a una bandeja. */
export function IconoDescarga({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M12 3v11" />
      <path d="m7.5 9.5 4.5 4.5 4.5-4.5" />
      <path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" />
    </svg>
  )
}

/** Mapa plegado, para "volver a bajar o mapa". */
export function IconoMapa({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="m3 6.5 6-2.5 6 2.5 6-2.5v13l-6 2.5-6-2.5-6 2.5v-13Z" />
      <path d="M9 4v13" />
      <path d="M15 6.5v13" />
    </svg>
  )
}

/** Llave, para el codigo alternativo cuando el QR no se deja leer. */
export function IconoLlave({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <circle cx="8" cy="8" r="4" />
      <path d="m11 11 8 8" />
      <path d="m16 16 2-2" />
      <path d="m19 19 2-2" />
    </svg>
  )
}

/** Probeta: el modo de pruebas de GPS, que no es para el monte. */
export function IconoProbeta({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M9.5 3v7.2L4.8 18a2 2 0 0 0 1.7 3h11a2 2 0 0 0 1.7-3l-4.7-7.8V3" />
      <path d="M8 3h8" />
      <path d="M7.2 14h9.6" />
    </svg>
  )
}

export function IconoLibro({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M4 5.5C4 4.7 4.7 4 5.5 4H12v16H5.5A1.5 1.5 0 0 1 4 18.5v-13Z" />
      <path d="M20 5.5c0-.8-.7-1.5-1.5-1.5H12v16h6.5a1.5 1.5 0 0 0 1.5-1.5v-13Z" />
    </svg>
  )
}

/** La camiseta de la tienda de ropa del avatar. */
export function IconoCamiseta({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="m8.5 4-5 2.3 1.9 4.2 2.6-1.1V20h8V9.4l2.6 1.1 1.9-4.2-5-2.3a3.5 3.5 0 0 1-7 0Z" />
    </svg>
  )
}

export function IconoMochila({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M9 6.5V5a3 3 0 0 1 6 0v1.5" />
      <path d="M6.5 6.5h11A2.5 2.5 0 0 1 20 9v9.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2.5 2.5 0 0 1 2.5-2.5Z" />
      <path d="M9 14.5h6" />
      <path d="M12 12v4.5" />
    </svg>
  )
}

export function IconoReloj({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <circle cx="12" cy="13.5" r="7" />
      <path d="M12 10v3.8l2.4 1.4" />
      <path d="M9.5 3.5h5" />
    </svg>
  )
}

export function IconoTrofeo({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
      <path d="M8 5H5.5A1.5 1.5 0 0 0 4 6.5c0 1.9 1.5 3.5 3.4 3.5H8" />
      <path d="M16 5h2.5A1.5 1.5 0 0 1 20 6.5c0 1.9-1.5 3.5-3.4 3.5H16" />
      <path d="M12 13v4" />
      <path d="M9 20h6" />
      <path d="M10.5 17h3l.7 3h-4.4l.7-3Z" />
    </svg>
  )
}

export function IconoBrujula({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M14.8 9.2 13 13l-3.8 1.8L11 11l3.8-1.8Z" />
    </svg>
  )
}

export function IconoDiana({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  )
}

/**
 * 10/12: trazos (cuadrícula de 24) del tipo de cada nodo. Los usa `IconoTipoDeNodo` y, horneados en la imagen, la marca de tipo
 * de las estaciones del mapa (mapa/marcaDeTipo.ts): un solo dibujo para los dos.
 */
export const TRAZOS_DEL_TIPO_DE_NODO = {
  checkpoint: ['M12 21s-6.5-5.6-6.5-11A6.5 6.5 0 0 1 18.5 10c0 5.4-6.5 11-6.5 11Z', 'M9.7 10a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0Z'],
  qr: ['M4 4h6v6H4Z', 'M14 4h6v6h-6Z', 'M4 14h6v6H4Z', 'M14 14h3v3h-3Z', 'M20 14v.5', 'M20 18v2h-3'],
  minijuego: [
    'M6.5 8h11a4 4 0 0 1 3.9 4.8l-.7 3.3a2.5 2.5 0 0 1-4.2 1.3L14 15.5h-4l-3.5 1.9a2.5 2.5 0 0 1-4.2-1.3l-.7-3.3A4 4 0 0 1 6.5 8Z',
    'M7 11v3',
    'M5.5 12.5h3',
    'M16 11.5h.01',
    'M18 13.5h.01',
  ],
  coleccionable: ['M6 4h12l3 5-9 11L3 9Z', 'M3 9h18'],
} as const

export function IconoTipoDeNodo({ tipo, size = 20, style }: IconoProps & { tipo: keyof typeof TRAZOS_DEL_TIPO_DE_NODO }) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      {TRAZOS_DEL_TIPO_DE_NODO[tipo].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}

export function IconoUbicacion({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M12 21s-6.5-5.6-6.5-11A6.5 6.5 0 0 1 18.5 10c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.3" />
    </svg>
  )
}

/** Cámara de campo: cerrar, girar cámara, linterna, repetir, aceptar y nota. Mismos trazos que el resto. */
export function IconoCerrar({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </svg>
  )
}

export function IconoGirarCamara({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M20 11a8 8 0 0 0-14.5-4.2L4 8.5" />
      <path d="M4 4v4.5h4.5" />
      <path d="M4 13a8 8 0 0 0 14.5 4.2l1.5-1.7" />
      <path d="M20 20v-4.5h-4.5" />
    </svg>
  )
}

export function IconoLinterna({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M13 3 5.5 13.5H11L10 21l8-11h-5.5L13 3Z" />
    </svg>
  )
}

export function IconoRepetir({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5" />
      <path d="M4 4v4.5h4.5" />
    </svg>
  )
}

export function IconoCheck({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  )
}

export function IconoAdvertencia({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M12 4.2 21 19.5H3z" />
      <path d="M12 10v4.2M12 17.1v.1" />
    </svg>
  )
}

export function IconoNota({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M5 4h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-4.5 4v-4H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" />
      <path d="M8 8.5h8" />
      <path d="M8 12h5" />
    </svg>
  )
}

export function IconoPersona({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.5 20.5c.8-4 3.8-6.3 7.5-6.3s6.7 2.3 7.5 6.3" />
    </svg>
  )
}

export function IconoPercha({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M12 9.5V8.2a2.1 2.1 0 1 0-2.1-2.1" />
      <path d="M12 9.5 3.6 15.8a1.3 1.3 0 0 0 .8 2.4h15.2a1.3 1.3 0 0 0 .8-2.4L12 9.5Z" />
    </svg>
  )
}

export function IconoMano({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <path d="M8 11.5V6a1.5 1.5 0 0 1 3 0v4.5" />
      <path d="M11 10.5V4.5a1.5 1.5 0 0 1 3 0v6" />
      <path d="M14 10.5V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-.6a5 5 0 0 1-4.1-2.1L3.6 14a1.5 1.5 0 0 1 2.4-1.8L8 14.5" />
    </svg>
  )
}

export function IconoCandado({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </svg>
  )
}

export function IconoCandadoAbierto({ size = 20, style }: IconoProps) {
  return (
    <svg width={size} height={size} {...base} style={style} aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 7.5-1.9" />
    </svg>
  )
}
