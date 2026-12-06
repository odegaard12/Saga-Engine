import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { renderMarkdown } from '../utils/formatMarkdown'
import { usePresencia } from '../ui/movimiento'
import { useCubreElMapa } from '../hooks/useCubreElMapa'
import { useAtrasCierra } from '../hooks/useAtrasCierra'
import { useTextosDePantallas } from './useTextosDePantallas'

interface StoryModalProps {
  title: string
  subtitle?: string
  body: string
  buttonText: string
  onClose: () => void
  /**
   * 21/11: la historia REABIERTA desde el mapa se puede cerrar sin pulsar «Empezar la ruta»: con su ×, tocando fuera,
   * con Escape o con Atrás, y siempre saliendo con su fundido. Es la etiqueta de la ×; sin ella, sólo el botón.
   */
  cerrarTexto?: string
}

/**
 * Tarjeta flotante sobre el fondo difuminado -diseno "B", aprobado.
 *
 * Antes: pantalla completa solida, sin tarjeta. Ahora la historia vive en su
 * propia tarjeta de color plano, con el mapa detras desenfocado: sigue
 * tapando lo de debajo -que es lo que hay que hacer con un momento de
 * historia- pero se ve que hay un juego esperando detras.
 *
 * Mismo lenguaje exacto que "antes de salir", la mochila y las herramientas:
 * `--theme-card` de fondo, esquina 18, sombra del tema, kicker en naranja,
 * titulo grande y boton solido con texto oscuro.
 */
export function StoryModal({ title, subtitle, body, buttonText, onClose, cerrarTexto }: StoryModalProps) {
  // Mientras está en pantalla (se monta sólo cuando toca) tapa el mapa entero.
  useCubreElMapa(true)
  const historia = useTextosDePantallas().ui.mapaBotones.historia

  /**
   * Entra y SALE con el mismo movimiento que el resto de paneles.
   *
   * El padre la monta y la desmonta (`{showPrologue && <StoryModal/>}`), o sea
   * que al pulsar el boton desaparecia de golpe. Ahora el boton solo pide
   * cerrar: la tarjeta se va con su transicion y `onClose` se llama cuando el
   * navegador avisa de que termino, que es cuando el padre la puede quitar.
   */
  const [cerrando, setCerrando] = useState(false)
  const presencia = usePresencia(!cerrando)
  // UNA sola vez: `onClose` del padre cambia de identidad en cada render, y en
  // el punto de control «registrar el paso» no puede enviarse dos veces.
  const avisadoRef = useRef(false)
  useEffect(() => {
    if (!cerrando || presencia.montada || avisadoRef.current) return
    avisadoRef.current = true
    onClose()
  }, [cerrando, presencia.montada, onClose])

  const cerrable = Boolean(cerrarTexto)
  useAtrasCierra(cerrable && !cerrando, () => setCerrando(true))
  useEffect(() => {
    if (!cerrable) return undefined
    const alTecla = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') setCerrando(true)
    }
    window.addEventListener('keydown', alTecla)
    return () => window.removeEventListener('keydown', alTecla)
  }, [cerrable])

  if (!presencia.montada) return null

  return (
    <div
      className="saga-mov-capa"
      data-saga-anim="historia-fondo"
      data-estado={presencia.estado}
      data-animando={presencia.animando ? 'true' : 'false'}
      onTransitionEnd={presencia.alTerminar}
      onClick={cerrable ? (evento) => evento.target === evento.currentTarget && setCerrando(true) : undefined}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)',
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)',
        // Fondo difuminado, no un velo fino: el prologo tapa lo de debajo
        // -ya paso una vez que se viera otro panel a traves-, pero se
        // adivina el mapa.
        // 24/11: sin desenfoque (costaba cada fotograma sobre el mapa): velo plano del tema, algo más tupido.
        background: 'rgba(var(--theme-ink-deep), .9)',
        color: '#fff',
      }}
    >
      <div
        className="saga-mov-tarjeta"
        data-saga-anim="historia-tarjeta"
        data-estado={presencia.estado}
        data-animando={presencia.animando ? 'true' : 'false'}
        style={{
          width: '100%',
          maxWidth: 460,
          maxHeight: '100%',
          background: 'var(--theme-card)',
          borderRadius: 18,
          boxShadow: 'var(--theme-card-shadow)',
          padding: '22px 19px 19px',
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          position: 'relative',
        }}
      >
        {cerrable ? (
          <button
            type="button"
            aria-label={cerrarTexto}
            className="saga-toque saga-toque-cierre"
            disabled={cerrando}
            onClick={() => setCerrando(true)}
            style={botonCerrar}
          >
            ×
          </button>
        ) : null}
        <div
          style={{
            fontSize: 9.5,
            letterSpacing: '.18em',
            color: 'var(--theme-primary)',
            fontWeight: 900,
            textTransform: 'uppercase',
          }}
        >
          {subtitle || historia}
        </div>

        <h1
          style={{
            margin: '6px 0 14px',
            paddingRight: cerrable ? 44 : 0,
            fontSize: 'clamp(21px, 5.6vw, 26px)',
            lineHeight: 1.08,
            fontWeight: 900,
            letterSpacing: '-0.025em',
            color: 'var(--theme-text)',
          }}
        >
          {title}
        </h1>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            fontSize: 13.5,
            color: 'var(--s-texto-2)',
            lineHeight: 1.6,
            marginBottom: 18,
          }}
        >
          {renderMarkdown(body)}
        </div>

        <button
          type="button"
          disabled={cerrando}
          onClick={() => setCerrando(true)}
          style={{
            width: '100%',
            minHeight: 48,
            padding: '0 16px',
            background: 'var(--theme-primary)',
            color: 'var(--theme-on-primary)',
            border: 0,
            borderRadius: 11,
            fontSize: 13,
            fontWeight: 900,
            letterSpacing: '.02em',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {buttonText}
        </button>
      </div>
    </div>
  )
}

/** La × de las hojas (PlayerHud): cuadrado de esquina suave, 44 px de toque, color del tema. */
const botonCerrar: CSSProperties = {
  position: 'absolute',
  top: 10,
  right: 10,
  width: 44,
  height: 44,
  display: 'grid',
  placeItems: 'center',
  borderRadius: 10,
  // 05/12: el mismo azul noche que las demás cruces (clasificación, ficha, tienda, hoja del nodo): ésta era gris.
  border: '1px solid var(--saga-pizarra-borde)',
  background: 'var(--saga-pizarra-noche)',
  color: '#ffffff',
  fontSize: 17,
  fontWeight: 900,
  cursor: 'pointer',
}
