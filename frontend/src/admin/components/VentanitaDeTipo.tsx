import { TIPOS_DE_NODO_NUEVO } from '../lib/nodoPorCrear'
import type { TipoDeNodoNuevo } from '../lib/tipoDeNodo'
import { Fila } from './Fila'
import { IconoAdmin } from './IconosAdmin'

type Props = {
  titulo: string
  /** Abierta pulsando el mapa: sale junto a ese sitio, con el pico que lo señala. Sin punto, en el centro. */
  punto?: { clientX: number; clientY: number }
  onElegir: (tipo: TipoDeNodoNuevo) => void
  onCancelar: () => void
}

/** «¿Qué va aquí?»: los cuatro tipos de nodo, y tocar uno ya lo crea (o le cambia el tipo al que está abierto). */
export default function VentanitaDeTipo({ titulo, punto, onElegir, onCancelar }: Props) {
  return (
    <>
      <button type="button" className="saga-map-create-scrim" tabIndex={-1} aria-label="Cancelar" onClick={onCancelar} />
      <section
        className={`fl-panel saga-map-create-mini${punto ? (punto.clientY < 320 ? ' con-pico is-debajo' : ' con-pico') : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        style={punto && { left: punto.clientX, top: punto.clientY }}
      >
        <header>
          <strong>{titulo}</strong>
          {/* El foco entra en la ventanita y no roba nada: con Intro se cancela, nunca se crea sin querer. */}
          <button type="button" className="fl-accion" autoFocus onClick={onCancelar}>
            Cancelar
          </button>
        </header>
        {TIPOS_DE_NODO_NUEVO.map((t) => (
          <Fila key={t.id} delante={<IconoAdmin id={t.icono} />} titulo={t.titulo} nota={t.nota} onPulsar={() => onElegir(t.id)} />
        ))}
      </section>
    </>
  )
}
