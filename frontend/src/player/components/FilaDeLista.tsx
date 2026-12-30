import type { ButtonHTMLAttributes, ReactNode } from 'react'

/**
 * Una acción de Herramientas: un botón suelto, con su icono, y debajo su explicación.
 * 30/12 (el dueño, con la 6.15.0): en filas finas una debajo de otra quedaba «todo muy apiñado y mucho más lioso»; vuelven los botones separados.
 */
export function FilaDeLista({
  icono,
  titulo,
  detalle,
  valor,
  abierta,
  href,
  ...boton
}: {
  icono?: ReactNode
  titulo: ReactNode
  detalle?: ReactNode
  valor?: ReactNode
  /** Despliega algo debajo. */
  abierta?: boolean
  href?: string
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'className'>) {
  const dentro = (
    <>
      {icono}
      <span className="saga-fila-titulo">
        {titulo}
        {valor ? ` (${valor})` : null}
      </span>
    </>
  )
  // Un enlace de verdad donde se cambia de página (el panel): ver el comentario de Sesión en PlayerHud.
  return (
    <div className="saga-accion">
      {href ? (
        <a href={href} className="saga-fila" data-saga-panel-admin>
          {dentro}
        </a>
      ) : (
        <button {...boton} type="button" className="saga-fila" aria-expanded={abierta}>
          {dentro}
        </button>
      )}
      {detalle ? <span className="saga-fila-detalle">{detalle}</span> : null}
    </div>
  )
}

/** Un ajuste con pocas opciones: su nombre y un botón por opción, el puesto con el color del tema. */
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
      <span className="saga-ajuste-nombre">{nombre}</span>
      <div className="saga-ajuste-opciones" data-tres={opciones.length === 3 ? '' : undefined}>
        {opciones.map(({ id, texto }) => (
          <button key={id ?? ''} type="button" className="saga-fila" aria-pressed={puesta === id} onClick={() => alElegir(id)}>
            {texto}
          </button>
        ))}
      </div>
      {detalle ? <span className="saga-fila-detalle">{detalle}</span> : null}
    </div>
  )
}
