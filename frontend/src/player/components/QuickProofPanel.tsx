import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { marcarInicioQr, pecharQr, tempoDoQr } from '../qrClock'
import { createPortal } from 'react-dom'
import { capturarCuadro, cerrarLectorQr, leerFotograma } from '../offline/qrReader'
import { consejoPara, type Consejo } from '../offline/qrNucleo'
import { clasificarQr, type HuellaQr } from '../offline/clasificarQr'
import { reponerTrasTeclado } from '../utils/vistaTrasTeclado'
import { useAtrasCierra } from '../hooks/useAtrasCierra'
import { entregarUnaVez } from '../offline/inventory'
import { sounds, haptics } from '../utils/haptics'
import { useTextosDePantallas } from './useTextosDePantallas'
import { anotar } from '../registro/bitacora'
import { IconoCerrar, IconoCheck, IconoLinterna, IconoNota, IconoReloj } from './PlayerIcons'
import { CodigoDeRespaldo } from './CodigoDeRespaldo'
import './escaner-qr.css'
import { avisarPeticionDePermisoPropia } from '../utils/permissionPromptGuard'

interface QuickProofPanelProps {
  user: string
  mobile: boolean
  hidden: boolean
  openSignal?: number
  showLauncher?: boolean
  /** Envía el código de respaldo del nodo con el tiempo de cámara, sin penalización. */
  onRescueCode?: (code: string, timeSpentMs: number) => Promise<boolean> | boolean | void
  /** Huella de la pegatina del nodo que toca ahora (hashes, nunca el código; auditoría 15/10). */
  activeQr?: HuellaQr | null
  /** Lo que cuesta el código de respaldo en este nodo (ms), para la nota de abajo. */
  penalizacionRespaldoMs?: number
  /**
   * Se llama cuando la pegatina escaneada es la del nodo activo.
   * Devuelve si el nodo llegó a superarse, para no cantar victoria en falso.
   */
  onQrValidated?: (code: string, timeSpentMs: number) => Promise<boolean> | boolean | void
  /** Códigos impresos de cada nodo de la misión, en orden: para reconocer la pegatina de OTRO nodo. */
  missionQr?: ReadonlyArray<HuellaQr | null>
  /** Índice del nodo activo en `missionQr`. */
  currentStageIndex?: number | null
  /**
   * El nodo activo entrega su propio objeto al superarse (`objetoDePegatina`): la pegatina leída NO entra además como
   * objeto con el id sacado de su texto (el código impreso acababa en la mochila como un objeto «k7q2...»).
   */
  pegatinaConObjeto?: boolean
}

type ParsedQrItem = {
  item_id: string
  label: string
  raw: string
  kind: 'item' | 'proof' | 'text'
  format: 'saga_item' | 'saga_proof' | 'plain_text' | 'url'
}

/** Cada cuánto, como mínimo, se analiza un fotograma. Sube solo si el móvil tarda más. */
const INTERVALO_MINIMO_MS = 120
/** 06/12: tras 20 s sin leer, como mucho 5 pasadas por segundo (la rotación de estrategias sigue entera, más despacio). */
const INTERVALO_EN_ESPERA_MS = 200
const AHORRO_TRAS_MS = 20_000
/** Una pegatina rechazada (otro nodo, no SAGA) no se vuelve a avisar en este tiempo. */
const SILENCIO_TRAS_RECHAZO_MS = 2500

function slugifyItemId(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80)
}

function getPayloadFromQr(value: string): { payload: string; format: ParsedQrItem['format'] } {
  const clean = String(value || '').trim()

  try {
    const url = new URL(clean)
    const nested =
      url.searchParams.get('item') ||
      url.searchParams.get('proof') ||
      url.searchParams.get('c') ||
      url.searchParams.get('saga')

    if (nested) return { payload: nested.trim(), format: 'url' }
  } catch {
    // Not a URL; use the raw QR payload.
  }

  return { payload: clean, format: 'plain_text' }
}

function parseQrItem(value: string): ParsedQrItem | null {
  const { payload, format } = getPayloadFromQr(value)
  const clean = payload.trim()

  if (!clean) return null

  const normalized = clean.replace(/^saga\s*:/i, 'SAGA:').replace(/^saga1\s*:/i, 'SAGA1:')

  const stripped = normalized.toUpperCase().startsWith('SAGA1:')
    ? normalized.slice('SAGA1:'.length)
    : normalized.toUpperCase().startsWith('SAGA:')
      ? normalized.slice('SAGA:'.length)
      : normalized

  const parts = stripped
    .split(':')
    .map((part) => part.trim())
    .filter(Boolean)
  const kind = String(parts[0] || '').toUpperCase()

  if (kind === 'ITEM' && parts[1]) {
    const itemId = slugifyItemId(parts[1]) || parts[1].slice(0, 80)
    const label = parts.slice(2).join(':') || parts[1]

    return {
      item_id: itemId,
      label: label.slice(0, 160),
      raw: clean.slice(0, 300),
      kind: 'item',
      format: 'saga_item',
    }
  }

  if (['PROOF', 'STAGE', 'NODE', 'CODE'].includes(kind) && parts[1]) {
    const itemId = slugifyItemId(parts[1]) || parts[1].slice(0, 80)
    const label = parts.slice(2).join(':') || `Tarjeta QR ${parts[1]}`

    return {
      item_id: `qr_${itemId}`.slice(0, 90),
      label: label.slice(0, 160),
      raw: clean.slice(0, 300),
      kind: 'proof',
      format: format === 'url' ? 'url' : 'saga_proof',
    }
  }

  const itemId = slugifyItemId(clean)
  if (!itemId) return null

  return {
    item_id: itemId,
    label: clean.slice(0, 160),
    raw: clean.slice(0, 300),
    kind: 'text',
    format,
  }
}

