import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'

const CARA_DADO = '#f4f4f8' // no-tema: el dado es el juego
const PUNTO_DADO = '#141a28' // no-tema

// Piezas comunes de los juegos de grupo ligeros (4/12): la carta secreta («mantén pulsado para ver»), el muñeco de
// gestos y los estilos de la hoja (los mismos de la Cerradura: tema `--mg-*`).

export const MAGENTA = '#d946ef' // no-tema: el color de los nodos de minijuego
const TINTA = '#141a28' // no-tema: sobre el magenta, igual en los tres temas

/**
 * La carta secreta: lo escondido se ve MIENTRAS se mantiene pulsado y se esconde al soltar, al salir del dedo o al
 * cambiar de pantalla. Así el vecino no lo lee de reojo ni se queda en la pantalla del móvil sobre la mesa.
 */
export function CartaSecreta({
  children,
  alto = 112,
  ayuda,
  oculto,
}: {
  children: ReactNode
  alto?: number
  ayuda: string
  oculto: string
}) {
  const [visto, setVisto] = useState(false)
  useEffect(() => {
    const esconder = () => setVisto(false)
    document.addEventListener('visibilitychange', esconder)
    window.addEventListener('blur', esconder)
    return () => {
      document.removeEventListener('visibilitychange', esconder)
      window.removeEventListener('blur', esconder)
    }
  }, [])
  return (
    <button
      type="button"
      className="saga-toque"
      data-carta-secreta={visto ? 'visible' : 'oculta'}
      aria-label={visto ? ayuda : oculto}
      style={{
        ...carta,
        minHeight: alto,
        borderColor: visto ? MAGENTA : 'var(--mg-border)',
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId)
        setVisto(true)
      }}
      onPointerUp={() => setVisto(false)}
      onPointerCancel={() => setVisto(false)}
      onPointerLeave={() => setVisto(false)}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') setVisto(true)
      }}
      onKeyUp={() => setVisto(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {visto ? (
        children
      ) : (
        <span style={{ display: 'grid', gap: 4, justifyItems: 'center' }}>
          <b style={{ fontSize: 28, letterSpacing: 6 }}>• • •</b>
          <small style={{ fontSize: 12 }}>{ayuda}</small>
        </span>
      )}
    </button>
  )
}

const carta: CSSProperties = {
  display: 'grid',
  placeItems: 'center',
  width: '100%',
  padding: '12px 10px',
  borderRadius: 18,
  border: '3px solid',
  background: 'var(--mg-cell)',
  color: 'var(--mg-text)',
  fontSize: 13,
  fontWeight: 800,
  cursor: 'pointer',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  WebkitTouchCallout: 'none',
  touchAction: 'none',
}

export const NOMBRES_DE_GESTO = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const

/** Brazo: ángulo desde «abajo» (0°) pasando por «en cruz» (90°) hasta «arriba» (180°). */
const brazo = (lado: -1 | 1, grados: number) => {
  const a = (grados * Math.PI) / 180
  return `M30 24 L${(30 + lado * Math.sin(a) * 19).toFixed(1)} ${(24 + Math.cos(a) * 19).toFixed(1)}`
}

const POSES: string[] = [
  `${brazo(-1, 150)} ${brazo(1, 150)}`, // A: los dos arriba
  `${brazo(-1, 90)} ${brazo(1, 90)}`, // B: en cruz
  `${brazo(-1, 150)} ${brazo(1, 20)}`, // C: izquierdo arriba (como lo ve quien mira)
  `${brazo(-1, 20)} ${brazo(1, 150)}`, // D: derecho arriba
  `${brazo(-1, 90)} ${brazo(1, 20)}`, // E: izquierdo en cruz
  `${brazo(-1, 20)} ${brazo(1, 90)}`, // F: derecho en cruz
  'M30 24 L17 22 L25 9 M30 24 L43 22 L35 9', // G: manos a la cabeza
  'M30 24 L41 40 M30 24 L19 40', // H: brazos cruzados en el pecho
]

