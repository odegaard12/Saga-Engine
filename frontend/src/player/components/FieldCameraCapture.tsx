import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { IconoCamara, IconoCerrar, IconoCheck, IconoGirarCamara, IconoLinterna, IconoNota, IconoRepetir } from './PlayerIcons'
import { useTextosDePantallas } from './useTextosDePantallas'
import { useCubreElMapa } from '../hooks/useCubreElMapa'
import { borrarBorrador, guardarFotoBorrador, guardarNotaBorrador, leerBorrador } from '../offline/borradorDeFoto'
import { ajustesDeFotoCompleta, codificarConTope, puntoDeEnfoque, restriccionesDeCamara } from '../utils/calidadDeFoto'
import { CORTES_SEGUIDOS_MAXIMOS, cortesTrasCorte, falloDeCamara, plataformaDe, type FalloDeCamara } from '../utils/fallosDeCamara'
import { reponerTrasTeclado } from '../utils/vistaTrasTeclado'
import { avisarCapturaNativa, avisarPeticionDePermisoPropia, terminarCapturaNativa } from '../utils/permissionPromptGuard'
import './FieldCameraCapture.css'

/**
 * La cámara de campo: visor con barra inferior (13/12, «opción B» aprobada en maqueta).
 *
 * Tres pantallas: el VISOR (vídeo a pantalla completa y, abajo, una barra pizarra con la miniatura de la última foto,
 * el obturador y el cambio de cámara), la PREVISUALIZACIÓN (la foto, la nota como campo bajo ella y Repetir / Usar foto)
 * y las PANTALLAS PIZARRA de fallo (permiso, sin cámara, ocupada, cortada...: una frase y un botón).
 *
 * La capa es su propio contenedor `fixed; inset: 0`, sin `vh` ni la medida del visual viewport ni variables que cambie
 * JavaScript (la raíz de la app tampoco depende de ellas).
 *
 * La NOTA no es un campo pegado a la barra: abajo, iOS desplazaba toda la página para enseñarlo sobre el teclado. El
 * «campo» de la previsualización es un botón que abre una hoja ARRIBA (donde el teclado no tapa, así que no hay que
 * desplazar nada) con su propio desplazamiento interno. Todos los cierres pasan por `cerrarNota()`: primero quita el
 * foco (quitar del DOM un campo enfocado no lanza `focusout` en iOS) y luego pide reponer la vista.
 *
 * Que no falle: doble toque en el obturador o en Usar foto (un solo disparo/envío), cámara cortada (se reabre sola; a
 * los 3 cortes seguidos se para y lo dice), memoria baja (la foto se prepara a media resolución antes de rendirse),
 * envío caído (la foto se queda y se puede reintentar) y app cerrada con la foto sin enviar (borrador en el móvil, ver
 * offline/borradorDeFoto.ts).
 */

type FieldCameraCaptureProps = {
  open: boolean
  busy?: boolean
  onClose: () => void
  onCapture: (imageDataUrl: string, note: string) => Promise<void> | void
  /** El jugador: con él se guarda el borrador de la foto sin enviar. Sin él no hay borrador. */
  usuario?: string
  /** Miniatura de la última foto de campo del jugador (la barra del visor la enseña). */
  ultimaFotoUrl?: string
  /** Toque en esa miniatura: ver la foto. */
  onVerUltima?: () => void
}

type FalloMostrado = FalloDeCamara | 'noDisponible' | 'cortada' | ''