export function QuickProofPanel({
  user,
  mobile,
  hidden,
  openSignal = 0,
  showLauncher = true,
  onRescueCode,
  activeQr = null,
  penalizacionRespaldoMs,
  onQrValidated,
  missionQr,
  currentStageIndex = null,
  pegatinaConObjeto = false,
}: QuickProofPanelProps) {
  // Los avisos del escáner en un solo idioma: mezclaban castellano y gallego.
  const tPantallas = useTextosDePantallas()
  const tx = tPantallas.escaner
  const tc = tPantallas.ui.campo
  const activePayloadRef = useRef<HuellaQr | null>(activeQr)
  activePayloadRef.current = activeQr
  const missionPayloadsRef = useRef(missionQr)
  missionPayloadsRef.current = missionQr
  // La clave del cronómetro de la pegatina: su primer hash (el mismo que usa PlayerApp), nunca el código.
  const claveQr = activeQr?.hashes[0] || 'nodo'
  const stageIndexRef = useRef(currentStageIndex)
  stageIndexRef.current = currentStageIndex
  /**
   * Cada cámara abierta es una sesión. Al cerrar (o al abrir otra) se cambia
   * el número, y todo lo que llegue tarde de la anterior —el permiso que se
   * concede cuando el escáner ya se cerró, una lectura del worker— se tira.
   * Sin esto, cerrar mientras el móvil pedía permiso dejaba la cámara ENCENDIDA
   * detrás del mapa, y dos aperturas seguidas abrían dos streams.
   */
  const sesionRef = useRef(0)
  /** Lo último rechazado y cuándo, para no repetir el aviso a 8 por segundo. */
  const rechazoRef = useRef<{ texto: string; hasta: number } | null>(null)
  /** Lo que se sabe del último fotograma que no leyó, para aconsejar. */
  const consejoRef = useRef<Consejo | null>(null)
  const [zoomInfo, setZoomInfo] = useState<{ min: number; max: number; actual: number } | null>(null)
  const recoveryBusyRef = useRef(false)
  const recoveryLastRef = useRef<string | null>(null)
  /**
   * Cerrojo entre las dos vías de lectura: el bucle continuo de la cámara y
   * el botón "Hacer foto" corren en paralelo y ninguno sabe del otro. Sin
   * esto, pulsar la foto justo cuando el bucle acababa de leer la misma
   * pegatina disparaba `saveQrItem` dos veces -dos avances de nodo, dos
   * objetos guardados- por una sola pegatina. Se cierra al entrar en
   * `saveQrItem` y se abre otra vez al arrancar una cámara nueva.
   */
  const processingRef = useRef(false)
  // Cronómetro del escáner: arranca al abrir la cámara y para al leer.
  const [scanElapsedMs, setScanElapsedMs] = useState(0)
  const scanStartRef = useRef<number | null>(null)
  const [mode, setMode] = useState<'idle' | 'qr'>('idle')
  const modeRef = useRef(mode)
  modeRef.current = mode
  /** Pegatina leída y nodo registrado: cartel a pantalla completa. */
  const [completado, setCompletado] = useState(false)
  const completadoRef = useRef(completado)
  completadoRef.current = completado
  /** La X roja de foto descartada: un segundo y a por otra. */
  const [fotoFallida, setFotoFallida] = useState(false)

  const [message, setMessage] = useState(tx.inicial)
  const [notice, setNotice] = useState<string | null>(null)
  const [noticeTone, setNoticeTone] = useState<'success' | 'info'>('info')
  const [scanning, setScanning] = useState(false)
  const [torchSupported, setTorchSupported] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [manualCode, setManualCode] = useState('')
  const [respaldoAbierto, setRespaldoAbierto] = useState(false)
  const [analysing, setAnalysing] = useState(false)
  /** Hay linterna y está apagada: con poca luz se dice que se toque 🔦 (si no la hay, no se nombra). */
  const linternaApagadaRef = useRef(false)
  linternaApagadaRef.current = torchSupported && !torchOn
  const textoDeConsejo = (consejo: Consejo | null, siNo: string) =>
    consejo === 'mas_luz'
      ? linternaApagadaRef.current
        ? tx.masLuzLinterna
        : tx.masLuz
      : consejo === 'sin_mover'
        ? tx.sinMover
        : siNo

  useEffect(() => {
    if (typeof document === 'undefined') return

    const scannerOpen = mode !== 'idle'
    document.body.classList.toggle('saga-qr-scanner-open', scannerOpen)

    return () => {
      document.body.classList.remove('saga-qr-scanner-open')
    }
  }, [mode])

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  /** Cancela el siguiente análisis programado (rVFC o rAF, según el navegador). */
  const cancelarBucleRef = useRef<(() => void) | null>(null)

  function stopCamera() {
    sesionRef.current += 1
    cancelarBucleRef.current?.()
    cancelarBucleRef.current = null

    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    // En iOS el vídeo retiene la cámara (y su luz verde) mientras tenga el
    // stream puesto, aunque las pistas estén paradas.
    if (videoRef.current) {
      try {
        videoRef.current.pause()
      } catch {
        /* nada */
      }
      videoRef.current.srcObject = null
    }
    cerrarLectorQr()
    setScanning(false)
    setZoomInfo(null)
  }

  /** Cerrar el escáner del todo y dejar la pantalla en su sitio (iPhone). */
  function cerrarEscaner() {
    stopCamera()
    setMode('idle')
    setCompletado(false)
    setRespaldoAbierto(false)
    reponerTrasTeclado()
  }
  // 24/12: el Atrás de Android cierra el lector, como las demás hojas; sacaba de la partida.
  useAtrasCierra(mode === 'qr', cerrarEscaner)

  useEffect(() => {
    if (hidden) {
      stopCamera()
      setMode('idle')
      setNotice(null)
    }
  }, [hidden])

  useEffect(() => {
    const closeScanner = () => {
      // 05/12 (batería): PlayerApp lo pide en cada lectura del GPS fuera del radio de un nodo de pegatina, con el lector
      // abierto o no. Cerrado, `reponerTrasTeclado` abría igual su vigilancia de fotogramas y un `resize` de toda la
      // pantalla (30 por minuto andando, medido). Sin lector abierto no hay nada que cerrar.
      if (document.body.classList.contains('saga-qr-scanner-open')) cerrarEscaner()
      setNotice(null)
    }

    window.addEventListener('saga:close-qr-scanner', closeScanner)
    return () => window.removeEventListener('saga:close-qr-scanner', closeScanner)
  }, [])

  useEffect(() => {
    return () => stopCamera()
  }, [])

  /**
   * Volver de otra app con el escáner abierto.
   *
   * iOS corta la cámara al salir de Safari y al volver el vídeo se queda
   * congelado en el último fotograma, con el bucle leyendo siempre la misma
   * imagen. Al ocultarse se apaga de verdad; al volver, si el escáner seguía
   * abierto y sin leer, se abre otra cámara.
   */
  const reabrirAlVolverRef = useRef(false)
  /**
   * El efecto de abajo se monta una vez (deps vacías) y guardaba el
   * `startQrScan` de la PRIMERA renderización: con la clave del nodo y el
   * `onQrValidated` de entonces. Al volver de segundo plano en el 2.º nodo QR
   * se validaba con los datos del 1.º («Pegatina validada» y el servidor
   * contestando duplicado sin avanzar). Se llama siempre a la de ahora.
   */
  const startQrScanRef = useRef(startQrScan)
  startQrScanRef.current = startQrScan
  useEffect(() => {
    const alCambiar = () => {
      if (document.hidden) {
        if (streamRef.current) {
          reabrirAlVolverRef.current = true
          stopCamera()
        }
        return
      }
      if (reabrirAlVolverRef.current) {
        reabrirAlVolverRef.current = false
        if (modeRef.current === 'qr' && !completadoRef.current && !processingRef.current) void startQrScanRef.current()
      }
      reponerTrasTeclado()
    }
    document.addEventListener('visibilitychange', alCambiar)
    return () => document.removeEventListener('visibilitychange', alCambiar)
  }, [])

  useEffect(() => {
    if (!notice) return

    const timer = window.setTimeout(() => setNotice(null), noticeTone === 'success' ? 3200 : 2200)
    return () => window.clearTimeout(timer)
  }, [notice, noticeTone])

  useEffect(() => {
    if (!scanning) return
    const id = window.setInterval(() => {
      if (scanStartRef.current !== null) {
        const vai = tempoDoQr(user, claveQr) || Date.now() - scanStartRef.current
        setScanElapsedMs(vai)

        // A los tres segundos sin leer se dice POR QUÉ, con lo que se mide
        // del fotograma: falta luz, imagen movida, o la pegatina se ve pequeña.
        if (vai > 3000 && consejoRef.current) {
          setMessage(textoDeConsejo(consejoRef.current, tx.acercate))
        }
      }
    }, 200)
    return () => window.clearInterval(id)
  }, [scanning])

  /**
   * Hacer una foto y leer el código.
   *
   * Antes esto tenía dos mitades: una lectura normal y, si fallaba, un motor
   * de visión de 11 MB que reconocía las pegatinas viejas —las del logo
   * encima— comparando matrices de módulos. Con las pegatinas nuevas eso sobra:
   * son códigos legales, con su margen blanco y sin nada encima, y los lee
   * cualquier móvil. Ver offline/qrReader.ts.
   *
   * Ya no hace falta parar la cámara para liberar memoria, ni esperar cinco
   * segundos a un worker: la lectura son milisegundos y la cámara sigue viva,
   * así que si la primera foto no sale se reintenta al momento.
   */
  async function captureAndAnalyse() {
    const video = videoRef.current
    if (!video || !streamRef.current || analysing) return
    const sesion = sesionRef.current

    setAnalysing(true)

    try {
      // Todas las estrategias del lector sobre este fotograma (en el worker:
      // la pantalla no se congela mientras tanto).
      const imagen = capturarCuadro(video)
      const pasada = imagen ? await leerFotograma(imagen, { modo: 'foto' }) : null
      if (sesion !== sesionRef.current) return

      if (pasada?.lectura) {
        void saveQrItem(pasada.lectura.texto)
        return
      }
      if (pasada?.luz) consejoRef.current = consejoPara(pasada.luz)

      /**
       * No se ve: una X un segundo y otra vez a la cámara.
       *
       * Sin la X el jugador no sabía si la foto había fallado o si la cámara se
       * había reabierto sola por otra cosa. El reloj del nodo sigue corriendo
       * mientras tanto, que para eso es la prueba.
       */
      setMessage(textoDeConsejo(consejoRef.current, tx.noSeVe))
      haptics.error()
      setFotoFallida(true)
      window.setTimeout(() => setFotoFallida(false), 1000)
    } catch {
      setMessage(tx.falloAlLeer)
    } finally {
      setAnalysing(false)
    }
  }

  // El bucle de la cámara dura toda la sesión: que lea con el `saveQrItem` de
  // la última renderización (nodo y `onQrValidated` al día), no el del arranque.
  const saveQrItemRef = useRef(saveQrItem)
  saveQrItemRef.current = saveQrItem
  const pegatinaConObjetoRef = useRef(Boolean(pegatinaConObjeto))
  pegatinaConObjetoRef.current = Boolean(pegatinaConObjeto)

  async function saveQrItem(value: string) {
    // Ver el comentario de `processingRef` arriba: el bucle continuo y el
    // botón de foto pueden llegar aquí casi a la vez con la misma lectura.
    // Sólo el primero cuenta; el segundo se ignora en vez de repetir el
    // registro del objeto y el avance del nodo.
    if (processingRef.current) return
    processingRef.current = true

    const parsed = parseQrItem(value)

    if (!parsed) {
      setMessage(tx.qrNoLeido)
      processingRef.current = false
      return
    }

    /**
     * ¿De quién es esta pegatina? Antes TODO lo que no fuera la del nodo
     * activo se guardaba como objeto y salía «PEGATINA VALIDADA» aunque el
     * nodo no avanzara: la de otro nodo, el QR de un cartel… Ahora la de otro
     * nodo y lo que no es de SAGA se dicen y no hacen nada; la cámara sigue.
     */
    const clase = clasificarQr(parsed.raw, {
      activo: activePayloadRef.current,
      nodos: missionPayloadsRef.current,
      indiceActual: stageIndexRef.current,
      formato: parsed.kind,
    })

    if (clase.tipo === 'otro_nodo' || clase.tipo === 'ajeno') {
      rechazoRef.current = { texto: value, hasta: Date.now() + SILENCIO_TRAS_RECHAZO_MS }
      setMessage(
        clase.tipo === 'ajeno'
          ? tx.qrNoValido
          : clase.superado
            ? tx.nodoYaSuperado(clase.indice + 1)
            : tx.otroNodo(clase.indice + 1)
      )
      haptics.error()
      processingRef.current = false
      return
    }

    try {
      // La pegatina del nodo que toca no es sólo un objeto: es la prueba de
      // haber llegado, así que completa el nodo. Sin esto el jugador veía
      // "guardado" y se quedaba atascado en el mismo punto.
      const completesNode = clase.tipo === 'nodo_actual'
      // Una vez por pegatina: escanear la misma dos veces (la lectura que se
      // repite, volver a abrir la cámara) metía otra unidad en la mochila y
      // otra recogida en la cola. La del nodo con objeto propio la entrega el avance (enviarCodigo).
      const { snapshot } = completesNode && pegatinaConObjetoRef.current
        ? { snapshot: { items: [] as unknown[] } }
        : entregarUnaVez({
        user,
        item_id: parsed.item_id,
        label: parsed.label,
        source: 'qr',
        physical_id: parsed.item_id,
        grant_id: `qr:${parsed.raw}`.slice(0, 160),
        metadata: {
          qr_entry: true,
          raw_value: parsed.raw,
          input_format: parsed.format,
          qr_kind: parsed.kind,
        },
      })


      /**
       * La confirmación se da AQUÍ, en la propia cámara, y se cierra sola.
       *
       * Antes había además una pantalla intermedia con un botón y un aviso
       * suelto por encima del mapa: tres confirmaciones para lo mismo, y la de
       * abajo dejaba la barra de clasificación descolocada un par de segundos.
       * Con lo que dice la cámara sobra.
       */
      setMessage(completesNode ? tx.pegatinaRegistrando : tx.guardado(snapshot.items.length))
      // Exacto desde el ref, no del estado: scanElapsedMs se refresca cada
      // 200 ms y en una lectura rápida se quedaba corto.
      const elapsed = scanStartRef.current
        ? tempoDoQr(user, claveQr) || Date.now() - scanStartRef.current
        : scanElapsedMs
      scanStartRef.current = null

      // Nodo resuelto: el reloj para aquí, al validar.
      try {
        pecharQr(user, claveQr)
      } catch {
        /* nada */
      }
      sounds.qrScan()
      haptics.qrScan()
      stopCamera()

      let cerrarSolo = true

      if (completesNode) {
        // Sin penalización: ha encontrado la pegatina de verdad.
        //
        // Se ESPERA el resultado. Antes se lanzaba y se daba por hecho: si el
        // avance no llegaba a producirse, el jugador leía "nodo completado" y
        // seguía en el mismo nodo, y tenía que volver a escanear.
        const avanzou = await onQrValidated?.(parsed.raw, elapsed)

        if (avanzou === false) {
          // Esto sí se queda en pantalla: hay que hacer algo.
          cerrarSolo = false
          setMessage(tx.noRegistrado)
        } else {
          setMessage(tx.pegatinaCompletada)
        }
      }

      /**
       * La ventana ya no se cierra sola.
       *
       * Se cerraba en poco más de un segundo y, con la cámara tardando en
       * leer, lo que veía el jugador era: apunto, espero, y se cierra sin
       * decirme nada. Ahora se queda el cartel hasta que se pulse Continuar.
       */
      if (cerrarSolo && completesNode) {
        setCompletado(true)
      } else if (cerrarSolo) {
        // Un objeto SAGA que no es de este nodo: a la mochila, y se dice
        // sin el cartel de «nodo registrado», que sería mentira.
        setMode('idle')
        reponerTrasTeclado()
        setNoticeTone('success')
        setNotice(tx.guardado(snapshot.items.length))
      }
      window.dispatchEvent(
        new CustomEvent('saga:inventory-updated', {
          detail: {
            user,
            item_id: parsed.item_id,
            label: parsed.label,
            source: 'qr',
          },
        })
      )
    } catch {
      setMessage(tx.noSePudoGuardar)
      processingRef.current = false
    }
  }

  /**
   * Sólo se abre la cámara con una señal EMITIDA DESPUÉS de montarnos.
   *
   * Este panel sólo se renderiza cuando no hay ninguna hoja abierta, así que
   * cada vez que se cierra un nodo el componente se vuelve a montar y este
   * efecto se ejecutaba otra vez con el openSignal viejo: al salir del
   * laberinto o de Caza-Señales se abría sola la cámara pidiendo escanear la
   * pegatina de un nodo ya superado. En el nodo coleccionable siguiente
   * secuestraba el flujo y la recogida no llegaba a completarse.
   *
   * openSignal es un Date.now(), así que comparar contra el momento de montaje
   * distingue una señal nueva de una heredada.
   */
  const mountedAtRef = useRef(Date.now())

  useEffect(() => {
    if (!openSignal || hidden) return
    if (openSignal < mountedAtRef.current) return
    void startQrScan()
  }, [openSignal, hidden])

  async function startQrScan() {
    if (typeof window === 'undefined') return

    if (!window.navigator.mediaDevices?.getUserMedia) {
      setMode('qr')
      setMessage(tx.camaraNoDisponible)
      return
    }

    stopCamera()
    processingRef.current = false
    setMode('qr')
    setNotice('')
    setMessage('')
    setTorchSupported(false)
    setTorchOn(false)
    setScanning(true)
    /**
     * El reloj de la pegatina se guarda por nodo y NO vuelve a cero.
     *
     * Cerrar la cámara y volver a abrirla reiniciaba la cuenta: buscar la
     * pegatina cinco minutos y luego abrir la cámara un momento salía como
     * treinta segundos. Ahora el instante de arranque vive con el nodo, así que
     * cuenta desde la primera vez que se abrió la cámara en ese nodo.
     */
    // El reloj ya viene marcado desde que se llegó al nodo: buscar la pegatina
    // por el monte ES la prueba. Aquí sólo se lee; marcar es por si acaso.
    scanStartRef.current = marcarInicioQr(user, claveQr)
    setScanElapsedMs(0)

    consejoRef.current = null
    rechazoRef.current = null
    const sesion = sesionRef.current

    try {
      // Resolución alta: las pegatinas del monte son pequeñas y a 640x480 el
      // QR ocupa demasiados pocos píxeles para decodificarse. Todo `ideal`,
      // nada `exact`: en iOS un `exact` que la cámara no cumple deja sin vídeo.
      const pedir = (video: MediaTrackConstraints | boolean) =>
        window.navigator.mediaDevices.getUserMedia({ video, audio: false })
      let stream: MediaStream
      // El aviso de permiso (en iPhone, una vez por sesión: justo aquí, en el nodo) quita el foco y no es una salida.
      avisarPeticionDePermisoPropia()
      try {
        stream = await pedir({
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        })
      } catch (error) {
        // Un portátil o un Android raro que no cumple las restricciones: la
        // cámara que haya. El permiso denegado NO se reintenta (volvería a
        // fallar y en algunos navegadores cuenta como otra negativa).
        const nombre = (error as { name?: string })?.name
        if (nombre !== 'OverconstrainedError' && nombre !== 'NotFoundError') throw error
        stream = await pedir(true)
      }

      // Cerró el escáner (o abrió otro) mientras el móvil pedía permiso: esta
      // cámara ya no es de nadie y hay que apagarla aquí mismo.
      if (sesion !== sesionRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      streamRef.current = stream

      const track = stream.getVideoTracks()[0]
      if (track) {
        // 06/12: cortada por el sistema (una videollamada u otra app que coge la cámara): el bucle leía para siempre
        // el último fotograma congelado. Se vuelve a abrir; con la app oculta, al volver. `stop()` no lo dispara.
        track.onended = () => {
          if (sesion !== sesionRef.current || completadoRef.current || processingRef.current) return
          if (document.hidden) {
            reabrirAlVolverRef.current = true
            stopCamera()
          } else void startQrScanRef.current()
        }
      }
      if (track && 'getCapabilities' in track) {
        try {
          const caps = track.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean
            focusMode?: string[]
            zoom?: { min: number; max: number }
          }
          if (caps && caps.torch) {
            setTorchSupported(true)
          }
          // Enfoque continuo donde se puede pedir (Chrome en Android). En iOS
          // no existe la restricción y Safari ya enfoca solo.
          if (caps?.focusMode?.includes('continuous')) {
            void track
              .applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
              .catch(() => undefined)
          }
          if (caps?.zoom && caps.zoom.max > caps.zoom.min) {
            setZoomInfo({ min: caps.zoom.min, max: caps.zoom.max, actual: caps.zoom.min })
          }
        } catch {
          // Sin capacidades: ni linterna ni zoom, y se lee igual.
        }
      }

      // El permiso puede llegar antes de que React haya pintado el visor (con
      // el permiso ya concedido, getUserMedia contesta en milisegundos): se
      // espera al <video> en vez de dar por hecho que ya está. Antes, en ese
      // caso, el stream se quedaba sin vídeo y el escáner no leía nunca.
      for (let i = 0; i < 90 && !videoRef.current && sesion === sesionRef.current; i += 1) {
        await new Promise((r) => window.setTimeout(r, 16))
      }
      if (sesion !== sesionRef.current) return
      enchufarVideo()

      /**
       * Bucle de escaneo con presupuesto de CPU.
       *
       * Esto llegó a correr en CADA fotograma llamando al decodificador hasta
       * cuatro veces sobre imágenes de 1920×1080, con el hilo principal
       * bloqueado. Ahora: un cuadrado de 720 px por pasada, la lectura en un
       * worker (qrReader.ts), una estrategia por fotograma, y nunca dos a la
       * vez. Se engancha a cada fotograma NUEVO del vídeo
       * (`requestVideoFrameCallback`) donde existe, y si el móvil tarda más de
       * lo previsto en cada lectura, el ritmo baja solo.
       */
      let ultimaLectura = 0
      let ocupado = false
      let turno = 0
      let intervalo = INTERVALO_MINIMO_MS
      const arranqueDelBucle = performance.now()

      const programar = () => {
        if (sesion !== sesionRef.current) return
        const video = videoRef.current as
          | (HTMLVideoElement & {
              requestVideoFrameCallback?: (cb: () => void) => number
              cancelVideoFrameCallback?: (id: number) => void
            })
          | null
        // rVFC sólo avisa de fotogramas NUEVOS: con el vídeo aún parado no
        // llegaría ninguno y el bucle se moriría. Hasta entonces, rAF.
        if (video?.requestVideoFrameCallback && video.readyState >= 2 && !video.paused) {
          const id = video.requestVideoFrameCallback(scan)
          cancelarBucleRef.current = () => video.cancelVideoFrameCallback?.(id)
        } else {
          const id = window.requestAnimationFrame(scan)
          cancelarBucleRef.current = () => window.cancelAnimationFrame(id)
        }
      }

      const scan = () => {
        if (sesion !== sesionRef.current) return
        const video = videoRef.current

        if (video && streamRef.current && (video.srcObject !== streamRef.current || video.paused)) {
          enchufarVideo()
        }

        const ahora = performance.now()
        if (
          !video ||
          !streamRef.current ||
          ocupado ||
          document.hidden ||
          ahora - ultimaLectura < intervalo ||
          video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
        ) {
          programar()
          return
        }

        ultimaLectura = ahora
        const imagen = capturarCuadro(video)
        if (!imagen) {
          programar()
          return
        }

        ocupado = true
        void leerFotograma(imagen, { modo: 'bucle', turno: turno++ })
          .then((pasada) => {
            if (sesion !== sesionRef.current) return
            // Un móvil lento: que la lectura no ocupe más de ~2/3 del tiempo.
            const minimo =
              performance.now() - arranqueDelBucle > AHORRO_TRAS_MS ? INTERVALO_EN_ESPERA_MS : INTERVALO_MINIMO_MS
            intervalo = Math.max(minimo, Math.min(600, pasada.ms * 1.5))
            if (pasada.luz) consejoRef.current = consejoPara(pasada.luz)
            const texto = pasada.lectura?.texto
            if (texto) {
              const rechazo = rechazoRef.current
              if (!(rechazo && rechazo.texto === texto && Date.now() < rechazo.hasta)) {
                void saveQrItemRef.current(texto)
              }
            }
          })
          .catch(() => undefined)
          .finally(() => {
            ocupado = false
            programar()
          })
      }

      programar()
    } catch (error) {
      if (sesion !== sesionRef.current) return
      stopCamera()
      setMode('qr')
      const nombre = (error as { name?: string })?.name
      anotar(nombre === 'NotAllowedError' || nombre === 'SecurityError' ? 'camara_denegada' : 'qr_fallo', {
        error: String(nombre || 'desconocido'),
      })
      setMessage(
        nombre === 'NotAllowedError' || nombre === 'SecurityError'
          ? tx.permisoDenegado
          : nombre === 'NotReadableError' || nombre === 'AbortError'
            ? tx.camaraOcupada
            : tx.noSePudoAbrirCamara
      )
    }
  }

  /**
   * Pone el stream en el <video> si no lo tiene (primera vez, o porque el
   * visor se volvió a montar) y lo arranca. `play()` puede no resolverse
   * nunca en algunos navegadores con la pestaña en segundo plano: no se espera.
   */
  function enchufarVideo() {
    const video = videoRef.current
    const stream = streamRef.current
    if (!video || !stream) return
    if (video.srcObject !== stream) video.srcObject = stream
    if (video.paused) void video.play().catch(() => undefined)
  }

  /**
   * Zoom de la cámara, donde el móvil lo deja (Chrome en Android): una
   * pegatina lejos o pequeña se lee mejor ampliada que acercándose a ciegas.
   */
  async function cambiarZoom() {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track || !zoomInfo) return
    const siguiente =
      zoomInfo.actual < Math.min(2, zoomInfo.max) - 0.01 ? Math.min(2, zoomInfo.max) : zoomInfo.min
    try {
      await track.applyConstraints({ advanced: [{ zoom: siguiente } as MediaTrackConstraintSet] })
      setZoomInfo({ ...zoomInfo, actual: siguiente })
    } catch {
      setZoomInfo(null)
    }
  }

  if (hidden) return null

  /**
   * La linterna, y qué pasa cuando el móvil dice que sí y luego no puede.
   *
   * Esto tenía un `catch {}` vacío: se pedía la linterna, fallaba, y no pasaba
   * nada. Ni luz, ni mensaje, ni el botón cambiando —`setTorchOn` sólo corre si
   * la llamada sale bien—. De noche, delante de una pegatina, era darle a un
   * botón que pone "🔦 OFF" y no hace nada, sin ninguna explicación.
   *
   * Cuando falla se hacen dos cosas: se dice, y se retira el botón. El botón
   * sólo aparece porque el navegador dijo que había linterna; si al usarla
   * resulta que no, esa promesa era falsa y no se sigue enseñando.
   */
  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track) return

    const siguiente = !torchOn

    try {
      await track.applyConstraints({ advanced: [{ torch: siguiente } as any] })
      setTorchOn(siguiente)
    } catch {
      setTorchOn(false)
      setTorchSupported(false)
      setNoticeTone('info')
      setNotice(tx.sinLinterna)
    }
  }

  if (!showLauncher && mode === 'idle' && !notice) return null

  // El panel se saca a document.body con un portal.
  //
  // El contenedor de los botones del mapa usa transform y backdrop-filter, y
  // ambos crean bloque contenedor para los descendientes con position: fixed.
  // Por eso el escáner se anclaba a esa píldora de abajo y salía cortado en el
  // borde inferior en vez de ocupar la pantalla.
  // La pantalla intermedia de "escaneado e listo" ya no existe: la cámara dice
  // el resultado y se cierra sola. Eran tres confirmaciones para lo mismo.
  const scannerPanel =
    mode === 'qr' ? (
      <div className="saga-qr" role="dialog" aria-modal="true" aria-label={tx.titulo}>
        {completado ? (
          <div className="saga-qr-capa">
            <div className="saga-qr-tarjeta">
              <div className="saga-qr-marca">
                <IconoCheck size={28} />
              </div>
              <strong>{tx.validadaTitulo}</strong>
              <p>{tx.validadaTexto}</p>
              <button type="button" className="saga-btn-primary" onClick={() => cerrarEscaner()}>
                {tx.continuar}
              </button>
            </div>
          </div>
        ) : null}

        {fotoFallida ? (
          <div className="saga-qr-capa">
            <div className="saga-qr-tarjeta">
              <div className="saga-qr-marca" data-tono="descartada">
                <IconoCerrar size={26} />
              </div>
              <strong>{tx.fotoDescartada}</strong>
              <p>{tx.fotoDescartadaTexto}</p>
            </div>
          </div>
        ) : null}

        <section className="saga-qr-panel">
          <header className="saga-qr-cab">
            <div className="saga-qr-titulo">
              <small>{tx.cabecera}</small>
              <strong>{tx.titulo}</strong>
            </div>

            {/* 05/12: el reloj, en la cabecera: dentro del visor tapaba la esquina de arriba a la izquierda del marco. */}
            {scanning ? (
              <div className="saga-qr-reloj">
                <IconoReloj size={14} />
                {(scanElapsedMs / 1000).toFixed(1).replace('.', ',')} s
              </div>
            ) : null}

            <button type="button" className="saga-qr-cerrar saga-toque" aria-label={tc.cerrarEscaner} onClick={() => cerrarEscaner()}>
              <IconoCerrar size={20} />
            </button>
          </header>

          <div className="saga-qr-escena">
            <div className="saga-qr-visor">
              <video ref={videoRef} className="saga-qr-video" playsInline muted />
              {torchSupported || zoomInfo ? (
                <div className="saga-qr-herramientas">
                  {torchSupported ? (
                    <button
                      type="button"
                      className="saga-qr-herr"
                      aria-pressed={torchOn}
                      aria-label={tc.linterna}
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleTorch()
                      }}
                    >
                      <IconoLinterna size={20} />
                    </button>
                  ) : null}
                  {zoomInfo ? (
                    <button
                      type="button"
                      className="saga-qr-herr"
                      aria-label={tc.cambiarZoom}
                      onClick={(e) => {
                        e.stopPropagation()
                        void cambiarZoom()
                      }}
                    >
                      {`${zoomInfo.actual > zoomInfo.min + 0.01 ? Math.round(zoomInfo.actual * 10) / 10 : 1}×`}
                    </button>
                  ) : null}
                </div>
              ) : null}
              <canvas ref={canvasRef} style={canvasStyle} />
              {scanning ? (
                <div className="saga-qr-marco">
                  <div className="saga-qr-esquina saga-qr-esquina--tl" />
                  <div className="saga-qr-esquina saga-qr-esquina--tr" />
                  <div className="saga-qr-esquina saga-qr-esquina--bl" />
                  <div className="saga-qr-esquina saga-qr-esquina--br" />
                </div>
              ) : null}
            </div>
          </div>

          <div className="saga-qr-pie">
            <p className="saga-qr-pista">
              {analysing ? tx.analizando : scanning ? message || tx.pista : message || tx.activando}
            </p>

            {/* Analizar un fotograma a máxima resolución bajo demanda: es más
                preciso que el análisis continuo, que trabaja reducido. */}
            <button
              type="button"
              className="saga-btn-primary saga-qr-foto"
              data-grande
              disabled={!scanning || analysing}
              onClick={() => void captureAndAnalyse()}
            >
              {analysing ? tx.botonAnalizando : tx.botonFoto}
            </button>

            {/* Código de RESCATE del nodo, siempre a mano (cerrado, una línea). No guarda un objeto: completa el nodo
                igual que el código de emergencia de la ficha, y por eso lleva la penalización del nodo (1 min como
                mínimo). Mismo patrón que en las hojas de los retos (CodigoDeRespaldo). */}
            <CodigoDeRespaldo
              abierto={respaldoAbierto}
              alAlternar={() => setRespaldoAbierto((abierto) => !abierto)}
              valor={manualCode}
              alCambiar={setManualCode}
              penalizacionMs={penalizacionRespaldoMs ?? 60_000}
              alEnviar={async () => {
                const clean = manualCode.trim().toUpperCase()
                if (!clean || recoveryBusyRef.current) return
                recoveryBusyRef.current = true
                try {
                  // Sólo el tiempo que estuvo abierta la cámara. La penalización la suma quien recibe esto, aparte: si
                  // se metía aquí también, se contaba dos veces (4 minutos por un respaldo).
                  //
                  // Se ESPERA la respuesta, como en la casilla de la ficha: antes se borraba lo escrito y se cerraba la
                  // cámara antes de saber si valía, y una errata obligaba a reabrir y reescribirlo todo.
                  const superado = await onRescueCode?.(clean, scanElapsedMs || 0)
                  if (superado !== false) {
                    setManualCode('')
                    cerrarEscaner()
                  }
                } finally {
                  recoveryBusyRef.current = false
                }
              }}
            />
          </div>
        </section>
      </div>
    ) : null

  return (
    <div style={getWrapperStyle(mobile)} aria-label={tc.escaneoQr}>
      {notice ? (
        <div style={noticeBox()} role="status">
          <span style={noticeIcon(noticeTone)}>{noticeTone === 'success' ? <IconoCheck size={22} /> : <IconoNota size={22} />}</span>
          <div style={noticeCopy}>
            <strong style={noticeTitle}>
              {noticeTone === 'success' ? tx.avisoValidada : tx.avisoEscaner}
            </strong>
            <span style={noticeText}>{notice}</span>
          </div>
        </div>
      ) : null}

      {scannerPanel && typeof document !== 'undefined'
        ? createPortal(scannerPanel, document.body)
        : null}

      {showLauncher ? (
        <div style={dock}>
          <button type="button" style={dockButtonWide} onClick={() => void startQrScan()}>
            QR
          </button>
        </div>
      ) : null}
    </div>
  )
}

