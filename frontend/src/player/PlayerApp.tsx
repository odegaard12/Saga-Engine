import { useAtrasCierra } from './hooks/useAtrasCierra'
import { useAvisos } from './hooks/useAvisos'
import { usePaneles } from './hooks/usePaneles'
import { adelantarElMapa } from './avatares3d/adelantar'
import { SaldoDeEstrellas } from './avatares3d/mixamo/SaldoDeEstrellas'
import { AvisoInstalar } from './components/AvisoInstalar'
import { tuFila } from './components/clasificacion'
import { lazySeguro } from '../shared/lazySeguro'
import { getCachedPublicConfig } from '../shared/offlinePublicConfig'
import { aplicarTema } from '../shared/tema'
import {
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import { ToastNotice } from './components/ToastNotice'
import { QuickProofPanel } from './components/QuickProofPanel'
import { huellaQr, limpiarTecleado } from './offline/clasificarQr'
import { QuietNotice } from './components/QuietNotice'
import { fetchEstadoPersonaje } from '../shared/api'
import { debeMostrarseLaEleccion, leerEstadoDePersonaje } from './avatares/avatarConfig'
import { personajeLocal, recordarPersonajeLocal } from './avatares/elegirPersonaje'
import {
  EVENTO_ELEGIR_PERSONAJE,
  EVENTO_GESTO,
  EVENTO_MENU_DE_GESTOS,
  GestorDePersonaje,
} from './avatares/GestorDePersonaje'
import { usePlayerStore } from './store/usePlayerStore'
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
import { ObjetoRecibido, StoryModal } from './components/StoryModal'
const MenuDeGestos = lazySeguro(() =>
  import('./avatares3d/mixamo/TiendaDeRopa').then((modulo) => ({ default: modulo.MenuDeGestos }))
)
/**
 * El mapa (MapLibre, WebGL) es el único del jugador; `map_engine` de la
 * configuración se ignora. `lazy` para que maplibre-gl (~800 kB) no bloquee
 * el arranque de la pantalla de carga.
 */
const MapSurfaceGL = lazySeguro(() =>
  import('./components/MapSurfaceGL').then((modulo) => ({
    default: memo(modulo.MapSurfaceGL, mismasPropsDelMapa),
  }))
)

/**
 * `memo` del mapa (auditoría 23/10): PlayerApp se repinta con cada dato del GPS,
 * del latido o del HUD, y antes el mapa se repintaba con él aunque nada suyo
 * cambiase —sus efectos con `otherPlayers` o `fieldProofs` en las dependencias
 * volvían a volcar las capas cada vez—. Ahora sólo se repinta si cambia una
 * prop de verdad. Las funciones que recibe son estables (ver «Lo que recibe el
 * mapa» más abajo); `initialCenter` y `selfProfile` se arman en cada render, así
 * que esos dos se comparan por contenido, clave a clave.
 */
function mismasPropsDelMapa(antes: Record<string, unknown>, ahora: Record<string, unknown>) {
  const claves = new Set([...Object.keys(antes), ...Object.keys(ahora)])
  for (const clave of claves) {
    const a = antes[clave]
    const b = ahora[clave]
    if (a === b) continue
    if (clave !== 'initialCenter' && clave !== 'selfProfile') return false
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
    const ca = Object.keys(a)
    if (ca.length !== Object.keys(b).length) return false
    for (const k of ca) {
      if ((a as Record<string, unknown>)[k] !== (b as Record<string, unknown>)[k]) return false
    }
  }
  return true
}

/** Sin nodos: la misma lista vacía siempre, para no estrenar una en cada render. */
const SIN_NODOS: never[] = []
/** 05/12: un ZIP de fotos a la vez (un segundo toque mientras se arma bajaba todas las fotos otra vez). */
let zipEnCurso = false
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
  IconoReloj,
  IconoAdvertencia,
  IconoBrujula,
  IconoDiana,
} from './components/PlayerIcons'
import { MissionLockScreen, salidaDada } from './components/MissionLockScreen'
import { ZONA_DE_LA_MISION } from './offline/relojDelServidor'
import { COLUMNA_DE_LA_CARGA, PantallaDeCarga } from './components/PantallaDeCarga'
import { AvisoDeLoGuardado, AvisoDeNodosNoAceptados } from './components/AvisosDeDatos'
import { PrevisionDePartida, TiempoDelJuego } from './components/TiempoDelJuego'
import { ChipDeCobertura } from './components/ChipDeCobertura'
import { CarrilDeAvisos } from './ui/CarrilDeAvisos'
import { deriveStageRuntime, type PlayerPanel } from './runtime'
import { tiempoDelNodo } from './nodeClock'
import { marcarInicioQr } from './qrClock'
import { QrScanClock } from './components/QrScanClock'
import { adoptarIdiomaDeLaMision } from '../i18n'
import { useI18n } from '../i18n/useI18n'
import { checkStageItemGate, readStageItemRequirement } from './rewards/stageItemRequirement'
import { getPlayerNameFromLocation } from '../shared/playerRoute'
import { cadaMientrasVisible } from '../shared/cadaMientrasVisible'
import { olvidarJugadorRecordado } from '../shared/jugadorRecordado'
import {
  getOfflineMissionSummary,
  saveLocalProgressSnapshot,
  saveMissionPack,
  type OfflineMissionSummary,
} from './offline/missionPack'
import { encolar } from './offline/cola'
import { pedirPartidaCompleta } from './offline/missionSync'
import { esErrorDeCuota } from './offline/almacenamiento'
import { crearAvanceDelMapa, firmaDeLaRuta, prefetchMissionMapTiles } from './offline/mapTileCache'
import { registerPlayerServiceWorker } from './offline/pwaShell'
import { refrescarConfigDeLaMision } from './offline/configDeMision'
import { aplicarResetDelServidor } from './offline/reseteoDelServidor'
import { espacioParaLaLista, usePreparacion } from './offline/usePreparacion'
import {
  marcarEntradaTerminada,
  marcarRutaConocida,
  registrarEnRuta,
  registrarQuienPuedeRecargar,
} from './offline/recargaSegura'
import {
  cargaAlDia,
  cargaInicial,
  darPorTerminada,
  listaFinalDePreparacion,
  PARON_DE_PARTE_MS,
  rutaUsaMicrofono,
  parteVacia,
  todoListo,
  type EstadoDeCarga,
  type ProgresoDeParte,
} from './offline/motorDeCarga'
import { elegirConfigParaGuardar, type EstadoDeLoGuardado } from './offline/revisiones'
import {
  apartarDeLaCola,
  borrarFotoPendente,
  createClientEventId,
  cancelarFotoPendente,
  consumirCancelacionDeFoto,
  decidirTrasSubida,
  eFotoPendente,
  encolarBorradoDeFoto,
  enteraDeLaPendiente,
  flushOfflinePhotos,
  saveOfflinePhoto,
} from './offline/localFirst'
import { teamProfilesToMapMarkers } from './offline/teamMapPresence'
import { getDistanceMeters } from './utils/geo'
import { useFotosDeCampo } from './hooks/useFotosDeCampo'
import { usePermisos } from './hooks/usePermisos'
import { gpsAlDiaTrasMs, quedanPermisosPorPedir, veloPuedeRetirarse } from './hooks/permisosDeEntrada'
import { fotoDePerfil, publicarBienvenida } from './components/Bienvenida'
import { useLatidoYCola } from './hooks/useLatidoYCola'
import { useCargaDeMision } from './hooks/useCargaDeMision'
import { useGpsDelJugador } from './hooks/useGpsDelJugador'
import {
  estadoDelGps,
  margenQueSePerdona,
  posicionValeParaAbrir,
  precisionAceptable,
  precisionValeDeRespaldo,
  seFueDelNodo,
  sigueDentro,
} from './gps/decisiones'
import { BrujulaSinMapa } from './components/BrujulaSinMapa'
import { BrujulaMini, useGiro } from './components/BrujulaMini'
import { FronteraLocal } from '../shared/FronteraLocal'
import { hayWebGL } from './utils/sinMapa'
import { enviarCodigo } from './avance/enviarCodigo'
import { marcarApertura, registrarEvidencia } from './avance/evidencia'
import { duracionLegible, objetoDePegatina, penalizacionDeRespaldo } from './avance/decisiones'
import { claveDeJuego, type EntradaGuia } from './guia/guia'
import { marcarModoAlternativo } from './minigames/core/modoAlternativo'
import { useSinRed } from './guia/useSinRed'
import { readStoredGpsPosition, hasRememberedGpsReady } from './utils/gpsStorage'
import { getCurrentStage, getStagePosition, getStageRadius } from './utils/stagePosition'
import { calorDelMapaMudo, haLlegadoAlMapaMudo, leerLlegada } from './utils/mapaMudo'
import {
  CelebrationOverlay,
  ScreenFrame,
  StatusCard,
  getBottomOverlayStyle,
  getMapQuickControlsStyle,
  getTopOverlayStyle,
  getTopScrimStyle,
  getQuietOverlayStyle,
  floatingTrophyButton,
} from './components/PlayerLayout'

