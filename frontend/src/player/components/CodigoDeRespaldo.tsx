import type { FormEvent } from 'react'
import { duracionLegible } from '../avance/decisiones'
import { IconoLlave } from './PlayerIcons'
import { useTextosDePantallas } from './useTextosDePantallas'

/**
 * El código de respaldo, UNA sola vez para toda la app (escáner de pegatinas y hojas de los retos): una línea discreta
 * «Escribir el código · +1 min» que se despliega en un campo y el botón primario del sistema. Sin caja de alerta, sin
 * amarillo y sin emojis. Las clases `mg-respaldo-*` las usan los scripts de ensayo (sim/): no se renombran.
 * Estilos: saga-lenguaje.css (`.saga-respaldo*`). La lógica (qué se envía, penalización, cierre) es de quien lo monta.
 */
export function CodigoDeRespaldo({
  abierto,
  alAlternar,
  valor,
  alCambiar,
  alEnviar,
  penalizacionMs,
  ocupado = false,
  className = '',
}: {
  abierto: boolean
  alAlternar: () => void
  valor: string
  alCambiar: (valor: string) => void
  alEnviar: () => void
  /** Lo que cuesta en este nodo (ms). */
  penalizacionMs: number
  ocupado?: boolean
  className?: string
}) {
  const tx = useTextosDePantallas().respaldo
  const duracion = duracionLegible(penalizacionMs)
  const alEnviarForm = (evento: FormEvent) => {
    evento.preventDefault()
    alEnviar()
  }
  return (
    <div className={`saga-respaldo ${className}`.trim()} data-abierto={abierto ? '' : undefined}>
      <button type="button" className="saga-respaldo-abrir mg-respaldo-boton saga-toque" aria-expanded={abierto} onClick={alAlternar}>
        <IconoLlave size={16} />
        <span>{abierto ? tx.cerrar : tx.abrir}</span>
        {abierto ? null : <span className="saga-respaldo-coste">{tx.coste(duracion)}</span>}
      </button>
      {abierto ? (
        <>
          <form className="saga-respaldo-form mg-respaldo-form" onSubmit={alEnviarForm}>
            <input
              className="saga-respaldo-campo mg-respaldo-campo"
              type="text"
              value={valor}
              onChange={(evento) => alCambiar(evento.target.value)}
              placeholder={tx.ejemplo}
              // El teclado no «corrige» el código ni lo pone en minúsculas.
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              disabled={ocupado}
            />
            <button type="submit" className="saga-btn-primary saga-respaldo-enviar mg-respaldo-validar" disabled={ocupado || !valor.trim()}>
              {ocupado ? '…' : tx.validar}
            </button>
          </form>
          <p className="saga-respaldo-nota">{tx.nota(duracion)}</p>
        </>
      ) : null}
    </div>
  )
}