function getWrapperStyle(mobile: boolean): CSSProperties {
  return {
    position: 'relative',
    display: 'grid',
    justifyItems: 'stretch',
    gap: 8,
    pointerEvents: 'auto',
    width: mobile ? 'min(calc(100vw - 112px), 128px)' : 136,
    maxWidth: mobile ? 'min(calc(100vw - 112px), 128px)' : 136,
    justifySelf: 'end',
    alignSelf: 'center',
    gridColumn: 2,
  }
}

const dock: CSSProperties = {
  width: '100%',
  display: 'grid',
  gridTemplateColumns: '1fr',
  alignItems: 'center',
  gap: 6,
  padding: 6,
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid rgba(255,255,255,.12)',
  background: 'linear-gradient(180deg, rgba(var(--theme-line), .19), rgba(var(--theme-sheen-a), calc(.16 * var(--theme-solid))))',
  boxShadow: '0 14px 30px rgba(var(--theme-ink), .20)',
  backdropFilter: 'var(--theme-blur)',
  WebkitBackdropFilter: 'var(--theme-blur)',
}

const dockButton: CSSProperties = {
  minWidth: 0,
  minHeight: 44,
  padding: '0 12px',
  display: 'grid',
  placeItems: 'center',
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid rgba(255,255,255,.08)',
  background: 'rgba(var(--theme-ink-mid), .42)',
  color: 'rgba(248,250,252,.90)',
  fontSize: 10,
  lineHeight: 1,
  fontWeight: 950,
  letterSpacing: '0.05em',
  textTransform: 'uppercase',
  textAlign: 'center',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,.06)',
}