export function FieldCameraCapture({
  open,
  busy = false,
  onClose,
  onCapture,
  usuario,
  ultimaFotoUrl,
  onVerUltima,
}: FieldCameraCaptureProps) {
  // Cámara a pantalla completa: el mapa de detrás no necesita latir.
  useCubreElMapa(open)
  const T = useTextosDePantallas().ui.campo

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const seccionRef = useRef<HTMLElement | null>(null)
  const obturadorRef = useRef<HTMLButtonElement | null>(null)
  const usarRef = useRef<HTMLButtonElement | null>(null)
  const permitirRef = useRef<HTMLButtonElement | null>(null)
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

  // El foco vuelve a donde estaba (el botón que abrió la cámara) al cerrarse.
  const focoPrevioRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (open) {
      focoPrevioRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      return
    }
    const previo = focoPrevioRef.current
    focoPrevioRef.current = null
    if (previo && document.contains(previo)) previo.focus({ preventScroll: true })
  }, [open])

  const [fallo, setFallo] = useState<FalloMostrado>('')
  /** Avisos puntuales (no se pudo preparar la foto, el envío falló): no paran la cámara. */
  const [aviso, setAviso] = useState('')
  const [preview, setPreview] = useState('')
  const [note, setNote] = useState('')
  /** La vista previa viene del borrador del móvil (la foto de una vez anterior que no llegó a enviarse). */
  const [recuperada, setRecuperada] = useState(false)
  const [torchSupported, setTorchSupported] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment')
  const [editandoNota, setEditandoNota] = useState(false)
  /** El vídeo ya da imágenes (con el permiso resuelto). */
  const [listo, setListo] = useState(false)
  /** Lleva más de 0,7 s esperando a la cámara: sale el aviso del permiso (antes sería un parpadeo en cada apertura). */
  const [esperaLarga, setEsperaLarga] = useState(false)
  const [capturando, setCapturando] = useState(false)
  const [miniaturaRota, setMiniaturaRota] = useState(false)
  /** 7/12: la cámara nativa del móvil está abierta (foto a resolución completa): la cámara en vivo se suelta mientras tanto. */
  const [nativa, setNativa] = useState(false)
  const inputNativoRef = useRef<HTMLInputElement | null>(null)
  /** La foto de la cámara nativa ya llegó y se está preparando: el aviso de «cancelada» no debe devolver el visor en vivo. */
  const nativaConFotoRef = useRef(false)
  /** Fotograma del vídeo congelado al disparar: se ve ya, sin pasar por el visor en vivo, hasta que sale la foto. */
  const [congelado, setCongelado] = useState('')
  /** Chrome en Android hace fotos de verdad con `takePhoto`; iPhone y los demás sólo dan un fotograma del vídeo (1-8 Mpx). */
  const hayTakePhoto = typeof window !== 'undefined' && 'ImageCapture' in window
  /** Toque para enfocar: dónde se tocó (en el visor) para dibujar el aro; se quita solo. */
  const [aroDeEnfoque, setAroDeEnfoque] = useState<{ x: number; y: number; n: number } | null>(null)
  const relojDelAro = useRef(0)
  const relojDelEnfoque = useRef(0)
  const notaRef = useRef<HTMLTextAreaElement | null>(null)
  /** Un solo disparo y un solo envío aunque el jugador toque dos veces (el estado tarda un fotograma en llegar). */
  const capturandoRef = useRef(false)
  const enviandoRef = useRef(false)
  const cortesRef = useRef(0)
  /** La app a la vista. Oculta (otra app, pantalla bloqueada, una llamada a pantalla completa) la cámara se apaga. */
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden)
  /** Cada «Reintentar» o corte de la cámara (otra app la cogió) vuelve a abrirla. */
  const [intento, setIntento] = useState(0)

  // Abrir otra vez la cámara empieza sin la vista previa de la vez anterior (cerrar con la X no la borraba)...
  useEffect(() => {
    if (open) {
      setPreview('')
      setRecuperada(false)
      setAviso('')
      setMiniaturaRota(false)
    }
  }, [open])

  // ...salvo la foto que quedó sin enviar: está en el borrador del móvil y vuelve con su nota.
  const borradorRef = useRef('')
  useEffect(() => {
    if (!open || !usuario) return undefined
    let vivo = true
    leerBorrador(usuario)
      .then((borrador) => {
        // Si mientras tanto ya hizo otra foto, la nueva manda.
        if (!vivo || !borrador || ultimoRef.current.preview) return
        borradorRef.current = borrador.foto
        setPreview((actual) => actual || borrador.foto)
        setNote((actual) => actual || borrador.nota)
        setRecuperada(true)
      })
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [open, usuario])

  // La foto hecha se guarda en cuanto existe; la nota, poco después de teclearla (y al irse la app, abajo).
  useEffect(() => {
    if (!open || !preview || !usuario || preview === borradorRef.current) return
    void guardarFotoBorrador(usuario, preview, note).catch(() => undefined)
    borradorRef.current = preview
  }, [open, preview, usuario])
  useEffect(() => {
    if (!open || !preview || !usuario) return undefined
    const id = window.setTimeout(() => void guardarNotaBorrador(usuario, note).catch(() => undefined), 600)
    return () => window.clearTimeout(id)
  }, [open, preview, note, usuario])

  const ultimoRef = useRef({ preview, note, usuario })
  ultimoRef.current = { preview, note, usuario }

  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined
    const alCambiar = () => {
      setVisible(!document.hidden)
      // Se va a segundo plano (o a cerrar la app): la nota que se estaba tecleando también se guarda.
      const { preview: foto, note: nota, usuario: quien } = ultimoRef.current
      if (document.hidden && foto && quien) void guardarNotaBorrador(quien, nota).catch(() => undefined)
    }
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
      // 11/12: la foto ya llegó y se está preparando (12 Mpx tardan): no es una cancelación. Antes volvía el visor en vivo
      // un instante y sólo después salía la foto.
      if (nativaConFotoRef.current) return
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

  /**
   * 06/12: la cámara sólo está encendida mientras hace falta: abierta, sin vista previa y con la app a la vista.
   * Antes seguía grabando con la foto ya hecha (escribiendo la nota, subiendo) y con la app en segundo plano o la
   * pantalla bloqueada: batería y la luz verde encendida. Al volver se abre otra vez sola.
   */
  const encendida = open && !preview && visible && !nativa
  useEffect(() => {
    if (!encendida) return undefined
    let cancelled = false
    const inicio = Date.now()
    const relojEspera = window.setTimeout(() => setEsperaLarga(true), 700)

    async function startCamera() {
      setFallo('')
      setListo(false)
      setEsperaLarga(false)
      setTorchSupported(false)
      setTorchOn(false)

      if (!navigator.mediaDevices?.getUserMedia) {
        window.clearTimeout(relojEspera)
        setFallo('noDisponible')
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
          // Si se corta una y otra vez nada más abrir, se para y se dice (un bucle de reaperturas no arregla nada).
          track.onended = () => {
            if (cancelled || document.hidden) return
            cortesRef.current = cortesTrasCorte(cortesRef.current, Date.now() - inicio)
            if (cortesRef.current >= CORTES_SEGUIDOS_MAXIMOS) {
              setListo(false)
              setFallo('cortada')
              return
            }
            setIntento((n) => n + 1)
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
        if (cancelled) return
        window.clearTimeout(relojEspera)
        setEsperaLarga(false)
        setListo(true)
      } catch (fallo) {
        if (cancelled) return
        window.clearTimeout(relojEspera)
        const nombre = (fallo as { name?: string })?.name
        setFallo(falloDeCamara(nombre))
      }
    }

    void startCamera()

    return () => {
      cancelled = true
      window.clearTimeout(relojEspera)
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

  // El foco, a donde toca: el botón del permiso si falla, «Usar foto» con la foto hecha, el obturador con el visor listo.
  useEffect(() => {
    if (!open || editandoNota) return undefined
    const destino = fallo ? permitirRef.current : preview ? usarRef.current : listo ? obturadorRef.current : null
    if (!destino || document.activeElement === destino) return undefined
    const id = window.requestAnimationFrame(() => destino.focus({ preventScroll: true }))
    return () => window.cancelAnimationFrame(id)
  }, [open, fallo, preview, listo])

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
   *
   * Memoria baja: si el canvas grande no sale (iOS lo niega o lanza), se repite a la mitad de lado, que casi siempre
   * cabe, antes de rendirse. El canvas se encoge a 0 al acabar: Safari no suelta su memoria hasta entonces.
   */
  function codificarFoto(fuente: CanvasImageSource, ancho: number, alto: number): string | null {
    const dibujar = (w: number, h: number, calidad: number): string => {
      const canvas = document.createElement('canvas')
      try {
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) return ''
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(fuente, 0, 0, w, h)
        return canvas.toDataURL('image/jpeg', calidad)
      } catch {
        return ''
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    }
    const entera = codificarConTope(ancho, alto, dibujar).dataUrl
    if (entera.startsWith('data:image/jpeg')) return entera
    const mitad = codificarConTope(Math.max(1, Math.round(ancho / 2)), Math.max(1, Math.round(alto / 2)), dibujar).dataUrl
    return mitad.startsWith('data:image/jpeg') ? mitad : null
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
    nativaConFotoRef.current = true
    let foto: string | null = null
    try {
      foto = await fotoDeArchivo(archivo)
    } finally {
      nativaConFotoRef.current = false
    }
    setNativa(false)
    if (foto) setPreview(foto)
    else setAviso(T.noSePrepara)
  }

  /** Foto de verdad a resolución completa del sensor, si el navegador la ofrece. */
  async function tomarFotoCompleta(): Promise<string | null> {
    const track = streamRef.current?.getVideoTracks()[0]
    const Captura = (
      window as unknown as {
        ImageCapture?: new (t: MediaStreamTrack) => {
          takePhoto: (ajustes?: { imageWidth: number; imageHeight: number }) => Promise<Blob>
          getPhotoCapabilities?: () => Promise<{ imageWidth?: { max?: number }; imageHeight?: { max?: number } }>
        }
      }
    ).ImageCapture
    if (!track || !Captura || track.readyState !== 'live') return null
    try {
      const captura = new Captura(track)
      // 10/12: a la mayor resolución del sensor (sin pedirla, Chrome da bastante menos). Si no la acepta: takePhoto() a secas.
      const ajustes = ajustesDeFotoCompleta(await captura.getPhotoCapabilities?.().catch(() => null))
      const blob = await (ajustes ? captura.takePhoto(ajustes).catch(() => captura.takePhoto()) : captura.takePhoto())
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

  /** Copia ligera del fotograma que se ve ahora (1280 px, JPEG 0,7): sale al instante y no es la foto que se guarda. */
  function fotogramaRapido(video: HTMLVideoElement): string {
    try {
      const k = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight))
      const lienzo = document.createElement('canvas')
      lienzo.width = Math.max(1, Math.round(video.videoWidth * k))
      lienzo.height = Math.max(1, Math.round(video.videoHeight * k))
      lienzo.getContext('2d')?.drawImage(video, 0, 0, lienzo.width, lienzo.height)
      const url = lienzo.toDataURL('image/jpeg', 0.7)
      lienzo.width = 0
      lienzo.height = 0
      return url
    } catch {
      return ''
    }
  }

  async function captureFrame() {
    if (capturandoRef.current || busy) return
    capturandoRef.current = true
    setCapturando(true)
    setAviso('')
    let hayFoto = false
    try {
      const video = videoRef.current
      if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
        setAviso(T.noLista)
        return
      }
      // 11/12: se congela el fotograma EN EL DISPARO. La foto buena tarda (takePhoto + canvas de 12 Mpx) y, al ponerla, la
      // cámara en vivo se apaga: sin esto se veía el visor (a veces negro) y sólo después la foto.
      setCongelado(fotogramaRapido(video))

      // Primero la foto completa (ImageCapture); si no hay, el fotograma del vídeo.
      const completa = await tomarFotoCompleta()
      if (completa) {
        hayFoto = true
        setPreview(completa)
        return
      }
      const fotograma = codificarFoto(video, video.videoWidth, video.videoHeight)
      if (!fotograma) {
        setAviso(T.noSePrepara)
        return
      }
      hayFoto = true
      setPreview(fotograma)
    } finally {
      capturandoRef.current = false
      setCapturando(false)
      // Sin foto (fallo): vuelve el visor. Con foto, el fotograma congelado se quita cuando ya se ve la foto (onLoad).
      if (!hayFoto) setCongelado('')
    }
  }

  async function submitPhoto() {
    if (!preview || busy) return
    cerrarNota()
    if (enviandoRef.current) return
    enviandoRef.current = true
    setAviso('')
    try {
      await onCapture(preview, note.trim())
    } catch {
      // Red caída u otro fallo al enviar: la foto y la nota siguen aquí (y en el borrador) para reintentar.
      setAviso(T.envioFallido)
      return
    } finally {
      enviandoRef.current = false
    }
    if (usuario) void borrarBorrador(usuario)
    borradorRef.current = ''
    setPreview('')
    setNote('')
    setRecuperada(false)
    cerrar()
  }

  /** «Repetir»: la foto se descarta (también del borrador) y vuelve el visor; la nota se conserva. */
  function repetir() {
    if (busy) return
    if (usuario) void borrarBorrador(usuario)
    borradorRef.current = ''
    setPreview('')
    setRecuperada(false)
    setAviso('')
  }

  function cerrar() {
    cerrarNota()
    onClose()
  }

  function reintentar() {
    cortesRef.current = 0
    setIntento((n) => n + 1)
  }

  /**
   * Toque en el visor = enfocar ahí (Chrome en Android: enfoque de un disparo en ese punto y, pasados 3 s, vuelve al
   * continuo). El iPhone enfoca solo y no deja pedirlo: allí el toque sólo dibuja el aro y no cambia nada.
   */
  async function enfocarEn(evento: ReactPointerEvent<HTMLVideoElement>) {
    const v = videoRef.current
    const track = streamRef.current?.getVideoTracks()[0]
    if (!v || !track || preview || v.videoWidth <= 0) return
    const caja = v.getBoundingClientRect()
    const x = evento.clientX - caja.left
    const y = evento.clientY - caja.top
    setAroDeEnfoque({ x, y, n: Date.now() })
    window.clearTimeout(relojDelAro.current)
    relojDelAro.current = window.setTimeout(() => setAroDeEnfoque(null), 900)
    try {
      const caps = track.getCapabilities() as MediaTrackCapabilities & { focusMode?: string[]; pointsOfInterest?: unknown }
      if (!caps.focusMode?.includes('single-shot') || !('pointsOfInterest' in caps)) return
      const punto = puntoDeEnfoque(x, y, caja.width, caja.height, v.videoWidth, v.videoHeight)
      await track.applyConstraints({
        advanced: [{ pointsOfInterest: [punto], focusMode: 'single-shot' } as MediaTrackConstraintSet],
      })
      window.clearTimeout(relojDelEnfoque.current)
      relojDelEnfoque.current = window.setTimeout(() => {
        if (!caps.focusMode?.includes('continuous') || track.readyState !== 'live') return
        void track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => undefined)
      }, 3000)
    } catch {
      // Sin enfoque a pedido: la cámara sigue con el suyo.
    }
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

  /** Escape cierra; Tab no se sale de la cámara (es un diálogo a pantalla completa). */
  function alTeclear(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      if (editandoNota) cerrarNota()
      else if (!busy) cerrar()
      return
    }
    if (event.key !== 'Tab') return
    const dentro = Array.from(
      seccionRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), textarea:not([disabled])') ?? []
    ).filter((el) => el.getClientRects().length > 0)
    if (!dentro.length) return
    const primero = dentro[0]
    const ultimo = dentro[dentro.length - 1]
    if (event.shiftKey && document.activeElement === primero) {
      event.preventDefault()
      ultimo.focus()
    } else if (!event.shiftKey && document.activeElement === ultimo) {
      event.preventDefault()
      primero.focus()
    }
  }

  const plataforma = plataformaDe(navigator.userAgent, navigator.maxTouchPoints)
  const esperando = esperaLarga && !listo && !fallo && !preview && !nativa
  const hayPantalla = Boolean(fallo) || esperando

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
        ref={seccionRef}
        className="saga-cam"
        data-modo={preview ? 'previa' : 'visor'}
        style={{
          transform: saliendo ? 'translateY(14px) scale(.97)' : 'translateY(0) scale(1)',
          opacity: saliendo ? 0 : 1,
          transition: saliendo
            ? 'transform var(--saga-motion-sale) var(--saga-curva-sale), opacity var(--saga-motion-sale) var(--saga-curva-sale)'
            : undefined,
          animation: saliendo ? 'none' : 'sagaPanelEntra var(--saga-motion-entra) var(--saga-motion-curva)',
        }}
        role="dialog"
        aria-modal="true"
        aria-label={T.camara}
        onKeyDown={alTeclear}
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

        {/* Fila de arriba: cerrar, título y extras del visor */}
        <div className="saga-cam__arriba">
          <button type="button" className="saga-cam__redondo" onClick={cerrar} disabled={busy} aria-label={T.cerrar}>
            <IconoCerrar size={22} />
          </button>
          {fallo ? null : (
            <p className="saga-cam__pildora">
              {preview ? null : <IconoCamara size={18} />}
              {preview ? (recuperada ? T.fotoRecuperada : T.fotoHecha) : T.titulo}
            </p>
          )}
          {!preview && !hayPantalla ? (
            <div className="saga-cam__extras">
              {torchSupported ? (
                <button
                  type="button"
                  className="saga-cam__redondo"
                  onClick={() => void toggleTorch()}
                  aria-label={T.linterna}
                  aria-pressed={torchOn}
                >
                  <IconoLinterna size={22} />
                </button>
              ) : null}
              {!hayTakePhoto && facingMode === 'environment' ? (
                <button type="button" className="saga-cam__pildora-boton" onClick={abrirCamaraNativa} disabled={busy} aria-label={T.altaCalidad}>
                  <IconoCamara size={20} />
                  <span>{T.altaCalidad}</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* El visor: el vídeo, la foto hecha encima y, si hace falta, la pantalla pizarra de fallo */}
        <div className="saga-cam__visor">
          {/* El vídeo no se desmonta con la vista previa encima: al «Repetir» se quedaba negro (un <video> nuevo sin stream). */}
          <video ref={videoRef} style={video} autoPlay muted playsInline onPointerUp={(evento) => void enfocarEn(evento)} />
          {aroDeEnfoque && !preview ? (
            <span key={aroDeEnfoque.n} className="saga-cam__enfoque" style={{ left: aroDeEnfoque.x, top: aroDeEnfoque.y }} aria-hidden="true" />
          ) : null}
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
          {congelado ? <img src={congelado} alt="" aria-hidden="true" style={congeladoImage} /> : null}
          {preview ? (
            <img src={preview} alt={T.vistaPrevia} style={previewImage} onLoad={() => setCongelado('')} onError={() => setCongelado('')} />
          ) : null}

          {fallo === 'sinPermiso' ? (
            <PantallaDeCamara
              frase={T.permisoFrase}
              boton={T.permitirCamara}
              alPulsar={reintentar}
              botonRef={permitirRef}
              ayuda={
                <>
                  <p>{T.sinPermiso}</p>
                  {plataforma !== 'android' ? <p>{T.ayudaIos}</p> : null}
                  {plataforma !== 'ios' ? <p>{T.ayudaAndroid}</p> : null}
                </>
              }
            />
          ) : fallo === 'noDisponible' ? (
            <PantallaDeCamara frase={T.noDisponible} />
          ) : fallo ? (
            <PantallaDeCamara
              frase={fallo === 'ocupada' ? T.ocupada : fallo === 'sinCamara' ? T.sinCamara : fallo === 'cortada' ? T.cortada : T.noSeAbre}
              boton={T.reintentar}
              alPulsar={reintentar}
              botonRef={permitirRef}
            />
          ) : esperando ? (
            <PantallaDeCamara frase={T.permisoFrase} espera />
          ) : null}
        </div>

        {/* Barra inferior: los mandos del visor o, con la foto hecha, la nota y Repetir / Usar foto */}
        {hayPantalla ? null : (
          <div className="saga-cam__barra">
            {aviso ? (
              <p className="saga-cam__aviso" role="alert">
                {aviso}
              </p>
            ) : null}
            {preview ? (
              <>
                <button
                  type="button"
                  data-saga-nota-boton=""
                  className="saga-cam__nota"
                  data-vacia={note ? undefined : ''}
                  onClick={abrirNota}
                  disabled={busy}
                  aria-label={note ? T.editarNota(note) : T.anadirNota}
                >
                  <IconoNota size={22} />
                  <span className="saga-cam__nota-texto">{note || T.anadirNota}</span>
                </button>
                <div className="saga-cam__acciones">
                  <button type="button" className="saga-cam__accion" onClick={repetir} disabled={busy}>
                    <IconoRepetir size={22} />
                    {T.repetir}
                  </button>
                  <button
                    type="button"
                    ref={usarRef}
                    className="saga-cam__accion saga-cam__accion--principal"
                    onClick={() => void submitPhoto()}
                    disabled={busy}
                  >
                    <IconoCheck size={22} />
                    {busy ? T.subiendo : T.usarFoto}
                  </button>
                </div>
              </>
            ) : (
              <div className="saga-cam__mandos">
                {ultimaFotoUrl && onVerUltima && !miniaturaRota ? (
                  <button type="button" className="saga-cam__miniatura" onClick={onVerUltima} disabled={busy} aria-label={T.ultimaFoto}>
                    <img src={ultimaFotoUrl} alt="" decoding="async" onError={() => setMiniaturaRota(true)} />
                  </button>
                ) : (
                  <span className="saga-cam__miniatura saga-cam__miniatura--vacia" aria-hidden="true">
                    <IconoCamara size={22} />
                  </span>
                )}
                <button
                  type="button"
                  ref={obturadorRef}
                  className="saga-cam__obturador"
                  onClick={() => void captureFrame()}
                  disabled={busy || !listo || capturando}
                  aria-label={T.disparar}
                  title={T.disparar}
                >
                  <span />
                </button>
                <button
                  type="button"
                  className="saga-cam__girar"
                  onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
                  disabled={busy}
                  aria-label={`${T.cambiarCamara}: ${facingMode === 'environment' ? T.trasera : T.frontal}`}
                >
                  <IconoGirarCamara size={26} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Lo que oye VoiceOver al pasar a la previsualización (el botón con foco ya dice el resto). */}
        <p className="saga-cam__sr" role="status" aria-live="polite">
          {preview ? (recuperada ? T.fotoRecuperada : T.fotoHecha) : ''}
        </p>
      </section>
    </div>
  )
}

/** Pantalla pizarra de fallo o de espera: un icono, una frase y, si hay algo que hacer, un único botón. */
function PantallaDeCamara({
  frase,
  boton,
  alPulsar,
  botonRef,
  ayuda,
  espera = false,
}: {
  frase: string
  boton?: string
  alPulsar?: () => void
  botonRef?: Ref<HTMLButtonElement>
  ayuda?: ReactNode
  espera?: boolean
}) {
  return (
    <div className={espera ? 'saga-cam__pantalla saga-cam__pantalla--espera' : 'saga-cam__pantalla'} role={espera ? 'status' : 'alert'}>
      <span className="saga-cam__icono" aria-hidden="true">
        <IconoCamara size={32} />
      </span>
      <p className="saga-cam__frase">{frase}</p>
      {boton ? (
        <button type="button" className="saga-cam__boton" ref={botonRef} onClick={alPulsar}>
          {boton}
        </button>
      ) : null}
      {ayuda ? <div className="saga-cam__ayuda">{ayuda}</div> : null}
    </div>
  )
}

const overlay: CSSProperties = {
  // Ocupa justo la ventana: `fixed; inset: 0`. Nada de vh aquí.
  position: 'fixed',
  inset: 0,
  zIndex: 7500,
  display: 'grid',
  placeItems: 'stretch center',
  // Los lados respetan las muescas; arriba y abajo los reparten la fila de arriba y la barra (variables ESTÁTICAS).
  padding: '0 env(safe-area-inset-right) 0 env(safe-area-inset-left)',
  ['--saga-cam-arriba' as string]: 'max(12px, env(safe-area-inset-top))',
  ['--saga-cam-abajo' as string]: 'max(16px, env(safe-area-inset-bottom))',
  boxSizing: 'border-box',
  overscrollBehavior: 'contain',
  // 24/11: sin desenfoque (costaba cada fotograma sobre el mapa): velo plano del tema.
  background: 'rgb(var(--theme-ink-deep))',
  transition: 'opacity var(--saga-motion-sale) var(--saga-curva-sale)',
}

const video: CSSProperties = {
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  display: 'block',
}

const congeladoImage: CSSProperties = {
  ...video,
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
}

const previewImage: CSSProperties = {
  ...video,
  position: 'absolute',
  inset: 0,
  // La foto entera, tal como se va a guardar (el visor recorta; la foto no).
  objectFit: 'contain',
  // Deja sitio a la fila de arriba.
  boxSizing: 'border-box',
  padding: '72px 0 0',
}

const noteInput: CSSProperties = {
  width: '100%',
  minHeight: 72,
  maxHeight: 140,
  resize: 'none',
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid var(--theme-hairline)',
  background: 'rgb(var(--theme-ink-deep))',
  color: 'var(--theme-text)',
  padding: '10px 14px',
  // 16 px: con menos, iOS amplía la página al enfocar.
  fontSize: 16,
  lineHeight: 1.35,
  fontFamily: 'inherit',
  outline: 'none',
  boxSizing: 'border-box',
}

/** Velo de la hoja de la nota: cubre la cámara; la hoja va ARRIBA, lejos del teclado. */
const notaVelo: CSSProperties = {
  position: 'absolute',
  inset: 0,
  zIndex: 20,
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'flex-start',
  padding: 'max(12px, env(safe-area-inset-top)) 12px 12px',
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
  color: 'var(--theme-text)',
}

const notaHecho: CSSProperties = {
  minHeight: 44,
  padding: '0 16px',
  borderRadius: 'var(--theme-radius-pill)',
  border: 0,
  background: 'var(--theme-text)',
  color: 'var(--theme-bg)',
  fontWeight: 900,
  fontSize: 14,
  cursor: 'pointer',
}