import {
  LoadState,
  NOTICES,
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
import { instalarBitacora, ponerNodo } from './registro/bitacora'
// `conexionAhorradora` vive ahora en redEstado: la usan también las fotos de la cola (revisión 19/10).
import { sinCoberturaAhora, sinRedAhora } from './offline/redEstado'
import { vigilarParon } from './offline/peticiones'
import { obtenerFotoEntera } from './offline/fieldProofCache'
import { textosDePantallasDe } from './components/textosDePantallas'
import { ultimaFotoParaLaCamara } from './components/fotoDelVisor'

/** 13/11: la config por defecto del repo trae «PUT PROLOGUE TITLE HERE»; un texto así (o vacío) no es un prólogo. */
const sinTextoReal = (v?: string | null) => {
  const t = String(v ?? '').trim()
  return !t || t.toUpperCase().startsWith('PUT ')
}

export default function PlayerApp() {
  const user = getPlayerNameFromLocation() || getUserFromUrl()
  const { locale } = useI18n()
  const N = locale === 'gl' ? NOTICES.gl : NOTICES.es
  const TU = textosDePantallasDe(locale).ui
  const TP = textosDePantallasDe(locale).pantalla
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
        // 20/11: 8 s (no 2,5): con red lenta el corte contaba como «sin respuesta» y un jugador que YA había elegido
        // volvía a ver «Elige tu personaje». Sin red falla al instante, así que no retrasa la entrada sin cobertura.
        const estado = leerEstadoDePersonaje(await fetchEstadoPersonaje(user, 8000))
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
   * Desde cuándo se espera una posición en el nodo actual.
   *
   * ⚠️ Va AQUÍ, con el resto de hooks y antes de cualquier `return` temprano.
   * Estuvo un rato más abajo, después de los returns de carga y error, y eso
   * hace que el número de hooks cambie entre un render y otro: React tira la
   * aplicación entera con el error 310 y el jugador ve la pantalla de fallo.
   * Cualquier hook nuevo va arriba, sin excepción.
   */
  const esperandoGpsRef = useRef<{ nodo: string; desde: number } | null>(null)
  /** 22/11: el nodo en cuyo radio estás (histéresis del borde, ver `sigueDentro`). Mismo patrón: se escribe al pintar. */
  const dentroDelNodoRef = useRef<string | null>(null)
  // 'inicio': se abre solo al entrar; 'historia': lo reabre el botón del mapa y se puede cerrar con su × (21/11).
  const [showPrologue, setShowPrologue] = useState<false | 'inicio' | 'historia'>(false)
  // Empieza cerrada: si hay mission_launch_at, la cortina se ve desde el
  // primer render y MissionLockScreen decide en su propio efecto si ya tocaba
  // o no -sin eso habría un parpadeo con el mapa de fondo antes de taparlo.
  // 24/12: se apunta PARA QUÉ hora se abrió, no un sí/no: si el organizador la retrasa, la cortina vuelve.
  const horaDeSalida = state.status === 'ready' ? state.config?.mission_launch_at || '' : ''
  const [abiertaPara, setAbiertaPara] = useState<string | null>(null)
  const missionUnlocked = abiertaPara === horaDeSalida
  // 30/12: con la hora ya pasada no se espera ni en el primer render (la cortina lo decide en su efecto, después de pintar): ese instante soltaba el velo de la
  // carga y quien entraba con la ruta empezada veía el mapa sin hacer.
  const esperandoLaSalida =
    horaDeSalida !== '' && !missionUnlocked && !salidaDada(horaDeSalida, state.status === 'ready' ? state.config?.salida_clave : null)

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
    // 24/12: con la cortina puesta se abría a escondidas debajo: frenaba la versión nueva y «Atrás» lo cerraba sin verlo.
    if (horaDeSalida && !missionUnlocked) return

    const level = Number(state.payload.level ?? 0)
    if (level !== 0 || state.payload.finished) return
    if (sinTextoReal(state.config?.prologue_body)) return

    prologoLanzadoRef.current = true
    setShowPrologue('inicio')
  }, [state, horaDeSalida, missionUnlocked])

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

  // 29/12: lo que se va a ver en el mapa se empieza a leer ya, con la pantalla de carga puesta (y pintada: por eso espera un poco).
  useEffect(() => {
    const t = window.setTimeout(() => void adelantarElMapa(), 150)
    return () => window.clearTimeout(t)
  }, [])

  const [activeStageIntro, setActiveStageIntro] = useState(false)
  /** 29/12: el objeto recién recibido con mensaje del organizador; se lee en su ventana al cerrarse la hoja. */
  const [objetoPorLeer, setObjetoPorLeer] = useState<{ label: string; message: string } | null>(null)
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
  // useCallback: estable, para que el mapa (con `memo`) no vea una función nueva en cada render.
  const setFollowPlayer = useCallback((val: boolean | ((curr: boolean) => boolean)) => {
    setFollowPlayerState((current) => {
      const next = typeof val === 'function' ? val(current) : val
      followPlayerRef.current = next
      return next
    })
  }, [])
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
  // 27/11: la aguja gira por el lado corto. Con el ángulo crudo, al pasar el mapa por el sur (de -179° a 180°) la
  // transición CSS daba una vuelta entera a la aguja.
  const agujaDelMapa = useGiro(-rumboMapa) ?? 0
  const { uiNotice, setUiNotice, uiQuiet, overlayState, showNotice, showOverlay } = useAvisos()
  const [dismissedFinishScreen, setDismissedFinishScreen] = useState(false)
  // 25/10: al terminar EN la partida, «Misión completada» espera a que la cámara enseñe la ruta entera
  // (festejo 1 s + vuelo 2 s + 1,5 s quieta, ver efectosDelMapa.ts). Si se abre ya terminada, sale al momento.
  const [finEnPausa, setFinEnPausa] = useState(false)
  const terminadaAlEntrarRef = useRef<boolean | null>(null)
  // 24/12: con la hoja del último nodo aún abierta («Continuar») no ha acabado: la pausa y el final empiezan al cerrarla.
  // 29/12: y con el mensaje del último objeto por leer, tampoco.
  const terminadaAhora =
    state.status === 'ready' ? Boolean(state.payload.finished) && !interactionOpen && !objetoPorLeer : null
  useEffect(() => {
    if (terminadaAhora === null) return undefined
    const antes = terminadaAlEntrarRef.current
    terminadaAlEntrarRef.current = terminadaAhora
    // null = primera vez (se abrió ya así): sin pausa.
    if (antes !== false || !terminadaAhora) return undefined
    setFinEnPausa(true)
    const t = window.setTimeout(() => setFinEnPausa(false), 4500)
    return () => {
      window.clearTimeout(t)
      setFinEnPausa(false)
    }
  }, [terminadaAhora])
  const { toolsOpen, setToolsOpen, rankingOpen, togglePanel, openTools, closeTools, openRanking, closeRanking } =
    usePaneles(setActivePanel)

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
    // 05/12: y sólo con la pantalla encendida (al volver repasa al momento): en el bolsillo repintaba la app entera.
    const parar = cadaMientrasVisible(bump, 15_000)
    window.addEventListener('storage', bump)
    return () => {
      parar()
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
  /** 07/12: se pulsó «Entrar ya»: la pantalla lo dice al momento mientras la descarga se para (la ref no repinta). */
  const [entrandoYa, setEntrandoYa] = useState(false)
  /** Cuántas veces se pidió «Reintentar» en la pantalla de carga. */
  const reintentosDeCargaRef = useRef(0)
  /** La configuración de ahora, legible desde los ciclos de refresco. */
  const configRef = useRef<PublicConfig | null>(null)
  /**
   * Algo abierto (hoja, minijuego, cámara, envío, descarga) que una recarga
   * cortaría. Lo lee `recargaSegura`; mientras la partida no está lista, "sí".
   */
  const algoAbiertoRef = useRef(true)

  // El GPS del navegador y sus modos (preciso, barato, por red): ver hooks/useGpsDelJugador.ts.
  const {
    browserGpsPosition,
    setBrowserGpsPosition,
    browserGpsStatus,
    setBrowserGpsStatus,
    browserGpsFresh,
    setBrowserGpsFresh,
    browserGpsAccuracy,
    setBrowserGpsAccuracy,
    browserGpsCapturedAt,
    setBrowserGpsCapturedAt,
    gpsWatchRef,
    gpsCenteredRef,
    distanciaAlNodoRef,
    handleRequestLiveGpsRef,
    handleRequestLiveGps,
    gpsPermisoRef,
  } = useGpsDelJugador({
    user,
    localDebugEnabled,
    setLocalDebugEnabled,
    setLocalDebugPosition,
    followPlayerRef,
    setFocusRequest,
    setFollowPlayer,
    setOfflinePrepVisible,
    showNotice,
    N,
  })
  const [quickQrOpenSignal, setQuickQrOpenSignal] = useState(0)
  // Paso de "usar el objeto" en los nodos que exigen llevar una pieza.
  const [useItemPrompt, setUseItemPrompt] = useState<{ label: string; itemId: string } | null>(null)
  const usedItemStagesRef = useRef<Set<string>>(new Set())
  // Nodos cuya historia ya se enseñó. En el nodo final el texto volvía a
  // saltar cada vez que se entraba al mosaico, tapando el juego una y otra vez.
  const introMostradaRef = useRef<Set<string>>(new Set())
  /** El último nodo cuyo `node_opened` (sólo registro) ya se encoló: tocar otra vez el mismo no lo repite. */
  const aperturaAnotadaRef = useRef('')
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
  // 30/10: el botón Atrás de Android cierra la hoja abierta (de la de arriba hacia abajo) en vez de salir de la partida.
  useAtrasCierra(interactionOpen, () => (submitting ? false : setInteractionOpen(false)))
  useAtrasCierra(rankingOpen, () => closeRanking())
  useAtrasCierra(toolsOpen, () => setToolsOpen(false))
  useAtrasCierra(activePanel !== null, () => setActivePanel(null))
  useAtrasCierra(fieldCameraOpen, () => setFieldCameraOpen(false))
  useAtrasCierra(selectedFieldProofs.length > 0, () => setSelectedFieldProofs([]))
  // La historia reabierta lleva su propio Atrás (sale con su fundido, ver StoryModal).
  useAtrasCierra(showPrologue === 'inicio', () => setShowPrologue(false))
  useAtrasCierra(menuDeGestos, () => setMenuDeGestos(false))
  const [fieldPhotoUploading, setFieldPhotoUploading] = useState(false)
  const [hideInsecureNotice, setHideInsecureNotice] = useState(false)
  const isSecure = typeof window !== 'undefined' ? window.isSecureContext : true
  const [, setMapRefreshToken] = useState(0)
  // Removed gpsLoaded state and 20s timeout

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
  // 28/12 («¿por qué los permisos se piden siempre?»): quien ya dio la ubicación en este móvil no la ve pendiente al abrir; si el
  // sistema la retiró, el GPS da error y vuelve a salir.
  // 30/12: y si la tiene denegada, sale siempre: es la única pantalla que dice cómo devolverla.
  const permisos = usePermisos(
    (browserGpsStatus === 'error' && gpsPermisoRef.current === 'denegado') ||
      (offlinePrepVisible && !(hasRememberedGpsReady(user) && browserGpsStatus !== 'error'))
  )
  const permisoCamara = permisos.camara
  const permisoMovimiento = permisos.movimiento
  const prepCerrada = permisos.prepCerrada

  // ¿Queda algo que pedir antes de salir al monte? Ver `pendientes` en hooks/usePermisos.ts.
  const permisosPendientes = permisos.pendientes
  // 20/11: al entrar en la carga (sobre todo al salir de «Elige tu personaje») el estado de los permisos tarda un
  // instante en asentarse y la previsión asomaba ~1 s antes de que la tapase la tarjeta. Se espera 0,7 s a decidir.
  // 20/11: si el navegador ya dice que la ubicación está permitida, la fila «Ubicación» sale lista desde el principio
  // (antes decía «Permitir» hasta la primera posición del GPS, que tarda segundos, y parecía que la volvía a pedir).
  const [gpsConcedido, setGpsConcedido] = useState(false)
  useEffect(() => {
    let vivo = true
    navigator.permissions
      ?.query({ name: 'geolocation' as PermissionName })
      .then((e) => vivo && setGpsConcedido(e.state === 'granted'))
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [])
  // 11/12: la pantalla de carga enseña tu nombre y tu foto del login (cabecera de Bienvenida.tsx), en cuanto llega la partida.
  const fichaBienvenida = state.status === 'ready' ? state.payload : null
  useEffect(() => {
    publicarBienvenida({
      nombre: fichaBienvenida ? String(fichaBienvenida.display_name || fichaBienvenida.user || '') || null : null,
      cara: fotoDePerfil(fichaBienvenida?.profile), // 21/11: su foto del login, no la cara del personaje 3D
    })
  }, [fichaBienvenida])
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
  /** 28/12: la espera de la salida tomó el relevo de la descarga de fondo (ver `seguirSola` y useCargaDeMision). */
  const relevoDeFondoRef = useRef(false)
  useEffect(() => {
    if (!esperandoLaSalida) return undefined
    // No en el acto: con la hora ya pasada la espera se monta y se quita en el mismo instante.
    const id = window.setTimeout(() => (relevoDeFondoRef.current = true), 1500)
    return () => window.clearTimeout(id)
  }, [esperandoLaSalida])
  /** 30/12: el organizador cambió la ruta con la app abierta: sus nodos ya están, y el mapa y los caminos se bajan de fondo. */
  const alBajarOtraMision = useCallback(() => {
    relevoDeFondoRef.current = true
    setOfflineListo(false)
  }, [])
  const seguirSola =
    state.status !== 'ready' || offlineListo !== false || state.payload.finished
      ? null
      : esperandoLaSalida
        ? 'siempre'
        : entrarIgualmenteRef.current || relevoDeFondoRef.current
          ? 'un_rato'
          : null
  const preparacion = usePreparacion({
    user,
    seguirSola,
    playerUrl: `/player/${encodeURIComponent(user)}`,
    payloadEnPantalla: () => payloadRef.current,
    alTerminar: (resultado, sola) => {
      if (!resultado.payload || !resultado.config) return
      // 30/12: la ronda dura minutos y trae lo de su principio. Si entretanto llegó algo más nuevo (otra hora de salida, otra ruta),
      // manda lo que hay; y si es otra ruta, su mapa aún falta: sigue la ronda siguiente.
      const enPantalla = payloadRef.current
      if (sola && !resultado.huboReset && enPantalla && Number(configRef.current?.server_time_ms) > Number(resultado.config.server_time_ms)) {
        if (resultado.faltan.length > 0 || firmaDeLaRuta(enPantalla.stages ?? []) !== firmaDeLaRuta(resultado.payload.stages ?? [])) return
        setOfflineListo(true)
        if (!esperandoLaSalida) showNotice(N.descargaCompleta, 'success')
        return
      }
      if (sola && !esperandoLaSalida && !resultado.huboReset) {
        // Ya jugando y sin que nadie lo pida: no se toca la partida ni el mapa, sólo se apunta que ya está todo.
        // (Salvo si el organizador le reinició: esta ronda ya lo ha obedecido y la pantalla seguía en el nivel de antes.)
        if (resultado.faltan.length > 0) return
        setOfflineListo(true)
        showNotice(N.descargaCompleta, 'success')
        return
      }
      const payloadNuevo = resultado.payload
      const configNueva = resultado.config

      setOfflineListo(resultado.faltan.length === 0)
      setConfigRecibidaEn(resultado.configRecibidaEn)
      setState((prev) =>
        prev.status === 'ready'
          ? { status: 'ready', payload: payloadNuevo, config: elegirConfigParaGuardar(configNueva, prev.config) }
          : prev
      )
      setMapRefreshToken((value) => value + 1)
      void getOfflineMissionSummary(payloadNuevo.user || user)
        .then(setOfflineSummary)
        .catch(() => undefined)

      if (resultado.faltan.length === 0 && !sola) showNotice(N.preparacionCompleta, 'success')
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
    if (browserGpsFresh) setOfflinePrepVisible(false)
  }, [browserGpsFresh])

  // Una versión nueva (vigilante de versión, service worker nuevo) se aplica
  // cuando no hay nada abierto que cortar: ver offline/recargaSegura.ts.
  useEffect(() => {
    registrarQuienPuedeRecargar(() => !algoAbiertoRef.current)
    // Con la misión empezada y sin terminar no se cambia de versión (ver recargaSegura.ts).
    registrarEnRuta(() => {
      const p = payloadRef.current
      return Boolean(p && (p.level || 0) > 0 && !p.finished)
    })
    return () => {
      registrarQuienPuedeRecargar(null)
      registrarEnRuta(null)
    }
  }, [])

  useEffect(() => {
    // Registrar el service worker NO baja nada (la instalación es mínima): lo
    // que hay que tener guardado lo baja la pantalla de carga, con barra.
    void registerPlayerServiceWorker()
  }, [])

  // La carga de la misión al entrar: ver hooks/useCargaDeMision.ts.
  useCargaDeMision({
    user,
    setState,
    setConfigRecibidaEn,
    setAvisoGuardado,
    setOfflineListo,
    initialLoadDoneRef,
    entrarIgualmenteRef,
    relevoDeFondoRef,
    reintentosDeCargaRef,
    payloadRef,
    NRef,
    showNotice,
  })

  // ¿Sin red y con avances esperando? Para la Guía (ver guia/useSinRed.ts).
  const red = useSinRed(user)

  // 4/12: el organizador cerró la clasificación (llega en cada latido; null = aún sin latido, vale lo de /api/game).
  const [clasificacionCerrada, setClasificacionCerrada] = useState<boolean | null>(null)

  // El latido, el refresco de la partida y la cola: ver hooks/useLatidoYCola.ts.
  useLatidoYCola({
    user,
    status: state.status,
    interactionOpen,
    submitting,
    initialLoadDoneRef,
    payloadRef,
    configRef,
    setState,
    setMapRefreshToken,
    repasarFotosPendentes,
    localDebugPosition,
    browserGpsFresh,
    browserGpsPosition,
    browserGpsAccuracy,
    setUiNotice,
    N,
    setTeamProfiles,
    setClasificacionCerrada,
    alBajarOtraMision,
  })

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

  useEffect(() => {
    return () => {
      if (
        gpsWatchRef.current !== null &&
        typeof window !== 'undefined' &&
        window.navigator.geolocation
      ) {
        window.navigator.geolocation.clearWatch(gpsWatchRef.current)
        gpsWatchRef.current = null
      }
    }
  }, [gpsWatchRef])

  useEffect(() => {
    if (state.status !== 'ready') return

    function closeQrIfPhysicalScannerNoLongerReachable() {
      const readyPayload = (state as { status: 'ready'; payload: PlayerGamePayload }).payload
      const stage = getCurrentStage(readyPayload)

      if (!isPhysicalQrStage(stage)) return

      const position = browserGpsPosition || localDebugPosition
      const target = getStagePosition(stage)
      const radius = getStageRadius(stage)

      // Sin posición no se sabe: el rescate «sin GPS» abre el lector así, y no hay que cerrárselo.
      if (!position || !target || radius === null) return

      // 22/11: la misma regla que abre el nodo (margen de precisión + histéresis). Con `distance > radius` a secas,
      // quien entraba gracias al margen veía cerrarse el lector a la siguiente lectura.
      const distance = getDistanceMeters(position, target)
      const fuera = browserGpsPosition
        ? seFueDelNodo(distance, radius, browserGpsAccuracy, browserGpsCapturedAt)
        : !sigueDentro(distance, radius, null, true)
      if (fuera) {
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
    browserGpsAccuracy,
    browserGpsCapturedAt,
    localDebugPosition?.lat,
    localDebugPosition?.lon,
  ])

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
  }, [handleRequestLiveGpsRef])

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
  /**
   * 22/11 (r2): el mismo objeto mientras no cambien las coordenadas. Al pasar el GPS de fresco a viejo (y al revés)
   * esto saltaba entre dos objetos con las mismas (el del GPS y `ultimaPosicionViva`), y cada salto volvía a lanzar
   * los efectos del mapa que la miran (medido: la mitad de sus cambios en 20 s andando).
   */
  const posicionEnMapaRef = useRef(playerPosition ?? ultimaPosicionViva)
  const posicionVista = playerPosition ?? ultimaPosicionViva
  if (posicionVista?.lat !== posicionEnMapaRef.current?.lat || posicionVista?.lon !== posicionEnMapaRef.current?.lon) {
    posicionEnMapaRef.current = posicionVista
  }
  const posicionEnMapa = posicionEnMapaRef.current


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
  /**
   * 11/12 («la barra se queda quieta y luego salta»): el mapa (WebGL, shaders, relieve) bloquea el hilo al montarse. Se monta
   * DOS fotogramas después de estar la partida lista (o 300 ms si la pestaña no pinta): así la pantalla de carga ya ha puesto
   * en marcha la transición de su barra, que corre en el compositor y sigue moviéndose mientras el mapa trabaja.
   */
  const [mapaMontable, setMapaMontable] = useState(false)
  const partidaLista = state.status === 'ready'
  useEffect(() => {
    if (!partidaLista || mapaMontable) return undefined
    let segundo = 0
    const montar = () => setMapaMontable(true)
    const primero = window.requestAnimationFrame(() => {
      segundo = window.requestAnimationFrame(montar)
    })
    const resguardo = window.setTimeout(montar, 300)
    return () => {
      window.cancelAnimationFrame(primero)
      window.cancelAnimationFrame(segundo)
      window.clearTimeout(resguardo)
    }
  }, [partidaLista, mapaMontable])
  /**
   * 07/12: la cámara ya está en su encuadre final. El mapa se crea donde se sabe (el nodo) y, al llegar el primer fix del
   * GPS, se desliza hasta ti: con el velo ya fuera era «el mapa raro de la vista inicial». Ver el efecto de `gpsAlDia`.
   */
  const [gpsAlDia, setGpsAlDia] = useState(false)
  const gpsBuscandoRef = useRef(false)
  // Con el mapa pintado: tope de 8 s esperando el primer fix si el GPS está buscando; con fix o sin GPS, 1,2 s para que la
  // cámara acabe de encuadrar.
  useEffect(() => {
    if (!mapaListo || gpsAlDia) return undefined
    const inicio = Date.now()
    const id = window.setInterval(() => {
      const ms = Date.now() - inicio
      // 08/12: sólo se espera al GPS si busca CON permiso (sin contestar o denegado no llegará ningún fix: 8 s de barra parada).
      if (gpsAlDiaTrasMs(ms, gpsBuscandoRef.current, gpsPermisoRef.current)) setGpsAlDia(true)
    }, 200)
    return () => window.clearInterval(id)
  }, [mapaListo, gpsAlDia])
  /**
   * Lo último que enseñó la pantalla de carga con barra. Si la carga terminó
   * en ella, el velo sigue con ESA pantalla (y los permisos debajo) en vez de
   * cambiar a la neutra: «hay que hacer bien la transición entre descargas».
   */
  const ultimaCargaRef = useRef<EstadoDeCarga | null>(null)
  /** La tarjeta de permisos ya se enseñó en la pantalla de carga (al 100 %). */
  const permisosEnLaCargaRef = useRef(false)
  /** 11/12: la previsión ya estuvo a la vista en la carga (si no, al salir la tarjeta de permisos no hay nada que apagar). */
  const previsionEnLaCargaRef = useRef(false)
  /** 28/12: los permisos que ya salieron por dar en esta entrada: al darlos se quedan con su ✓ de la carga al velo y a la espera. */
  const permisosVistosRef = useRef(new Set<string>())
  /**
   * 20/11 (QA): lo que había en el hueco de la pantalla de carga en su último fotograma. El velo la vuelve a montar y
   * sigue con ESO (la previsión quieta, o la tarjeta de permisos apagándose) en vez de que desaparezca de golpe.
   */
  const huecoDeLaCargaRef = useRef<'permisos' | 'prevision' | null>(null)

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

  // 13/12: la tarjeta de permisos que sigue en el velo retiene la entrada mientras quede algo SIN contestar (ver
  // `veloPuedeRetirarse`): sale una vez, se queda hasta que se resuelve o se pulsa «Seguir sin eso» y no se salta.
  useEffect(() => {
    if (state.status === 'ready' && !velo) marcarEntradaTerminada()
  }, [state.status, velo])
  const tarjetaRetieneElVelo =
    permisosPendientes &&
    !(state.status === 'ready' && state.payload.finished) &&
    huecoDeLaCargaRef.current === 'permisos' &&
    quedanPermisosPorPedir({ camara: permisoCamara, movimiento: permisoMovimiento, gps: gpsPermisoRef.current })
  useEffect(() => {
    if (!velo) return undefined
    // Sólo espera al mapa 3D (con tope) y a la tarjeta de permisos sin contestar (08/12: sin esperar a lo ya denegado).
    if (
      !veloPuedeRetirarse({
        ready: state.status === 'ready',
        eleccionBloquea: eleccionBloqueaLaEntrada,
        mapaListo,
        gpsAlDia,
        tarjetaRetiene: tarjetaRetieneElVelo,
        esperaDebajo: esperandoLaSalida,
      })
    ) {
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
  }, [velo, mapaListo, gpsAlDia, state.status, eleccionBloqueaLaEntrada, tarjetaRetieneElVelo, esperandoLaSalida])

  /**
   * Tope para la espera del mapa: siete segundos. Si `idle` no llega -sin
   * cobertura y sin paquete, o con la pestaña en segundo plano-, el velo se
   * retira igual. Mejor un mapa a medias que una pantalla de carga eterna.
   */
  useEffect(() => {
    if ((!velo && !esperandoLaSalida) || mapaListo || eleccionBloqueaLaEntrada) return undefined
    // 16 s: el mapa se da doce para hornear los nodos y pasar por los
    // zooms de alrededor (ver `calentar` en MapSurfaceGL), más lo que
    // tarde en llegar maplibre. Así el velo no se levanta a mitad.
    const tope = window.setTimeout(() => setMapaListo(true), 16000)
    return () => window.clearTimeout(tope)
  }, [velo, mapaListo, eleccionBloqueaLaEntrada, esperandoLaSalida])

  /**
   * Lo que recibe el mapa, estable entre renders (auditoría 23/10).
   *
   * El mapa va con `memo` (ver `mismasPropsDelMapa`): con una función o una
   * lista nueva en cada render se repintaba igual. Va AQUÍ, antes de los
   * `return` tempranos (error 310): los manejadores de verdad se definen más
   * abajo, en la zona `ready`, y se leen por el ref en el momento del toque.
   */
  const teamMapMarkers = useMemo(
    () =>
      teamProfilesToMapMarkers(teamProfiles, {
        includeSelf: false,
        includeOfflineWithPosition: true,
      }),
    [teamProfiles]
  )
  const manejadoresDelMapaRef = useRef<{
    alTocarNodo: () => void
    alPosicionarDebug: (position: { lat: number; lon: number }) => void
  }>({ alTocarNodo: () => undefined, alPosicionarDebug: () => undefined })
  const alTocarNodoDelMapa = useCallback(() => manejadoresDelMapaRef.current.alTocarNodo(), [])
  const alPosicionarDebugEnElMapa = useCallback(
    (position: { lat: number; lon: number }) =>
      manejadoresDelMapaRef.current.alPosicionarDebug(position),
    []
  )
  const alMoverElMapa = useCallback(() => {
    setFollowPlayer(false)
    setRouteOverviewActive(false)
  }, [setFollowPlayer])
  const alPintarseElMapa = useCallback(() => setMapaListo(true), [])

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

  // 14/12: la previsión se queda a la vista toda la carga (siempre con la misma forma) y la tarjeta va
  // DEBAJO, en su sitio: nada se apaga ni se sustituye, y lo de arriba (la barra) no se mueve cuando la tarjeta aparece.
  const celdaDelRelevoDeCarga: CSSProperties = {
    ...COLUMNA_DE_LA_CARGA,
    marginTop: 8,
  }
  // 15/12: la de la carga, que sólo se va al pulsar «Seguir sin eso»: se pliega (alto y hueco) en `--saga-dur-larga` (320 ms),
  // sin que lo de debajo suba de golpe cuando la tarjeta se desmonta.
  const celdaDeLaTarjeta = (abierta: boolean): CSSProperties => ({
    ...celdaDelRelevoDeCarga,
    gridTemplateRows: abierta ? '1fr' : '0fr',
    marginTop: abierta ? 8 : 0,
    transition: 'grid-template-rows var(--saga-dur-larga) var(--saga-curva-sale), margin-top var(--saga-dur-larga) var(--saga-curva-sale)',
  })
  /**
   * Los permisos que falten, uno detrás de otro con un solo toque. El de movimiento va PRIMERO: en iPhone `requestPermission()`
   * sólo vale llamado dentro del toque del jugador, y cada aviso anterior que hubiera que esperar se lo comería. La ubicación, al final.
   */
  async function pedirPermisosQueFaltan(hayGps: boolean, antesDelGps?: () => Promise<unknown>) {
    if (permisoMovimiento !== 'ok') await pedirMovimiento()
    if (permisoCamara !== 'ok') await pedirCamara()
    await antesDelGps?.()
    if (!hayGps) await handleRequestLiveGps({ forceFocus: true })
  }

  // 5.59: una función (y aquí arriba) para poder enseñarla YA en la pantalla de carga al llegar al 100 %.
  // `visible`: la tarjeta que sigue en el velo un instante, ya resuelta, para apagarse en su sitio.
  // `enLaEspera`: la de antes de la salida; ahí no hay nada detrás y no se cierra.
  const tarjetaDePermisosCon = (hayGps: boolean, visible = permisosPendientes, enLaEspera = false) => (
    <div style={{ ...COLUMNA_DE_LA_CARGA, pointerEvents: 'auto' }}>
      <FieldPrepPanel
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
        visible={visible}
        vistas={permisosVistosRef.current}
        hasBrowserGps={hayGps}
        browserGpsStatus={browserGpsStatus}
        onRequestGps={() => void handleRequestLiveGps({ forceFocus: true })}
        onPedirTodos={() => void pedirPermisosQueFaltan(hayGps)}
        onDismiss={
          enLaEspera
            ? undefined
            : () => {
                setPrepCerrada(true)
                setOfflinePrepVisible(false)
              }
        }
        permisoCamara={permisoCamara}
        permisoMovimiento={permisoMovimiento}
        movimientoDeAntes={permisos.movimientoDeAntes}
        onRequestCamera={() => void pedirCamara()}
        onRequestMotion={() => void pedirMovimiento()}
      />
    </div>
  )

  /**
   * 14/12 (iPhone: «tiene el tiempo y de repente pide permisos, queda raro»): lo de debajo de la barra es lo MISMO en todas las
   * pantallas de la entrada (comprobando, bajando, sólo el mapa): la previsión (una sola forma, ver `PrevisionDePartida`) y,
   * si faltan permisos, su tarjeta debajo en cuanto el navegador lo dice (milisegundos), no a los 0,7 s ni al cambiar de
   * pantalla. Nada se apaga ni se sustituye; la tarjeta, una vez fuera, se queda hasta que se contesta.
   */
  const contenidoDeLaCarga = () => {
    // Antes de terminar la comprobación (que espera a los sensores hasta 1,2 s y, con el hilo ocupado, llegaba a los 4 s) manda
    // lo ya sabido (`probables`): la tarjeta está desde el primer fotograma y no «sale» a mitad de la barra.
    const pendientesYa = permisos.comprobado ? permisosPendientes : permisos.probables
    // 15/12 (iPhone: «el tiempo en grande, de repente se minimiza y sale "Antes de salir"»): mientras no se ha comprobado,
    // la tarjeta está YA (lo que aún no se sabe sale como lo sabido); y una vez fuera se queda, con sus ✓, hasta entrar.
    // Sólo se va si el jugador pulsa «Seguir sin eso», y entonces se pliega despacio (ver `celdaDeLaTarjeta`).
    // 28/12: con todo dado no sale nada (antes salía «Todo listo · 4 de 4» en cada entrada mientras se comprobaba).
    const conTarjeta = pendientesYa || permisosEnLaCargaRef.current
    huecoDeLaCargaRef.current = conTarjeta ? 'permisos' : 'prevision'
    previsionEnLaCargaRef.current = true
    if (conTarjeta) permisosEnLaCargaRef.current = true
    return (
      <div style={COLUMNA_DE_LA_CARGA}>
        {/* 28/12: los permisos, justo debajo de la barra: es lo único que hay que tocar. */}
        {conTarjeta ? (
          // Sin entrada propia (subía a los 0,3-0,9 s, sola): está desde el primer fotograma y entra con la pantalla.
          <div style={celdaDeLaTarjeta(!prepCerrada)} data-saga-sin-entrada>
            <div style={{ ...COLUMNA_DE_LA_CARGA, minHeight: 0, overflow: prepCerrada ? 'hidden' : undefined }}>
              {tarjetaDePermisosCon(
                // 20/11: la ubicación cuenta como dada si ya hubo posición (la «fresca» caducaba a mitad de carga y la fila
                // volvía a «Permitir»).
                (Boolean(browserGpsPosition) && browserGpsStatus !== 'error') || gpsConcedido,
                !prepCerrada
              )}
            </div>
          </div>
        ) : null}
        <PrevisionDePartida />
      </div>
    )
  }

  if (eleccion === 'comprobando') {
    // 20/11: la misma pantalla de carga desde el primer instante (ver abajo).
    return (
      <PantallaDeCarga partes={cargaInicial()} modo="entrada" conPermisos={permisos.comprobado ? permisosPendientes : permisos.probables}>
        {contenidoDeLaCarga()}
      </PantallaDeCarga>
    )
  }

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
          onEntrarIgualmente={
            entrandoYa
              ? undefined
              : () => {
                  entrarIgualmenteRef.current = true
                  setEntrandoYa(true)
                }
          }
          entrando={entrandoYa}
          onReintentar={() => {
            reintentosDeCargaRef.current += 1
          }}
          // 7/11: «Todo descargado · N MB» y la cuenta atrás van en la línea de la barra (antes, una pastilla suelta).
          resumenDe={todoListo(state.carga) ? user : null}
          conPermisos={permisos.comprobado ? permisosPendientes : permisos.probables}
        >
          {/* 20/11: los permisos se piden desde el PRINCIPIO de la descarga (antes, al 100 %). 14/12: lo de debajo, igual en
              todas las pantallas de la entrada (`contenidoDeLaCarga`). */}
          {contenidoDeLaCarga()}
        </PantallaDeCarga>
      )
    }

    if (state.status === 'loading' && state.carga) {
      return (
        <PantallaDeCarga partes={state.carga} modo="entrada">
          {(previsionEnLaCargaRef.current = true) && <PrevisionDePartida />}
        </PantallaDeCarga>
      )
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

    // El velo sigue con la pantalla de carga sin partes (ver `huecoDeLaCargaRef`, que pone `contenidoDeLaCarga`).
    ultimaCargaRef.current = null

    // 20/11: comprobar lo guardado se ve ya como LA pantalla de carga (logo, título y barra en su sitio): antes era otra
    // pantalla (logo en medio y lista «Misión / Mapa») que a los pocos segundos cambiaba de golpe a la de la barra.
    if (!descargando) {
      return (
        <PantallaDeCarga partes={cargaInicial()} modo="entrada" conPermisos={permisos.comprobado ? permisosPendientes : permisos.probables}>
          {contenidoDeLaCarga()}
        </PantallaDeCarga>
      )
    }

    // 20/11 (QA): bajar el mapa sin la carga por partes, también en LA pantalla de carga (antes, otro diseño: el
    // SplashScreen). Sólo baja el mapa; lo demás ya estaba.
    return (
      <PantallaDeCarga
        modo="entrada"
        partes={{
          app: { ...parteVacia('app'), estado: 'al_dia' },
          mision: { ...parteVacia('mision'), estado: 'al_dia' },
          mapa: { ...parteVacia('mapa'), estado: 'descargando', hecho: ratio ?? 0, total: 100 },
        }}
        conPermisos={permisos.comprobado ? permisosPendientes : permisos.probables}
      >
        {contenidoDeLaCarga()}
      </PantallaDeCarga>
    )
  }

  if (state.status === 'error') {
    return (
      <ScreenFrame mobile={isPhone}>
        <StatusCard
          title={state.perfilNoExiste ? TU.carga.perfilNoExisteTitulo : TU.carga.errorTitulo}
          body={
            state.perfilNoExiste
              ? TU.carga.perfilNoExisteCuerpo
              : state.servidorCaido
                ? TU.carga.servidorCaidoCuerpo
                : TU.carga.errorCuerpo
          }
          error={{ reintentar: TU.carga.reintentar, onReintentar: () => window.location.reload() }}
        />
      </ScreenFrame>
    )
  }

  if (state.status !== 'ready') {
    return (
      <ScreenFrame mobile={isPhone}>
        <StatusCard title={TP.estadoInesperado} body={TP.estadoInesperadoCuerpo} />
      </ScreenFrame>
    )
  }

  const payload = state.payload
  payloadRef.current = payload
  // Con la partida cargada, el vigilante de versión ya puede saber si la ruta está empezada (recargaSegura.ts).
  if (payload) marcarRutaConocida()
  configRef.current = state.config
  // Lo que una recarga cortaría: cualquier hoja, minijuego, cámara o envío
  // abierto, la preparación, o las hojas que tapan el juego.
  // 13/12: el velo de la carga también cuenta (recargar con él delante era el «pantallazo» y la barra que empieza otra vez).
  algoAbiertoRef.current =
    velo ||
    interactionOpen ||
    submitting ||
    activeStageIntro ||
    Boolean(objetoPorLeer) ||
    fieldCameraOpen ||
    Boolean(useItemPrompt) ||
    toolsOpen ||
    rankingOpen ||
    Boolean(showPrologue) ||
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

  // 07/12: lo lee el efecto de `gpsAlDia` (arriba, antes de los return tempranos: aquí no cabe un hook).
  gpsBuscandoRef.current = gpsState === 'searching'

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
    // 22/11: y no la de antena (1-2 km de error): ver precisionValeDeRespaldo.
    (precisionValeDeRespaldo(browserGpsAccuracy) &&
    posicionValeParaAbrir(browserGpsCapturedAt) ? browserGpsPosition : null)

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

  // 22/11: con histéresis: parado en el borde, el nodo ya no se abre y se cierra a cada lectura.
  const idDelNodoEnRadio = String(currentStage?.id ?? '')
  const inRange = llegadaDelNodo
    ? Boolean(llegadaMapaMudo)
    : stageRadius !== null && unlockDistanceMeters !== null
      ? sigueDentro(unlockDistanceMeters, stageRadius, browserGpsAccuracy, dentroDelNodoRef.current === idDelNodoEnRadio)
      : false
  dentroDelNodoRef.current = inRange ? idDelNodoEnRadio : null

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
    // Dentro por la histéresis cuenta como dentro también aquí (como mucho, el radio).
    distanceMeters:
      unlockDistanceMeters === null
        ? null
        : inRange && stageRadius !== null
          ? Math.min(Math.max(0, unlockDistanceMeters - accuracyMargin), stageRadius)
          : Math.max(0, unlockDistanceMeters - accuracyMargin),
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
    locale,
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
      ? textosDePantallasDe(locale).hud.activaGps
      : runtime.helperText

  const teamOtherProfiles = teamProfiles.filter(
    (member) => !member.is_self && member.user !== payload.user
  )

  // El propio jugador no viene en la lista de "otros", así que se añade a mano.
  // Su tiempo y su nivel salen del payload, que es más fresco que el latido.
  // Del latido se aprovecha lo que el payload no trae: su personaje (la cara de la clasificación) y los nodos.
  const yoEnElEquipo = teamProfiles.find((member) => member.is_self || member.user === payload.user)
  // 25/10 (auditoría) y 24/11: tu tiempo, el del servidor con el mismo nivel y estado; sin red, el del móvil (`tuFila`).
  const rankingPlayers: TeamProfileLiveStatus[] = [...teamOtherProfiles, tuFila(yoEnElEquipo, payload)]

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
  const HUD = textosDePantallasDe(locale).hud
  const primaryLabel = gpsActionRequired
    ? HUD.activarGps
    : !runtime.canEnter
      ? runtime.primaryLabel
      : isMapCollectible
        ? HUD.recoger(String((currentStage as any).physical_item_label || currentStage!.title || HUD.unObjeto))
        : currentStageIsPhysicalQr
          ? HUD.escanearPegatina
          : runtime.primaryLabel
  const playerHref = `/player/${encodeURIComponent(payload.user)}`
  const shellLoginHref = '/'
  const adminHref = '/admin-react' // no `/admin`: su Clear-Site-Data borraría la caché del jugador
  const primaryDisabled = gpsActionRequired ? false : !runtime.canEnter
  // 21/11: también con la hoja del reto: antes la fila se QUITABA y la franja de abajo encogía y volvía a crecer (salto).
  // 22/11: también durante el festejo del nodo o de la ruta (antes se quitaba: la fila desaparecía y volvía de golpe).
  const filaRapidaAtenuada = activePanel === 'details' || toolsOpen || rankingOpen || interactionOpen || overlayState !== null

  // 5/11: la Guía que sabe en qué estás (versión C): la línea bajo el botón grande y la pestaña Guía leen esto.
  const lanzamiento =
    !missionUnlocked && state.status === 'ready' ? state.config?.mission_launch_at : null
  const fechaDeInicio = lanzamiento ? new Date(lanzamiento) : null
  const entradaGuia: EntradaGuia = {
    terminada: payload.finished,
    horaDeInicio:
      fechaDeInicio && !Number.isNaN(fechaDeInicio.getTime())
        ? fechaDeInicio.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: ZONA_DE_LA_MISION })
        : null,
    motivo: gpsActionRequired ? 'gps_unavailable' : runtime.reason,
    distancia: distanceMeters,
    radio: typeof currentStage?.radius === 'number' ? currentStage.radius : null,
    numero: (payload.level || 0) + 1,
    juego: claveDeJuego(currentStage, {
      esQr: currentStageIsPhysicalQr,
      esColeccionable: isMapCollectible,
    }),
    esQr: currentStageIsPhysicalQr,
    esColeccionable: isMapCollectible,
    objeto: stageItemGate?.requirement.label || '',
    enLinea: red.enLinea,
    pendientes: red.pendientes,
    enJuego: null,
    respaldo: duracionLegible(penalizacionDeRespaldo(currentStage)),
    terminados: rankingPlayers.filter((j) => j.finished).length,
    total: rankingPlayers.length,
  }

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

    if (partida.bajoElPaquete) alBajarOtraMision()
    setState((prev) => (prev.status === 'ready' ? { ...prev, payload: reconciliado } : prev))

    const config = await refrescarConfigDeLaMision(configRef.current, user)

    setState((prev) => ({
      status: 'ready',
      payload: reconciliado,
      config: prev.status === 'ready' ? prev.config : config,
    }))

    // Guardar la mision para jugar sin cobertura sigue haciendose, pero por
    // detras: es para dentro de un rato, no para esta pantalla.
    // Partida ligera (cambió el nº de nodos en plena ruta): sólo el estado; los nodos guardados se quedan.
    void (
      partida.soloEstado
        ? saveLocalProgressSnapshot(reconciliado)
        : saveMissionPack({
            user: reconciliado.user || user,
            config,
            payload: reconciliado,
            mission_revision: partida.revision,
          })
    ).catch(() => undefined)

    setMapRefreshToken((value) => value + 1)

    return reconciliado
  }

  const refreshFieldProofs = fotos.refrescar

  function handleOpenFieldCamera() {
    if (fieldPhotoUploading) {
      showNotice(N.subiendoFoto, 'info')
      return
    }

    // 20/11 (QA): con el móvil quieto el GPS deja de dar lecturas y la «fresca» caducaba a los 45 s: la foto se negaba
    // con el nodo diciendo «Ya estás dentro». Vale la última posición viva (la misma que usan el mapa y el nodo).
    if (!posicionEnMapa) {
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
      // Cancelada, no sólo borrada: si estaba subiendo (o ya había llegado), se borra también del servidor.
      await cancelarFotoPendente(payload.user, proofId)
      await repasarFotosPendentes(payload.user)
      void flushOfflinePhotos(payload.user).catch(() => {})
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
    const posicion = posicionEnMapa ? { lat: posicionEnMapa.lat, lon: posicionEnMapa.lon } : {}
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
    // Ya se sabe que no hay red: no se gasta un corte entero (y batería) en intentarlo.
    const subeYa = !sinCoberturaAhora()
    try {
      if (subeYa) apartarDeLaCola(clientProofId, true)
      await saveOfflinePhoto({ ...foto, id: clientProofId })
      guardada = true
    } catch {
      // Sin almacenamiento: como antes, se intenta la subida y, si falla, se vuelve a probar a guardarla.
    }

    if (guardada && !subeYa) {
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
      // Ya, sin esperar a la lista del servidor: abierta como pendiente, sólo quedaba su miniatura.
      void repasarFotosPendentes(payload.user)

      void refreshFieldProofs().catch(() => {})
      vibrate([10, 16, 10])
    } catch (error) {
      // La borró mientras subía y la respuesta no llegó: pudo entrar igual. Se borra allí con el id que le puso el móvil.
      if (consumirCancelacionDeFoto(clientProofId)) {
        encolarBorradoDeFoto(payload.user, clientProofId)
        return
      }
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
      } catch (errorGuardando) {
        if (esErrorDeCuota(errorGuardando)) {
          // 13/11: sin espacio en el móvil: aviso propio (AvisoDeSinEspacio), no el genérico «no se pudo guardar».
          window.dispatchEvent(new CustomEvent('saga:sin-espacio', { detail: { que: 'foto' } }))
        } else {
          showNotice(
            error instanceof Error && error.message
              ? N.noSePudoGuardarFotoReintenta
              : N.noSePudoGuardarFoto,
            'warn'
          )
        }
        vibrate(8)
      }
    } finally {
      // Libre para la cola, haya ido como haya ido: si la directa falló, es ella quien la sube.
      apartarDeLaCola(clientProofId, false)
      setFieldPhotoUploading(false)
    }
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
      marcarApertura(currentStage.id)
      // La entrada «hoja» la anota la propia hoja (sabe si el juego tiene «Comenzar»).
      ponerNodo(currentStage.id)
      // 23/11 (auditoría): cada toque en «Recoger X» encolaba otro `node_opened` igual (4 seguidos): uno por nodo.
      const nodoAbiertoAhora = `${user}|${currentStage.id ?? ''}`
      if (aperturaAnotadaRef.current !== nodoAbiertoAhora) {
        aperturaAnotadaRef.current = nodoAbiertoAhora
        void encolar({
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
    }
    setSubmitError(null)
    setActivePanel(null)
    setToolsOpen(false)
    setInteractionOpen(true)
  }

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
   * queda para forzarlo a mano: baja de nuevo lo que falte (y la red de caminos sólo si la guardada ya no vale).
   * Usa la misma pantalla de carga, con sólo el mapa en marcha.
   */
  async function handleRedownloadMap() {
    if (state.status !== 'ready') return
    const stages = Array.isArray(state.payload.stages) ? state.payload.stages : []
    if (stages.length === 0) return
    // 24/12: esta pantalla no tiene salida. Sin red no se empieza; y si la red se va a mitad, a los 30 s sin recibir nada
    // se vuelve al juego con lo ya bajado (se quedaba ahí para siempre, sin mapa ni reto).
    if (sinRedAhora()) {
      showNotice(N.mapaSinCobertura, 'warn')
      return
    }
    const cancelado = vigilarParon(PARON_DE_PARTE_MS)

    const payloadActual = state.payload
    const configActual = state.config

    const cargaDelMapa = (mapa: Partial<ProgresoDeParte>): EstadoDeCarga => ({
      app: { ...parteVacia('app'), estado: 'al_dia' },
      mision: { ...parteVacia('mision'), estado: 'al_dia' },
      mapa: { ...parteVacia('mapa'), estado: 'descargando', ...mapa },
    })

    setState({
      status: 'loading',
      mapProgress: { done: 0, total: 0, detail: textosDePantallasDe(locale).hud.calculandoMapa },
      carga: cargaDelMapa({ detalle: textosDePantallasDe(locale).hud.calculandoMapa }),
    })

    // 23/11: la misma escala del mapa que la carga de entrada (teselas, caminos y casas; sólo avanza).
    const avanceDelMapa = crearAvanceDelMapa()
    try {
      const resumen = await prefetchMissionMapTiles(
        stages,
        (progress) => {
          const avance = avanceDelMapa(progress)
          setState({
            status: 'loading',
            mapProgress: {
              done: progress.done,
              total: progress.total,
              detail: progress.detail,
              label: progress.label,
            },
            carga: cargaDelMapa({ hecho: avance.hecho, total: avance.total, detalle: avance.detalle }),
          })
        },
        // 06/12 (datos por acción): sin `forzarGrafo`. Tirar y volver a bajar la red de caminos eran 7-21 MB en CADA
        // pulsación (y se borraba la copia buena antes de tener la nueva). Si el panel la reconstruye, la versión
        // cambia (`road_graph_version`) y `redDeCaminosGuardada` ya dice que no vale: entonces sí se baja.
        { cancelado }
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

  /** Los permisos de «Prepararse»: los de siempre, el micrófono si la ruta lo usa y el espacio. */
  async function pedirTodosLosPermisos() {
    await pedirPermisosQueFaltan(hasBrowserGps, async () => {
      if (rutaUsaMicrofono(payload.stages) && preparacion.microfono !== 'ok') await preparacion.pedirMicrofono()
    })
    if (preparacion.espacio.persistente !== true) await preparacion.pedirEspacio()
  }

  async function handleDownloadFieldProofs() {
    if (!fieldProofs.length || zipEnCurso) return
    zipEnCurso = true
    showNotice(N.preparandoZip, 'info')

    let fallidas = 0

    try {
      /**
       * `jszip` se pide aqui, no arriba, asi que sale como un trozo aparte
       * -96 KB, 28 KB comprimido-. 7/11: ya NO va en la lista de paquetes del
       * jugador (vite.config.ts, `soloAlPulsar`): se baja al pulsar, y sin
       * cobertura esta linea falla y se avisa (ver el catch).
       */
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()

      const meterFoto = async (proof: (typeof fieldProofs)[number], index: number) => {
        // 24/12: de una que aún no ha subido la lista sólo trae la miniatura: la entera está en el móvil.
        const url = proof.image_url || (await enteraDeLaPendiente(proof.id)) || proof.thumbnail_url
        if (!url) {
          fallidas += 1
          return
        }

        try {
          // 05/12: con límite (también si el cuerpo se para): con la cobertura del monte una foto colgada dejaba el ZIP
          // sin salir nunca y sin aviso. Una que no llega cuenta como fallida y el ZIP sale con el aviso de las que faltan.
          // 7/12: la original pesa 3-8 MB: de la caché si ya está, y si no en trozos que se retoman (y de 3 en 3, no todas a la vez).
          const blob = await obtenerFotoEntera(url)
          const filename = `foto_${index + 1}_${proof.id}.jpg`
          zip.file(filename, blob)
        } catch (err) {
          // Antes esto era un console.warn y seguia: el ZIP salia incompleto y
          // se anunciaba como completado. El jugador borra el movil confiando
          // en que tiene sus fotos.
          fallidas += 1
          console.warn('[SAGA] no se pudo meter una foto en el ZIP', err)
        }
      }

      let siguiente = 0
      const trabajador = async () => {
        for (let i = siguiente++; i < fieldProofs.length; i = siguiente++) await meterFoto(fieldProofs[i], i)
      }
      await Promise.all(Array.from({ length: Math.min(3, fieldProofs.length) }, trabajador))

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
    } finally {
      zipEnCurso = false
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
      vibrate([10, 16, 10])
      abrirEscaner()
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
    // 11/11: el jugador ENTRA en el nodo aquí (historia, hoja o punto de control): el avance lo lleva consigo.
    marcarApertura(currentStage?.id)
    // 24/11 (decisión del organizador): entrar por el rescate sin GPS lo declara en la evidencia. Con «exigir proximidad» el
    // servidor deja pasar el rescate (y lo marca para revisar) y rechaza el «OK» pelado sin posición ni marca.
    if (runtime.reason === 'gps_rendido' && currentStage?.id != null) {
      registrarEvidencia(currentStage.id, { rescate_gps: 'gps_rendido' })
    }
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

    if (isCheckpointStage) return registrarPaso()

    openInteraction()
  }

  /** La pegatina QR: primero la historia del nodo (una vez) y luego el escáner. 29/12: esa historia no salía nunca. */
  function abrirEscaner() {
    const clave = claveDelNodo()
    if (currentStage?.intro_body && !introMostradaRef.current.has(clave)) {
      introMostradaRef.current.add(clave)
      setActiveStageIntro(true)
      return
    }
    setQuickQrOpenSignal(Date.now())
    showNotice(N.escaneaTarjetaQr, 'info')
  }

  /** El punto de control, con o sin historia delante. 24/12: con ella no se declaraba ni se cobraba el rescate sin GPS. */
  function registrarPaso() {
    /**
     * Un punto de control no suma tiempo por leer.
     *
     * No hay reto que cronometrar: se llega y se lee. Contaba lo que se
     * tardase en leer el texto, asi que quien lee despacio salia penalizado
     * por leer, y eso no distingue a nadie en una ruta que se hace junta.
     *
     * 15/11 (decisión del organizador del 14/11): salvo si se abre SIN posición (rescate `gps_rendido`: llegada sin
     * comprobar). Entonces cuesta lo mismo que el código de respaldo del nodo, se ve antes de pulsar (la línea de la
     * Guía) y queda como modo alternativo. El servidor impone el mismo precio (penalizacion_checkpoint_sin_gps).
     */
    const sinGps =
      runtime.reason === 'gps_rendido' &&
      claveDeJuego(currentStage, {
        esQr: currentStageIsPhysicalQr,
        esColeccionable: isMapCollectible,
      }) === 'control'
    if (sinGps) marcarModoAlternativo(currentStage?.id, 'no_disponible')
    void handleSubmitCode('OK', 0, sinGps ? penalizacionDeRespaldo(currentStage) : undefined)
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

      abrirEscaner()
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
    aMano?: boolean,
    mantenerHoja?: boolean
  ): Promise<boolean> {
    // Lo tecleado a mano llega a veces con guiones largos o espacios duros: se deja en ASCII antes de comparar.
    code = limpiarTecleado(code)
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
        mostrarObjeto: setObjetoPorLeer,
        pantalla: showOverlay,
      },
      { code, timeSpentMs, penaltyMs, aMano, mantenerHoja }
    )
  }

  // Los del mapa, por el ref: el mapa recibe las versiones estables de arriba.
  manejadoresDelMapaRef.current = {
    alTocarNodo: handleMapNodeTap,
    alPosicionarDebug: handleDebugSetPosition,
  }

  const hayGpsParaLaTarjeta = hasBrowserGps || (Boolean(browserGpsPosition) && browserGpsStatus !== 'error') || gpsConcedido
  // 08/12: el velo sólo CONTINÚA la tarjeta que ya estaba en la carga (sin ella, saldría aquí unos segundos, se iría con el
  // velo y volvería a salir dentro del juego); y ya no frena nada (ver `veloPuedeRetirarse`).
  const tarjetaEnElVelo = permisosPendientes && !payload.finished && huecoDeLaCargaRef.current === 'permisos'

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
              // 11/12: lleva «Cambiar de jugador» (y los permisos si los hay): botones que hay que poder pulsar y leer.
              data-saga-anim="velo"
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 999999,
                pointerEvents: 'none',
              }}
            >
              {/* La tarjeta de permisos que YA estaba en la carga no vuelve a entrar al montarse en el velo. */}
              <style>{"[data-saga-sin-entrada] [data-saga-anim='prep-tarjeta'] { animation: none !important; }"}</style>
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
                  // 28/12: con la espera de la salida debajo (la misma foto y la misma cabecera) no hay negro: se funde en ella.
                  transition: esperandoLaSalida
                    ? 'opacity 420ms ease-out'
                    : veloSaliendo
                      ? 'opacity 200ms ease-in 490ms'
                      : 'opacity 260ms ease-in',
                  // Se puede tocar mientras está (el botón de cambiar de jugador, los permisos, el desplazamiento en móviles
                  // bajos) y deja pasar los toques al irse.
                  pointerEvents: veloSaliendo ? 'none' : 'auto',
                }}
                onTransitionEnd={(event) => {
                  if (esperandoLaSalida && veloSaliendo && event.target === event.currentTarget) setVelo(false)
                }}
              >
                {/**
                 * Sigue LA MISMA pantalla de carga (barra al 100 % desde donde
                 * iba). La previsión se apaga en su sitio y en ese mismo hueco
                 * sube la tarjeta de permisos: nada salta ni cambia de pantalla.
                 * 20/11: también tras sólo comprobar lo guardado (sin red, p. ej.):
                 * antes aquí salía otro diseño (el SplashScreen) quieto 11 s.
                 */}
                <PantallaDeCarga
                    partes={
                      // «Entrar igualmente» deja lo que faltaba tal cual; si no, terminó.
                      ultimaCargaRef.current && entrarIgualmenteRef.current
                        ? ultimaCargaRef.current
                        : ultimaCargaRef.current
                          ? darPorTerminada(ultimaCargaRef.current)
                          : cargaAlDia() // 10/12: nada que bajar: ni «bajado» ni 97 de golpe
                    }
                    modo="entrada"
                    continuar
                    // 07/12: también con permisos por dar: el mapa se prepara debajo igual y la barra no se queda quieta en 97 mientras tanto.
                    preparandoMapa={!mapaListo && !payload.finished}
                    mapaListo={mapaListo || payload.finished}
                    resumenDe={user}
                    conPermisos={tarjetaEnElVelo}
                  >
                    {payload.finished ? (
                      <PrevisionDePartida />
                    ) : (
                      <div style={COLUMNA_DE_LA_CARGA}>
                        {huecoDeLaCargaRef.current === 'permisos' ? (
                          // 15/12: la MISMA tarjeta de la carga, en su sitio y con lo mismo (la misión bajada con su ✓; antes
                          // aquí era otra, con «Descargar» en vez del ✓, o se apagaba al estar todo dado). Se queda hasta entrar.
                          <div style={celdaDeLaTarjeta(!prepCerrada)} data-saga-sin-entrada>
                            <div style={{ ...COLUMNA_DE_LA_CARGA, minHeight: 0, overflow: prepCerrada ? 'hidden' : undefined }}>
                              {tarjetaDePermisosCon(hayGpsParaLaTarjeta, !prepCerrada)}
                            </div>
                          </div>
                        ) : null}
                        {/* 14/12: la previsión no se apaga nunca y tiene una sola forma (la misma que en la carga). */}
                        <PrevisionDePartida />
                      </div>
                    )}
                </PantallaDeCarga>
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
              {veloSaliendo && !esperandoLaSalida ? (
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
            <button type="button" className="saga-btn-secondary" onClick={reiniciar} style={botonReintentarMapa}>
              {TP.reintentarMapa}
            </button>
          </>
        )}
      >
        <Suspense fallback={null}>
          {mapaMontable ? (
          <MapSurfaceGL
            currentStage={currentStage}
            missionStages={payload.stages || SIN_NODOS}
            currentLevel={payload.level || 0}
            playerPosition={posicionEnMapa}
            tresD={mapaTresD}
            onTresD={setMapaTresD}
            focusRequest={focusRequest}
            followPlayer={followPlayer}
            onUserMapMove={alMoverElMapa}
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
            onListo={alPintarseElMapa}
            gpsState={gpsState}
            gpsAccuracy={browserGpsAccuracy}
            debugSimulation={localDebugEnabled || Boolean(localDebugPosition)}
            onDebugSetPosition={alPosicionarDebugEnElMapa}
            onNodeTap={alTocarNodoDelMapa}
            otherPlayers={teamMapMarkers}
          />
          ) : null}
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
            <div style={{ ...insecureNoticeTitle, display: 'flex', alignItems: 'center', gap: 6 }}><IconoAdvertencia size={15} /> ENTORNO NO SEGURO (HTTP)</div>
            <button
              type="button"
              aria-label={TP.cerrarAviso}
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
          <div style={insecureNoticeBody}>{TP.sinHttps}</div>
        </div>
      ) : null}

      <div style={getTopScrimStyle(isPhone)} />

      <div data-saga-cabecera="" style={getTopOverlayStyle(isPhone)}>
        <PlayerShell payload={payload} currentStage={currentStage} />
      </div>

      {/* 30/11: TODOS los avisos de arriba (carteles, red, tiempo, personajes, datos) van a este carril, uno bajo otro y
          sin pisarse ni tapar la brújula (ui/logicaCarrilDeAvisos.ts). Cada uno se mete con <EnCarril>. */}
      <CarrilDeAvisos mobile={isPhone} />
      <ToastNotice notice={uiNotice} />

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
        <QuietNotice notice={submitting ? { message: N.registrando } : uiQuiet} />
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
          aLaVista={!velo}
          onCerrar={() => setAvisoGuardadoCerrado(true)}
        />
      ) : null}

      {/* El tiempo en la zona: chip y avisos de lluvia, tormenta o viento. */}
      <TiempoDelJuego mobile={isPhone} />
      {/* 22/11: la mini brújula al nodo de la tarjeta, bajo el chip del tiempo. Sólo de camino: ni al terminar, ni sin
          posición, ni dentro del radio (ahí manda la tarjeta), ni en «Mapa mudo» (no tiene punto que enseñar). */}
      <BrujulaMini
        destino={
          !payload.finished &&
          !inRange &&
          runtime.reason !== 'within_radius' &&
          runtime.reason !== 'free_entry' &&
          String(currentStage?.kind || '') !== 'mapa_mudo'
            ? stagePosition
            : null
        }
        // Sólo tras un punto FRESCO de esta sesión (`ultimaPosicionViva` nace de `playerPosition`, que exige GPS
        // fresco): la posición guardada de otro día no apunta a ningún sitio.
        posicion={ultimaPosicionViva ? displayPosition : null}
        metros={distanceMeters}
        rumboMapa={rumboMapa}
        mobile={isPhone}
      />
      {payload.finished ? null : <ChipDeCobertura user={payload.user} />}
      <AvisoInstalar oculto={interactionOpen || rankingOpen || toolsOpen || activePanel !== null} />

      {/* Sin cobertura: que se vea que se juega igual y que se guarda todo (16/10). */}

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
          usuario={payload.user}
          ultimaFotoUrl={ultimaFotoParaLaCamara(todasAsFotos)?.miniatura}
          onVerUltima={() => {
            const ultima = ultimaFotoParaLaCamara(todasAsFotos)
            if (!ultima) return
            setFieldCameraOpen(false)
            setSelectedFieldProofs([ultima.foto])
          }}
        />
      </PanelDiferido>

      {/* Sale fundido: se monta siempre y él decide (ver CelebrationOverlay). */}
      <CelebrationOverlay state={overlayState} />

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

      {terminadaAhora && !dismissedFinishScreen && !finEnPausa ? (
        <PanelDiferido abierto alCerrar={() => setDismissedFinishScreen(true)}>
          <MissionCompleteScreen
            displayName={payload.display_name || payload.user}
            selfUser={payload.user}
            players={rankingPlayers}
            totalNodes={payload.stages?.length || 0}
            finConfirmado={!yoEnElEquipo || Boolean(yoEnElEquipo.finished)}
            cerrada={clasificacionCerrada ?? Boolean(payload.clasificacion_cerrada)}
            equipos={payload.equipos}
            onDismiss={() => setDismissedFinishScreen(true)}
            // 14/11: «/» entra directo en el jugador recordado; salir de la pantalla final tiene que llegar a la lista.
            onExit={() => {
              olvidarJugadorRecordado()
              window.location.assign('/')
            }}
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
        data-saga-barra-inferior=""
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
        {/* 4/11: con Mochila, Herramientas o la clasificación abiertas la fila se ATENÚA en vez de quitarse: al quitarla,
            la franja de abajo encogía 52 px y luego volvía a crecer (desplazamiento de diseño en cada hoja). */}
          <div
            className="saga-hud-quick"
            aria-hidden={filaRapidaAtenuada || undefined}
            style={{
              ...getMapQuickControlsStyle(isPhone, hudBottomHeight),
              ...(filaRapidaAtenuada ? { opacity: 0, pointerEvents: 'none' as const } : null),
              transition: 'opacity var(--saga-dur-rapida) var(--saga-curva-entra)',
            }}
          >
            <QuickProofPanel
              user={user}
              mobile={isPhone}
              hidden={false}
              openSignal={quickQrOpenSignal}
              // El escáner manda sólo el tiempo de cámara; la penalización del respaldo
              // (la de este nodo, 1-3 min) se suma aquí, una sola vez.
              onRescueCode={(code, timeSpentMs) =>
                handleSubmitCode(code, timeSpentMs, penalizacionDeRespaldo(currentStage), true)
              }
              // 15/10: la huella (hashes) de la pegatina, no el código: se compara sin red en clasificarQr.
              activeQr={huellaQr(currentStage)}
              penalizacionRespaldoMs={penalizacionDeRespaldo(currentStage)}
              onQrValidated={(code, timeSpentMs) => handleSubmitCode(code, timeSpentMs)}
              // Para reconocer la pegatina de OTRO nodo y no darla por buena.
              missionQr={(payload.stages || []).map((nodo) => huellaQr(nodo))}
              currentStageIndex={typeof payload.level === 'number' ? payload.level : null}
              pegatinaConObjeto={Boolean(objetoDePegatina(currentStage))}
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
              aria-label={TU.mapaBotones.fotoCampo}
              title={TU.mapaBotones.fotoCampo}
            >
              <span aria-hidden="true" style={mapQuickIcon}>
                {fieldPhotoUploading ? <IconoReloj /> : <IconoCamara />}
              </span>
            </button>

            {!sinTextoReal(state.config?.prologue_body) ||
            !sinTextoReal(state.config?.prologue_title) ||
            !sinTextoReal(state.config?.prologue_subtitle) ? (
              <button
                type="button"
                style={mapPrologueButton}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  setShowPrologue('historia')
                }}
                aria-label={TU.mapaBotones.historia}
                title={TU.mapaBotones.leerHistoria}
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
              aria-label={TU.mapaBotones.trofeo}
              title={TU.mapaBotones.clasificacion}
            >
              <span aria-hidden="true" style={mapQuickIcon}>
                <IconoTrofeo />
              </span>
            </button>

            <button
              type="button"
              style={{ ...mapRouteToggleInlineButton, position: 'relative' }}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                window.dispatchEvent(new CustomEvent(EVENTO_ELEGIR_PERSONAJE))
              }}
              aria-label={TU.mapaBotones.tiendaRopa}
              title={TU.mapaBotones.tiendaRopa}
              data-saga-boton="tienda-de-ropa"
            >
              <span aria-hidden="true" style={mapQuickIcon}>
                <IconoCamiseta />
              </span>
              {/* 2/11: el saldo de estrellas a la vista (antes sólo se veía dentro de la tienda). */}
              <SaldoDeEstrellas usuario={payload.user} />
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
              aria-label={mapaTresD ? TU.mapaBotones.mapaPlano : TU.mapaBotones.inclinarMapa}
              title={mapaTresD ? TU.mapaBotones.mapaPlano : TU.mapaBotones.inclinarMapa}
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
              aria-label={routeOverviewActive ? TU.mapaBotones.seguirme : TU.mapaBotones.verTodos}
              title={routeOverviewActive ? TU.mapaBotones.seguirme : TU.mapaBotones.verTodos}
            >
              <span aria-hidden="true" style={mapQuickIcon}>
                {/* La aguja gira con el mapa: si el norte no está arriba, se ve
                    aquí, y un toque encuadra con el norte arriba. Un solo
                    botón para encuadrar y enderezar; no hace falta otro. */}
                <span
                  aria-hidden="true"
                  style={{
                    display: 'inline-flex',
                    transform: agujaDelMapa !== 0 ? `rotate(${agujaDelMapa}deg)` : undefined,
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

            {/* 27/11: viendo la ruta, «volver a mí» es la brújula encendida: la diana sobraba (dos botones para lo mismo). */}
            {!followPlayer && !routeOverviewActive ? (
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
                  // 21/11: aparece con un fundido, no de golpe (la fila se recoloca igual: es su hueco).
                  animation: 'sagaCapaEntra var(--saga-dur-rapida) var(--saga-curva-entra)',
                }}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  handleFocusPlayer()
                }}
                aria-label={TU.mapaBotones.centrar}
                title={TU.mapaBotones.centrar}
              >
                <span aria-hidden="true" style={mapQuickIcon}>
                  <IconoDiana />
                </span>
              </button>
            ) : null}
          </div>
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
          avisoGps={gpsQualityWarning}
          calorMapaMudo={
            String(currentStage?.kind || '') === 'mapa_mudo'
              ? calorDelMapaMudo(currentStage, displayPosition, stagePosition)
              : null
          }
          entradaGuia={entradaGuia}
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
          equipos={payload.equipos}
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

      {/* 10/12: el atajo a la pantalla final se esconde mientras haya una hoja abierta (iba por delante de todo, tapando el ranking). */}
      {payload.finished && dismissedFinishScreen && !filaRapidaAtenuada ? (
        <button
          type="button"
          // 21/11: entra con un fundido mientras se va la pantalla final, no de golpe.
          style={{ ...floatingTrophyButton, animation: 'sagaCapaEntra var(--saga-dur-media) var(--saga-curva-entra)' }}
          onClick={() => setDismissedFinishScreen(false)}
          aria-label={TU.mapaBotones.verFinal}
          title={TU.mapaBotones.verFinal}
        >
          <IconoTrofeo size={22} />
        </button>
      ) : null}

      {showPrologue && state.status === 'ready' && state.config && (
        <StoryModal
          title={
            sinTextoReal(state.config.prologue_title)
              ? TP.prologo
              : state.config.prologue_title || TP.prologo
          }
          subtitle={
            sinTextoReal(state.config.prologue_subtitle)
              ? undefined
              : state.config.prologue_subtitle
          }
          body={sinTextoReal(state.config.prologue_body) ? '' : state.config.prologue_body || ''}
          buttonText={N.comenzarTravesia}
          cerrarTexto={showPrologue === 'historia' ? TU.mapaBotones.cerrarHistoria : undefined}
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
          displayName={payload.display_name || payload.user}
          onUnlocked={() => {
            // 30/12: si el mapa aún no está hecho, vuelve la pantalla de carga hasta que lo esté.
            if (!mapaListo) {
              setVeloSaliendo(false)
              setVelo(true)
            }
            setAbiertaPara(horaDeSalida)
          }}
          salidaClave={state.config.salida_clave}
          tarjeta={permisosPendientes || permisosVistosRef.current.size ? tarjetaDePermisosCon(hayGpsParaLaTarjeta, true, true) : null}
          descarga={{
            completa: offlineListo === true,
            bajando: preparacion.fase === 'corriendo',
            partes: preparacion.partes,
            sinEspacio: preparacion.sinEspacioAlBajar,
            onBajar: preparacion.reintentar,
          }}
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
            visible
            hasBrowserGps={hasBrowserGps}
            browserGpsStatus={browserGpsStatus}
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
          title={currentStage.intro_title || currentStage.title || TU.mapaBotones.historia}
          body={currentStage.intro_body || ''}
          buttonText={currentStageIsPhysicalQr ? HUD.escanearPegatina : isCheckpointStage ? TP.registrarPaso : TP.continuarPrueba}
          onClose={() => {
            setActiveStageIntro(false)
            if (currentStageIsPhysicalQr) abrirEscaner()
            else if (isCheckpointStage) registrarPaso()
            else openInteraction()
          }}
        />
      )}

      {objetoPorLeer && !interactionOpen && !activeStageIntro && overlayState === null ? (
        <ObjetoRecibido objeto={objetoPorLeer} subtitulo={TP.nuevoEnLaMochila} boton={TP.seguir} onClose={() => setObjetoPorLeer(null)} />
      ) : null}
    </ScreenFrame>
  )
}