const dockButtonWide: CSSProperties = {
  ...dockButton,
  background: 'rgba(var(--theme-ink-mid), .42)',
  border: '1px solid rgba(255,255,255,.08)',
  color: 'rgba(248,250,252,.90)',
}

const canvasStyle: CSSProperties = {
  display: 'none',
}

function noticeBox(): CSSProperties {
  return {
    position: 'fixed',
    left: '50%',
    // Arriba y no en mitad de la pantalla: el aviso ya no tapa el mapa ni el
    // botón que el jugador va a pulsar justo después.
    top: 'calc(env(safe-area-inset-top) + 14px)',
    transform: 'translateX(-50%)',
    width: 'min(calc(100vw - 24px), 380px)',
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    borderRadius: 'var(--theme-radius-card)',
    // 10/12: pizarra y raya fina, sin la barra de color a un lado; el tono lo lleva sólo el icono.
    border: '1px solid var(--saga-pizarra-borde)',
    background: 'var(--saga-pizarra)',
    color: 'var(--s-texto)',
    padding: '12px 14px',
    textAlign: 'left',
    boxShadow: 'var(--saga-sombra-2)',
    zIndex: 2147483000,
    animation: 'sagaNoticeIn .22s ease-out',
  }
}

function noticeIcon(tone: 'success' | 'info'): CSSProperties {
  return {
    display: 'inline-flex',
    lineHeight: 1,
    flex: 'none',
    color: tone === 'success' ? 'rgb(var(--theme-done-soft))' : 'var(--s-texto-2)',
  }
}

const noticeCopy: CSSProperties = {
  display: 'grid',
  gap: 2,
  minWidth: 0,
}

const noticeTitle: CSSProperties = {
  fontSize: 13.5,
  fontWeight: 800,
}

const noticeText: CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  lineHeight: 1.35,
  color: 'var(--s-texto-2)',
}
