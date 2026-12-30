import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { filaDePestanas, pestana, pestanaActiva } from '../ui/estilos'

/**
 * Una acción de una lista (Herramientas): qué hace, su explicación debajo y a la derecha su dato o la flecha.
 * 28/12 (el dueño: «mejorar todos los diseños para que estén acorde»): eran cajas con borde, cada una con su forma.
 */
export function FilaDeLista({
  titulo,
  detalle,
  valor,
  abierta,
  href,
  ...boton
}: {
  titulo: ReactNode
  detalle?: ReactNode
  valor?: ReactNode
  /** Despliega algo debajo: la flecha mira hacia abajo cuando está abierta. */
  abierta?: boolean
  href?: string
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'className'>) {
  const dentro = (
    <>
      <span className="saga-fila-textos">
        <span className="saga-fila-titulo">{titulo}</span>
        {detalle ? <span className="saga-fila-detalle">{detalle}</span> : null}
      </span>
      {valor ? <span className="saga-fila-detalle">{valor}</span> : null}
      <span className="saga-fila-flecha" data-abierta={abierta ? '' : undefined} aria-hidden="true">
        ›
      </span>
    </>
  )
  // Un enlace de verdad donde se cambia de página (el panel): ver el comentario de Sesión en PlayerHud.
  if (href) {
    return (
      <a href={href} className="saga-fila" data-saga-panel-admin>
        {dentro}
      </a>
    )
  }
  return (
    <button {...boton} type="button" className="saga-fila" aria-expanded={abierta}>
      {dentro}
    </button>
  )
}

/** Un ajuste con pocas opciones: su nombre y las opciones en una línea, la puesta con el subrayado del acento. */
export function AjusteDeLista<T extends string | null>({
  nombre,
  opciones,
  puesta,
  alElegir,
  detalle,
}: {
  nombre: string
  opciones: { id: T; texto: string }[]
  puesta: T
  alElegir: (id: T) => void
  detalle?: ReactNode
}) {
  return (
    <div className="saga-ajuste" role="group" aria-label={nombre}>
      <span className="saga-fila-titulo">{nombre}</span>
      {/* Sin la raya de las pestañas: la de la fila siguiente queda a 10 px y salían dos seguidas. */}
      <div style={{ ...filaDePestanas, borderBottom: 0 }}>
        {opciones.map(({ id, texto }) => (
          <button key={id ?? ''} type="button" aria-pressed={puesta === id} style={puesta === id ? pestanaActiva : pestana} onClick={() => alElegir(id)}>
            {texto}
          </button>
        ))}
      </div>
      {detalle ? <span className="saga-fila-detalle">{detalle}</span> : null}
    </div>
  )
}
