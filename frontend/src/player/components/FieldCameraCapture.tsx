import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { IconoCamara } from './PlayerIcons'
import { useTextosDePantallas } from './useTextosDePantallas'
import { useCubreElMapa } from '../hooks/useCubreElMapa'
import { codificarConTope, restriccionesDeCamara } from '../utils/calidadDeFoto'
import { reponerTrasTeclado } from '../utils/vistaTrasTeclado'
import { avisarCapturaNativa, avisarPeticionDePermisoPropia, terminarCapturaNativa } from '../utils/permissionPromptGuard'

/**
 * La cámara y el teclado del iPhone (5.49).
 *
 * La capa es su propio contenedor `fixed; inset: 0`, sin `vh` ni la medida del visual viewport ni variables
 * que cambie JavaScript (la raíz de la app tampoco depende de ellas).
 *
 * La NOTA ya no es un campo pegado al disparador: abajo, iOS desplazaba toda la página para enseñarlo sobre el
 * teclado. Ahora «Añadir nota» abre una hoja ARRIBA de la tarjeta (donde el teclado no tapa, así que no hay que
 * desplazar nada) con su propio desplazamiento interno. Todos los cierres pasan por `cerrarNota()`: primero quita
 * el foco (quitar del DOM un campo enfocado no lanza `focusout` en iOS) y luego pide reponer la vista.
 */

type FieldCameraCaptureProps = {
  open: boolean
  busy?: boolean
  onClose: () => void
  onCapture: (imageDataUrl: string, note: string) => Promise<void> | void
}

