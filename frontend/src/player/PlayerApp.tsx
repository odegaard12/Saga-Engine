import { AvisoDeCobertura } from './components/AvisoDeCobertura'
import { lazySeguro } from '../shared/lazySeguro'
import { getCachedPublicConfig } from '../shared/offlinePublicConfig'
import { aplicarTema } from '../shared/tema'
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import { ToastNotice, type UiNotice } from './components/ToastNotice'
import { QuickProofPanel } from './components/QuickProofPanel'
import { huellaQr } from './offline/clasificarQr'
import { QuietNotice, type QuietNoticeData } from './components/QuietNotice'
import { SplashScreen } from './components/SplashScreen'
import { fetchEstadoPersonaje } from '../shared/api'
import { debeMostrarseLaEleccion, leerEstadoDePersonaje } from './avatares/avatarConfig'
import { personajeLocal, recordarPersonajeLocal } from './avatares/elegirPersonaje'
import { rumboParaLatido } from './avatares/rumboPropio'
import {
  EVENTO_ELEGIR_PERSONAJE,
  EVENTO_GESTO,
  EVENTO_MENU_DE_GESTOS,
  GestorDePersonaje,
} from './avatares/GestorDePersonaje'
import { usePlayerStore } from './store/usePlayerStore'
import { useGpsTracker } from './store/useGpsTracker'
import { deleteFieldProof, enviarReaccion, sendHeartbeat, uploadFieldProof } from '../shared/api'
import { EVENTO_MENSAJE } from './avatares3d/mixamo/reacciones'
import type {
  FieldProof,
  PlayerGamePayload,
  PlayerGpsStatus,
  PublicConfig,
  TeamProfileLiveStatus,
} from '../types/player'
import { PlayerShell } from './components/PlayerShell'
import { PlayerHud } from './components/PlayerHud'
import { StoryModal } from './components/StoryModal'
const MenuDeGestos = lazySeguro(() =>
  import('./avatares3d/mixamo/TiendaDeRopa').then((modulo) => ({ default: modulo.MenuDeGestos }))
)
/**
 * El mapa (MapLibre, WebGL) es el único del jugador; `map_engine` de la
 * configuración se ignora. `lazy` para que maplibre-gl (~800 kB) no bloquee
 * el arranque de la pantalla de carga.
 */
const MapSurfaceGL = lazySeguro(() =>
  import('./components/MapSurfaceGL').then((modulo) => ({ default: modulo.MapSurfaceGL }))
)
import {
  FieldCameraCapture,
  FieldPhotoViewer,
  InteractionSheet,
  MissionCompleteScreen,
  PanelDiferido,
  RankingSheet,
  UseItemOverlay,
} from './components/panelesDiferidos'

import { FieldPrepPanel } from './components/FieldPrepPanel'
import {
  IconoCamara,
  IconoCamiseta,
  IconoLibro,
  IconoTrofeo,
  IconoBrujula,
  IconoDiana,
} from './components/PlayerIcons'
import { MissionLockScreen } from './components/MissionLockScreen'
import { PantallaDeCarga, SALIDA_EN_SU_SITIO } from './components/PantallaDeCarga'
import { AvisoDeLoGuardado, AvisoDeNodosNoAceptados } from './components/AvisosDeDatos'
import { PrevisionDePartida, TiempoDelJuego } from './components/TiempoDelJuego'
import { deriveStageRuntime, type PlayerPanel } from './runtime'
import { tiempoDelNodo } from './nodeClock'
import { marcarInicioQr } from './qrClock'
import { QrScanClock } from './components/QrScanClock'
import { adoptarIdiomaDeLaMision } from '../i18n'
import { useI18n } from '../i18n/useI18n'
import { checkStageItemGate, readStageItemRequirement } from './rewards/stageItemRequirement'
import { getPlayerNameFromLocation } from '../shared/playerRoute'
import {
  contarPendientes,
  getOfflineMissionSummary,
  queueOfflineEvent,
  saveMissionPack,
  syncPendingOfflineEvents,
  type OfflineMissionSummary,
} from './offline/missionPack'
import { pedirPartidaCompleta } from './offline/missionSync'
import { prefetchMissionMapTiles } from './offline/mapTileCache'
import { registerPlayerServiceWorker } from './offline/pwaShell'
import { cargarTodo } from './offline/cargaCompleta'
import { refrescarConfigDeLaMision } from './offline/configDeMision'
import { aplicarResetDelServidor } from './offline/reseteoDelServidor'
import { espacioParaLaLista, usePreparacion } from './offline/usePreparacion'
import { registrarQuienPuedeRecargar } from './offline/recargaSegura'
import {
  cargaInicial,
  darPorTerminada,
  listaFinalDePreparacion,
  rutaUsaMicrofono,
  parteVacia,
  todoListo,
  type EstadoDeCarga,
  type ProgresoDeParte,
} from './offline/motorDeCarga'
import type { EstadoDeLoGuardado } from './offline/revisiones'
import {
  borrarFotoPendente,
  createClientEventId,
  cancelarFotoPendente,
  consumirCancelacionDeFoto,
  decidirTrasSubida,
  eFotoPendente,
  encolarBorradoDeFoto,
  flushOfflineEvents,
  flushOfflinePhotos,
  saveOfflinePhoto,
} from './offline/localFirst'
import {
  cacheTeamProfiles,
  envejecerPresencia,
  getCachedTeamProfiles,
} from './offline/teamPresence'
import { countVisibleTeamMarkers, teamProfilesToMapMarkers } from './offline/teamMapPresence'
import { getDistanceMeters } from './utils/geo'
import { useFotosDeCampo } from './hooks/useFotosDeCampo'
import { usePermisos } from './hooks/usePermisos'
import {
  estadoDelGps,
  margenQueSePerdona,
  posicionValeParaAbrir,
  precisionAceptable,
} from './gps/decisiones'
import { BrujulaSinMapa } from './components/BrujulaSinMapa'
import { FronteraLocal } from '../shared/FronteraLocal'
import { hayWebGL } from './utils/sinMapa'
import { enviarCodigo } from './avance/enviarCodigo'
import {
  readStoredGpsPosition,
  rememberGpsPosition,
  rememberGpsReady,
  hasRememberedGpsReady,
} from './utils/gpsStorage'
import { getCurrentStage, getStagePosition, getStageRadius } from './utils/stagePosition'
import { haLlegadoAlMapaMudo, leerLlegada } from './utils/mapaMudo'
import { anotarMuestraGps, registrarProveedorDePosicion } from './avance/evidencia'
import { apuntarPosicionSinRed, volcarRastro } from './offline/rastroSinRed'
import {
  CelebrationOverlay,
  ScreenFrame,
  StatusCard,
  getBottomOverlayStyle,
  getMapQuickControlsStyle,
  getTopOverlayStyle,
  getTopScrimStyle,
  getToastOverlayStyle,
  getQuietOverlayStyle,
  floatingTrophyButton,
  type OverlayState,
} from './components/PlayerLayout'

import {
  LoadState,
  NOTICES,
  NoticeTone,
  FocusRequest,
  vibrate,
  getUserFromUrl,
  isPhysicalQrStage,
  mantenerNivel,
} from './playerAppBase'
import {
  mapRouteToggleInlineButton,
  mapPrologueButton,
  mapQuickButtonActive,
  mapQuickIcon,
  insecureNoticeCardStyle,
  insecureNoticeTitle,
  insecureNoticeBody,
  botonReintentarMapa,
} from './playerAppEstilos'
import { gpsEnLaCaja, instalarBitacora, ponerNodo, trasLatidoBueno } from './registro/bitacora'
// `conexionAhorradora` vive ahora en redEstado: la usan también las fotos de la cola (revisión 19/10).
import { conexionAhorradora, consumirRedRecuperada, sinCoberturaAhora } from './offline/redEstado'