/**
 * Un gesto como lo ve QUIEN MIRA. Quien señala lo ve en espejo (`espejo`): copia la figura como delante de un cristal.
 */
export function Gesto({
  n,
  ancho = 54,
  espejo = false,
  color = 'currentColor',
}: {
  n: number
  ancho?: number
  espejo?: boolean
  color?: string
}) {
  return (
    <svg
      viewBox="0 0 60 80"
      width={ancho}
      height={(ancho * 80) / 60}
      role="img"
      aria-label={`Gesto ${NOMBRES_DE_GESTO[n]}`}
      style={espejo ? { transform: 'scaleX(-1)' } : undefined}
    >
      <g stroke={color} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <circle cx="30" cy="12" r="7" />
        <path d="M30 19 L30 48 M30 48 L22 70 M30 48 L38 70" />
        <path d={POSES[n % 8]} />
      </g>
    </svg>
  )
}

/** Un dado con sus puntos (1-6). */
export function Dado({
  v,
  lado = 52,
  apagado = false,
}: {
  v: number
  lado?: number
  apagado?: boolean
}) {
  const puntos: Record<number, [number, number][]> = {
    1: [[2, 2]],
    2: [
      [1, 1],
      [3, 3],
    ],
    3: [
      [1, 1],
      [2, 2],
      [3, 3],
    ],
    4: [
      [1, 1],
      [3, 1],
      [1, 3],
      [3, 3],
    ],
    5: [
      [1, 1],
      [3, 1],
      [2, 2],
      [1, 3],
      [3, 3],
    ],
    6: [
      [1, 1],
      [3, 1],
      [1, 2],
      [3, 2],
      [1, 3],
      [3, 3],
    ],
  }
  return (
    <svg
      viewBox="0 0 40 40"
      width={lado}
      height={lado}
      role="img"
      aria-label={`Dado ${v}`}
      style={{ opacity: apagado ? 0.35 : 1 }}
    >
      <rect x="2" y="2" width="36" height="36" rx="8" fill={CARA_DADO} />
      {(puntos[v] ?? []).map(([i, j]) => (
        <circle key={`${i}${j}`} cx={i * 10} cy={j * 10} r="3.4" fill={PUNTO_DADO} />
      ))}
    </svg>
  )
}

export const pantalla: CSSProperties = {
  display: 'grid',
  gap: 12,
  padding: '4px 2px 8px',
  color: 'var(--mg-text)',
}
export const titulo: CSSProperties = {
  margin: 0,
  fontSize: 22,
  fontWeight: 900,
  letterSpacing: '-0.02em',
}
export const detalle: CSSProperties = {
  margin: 0,
  fontSize: 13,
  color: 'var(--mg-text-2)',
  lineHeight: 1.4,
}
export const centro: CSSProperties = { display: 'grid', placeItems: 'center' }
export const chip: CSSProperties = {
  padding: '4px 10px',
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 800,
  color: 'var(--mg-text)',
}
export const chipPaso: CSSProperties = {
  ...chip,
  justifySelf: 'start',
  background: 'var(--mg-cell)',
  color: 'var(--mg-text-2)',
}
export const botonPrincipal: CSSProperties = {
  minHeight: 52,
  borderRadius: 'var(--saga-radio-control)',
  border: 'none',
  background: 'var(--theme-primary)',
  color: 'var(--mg-on-primary)',
  fontSize: 16,
  fontWeight: 900,
  cursor: 'pointer',
}
/** «Empezar» a la vista aunque las reglas no quepan: se queda pegado al borde de abajo de la hoja. */
export const botonDeInicio: CSSProperties = { ...botonPrincipal, position: 'sticky', bottom: 8, zIndex: 1, boxShadow: '0 12px 0 10px var(--saga-pizarra-b)' }
export const botonSecundario: CSSProperties = {
  ...botonPrincipal,
  background: 'var(--mg-cell)',
  color: 'var(--mg-text)',
}
export const caja: CSSProperties = {
  display: 'grid',
  gap: 4,
  padding: 12,
  borderRadius: 14,
  background: 'var(--mg-cell)',
}
export const premio: CSSProperties = {
  textAlign: 'center',
  fontSize: 17,
  fontWeight: 900,
  color: 'var(--mg-warn)',
}
export const enlace: CSSProperties = {
  border: 'none',
  background: 'transparent',
  color: 'var(--mg-text-2)',
  fontSize: 12,
  fontWeight: 800,
  textDecoration: 'underline',
  cursor: 'pointer',
  minHeight: 44,
  padding: 0,
}