export function FieldCameraCapture({
  open,
  busy = false,
  onClose,
  onCapture,
}: FieldCameraCaptureProps) {
  // Cámara a pantalla completa: el mapa de detrás no necesita latir.
  useCubreElMapa(open)
  const T = useTextosDePantallas().ui.campo

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [montada, setMontada] = useState(open)
  const [saliendo, setSaliendo] = useState(false)

  useEffect(() => {
    if (open) {
      setMontada(true)
      setSaliendo(false)
      return undefined
    }
    if (!montada) return undefined
    setSaliendo(true)
    // Red de seguridad holgada: quien manda es `onTransitionEnd`. Un
    // temporizador que dure lo mismo que la transicion la corta siempre,
    // porque la transicion arranca un fotograma mas tarde.
    const id = window.setTimeout(() => {
      setMontada(false)
      setSaliendo(false)
    }, 700)
    return () => window.clearTimeout(id)
  }, [open, montada])

  // Al cerrarse (por la X, al guardar o desde fuera): fuera el foco de la nota y la pantalla a su sitio. En iOS el
  // teclado dejaba la página corrida y, al quitar la cámara con el campo enfocado, nadie lo reponía.
  const estabaAbierta = useRef(open)
  useEffect(() => {
    if (estabaAbierta.current && !open) reponerTrasTeclado()
    estabaAbierta.current = open
  }, [open])

  const [error, setError] = useState('')
  const [preview, setPreview] = useState('')
  const [note, setNote] = useState('')
  const [torchSupported, setTorchSupported] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment')
  const [editandoNota, setEditandoNota] = useState(false)
  /** 7/12: la cámara nativa del móvil está abierta (foto a resolución completa): la cámara en vivo se suelta mientras tanto. */
  const [nativa, setNativa] = useState(false)
  const inputNativoRef = useRef<HTMLInputElement | null>(null)
  /** Chrome en Android hace fotos de verdad con `takePhoto`; iPhone y los demás sólo dan un fotograma del vídeo (1-8 Mpx). */
  const hayTakePhoto = typeof window !== 'undefined' && 'ImageCapture' in window
  const notaRef = useRef<HTMLTextAreaElement | null>(null)
  /** La app a la vista. Oculta (otra app, pantalla bloqueada, una llamada a pantalla completa) la cámara se apaga. */
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden)
  /** Cada «Reintentar» o corte de la cámara (otra app la cogió) vuelve a abrirla. */
  const [intento, setIntento] = useState(0)

  // Abrir otra vez la cámara empieza sin la vista previa de la vez anterior (cerrar con la X no la borraba).
  useEffect(() => {
    if (open) setPreview('')
  }, [open])

  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined
    const alCambiar = () => setVisible(!document.hidden)
    alCambiar()
    document.addEventListener('visibilitychange', alCambiar)
    return () => document.removeEventListener('visibilitychange', alCambiar)
  }, [open])

  // La cámara nativa se cerró sin foto (Cancelar): la en vivo vuelve. `cancel` no existe en iOS < 16.4: allí, al volver la
  // app a primer plano sin que haya llegado la foto, se da por cancelada pasado un momento.
  useEffect(() => {
    if (!nativa) return undefined
    const input = inputNativoRef.current
    let reloj = 0
    const cancelar = () => {
      terminarCapturaNativa()
      setNativa(false)
    }
    const alVolver = () => {
      if (document.hidden) return
      window.clearTimeout(reloj)
      reloj = window.setTimeout(cancelar, 2500)
    }
    input?.addEventListener('cancel', cancelar)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      window.clearTimeout(reloj)
      input?.removeEventListener('cancel', cancelar)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [nativa])

  /** Abre la hoja de la nota y enfoca el campo DENTRO del toque: iOS sólo saca el teclado así. */
  function abrirNota() {
    if (busy) return
    flushSync(() => setEditandoNota(true))
    notaRef.current?.focus({ preventScroll: true })
  }

  /** Único cierre de la nota (Hecho, Intro, tocar fuera, X, guardar, cerrar la cámara). */
  function cerrarNota() {
    notaRef.current?.blur()
    setEditandoNota(false)
    reponerTrasTeclado()
  }

  // Si la cámara se cierra desde fuera con la nota abierta, la hoja se va con ella (sin el foco antes).
  useEffect(() => {
    if (!open && editandoNota) {
      notaRef.current?.blur()
      setEditandoNota(false)
    }
  }, [open, editandoNota])

  // Si la cámara desaparece entera (la quita PlayerApp) con la nota enfocada: el foco fuera ANTES de quitar el
  // DOM (efecto de maquetación: corre antes de que React desmonte los nodos), porque después iOS ya no avisa.
  useLayoutEffect(
    () => () => {
      const campo = notaRef.current
      if (campo && document.activeElement === campo) campo.blur()
      if (estabaAbierta.current) reponerTrasTeclado()
    },
    []
  )

  useEffect(() => {
    if (typeof document === 'undefined') return

    if (!document.getElementById('saga-camera-grid-style')) {
      const style = document.createElement('style')
      style.id = 'saga-camera-grid-style'
      style.textContent = `
        .saga-camera-grid {
          position: absolute;
          inset: 0;
          pointer-events: none;
          z-index: 5;
          overflow: hidden;
        }
        .saga-camera-center-target {
          position: absolute;
          top: 50%; left: 50%;
          width: min(85vw, 320px); height: min(50vh, 340px);
          transform: translate(-50%, -50%);
          border: 2px solid rgba(255, 255, 255, 0.85);
          border-radius: 24px;
          box-shadow: 0 0 0 4000px rgba(0, 0, 0, 0.45);
        }
        .saga-camera-corner {
          position: absolute;
          width: 28px;
          height: 28px;
          border: 3px solid rgb(var(--theme-info));
        }
        .saga-camera-corner--tl { top: -2px; left: -2px; border-right: 0; border-bottom: 0; border-top-left-radius: 20px; }
        .saga-camera-corner--tr { top: -2px; right: -2px; border-left: 0; border-bottom: 0; border-top-right-radius: 20px; }
        .saga-camera-corner--bl { bottom: -2px; left: -2px; border-right: 0; border-top: 0; border-bottom-left-radius: 20px; }
        .saga-camera-corner--br { bottom: -2px; right: -2px; border-left: 0; border-top: 0; border-bottom-right-radius: 20px; }
        .saga-camera-hint {
          position: absolute;
          bottom: 12px; left: 0; right: 0;
          text-align: center;
          color: rgba(255, 255, 255, 0.9);
          font-weight: 800;
          font-size: 13px;
          text-shadow: 0 2px 4px rgba(0,0,0,0.8);
          letter-spacing: 0.08em;
        }
        .saga-shutter-btn {
          width: 68px;
          height: 68px;
          border-radius: 50%;
          border: 4px solid #ffffff;
          background: transparent;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: transform 0.15s ease;
          padding: 0;
        }
        .saga-shutter-btn:active {
          transform: scale(0.92);
        }
        .saga-shutter-inner {
          width: 52px;
          height: 52px;
          border-radius: 50%;
          background: linear-gradient(135deg, rgb(var(--theme-info)) 0%, #0284c7 100%);
          box-shadow: 0 0 12px rgba(var(--theme-info), 0.6);
        }
      `
      document.head.appendChild(style)
    }
  }, [])

  /**
   * 06/12: la cámara sólo está encendida mientras hace falta: abierta, sin vista previa y con la app a la vista.
   * Antes seguía grabando con la foto ya hecha (escribiendo la nota, subiendo) y con la app en segundo plano o la
   * pantalla bloqueada: batería y la luz verde encendida. Al volver se abre otra vez sola.
   */
  const encendida = open && !preview && visible && !nativa
  useEffect(() => {
    if (!encendida) return undefined
    let cancelled = false

    async function startCamera() {
      setError('')
      setTorchSupported(false)
      setTorchOn(false)

      if (!navigator.mediaDevices?.getUserMedia) {
        setError(T.noDisponible)
        return
      }

      try {
        // El aviso de permiso del sistema (en iPhone, una vez por sesión) quita el foco: no es una salida de la app.
        avisarPeticionDePermisoPropia()
        let stream: MediaStream
        try {
          // Trasera y lo más grande que dé el móvil (hasta 4K): ver utils/calidadDeFoto.
          stream = await navigator.mediaDevices.getUserMedia(restriccionesDeCamara(facingMode))
        } catch (fallo) {
          // Una cámara que no cumple el tamaño pedido: la que haya. El permiso denegado NO se reintenta.
          const nombre = (fallo as { name?: string })?.name
          if (nombre !== 'OverconstrainedError' && nombre !== 'NotFoundError') throw fallo
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facingMode } } })
        }

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        streamRef.current = stream

        const track = stream.getVideoTracks()[0]
        if (track) {
          // Cortada por el sistema (otra app o una videollamada la coge): se vuelve a abrir. `stop()` no lo dispara.
          track.onended = () => {
            if (!cancelled && !document.hidden) setIntento((n) => n + 1)
          }
        }
        if (track && 'getCapabilities' in track) {
          try {
            const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] }
            if (caps?.torch) setTorchSupported(true)
            // Enfoque continuo donde se puede pedir (Chrome en Android); el iPhone ya enfoca solo.
            if (caps?.focusMode?.includes('continuous')) {
              void track
                .applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
                .catch(() => undefined)
            }
          } catch {
            // Sin capacidades: ni linterna ni enfoque, y la foto sale igual.
          }
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => undefined)
        }
      } catch (fallo) {
        if (cancelled) return
        const nombre = (fallo as { name?: string })?.name
        setError(
          nombre === 'NotAllowedError' || nombre === 'SecurityError'
            ? T.sinPermiso
            : nombre === 'NotReadableError' || nombre === 'AbortError'
              ? T.ocupada
              : T.noSeAbre
        )
      }
    }

    void startCamera()

    return () => {
      cancelled = true
      const stream = streamRef.current
      stream?.getVideoTracks().forEach((track) => {
        track.onended = null
      })
      stream?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      // En iOS el vídeo retiene la cámara (y su luz verde) mientras conserve el stream, aunque las pistas estén paradas.
      const video = videoRef.current
      if (video) {
        try {
          video.pause()
        } catch {
          /* nada */
        }
        video.srcObject = null
      }
    }
  }, [encendida, facingMode, intento])

  /**
   * "La camara se abre y se cierra muy brusco".
   *
   * Era `if (!open) return null`: el mismo fallo, por cuarta vez en este
   * repositorio. Cerrar no es una animacion, es un borrado: el panel mas
   * grande de la pantalla desaparecia de un fotograma al siguiente. Y al
   * abrir, la tarjeta SI tenia entrada, pero el fondo oscuro y desenfocado
   * -que es lo que ocupa toda la pantalla- se plantaba de golpe.
   *
   * Mismo patron que SwipeableSheet y FieldPrepPanel: se queda montada
   * mientras sale, el fondo entra y sale con ella, y quien decide cuando
   * desmontar es `onTransitionEnd`, no un cronometro corriendo una carrera
   * contra la transicion.
   */
  if (!montada) return null

  /**
   * Dibuja el original en un canvas a la resolución del sensor (hasta 4608 px y 15,5 Mpx) y lo codifica a JPEG 0,92
   * (bajando calidad sólo si se pasa del tope del servidor). El reencode quita el EXIF: ubicación y modelo del móvil no
   * viajan, y la orientación queda aplicada a los píxeles.
   */
  function codificarFoto(fuente: CanvasImageSource, ancho: number, alto: number): string | null {
    return codificarConTope(ancho, alto, (w, h, calidad) => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) return ''
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(fuente, 0, 0, w, h)
      return canvas.toDataURL('image/jpeg', calidad)
    }).dataUrl || null
  }

  /** La foto que hizo la cámara nativa (resolución completa; el navegador ya la pasó a JPEG y la orientó al decodificarla). */
  async function fotoDeArchivo(archivo: Blob): Promise<string | null> {
    const direccion = URL.createObjectURL(archivo)
    try {
      const imagen = new Image()
      imagen.src = direccion
      await imagen.decode()
      return codificarFoto(imagen, imagen.naturalWidth, imagen.naturalHeight)
    } catch {
      return null
    } finally {
      URL.revokeObjectURL(direccion)
    }
  }

  /** «Máxima calidad»: la cámara del móvil en su pantalla propia. El toque abre el selector dentro del mismo gesto. */
  function abrirCamaraNativa() {
    if (busy) return
    avisarCapturaNativa()
    flushSync(() => setNativa(true))
    inputNativoRef.current?.click()
  }

  async function alHacerFotoNativa(archivo: File | undefined) {
    terminarCapturaNativa()
    if (!archivo) {
      setNativa(false)
      return
    }
    const foto = await fotoDeArchivo(archivo)
    setNativa(false)
    if (foto) setPreview(foto)
    else setError(T.noSePrepara)
  }

  /** Foto de verdad a resolución completa del sensor, si el navegador la ofrece. */
  async function tomarFotoCompleta(): Promise<string | null> {
    const track = streamRef.current?.getVideoTracks()[0]
    const Captura = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => { takePhoto: () => Promise<Blob> } })
      .ImageCapture
    if (!track || !Captura || track.readyState !== 'live') return null
    try {
      const blob = await new Captura(track).takePhoto()
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
      try {
        return codificarFoto(bitmap, bitmap.width, bitmap.height)
      } finally {
        bitmap.close()
      }
    } catch {
      return null
    }
  }

  async function captureFrame() {
    const video = videoRef.current
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setError(T.noLista)
      return
    }

    // Primero la foto completa (ImageCapture); si no hay, el fotograma del vídeo.
    const completa = await tomarFotoCompleta()
    if (completa) {
      setPreview(completa)
      return
    }
    const fotograma = codificarFoto(video, video.videoWidth, video.videoHeight)
    if (!fotograma) {
      setError(T.noSePrepara)
      return
    }
    setPreview(fotograma)
  }

  async function submitPhoto() {
    if (!preview || busy) return
    cerrarNota()
    await onCapture(preview, note.trim())
    setPreview('')
    setNote('')
    cerrar()
  }

  function cerrar() {
    cerrarNota()
    onClose()
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track) return
    const nextState = !torchOn
    try {
      await track.applyConstraints({ advanced: [{ torch: nextState } as any] })
      // 15/11: lo que dice la cámara, no lo que se pidió (si no lo sabe, se fía de que se aplicó).
      const real = (track.getSettings() as { torch?: boolean }).torch
      setTorchOn(typeof real === 'boolean' ? real : nextState)
    } catch {
      // No se pudo (cámara sin flash, permiso...): el botón sigue como estaba, no marca «ON» sin luz.
    }
  }

  return (
    <div
      data-saga-anim="camara-capa"
      style={{
        ...overlay,
        opacity: saliendo ? 0 : 1,
        animation: saliendo
          ? 'none'
          : 'sagaCapaEntra var(--saga-motion-entra) var(--saga-motion-curva)',
      }}
      onTransitionEnd={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.propertyName !== 'opacity') return
        if (!saliendo) return
        setMontada(false)
        setSaliendo(false)
      }}
    >
      <section
        data-saga-anim="camara-tarjeta"
        style={{
          ...sheet,
          transform: saliendo ? 'translateY(14px) scale(.97)' : 'translateY(0) scale(1)',
          opacity: saliendo ? 0 : 1,
          transition: saliendo
            ? 'transform var(--saga-motion-sale) var(--saga-curva-sale), opacity var(--saga-motion-sale) var(--saga-curva-sale)'
            : undefined,
          animation: saliendo ? 'none' : sheet.animation,
        }}
        aria-label={T.camara}
      >
        {editandoNota ? (
          <div
            data-saga-nota-hoja=""
            style={notaVelo}
            onPointerDown={(event) => {
              // Tocar fuera de la hoja la cierra (y quita el teclado).
              if (event.target === event.currentTarget) cerrarNota()
            }}
          >
            <div style={notaHoja} role="dialog" aria-label={T.notaFoto}>
              <div style={notaCabecera}>
                <strong style={{ fontSize: 15 }}>{T.notaFoto}</strong>
                <button
                  type="button"
                  style={notaHecho}
                  // Sin esto el toque quita el foco ANTES del clic y el botón se mueve bajo el dedo.
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={cerrarNota}
                >
                  {T.hecho}
                </button>
              </div>
              <textarea
                ref={notaRef}
                value={note}
                maxLength={180}
                rows={3}
                onChange={(event) => setNote(event.target.value)}
                onKeyDown={(event) => {
                  // «Hecho»/Intro del teclado: fuera teclado y la pantalla a su sitio.
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    cerrarNota()
                  }
                }}
                // La barra del teclado de iOS («Hecho» de arriba) sólo quita el foco: también cierra la hoja.
                onBlur={cerrarNota}
                enterKeyHint="done"
                placeholder={T.notaPlaceholder}
                style={noteInput}
                disabled={busy}
              />
            </div>
          </div>
        ) : null}
        {/* Header bar */}
        <div style={header}>
          <strong style={headerTitle}>
            <IconoCamara size={18} /> {T.titulo}
          </strong>
          <button type="button" style={closeBtnStyle} onClick={cerrar} disabled={busy} aria-label={T.cerrar}>
            ✕
          </button>
        </div>

        {/* Viewfinder frame (large height) */}
        <div style={cameraFrame}>
          {!preview ? (
            <div style={topControlsGroup}>
              <div style={{ display: 'flex', gap: 8 }}>
              {torchSupported ? (
                <button
                  type="button"
                  style={{
                    ...pillControlBtn,
                    background: torchOn ? '#facc15' : 'rgba(var(--theme-ink), .70)',
                    color: torchOn ? '#000' : '#fff',
                    border: torchOn ? '1px solid #facc15' : '1px solid rgba(255,255,255,.25)'
                  }}
                  onClick={() => void toggleTorch()}
                  aria-label={T.linterna}
                >
                  {torchOn ? '🔦 FLASH ON' : '🔦 FLASH OFF'}
                </button>
              ) : null}
              {!hayTakePhoto && facingMode === 'environment' ? (
                <button type="button" style={pillControlBtn} onClick={abrirCamaraNativa} disabled={busy} aria-label={T.altaCalidad}>
                  📷 {T.altaCalidad}
                </button>
              ) : null}
              </div>

              <button
                type="button"
                style={pillControlBtn}
                onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
                aria-label={T.cambiarCamara}
              >
                🔄 {facingMode === 'environment' ? T.trasera : T.frontal}
              </button>
            </div>
          ) : null}

          {/* El vídeo no se desmonta con la vista previa encima: al «Repetir» se quedaba negro (un <video> nuevo sin stream). */}
          <video ref={videoRef} style={video} autoPlay muted playsInline />
          <input
            ref={inputNativoRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(event) => {
              const archivo = event.target.files?.[0]
              event.target.value = ''
              void alHacerFotoNativa(archivo)
            }}
          />
          {preview ? <img src={preview} alt={T.vistaPrevia} style={previewImage} /> : null}

          {error ? (
            <div style={errorBox} role="alert">
              <span>{error}</span>
              {error !== T.noDisponible ? (
                <button type="button" style={reintentarBtn} onClick={() => setIntento((n) => n + 1)}>
                  {T.reintentar}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Bottom controls / Note */}
        <div style={controlsBottomContainer}>
          <button
            type="button"
            data-saga-nota-boton=""
            style={note ? notaBotonConTexto : notaBoton}
            onClick={abrirNota}
            disabled={busy}
            aria-label={note ? T.editarNota(note) : T.anadirNota}
          >
            <span aria-hidden="true">📝</span>
            <span style={notaBotonTexto}>{note || T.anadirNota}</span>
          </button>

          <div style={shutterContainer}>
            {preview ? (
              <div style={previewActionsGroup}>
                <button
                  type="button"
                  style={secondaryBtnStyle}
                  onClick={() => setPreview('')}
                  disabled={busy}
                >
                  {T.repetir}
                </button>
                <button
                  type="button"
                  style={primaryBtnStyle}
                  onClick={() => void submitPhoto()}
                  disabled={busy}
                >
                  {busy ? T.subiendo : T.guardarEnMapa}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="saga-shutter-btn"
                onClick={() => void captureFrame()}
                disabled={busy || Boolean(error)}
                aria-label={T.disparar}
                title={T.disparar}
              >
                <div className="saga-shutter-inner" />
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

const overlay: CSSProperties = {
  // Ocupa justo la ventana: `fixed; inset: 0`. Nada de vh aquí.
  position: 'fixed',
  inset: 0,
  zIndex: 7500,
  display: 'grid',
  placeItems: 'center',
  padding:
    'max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left))',
  boxSizing: 'border-box',
  overscrollBehavior: 'contain',
  // Fondo difuminado, como el prologo y "antes de salir".
  // 24/11: sin desenfoque (costaba cada fotograma sobre el mapa): velo plano del tema, algo más tupido.
  background: 'rgba(var(--theme-ink-deep), .9)',
  transition: 'opacity var(--saga-motion-sale) var(--saga-curva-sale)',
}

// Tarjeta solida del diseño "B", como el resto: era el ultimo panel grande
// que seguia con el cristal viejo -degradado, borde y desenfoque-.
const sheet: CSSProperties = {
  position: 'relative',
  width: 'min(100%, 420px)',
  // Todo el alto del área visible (menos el margen), nunca más: el disparador queda siempre a la vista.
  height: '100%',
  maxHeight: 760,
  minHeight: 0,
  boxSizing: 'border-box',
  margin: '0 auto',
  padding: 16,
  borderRadius: 18,
  border: 0,
  background: 'var(--theme-card)',
  boxShadow: 'var(--theme-card-shadow)',
  animation: 'sagaPanelEntra var(--saga-motion-entra) var(--saga-motion-curva)',
  color: '#fff',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
}

const header: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '0 4px',
}

const headerTitle: CSSProperties = {
  fontSize: 17,
  fontWeight: 900,
  letterSpacing: '-0.02em',
  color: '#f8fafc',
}

const closeBtnStyle: CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 'var(--theme-radius-pill)',
  border: '1px solid rgba(255,255,255,.20)',
  background: 'rgba(255,255,255,.10)',
  color: '#f8fafc',
  fontWeight: 700,
  fontSize: 16,
  display: 'grid',
  placeItems: 'center',
  cursor: 'pointer',
}

const cameraFrame: CSSProperties = {
  position: 'relative',
  flex: 1,
  width: '100%',
  minHeight: 160,
  borderRadius: 14,
  background: 'var(--theme-card-inset)',
  border: 0,
  overflow: 'hidden',
}

const topControlsGroup: CSSProperties = {
  position: 'absolute',
  top: 12,
  left: 12,
  right: 12,
  zIndex: 10,
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 8,
}

const pillControlBtn: CSSProperties = {
  minHeight: 44,
  padding: '0 14px',
  borderRadius: 10,
  border: 0,
  background: 'var(--theme-card)',
  color: '#fff',
  fontWeight: 800,
  fontSize: 12,
  boxShadow: '0 4px 12px rgba(0,0,0,.45)',
}

const video: CSSProperties = {
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  display: 'block',
}

const previewImage: CSSProperties = {
  ...video,
  position: 'absolute',
  inset: 0,
}

const errorBox: CSSProperties = {
  position: 'absolute',
  left: 12,
  right: 12,
  bottom: 12,
  padding: 12,
  borderRadius: 'var(--theme-radius-card)',
  background: 'rgba(127,29,29,.90)',
  color: '#fee2e2',
  fontSize: 13,
  fontWeight: 800,
  textAlign: 'center',
  display: 'grid',
  gap: 10,
  justifyItems: 'center',
}

const reintentarBtn: CSSProperties = {
  minHeight: 44,
  padding: '0 18px',
  borderRadius: 'var(--theme-radius-pill)',
  border: 0,
  background: 'var(--theme-card)',
  color: 'inherit',
  fontWeight: 900,
  fontSize: 14,
  cursor: 'pointer',
}

const controlsBottomContainer: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  alignItems: 'center',
  width: '100%',
}

const noteInput: CSSProperties = {
  width: '100%',
  minHeight: 72,
  maxHeight: 140,
  resize: 'none',
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid rgba(255, 255, 255, 0.18)',
  background: 'rgba(var(--theme-ink), 0.45)',
  color: '#fff',
  padding: '10px 14px',
  // 16 px: con menos, iOS amplía la página al enfocar.
  fontSize: 16,
  lineHeight: 1.35,
  fontFamily: 'inherit',
  outline: 'none',
  boxSizing: 'border-box',
}

const notaBoton: CSSProperties = {
  width: '100%',
  minHeight: 44,
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '0 14px',
  borderRadius: 'var(--theme-radius-card)',
  border: '1px dashed rgba(255, 255, 255, 0.28)',
  background: 'rgba(var(--theme-ink), 0.35)',
  color: 'rgba(255,255,255,.82)',
  fontSize: 14,
  fontWeight: 800,
  textAlign: 'left',
  cursor: 'pointer',
  boxSizing: 'border-box',
}

const notaBotonConTexto: CSSProperties = {
  ...notaBoton,
  border: '1px solid rgba(255, 255, 255, 0.18)',
  color: '#fff',
  fontWeight: 600,
}

const notaBotonTexto: CSSProperties = {
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

/** Velo de la hoja de la nota: cubre la tarjeta; la hoja va ARRIBA, lejos del teclado. */
const notaVelo: CSSProperties = {
  position: 'absolute',
  inset: 0,
  zIndex: 20,
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'flex-start',
  padding: 12,
  borderRadius: 18,
  background: 'rgba(var(--theme-ink-deep), .62)',
  overflow: 'hidden',
  overscrollBehavior: 'contain',
}

const notaHoja: CSSProperties = {
  display: 'grid',
  gap: 10,
  padding: 14,
  borderRadius: 16,
  background: 'var(--theme-card)',
  boxShadow: 'var(--theme-card-shadow)',
  maxHeight: '100%',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  boxSizing: 'border-box',
  animation: 'sagaPanelEntra var(--saga-motion-entra) var(--saga-motion-curva)',
}

const notaCabecera: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  color: '#f8fafc',
}

const notaHecho: CSSProperties = {
  minHeight: 44,
  padding: '0 16px',
  borderRadius: 'var(--theme-radius-pill)',
  border: 0,
  background: 'rgb(var(--theme-info))',
  color: '#fff',
  fontWeight: 900,
  fontSize: 14,
  cursor: 'pointer',
}

const shutterContainer: CSSProperties = {
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  width: '100%',
  minHeight: 68,
}

const previewActionsGroup: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 12,
  width: '100%',
}

const primaryBtnStyle: CSSProperties = {
  minHeight: 46,
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid rgba(var(--theme-info-soft), .35)',
  background: 'linear-gradient(135deg, rgb(var(--theme-info)) 0%, #2563eb 100%)',
  color: '#fff',
  fontSize: 14,
  fontWeight: 950,
  cursor: 'pointer',
}

const secondaryBtnStyle: CSSProperties = {
  minHeight: 46,
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid rgba(255,255,255,.15)',
  background: 'rgba(255,255,255,.10)',
  color: '#e2e8f0',
  fontSize: 14,
  fontWeight: 950,
  cursor: 'pointer',
}
