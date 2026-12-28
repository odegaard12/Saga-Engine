import { useEffect, type ReactNode } from 'react'
import '../styles/admin-filas.css'

/**
 * Ventana de aviso del panel de administración.
 *
 * Los avisos de «cambios sin guardar» usaban las clases `saga-modal-overlay` y
 * `saga-modal`, que no existen en ninguna hoja de estilos: la ventana salía como
 * un bloque más al final de la página, fuera de la pantalla. 28/12: con el diseño de filas (`.fl-ventana`).
 */
export type AdminModalAction = {
  label: string
  onClick: () => void
  tone?: 'primary' | 'danger' | 'ghost'
  disabled?: boolean
}

type AdminModalProps = {
  title: string
  children: ReactNode
  actions: AdminModalAction[]
  /** Si se pasa, Escape cierra la ventana. */
  onClose?: () => void
}

export default function AdminModal({ title, children, actions, onClose }: AdminModalProps) {
  useEffect(() => {
    if (!onClose) return undefined
    const alPulsar = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [onClose])

  return (
    <div className="fl-velo" role="presentation">
      <div className="fl-panel fl-ventana" role="alertdialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <div>{children}</div>
        <div className="fl-acciones">
          {actions.map((accion) => (
            <button
              key={accion.label}
              type="button"
              disabled={accion.disabled}
              className={accion.tone === 'primary' ? 'fl-guardar' : accion.tone === 'danger' ? 'fl-accion peligro' : 'fl-accion'}
              onClick={accion.onClick}
            >
              {accion.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