export default function PlayerApp() {
  const user = getPlayerNameFromLocation() || getUserFromUrl()
  const { locale } = useI18n()
  const N = locale === 'gl' ? NOTICES.gl : NOTICES.es
  const NRef = useRef(N)
  NRef.current = N

  const [state, setState] = useState<LoadState>({ status: 'idle' })

  /**
   * Elegir personaje, ANTES de la pantalla de carga.
   *
   * `comprobando`: se pregunta al servidor (2,5 s como mucho) si ya elegiste.
   * `primera`: no has elegido, el selector sale a pantalla completa antes de
   * cualquier otra cosa (ni carga ni permisos). `cambiar`: lo pediste tú, desde
   * Herramientas o tocándote en el mapa. Quien ya eligió no ve nada solo.
   */
  const [eleccion, setEleccion] = useState<'comprobando' | 'primera' | 'cambiar' | null>(() =>
    user && !personajeLocal(user) ? 'comprobando' : null
  )
  const eleccionBloqueaLaEntrada = eleccion === 'comprobando' || eleccion === 'primera'
  /** El menú de gestos que sale al tocarte en el mapa con tu avatar 3D a la vista. */
  const [menuDeGestos, setMenuDeGestos] = useState(false)
  // La caja negra de la partida (ver registro/bitacora.ts): desde el primer momento, con o sin red.
  useEffect(() => {
    if (user) instalarBitacora(user, typeof __SAGA_VERSION__ === 'string' ? __SAGA_VERSION__ : '')
  }, [user])
  useEffect(() => {
    const alPedir = () => setMenuDeGestos(true)
    window.addEventListener(EVENTO_MENU_DE_GESTOS, alPedir)
    return () => window.removeEventListener(EVENTO_MENU_DE_GESTOS, alPedir)
  }, [])
  useEffect(() => {
    if (!user) return undefined
    const alPedir = () => setEleccion((previa) => (previa === null ? 'cambiar' : previa))
    window.addEventListener(EVENTO_ELEGIR_PERSONAJE, alPedir)
    return () => window.removeEventListener(EVENTO_ELEGIR_PERSONAJE, alPedir)
  }, [user])
  useEffect(() => {
    if (eleccion !== 'comprobando') return undefined
    let cancelado = false
    void (async () => {
      let servidor: 'elegido' | 'sin-elegir' | 'sin-respuesta' = 'sin-respuesta'
      try {
        const estado = leerEstadoDePersonaje(await fetchEstadoPersonaje(user))
        if (estado) {
          servidor = estado.character_chosen ? 'elegido' : 'sin-elegir'
          if (estado.character_chosen && estado.avatar) recordarPersonajeLocal(user, estado.avatar)
        }
      } catch {
        // Sin cobertura: se deja elegir en local y se sube luego; no se bloquea la entrada.
      }
      if (cancelado) return
      setEleccion(
        debeMostrarseLaEleccion({ local: personajeLocal(user), servidor }) ? 'primera' : null
      )
    })()
    return () => {
      cancelado = true
    }
  }, [eleccion, user])
  // La carga inicial descarga teselas y puede tardar. Mientras tanto el
  // refresco periódico NO debe promover a 'ready': hacerlo mostraba la pantalla
  // de juego unos segundos y después volvía a la de carga.
  const initialLoadDoneRef = useRef(false)

  /**
   * La partida que se está viendo ahora mismo, legible desde los efectos.
   *
   * Los ciclos de refresco viven en efectos con sus propias dependencias, así
   * que el `state` que ven es el del momento en que se montaron. Para decidir
   * si un nivel que llega es un avance o un retroceso hace falta el de verdad.
   */
  const payloadRef = useRef<PlayerGamePayload | null>(null)

  /**
   * Coordina el refresco pesado (`pedirPartida`, ~214 KB) con el latido
   * ligero de cada 30 s.
   *
   * Antes los dos vivían en intervalos de 30 s independientes: el refresco
   * pesado se pedía siempre, tocase lo que tocase, mientras que el latido ya
   * traía consigo `live_status.level`/`.finished` (ver /api/heartbeat) sin que
   * nadie lo aprovechara. Con muchos jugadores a la vez eso es la mayor parte
   * del ancho de banda que satura el servidor, no la CPU.
   *
   * Ahora el latido, que es barato, avisa aquí si el nivel del servidor
   * cambió; el refresco pesado solo se dispara cuando hace falta de verdad
   * (avanzó un nodo, terminó la misión) o como red de seguridad cada
   * `HEAVY_REFRESH_MIN_INTERVAL_MS` por si algo se edita desde admin sin que
   * cambie el nivel (mensajes, objetos entregados a mano).
   */
  const heavyRefreshDueRef = useRef(false)
  const lastHeavyRefreshAtRef = useRef(0)

  /**
   * Desde cuándo se espera una posición en el nodo actual.
   *
   * ⚠️ Va AQUÍ, con el resto de hooks y antes de cualquier `return` temprano.
   * Estuvo un rato más abajo, después de los returns de carga y error, y eso
   * hace que el número de hooks cambie entre un render y otro: React tira la
   * aplicación entera con el error 310 y el jugador ve la pantalla de fallo.
   * Cualquier hook nuevo va arriba, sin excepción.
   */
  const esperandoGpsRef = useRef<{ nodo: string; desde: number } | null>(null)
  const [showPrologue, setShowPrologue] = useState(false)
  // Empieza en false: si hay mission_launch_at, la cortina se ve desde el
  // primer render y MissionLockScreen decide en su propio efecto si ya tocaba
  // o no -sin eso habría un parpadeo con el mapa de fondo antes de taparlo.
  const [missionUnlocked, setMissionUnlocked] = useState(false)

  /**
   * El prólogo se enseña SIEMPRE que se entra estando en el primer nodo.
   *
   * Antes se guardaba una marca en el móvil para no repetirlo, pero el día de
   * la ruta la gente abre y cierra la app varias veces antes de salir, y el
   * que la cerraba se quedaba sin saber de qué iba la misión. Mientras no se
   * haya superado el primer nodo, entrar significa ver el prólogo; una vez
   * dentro de la travesía ya no vuelve a aparecer.
   */
  const prologoLanzadoRef = useRef(false)

  useEffect(() => {
    if (state.status !== 'ready') return
    if (prologoLanzadoRef.current) return

    const level = Number(state.payload.level ?? 0)
    if (level !== 0 || state.payload.finished) return

    prologoLanzadoRef.current = true
    setShowPrologue(true)
  }, [state])

  /**
   * El tema, en cuanto la partida está cargada.
   *
   * Esto leía `getCachedPublicConfig()`, o sea la copia guardada en el móvil.
   * Un jugador que abre la aplicación por PRIMERA vez no tiene esa copia
   * todavía, asi que se quedaba con el tema de respaldo aunque la misión
   * dijera otro, y sólo se corregía en una carga posterior.
   *
   * Comprobado en el banco de ensayo, en una carga limpia: `body.className`
   * salía `theme-glass` con la misión puesta en `flame-red`.
   *
   * `state.config` es lo que acaba de traer el servidor. La copia guardada
   * sólo vale de respaldo, para cuando se abre sin cobertura.
   */
  useEffect(() => {
    if (state.status !== 'ready') return
    aplicarTema(state.config?.player_theme ?? getCachedPublicConfig()?.player_theme)
  }, [state])

  /**
   * 5.59.5: mientras se juega, el color de la página para el móvil es SIEMPRE el verde casi negro de antes.
   * iOS 26 funde ese color bajo la hora y la batería por encima del mapa; con el azul del tema Ría se veía un
   * degradado azul que tapaba el mapa y la barra. Con un color tan oscuro casi no se nota (como antes de 5.59).
   * Al salir del juego vuelve el del tema.
   */
  useEffect(() => {
    if (state.status !== 'ready') return undefined
    const metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
    const antes = metas.map((meta) => meta.content)
    metas.forEach((meta) => {
      meta.content = '#16211a' // no-tema: el color oscuro de siempre bajo la barra de estado
    })
    return () => metas.forEach((meta, i) => (meta.content = antes[i]))
  }, [state.status])

  const [activeStageIntro, setActiveStageIntro] = useState(false)
  const [activePanel, setActivePanel] = useState<PlayerPanel>(null)
  const [interactionOpen, setInteractionOpen] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const submitLockRef = useRef(false)
  const [localDebugEnabled, setLocalDebugEnabled] = useState(false)
  const [localDebugPosition, setLocalDebugPosition] = useState<{ lat: number; lon: number } | null>(
    null
  )
  const [followPlayer, setFollowPlayerState] = useState(true)
  const followPlayerRef = useRef(true)
  function setFollowPlayer(val: boolean | ((curr: boolean) => boolean)) {
    setFollowPlayerState((current) => {
      const next = typeof val === 'function' ? val(current) : val
      followPlayerRef.current = next
      return next
    })
  }
  const [focusRequest, setFocusRequest] = useState<FocusRequest>(null)
  const [routeOverviewActive, setRouteOverviewActive] = useState(false)

  /**
   * Cámara inclinada del mapa WebGL.
   *
   * Vive aquí y no dentro del mapa porque el botón está en la fila de
   * iconos, con la cámara, la clasificación y el resto: ahí es donde el
   * jugador busca los mandos del mapa. Flotando suelto sobre el mapa se
   * veía descolgado del diseño.
   */
  const [mapaTresD, setMapaTresD] = useState(true)
  /** Rumbo del mapa 3D: cuando no es 0, la aguja del botón de encuadre gira. */
  const [rumboMapa, setRumboMapa] = useState(0)
  const [uiNotice, setUiNotice] = useState<UiNotice>(null)
  const [uiQuiet, setUiQuiet] = useState<QuietNoticeData>(null)
  const [overlayState, setOverlayState] = useState<OverlayState>(null)
  const [dismissedFinishScreen, setDismissedFinishScreen] = useState(false)
  const toolsOpen = usePlayerStore((s) => s.toolsOpen)
  const setToolsOpen = usePlayerStore((s) => s.setToolsOpen)
  const rankingOpen = usePlayerStore((s) => s.rankingOpen)
  const setRankingOpen = usePlayerStore((s) => s.setRankingOpen)

  const addTrackerPoint = useGpsTracker((s) => s.addPoint)
  // En el store compartido, no en un useState suelto: los minijuegos de
  // equipo -Relevo de Equipo- necesitan saber dónde va el resto del grupo,
  // y antes no había forma de que llegaran hasta ahí. Ver la nota en
  // usePlayerStore.ts.
  const teamProfiles = usePlayerStore((s) => s.teamProfiles)
  const setTeamProfiles = usePlayerStore((s) => s.setTeamProfiles)

  // La mochila vive en localStorage y cambia sin que React se entere (al forjar
  // en la mesa de trabajo o al recoger un objeto). Sin este latido, el botón del
  // nodo final seguía diciendo "falta un objeto" después de haber forjado el
  // fabricado, hasta recargar. Mismo intervalo que usa la mesa de trabajo.
  //
  // Este `setInventoryTick` re-renderiza TODO PlayerApp -es el componente que
  // dibuja la pantalla entera-, cada vez que salta. A 2s son 30 veces por
  // minuto, de fondo, jugando o no. El mapa está protegido de esto -tiene su
  // propio filtro que evita redibujarse si sus props no cambian de verdad-,
  // pero el resto del árbol sí se recalcula entero cada vez. Subido a 4s: la
  // mochila sigue actualizándose casi al instante desde su propio intervalo
  // (misma nota, mesa de trabajo), así que este solo es una red de seguridad
  // por si acaso, y no hace falta que sea tan frecuente.
  //
  // Dicho sin adornar: esto es un candidato a la sensación de lentitud, no
  // una prueba. Reduce trabajo de fondo, medible; que el móvil "se sienta
  // más fluido" solo se confirma jugando de verdad, no leyendo código.
  const [inventoryTick, setInventoryTick] = useState(0)
  useEffect(() => {
    const bump = () => setInventoryTick((value) => value + 1)
    // Revisión 19/10 de batería: 15 s. Es sólo la red de seguridad (la mochila avisa por su cuenta y por `storage`).
    const id = window.setInterval(bump, 15_000)
    window.addEventListener('storage', bump)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('storage', bump)
    }
  }, [])

  const offlinePrepVisible = usePlayerStore((s) => s.offlinePrepVisible)
  const setOfflinePrepVisible = usePlayerStore((s) => s.setOfflinePrepVisible)
  const [offlineSummary, setOfflineSummary] = useState<OfflineMissionSummary | null>(null)
  /**
   * ¿Tiene el móvil TODO para jugar sin cobertura: la app (mapa, minijuegos,
   * paneles), la misión y el mapa?
   *
   * `null` = aún sin comprobar. Lo fija la comprobación de la entrada o
   * «Prepararse»: guardar la misión y dejar sin bajar el paquete de un minijuego
   * sólo se descubriría en el monte, así que no basta con que haya misión.
   */
  const [offlineListo, setOfflineListo] = useState<boolean | null>(null)
  /** Sin cobertura: qué tiene de malo lo guardado con lo que se entró. */
  const [avisoGuardado, setAvisoGuardado] = useState<EstadoDeLoGuardado | null>(null)
  const [avisoGuardadoCerrado, setAvisoGuardadoCerrado] = useState(false)
  /** Hora del móvil a la que llegó la configuración, para la cortina de inicio. */
  const [configRecibidaEn, setConfigRecibidaEn] = useState<number | null>(null)
  /** «Entrar igualmente» de la pantalla de carga. */
  const entrarIgualmenteRef = useRef(false)
  /** Cuántas veces se pidió «Reintentar» en la pantalla de carga. */
  const reintentosDeCargaRef = useRef(0)
  /** La configuración de ahora, legible desde los ciclos de refresco. */
  const configRef = useRef<PublicConfig | null>(null)
  /**
   * Algo abierto (hoja, minijuego, cámara, envío, descarga) que una recarga
   * cortaría. Lo lee `recargaSegura`; mientras la partida no está lista, "sí".
   */
  const algoAbiertoRef = useRef(true)

  const browserGpsPosition = usePlayerStore((s) => s.gpsPosition)
  const setBrowserGpsPosition = usePlayerStore((s) => s.setGpsPosition)
  const browserGpsStatus = usePlayerStore((s) => s.gpsStatus)
  const setBrowserGpsStatus = usePlayerStore((s) => s.setGpsStatus)
  const browserGpsStatusRef = useRef<PlayerGpsStatus>(browserGpsStatus)
  useEffect(() => {
    browserGpsStatusRef.current = browserGpsStatus
  }, [browserGpsStatus])
  const browserGpsFresh = usePlayerStore((s) => s.gpsFresh)
  const setBrowserGpsFresh = usePlayerStore((s) => s.setGpsFresh)
  const browserGpsAccuracy = usePlayerStore((s) => s.gpsAccuracy)
  const setBrowserGpsAccuracy = usePlayerStore((s) => s.setGpsAccuracy)
  const browserGpsCapturedAt = usePlayerStore((s) => s.gpsCapturedAt)
  const setBrowserGpsCapturedAt = usePlayerStore((s) => s.setGpsCapturedAt)
  const [quickQrOpenSignal, setQuickQrOpenSignal] = useState(0)
  // Paso de "usar el objeto" en los nodos que exigen llevar una pieza.
  const [useItemPrompt, setUseItemPrompt] = useState<{ label: string; itemId: string } | null>(null)
  const usedItemStagesRef = useRef<Set<string>>(new Set())
  // Nodos cuya historia ya se enseñó. En el nodo final el texto volvía a
  // saltar cada vez que se entraba al mosaico, tapando el juego una y otra vez.
  const introMostradaRef = useRef<Set<string>>(new Set())
  /**
   * Las fotos de campo, con su propio ciclo. Ver hooks/useFotosDeCampo.ts.
   *
   * Eran cuatro estados, un ciclo de 15 s, un escuchador y tres funciones
   * repartidos por este fichero. Aparte se leen de un vistazo, y de paso se ve
   * lo que hacen: llevan DOS listas, las que ya subieron y las que van de
   * camino, y las pintan juntas.
   */
  const fotos = useFotosDeCampo(user)
  const fieldProofs = fotos.delServidor
  const fotosPendentes = fotos.pendientes
  const repasarFotosPendentes = fotos.repasarPendientes
  const setFieldProofs = fotos.setDelServidor

  const [fieldCameraOpen, setFieldCameraOpen] = useState(false)
  const [selectedFieldProofs, setSelectedFieldProofs] = useState<FieldProof[]>([])
  const [fieldPhotoUploading, setFieldPhotoUploading] = useState(false)
  const [hideInsecureNotice, setHideInsecureNotice] = useState(false)
  const isSecure = typeof window !== 'undefined' ? window.isSecureContext : true
  const [, setMapRefreshToken] = useState(0)
  // Removed gpsLoaded state and 20s timeout

  const noticeTimerRef = useRef<number | null>(null)
  const quietTimerRef = useRef<number | null>(null)
  const overlayTimerRef = useRef<number | null>(null)
  const gpsWatchRef = useRef<number | null>(null)
  const gpsCenteredRef = useRef(false)
  const gpsNoticeShownRef = useRef(false)

  /**
   * De precisión (chip GPS) a por red, y vuelta, según lo que responda.
   *
   * En el monte, bajo árboles o entre paredes de piedra, el chip GPS puede
   * no conseguir un fix NUNCA -no es lento, no llega-, mientras que la
   * ubicación por red (wifi/antena, mucho menos precisa) sí suele
   * responder. Antes `enableHighAccuracy: true` era la única vía: un
   * TIMEOUT (código 3) se trataba siempre como "sigue buscando", nunca
   * como "prueba otra cosa". El síntoma real reportado: varios jugadores
   * con el permiso YA concedido y sin ubicación en toda la ruta, en zona
   * de monte cerrado.
   */
  const gpsTimeoutsSeguidosRef = useRef(0)
  /**
   * 'barato' = sin precisión porque el nodo queda lejos (elegido, no fallo); 'por_red' = el preciso falló.
   * Revisión 19/10 de batería: antes los dos eran 'por_red' y el intervalo de 90 s relanzaba el GPS de
   * precisión cada minuto y medio durante todo el camino lejos de los nodos.
   */
  const gpsModoRef = useRef<'preciso' | 'barato' | 'por_red'>('preciso')
  /** Último fix publicado al estado (revisión 19/10 de batería: no se re-renderiza la app por cada fix). */
  const ultimoFixPublicadoRef = useRef<{
    lat: number
    lon: number
    precision: number | null
    t: number
  } | null>(null)
  const gpsAvisoModoRef = useRef(false)
  const gpsReintentoPrecisoTimerRef = useRef<number | null>(null)

  /**
   * Batería: el chip GPS de precisión (`enableHighAccuracy: true`) en
   * `watchPosition` continuo es lo que más consume, con diferencia, de
   * toda la app. La mayor parte de una ruta se anda LEJOS de cualquier
   * nodo -no hace falta precisión de satélite para saber que quedan 800m,
   * solo hace falta saberlo, no acertar el metro-. Solo al acercarse de
   * verdad (radio de nodo típico: 50m, aquí 250m de margen) hace falta la
   * precisión que sí gasta batería. `null` -sin nodo o sin fix todavía- se
   * trata como "lejos": mejor arrancar en modo barato y subir a preciso en
   * cuanto haya un primer punto de referencia, que arrancar gastando de más
   * sin necesidad.
   */
  const DISTANCIA_MODO_PRECISO_M = 250
  const distanciaAlNodoRef = useRef<number | null>(null)
  const handleRequestLiveGpsRef = useRef<
    ((options?: { silent?: boolean; forceFocus?: boolean }) => Promise<void>) | null
  >(null)
  const prevTeamStatusRef = useRef<Record<string, string>>({})

  /**
   * Permisos de cámara y de movimiento, pedidos ANTES de salir.
   *
   * Los pedía cada juego la primera vez que hacía falta: en mitad del monte, con
   * el cronómetro corriendo y el aviso del sistema tapando el reto. En iOS el
   * permiso de movimiento sólo se puede pedir desde un toque del jugador, así
   * que va detrás de un botón aquí, en la pantalla de preparación.
   */
  /**
   * Cámara y movimiento, cada uno por su lado.
   *
   * Iban juntos: se pedían los dos de golpe y sólo se daban por buenos si los
   * dos salían bien. Conceder el movimiento no quitaba la fila porque la cámara
   * había fallado, y encima saltaba un aviso arriba diciendo que faltaba la
   * cámara cuando lo que acababas de conceder era el movimiento. Separados, cada
   * uno se pide con su botón y se apaga en cuanto está.
   */
  const permisos = usePermisos()
  const permisoCamara = permisos.camara
  const permisoMovimiento = permisos.movimiento
  const prepCerrada = permisos.prepCerrada

  /**
   * ¿Queda algo que pedir antes de salir al monte?
   *
   * Se calcula AQUI y no dentro del render del juego porque quien lo
   * necesita es el velo de la pantalla de carga, que se decide mucho antes
   * de que exista `payload`. Mientras esto sea cierto, la carga NO se funde:
   * los permisos se piden encima de ella, y lo que aparece al fundirse ya es
   * el mapa hecho. Antes se pedian despues, y se veia el mapa en blanco por
   * detras de la tarjeta.
   */
  /**
   * Con `!permisos.comprobado` delante: mientras la comprobacion asincrona de
   * camara/movimiento no ha terminado, esto se cuenta como "no pendiente" a
   * proposito -no como "ya concedido"-. Es lo que hace que la tarjeta no
   * llegue a pintarse con la cuenta vieja: para cuando `comprobado` pasa a
   * true, `permisoCamara`/`permisoMovimiento` YA tienen su valor de verdad,
   * asi que el primer render que se ve es el definitivo, sin correccion
   * despues.
   */
  const permisosPendientes =
    permisos.comprobado &&
    !prepCerrada &&
    (offlinePrepVisible || permisoMovimiento !== 'ok' || permisoCamara !== 'ok')
  const setPrepCerrada = permisos.setPrepCerrada
  const pedirCamara = permisos.pedirCamara
  const pedirMovimiento = permisos.pedirMovimiento

  /**
   * «Prepararse antes de salir».
   *
   * La MISMA comprobación y descarga que la pantalla de carga de la entrada
   * (app, misión y mapa, cada una con su barra), en la misma pantalla, más los
   * permisos que sólo se pueden pedir con el jugador delante — el micrófono, el
   * espacio persistente — y la lista final. Respeta la cola pendiente: bajar la
   * misión no hace retroceder a quien ha jugado sin cobertura.
   */
  const preparacion = usePreparacion({
    user,
    playerUrl: `/player/${encodeURIComponent(user)}`,
    payloadEnPantalla: () => payloadRef.current,
    alTerminar: (resultado) => {
      if (!resultado.payload || !resultado.config) return
      const payloadNuevo = resultado.payload
      const configNueva = resultado.config

      setOfflineListo(resultado.faltan.length === 0)
      setConfigRecibidaEn(resultado.configRecibidaEn)
      setState((prev) =>
        prev.status === 'ready'
          ? { status: 'ready', payload: payloadNuevo, config: configNueva }
          : prev
      )
      setMapRefreshToken((value) => value + 1)
      void getOfflineMissionSummary(payloadNuevo.user || user)
        .then(setOfflineSummary)
        .catch(() => undefined)

      if (resultado.faltan.length === 0) showNotice(N.preparacionCompleta, 'success')
    },
  })

  // El idioma de la misión lo decide el admin en la configuración. Sin esto la
  // app arrancaba siempre en castellano: la historia salía en gallego y los
  // botones en castellano, y cada jugador tenía que entrar en Herramientas a
  // cambiarlo. Lo que el jugador elija a mano sigue mandando.
  const idiomaDeLaMision = state.status === 'ready' ? state.config?.ui_lang : undefined
  useEffect(() => {
    adoptarIdiomaDeLaMision(idiomaDeLaMision)
  }, [idiomaDeLaMision])

  const isPhone = typeof window !== 'undefined' ? window.innerWidth <= 560 : false

  /**
   * Alto REAL de la tarjeta inferior (Mochila/Herramientas + el texto de
   * ayuda debajo del botón principal), para que la barra de iconos de
   * arriba (foto/historia/clasificación) se coloque justo encima -nunca
   * pisándola-, sea cual sea el largo del mensaje de ayuda de este nodo.
   *
   * Antes ese hueco era un número fijo (138px), calibrado para un mensaje
   * corto: con una indicación larga la tarjeta crece más de esos 138px y
   * su borde de arriba tocaba -o tapaba- los iconos, que ni se enteran de
   * cuánto mide la tarjeta porque están posicionados aparte.
   */
  const [hudBottomHeight, setHudBottomHeight] = useState<number | null>(null)

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined

    let frame = 0
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      // rAF: ResizeObserver puede disparar varias veces por el mismo cambio
      // de layout; con setState directo ahí dentro, React avisaba de
      // actualizaciones en cascada dentro del propio observador.
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        setHudBottomHeight(Math.round(entry.contentRect.height))
      })
    })

    const elemento = document.querySelector('[data-saga-player-hud="bottom"]')
    if (elemento) observer.observe(elemento)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
    // state.status, no [] a secas: en el primer montaje real la app está en
    // 'loading' -pantalla de carga del mapa, sin PlayerHud todavía en el
    // DOM- y el querySelector no encuentra nada. Sin este disparador, el
    // observador se quedaba enganchado a nada para siempre y la altura no
    // se medía jamás. Una vez engachado a 'ready' no hace falta reenganchar
    // por cambiar de nodo: el propio observador sigue avisando solo.
  }, [state.status])

  /**
   * Cada 90s, en los dos sentidos -sube a preciso si está cerca y en modo
   * barato, baja a barato si está lejos y en modo preciso-. Los dos casos
   * leen refs (`gpsModoRef`, `distanciaAlNodoRef`), nunca una const del
   * render: por eso este efecto puede vivir aquí, antes de cualquier
   * "return" temprano, sin depender de que el componente ya esté 'ready'.
   *
   * Subir: si se cayó a ubicación por red, probar de vez en cuando si el
   * GPS de precisión ya responde -el jugador puede haber salido del monte
   * cerrado desde entonces-. `handleRequestLiveGps` ya limpia el watch
   * actual y arranca uno de precisión desde cero cada vez que se llama.
   *
   * Bajar: ahorra batería de forma activa, no sólo como reacción a un
   * fallo. 400m de margen -no los mismos 250 de subir- para no oscilar de
   * modo cerca del borde, y para no pelearse con un fallback a por_red por
   * fallo real cerca de un nodo con cobertura mala.
   */
  useEffect(() => {
    const intervalo = window.setInterval(() => {
      const distancia = distanciaAlNodoRef.current
      // Por fallo, se reintenta siempre; en barato (lejos a propósito), si ya está cerca, no se sabe, o la ubicación
      // barata NO está funcionando (posición de más de 100 m de error o sin llegar hace un minuto). Esto último es el
      // monte en modo avión: sin wifi ni antena la ubicación barata puede no dar nada, y sin una lectura precisa de vez
      // en cuando el móvil nunca sabría que se acerca al nodo (revisión 19/10: el ahorro de batería no puede dejar a
      // nadie sin poder abrir un nodo).
      const fix = ultimoFixPublicadoRef.current
      const baratoNoVale = !fix || Date.now() - fix.t > 60_000 || (fix.precision ?? Infinity) > 100
      if (
        gpsModoRef.current === 'por_red' ||
        (gpsModoRef.current === 'barato' &&
          (distancia === null || distancia <= DISTANCIA_MODO_PRECISO_M || baratoNoVale))
      ) {
        void handleRequestLiveGpsRef.current?.({ silent: true })
        return
      }
      if (gpsModoRef.current === 'preciso' && distancia !== null && distancia > 400) {
        void handleRequestLiveGpsRef.current?.({ silent: true })
      }
    }, 90000)
    return () => window.clearInterval(intervalo)
  }, [])

  // Movida aquí desde la zona 'ready' -offlinePrepState/offlineSummary ya
  // están disponibles desde el principio, no hacía falta esperar-. Antes
  // esto se decidía A MANO dentro del callback de watchPosition
  // (handleRequestLiveGps más abajo): en cuanto llegaba GPS fresco, si ya
  // había misión offline, cerrar el panel "antes de salir". Leer una
  // variable de fuera del propio callback ahí dentro disparaba en
  // producción "Cannot access 'X' before initialization" en cada
  // actualización de posición -reproducido de forma determinista, y
  // persistente pasara lo que pasara con el nombre, el tipo de declaración
  // o el minificador-. Como efecto normal de React, reaccionando al mismo
  // cambio de estado (`browserGpsFresh`) en vez de leerlo a mano dentro de
  // una API nativa del navegador, el problema desaparece del todo.
  //
  // «Hay misión offline» = la comprobación de la entrada o de «Prepararse» dice
  // que app, misión y mapa están al día. Antes de que haya comprobación, basta
  // con que haya paquete guardado.
  const hasOfflineMission = offlineListo ?? Boolean(offlineSummary?.hasPack)
  // Lo que enseña la fila «Misión offline» de la tarjeta de permisos.
  const offlinePrepState: 'idle' | 'saving' | 'saved' | 'error' =
    preparacion.fase === 'corriendo'
      ? 'saving'
      : preparacion.fase === 'fallo'
        ? 'error'
        : hasOfflineMission
          ? 'saved'
          : 'idle'
  useEffect(() => {
    if (browserGpsFresh && hasOfflineMission) setOfflinePrepVisible(false)
  }, [browserGpsFresh, hasOfflineMission])

  // Una versión nueva (vigilante de versión, service worker nuevo) se aplica
  // cuando no hay nada abierto que cortar: ver offline/recargaSegura.ts.
  useEffect(() => {
    registrarQuienPuedeRecargar(() => !algoAbiertoRef.current)
    return () => registrarQuienPuedeRecargar(null)
  }, [])

  useEffect(() => {
    // Registrar el service worker NO baja nada (la instalación es mínima): lo
    // que hay que tener guardado lo baja la pantalla de carga, con barra.
    void registerPlayerServiceWorker()

    const storedGps = readStoredGpsPosition(user)
    if (storedGps) {
      setBrowserGpsPosition(storedGps)
      setBrowserGpsStatus('stale')
      setBrowserGpsFresh(false)
      setBrowserGpsAccuracy(typeof storedGps.accuracy === 'number' ? storedGps.accuracy : null)
      setBrowserGpsCapturedAt(null)
      // La ubicación almacenada sirve como respaldo,
      // pero nunca debe centrar el mapa al arrancar.
      setFollowPlayer(true)
      gpsCenteredRef.current = false
    }

    if (hasRememberedGpsReady(user)) {
      setOfflinePrepVisible(false)
    }

    /**
     * Arranque del GPS al abrir la app.
     *
     * Antes se lanzaba a ciegas 300 ms después de montar, en silencio. Si el
     * navegador no lo concedía en ese momento —lo normal cuando el permiso está
     * en "preguntar", porque muchos navegadores sólo enseñan el aviso si lo pide
     * un toque del jugador— fallaba sin decir nada: se entraba al juego sin
     * flecha y sin líneas, y sólo aparecía al ir a Herramientas y darle a
     * Activar GPS, que sí es un toque.
     *
     * Ahora se mira primero si el permiso YA está concedido. Si lo está, se
     * arranca solo y no hay aviso ninguno. Si no, se deja la pantalla de
     * preparación a la vista para que el jugador lo conceda con un toque.
     */
    let cancelado = false

    async function arrancarUbicacion() {
      const permisos = navigator.permissions
      if (!permisos?.query) {
        // Sin forma de consultar: se intenta igual, como hasta ahora.
        window.setTimeout(() => {
          if (!cancelado) void handleRequestLiveGps({ silent: true, forceFocus: true })
        }, 300)
        return
      }

      try {
        const estado = await permisos.query({ name: 'geolocation' as PermissionName })
        if (cancelado) return

        if (estado.state === 'granted') {
          void handleRequestLiveGps({ silent: true, forceFocus: true })
        } else {
          // Hace falta un toque: que se vea el botón en vez de fallar callando.
          setOfflinePrepVisible(true)
        }

        estado.addEventListener?.('change', () => {
          if (!cancelado && estado.state === 'granted') {
            void handleRequestLiveGps({ silent: true, forceFocus: true })
          }
        })
      } catch {
        window.setTimeout(() => {
          if (!cancelado) void handleRequestLiveGps({ silent: true, forceFocus: true })
        }, 300)
      }
    }

    void arrancarUbicacion()

    return () => {
      cancelado = true
    }
  }, [user])

  /**
   * La entrada: UNA comprobación de lo que tiene el móvil frente a lo último
   * publicado, parte por parte — app, misión y mapa —, y sólo se baja lo que
   * falta o ha cambiado.
   *
   * Con cobertura y algo que bajar sale la pantalla de carga, con una barra por
   * parte, y no se entra hasta tenerlo todo (o hasta pulsar «Entrar igualmente»,
   * que avisa de que no está listo para jugar sin cobertura). Si nada cambió se
   * entra en un par de segundos, sin pantalla. Sin cobertura se entra directo con
   * lo guardado, diciendo si está incompleto o viejo.
   *
   * Todo lo que se baja, se baja AQUÍ. Ya no queda nada bajando de fondo mientras
   * se juega: ni el mapa, ni la app, ni las fotos de campo.
   */
  useEffect(() => {
    let cancelled = false
    entrarIgualmenteRef.current = false

    async function run() {
      try {
        /**
         * Sin numeros falsos.
         *
         * Aqui se mandaba un progreso de 0 sobre 100, asi que la pantalla
         * enseñaba un 0% clavado mientras en realidad iba trabajando: parecia
         * colgada, sobre todo la primera vez, que es justo la que mas tarda.
         * Sin progreso la barra va en modo indeterminado, que si dice la
         * verdad: esto avanza, pero todavia no se cuanto queda.
         */
        setState({
          status: 'loading',
          mapProgress: { done: 0, total: 0, detail: 'Conectando con la misión…' },
        })

        const resultado = await cargarTodo(user, {
          modo: 'entrada',
          playerUrl: `/player/${encodeURIComponent(user)}`,
          alCambiar: (estado, detalle) => {
            if (cancelled) return
            setState({
              status: 'loading',
              mapProgress: { done: 0, total: 0, detail: detalle || 'Preparando la misión…' },
              carga: estado ?? undefined,
            })
          },
          alConocerConfig: (configConocida) => {
            // El tema, en cuanto se sabe cuál es: lo que viene después puede
            // tardar minutos la primera vez y no puede pasarse con el equivocado.
            if (!cancelled) aplicarTema(configConocida.player_theme)
          },
          cancelado: () => cancelled,
          entrarIgualmente: () => entrarIgualmenteRef.current,
          reintentos: () => reintentosDeCargaRef.current,
          payloadEnPantalla: () => payloadRef.current,
        })

        if (cancelled || !resultado.payload || !resultado.config) return

        // El tema, en cuanto se sabe cuál es (la misión pudo cambiarlo).
        aplicarTema(resultado.config.player_theme)

        setConfigRecibidaEn(resultado.configRecibidaEn)
        setAvisoGuardado(
          resultado.loGuardado && !resultado.loGuardado.todoEnOrden ? resultado.loGuardado : null
        )
        setOfflineListo(
          resultado.cobertura
            ? resultado.faltan.length === 0
            : Boolean(resultado.loGuardado?.todoEnOrden)
        )

        initialLoadDoneRef.current = true
        setState({ status: 'ready', payload: resultado.payload, config: resultado.config })

        if (resultado.entroIgualmente) {
          const textos = NRef.current
          showNotice(
            textos.entraSinTerminar(
              resultado.faltan.map((id) => textos.partesDeLaCarga[id]).join(', ')
            ),
            'warn'
          )
        }
      } catch (error) {
        // Sin cobertura y sin nada guardado no hay con qué entrar.
        const message = error instanceof Error ? error.message : 'Unknown load error'

        if (!cancelled) {
          initialLoadDoneRef.current = true
          setState({ status: 'error', message })
        }
      }
    }

    run()

    return () => {
      cancelled = true
    }
  }, [user])

  /**
   * Volvió la red y todavía no se ha avisado de que la cola subió (revisión 19/10). En un ref: el efecto de abajo se
   * rehace al abrir y cerrar retos, y un `let` dentro se perdía.
   */
  const avisarRedOkRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    let running = false

    async function refreshMissionFromServer(options: { force?: boolean } = {}) {
      if (running) return
      // No pisar la carga inicial (descarga de teselas) con un 'ready'.
      if (!initialLoadDoneRef.current) return
      if (interactionOpen || submitting) return

      /**
       * Con la pantalla apagada la cola SI sube; lo que no se hace es el
       * refresco pesado.
       *
       * Antes este `return` cortaba las dos cosas a la vez, y medido el
       * 2026-08-17 eso significaba que un movil en el bolsillo no subia nada:
       * ocho segundos con red perfecta y servidor sano, el servidor en 0 y el
       * movil en 1. Solo se reconciliaba al volver a mirar la pantalla. Quien
       * acaba la ruta y guarda el movil podia dejar su tiempo sin registrar
       * todo el dia.
       *
       * Pero no son dos cosas del mismo precio: vaciar la cola es un POST
       * diminuto -y con la cola vacia, ni eso-, mientras que `pedirPartida` son
       * 214 KB. Lo caro se salta; lo barato, no.
       *
       * OJO CON LO QUE ESTO NO ARREGLA: si el navegador CONGELA la pagina -app
       * en segundo plano un rato largo en Android- aqui no corre nada, ni esto
       * ni ninguna otra cosa. Para ese caso hace falta Background Sync de
       * verdad, con service worker. Esto cubre la pantalla apagada con la
       * pagina viva, que es el caso corriente al guardarse el movil un momento.
       */
      const oculto = typeof document !== 'undefined' && document.visibilityState !== 'visible'

      running = true

      try {
        /**
         * Primero los nodos completados, y de uno en uno.
         *
         * Estas dos colas iban lanzadas a la vez contra el mismo endpoint. El
         * servidor aplica los avances en el orden en que le llegan, asi que dos
         * peticiones simultaneas se pisaban: el nivel que salia dependia de
         * cual contestase antes. La de IndexedDB es la que lleva los nodos
         * superados, asi que va primera y se espera a que termine.
         */
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          await syncPendingOfflineEvents(user).catch(() => undefined)
          await flushOfflineEvents(user).catch(() => undefined)

          /**
           * La cola ya subió tras volver la red: ahora le toca al resto (revisión 19/10).
           *
           * Antes la caja negra, el aviso de desbloqueos y este ciclo escuchaban 'online' cada uno por su lado y
           * salían todos a la vez por la primera barra que aparecía: los avances del jugador competían con
           * diagnósticos. Ahora sólo este ciclo escucha 'online'; los demás esperan a 'saga:red-ok'.
           */
          // También si una petición llegó tras un fallo de red: iOS a menudo no dispara 'online' al volver la cobertura.
          if (consumirRedRecuperada()) avisarRedOkRef.current = true
          if (avisarRedOkRef.current && (await contarPendientes(user).catch(() => 1)) === 0) {
            avisarRedOkRef.current = false
            window.dispatchEvent(new CustomEvent('saga:red-ok', { detail: { user } }))
          }
        }

        // Hasta aqui llega el movil guardado en el bolsillo. Lo de abajo es
        // para cuando hay alguien mirando.
        if (oculto) return

        /**
         * Repasar tambien las fotos que estaban esperando.
         *
         * Este ciclo no las miraba, asi que una foto guardada sin cobertura se
         * quedaba pintada como pendiente DESPUES de haber subido, junto a la
         * de verdad: la misma foto contada dos veces -"fotos de campo 1/2"-, y
         * ahi se quedaba porque nada volvia a mirarlo.
         *
         * El aviso al subir ya lo arregla al momento; esto es la red por si
         * ese aviso se pierde.
         */
        void repasarFotosPendentes(user)

        // 16/10: era 90 s «por si acaso» (~200 KB cada vez: unos 8 MB por hora y móvil). El latido ya avisa
        // de un nivel o una misión distintos (heavyRefreshDueRef), así que esto queda de red de seguridad.
        const HEAVY_REFRESH_MIN_INTERVAL_MS = 10 * 60_000
        const ahora = Date.now()
        const tocaRefrescoPesado =
          options.force ||
          heavyRefreshDueRef.current ||
          ahora - lastHeavyRefreshAtRef.current >= HEAVY_REFRESH_MIN_INTERVAL_MS
        if (!tocaRefrescoPesado) return
        heavyRefreshDueRef.current = false
        lastHeavyRefreshAtRef.current = ahora

        const partida = await pedirPartidaCompleta(user, { enPartida: true })
        const nextPayload = partida.payload

        // Un reseteo desde administración es la única vez que el servidor puede
        // mandar un nivel más bajo y tener razón. Se obedece por completo: el
        // nivel, la cola de nodos sin subir y la mochila (contrato 4: bajar de
        // nivel o vaciar la mochila también lo suben).
        const huboReset = await aplicarResetDelServidor(user, nextPayload)

        /**
         * En plena partida el nivel no baja salvo por un reseteo.
         *
         * Este ciclo corre cada 30 s, al volver a la app y al recuperar la red:
         * justo los momentos en los que llega una respuesta vieja o a medias.
         * La reconciliación hacia abajo se hace al arrancar la aplicación, que
         * es cuando una respuesta no puede venir atrasada.
         */
        const permitirBajar = huboReset

        // La configuración de la misión no cambia mientras se camina, así que
        // no se vuelve a pedir en cada refresco (vale cinco minutos). Si no
        // llega, se sigue con la que había: la de respaldo no pisa a la buena.
        const nextConfig = await refrescarConfigDeLaMision(configRef.current, user)

        const reconciliado = mantenerNivel(payloadRef.current, nextPayload, permitirBajar)

        // Se guarda lo reconciliado, no lo que dijo el servidor: si no, el
        // paquete offline perdia los nodos hechos sin cobertura y al arrancar
        // la app mandaba a repetirlos.
        await saveMissionPack({
          user: reconciliado.user || user,
          config: nextConfig,
          payload: reconciliado,
          mission_revision: partida.revision,
        }).catch(() => undefined)

        if (!cancelled) {
          setState({ status: 'ready', payload: reconciliado, config: nextConfig })
          setMapRefreshToken((value) => value + 1)
        }
      } catch {
        // Keep the currently loaded mission while offline.
      } finally {
        running = false
      }
    }

    const refresh = () => {
      void refreshMissionFromServer()
    }

    // Al volver la red: la cola sube enseguida, pero la partida completa sólo si toca (el latido avisa si cambió algo).
    // Antes eran DOS refrescos pesados forzados por cada `online`, y con cobertura que va y viene saltan muchos.
    // Revisión 19/10: un solo intento, tras 0-3 s al azar (los quince móviles del grupo recuperan la red a la vez al
    // salir del mismo valle, y además algunos anuncian 'online' antes de que la red sirva). Si aún no va, lo
    // recoge el ciclo de 30 s, y 'saga:red-ok' sale cuando la cola quede subida de verdad.
    const refreshAfterReconnect = () => {
      avisarRedOkRef.current = true
      window.setTimeout(() => void refreshMissionFromServer(), Math.random() * 3000)
    }

    window.addEventListener('focus', refresh)
    window.addEventListener('online', refreshAfterReconnect)
    document.addEventListener('visibilitychange', refresh)

    const intervalId = window.setInterval(refresh, 30000)

    return () => {
      cancelled = true
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refreshAfterReconnect)
      // En `document`, igual que se añadió: con `window` no se quitaba nunca y se acumulaba un oyente más en cada
      // apertura o cierre de reto (auditoría 23/10).
      document.removeEventListener('visibilitychange', refresh)
      window.clearInterval(intervalId)
    }
  }, [user, interactionOpen, submitting])

  /**
   * Pinta la tabla de equipo. La trae el latido, no una petición aparte.
   *
   * Aquí había un ciclo propio pidiendo /api/team cada 5 segundos, en paralelo
   * al latido que ya iba cada 5 segundos: «aquí estoy yo» y «dónde están los
   * demás» son la misma conversación. Medido sobre la misión real: 1 440
   * peticiones por hora y por móvil, tres cuartas partes de todo lo que le
   * llegaba al servidor. Ahora el latido devuelve las dos cosas.
   */
  const aplicarEquipo = (recibidos: TeamProfileLiveStatus[], desdeLoGuardado = false) => {
    // La copia guardada NO se vuelve a guardar: re-guardarla en cada latido
    // fallido le ponía la hora de ahora y nunca caducaba (auditoría T1).
    if (!desdeLoGuardado) cacheTeamProfiles(user, recibidos)
    const profiles = envejecerPresencia(recibidos)

    const prevStatuses = prevTeamStatusRef.current
    profiles.forEach((p) => {
      const oldStatus = prevStatuses[p.user]
      if (oldStatus && oldStatus !== p.status && p.status && !p.is_self) {
        setUiNotice({
          id: Date.now() + Math.random(),
          title: N.progresoDeEquipo,
          message: `${p.display_name || p.user} » ${p.status}`,
          tone: 'success',
        })
        vibrate([10, 30, 10])
      }
      prevStatuses[p.user] = p.status || ''
    })

    setTeamProfiles(profiles)
  }

  const aplicarEquipoRef = useRef(aplicarEquipo)
  aplicarEquipoRef.current = aplicarEquipo

  // El ciclo de las fotos vive en useFotosDeCampo.

  useEffect(() => {
    if (state.status !== 'ready') return

    let cancelled = false

    getOfflineMissionSummary(user)
      .then((summary) => {
        if (!cancelled) {
          setOfflineSummary(summary)

          if (summary?.hasPack && hasRememberedGpsReady(user)) {
            setOfflinePrepVisible(false)
          }
        }
      })
      .catch(() => {
        if (!cancelled) setOfflineSummary(null)
      })

    return () => {
      cancelled = true
    }
  }, [user, state.status, offlinePrepState])

  // Última posición conocida para el latido, sin recrear el temporizador.
  const heartbeatPositionRef = useRef<{ lat: number; lon: number } | null>(null)
  const heartbeatSourceRef = useRef<string>('player')
  // Precisión del fix, en metros. Sólo tiene sentido con GPS real: el modo
  // de depuración pone la posición a mano, no hay "ruido" que medir.
  const gpsAccRef = useRef<number | undefined>(undefined)
  heartbeatPositionRef.current = localDebugPosition || (browserGpsFresh ? browserGpsPosition : null)
  // 'manual' marca explícitamente que esta posición se puso a mano (modo
  // prueba/debug), NUNCA GPS real: el servidor la excluye de la
  // comprobación de velocidad y la anota como nota neutra, no sospecha (ver
  // backend/app/runtime/anti_cheat.py, MANUAL_POSITION_SOURCE).
  heartbeatSourceRef.current = localDebugPosition
    ? 'manual'
    : browserGpsPosition
      ? 'browser_gps'
      : 'player'
  gpsAccRef.current =
    !localDebugPosition && browserGpsFresh ? (browserGpsAccuracy ?? undefined) : undefined

  // La evidencia de cada nodo lleva las últimas posiciones (ver
  // avance/evidencia.ts): se le dice cómo leer la de ahora mismo.
  useEffect(() => {
    registrarProveedorDePosicion(() => {
      const posicion = heartbeatPositionRef.current
      if (!posicion) return null
      return {
        lat: posicion.lat,
        lon: posicion.lon,
        acc: gpsAccRef.current,
        src: heartbeatSourceRef.current === 'manual' ? 'manual' : 'real',
      }
    })
    return () => registrarProveedorDePosicion(null)
  }, [])

  useEffect(() => {
    if (state.status !== 'ready') return

    let intervalId: number | null = null

    async function publishHeartbeat() {
      /**
       * Con la pantalla apagada no se late.
       *
       * En una ruta de tres horas el móvil pasa la mayor parte del tiempo en el
       * bolsillo. El navegador ya frena los temporizadores de fondo, pero no
       * siempre ni en todos: decirlo aquí quita peticiones que no sirven para
       * nada, porque nadie está mirando el mapa. Al volver a la pantalla se
       * manda una enseguida.
       */
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return
      }

      try {
        /**
         * Con la mision terminada NO se manda donde esta la gente.
         *
         * Medido sobre la mision real: de 14 posiciones guardadas, 9 estaban a
         * mas de 3 km de la ruta -hasta 70 km-, y una de hacia poco mas de un
         * dia, con la ruta jugada una semana antes. No eran posiciones de
         * juego: eran casas y trabajos, de gente que abrio la aplicacion para
         * mirar la clasificacion.
         *
         * El latido sigue yendo, porque es lo que trae la tabla del grupo. Lo
         * que deja de ir son las coordenadas. Contra los datos de personas lo
         * que protege de verdad no es el permiso firmado, sino no tener lo que
         * no hace falta.
         */
        const misionRematada = Boolean(payloadRef.current?.finished)
        const effectivePosition = misionRematada ? null : heartbeatPositionRef.current

        // Una muestra por latido, llegue o no: es el rastro que va en la
        // evidencia de los nodos y el que se sube si no hay cobertura.
        if (!misionRematada) anotarMuestraGps(true)

        const respuesta = await sendHeartbeat({
          user,
          ...(effectivePosition
            ? {
                lat: effectivePosition.lat,
                lon: effectivePosition.lon,
                accuracy: gpsAccRef.current,
                heading: rumboParaLatido(performance.now()),
                gps_status: 'ok',
              }
            : {
                gps_status: 'unavailable',
              }),
          source: heartbeatSourceRef.current,
          // Que traiga de vuelta dónde va el resto del grupo.
          equipo: true,
        })

        const profiles = respuesta?.team?.profiles
        if (Array.isArray(profiles)) {
          aplicarEquipoRef.current(profiles)
        }

        // Volvió la red: lo apuntado sin cobertura pasa a la cola de eventos.
        void volcarRastro(user)
        // La radio ya está despierta: la caja negra sube ahora si le toca, no por su cuenta (revisión 19/10).
        trasLatidoBueno()

        // El latido ya trae el nivel real del servidor (ver /api/heartbeat,
        // live_status.level): si no coincide con lo que se está pintando, o
        // si la misión acaba de terminar, el refresco pesado de 214 KB pasa
        // a ser urgente en vez de esperar a la red de seguridad de 90 s.
        const liveStatus = respuesta?.live_status
        const nivelServidor = Number(liveStatus?.level)
        const remataServidor = Boolean(liveStatus?.finished)
        const nivelPintado = Number(payloadRef.current?.level || 0)
        const remataPintado = Boolean(payloadRef.current?.finished)
        if (
          Number.isFinite(nivelServidor) &&
          (nivelServidor !== nivelPintado || remataServidor !== remataPintado)
        ) {
          heavyRefreshDueRef.current = true
        }
        // Y si la misión cambió en el panel (nodos, fotos, mapa): la huella llega en el mismo latido.
        const revisionServidor = respuesta?.mission_revision
        if (revisionServidor && revisionServidor !== payloadRef.current?.mission_revision) {
          heavyRefreshDueRef.current = true
        }
      } catch {
        // Sin cobertura el latido no llega, pero la posición no se pierde: se
        // guarda y se sube en bloque, con su hora, al volver la red.
        if (!payloadRef.current?.finished) apuntarPosicionSinRed(user, anotarMuestraGps(false))

        // Sin cobertura se pinta el último equipo conocido en vez de vaciar la
        // pantalla: los compañeros siguen donde estaban, que es más útil que
        // un mapa en blanco.
        const guardado = getCachedTeamProfiles(user)
        if (guardado.profiles.length) aplicarEquipoRef.current(guardado.profiles, true)
      }
    }

    publishHeartbeat()
    // Con poca cobertura o el ahorro de datos del móvil puesto, la mitad de latidos (16/10).
    intervalId = window.setInterval(publishHeartbeat, conexionAhorradora() ? 60000 : 30000)

    // Volver a la aplicación tiene que refrescar el mapa del grupo al momento,
    // no esperar al siguiente ciclo.
    // Al guardar el móvil, el rastro sin red que esperaba en memoria pasa a la cola guardada: si el sistema congela o
    // mata la pestaña en el bolsillo, se perdían hasta 4 muestras (revisión 19/10).
    const alVolver = () => {
      if (document.visibilityState === 'visible') void publishHeartbeat()
      else void volcarRastro(user)
    }
    const alSalir = () => void volcarRastro(user)
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('pagehide', alSalir)

    return () => {
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('pagehide', alSalir)
      if (intervalId !== null) {
        window.clearInterval(intervalId)
      }
    }
    // OJO con las dependencias: antes entraban aquí la posición y el estado del
    // GPS, así que el efecto se recreaba con CADA lectura del GPS y cada
    // recreación disparaba un latido inmediato. Resultado medido: ~1 petición
    // por segundo y el 60% devolviendo 429 del propio limitador. La posición se
    // lee ahora de un ref, así que el temporizador de 5 s no se reinicia nunca.
  }, [user, state.status])

  useEffect(() => {
    if (!browserGpsFresh || browserGpsCapturedAt === null) {
      return
    }

    const ageMs = Math.max(0, Date.now() - browserGpsCapturedAt)

    const remainingMs = Math.max(1000, 45000 - ageMs)

    const timeoutId = window.setTimeout(() => {
      setBrowserGpsFresh(false)
      setBrowserGpsStatus('stale')
    }, remainingMs)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [browserGpsFresh, browserGpsCapturedAt])

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current)
      }
      if (quietTimerRef.current !== null) {
        window.clearTimeout(quietTimerRef.current)
      }
      if (overlayTimerRef.current !== null) {
        window.clearTimeout(overlayTimerRef.current)
      }
      if (
        gpsWatchRef.current !== null &&
        typeof window !== 'undefined' &&
        window.navigator.geolocation
      ) {
        window.navigator.geolocation.clearWatch(gpsWatchRef.current)
        gpsWatchRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (state.status !== 'ready') return

    function closeQrIfPhysicalScannerNoLongerReachable() {
      const readyPayload = (state as { status: 'ready'; payload: PlayerGamePayload }).payload
      const stage = getCurrentStage(readyPayload)

      if (!isPhysicalQrStage(stage)) return

      const position = browserGpsPosition || localDebugPosition
      const target = getStagePosition(stage)
      const radius = getStageRadius(stage)

      if (!position || !target || radius === null) {
        window.dispatchEvent(new CustomEvent('saga:close-qr-scanner'))
        return
      }

      const distance = getDistanceMeters(position, target)
      if (distance > radius) {
        window.dispatchEvent(new CustomEvent('saga:close-qr-scanner'))
      }
    }

    closeQrIfPhysicalScannerNoLongerReachable()
  }, [
    state.status,
    state.status === 'ready' ? state.payload.level : null,
    state.status === 'ready' ? state.payload.current_stage?.id : null,
    browserGpsPosition?.lat,
    browserGpsPosition?.lon,
    localDebugPosition?.lat,
    localDebugPosition?.lon,
  ])

  /**
   * Dos destinos, no uno.
   *
   * Antes habia un solo sitio -el cartel- y para no llenar la pantalla de
   * carteles esta funcion se tragaba en silencio todo lo que llegara con tono
   * `info` o `success`:
   *
   *     const normalizedTone = tone === 'success' ? 'info' : tone
   *     if (normalizedTone === 'info') return
   *
   * Medido contra produccion el 2026-08-17, mismo nodo y mismo boton: con un
   * 500 del servidor el aviso salia a los 101 ms, y quedandose SIN COBERTURA no
   * salia nunca. El caso raro avisaba y el caso normal del monte era mudo,
   * porque `avisoDeAvanceSinServidor` devuelve `success` justo en esa rama.
   *
   * Ahora lo que interrumpe va al cartel y lo que solo se cuenta va a una linea
   * discreta abajo. Nada se descarta.
   */
  function showNotice(message: string, tone: NoticeTone) {
    if (tone === 'warn') {
      setUiNotice({ message, tone })

      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current)
      }

      noticeTimerRef.current = window.setTimeout(() => {
        setUiNotice(null)
        noticeTimerRef.current = null
      }, 3000)
      return
    }

    // Calla, pero se lee. Mas tiempo que el cartel: no interrumpe, asi que hay
    // que darle margen a que alguien la vea sin mirar aposta.
    setUiQuiet({ message })

    if (quietTimerRef.current !== null) {
      window.clearTimeout(quietTimerRef.current)
    }

    quietTimerRef.current = window.setTimeout(() => {
      setUiQuiet(null)
      quietTimerRef.current = null
    }, 5000)
  }

  function showOverlay(nextState: OverlayState) {
    if (nextState !== 'finish') return
    setOverlayState(nextState)

    if (overlayTimerRef.current !== null) {
      window.clearTimeout(overlayTimerRef.current)
    }

    overlayTimerRef.current = window.setTimeout(
      () => {
        setOverlayState(null)
        overlayTimerRef.current = null
      },
      nextState === 'finish' ? 1800 : 900
    )
  }

  // Centrar y re-calibrar al volver al primer plano (app resume)
  useEffect(() => {
    if (typeof document === 'undefined') return

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (handleRequestLiveGpsRef.current) {
          void handleRequestLiveGpsRef.current({ silent: true, forceFocus: false })
        }
        // FORZAR ACTUALIZACIÓN DE SERVICE WORKER AL RESUMIR
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          navigator.serviceWorker.ready
            .then((registration) => {
              void registration.update().catch(() => undefined)
            })
            .catch(() => undefined)
        }
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  // A stale position may center the map, but never unlock a node.
  // La posición antigua no se dibuja ni centra.
  // Solo se usa GPS vivo o posición debug.
  const playerPosition = localDebugPosition || (browserGpsFresh ? browserGpsPosition : null)
  /**
   * Dónde te pinta el mapa: la posición viva o, si el GPS lleva un rato sin
   * dar punto (quieto, o volviendo de segundo plano), la ÚLTIMA de esta
   * sesión. Sin esto, a los 45 s quieto desaparecías del mapa y "centrar en
   * mí" volvía a pedir el GPS aunque funcionara. La guardada de otro día no
   * cuenta: no es dónde estás. Para el juego -radios, nodos- manda
   * `playerPosition`, que sigue exigiendo un punto reciente.
   */
  const [ultimaPosicionViva, setUltimaPosicionViva] = useState<{ lat: number; lon: number } | null>(
    null
  )
  if (
    playerPosition &&
    (ultimaPosicionViva?.lat !== playerPosition.lat ||
      ultimaPosicionViva?.lon !== playerPosition.lon)
  ) {
    setUltimaPosicionViva({ lat: playerPosition.lat, lon: playerPosition.lon })
  }
  const posicionEnMapa = playerPosition ?? ultimaPosicionViva

  useEffect(() => {
    if (playerPosition) {
      addTrackerPoint(playerPosition.lat, playerPosition.lon)
    }
  }, [playerPosition?.lat, playerPosition?.lon, addTrackerPoint])

  /**
   * Reloj de los nodos de pegatina: corre desde que se LLEGA, no desde la cámara.
   *
   * En estos nodos la prueba es buscar la pegatina por el monte. Arrancaba al
   * abrir la cámara, así que quien tardaba cinco minutos en dar con ella y
   * escaneaba en un segundo salía con un segundo: lo que costaba de verdad no
   * contaba.
   *
   * Se calcula desde `state` y por encima de cualquier return: los hooks no
   * pueden quedar detrás de una salida anticipada -eso ya tiró la aplicación
   * una vez con el error 310 de React-.
   */
  const qrPayloadActual = (() => {
    if (state.status !== 'ready') return ''
    const nodo = state.payload.current_stage as unknown as Record<string, unknown> | null
    if (!nodo) return ''
    if (state.payload.finished) return ''
    if (!(nodo.qr_payload || nodo.physical_qr || nodo.qr_hashes)) return ''

    /**
     * Cuenta al LLEGAR, no al tener el nodo por delante.
     *
     * Con arrancar en cuanto el nodo pasa a ser el tuyo, el reloj empezaba a
     * ochocientos metros y sumaba la caminata. Andar no cuenta nunca en esta
     * ruta -se hace toda junta-, asi que solo cuenta desde dentro del radio.
     */
    const posicion = localDebugPosition || (browserGpsFresh ? browserGpsPosition : null)
    if (!posicion) return ''

    const lat = Number(nodo.lat)
    const lon = Number(nodo.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return ''

    const radio = Number(nodo.radius)
    if (!Number.isFinite(radio) || radio <= 0) return ''

    // Mismo criterio que para abrir el nodo: se descuenta el margen del GPS,
    // que en el monte anda por los 30-80 m.
    const margen = margenQueSePerdona(browserGpsAccuracy)
    const distancia = getDistanceMeters({ lat: posicion.lat, lon: posicion.lon }, { lat, lon })
    if (distancia - margen > radio) return ''

    // La clave del cronómetro: el primer hash de la pegatina (15/10: el código ya no llega en claro).
    return huellaQr(nodo)?.hashes[0] || 'nodo'
  })()

  /**
   * Al cambiar de nodo se olvida la orden de abrir la camara.
   *
   * La señal de "abre el escaner" es una marca de tiempo que se queda en el
   * estado hasta que alguien la pisa. Al superar un nodo de pegatina y pasar al
   * siguiente, esa marca seguia ahi: se entraba en el nodo nuevo y saltaba la
   * camara del anterior, pidiendo escanear una pegatina ya validada. Pasaba
   * cuando el refresco del servidor tardaba —con poca cobertura, justo cuando
   * mas confunde—.
   *
   * Se limpia en cuanto cambia el nivel: una orden del nodo anterior no vale
   * para el siguiente.
   */
  const nivelActual = state.status === 'ready' ? state.payload.level : -1

  useEffect(() => {
    setQuickQrOpenSignal(0)
  }, [nivelActual])

  // El aviso de foto subida lo escucha useFotosDeCampo.

  // El cronómetro de la pegatina arranca al llegar al nodo, se vea el reloj o no (con un reto abierto se oculta).
  // El tictac de cada 500 ms vive DENTRO de QrScanClock (auditoría 23/10): aquí era un estado del padre y
  // re-pintaba PlayerApp entero —mapa, HUD y hojas— dos veces por segundo junto a cada nodo de pegatina.
  useEffect(() => {
    if (qrPayloadActual) marcarInicioQr(user, qrPayloadActual)
  }, [qrPayloadActual, user])

  // El velo que disuelve la carga en el juego. ANTES del return de arriba a
  // proposito -misma regla que ya costo el error #310 una vez: ningun hook
  // despues de un return condicional-.
  //
  // "Queda feo el salto, es muy brusco": cuando el mapa YA estaba guardado,
  // `state.status` pasaba de 'loading' a 'ready' en el mismo tick y la
  // pantalla de carga desaparecia de golpe, sustituida sin transicion por
  // el mapa. Esto no evita la carga -sigue durando lo que tenga que durar-,
  // solo disuelve el cambio de una pantalla a la otra en vez de cortarlo.
  const fueListoRef = useRef(false)
  /**
   * "La pantalla de carga cierra de golpe": tenia razon, y era una carrera.
   *
   * El velo se apagaba con una `animation` de CSS (620ms) mientras un
   * `setTimeout` de JS (640ms) lo desmontaba por su cuenta, en un momento en
   * el que el hilo principal esta OCUPADO montando el mapa de verdad
   * -teselas, relieve, marcadores- por primera vez. Si el navegador se
   * retrasa aunque sea un poco pintando los fotogramas intermedios de la
   * animacion, el `setTimeout` no espera: llega a los 640ms de reloj y
   * desmonta el velo aunque el fundido no se haya visto, y el corte se lee
   * de golpe en vez de un fundido.
   *
   * Ahora el propio navegador avisa cuando el fundido TERMINA DE VERDAD
   * (`transitionend`), y el temporizador es solo una red de seguridad muy
   * holgada por si ese aviso no llegara nunca.
   */
  const [velo, setVelo] = useState(false)
  const [veloSaliendo, setVeloSaliendo] = useState(false)
  /**
   * El mapa 3D ha pintado su primera vista.
   *
   * El velo de carga no se retira hasta que esto sea cierto (o hasta un
   * tope de tiempo): así el trabajo de decodificar teselas y levantar el
   * relieve se hace DEBAJO del velo, y al entrar el mapa ya está. Antes el
   * velo se iba en cuanto había permisos y todo ese trabajo caía encima del
   * jugador mientras se movía: "tuvo que renderizar todo mientras me
   * movía".  Si WebGL no está disponible el propio mapa avisa igualmente (`onListo`).
   */
  const [mapaListo, setMapaListo] = useState(false)
  const ultimoDetalleRef = useRef('Preparando la misión…')
  /**
   * Lo último que enseñó la pantalla de carga con barra. Si la carga terminó
   * en ella, el velo sigue con ESA pantalla (y los permisos debajo) en vez de
   * cambiar a la neutra: «hay que hacer bien la transición entre descargas».
   */
  const ultimaCargaRef = useRef<EstadoDeCarga | null>(null)
  /** La tarjeta de permisos ya se enseñó en la pantalla de carga (al 100 %). */
  const permisosEnLaCargaRef = useRef(false)

  /**
   * Porcentaje SÓLO cuando se descarga de verdad; el resto, barra animada
   * sin número.
   *
   * Se probó una escala única repartida entre fases y avanzando sola
   * mientras esperaba al servidor: "avanzó 3, 5 % y de golpe pasó a 100".
   * Un número que no mide nada real siempre acaba mintiendo. Ahora sólo
   * la descarga de teselas lleva porcentaje —ésa sí se cuenta— y nunca
   * retrocede; conectar, calcular y comprobar van con la barra en
   * movimiento y sin cifra.
   */
  const ultimoRatioRef = useRef(0)

  /**
   * CAUSA REAL DEL SALTO, medida en el codigo, no supuesta.
   *
   * Esto vivia en un `useEffect`. Los efectos de `useEffect` son PASIVOS: se
   * ejecutan DESPUES de que el navegador pinte. Asi que la secuencia era:
   *
   *   1. `status` pasa a `ready` -> React pinta el juego entero, con velo a
   *      falso, porque el estado todavia no ha cambiado.
   *   2. EL NAVEGADOR PINTA ESE FOTOGRAMA: mapa, barras y botones, desnudos.
   *   3. Recien entonces corre el efecto, pone el velo, y otro repintado lo
   *      planta encima a opacidad 1.
   *   4. El velo se funde.
   *
   * O sea: la pantalla de carga desaparecia de golpe, asomaba el juego, y
   * encima caia un velo que luego se iba. Tres cortes donde tenia que haber
   * un fundido. Y con el mapa montandose en medio, el paso 2 no dura un
   * fotograma: dura lo que tarde el mapa.
   *
   * Decidirlo durante el render -patron admitido de "ajustar estado cuando
   * cambian las props"- hace que React descarte ese render y vuelva a
   * renderizar ANTES de tocar el DOM. El navegador no llega a pintar nunca
   * el juego sin velo.
   */
  if (state.status === 'ready' && !fueListoRef.current) {
    fueListoRef.current = true
    if (!velo) setVelo(true)
    if (veloSaliendo) setVeloSaliendo(false)
  }
  if (state.status !== 'ready' && fueListoRef.current) {
    fueListoRef.current = false
  }

  useEffect(() => {
    if (!velo || eleccionBloqueaLaEntrada) return undefined
    // La carga se queda puesta mientras falte un permiso: ahora se piden
    // DENTRO de ella. Una partida ya terminada no pide nada.
    if (permisosPendientes && !payloadRef.current?.finished) return undefined
    // Y mientras el mapa 3D no haya pintado su primera vista (con tope).
    if (state.status === 'ready' && !mapaListo) {
      ultimoDetalleRef.current = 'Preparando el mapa y los nodos…'
      return undefined
    }
    // Dos fotogramas antes de empezar a apagarlo: si se pone opacity:0 en el
    // MISMO render que lo monta, el navegador funde el `mount` y el cambio en
    // un solo fotograma y no se ve transicion ninguna.
    const idInicio = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setVeloSaliendo(true))
    })
    // Red de seguridad holgada: si `animationend` no llegara nunca, el velo
    // no puede quedarse pegado. 3200, no 1400: el fundido a negro dura 950ms
    // y puede empezar tarde si el hilo principal esta ocupado montando el
    // mapa; un temporizador corto cortaba el negro a mitad de camino.
    const idRespaldo = window.setTimeout(() => setVelo(false), 4600)
    return () => {
      window.cancelAnimationFrame(idInicio)
      window.clearTimeout(idRespaldo)
    }
  }, [velo, permisosPendientes, mapaListo, state.status, eleccionBloqueaLaEntrada])

  /**
   * Tope para la espera del mapa: siete segundos. Si `idle` no llega -sin
   * cobertura y sin paquete, o con la pestaña en segundo plano-, el velo se
   * retira igual. Mejor un mapa a medias que una pantalla de carga eterna.
   */
  useEffect(() => {
    if (!velo || mapaListo || eleccionBloqueaLaEntrada) return undefined
    // 16 s: el mapa se da doce para hornear los nodos y pasar por los
    // zooms de alrededor (ver `calentar` en MapSurfaceGL), más lo que
    // tarde en llegar maplibre. Así el velo no se levanta a mitad.
    const tope = window.setTimeout(() => setMapaListo(true), 16000)
    return () => window.clearTimeout(tope)
  }, [velo, mapaListo, eleccionBloqueaLaEntrada])

  if (eleccion === 'comprobando') {
    return <SplashScreen detail="Conectando con la misión…" entradaSuave />
  }
  if (eleccion === 'primera') {
    return (
      <GestorDePersonaje
        usuario={user}
        modo="primera"
        color="#3b82f6"
        actual={null}
        alTerminar={() => setEleccion(null)}
      />
    )
  }

  // Las dos cosas del hueco de la carga, una ENCIMA de otra (misma celda): la
  // previsión se apaga mientras la tarjeta de permisos sube en su sitio.
  const celdaDelRelevoDeCarga: CSSProperties = {
    gridArea: '1 / 1',
    width: '100%',
    display: 'grid',
    justifyItems: 'center',
    // Arriba y a su alto: estirada a la celda, la previsión crecía al alto de la tarjeta.
    alignSelf: 'start',
  }
  // 5.59: una función (y aquí arriba) para poder enseñarla YA en la pantalla de carga al llegar al 100 %.
  const tarjetaDePermisosCon = (hayGps: boolean) => (
    <div style={{ pointerEvents: 'auto' }}>
      <FieldPrepPanel
        incrustado
        /**
         * `visible`, NO un `? :` que la borra.
         *
         * Estaba puesta con renderizado condicional: al conceder el
         * ultimo permiso, `permisosPendientes` pasaba a falso y la
         * tarjeta se BORRABA en el mismo fotograma, y solo despues
         * empezaba a fundirse el velo. De ahi "al dar los permisos
         * se cierra de golpe": lo que se cerraba de golpe no era el
         * velo, era la tarjeta desapareciendo antes que el.
         *
         * Con `visible` manda el propio panel, que ya sabe salir
         * -se queda montado mientras se va, como las hojas-.
         */
        visible={permisosPendientes}
        mobile={isPhone}
        hasOfflineMission={hasOfflineMission}
        hasBrowserGps={hayGps}
        offlinePrepState={offlinePrepState}
        browserGpsStatus={browserGpsStatus}
        onPrepareOfflinePack={preparacion.abrir}
        onRequestGps={() => void handleRequestLiveGps({ forceFocus: true })}
        onDismiss={() => {
          setPrepCerrada(true)
          setOfflinePrepVisible(false)
        }}
        permisoCamara={permisoCamara}
        permisoMovimiento={permisoMovimiento}
        onRequestCamera={() => void pedirCamara()}
        onRequestMotion={() => void pedirMovimiento()}
      />
    </div>
  )

  if (state.status === 'idle' || state.status === 'loading') {
    // Mientras se BAJA algo (la pantalla de carga con sus barras) no se recarga la
    // página por una versión nueva: se cortaría una descarga a medias. Con la
    // pantalla neutra (conectando, comprobando) sí puede, como siempre.
    algoAbiertoRef.current = state.status === 'loading' && Boolean(state.carga)

    /**
     * Hay algo que bajar: la pantalla de carga con una barra por parte.
     *
     * Sin `carga` (comprobando, conectando) sigue la pantalla neutra de siempre.
     * «Entrar igualmente» sólo se ofrece pasado un momento, y no en el rehacer
     * del mapa a mano (ahí no hay nada que esperar para entrar: ya se está dentro).
     */
    if (state.status === 'loading' && state.carga) ultimaCargaRef.current = state.carga
    if (state.status === 'loading' && state.carga && initialLoadDoneRef.current === false) {
      return (
        <PantallaDeCarga
          partes={state.carga}
          modo="entrada"
          onEntrarIgualmente={() => {
            entrarIgualmenteRef.current = true
          }}
          onReintentar={() => {
            reintentosDeCargaRef.current += 1
          }}
        >
          {/* 5.59: al 100 % los permisos se piden YA aquí (antes había que esperar a que montase el juego:
              «llega al 100 % y aún tarda segundos en pedir permisos»). */}
          {todoListo(state.carga) && permisosPendientes ? (
            (permisosEnLaCargaRef.current = true) && (
              <div style={{ display: 'grid', width: '100%', justifyItems: 'center' }}>
                <div style={{ ...celdaDelRelevoDeCarga, animation: SALIDA_EN_SU_SITIO }}>
                  <PrevisionDePartida />
                </div>
                <div style={celdaDelRelevoDeCarga}>
                  {tarjetaDePermisosCon(Boolean(browserGpsPosition) && Boolean(browserGpsFresh))}
                </div>
              </div>
            )
          ) : (
            <PrevisionDePartida />
          )}
        </PantallaDeCarga>
      )
    }

    if (state.status === 'loading' && state.carga) {
      return <PantallaDeCarga partes={state.carga} modo="entrada" />
    }

    const mapProgress = state.status === 'loading' ? state.mapProgress : undefined
    // total 0 quiere decir "trabajando, pero aun no se cuanto queda": ahi no
    // hay porcentaje que enseñar, y fingir un 0% era lo que hacia parecer que
    // la aplicacion se habia quedado parada.
    const hayTotal = Boolean(mapProgress && mapProgress.total > 0)
    // Ver `ultimoRatioRef`: número sólo en la descarga real.
    const descargando = hayTotal && mapProgress?.label === 'Mapa offline'
    const real = descargando
      ? Math.max(0, Math.min(100, (mapProgress!.done / mapProgress!.total) * 100))
      : 0
    ultimoRatioRef.current = descargando ? Math.max(ultimoRatioRef.current, real) : 0
    const ratio = descargando ? ultimoRatioRef.current : undefined

    // Se guarda para que el velo de salida siga diciendo lo mismo que decia
    // la pantalla un instante antes: si cambia el texto a la vez que empieza
    // el fundido, se nota el relevo.
    ultimoDetalleRef.current = mapProgress?.detail || 'Preparando la misión…'
    ultimaCargaRef.current = null

    return (
      <SplashScreen
        progress={ratio}
        done={descargando ? mapProgress!.done : undefined}
        total={descargando ? mapProgress!.total : undefined}
        // La primera vez de verdad sale como la pantalla de carga con sus barras; la
        // pantalla neutra sólo cubre conectar y comprobar, y no promete 'unos minutos'.
        primeiraVez={false}
        detail={mapProgress?.detail || 'Preparando la misión…'}
        entradaSuave
      />
    )
  }

  if (state.status === 'error') {
    return (
      <ScreenFrame mobile={isPhone}>
        <StatusCard title="Error de SAGA" body={state.message} />
      </ScreenFrame>
    )
  }

  if (state.status !== 'ready') {
    return (
      <ScreenFrame mobile={isPhone}>
        <StatusCard title="Estado inesperado" body="Estado interno de jugador no reconocido." />
      </ScreenFrame>
    )
  }

  const payload = state.payload
  payloadRef.current = payload
  configRef.current = state.config
  // Lo que una recarga cortaría: cualquier hoja, minijuego, cámara o envío
  // abierto, la preparación, o las hojas que tapan el juego.
  algoAbiertoRef.current =
    interactionOpen ||
    submitting ||
    activeStageIntro ||
    fieldCameraOpen ||
    Boolean(useItemPrompt) ||
    toolsOpen ||
    rankingOpen ||
    showPrologue ||
    selectedFieldProofs.length > 0 ||
    preparacion.abierta ||
    overlayState !== null
  const currentStage = getCurrentStage(payload)
  const currentStageIsPhysicalQr = isPhysicalQrStage(currentStage)

  const stagePosition = getStagePosition(currentStage)
  const stageRadius = getStageRadius(currentStage)

  // Las reglas de GPS viven en gps/decisiones.ts, con pruebas. En el monte se
  // equivocan de las dos maneras: estrictas, y quien está encima del nodo no
  // entra; laxas, y se abre desde el coche.
  const gpsAccuracyAcceptable = precisionAceptable(browserGpsAccuracy, stageRadius)

  const hasFreshBrowserGps = Boolean(browserGpsPosition) && browserGpsFresh && gpsAccuracyAcceptable

  const estadoCalculado = estadoDelGps(
    {
      hayPosicion: Boolean(browserGpsPosition),
      fresca: browserGpsFresh,
      precision: browserGpsAccuracy,
      simulada: Boolean(localDebugPosition),
    },
    stageRadius
  )

  // Si no hay posición, lo que sabe el navegador manda: distingue "buscando" de
  // "denegado", y eso cambia lo que se le dice al jugador.
  const gpsState: PlayerGpsStatus =
    estadoCalculado !== 'unavailable'
      ? estadoCalculado
      : browserGpsStatus === 'searching'
        ? 'searching'
        : browserGpsStatus === 'error'
          ? 'error'
          : 'unavailable'

  // El HUD y el botón deben mirar la MISMA posición.
  //
  // Antes el HUD usaba la mejor posición disponible y el botón exigía una
  // "validada": el resultado en pantalla era "Ya puedes abrir este nodo" justo
  // encima de un botón que decía "GPS necesario". Con GPS regular en el monte
  // eso pasaba a menudo, y no había forma de entrar.
  //
  // Como último recurso vale la posición del navegador aunque sea imprecisa o
  // no del todo fresca: el margen de precisión ya se descuenta al comprobar el
  // radio, así que no se regala nada.
  //
  // Pero NO la posición restaurada de la sesión anterior (capturada en `null`):
  // ésa sólo se pinta. Ver posicionValeParaAbrir en gps/decisiones.ts.
  const unlockPosition =
    localDebugPosition ||
    (hasFreshBrowserGps ? browserGpsPosition : null) ||
    (posicionValeParaAbrir(browserGpsCapturedAt) ? browserGpsPosition : null)

  // La distancia QUE SE MUESTRA usa siempre la mejor posición disponible,
  // aunque la precisión sea mala: así baja de verdad según caminas en vez de
  // quedarse clavada. El desbloqueo sigue exigiendo una posición válida.
  const displayPosition = localDebugPosition || browserGpsPosition || null

  const distanceMeters =
    stagePosition && displayPosition
      ? Math.round(getDistanceMeters(displayPosition, stagePosition))
      : null

  // Asignación directa, SIN useEffect: esta zona del componente sólo se
  // ejecuta con state.status === 'ready' -está después de los "return"
  // tempranos de arriba-, así que un hook aquí se llama unas veces sí y
  // otras no según el render, justo lo que React prohíbe ("Rendered more
  // hooks than during the previous render", error #310 en producción,
  // encontrado por el organizador al entrar como jugador). Escribir en un ref
  // durante el render, sin que afecte a lo que se pinta, es un patrón
  // seguro -no hace falta que sea un efecto para esto-. La lógica que sí
  // necesita disparar una llamada (bajar a modo barato al alejarse) vive en
  // el intervalo periódico de más arriba, que sólo lee refs y por eso puede
  // estar antes de cualquier "return" sin problema.
  distanciaAlNodoRef.current = distanceMeters

  const unlockDistanceMeters =
    stagePosition && unlockPosition
      ? Math.round(getDistanceMeters(unlockPosition, stagePosition))
      : null

  // "Si estoy dentro, estoy dentro": se descuenta el margen de error del GPS,
  // porque con 40 m de precisión el punto puede caer fuera del radio estando
  // el jugador físicamente encima del nodo. Ver gps/decisiones.ts.
  const accuracyMargin = margenQueSePerdona(browserGpsAccuracy)

  // «Mapa mudo»: el círculo que tiene el móvil es difuso, así que la llegada
  // se comprueba contra las celdas que manda el servidor -ver utils/mapaMudo.ts-,
  // también sin cobertura. Sin ellas (servidor o paquete antiguo) manda el
  // círculo, como antes. Con `unlockPosition` nula no hay nada que comprobar.
  const llegadaDelNodo =
    String(currentStage?.kind || '') === 'mapa_mudo' ? leerLlegada(currentStage) : null
  const llegadaMapaMudo: boolean | null =
    llegadaDelNodo && stagePosition && unlockPosition
      ? haLlegadoAlMapaMudo(unlockPosition, accuracyMargin, stagePosition, llegadaDelNodo)
      : null

  const inRange = llegadaDelNodo
    ? Boolean(llegadaMapaMudo)
    : stageRadius !== null && unlockDistanceMeters !== null
      ? unlockDistanceMeters - accuracyMargin <= stageRadius
      : false

  const effectiveDebugEnabled = localDebugEnabled || Boolean(localDebugPosition)

  // inventoryTick sólo está aquí para que esto se recalcule cuando cambia la
  // mochila; el valor en sí no se usa.
  void inventoryTick
  const stageItemGate = checkStageItemGate(payload.user, currentStage)

  /**
   * Desde cuándo se está esperando una posición en este nodo.
   *
   * En el monte la precisión suele ser de 30 a 80 metros y a veces no llega
   * ninguna posición. Sin esto el nodo se queda en "LOCALIZANDO..." para
   * siempre; con esto, pasado un rato, se puede abrir igual y jugar el reto,
   * que es la prueba de verdad.
   */
  const nodoActualId = String(currentStage?.id ?? '')
  const hayPosicion = unlockDistanceMeters !== null

  if (!nodoActualId || hayPosicion) {
    esperandoGpsRef.current = null
  } else if (esperandoGpsRef.current?.nodo !== nodoActualId) {
    esperandoGpsRef.current = { nodo: nodoActualId, desde: Date.now() }
  }

  const esperandoGpsDesde = esperandoGpsRef.current?.desde ?? null

  const runtime = deriveStageRuntime({
    currentStage,
    finished: payload.finished,
    distanceMeters:
      unlockDistanceMeters === null ? null : Math.max(0, unlockDistanceMeters - accuracyMargin),
    gpsState,
    debugEnabled: effectiveDebugEnabled,
    itemGate: stageItemGate
      ? {
          label: stageItemGate.requirement.label,
          missing: stageItemGate.missing,
          quantity: stageItemGate.requirement.quantity,
        }
      : null,
    esperandoGpsMs: esperandoGpsDesde ? Date.now() - esperandoGpsDesde : null,
    llegada: llegadaDelNodo ? Boolean(llegadaMapaMudo) : null,
  })

  // Sólo se pide activar el GPS cuando NO hay ninguna posición. Antes bastaba
  // con que la posición no fuese "validada" para que el botón se quedase
  // clavado en "Activar GPS" aunque ya se estuviera viendo la distancia: de ahí
  // que a veces quedase raro. El desbloqueo real sigue exigiendo unlockPosition.
  const gpsActionRequired =
    !payload.finished &&
    Boolean(currentStage) &&
    !unlockPosition &&
    !displayPosition &&
    // Si ya se ha esperado bastante y el nodo se abre igual, pedir GPS otra vez
    // es dejar al jugador en el mismo callejón por la puerta de al lado.
    runtime.reason !== 'gps_rendido'

  const gpsQualityWarning = Boolean(browserGpsPosition) && browserGpsFresh && !gpsAccuracyAcceptable

  const hudHelperText = gpsQualityWarning
    ? N.gpsImpreciso(Math.round(browserGpsAccuracy || 0))
    : gpsActionRequired
      ? 'Activa GPS para obtener una posición actual y entrar en el nodo cuando estés dentro del radio.'
      : runtime.helperText

  const teamOtherProfiles = teamProfiles.filter(
    (member) => !member.is_self && member.user !== payload.user
  )

  // El propio jugador no viene en la lista de "otros", así que se añade a mano.
  // Su tiempo y su nivel salen del payload, que es más fresco que el latido.
  const rankingPlayers: TeamProfileLiveStatus[] = [
    ...teamOtherProfiles,
    {
      user: payload.user,
      display_name: payload.display_name || payload.user,
      presence: 'live',
      total_time_ms: payload.live_status?.total_time_ms,
      level: payload.level,
      finished: payload.finished,
      avatar_url: payload.profile?.avatar_url,
      avatar_ref: payload.profile?.avatar_ref,
      color: payload.profile?.color,
    },
  ]
  const teamMapMarkers = teamProfilesToMapMarkers(teamProfiles, {
    includeSelf: false,
    includeOfflineWithPosition: true,
  })
  const teamMarkerSummary = countVisibleTeamMarkers(teamMapMarkers)
  const teamLiveCount = teamMarkerSummary.live
  const teamVisibleCount = teamMarkerSummary.live + teamMarkerSummary.stale

  /**
   * Nodo de simple paso: no hay reto, sólo llegar.
   *
   * Detrás de su texto aparecía una pantalla de "PUNTO DE CONTROL · N km" que
   * no pide nada y sólo desconcierta, sobre todo probando en remoto.
   */
  const isCheckpointStage = (() => {
    const cfg = (currentStage as any)?.config
    const raiz = cfg && typeof cfg === 'object' ? (cfg as Record<string, unknown>) : {}
    const interno =
      raiz.config && typeof raiz.config === 'object'
        ? (raiz.config as Record<string, unknown>)
        : raiz
    const juego = String(interno.game_id || raiz.game_id || '')
    const objetivo = String(interno.objective || raiz.objective || '')
    // "mapa_mudo" completa igual que un punto de control -por GPS, sin
    // reto que jugar-: no hay ninguna pantalla de minijuego registrada para
    // él (no está en resolver.ts), así que si se tratase como signal_hunt
    // normal intentaría abrir la pantalla de rastreo de señal con una config
    // que no tiene sus campos (source_radius_m, lock_threshold...). La pista
    // y el chip frío/templado/caliente se ven en PlayerHud mientras se
    // acerca, no dentro de ningún reto.
    return juego === 'simple_checkpoint' || objetivo === 'checkpoint' || juego === 'mapa_mudo'
  })()

  const isMapCollectible =
    Boolean(currentStage) &&
    (Boolean((currentStage as any).is_map_collectible) ||
      Boolean((currentStage as any).config?.is_map_collectible) ||
      (Boolean(
        (currentStage as any).physical_node_kind || (currentStage as any).physical_item_kind
      ) &&
        !(currentStage as any).qr_payload &&
        !(currentStage as any).physical_qr &&
        !(currentStage as any).qr_hashes))

  const hasBrowserGps = Boolean(hasFreshBrowserGps)
  const primaryLabel = gpsActionRequired
    ? 'Activar GPS'
    : !runtime.canEnter
      ? runtime.primaryLabel
      : isMapCollectible
        ? `Recoger ${String((currentStage as any).physical_item_label || currentStage!.title || 'objeto')}`
        : currentStageIsPhysicalQr
          ? 'Abrir QR'
          : runtime.primaryLabel
  const playerHref = `/player/${encodeURIComponent(payload.user)}`
  const shellLoginHref = '/'
  const adminHref = '/admin'
  const primaryDisabled = gpsActionRequired ? false : !runtime.canEnter

  // Lo que ve el jugador: lo del servidor mas lo suyo que va de camino.
  const todasAsFotos = fotos.todas

  async function refreshPayload() {
    /**
     * Con los nodos enteros, siempre.
     *
     * Aquí se pedía la partida sin el paquete offline, y entonces el servidor
     * sólo manda el contenido jugable del nodo actual: los demás llegan con el
     * título y las coordenadas y nada más. Como esa respuesta se guardaba tal
     * cual como paquete de la misión, completar un nodo con cobertura DEJABA
     * SIN JUEGO a todos los siguientes. Después, sin red, el nodo no tenía ni
     * configuración del minijuego —la foto del mosaico del el monte vive ahí—
     * ni código que aceptar: el juego no cargaba y el código de respaldo se
     * rechazaba.
     *
     * Medido en el servidor sobre la misión real: sin paquete, 1 de 10 nodos
     * traía minijuego; con paquete, 10 de 10.
     */
    const partida = await pedirPartidaCompleta(user, { enPartida: true })
    const nextPayload = partida.payload

    /**
     * Se pinta AHORA, no al final.
     *
     * El numero de arriba sale de esta funcion. Antes, antes de pintar nada, se
     * esperaba a dos cosas mas: pedir la configuracion, y guardar el paquete de
     * la mision entero en el almacen del telefono -los diez nodos con lo que
     * llevan dentro, fotos incluidas-. Hasta que eso no terminaba no se
     * escribia el marcador, y en el movil eso tarda: de ahi el nodo superado
     * con 00:00 casi un minuto y la correccion de golpe despues.
     *
     * El servidor no tenia nada que ver: contesta bien y rapido en la primera
     * linea de aqui arriba, y para cuando contesta ya tiene el tiempo anotado
     * en disco. Lo que llegaba tarde era el pintar.
     */
    /**
     * También aquí el nivel se reconcilia, no se acepta a ciegas.
     *
     * Esta función corre justo después de superar un nodo, que es el peor
     * momento posible para hacer caso a una respuesta lenta: si llega con el
     * nivel de antes, el jugador acababa de vuelta en el nodo que ya había
     * completado. El refresco de fondo sí lo protegía; éste no.
     *
     * En plena partida lo único que puede bajar el nivel es un reseteo desde
     * administración. Bajarlo por cualquier otra cosa es un error: el servidor
     * acaba de confirmar el avance.
     */
    // También aquí: además de obedecer el reinicio, se incorporan los objetos que
    // el organizador entregó a mano en plena partida, sin recargar la aplicación.
    const huboReset = await aplicarResetDelServidor(user, nextPayload)

    const reconciliado = mantenerNivel(payloadRef.current, nextPayload, huboReset)

    setState((prev) => (prev.status === 'ready' ? { ...prev, payload: reconciliado } : prev))

    const config = await refrescarConfigDeLaMision(configRef.current, user)

    setState((prev) => ({
      status: 'ready',
      payload: reconciliado,
      config: prev.status === 'ready' ? prev.config : config,
    }))

    // Guardar la mision para jugar sin cobertura sigue haciendose, pero por
    // detras: es para dentro de un rato, no para esta pantalla.
    void saveMissionPack({
      user: reconciliado.user || user,
      config,
      payload: reconciliado,
      mission_revision: partida.revision,
    }).catch(() => undefined)

    setMapRefreshToken((value) => value + 1)

    return reconciliado
  }

  const refreshFieldProofs = fotos.refrescar

  function handleOpenFieldCamera() {
    if (fieldPhotoUploading) {
      showNotice(N.subiendoFoto, 'info')
      return
    }

    if (!playerPosition) {
      showNotice(N.activaGpsOFotoMapa, 'warn')
      vibrate(8)
      return
    }

    setFieldCameraOpen(true)
    vibrate(8)
  }

  async function handleDeleteFieldProof(proofId: string) {
    if (!proofId) return

    const confirmed = window.confirm(N.confirmarBorrarFoto)
    if (!confirmed) return

    /**
     * Una foto que aun no ha subido no existe en el servidor.
     *
     * Se pintan las pendientes junto a las demas, y su identificador solo
     * existe en el movil: pedirle al servidor que borre ese identificador
     * fallaba siempre -"failed to delete"- y la foto no se iba ni con
     * cobertura. Se borra donde de verdad esta.
     */
    if (eFotoPendente(proofId)) {
      // Cancelada, no sólo borrada: si estaba subiendo, quien la sube la borra también del servidor.
      await cancelarFotoPendente(proofId)
      await repasarFotosPendentes(payload.user)
      setSelectedFieldProofs((current) => current.filter((item) => item.id !== proofId))
      vibrate(8)
      return
    }

    try {
      await deleteFieldProof(payload.user, proofId)
      setFieldProofs((current) => current.filter((item) => item.id !== proofId))
      setSelectedFieldProofs((current) => current.filter((item) => item.id !== proofId))
      void refreshFieldProofs().catch(() => {})
      vibrate(8)
    } catch {
      /**
       * Sin cobertura el borrado queda apuntado.
       *
       * Antes salia "load failed" y no se borraba nada, asi que el jugador lo
       * intentaba una y otra vez. Ahora desaparece de su pantalla y se ejecuta
       * en el servidor cuando vuelva la red.
       */
      encolarBorradoDeFoto(payload.user, proofId)
      setFieldProofs((current) => current.filter((item) => item.id !== proofId))
      setSelectedFieldProofs((current) => current.filter((item) => item.id !== proofId))
      showNotice(N.sinCoberturaBorradoFoto, 'info')
      vibrate(8)
    }
  }

  async function handleFieldCameraCapture(imageDataUrl: string, note: string) {
    /**
     * Sin GPS la foto ya no se tira.
     *
     * Antes se salía aquí con «No hay posición» y la foto recién hecha se
     * perdía. Se sube sin coordenadas (el servidor usa la última posición en
     * vivo del jugador) y, si no puede, va a la cola sin ellas.
     */
    const posicion = playerPosition ? { lat: playerPosition.lat, lon: playerPosition.lon } : {}
    // El mismo id en la subida directa y en la cola: si la directa llega pero se
    // pierde la respuesta, la de la cola no la duplica en el servidor.
    const clientProofId = createClientEventId('photo')
    const foto = {
      user: payload.user,
      image_data_url: imageDataUrl,
      ...posicion,
      note,
      stage_id: currentStage?.id ? String(currentStage.id) : undefined,
      stage_title: currentStage?.title || undefined,
    }

    /**
     * Primero al móvil, después a la red (revisión 19/10).
     *
     * Con una barra, la subida directa tarda; si mientras tanto el móvil congela la pestaña (pantalla bloqueada,
     * otra app) la foto, que sólo vivía en memoria, se perdía sin pasar por la cola. Ahora se guarda antes en el
     * móvil con el MISMO id que lleva la subida: si la directa llega, se borra la copia; si no, ya está en la cola
     * (y si las dos llegan, el servidor no la duplica).
     */
    let guardada = false
    try {
      await saveOfflinePhoto({ ...foto, id: clientProofId })
      guardada = true
    } catch {
      // Sin almacenamiento: como antes, se intenta la subida y, si falla, se vuelve a probar a guardarla.
    }

    // Ya se sabe que no hay red: no se gasta un corte entero (y batería) en intentarlo.
    if (guardada && sinCoberturaAhora()) {
      await repasarFotosPendentes(payload.user)
      showNotice(playerPosition ? N.sinCoberturaFotoGuardada : N.fotoSinPosicionGuardada, 'info')
      vibrate([10, 16, 10])
      return
    }

    try {
      setFieldPhotoUploading(true)

      const saved = await uploadFieldProof({ ...foto, client_proof_id: clientProofId })
      // La borró mientras subía (la pendiente se pinta y se puede borrar): llegó igual, así que se borra en el
      // servidor con su id de allí y no se vuelve a pintar.
      if (consumirCancelacionDeFoto(clientProofId)) {
        encolarBorradoDeFoto(payload.user, saved.proof.id)
        void flushOfflinePhotos(payload.user).catch(() => {})
        return
      }
      // Subida: la copia del móvil sobra.
      if (guardada) await borrarFotoPendente(clientProofId)

      setFieldProofs((current) => [
        saved.proof,
        ...current.filter((item) => item.id !== saved.proof.id),
      ])

      void refreshFieldProofs().catch(() => {})
      vibrate([10, 16, 10])
    } catch (error) {
      /**
       * Sin cobertura la foto se guarda, no se pierde.
       *
       * Aqui solo se enseñaba el fallo de red -"load failed", tal cual, en
       * ingles- y la foto se tiraba a la basura. En el monte, que es donde se
       * hacen las fotos, eso significa perderlas todas.
       *
       * El almacen y la subida diferida ya existian y nadie los usaba: se
       * guarda en el movil y sube sola en la siguiente sincronizacion.
       *
       * Salvo que el servidor la haya rechazado para siempre (demasiado grande,
       * no válida, cupo lleno): a la cola sólo iría a fallar otra vez.
       */
      const estado = (error as { status?: number } | null)?.status
      // El detalle distingue el cupo de fotos del limitador general (también 429, pero se pasa solo).
      const detalle = (error as { detail?: string } | null)?.detail ?? null
      const decision = decidirTrasSubida(typeof estado === 'number' ? estado : null, 0, { detalle })
      if (decision.accion === 'fallida') {
        if (guardada) await borrarFotoPendente(clientProofId)
        showNotice(decision.motivo === 'cupo_lleno' ? N.fotoCupoLleno : N.fotoRechazada, 'warn')
        vibrate(8)
        return
      }

      try {
        if (!guardada) await saveOfflinePhoto({ ...foto, id: clientProofId })
        await repasarFotosPendentes(payload.user)
        showNotice(playerPosition ? N.sinCoberturaFotoGuardada : N.fotoSinPosicionGuardada, 'info')
        vibrate([10, 16, 10])
      } catch {
        showNotice(
          error instanceof Error && error.message
            ? N.noSePudoGuardarFotoReintenta
            : N.noSePudoGuardarFoto,
          'warn'
        )
        vibrate(8)
      }
    } finally {
      setFieldPhotoUploading(false)
    }
  }

  function togglePanel(panel: Exclude<PlayerPanel, null>) {
    setToolsOpen(false)
    setActivePanel((current) => (current === panel ? null : panel))
  }

  function openTools() {
    setActivePanel(null)
    setToolsOpen(!toolsOpen)
  }

  function closeTools() {
    setToolsOpen(false)
  }

  function openRanking() {
    setActivePanel(null)
    setToolsOpen(false)
    setRankingOpen(!rankingOpen)
  }

  function closeRanking() {
    setRankingOpen(false)
  }

  function handleOpenEntry() {
    vibrate(10)
    window.location.assign(shellLoginHref)
  }

  function handleToggleDebug() {
    window.dispatchEvent(new CustomEvent('saga:close-qr-scanner'))
    const currentlyActive = localDebugEnabled || Boolean(localDebugPosition)

    if (currentlyActive) {
      setLocalDebugEnabled(false)
      setLocalDebugPosition(null)
      setFollowPlayer(true)
      setRouteOverviewActive(false)

      const storedGps = readStoredGpsPosition(user)
      if (storedGps) {
        setBrowserGpsPosition(storedGps)
        setBrowserGpsStatus('stale')
        setBrowserGpsFresh(false)
        setBrowserGpsAccuracy(typeof storedGps.accuracy === 'number' ? storedGps.accuracy : null)
        setBrowserGpsCapturedAt(null)
        gpsCenteredRef.current = false
      }

      showNotice(N.debugDesactivado, 'info')

      if (hasRememberedGpsReady(user)) {
        void handleRequestLiveGps({ silent: true, forceFocus: true, exitingDebug: true })
        window.setTimeout(() => {
          void handleRequestLiveGps({ silent: true, forceFocus: true, exitingDebug: true })
        }, 1500)
      }

      vibrate(8)
      return
    }

    if (
      gpsWatchRef.current !== null &&
      typeof window !== 'undefined' &&
      window.navigator.geolocation
    ) {
      window.navigator.geolocation.clearWatch(gpsWatchRef.current)
      gpsWatchRef.current = null
    }
    setBrowserGpsPosition(null)
    setBrowserGpsStatus('unavailable')
    setBrowserGpsFresh(false)
    setBrowserGpsAccuracy(null)
    setBrowserGpsCapturedAt(null)
    setLocalDebugEnabled(true)
    showNotice(N.modoPruebaActivo, 'info')
    vibrate([10, 16, 10])
  }

  function handleDebugSetPosition(position: { lat: number; lon: number }) {
    setLocalDebugEnabled(true)
    setLocalDebugPosition(position)
    setFollowPlayer(true)
    setFocusRequest({ target: 'player', token: Date.now() })
    // Con catch: sin él, un latido rechazado (limitador, sin cobertura) sale como
    // promesa sin capturar en la consola del móvil. Perder un latido da igual,
    // el siguiente lleva la posición buena.
    void sendHeartbeat({
      user,
      lat: position.lat,
      lon: position.lon,
      gps_status: 'ok',
      // 'manual': igual que heartbeatSourceRef más abajo, nunca GPS real
      // (ver backend/app/runtime/anti_cheat.py, MANUAL_POSITION_SOURCE).
      source: 'manual',
    }).catch(() => undefined)
    showNotice(N.posicionDebugActualizada, 'success')
    vibrate([10, 12, 10])
  }

  function handleFocusPlayer() {
    setRouteOverviewActive(false)
    setFollowPlayer(true)

    /**
     * Con posición -aunque sea la última de hace un rato- se centra YA.
     * El botón pedía siempre el GPS de nuevo: reiniciaba la escucha, sacaba
     * "Solicitando permiso de ubicación…" aunque el GPS funcionara y no
     * centraba hasta el punto siguiente. Si el punto es viejo, se pide otro
     * en silencio. Sólo sin GPS ninguno se pide con aviso.
     *
     * El punto nuevo NO vuelve a encuadrar (sin `forceFocus`): eran dos
     * encuadres seguidos, y con el GPS bailando bajo techo el segundo movía
     * el mapa otra vez. Ya en modo seguir, el mapa se desliza solo hasta él.
     */
    if (posicionEnMapa) {
      setFocusRequest({ target: 'player', token: Date.now() })
      vibrate(8)
      if (!playerPosition && !localDebugEnabled) void handleRequestLiveGps({ silent: true })
      return
    }

    void handleRequestLiveGps({ forceFocus: true })
  }

  function handleFocusNode() {
    if (!currentStage) {
      showNotice(N.nodoActivoInexistente, 'warn')
      vibrate(8)
      return
    }

    setFocusRequest({ target: 'node', token: Date.now() })
    showNotice(N.centradoEnNodo, 'info')
    vibrate(8)
  }

  function handleToggleFollow() {
    setFollowPlayer((current) => {
      const next = !current
      showNotice(next ? N.seguimientoActivado : N.mapaLibreActivado, 'info')
      vibrate(8)
      return next
    })
  }

  function handleToggleRouteOverview() {
    // Ver la ruta no necesita GPS: sin punto reciente, este botón también lo pedía.
    const stages = Array.isArray(payload.stages) ? payload.stages : []

    const hasRouteNodes = stages.some(
      (stage) => typeof stage.lat === 'number' && typeof stage.lon === 'number'
    )

    const nextToken = Date.now()

    if (routeOverviewActive || !hasRouteNodes) {
      // De vuelta a ti, con la misma regla que "centrar en mí".
      handleFocusPlayer()
      return
    }

    setRouteOverviewActive(true)
    setFollowPlayer(false)
    setFocusRequest({
      target: 'route',
      token: nextToken,
    })
  }

  function openInteraction() {
    // Para el Registro de partida: cuándo abrió el jugador este nodo. Va por la
    // misma cola que todo lo demás, así que también queda sin cobertura.
    if (currentStage) {
      // La entrada «hoja» la anota la propia hoja (sabe si el juego tiene «Comenzar»).
      ponerNodo(currentStage.id)
      void queueOfflineEvent({
        user,
        type: 'node_opened',
        source: 'offline_queue',
        node_id: String(currentStage.id ?? ''),
        payload: {
          stage_title: currentStage.title || '',
          kind: currentStage.kind || '',
          level: payload.level,
          // Sólo para el registro: el reloj (y la apertura que cuenta el servidor) arranca en la hoja (InteractionSheet).
          inicia_reloj: false,
        },
      }).catch(() => undefined)
    }
    setSubmitError(null)
    setActivePanel(null)
    setToolsOpen(false)
    setInteractionOpen(true)
  }

  async function handleRequestLiveGps(
    options: { silent?: boolean; forceFocus?: boolean; exitingDebug?: boolean } = {}
  ) {
    if (typeof window === 'undefined' || !window.navigator.geolocation) {
      setBrowserGpsStatus('unavailable')
      if (!options.silent) showNotice(N.gpsNoDisponibleDispositivo, 'warn')
      return
    }

    if (!window.isSecureContext) {
      setBrowserGpsStatus('error')
      setBrowserGpsFresh(false)
      if (!options.silent) showNotice(N.gpsRequiereHttps, 'warn')
      return
    }

    if (localDebugEnabled && !options.exitingDebug) {
      return
    }

    // Reactivar GPS debe crear un watch nuevo, no reutilizar uno bloqueado.
    if (gpsWatchRef.current !== null) {
      window.navigator.geolocation.clearWatch(gpsWatchRef.current)
      gpsWatchRef.current = null
    }

    setLocalDebugEnabled(false)
    setLocalDebugPosition(null)

    if (browserGpsStatusRef.current !== 'ready') {
      setBrowserGpsStatus('searching')
      setBrowserGpsFresh(false)
      setBrowserGpsCapturedAt(null)
    }

    if (!options.silent) showNotice(N.solicitandoPermisoUbicacion, 'info')

    // function, no const con flecha: onSuccess, cambiarAModoPorRed y onError
    // se referencian entre sí -cambiarAModoPorRed llama a onError dentro de
    // watchPosition, onError llama a cambiarAModoPorRed-. Con `const` eso
    // seguía dando en producción "Cannot access 'X' before initialization"
    // en CADA actualización de posición -reproducido y comprobado que
    // persistía tanto con esbuild como con terser, dos minificadores
    // distintos: no era cosa de uno en concreto, era este cruce en sí-. Una
    // `function` está izada entera (nombre Y cuerpo) en todo el ámbito, así
    // que el orden en que se escriban ya no puede importarle a nada.
    function onSuccess(position: GeolocationPosition) {
      if (localDebugEnabled) {
        return
      }

      // Un fix -en el modo que sea- demuestra que la vía actual funciona.
      gpsTimeoutsSeguidosRef.current = 0
      gpsEnLaCaja(true)

      const next = {
        lat: position.coords.latitude,
        lon: position.coords.longitude,
      }

      const nextAccuracy =
        typeof position.coords.accuracy === 'number' && Number.isFinite(position.coords.accuracy)
          ? Math.max(0, position.coords.accuracy)
          : null

      const capturedAt =
        typeof position.timestamp === 'number' && Number.isFinite(position.timestamp)
          ? position.timestamp
          : Date.now()

      /**
       * Revisión 19/10 de batería: cada fix (1 por segundo andando) re-renderizaba PlayerApp entero. Se
       * publica sólo si te has movido 2 m, la precisión cambió más de un 25 %, pasaron 10 s o el GPS no
       * estaba «listo». Los umbrales de frescura (45 s) y de abrir nodo (3 min) quedan muy por encima.
       */
      const previo = ultimoFixPublicadoRef.current
      const ahoraFix = Date.now()
      const publicar =
        previo === null ||
        browserGpsStatusRef.current !== 'ready' ||
        ahoraFix - previo.t >= 10_000 ||
        getDistanceMeters(previo, next) >= 2 ||
        (previo.precision === null) !== (nextAccuracy === null) ||
        (previo.precision !== null &&
          nextAccuracy !== null &&
          Math.abs(nextAccuracy - previo.precision) > 0.25 * Math.max(previo.precision, 1))
      setBrowserGpsStatus('ready')
      setBrowserGpsFresh(true)
      if (publicar) {
        ultimoFixPublicadoRef.current = { ...next, precision: nextAccuracy, t: ahoraFix }
        setBrowserGpsPosition(next)
        setBrowserGpsAccuracy(nextAccuracy)
        setBrowserGpsCapturedAt(capturedAt)
        rememberGpsPosition(user, next, {
          accuracy: nextAccuracy ?? undefined,
          capturedAt,
        })
      }
      rememberGpsReady(user)
      // El cierre del panel "misión offline lista" al conseguir GPS vive en
      // un efecto aparte (más abajo, sobre browserGpsFresh) y no aquí
      // dentro. Aquí dentro -en el propio callback del navegador- cualquier
      // variable adicional de fuera de handleRequestLiveGps, sea const o
      // ref, disparaba en producción "Cannot access 'X' before
      // initialization" en cada actualización de posición -reproducido de
      // forma determinista con Playwright/CDP, persistente cambiando el
      // nombre, el tipo de declaración Y el minificador (esbuild y
      // terser)-. Sea cual sea la causa exacta, la forma robusta de
      // evitarlo es no depender de nada ahí dentro que no sea del propio
      // handleRequestLiveGps: dejar que React reaccione al cambio de
      // estado, no leerlo a mano en un callback nativo del navegador.
      setLocalDebugEnabled(false)
      setLocalDebugPosition(null)

      if (options?.forceFocus && followPlayerRef.current) {
        gpsCenteredRef.current = true
        setFocusRequest({
          target: 'player',
          token: Date.now(),
        })
      }

      // Debouncing: el latido ('ok') se acumulará en heartbeatPositionRef
      // y se enviará agrupado cada 30 segundos mediante publishHeartbeat(),
      // ahorrando batería al no despertar la antena de red en cada paso.

      if (!options.silent && !gpsNoticeShownRef.current) {
        gpsNoticeShownRef.current = true
        showNotice(N.gpsRealActivado, 'success')
      }
    }

    // Bajar de precisión: el chip GPS pide fix de satélite, que bajo monte
    // cerrado o entre paredes de piedra puede no llegar NUNCA -no es que
    // tarde-. La ubicación por red (wifi/antena) es mucho menos precisa
    // -puede que no baste para entrar en un radio de 50m-, pero suele
    // responder donde el chip no lo hace, y es mejor tener un punto
    // aproximado que ninguno.
    function cambiarAModoPorRed() {
      if (gpsModoRef.current === 'por_red') return
      gpsModoRef.current = 'por_red'

      if (gpsWatchRef.current !== null) {
        window.navigator.geolocation.clearWatch(gpsWatchRef.current)
      }
      gpsWatchRef.current = window.navigator.geolocation.watchPosition(onSuccess, onError, {
        enableHighAccuracy: false,
        maximumAge: 15000,
        timeout: 20000,
      })

      if (!gpsAvisoModoRef.current) {
        gpsAvisoModoRef.current = true
        showNotice(N.gpsPrecisoNoResponde, 'info')
      }
    }

    function onError(error: GeolocationPositionError) {
      // TIMEOUT (code 3) while watching means the hardware GPS is still acquiring signal
      // (e.g. airplane mode with GPS chip active, or first cold fix outdoors).
      // Keep 'searching' so the UI shows "Buscando señal…" instead of a hard error.
      const isTimeout = error.code === 3 // GeolocationPositionError.TIMEOUT
      const sinSenal = error.code === error.POSITION_UNAVAILABLE
      const denied = error.code === error.PERMISSION_DENIED
      // A la caja negra sólo la caída de verdad (un timeout suelto es el chip buscando), una vez hasta que vuelva.
      if (denied || sinSenal) gpsEnLaCaja(false, error.code)

      // Ni denegado ni un timeout puntual: el chip -o el navegador- ya ha
      // tirado la toalla en modo preciso. Cada fallo de este tipo cuenta;
      // dos seguidos (o el equivalente en tiempo con TIMEOUT) y se cambia
      // a ubicación por red en vez de seguir insistiendo con lo mismo.
      if ((isTimeout || sinSenal) && gpsModoRef.current === 'preciso') {
        gpsTimeoutsSeguidosRef.current += 1
        if (gpsTimeoutsSeguidosRef.current >= 2) {
          cambiarAModoPorRed()
          return
        }
      }

      if (isTimeout) {
        // GPS hardware still working - don't flag as error
        if (browserGpsStatusRef.current !== 'ready') {
          setBrowserGpsStatus('searching')
        }
        // Don't show any notice for silent timeout retries
        return
      }

      // sinSenal en modo por_red: ni el chip ni la red han dado nada. Esto
      // sí es un error de verdad, no una vía que probar aparte -ya se probó-.
      setBrowserGpsStatus('error')
      setBrowserGpsFresh(false)
      if (!options.silent) {
        showNotice(denied ? N.permisoUbicacionDenegado : N.noSePudoObtenerUbicacion, 'warn')
      }
    }

    // getCurrentPosition: short timeout is fine for a quick first-fix attempt.
    // Siempre con satélite: es UNA lectura (lo que gasta es el seguimiento continuo, que lejos va en barato) y es la
    // que garantiza una posición de verdad sin wifi ni antena (revisión 19/10).
    window.navigator.geolocation.getCurrentPosition(onSuccess, onError, {
      enableHighAccuracy: true,
      maximumAge: 10000,
      timeout: 15000,
    })

    if (gpsWatchRef.current === null) {
      // Lejos del nodo (o todavía sin ningún punto de referencia): arrancar
      // ya en modo barato ahorra batería desde el primer segundo, no solo
      // tras fallar en preciso. Cerca, al revés: preciso desde ya, porque
      // ahí sí hace falta acertar el radio del nodo.
      const lejos =
        distanciaAlNodoRef.current === null || distanciaAlNodoRef.current > DISTANCIA_MODO_PRECISO_M
      // 'barato', no 'por_red': lejos es una elección, no un fallo (ver el intervalo de 90 s).
      gpsModoRef.current = lejos ? 'barato' : 'preciso'
      gpsTimeoutsSeguidosRef.current = 0
      // watchPosition: long timeout so the GPS chip can finish a cold fix
      // even in airplane mode (GPS satellite signal is independent of cellular/wifi)
      gpsWatchRef.current = window.navigator.geolocation.watchPosition(onSuccess, onError, {
        enableHighAccuracy: !lejos,
        maximumAge: lejos ? 15000 : 5000,
        timeout: 20000,
      })
    }
  }

  handleRequestLiveGpsRef.current = handleRequestLiveGps

  /**
   * Volver a bajar el mapa, a mano.
   *
   * Hacía falta por dos motivos, no por capricho: (1) si la ruta cambia
   * -nodos movidos, un nodo nuevo- el mapa guardado se queda con las teselas
   * viejas y nada lo vuelve a pedir, porque la comprobación de arranque sólo
   * mira si está completo, no si está al día; (2) no había ninguna forma de
   * VER la pantalla de carga una vez el mapa estaba guardado, así que no se
   * podía comprobar que funciona sin borrar los datos del navegador entero.
   *
   * (1) ya lo cubre la comprobación de la entrada, que compara la ruta; esto
   * queda para forzarlo a mano: baja de nuevo lo que falte Y la red de caminos.
   * Usa la misma pantalla de carga, con sólo el mapa en marcha.
   */
  async function handleRedownloadMap() {
    if (state.status !== 'ready') return
    const stages = Array.isArray(state.payload.stages) ? state.payload.stages : []
    if (stages.length === 0) return

    const payloadActual = state.payload
    const configActual = state.config

    const cargaDelMapa = (mapa: Partial<ProgresoDeParte>): EstadoDeCarga => ({
      app: { ...parteVacia('app'), estado: 'al_dia' },
      mision: { ...parteVacia('mision'), estado: 'al_dia' },
      mapa: { ...parteVacia('mapa'), estado: 'descargando', ...mapa },
    })

    setState({
      status: 'loading',
      mapProgress: { done: 0, total: 0, detail: 'Calculando el mapa de la ruta…' },
      carga: cargaDelMapa({ detalle: 'Calculando el mapa de la ruta…' }),
    })

    try {
      const resumen = await prefetchMissionMapTiles(
        stages,
        (progress) => {
          const numerico = progress.label === 'Mapa offline'
          setState({
            status: 'loading',
            mapProgress: {
              done: progress.done,
              total: progress.total,
              detail: progress.detail,
              label: progress.label,
            },
            carga: cargaDelMapa({
              hecho: numerico ? progress.done : 0,
              total: numerico ? progress.total : 0,
              detalle: progress.detail || progress.label,
            }),
          })
        },
        { forzarGrafo: true }
      )

      if (!resumen.completo) {
        setOfflineListo(false)
        showNotice(N.mapaSinCompletar(resumen.faltan ?? 0), 'warn')
      }
    } catch (err) {
      console.error('No se pudo volver a guardar el mapa', err)
      setOfflineListo(false)
    } finally {
      setState({ status: 'ready', payload: payloadActual, config: configActual })
      setMapRefreshToken((value) => value + 1)
    }
  }

  /**
   * Pide de una vez los permisos que falten, en «Prepararse».
   *
   * El de movimiento va PRIMERO: en iPhone `requestPermission()` sólo vale
   * llamado dentro del toque del jugador, y cada aviso anterior que hubiera que
   * esperar se lo comería. Después cámara, micrófono, ubicación y espacio.
   */
  async function pedirTodosLosPermisos() {
    if (permisoMovimiento !== 'ok') await pedirMovimiento()
    if (permisoCamara !== 'ok') await pedirCamara()
    if (rutaUsaMicrofono(payload.stages) && preparacion.microfono !== 'ok')
      await preparacion.pedirMicrofono()
    if (!hasBrowserGps) await handleRequestLiveGps({ forceFocus: true })
    if (preparacion.espacio.persistente !== true) await preparacion.pedirEspacio()
  }

  async function handleDownloadFieldProofs() {
    if (!fieldProofs.length) return
    showNotice(N.preparandoZip, 'info')

    let fallidas = 0

    try {
      /**
       * `jszip` se pide aqui, no arriba, asi que sale como un trozo aparte
       * -96 KB, 28 KB comprimido-. Va en la lista de paquetes del jugador
       * (`/player-precache.json`), asi que el modo offline lo guarda igual que
       * al resto; si aun asi faltase, esta linea falla y hay que decirlo.
       */
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()

      const promises = fieldProofs.map(async (proof, index) => {
        const url = proof.image_url || proof.thumbnail_url
        if (!url) {
          fallidas += 1
          return
        }

        try {
          const response = await fetch(url)
          if (!response.ok) throw new Error(`http ${response.status}`)
          const blob = await response.blob()
          const filename = `foto_${index + 1}_${proof.id}.jpg`
          zip.file(filename, blob)
        } catch (err) {
          // Antes esto era un console.warn y seguia: el ZIP salia incompleto y
          // se anunciaba como completado. El jugador borra el movil confiando
          // en que tiene sus fotos.
          fallidas += 1
          console.warn('[SAGA] no se pudo meter una foto en el ZIP', err)
        }
      })

      await Promise.all(promises)

      const blobData = await zip.generateAsync({ type: 'blob' })
      const safeUserName = String(payload.user || 'jugador')
        .replace(/[^a-z0-9]/gi, '_')
        .toLowerCase()
      const downloadUrl = URL.createObjectURL(blobData)
      const a = document.createElement('a')
      a.href = downloadUrl
      a.download = `fotos_saga_${safeUserName}.zip`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)

      setTimeout(() => URL.revokeObjectURL(downloadUrl), 5000)

      if (fallidas === 0) {
        showNotice(N.descargaZipCompletada, 'success')
      } else {
        showNotice(N.zipFaltanFotos(fallidas, fieldProofs.length), 'warn')
      }
    } catch (err) {
      console.error('[SAGA] no se pudo armar el ZIP de fotos', err)
      // Lo mas probable con diferencia es que no haya red: el trozo de jszip
      // no viene guardado en el movil. Decir solo "error" no ayuda a nadie.
      showNotice(N.noSePudoPrepararZip, 'warn')
    }
  }
  function handlePrimaryAction() {
    if (gpsActionRequired) {
      void handleRequestLiveGps({ forceFocus: true })
      return
    }

    if (currentStageIsPhysicalQr) {
      if (!runtime.canEnter) {
        showNotice(
          runtime.reason === 'missing_item'
            ? N.teFalta(stageItemGate?.requirement.label || N.unObjeto)
            : runtime.reason === 'out_of_range'
              ? N.acercateParaEscanear
              : N.activaGpsParaQr,
          'warn'
        )
        vibrate(8)
        return
      }

      setFocusRequest({ target: 'node', token: Date.now() })
      setQuickQrOpenSignal(Date.now())
      showNotice(N.escaneaTarjetaQr, 'info')
      vibrate([10, 16, 10])
      return
    }

    if (!runtime.canEnter) {
      // Antes esto salía en silencio y el botón parecía roto. Si lo que falta
      // es un objeto conviene decir dónde se consigue.
      if (runtime.reason === 'missing_item') {
        showNotice(N.teFalta(stageItemGate?.requirement.label || N.unObjeto), 'warn')
        vibrate(8)
      }
      return
    }

    setFocusRequest({ target: 'node', token: Date.now() })
    vibrate([10, 16, 10])
    showOverlay('activate')

    // Si el nodo exige una pieza y ya la llevas, se usa a la vista antes de
    // entrar. Antes el nodo se abría sin más y el objeto que tanto costó forjar
    // no se llegaba a ver en ningún momento.
    const requisito = readStageItemRequirement(currentStage)
    const claveNodo = String(currentStage?.id ?? currentStage?.title ?? '')
    if (requisito && !stageItemGate && !usedItemStagesRef.current.has(claveNodo)) {
      setUseItemPrompt({ label: requisito.label, itemId: requisito.itemId })
      return
    }

    // Antes se intentaba reproducir /media/<id>-historia.mp4 en TODOS los
    // nodos. Esos vídeos no existen, así que el jugador se comía una pantalla
    // negra con un botón "Saltar" en cada nodo. Se entra directo al contenido.
    proceedToInteraction()
  }

  /**
   * Milisegundos desde que se abrió el nodo actual.
   *
   * Lo lleva nodeClock, no un ref: un ref se pierde al recargar y volvía a
   * empezar de cero. El reloj arranca la primera vez que se abre el nodo y no
   * se para hasta superarlo.
   */
  function tiempoEnNodo() {
    const clave = claveDelNodo()
    if (!clave) return 0
    return tiempoDelNodo(user, clave)
  }

  /** Misma clave en todas partes: la hoja de interacción usa `stage.id`. */
  function claveDelNodo() {
    return String(currentStage?.id ?? '')
  }

  function proceedToInteraction() {
    // Cada tipo de nodo enseña su texto UNA vez:
    //
    //  - Coleccionable: la pantalla de recoger ya lleva el texto dentro, así
    //    que abrir antes la historia lo mostraba dos veces seguidas.
    //  - Punto de control: no hay reto que jugar. Detrás de la historia sólo
    //    aparecía una pantalla con la distancia ("N km"), que no aporta nada
    //    y encima confunde cuando se juega en remoto. La historia ES el nodo.
    //  - Minijuego: historia y después el reto, como hasta ahora.
    if (isMapCollectible) {
      openInteraction()
      return
    }

    const clave = claveDelNodo()
    const yaVista = introMostradaRef.current.has(clave)

    /**
     * Leer NO cuenta. El reloj arranca con el reto.
     *
     * Antes se ponía en marcha aquí, al abrir el nodo, con lo que la pantalla
     * que cuenta la historia y explica en qué consiste el juego ya sumaba
     * segundos. Eso penaliza a quien lee entero y premia a quien se lo salta, y
     * en una ruta que se hace toda junta no distingue a nadie por jugar mejor.
     *
     * Ahora lo arranca la hoja del reto, que es cuando de verdad empieza:
     * el trazado del patrón, la foto del mosaico, las señales, la bola. Y para
     * al superarlo, que el nodo ya está hecho.
     */

    if (currentStage?.intro_body && !yaVista) {
      introMostradaRef.current.add(clave)
      setActiveStageIntro(true)
      return
    }

    if (isCheckpointStage) {
      /**
       * Un punto de control no suma tiempo.
       *
       * No hay reto que cronometrar: se llega y se lee. Contaba lo que se
       * tardase en leer el texto, asi que quien lee despacio salia penalizado
       * por leer, y eso no distingue a nadie en una ruta que se hace junta.
       */
      void handleSubmitCode('OK', 0)
      return
    }

    openInteraction()
  }

  function handleMapNodeTap() {
    if (payload.finished) return

    vibrate(8)

    if (!currentStage) {
      showNotice(N.completaEtapaAnterior, 'warn')
      return
    }

    setFocusRequest({ target: 'node', token: Date.now() })

    if (currentStageIsPhysicalQr) {
      if (!runtime.canEnter) {
        showNotice(
          runtime.reason === 'missing_item'
            ? N.teFalta(stageItemGate?.requirement.label || N.unObjeto)
            : runtime.reason === 'out_of_range'
              ? N.acercateParaEscanear
              : N.activaGpsParaQr,
          'warn'
        )
        return
      }

      setQuickQrOpenSignal(Date.now())
      showNotice(N.escaneaTarjetaQr, 'info')
      return
    }

    if (runtime.canEnter) {
      if (isMapCollectible) {
        handlePrimaryAction()
      } else {
        showNotice(N.yaEstasEnRango, 'info')
      }
      return
    }

    if (runtime.reason === 'out_of_range') {
      showNotice(
        distanceMeters !== null ? N.demasiadoLejos(distanceMeters) : N.fueraDeRango,
        'warn'
      )
      return
    }

    if (runtime.reason === 'gps_unavailable' || runtime.reason === 'distance_unknown') {
      showNotice(N.gpsNoDisponibleActivalo, 'info')
      return
    }

    if (runtime.reason === 'missing_stage') {
      showNotice(N.completaNodoAnterior, 'warn')
      return
    }

    if (runtime.reason === 'missing_item') {
      showNotice(N.teFalta(stageItemGate?.requirement.label || N.unObjeto), 'warn')
      return
    }

    showNotice(N.nodoNoDisponibleTodavia, 'info')
  }

  /**
   * Envía el código del nodo. Devuelve true si el nodo quedó superado.
   *
   * Antes no devolvía nada y el escáner de QR daba por bueno el avance sin
   * mirar: si esta llamada se descartaba —el candado ocupado por otro envío en
   * marcha—, el jugador leía "nodo completado" y no había avanzado. Tenía que
   * escanear una segunda vez.
   *
   * Lo que decide vive en `avance/`: aquí sólo se conectan los cables que esa
   * decisión necesita del componente. Eran 341 líneas en medio de este fichero.
   */
  async function handleSubmitCode(
    code: string,
    timeSpentMs?: number,
    penaltyMs?: number,
    /** Escrito a mano en una casilla de respaldo. */
    aMano?: boolean
  ): Promise<boolean> {
    return enviarCodigo(
      {
        payload,
        currentStage,
        esColeccionable: isMapCollectible,
        claveDelNodo: claveDelNodo(),
        candado: submitLockRef,
        setSubmitting,
        setSubmitError,
        cerrarHoja: () => setInteractionOpen(false),

        sumarAlMarcador: (ms) => {
          setState((prev) => {
            if (prev.status !== 'ready') return prev
            const vivo = prev.payload.live_status || {}
            return {
              ...prev,
              payload: {
                ...prev.payload,
                live_status: {
                  ...vivo,
                  total_time_ms: Number(vivo.total_time_ms || 0) + ms,
                },
              },
            }
          })
        },

        ponerPartidaSinServidor: (payloadLocal) => {
          setState((prev) => ({
            status: 'ready',
            payload: payloadLocal,
            config: prev.status === 'ready' ? prev.config : { map_zoom: 16 },
          }))
          setMapRefreshToken((value) => value + 1)
        },

        refrescarPartida: refreshPayload,
        aviso: showNotice,
        pantalla: showOverlay,
      },
      { code, timeSpentMs, penaltyMs, aMano }
    )
  }

  const celdaDelRelevo = celdaDelRelevoDeCarga
  const tarjetaDePermisos = tarjetaDePermisosCon(hasBrowserGps)

  return (
    <ScreenFrame mobile={isPhone}>
      {menuDeGestos ? (
        <Suspense fallback={null}>
          <MenuDeGestos
            alGesto={(clip) => {
              // El menú se queda abierto: la vista previa es tu muñeco en el mapa (5.52).
              window.dispatchEvent(new CustomEvent(EVENTO_GESTO, { detail: clip }))
              // Y desde 5.59 también lo ven los demás (sin cobertura, sólo tú: no se reintenta).
              void enviarReaccion({ user, gesto: clip }).catch(() => undefined)
            }}
            alMensaje={(id) => {
              window.dispatchEvent(new CustomEvent(EVENTO_MENSAJE, { detail: id }))
              void enviarReaccion({ user, mensaje: id }).catch(() => undefined)
            }}
            alTienda={() => {
              setMenuDeGestos(false)
              window.dispatchEvent(new CustomEvent(EVENTO_ELEGIR_PERSONAJE))
            }}
            alCerrar={() => setMenuDeGestos(false)}
          />
        </Suspense>
      ) : null}
      {eleccion === 'cambiar' ? (
        <GestorDePersonaje
          usuario={user}
          modo="cambiar"
          color="#3b82f6"
          actual={personajeLocal(user)}
          alTerminar={() => setEleccion(null)}
        />
      ) : null}
      {/**
       * El velo va FUERA del marco del juego (portal a <body>): el marco entra
       * fundiendo desde transparente (`saga-app-fade-in`) y, con el velo dentro,
       * al terminar la carga toda la pantalla se apagaba de golpe un instante
       * -medio segundo largo si el mapa ocupaba el hilo al montarse- antes de
       * seguir con los permisos.
       */}
      {velo
        ? createPortal(
            <div
              // Deja de ser decorado cuando lleva los permisos dentro: ahi hay
              // botones que hay que poder pulsar y leer con un lector de pantalla.
              aria-hidden={permisosPendientes && !payload.finished ? undefined : true}
              data-saga-anim="velo"
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 999999,
                pointerEvents: 'none',
              }}
            >
              {/**
               * Dentro va LA MISMA pantalla de carga, no una copia de su fondo.
               *
               * El velo era solo el degradado. El logo, el porcentaje y el texto
               * se esfumaban en seco en el instante del relevo, asi que aunque el
               * fondo se fundiera bien, lo que el ojo miraba -el centro- pegaba un
               * corte. Ahora se funde la pantalla entera, con su contenido: los
               * mismos pixeles que habia, apagandose.
               */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  /**
                   * BUG REAL: "se ve el mapa un segundo, luego funde a negro, y
                   * luego vuelve el mapa". Este contenido se apagaba en 260ms,
                   * pero la capa negra de abajo (`sagaVeloNegro`) no llega a
                   * opacidad 1 hasta su 32% -480ms de sus 1500ms totales-. Entre
                   * los 260ms y los 480ms NINGUNA de las dos capas cubre del
                   * todo: el contenido ya se ha ido y el negro todavía no ha
                   * llegado, así que el mapa de debajo -ya montado, porque
                   * `status` es 'ready'- asoma por la rendija.
                   *
                   * El retraso de aqui hace que el contenido se quede opaco
                   * hasta que el negro YA está sólido del todo (480ms); a partir
                   * de ahi puede desaparecer sin que se note, porque el negro ya
                   * lo tapa. 490/200 deja margen de sobra antes de que el negro
                   * empiece a levantarse (930ms, su 62%).
                   */
                  opacity: veloSaliendo ? 0 : 1,
                  transition: veloSaliendo
                    ? 'opacity 200ms ease-in 490ms'
                    : 'opacity 260ms ease-in',
                  // Con los permisos dentro se puede tocar (y desplazar en móviles bajos).
                  pointerEvents:
                    permisosPendientes && !payload.finished && !veloSaliendo ? 'auto' : 'none',
                }}
              >
                {ultimaCargaRef.current ? (
                  /**
                   * La carga terminó en la pantalla con barra: sigue ESA misma
                   * pantalla (barra al 100 % desde donde iba). La previsión se
                   * apaga en su sitio y en ese mismo hueco sube la tarjeta de
                   * permisos: nada salta ni cambia de pantalla.
                   */
                  <PantallaDeCarga
                    partes={
                      // «Entrar igualmente» deja lo que faltaba tal cual; si no, terminó.
                      entrarIgualmenteRef.current
                        ? ultimaCargaRef.current
                        : darPorTerminada(ultimaCargaRef.current)
                    }
                    modo="entrada"
                    continuar
                  >
                    {payload.finished ? (
                      <PrevisionDePartida />
                    ) : (
                      <div style={{ display: 'grid', width: '100%', justifyItems: 'center' }}>
                        {/* Si la tarjeta ya salió en la carga, la previsión no vuelve a asomar. */}
                        {permisosEnLaCargaRef.current ? null : (
                          <div style={{ ...celdaDelRelevo, animation: SALIDA_EN_SU_SITIO }}>
                            <PrevisionDePartida />
                          </div>
                        )}
                        <div style={celdaDelRelevo}>{tarjetaDePermisos}</div>
                      </div>
                    )}
                  </PantallaDeCarga>
                ) : (
                  <SplashScreen progress={100} detail={ultimoDetalleRef.current}>
                    {payload.finished ? null : tarjetaDePermisos}
                  </SplashScreen>
                )}
              </div>

              {/**
               * "Que sea mas fundida en negro y que aparezca mejor."
               *
               * Antes esto era un unico crossfade de 620ms de la pantalla de
               * carga entera contra el mapa: en cuanto la opacidad bajaba un
               * poco ya se veia el mapa detras, asomando rapido -no un fundido a
               * negro, un cruce-. Ahora hay una capa negra propia por encima:
               * sube a opaca, SE QUEDA un instante a negro puro -tapando el
               * relevo de contenido de arriba, que para entonces ya se ha ido- y
               * luego se retira ella sola, descubriendo el mapa ya hecho. Eso es
               * lo que de verdad se lee como "fundido a negro", no un cruce de
               * dos capas a la vez.
               */}
              {veloSaliendo ? (
                <div
                  data-saga-anim="velo-negro"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: '#000',
                    // 950 -> 1500: "el fundido al momento sigue siendo demasiado
                    // rapido". Mismo reparto de porcentajes en el keyframe, asi
                    // que el negro se sostiene proporcionalmente igual, solo que
                    // el conjunto dura medio segundo mas.
                    animation: 'sagaVeloNegro 1500ms cubic-bezier(0.4, 0, 0.2, 1) forwards',
                  }}
                  onAnimationEnd={(event) => {
                    if (event.target !== event.currentTarget) return
                    if (event.animationName !== 'sagaVeloNegro') return
                    setVelo(false)
                  }}
                />
              ) : null}
            </div>,
            document.body
          )
        : null}
      {/*
        Frontera propia (auditoría 23/10): un fallo al PINTAR el mapa ya no cambia la partida entera por la
        pantalla de error. En su lugar, la brújula al nodo (la misma que sin WebGL) y un botón para reintentarlo;
        el GPS, el HUD y la cola de avances siguen a lo suyo.
      */}
      <FronteraLocal
        zona="mapa"
        respaldo={(reiniciar) => (
          <>
            {hayWebGL() && !payload.finished ? (
              <BrujulaSinMapa
                destino={
                  stagePosition
                    ? { ...stagePosition, title: currentStage?.title || undefined }
                    : null
                }
                posicion={unlockPosition || displayPosition}
                radio={stageRadius}
              />
            ) : null}
            <button type="button" onClick={reiniciar} style={botonReintentarMapa}>
              Reintentar el mapa
            </button>
          </>
        )}
      >
        <Suspense fallback={null}>
          <MapSurfaceGL
            currentStage={currentStage}
            missionStages={payload.stages || []}
            currentLevel={payload.level || 0}
            playerPosition={posicionEnMapa}
            tresD={mapaTresD}
            focusRequest={focusRequest}
            followPlayer={followPlayer}
            onUserMapMove={() => {
              setFollowPlayer(false)
              setRouteOverviewActive(false)
            }}
            onRumbo={setRumboMapa}
            fieldProofs={todasAsFotos}
            onOpenFieldProofs={setSelectedFieldProofs}
            // El mapa se abre YA donde estás (GPS, modo prueba o última posición):
            // abrirlo en el nodo y deslizarlo hasta ti al terminar de cargar era el salto.
            initialCenter={
              (posicionEnMapa ? { lat: posicionEnMapa.lat, lon: posicionEnMapa.lon } : undefined) ??
              browserGpsPosition ??
              (stagePosition ? { lat: stagePosition.lat, lon: stagePosition.lon } : undefined)
            }
            selfProfile={{
              ...(payload.profile || {}),
              user: payload.user,
              display_name: payload.display_name || payload.user,
              gps_status: gpsState,
            }}
            onListo={() => setMapaListo(true)}
            gpsState={gpsState}
            gpsAccuracy={browserGpsAccuracy}
            debugSimulation={localDebugEnabled || Boolean(localDebugPosition)}
            onDebugSetPosition={handleDebugSetPosition}
            onNodeTap={handleMapNodeTap}
            otherPlayers={teamMapMarkers}
          />
        </Suspense>
      </FronteraLocal>

      {/* Sin WebGL no hay mapa: al menos distancia y rumbo al nodo (auditoría M2). */}
      {!hayWebGL() && !payload.finished ? (
        <BrujulaSinMapa
          destino={
            stagePosition ? { ...stagePosition, title: currentStage?.title || undefined } : null
          }
          posicion={unlockPosition || displayPosition}
          radio={stageRadius}
        />
      ) : null}

      {!isSecure && !hideInsecureNotice ? (
        <div style={insecureNoticeCardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
            <div style={insecureNoticeTitle}>⚠️ ENTORNO NO SEGURO (HTTP)</div>
            <button
              type="button"
              aria-label="Pechar aviso"
              onClick={() => setHideInsecureNotice(true)}
              style={{
                background: 'none',
                border: 'none',
                color: '#ffffff',
                fontSize: 16,
                fontWeight: 900,
                cursor: 'pointer',
                // Medido por el banco: 20x23, el area de toque mas pequeña de
                // toda la aplicacion, y sin etiqueta. El relleno agranda la
                // zona pulsable a 44 y el margen negativo se lo devuelve a la
                // maquetacion, asi que la cruz se ve donde se veia.
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: 44,
                minHeight: 44,
                padding: 10,
                margin: '-12px -14px 0 0',
              }}
            >
              ×
            </button>
          </div>
          {/**
           * Una línea, en idioma de jugador.
           *
           * Aquí había un bloque con `ngrok` y `chrome://flags/...` dentro.
           * Visto en el móvil ocupaba un cuarto de la pantalla, encima del
           * mapa, y le hablaba a quien programa, no a quien juega: nadie en
           * el monte va a tocar una bandera de Chrome. Lo que el jugador
           * necesita saber es UNA cosa -aquí no hay GPS- y a quién avisar.
           * El detalle técnico vive donde sirve: en la documentación de
           * despliegue.
           */}
          <div style={insecureNoticeBody}>
            Esta dirección no es segura, así que el navegador no deja usar el GPS. Avisa a quien
            monta la misión.
          </div>
        </div>
      ) : null}

      <div style={getTopScrimStyle(isPhone)} />

      <div style={getTopOverlayStyle(isPhone)}>
        <PlayerShell payload={payload} currentStage={currentStage} />
      </div>

      <div style={getToastOverlayStyle(isPhone)}>
        <ToastNotice notice={uiNotice} />
      </div>

      {/*
        Mientras el avance esta EN VUELO, la linea callada lo dice.

        Medido con red lenta: el jugador pulsaba, se cerraba la historia y la
        pantalla no cambiaba en 11,8 segundos. El indicador de `submitting`
        existia, pero vive dentro del panel de interaccion, que para entonces ya
        se ha cerrado: en el mapa no quedaba ninguna senal, y doce segundos son
        de sobra para pensar que no ha funcionado y volver a pulsar.

        Va como expresion de render y NO como hook nuevo: `submitting` ya
        existe, y un hook detras de un `return` temprano tira esta pantalla
        entera con el error 310. Al resolverse el envio vuelve `uiQuiet`, que
        para entonces ya lleva el aviso de «superado sin conexion» si lo hubo.
      */}
      <div style={getQuietOverlayStyle(isPhone)}>
        <QuietNotice notice={submitting ? { message: 'Rexistrando…' } : uiQuiet} />
      </div>

      {/* Nodos que el servidor no aceptó y el móvil dio por buenos. */}
      <AvisoDeNodosNoAceptados
        user={payload.user}
        stages={payload.stages || []}
        level={payload.level || 0}
        mobile={isPhone}
      />

      {/* Sin cobertura: qué tiene de malo lo guardado con lo que se entró. */}
      {avisoGuardado && !avisoGuardadoCerrado ? (
        <AvisoDeLoGuardado
          estado={avisoGuardado}
          mobile={isPhone}
          onCerrar={() => setAvisoGuardadoCerrado(true)}
        />
      ) : null}

      {/* El tiempo en la zona: chip y avisos de lluvia, tormenta o viento. */}
      <TiempoDelJuego mobile={isPhone} />

      {/* Sin cobertura: que se vea que se juega igual y que se guarda todo (16/10). */}
      <AvisoDeCobertura mobile={isPhone} />

      <PanelDiferido
        abierto={selectedFieldProofs.length > 0}
        alCerrar={() => setSelectedFieldProofs([])}
      >
        <FieldPhotoViewer
          open={selectedFieldProofs.length > 0}
          proofs={selectedFieldProofs}
          viewerUser={payload.user}
          onClose={() => setSelectedFieldProofs([])}
          onDelete={handleDeleteFieldProof}
        />
      </PanelDiferido>

      <PanelDiferido abierto={fieldCameraOpen} alCerrar={() => setFieldCameraOpen(false)}>
        <FieldCameraCapture
          open={fieldCameraOpen}
          busy={fieldPhotoUploading}
          onClose={() => setFieldCameraOpen(false)}
          onCapture={handleFieldCameraCapture}
        />
      </PanelDiferido>

      <FieldPrepPanel
        /**
         * Sale también si falta algún permiso, aunque la misión ya esté
         * descargada: el jugador entraba sin flecha ni líneas y no había nada en
         * pantalla que dijese qué pasaba.
         *
         * `prepCerrada` manda sobre todo lo demás. Sin eso la tarjeta seguía
         * ahí mientras faltase un permiso, la X no hacía nada y no se podía
         * quitar de en medio: si el permiso de cámara fallaba, quedaba fija.
         */
        /**
         * `!showPrologue`: BUG REAL, visto en captura.
         *
         * El prólogo (StoryModal) se abre solo al entrar, y este panel podía
         * abrirse en el mismo instante -falta la cámara, por ejemplo-. Los
         * dos son overlays de pantalla completa centrados; el velo del
         * prólogo es semitransparente (rgba .4), así que no tapaba al otro:
         * se veían LOS DOS A LA VEZ, uno asomando a través del otro, con la
         * tarjeta "ANTES DE SALIR" incrustada a media historia del prólogo.
         * Ahora el panel espera a que se cierre el prólogo primero.
         *
         * `!velo`: BUG REAL, "no hay animación al entrar".
         *
         * El panel SÍ tiene animación de entrada (sagaPanelEntra, 260ms), y
         * SÍ se estaba disparando -React lo monta de nuevo cada vez que
         * `visible` pasa a true-. El problema es que se montaba AL MISMO
         * TIEMPO que el velo que disuelve la pantalla de carga, y ese velo
         * dura 620ms a z-index 999999: la animación del panel (260ms)
         * terminaba entera mientras el velo todavía lo tapaba del todo. Para
         * cuando el velo se iba, el panel ya estaba quieto, así que se veía
         * aparecer de golpe. La animación existía; nunca se llegó a ver.
         */
        visible={
          !velo &&
          !showPrologue &&
          !prepCerrada &&
          (offlinePrepVisible || permisoMovimiento !== 'ok' || permisoCamara !== 'ok') &&
          !payload.finished
        }
        mobile={isPhone}
        hasOfflineMission={hasOfflineMission}
        hasBrowserGps={hasBrowserGps}
        offlinePrepState={offlinePrepState}
        browserGpsStatus={browserGpsStatus}
        onPrepareOfflinePack={preparacion.abrir}
        onRequestGps={() => void handleRequestLiveGps({ forceFocus: true })}
        onDismiss={() => {
          setPrepCerrada(true)
          setOfflinePrepVisible(false)
        }}
        permisoCamara={permisoCamara}
        permisoMovimiento={permisoMovimiento}
        onRequestCamera={() => void pedirCamara()}
        onRequestMotion={() => void pedirMovimiento()}
      />

      {overlayState ? <CelebrationOverlay state={overlayState} /> : null}

      <PanelDiferido abierto={Boolean(useItemPrompt)} alCerrar={() => setUseItemPrompt(null)}>
        <UseItemOverlay
          open={Boolean(useItemPrompt)}
          label={useItemPrompt?.label || ''}
          itemId={useItemPrompt?.itemId || ''}
          onUsed={() => {
            usedItemStagesRef.current.add(String(currentStage?.id ?? currentStage?.title ?? ''))
            setUseItemPrompt(null)
            proceedToInteraction()
          }}
          onCancel={() => setUseItemPrompt(null)}
        />
      </PanelDiferido>

      {payload.finished && !dismissedFinishScreen ? (
        <PanelDiferido abierto alCerrar={() => setDismissedFinishScreen(true)}>
          <MissionCompleteScreen
            displayName={payload.display_name || payload.user}
            selfUser={payload.user}
            players={rankingPlayers}
            totalNodes={payload.stages?.length || 0}
            photoCount={todasAsFotos.filter((p) => p.user === payload.user).length || 0}
            onDismiss={() => setDismissedFinishScreen(true)}
            onExit={() => window.location.assign('/')}
          />
        </PanelDiferido>
      ) : null}

      {/**
       * La fila de iconos vive DENTRO del contenedor de la barra de abajo.
       *
       * Estaba suelta, colocada con `position: fixed` y una cuenta desde el
       * suelo: alto supuesto de la tarjeta + un hueco. Esa cuenta fallo dos
       * veces seguidas -medido en produccion: 12px de aire primero, 16px
       * despues- porque el alto de la tarjeta cambia con el texto de ayuda y
       * la medida en vivo llega tarde o no llega.
       *
       * Aqui no hay cuenta: van una encima de otra en el flujo normal, con
       * su hueco de verdad. No se pueden tocar aunque la tarjeta crezca.
       */}
      <div
        style={{
          ...getBottomOverlayStyle(isPhone),
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        {/*
          Se esconde con cualquier pantalla encima: la clasificación, la mochila
          o la hoja del reto lo taparían a medias, que es justo el estorbo que
          tenía cuando vivía pegado al botón del nodo.
        */}
        {!interactionOpen &&
        activePanel !== 'details' &&
        !toolsOpen &&
        !rankingOpen &&
        !overlayState ? (
          <div
            className="saga-hud-quick"
            style={getMapQuickControlsStyle(isPhone, hudBottomHeight)}
          >
            <QuickProofPanel
              user={user}
              mobile={isPhone}
              hidden={false}
              openSignal={quickQrOpenSignal}
              showLauncher={false}
              // El escáner manda sólo el tiempo de cámara; la penalización de 2
              // minutos por usar el respaldo se suma aquí, una sola vez.
              onRescueCode={(code, timeSpentMs) =>
                handleSubmitCode(code, timeSpentMs, 120000, true)
              }
              // 15/10: la huella (hashes) de la pegatina, no el código: se compara sin red en clasificarQr.
              activeQr={huellaQr(currentStage)}
              onQrValidated={(code, timeSpentMs) => handleSubmitCode(code, timeSpentMs)}
              // Para reconocer la pegatina de OTRO nodo y no darla por buena.
              missionQr={(payload.stages || []).map((nodo) => huellaQr(nodo))}
              currentStageIndex={typeof payload.level === 'number' ? payload.level : null}
            />

            <button
              type="button"
              style={mapRouteToggleInlineButton}
              disabled={fieldPhotoUploading}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                handleOpenFieldCamera()
              }}
              aria-label="Hacer foto de campo"
              title="Hacer foto de campo"
            >
              <span aria-hidden="true" style={mapQuickIcon}>
                {fieldPhotoUploading ? '⏳' : <IconoCamara />}
              </span>
            </button>

            {state.config?.prologue_body ||
            state.config?.prologue_title ||
            state.config?.prologue_subtitle ? (
              <button
                type="button"
                style={mapPrologueButton}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  setShowPrologue(true)
                }}
                aria-label="Historia"
                title="Leer historia"
              >
                <span aria-hidden="true" style={mapQuickIcon}>
                  <IconoLibro />
                </span>
              </button>
            ) : null}

            <button
              type="button"
              style={rankingOpen ? mapQuickButtonActive : mapRouteToggleInlineButton}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                openRanking()
              }}
              aria-label="Trofeo"
              title="Clasificación"
            >
              <span aria-hidden="true" style={mapQuickIcon}>
                <IconoTrofeo />
              </span>
            </button>

            <button
              type="button"
              style={mapRouteToggleInlineButton}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                window.dispatchEvent(new CustomEvent(EVENTO_ELEGIR_PERSONAJE))
              }}
              aria-label={locale === 'gl' ? 'Tenda de roupa' : 'Tienda de ropa'}
              title={locale === 'gl' ? 'Tenda de roupa' : 'Tienda de ropa'}
              data-saga-boton="tienda-de-ropa"
            >
              <span aria-hidden="true" style={mapQuickIcon}>
                <IconoCamiseta />
              </span>
            </button>

            <button
              type="button"
              // El color va con la ETIQUETA: "3D" claro, "2D" oscuro. Es lo
              // que dice a dónde vas: claro invita a subir a 3D, oscuro a
              // bajar a plano. 20/10: el "3D" era azul claro sobre celeste
              // translúcido y no se leía: ahora azul SÓLIDO con la letra oscura.
              style={mapaTresD ? mapRouteToggleInlineButton : mapQuickButtonActive}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                setMapaTresD((valor) => !valor)
              }}
              aria-label={mapaTresD ? 'Ver el mapa plano' : 'Inclinar el mapa'}
              title={mapaTresD ? 'Ver el mapa plano' : 'Inclinar el mapa'}
            >
              <span aria-hidden="true" style={{ ...mapQuickIcon, fontSize: 12, fontWeight: 900 }}>
                {mapaTresD ? '2D' : '3D'}
              </span>
            </button>

            <button
              type="button"
              style={routeOverviewActive ? mapQuickButtonActive : mapRouteToggleInlineButton}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                handleToggleRouteOverview()
              }}
              aria-label={
                routeOverviewActive ? 'Volver a mi ubicación y seguirme' : 'Ver todos los nodos'
              }
              title={
                routeOverviewActive ? 'Volver a mi ubicación y seguirme' : 'Ver todos los nodos'
              }
            >
              <span aria-hidden="true" style={mapQuickIcon}>
                {/* La aguja gira con el mapa: si el norte no está arriba, se ve
                    aquí, y un toque encuadra con el norte arriba. Un solo
                    botón para encuadrar y enderezar; no hace falta otro. */}
                <span
                  aria-hidden="true"
                  style={{
                    display: 'inline-flex',
                    transform: rumboMapa !== 0 ? `rotate(${-rumboMapa}deg)` : undefined,
                    transition: 'transform 140ms linear',
                  }}
                >
                  {/* Siempre la brújula: cambiar de icono al activarse hacía
                      creer que había un botón más. El estado lo dice el
                      color (encendido = viendo la ruta). */}
                  <IconoBrujula />
                </span>
              </span>
            </button>

            {!followPlayer ? (
              <button
                type="button"
                /**
                 * Una burbuja mas de la fila, no una pastilla verde.
                 *
                 * Heredaba la burbuja redonda y luego la deformaba: fondo verde
                 * translucido, `width: auto`, relleno de 12 y la palabra
                 * "CENTRAR" dentro. Entre cuatro circulos oscuros de 38px salia
                 * una pildora verde ancha de otra aplicacion.
                 *
                 * Y SE QUITA DEL TODO cuando no hace falta, no se deja
                 * invisible: con `opacity: 0` seguia ocupando sus 38px y su
                 * hueco, asi que las otras cuatro burbujas quedaban descuadradas
                 * hacia la izquierda. Invisible no es lo mismo que ausente.
                 */
                style={{
                  ...mapRouteToggleInlineButton,
                  color: 'var(--theme-primary)',
                }}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  handleFocusPlayer()
                }}
                aria-label="Centrar en mi ubicación"
                title="Centrar en mi ubicación"
              >
                <span aria-hidden="true" style={mapQuickIcon}>
                  <IconoDiana />
                </span>
              </button>
            ) : null}
          </div>
        ) : null}
        {/* saga-map-quick-controls-row-v1 */}

        {qrPayloadActual && !interactionOpen && !rankingOpen && activePanel !== 'details' ? (
          <QrScanClock user={user} payload={qrPayloadActual} />
        ) : null}

        <PlayerHud
          user={payload.user}
          missionPayload={payload}
          currentStage={currentStage}
          level={payload.level}
          finished={payload.finished}
          gpsState={gpsState}
          distanceMeters={distanceMeters}
          inRange={inRange}
          debugEnabled={effectiveDebugEnabled}
          toolsOpen={toolsOpen}
          playerHref={playerHref}
          adminHref={adminHref}
          primaryLabel={primaryLabel}
          primaryTone={runtime.primaryTone}
          primaryDisabled={primaryDisabled}
          primaryReason={runtime.reason}
          helperText={hudHelperText}
          detailsOpen={activePanel === 'details'}
          onPrimaryAction={handlePrimaryAction}
          onToggleDetails={() => togglePanel('details')}
          onOpenTools={openTools}
          onCloseTools={closeTools}
          onToggleDebug={handleToggleDebug}
          onDownloadFieldProofs={handleDownloadFieldProofs}
          onRedownloadMap={() => void handleRedownloadMap()}
          onPrepareOffline={preparacion.abrir}
          fieldPhotoCount={todasAsFotos.length}
          pendingFieldPhotoCount={fotosPendentes.length}
          submitting={submitting}
          errorMessage={submitError}
          onSubmitCode={handleSubmitCode}
        />
      </div>

      <PanelDiferido abierto={rankingOpen} alCerrar={closeRanking}>
        <RankingSheet
          open={rankingOpen}
          players={rankingPlayers}
          onClose={closeRanking}
          selfUser={payload.user}
        />
      </PanelDiferido>

      <PanelDiferido abierto={interactionOpen} alCerrar={() => setInteractionOpen(false)}>
        <InteractionSheet
          open={interactionOpen}
          user={payload.user}
          currentStage={currentStage}
          helperText={runtime.helperText}
          submitting={submitting}
          onClose={() => {
            if (!submitting) setInteractionOpen(false)
          }}
          onSubmitCode={handleSubmitCode}
          onShowHistory={currentStage?.intro_body ? () => setActiveStageIntro(true) : undefined}
          totalTimeMs={payload.live_status?.total_time_ms || 0}
          appPosition={displayPosition}
          appAccuracy={localDebugPosition ? null : browserGpsAccuracy}
        />
      </PanelDiferido>

      {payload.finished && dismissedFinishScreen ? (
        <button
          type="button"
          style={floatingTrophyButton}
          onClick={() => setDismissedFinishScreen(false)}
          aria-label="Ver pantalla de finalización"
          title="Ver pantalla de finalización"
        >
          🏆
        </button>
      ) : null}

      {showPrologue && state.status === 'ready' && state.config && (
        <StoryModal
          title={state.config.prologue_title || 'Prólogo'}
          subtitle={state.config.prologue_subtitle}
          body={state.config.prologue_body || ''}
          buttonText={N.comenzarTravesia}
          onClose={() => setShowPrologue(false)}
        />
      )}

      {/* La misión puede tener fecha de inicio (mission_launch_at, panel de
          admin). El bloqueo de VERDAD es del servidor -/api/advance y
          node_completed lo rechazan igual-; esto es la cortina que lo avisa
          y deja preparar todo mientras tanto. */}
      {!missionUnlocked && state.status === 'ready' && state.config?.mission_launch_at && (
        <MissionLockScreen
          launchAtRaw={state.config.mission_launch_at}
          serverTimeMs={state.config.server_time_ms}
          serverTimeRecibidoEnMs={configRecibidaEn}
          mobile={isPhone}
          displayName={payload.display_name || payload.user}
          onUnlocked={() => setMissionUnlocked(true)}
          onOpenDownload={() => {
            setPrepCerrada(false)
            preparacion.abrir()
          }}
        />
      )}

      {/* «Prepararse»: la MISMA pantalla de carga (una barra por parte: app,
          misión y mapa) con los permisos, el espacio y la lista final debajo. */}
      {preparacion.abierta ? (
        <PantallaDeCarga
          modo="preparacion"
          partes={preparacion.partes ?? cargaInicial()}
          sinCobertura={preparacion.fase === 'sin_cobertura'}
          onReintentar={preparacion.reintentar}
        >
          <PrevisionDePartida />
          <FieldPrepPanel
            incrustado
            visible
            mobile={isPhone}
            hasOfflineMission={hasOfflineMission}
            hasBrowserGps={hasBrowserGps}
            offlinePrepState={offlinePrepState}
            browserGpsStatus={browserGpsStatus}
            onPrepareOfflinePack={preparacion.reintentar}
            onRequestGps={() => void handleRequestLiveGps({ forceFocus: true })}
            onDismiss={preparacion.cerrar}
            permisoCamara={permisoCamara}
            permisoMovimiento={permisoMovimiento}
            onRequestCamera={() => void pedirCamara()}
            onRequestMotion={() => void pedirMovimiento()}
            preparacion={{
              fase: preparacion.fase,
              permisoMicrofono: preparacion.microfono,
              microfonoNecesario: rutaUsaMicrofono(payload.stages),
              onRequestMicrophone: () => void preparacion.pedirMicrofono(),
              espacio: preparacion.espacio,
              lista: listaFinalDePreparacion({
                partes: preparacion.partes,
                permisos: {
                  gps: hasBrowserGps,
                  camara: permisoCamara === 'ok',
                  movimiento: permisoMovimiento === 'ok',
                  microfono: preparacion.microfono === 'ok' || !rutaUsaMicrofono(payload.stages),
                },
                espacio: espacioParaLaLista(preparacion.espacio, preparacion.sinEspacioAlBajar),
              }),
              instalada: preparacion.instalada,
              onRequestStorage: () => void preparacion.pedirEspacio(),
              onPedirTodos: () => void pedirTodosLosPermisos(),
              onReintentar: preparacion.reintentar,
              onCerrar: preparacion.cerrar,
            }}
          />
        </PantallaDeCarga>
      ) : null}

      {activeStageIntro && currentStage && (
        <StoryModal
          title={currentStage.intro_title || currentStage.title || 'Historia'}
          body={currentStage.intro_body || ''}
          buttonText={isCheckpointStage ? 'Rexistrar o paso' : 'Continuar á proba'}
          onClose={() => {
            setActiveStageIntro(false)
            if (isCheckpointStage) {
              // Leer no es un reto: el punto de control se registra sin tiempo.
              void handleSubmitCode('OK', 0)
            } else {
              openInteraction()
            }
          }}
        />
      )}
    </ScreenFrame>
  )
}
