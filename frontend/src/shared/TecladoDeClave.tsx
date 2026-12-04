import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FILAS_DE_LETRAS, NUMEROS_ULTIMA_FILA } from './alfabetoDeClave'

/** Los textos que necesita (los pone la pantalla, en el idioma de la misión). */
export type TextosDelTeclado = {
  tecla: (c: string) => string
  borrar: string
  pegar: string
  movil: string
  teclado: string
  abc: string
}

type Props = {
  textos: TextosDelTeclado
  onLetra: (c: string) => void
  onBorrar: () => void
  /** Borrar mantenido: borra toda la clave. */
  onBorrarTodo: () => void
  onPegar: () => void
  onMovil: () => void
  deshabilitado?: boolean
}

/** Vibración corta si el móvil la tiene (el iPhone no); nunca depende de ella ni lanza. */
function vibrar() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(8)
  } catch {
    // sin vibración
  }
}

const ESPERA_MANTENER_MS = 600

type TeclaProps = {
  nombre: string
  onPulsar: () => void
  /** Pulsación larga (la tecla ya actuó al tocar): una sola vez, a los 600 ms. */
  onMantener?: () => void
  especial?: boolean
  deshabilitado?: boolean
  children: ReactNode
}

/**
 * Una tecla. Responde al DEDO (`pointerdown`), sin esperar al «click» (que en el móvil llega después y, sin
 * `touch-action: manipulation`, con retraso y zoom por doble toque), y no le roba el foco a nada. El «click» con
 * `detail === 0` es el que llega del teclado físico o de un lector de pantalla: ese sí activa la tecla; el del dedo
 * ya la activó con `pointerdown`.
 */
function Tecla({ nombre, onPulsar, onMantener, especial, deshabilitado, children }: TeclaProps) {
  const accion = useRef(onPulsar)
  accion.current = onPulsar
  const mantener = useRef(onMantener)
  mantener.current = onMantener
  const espera = useRef(0)
  const [pulsada, setPulsada] = useState(false)

  const parar = () => {
    window.clearTimeout(espera.current)
    setPulsada(false)
  }
  useEffect(() => parar, [])

  return (
    <button
      type="button"
      className={`puerta-tecla${especial ? ' puerta-tecla-especial' : ''}${pulsada ? ' puerta-tecla-activa' : ''}`}
      aria-label={nombre}
      disabled={deshabilitado}
      onPointerDown={(evento) => {
        if (evento.pointerType === 'mouse' && evento.button !== 0) return
        evento.preventDefault()
        setPulsada(true)
        vibrar()
        accion.current()
        if (mantener.current) {
          window.clearTimeout(espera.current)
          espera.current = window.setTimeout(() => {
            vibrar()
            mantener.current?.()
          }, ESPERA_MANTENER_MS)
        }
      }}
      onPointerUp={parar}
      onPointerCancel={parar}
      onPointerLeave={parar}
      onClick={(evento) => {
        if (evento.detail === 0) accion.current()
      }}
      onContextMenu={(evento) => evento.preventDefault()}
    >
      {children}
    </button>
  )
}

const ICONO_BORRAR = (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z" />
    <path d="M12.5 9.5l5 5M17.5 9.5l-5 5" />
  </svg>
)
const ICONO_PEGAR = (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="4.5" width="14" height="17" rx="2.5" />
    <rect x="8.5" y="2.5" width="7" height="4" rx="1.5" fill="currentColor" />
  </svg>
)

/**
 * El teclado de la app: las teclas del alfabeto de las claves del panel, más Borrar (mantenido, borra todo), Pegar y «ABC»
 * (el teclado del móvil). Teclas de 48 px o más, de 6 en fila. No enfoca ningún campo: no sale el teclado del sistema.
 */
export function TecladoDeClave({ textos, onLetra, onBorrar, onBorrarTodo, onPegar, onMovil, deshabilitado }: Props) {
  return (
    <div className="puerta-teclas" role="group" aria-label={textos.teclado} data-teclado-propio>
      {FILAS_DE_LETRAS.map((fila) =>
        fila.map((c) => (
          <Tecla key={c} nombre={textos.tecla(c)} onPulsar={() => onLetra(c)} deshabilitado={deshabilitado}>
            {c}
          </Tecla>
        ))
      )}
      {NUMEROS_ULTIMA_FILA.map((c) => (
        <Tecla key={c} nombre={textos.tecla(c)} onPulsar={() => onLetra(c)} deshabilitado={deshabilitado}>
          {c}
        </Tecla>
      ))}
      <Tecla nombre={textos.borrar} onPulsar={onBorrar} onMantener={onBorrarTodo} especial deshabilitado={deshabilitado}>
        {ICONO_BORRAR}
      </Tecla>
      <Tecla nombre={textos.pegar} onPulsar={onPegar} especial deshabilitado={deshabilitado}>
        {ICONO_PEGAR}
      </Tecla>
      <Tecla nombre={textos.movil} onPulsar={onMovil} especial deshabilitado={deshabilitado}>
        {textos.abc}
      </Tecla>
    </div>
  )
}