export type AvisoDeRonda = { bien: boolean; texto: string } | null

export function Cabecera({
  grupo,
  sinRed,
  paso,
  aviso,
}: {
  grupo: string
  sinRed: string
  paso?: string
  /** 29/12: cómo acabó la ronda anterior. Se pasaba a la siguiente sin decir si había salido bien. */
  aviso?: AvisoDeRonda
}) {
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <span style={{ ...chip, background: MAGENTA, color: TINTA }}>{grupo}</span>
      <span style={{ ...chip, background: 'var(--mg-good-fondo)', color: 'var(--mg-good)' }}>
        {sinRed}
      </span>
      {paso ? <span style={chipPaso}>{paso}</span> : null}
      {aviso ? (
        <b role="status" style={{ flexBasis: '100%', fontSize: 15, color: aviso.bien ? 'var(--mg-good)' : 'var(--mg-warn)' }}>
          {aviso.texto}
        </b>
      ) : null}
    </div>
  )
}

/** 6/12: el tiempo fijo del nodo, dicho en la pantalla (el mismo para todos: no hace falta correr). */
export function textoTiempoFijo(gl: boolean, segundos?: number): string {
  const min = Math.max(1, Math.round((segundos ?? 180) / 60))
  return gl
    ? `Este nodo conta ${min} min para todos, xoguedes o que xoguedes: non hai que correr.`
    : `Este nodo cuenta ${min} min para todos, juguéis lo que juguéis: no hay que correr.`
}

/**
 * Marcar a quien falta (o se quedó sin móvil): su parte desaparece. 6/12: en los juegos nuevos se puede marcar en
 * cualquier momento, no sólo antes de empezar.
 */
export function Ausentes({
  grupo,
  user,
  ausentes,
  texto,
  onCambio,
}: {
  grupo: { id: string; nombre: string }[]
  user: string
  ausentes: string[]
  texto: string
  onCambio: (ausentes: string[]) => void
}) {
  const otros = grupo.filter((m) => m.id !== user)
  if (!otros.length) return null
  return (
    <div style={caja}>
      <small style={detalle}>{texto}</small>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {otros.map((m) => {
          const falta = ausentes.includes(m.id)
          return (
            <button
              key={m.id}
              type="button"
              className="saga-toque"
              aria-pressed={falta}
              style={{
                ...botonSecundario,
                minHeight: 44,
                padding: '0 12px',
                fontSize: 13,
                opacity: falta ? 1 : 0.7,
                outline: falta ? '2px solid var(--mg-bad)' : 'none',
                textDecoration: falta ? 'line-through' : 'none',
              }}
              onClick={() => onCambio(falta ? ausentes.filter((a) => a !== m.id) : [...ausentes, m.id])}
            >
              {m.nombre}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Teclado de cifras para los códigos (grande: se usa de pie, al aire libre). */
export function Teclado({
  valor,
  largo,
  onCambio,
  borrar,
}: {
  valor: string
  largo: number
  onCambio: (valor: string) => void
  borrar: string
}) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ ...caja, textAlign: 'center', fontSize: 28, fontWeight: 900, letterSpacing: 6, minHeight: 44 }}>
        {valor.padEnd(largo, '·')}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d) => (
          <button
            key={d}
            type="button"
            className="saga-toque"
            style={{ ...botonSecundario, minHeight: 48, fontSize: 20 }}
            disabled={valor.length >= largo}
            onClick={() => onCambio(valor + String(d))}
          >
            {d}
          </button>
        ))}
      </div>
      <button type="button" style={enlace} onClick={() => onCambio(valor.slice(0, -1))} disabled={!valor}>
        {borrar}
      </button>
    </div>
  )
}
