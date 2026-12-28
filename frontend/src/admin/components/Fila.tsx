import { useLayoutEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import '../styles/admin-filas.css'

/**
 * 28/12: las piezas de todos los apartados del panel. Una fila por cosa, separadas por una línea: nombre y nota a la
 * izquierda, dato a la derecha; lo largo sólo al abrirla. Sin cajas, sin chips y con un único botón verde por pantalla.
 */
export type TonoDeFila = 'bien' | 'aviso' | 'error'

type FilaProps = {
  titulo: ReactNode
  nota?: ReactNode
  /** El dato de la derecha, en palabras («Apagado», «Nodo 3 de 10»). */
  valor?: ReactNode
  tono?: TonoDeFila
  /** Con hijos, la fila se abre y los enseña. */
  children?: ReactNode
  abierta?: boolean
  /** No monta los hijos hasta la primera vez que se abre (listas largas). */
  perezosa?: boolean
  /** Sin hijos: toda la fila es un botón (abre otra pantalla). */
  onPulsar?: () => void
  deshabilitada?: boolean
  /** Sin hijos ni `onPulsar`: lo que se puede hacer desde la propia fila, a la derecha. */
  accion?: ReactNode
  /** Imagen o icono antes del nombre. */
  delante?: ReactNode
  seccion?: string
  etiqueta?: string
}

export function Fila({ titulo, nota, valor, tono, children, abierta, perezosa, onPulsar, deshabilitada, accion, delante, seccion, etiqueta }: FilaProps) {
  const [vista, setVista] = useState(Boolean(abierta))
  const contenido = (
    <>
      {delante}
      <span className="fl-texto">
        <span className="fl-titulo">{titulo}</span>
        {nota ? <span className="fl-nota">{nota}</span> : null}
      </span>
      {valor || valor === 0 ? (
        <span className="fl-valor" data-tono={tono}>
          {valor}
        </span>
      ) : null}
    </>
  )
  if (children !== undefined)
    return (
      <details className="fl-fila" data-seccion={seccion} open={abierta} onToggle={(e) => e.currentTarget.open && setVista(true)}>
        <summary className="fl-linea" aria-label={etiqueta}>
          {contenido}
          <span className="fl-flecha" aria-hidden="true" />
        </summary>
        <div className="fl-cuerpo">{perezosa && !vista ? null : children}</div>
      </details>
    )
  if (onPulsar)
    return (
      <button type="button" className="fl-fila fl-linea" data-seccion={seccion} aria-label={etiqueta} disabled={deshabilitada} onClick={onPulsar}>
        {contenido}
        <span className="fl-flecha" aria-hidden="true" />
      </button>
    )
  return (
    <div className="fl-fila fl-linea" data-seccion={seccion} aria-label={etiqueta} role={etiqueta ? 'group' : undefined}>
      {contenido}
      {accion}
    </div>
  )
}

/** Rótulo pequeño y gris que separa un grupo de filas. */
export function Grupo({ children, dato }: { children: ReactNode; dato?: ReactNode }) {
  return (
    <h3 className="fl-grupo">
      <span>{children}</span>
      {dato ? <span>{dato}</span> : null}
    </h3>
  )
}

/** El recuento del apartado («6 jugadores»), junto a su nombre en la cabecera del panel. */
export function Cuenta({ children }: { children: ReactNode }) {
  const [hueco, setHueco] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setHueco(document.getElementById('fl-cuenta')), [])
  return hueco ? createPortal(children, hueco) : null
}

/** Opciones en palabras, la elegida subrayada. Vale de pestañas y de selector corto. */
export function Opciones<T extends string | number>({
  etiqueta,
  opciones,
  valor,
  onCambiar,
}: {
  etiqueta: string
  opciones: ReadonlyArray<readonly [T, string]>
  valor: T
  onCambiar: (valor: T) => void
}) {
  return (
    <div className="fl-opciones" role="group" aria-label={etiqueta}>
      {opciones.map(([id, texto]) => (
        <button key={id} type="button" aria-pressed={valor === id} onClick={() => onCambiar(id)}>
          {texto}
        </button>
      ))}
    </div>
  )
}

export function Buscador({ valor, onCambiar, texto, etiqueta }: { valor: string; onCambiar: (v: string) => void; texto: string; etiqueta: string }) {
  return (
    <div className="fl-buscador" role="search">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="6" />
        <path d="M20 20l-4.500-4.500" />
      </svg>
      <input type="search" value={valor} placeholder={texto} aria-label={etiqueta} onChange={(e) => onCambiar(e.target.value)} />
    </div>
  )
}
