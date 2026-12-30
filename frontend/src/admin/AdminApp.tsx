import { fijarSinMapa, sinMapaAhora } from './lib/sinMapa'
import { leerModo, type ModoDelPanel } from './lib/modoDelPanel'
import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from 'react'
// 28/12: si una pieza no se puede bajar (sin red), falla ella y no el panel entero.
import { lazySeguro as lazy } from '../shared/lazySeguro'

import { fetchPublicConfig } from '../shared/api'
import type { PublicConfig } from '../types/player'
import {
  fetchAdminArranque,
  fetchAdminReactOverview,
  fetchAdminStages,
  changeAdminPassword,
  loginAdmin,
  logoutAdmin,
  tomarLoginAdelantado,
  type AdminLoginResponse,
  pingAdminSession,
  saveAdminConfig,
  saveAdminStages,
  type AdminProfileAction,
  type AdminArranqueRespuesta,
  type AdminProfileActionResponse,
  type AdminReactOverviewProfile,
  type AdminReactOverviewResponse,
  type AdminReactOverviewStage,
  type AntiCheatSuspicion,
} from './lib/adminApi'
import {
  ADMIN_SESSION_EXPIRED_EVENT,
  describeAdminError,
  formatWait,
  isAdminHttpError,
  isPasswordChangeRequired,
  isSessionExpired,
  lockoutSeconds,
  motivoDelCambioDeClave,
} from './lib/adminErrors'
import {
  getSessionClock,
  installAdminFetchClock,
  noteSessionClock,
  onSessionClock,
  resetSessionClock,
  sessionWarning,
  type SessionWarning,
} from './lib/adminSessionClock'
import { familyCards, type EditableAdminStage } from './lib/familyConfigs'
import {
  getDefaultAdminStagePatchForGame,
  getMissionTemplateById,
  type MissionTemplateId,
} from './lib/gameCatalog'
import {
  MAX_PLAYER_PROFILES,
  buildPlayerDrafts,
  findDuplicatePlayerIds,
  findOrphanedPlayerIds,
  normalizePlayerMode,
  savedPlayerId,
  type PlayerDraft,
} from './lib/playerDrafts'
import {
  applyLocalIdMap,
  hydrateStagesFromRaw,
  localIdMap,
  stageSaveIdentity,
} from './lib/adminStagePersistence'
import { runStagesSave } from './lib/adminSaveFlow'
import { markEditedFields } from './lib/stageFields'
import {
  clearAdminDrafts,
  describeDraftAge,
  draftHasContent,
  isDraftFresh,
  readAdminDrafts,
  writeAdminDrafts,
  type AdminDraftBundle,
} from './lib/adminDrafts'
import { avisoDescartados, avisoJugadoresSinPin } from './lib/pinesDelPanel'
import {
  confirmacionDeAccion,
  confirmationForStructuralChange,
  playersBlockedByNewLaunch,
  playersPastIndex,
} from './lib/adminRouteGuards'
import {
  readMapSettings,
  soloLoTocado,
  verifyMissionSettingsSaved,
  verifyPlayersSaved,
} from './lib/adminConfigVerify'
import { mergeServerPeople, withoutMissionPass } from './lib/adminOverview'
import {
  descartarOperacion,
  lanzarOperacion,
  nuevoOpId,
  operacionesPendientes,
  reanudarCola,
  suscribirOperaciones,
  suscribirReenvio,
  type EventoDeOperacion,
} from './lib/accionesDeJugador'
import { etiquetaDeSegundos, preguntaDeAjuste } from './lib/ajusteDeTiempo'
import {
  NOMBRE_DE_ACCION,
  textoDePendiente,
  textoDeResultado,
  traducirDetalleDelServidor,
  type RespuestaDeAccion,
} from './lib/mensajesDelPanel'
import { textoDeVestuarioHecho } from './lib/accionesDeVestuario'
import type { ExtraDeAccion, ExtraDeAjuste } from './components/FichaDeCampo'
import { refrescarEstadoEnVivo, sembrarEstadoEnVivo, suscribirEstadoEnVivo, textoDatosDeHace } from './lib/estadoEnVivo'
import { borrarCopia, guardarCopia, leerCopia, prepararSinConexion, type CopiaDelPanel } from './lib/sinConexion'
import { huellasConocidas, olvidarArranque, resolverArranque } from './lib/arranque'
import { guardarPublica } from './lib/publicaDelPanel'
import { anotarPuerta, recordarClave } from './lib/invitacion'
import { anotarCongelacion } from './lib/congelacion'
import { getStablePlayerColor, getPlayerInitials } from '../shared/playerIdentity'
import { TEMA_POR_DEFECTO } from '../shared/tema'
import { TEXTOS_POR_DEFECTO } from '../shared/textosPorDefecto'
import { styles } from './adminStyles'
import {
  buildTemplatePhysicalFields,
  fechaConZona,
  fechaParaElInput,
  preservePhysicalStageFields,
  slugifyMissionItemId,
} from './lib/adminHelpers'

// 13/11: el panel entero (mapa Leaflet, editores, ajustes...: ~1 MB sin comprimir) se baja al ENTRAR. Quien sólo llega
// a la pantalla de entrada descargaba todo antes de ver el formulario.
// 03/12: el mapa del editor (Leaflet) va en su propio trozo; se pide A LA VEZ que el editor, no cuando éste ya ha llegado
// y se pinta (otra ronda en serie: con 3G el mapa salía 1 s más tarde).
const importarShell = () => {
  // 7/12: una visita desde «Más» del campo (sinMapa) no pide el mapa de edición.
  if (!sinMapaAhora()) void import('./AdminMissionMap').catch(() => undefined)
  return import('./components/AdminMissionControlShell')
}
const AdminMissionControlShell = lazy(importarShell)

// 24/11: el panel de campo (dirección B) es lo primero que se ve al entrar: el día de partida, mapa y jugadores. Va en su
// propio trozo, mucho más ligero que el editor (que se baja sólo al abrirlo desde «Más»).
const importarCampo = () => import('./components/campo/PanelDeCampo')
const PanelDeCampo = lazy(importarCampo)

// 15/11 (poca cobertura): el panel entero se empieza a bajar MIENTRAS se teclea la clave (o a la vez que la entrada), en
// vez de esperar a que lleguen los datos: con 2G cada ronda en serie cuesta segundos. Se baja una vez; si falla, se
// reintenta la próxima.
// 24/11 (pocos datos): ya NO al abrir la página: quien sólo mira la pantalla de entrada se bajaba ~380 KB antes de ver el
// formulario (12,7 s con Slow 3G). Ahora al teclear la primera letra de la clave, o al ver que la sesión sigue abierta.
let shellPrecargado = false
/** Lo que se espera a la red al abrir antes de enseñar lo guardado. */
const ESPERA_ANTES_DE_LA_COPIA_MS = 1200
function precargarShell() {
  if (shellPrecargado) return
  shellPrecargado = true
  // Lo que se va a ver al entrar: el panel de campo (o el editor, si es lo que había abierto en esta pestaña).
  ;(leerModo() === 'editor' ? importarShell() : importarCampo()).catch(() => {
    shellPrecargado = false
  })
}

/**
 * Lo que ya se tecleó en el formulario que trae la página (`admin.html`, 24/11) mientras bajaba este código: la clave,
 * «Mantener la sesión», «Ver» y si se pulsó Entrar. Se lee al montar, justo antes de que React lo sustituya por el suyo
 * (el primer render y su commit van en la misma tarea: no se pierde ninguna tecla). `null` fuera de esa página.
 */
type EntradaPrevia = { clave: string; mantener: boolean; mostrar: boolean; enviado: boolean }
function leerEntradaPrevia(): EntradaPrevia | null {
  if (typeof document === 'undefined') return null
  const formulario = document.getElementById('saga-entrada-previa')
  if (!(formulario instanceof HTMLFormElement)) return null
  const clave = formulario.elements.namedItem('password') as HTMLInputElement | null
  const mantener = formulario.elements.namedItem('mantener') as HTMLInputElement | null
  return {
    clave: clave?.value ?? '',
    mantener: Boolean(mantener?.checked),
    mostrar: clave?.type === 'text',
    enviado: formulario.getAttribute('data-enviado') === '1',
  }
}
// Un solo envío automático aunque StrictMode monte dos veces.
let entradaPreviaEnviada = false

// `false` cuando el servidor contesta 404 al arranque (panel nuevo con un servidor viejo): se entra como antes.
let arranqueDisponible = true

type LoadState = 'loading' | 'ready' | 'error'
type OverviewState = 'locked' | 'loading' | 'ready' | 'error'
type CmsPanel =
  | 'none'
  | 'players'
  | 'mission'
  | 'labels'
  | 'builder'
  | 'objects'
  | 'simulation'
  | 'activity'
  | 'match-log'
  | 'desbloqueables'
  | 'tiempos'
  | 'verificar'
  | 'historia'
  | 'exportar'
  | 'avisos'
  | 'listos'
  | 'importar'

const HYDRATION_WARNING =
  'Atención: no se pudo leer el detalle de los nodos guardados, así que los editores pueden enseñar vacíos ' +
  'el requisito de mochila y el código de emergencia. No se pierde nada al guardar, pero no toques esos campos ' +
  'hasta recargar la misión.'

/** Baja un fichero JSON desde el navegador (copias de lo que está sin guardar). */
function descargarJson(nombre: string, datos: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' })
  )
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  document.body.removeChild(enlace)
  URL.revokeObjectURL(url)
}

/**
 * Mezcla la configuración pública releída con la que ya hay, SIN tocar
 * `players` ni `player_profiles`: la pública trae las fichas sin fotos, y
 * pisar con ellas las del panel haría que guardar jugadores borrase las fotos.
 */
function mergePublicConfig(
  actual: PublicConfig | null,
  nueva: object | null | undefined
): PublicConfig {
  const resto = { ...((nueva || {}) as Record<string, unknown>) }
  delete resto.player_profiles
  delete resto.players
  return { ...(actual || {}), ...resto } as PublicConfig
}

export default function AdminApp() {
  const [config, setConfig] = useState<PublicConfig | null>(null)
  const [state, setState] = useState<LoadState>('loading')
  const [error, setError] = useState<string | null>(null)

  const [entradaPrevia] = useState(leerEntradaPrevia)
  const [password, setPassword] = useState(entradaPrevia?.clave ?? '')
  const [overview, setOverview] = useState<AdminReactOverviewResponse | null>(null)
  // 04/12: lo que se sabe de la clave, para «Invitar jugadores» (también sin red y en «¿Listo para salir?»).
  const puertaActiva = overview?.config?.mission_pass_enabled
  const puertaHuella = overview?.config?.mission_pass_huella ?? ''
  const nombreDeLaMision = overview?.config?.site_name || config?.site_name || ''
  useEffect(() => {
    if (typeof puertaActiva !== 'boolean') return
    anotarPuerta({ activa: puertaActiva, huella: puertaHuella, nombre: nombreDeLaMision })
  }, [puertaActiva, puertaHuella, nombreDeLaMision])
  // 04/12: lo que dice el servidor de la congelación, guardado en el dispositivo (se ve también sin red).
  const misionCongelada = overview?.config?.mision_congelada
  useEffect(() => {
    if (typeof misionCongelada === 'string') anotarCongelacion(misionCongelada)
  }, [misionCongelada])
  const [overviewState, setOverviewState] = useState<OverviewState>('locked')
  const [overviewError, setOverviewError] = useState<string | null>(null)
  /**
   * El servidor pide cambiar la contraseña (la de fábrica o una débil). Antes
   * no había pantalla para eso: el login decía "ok", el panel respondía
   * "password_change_required" y sólo se veía "Access denied", sin salida.
   */
  const [cambioClave, setCambioClave] = useState<{ actual: string } | null>(null)
  const [claveNueva, setClaveNueva] = useState('')
  const [claveRepetida, setClaveRepetida] = useState('')
  const [claveActualCampo, setClaveActualCampo] = useState('')
  const [cambioClaveError, setCambioClaveError] = useState<string | null>(null)
  const [cambiandoClave, setCambiandoClave] = useState(false)
  const [selectedStage, setSelectedStage] = useState<AdminReactOverviewStage | null>(null)
  const [cmsPanel, setCmsPanel] = useState<CmsPanel>('none')
  // 25/11: desde «Más» del campo, «Identidad y prólogo» y «Ajustes de la misión» abren Ajustes cada uno por su sitio.
  const [seccionAjustesInicial, setSeccionAjustesInicial] = useState<string | undefined>(undefined)
  const [modo, setModoEstado] = useState<ModoDelPanel>(leerModo)
  const cambiarModo = setModoEstado
  const [pedirNodoAlAbrir, setPedirNodoAlAbrir] = useState(false)
  // 7/12: un panel abierto desde «Más» del campo (Jugadores, Tienda, Ajustes…) es una VISITA: al cerrarlo se vuelve al campo,
  // a «Más». Antes «Cerrar» dejaba el editor entero (el mapa de edición y su barra de 7 botones: «el diseño de PC»).
  const [volverACampo, setVolverACampo] = useState(false)
  const [pestanaDeCampo, setPestanaDeCampo] = useState<'mapa' | 'mas'>('mapa')
  const fijarPanelDelEditor = (panel: CmsPanel) => {
    if (panel === 'none' && volverACampo) {
      setVolverACampo(false)
      fijarSinMapa(false)
      setCmsPanel('none')
      setPestanaDeCampo('mas')
      cambiarModo('campo')
      return
    }
    setCmsPanel(panel)
  }
  const [localNotice, setLocalNotice] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error' | 'dirty'>(
    'idle'
  )
  const [saveError, setSaveError] = useState<string | null>(null)
  const [settingsSaveState, setSettingsSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle'
  )
  const [settingsSaveError, setSettingsSaveError] = useState<string | null>(null)
  const [missionDraft, setMissionDraft] = useState<Record<string, string>>({})
  /** Los ajustes como estaban en el servidor al cargarlos: al guardar sólo viaja lo que cambió respecto a esto (soloLoTocado). */
  const ajustesDelServidorRef = useRef<Record<string, string>>({})
  // 30/11 (pulido): el panel tiene un solo tema (Pizarra); ya no se viste con el tema del jugador (antes `data-tema-admin`).
  const [playerDrafts, setPlayerDrafts] = useState<PlayerDraft[]>([])
  const [playerSaveState, setPlayerSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle'
  )
  const [playerSaveError, setPlayerSaveError] = useState<string | null>(null)
  const [profileActionState, setProfileActionState] = useState<Record<string, string>>({})
  const [profileActionError, setProfileActionError] = useState<Record<string, string>>({})
  // 14/11: lo que hace falta recordar de cada acción en curso (deshacer lo optimista, cómo llamarla).
  const contextoDeOpRef = useRef(new Map<string, { rollback: AdminReactOverviewResponse | null; hecho: string }>())
  const alOperacionRef = useRef<(evento: EventoDeOperacion) => void>(() => undefined)
  const suppressStageSelectUntilRef = useRef(0)

  // Otra pestaña o persona guardó la misión antes que tú (409): no se pisa.
  const [saveConflict, setSaveConflict] = useState(false)
  // Borradores de jugadores y de ajustes con cambios sin guardar. Mientras lo
  // estén, recargar la vista NO los sobrescribe (informe A16).
  const [playersDirty, setPlayersDirty] = useState(false)
  const [missionDirty, setMissionDirty] = useState(false)
  // Aviso en la pantalla de entrada (sesión caducada, sesión cerrada...).
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)
  // Bloqueo de acceso tras demasiados intentos: hasta cuándo (ms) y el reloj que lo cuenta.
  const [loginLockedUntil, setLoginLockedUntil] = useState(0)
  const [nowTick, setNowTick] = useState(() => Date.now())
  // 13/11: «Mantener la sesión» (hasta 6 h sin usarla en vez de 1 h), ver/ocultar la contraseña y el aviso de caducidad.
  const [rememberSession, setRememberSession] = useState(entradaPrevia?.mantener ?? false)
  const [mostrarClave, setMostrarClave] = useState(entradaPrevia?.mostrar ?? false)
  const [sessionWarn, setSessionWarn] = useState<SessionWarning>(null)
  // 28/12: abierto con lo guardado (sin red): de cuándo es (ms). 0 = lo que se ve es del servidor.
  const [copiaDesde, setCopiaDesde] = useState(0)

  const overviewRef = useRef<AdminReactOverviewResponse | null>(null)
  overviewRef.current = overview
  alOperacionRef.current = alOperacion
  const saveInFlightRef = useRef(false)
  // Cuenta cambios hechos a los nodos: sirve para saber si se editó MIENTRAS se guardaba.
  const editCounterRef = useRef(0)
  const sessionExpiredRef = useRef(false)
  const pendingRestoreRef = useRef<AdminDraftBundle | null>(null)
  // La configuración pública que trajo el arranque (null si se entró por el camino de siempre).
  const publicaDeArranqueRef = useRef<Record<string, unknown> | null>(null)
  const latestRef = useRef({
    overview,
    saveState,
    playersDirty,
    missionDirty,
    playerDrafts,
    missionDraft,
  })
  latestRef.current = {
    overview,
    saveState,
    playersDirty,
    missionDirty,
    playerDrafts,
    missionDraft,
  }

  useEffect(() => {
    let cancelled = false

    fetchPublicConfig()
      .then((payload) => {
        if (cancelled) return
        setConfig(payload)
        setState('ready')
      })
      .catch((err) => {
        if (cancelled) return
        // 15/10: con la clave de misión puesta, sin sesión de admin /api/config da 401. No es un error: se enseña el
        // login del panel y, al entrar, la configuración se vuelve a pedir ya con la sesión.
        if (err instanceof Error && /HTTP 401/.test(err.message)) {
          setConfig({} as PublicConfig)
          setState('ready')
          return
        }
        setError(err instanceof Error ? err.message : 'Error desconocido')
        setState('error')
      })

    return () => {
      cancelled = true
    }
  }, [])

  // 13/11: con una sesión de admin válida (la cookie dura hasta 12 h) se entra SOLO, sin teclear la contraseña: antes,
  // recargar o descartar la pestaña obligaba a escribirla otra vez (y cada fallo de tecleo cuenta para el bloqueo).
  // Sin sesión (401/403) o sin red, se enseña el login como siempre, sin ningún aviso.
  useEffect(() => {
    installAdminFetchClock()
    // 24/11: con el login ya mandado desde la página (ver leerEntradaPrevia) no se comprueba la sesión vieja: ese login
    // la crea, y el 403 de esta comprobación, si llegaba DESPUÉS, se tomaba por «sesión caducada» y echaba del panel.
    if (entradaPrevia?.enviado && entradaPrevia.clave.trim()) return undefined
    let cancelado = false
    let conCopia = false
    let plazo = 0
    sessionExpiredRef.current = true
    // 28/12 (abrir sin cobertura): si hay una copia que aún vale, se enseña cuando la red no contesta en 1,2 s, y sus huellas
    // van en la petición: el servidor sólo manda lo que haya cambiado.
    const abrir = async () => {
      const copia = await leerCopia()
      if (cancelado) return
      const ensenar = () => {
        if (cancelado || conCopia || !copia) return
        conCopia = true
        abrirConLaCopia(copia)
      }
      if (copia) {
        resolverArranque(copia.arranque)
        plazo = window.setTimeout(ensenar, navigator.onLine === false ? 0 : ESPERA_ANTES_DE_LA_COPIA_MS)
      }
      try {
        const payload = await fetchHydratedOverview()
        if (cancelado) return
        window.clearTimeout(plazo)
        if (payload.status === 'ok') precargarShell()
        if (payload.status === 'password_change_required') {
          void borrarCopia()
          setCambioClave({ actual: '' })
          setOverviewState('locked')
          return
        }
        // Con la copia ya en pantalla lo pone al día el sondeo (ver el efecto de `copiaDesde`), sin pisar lo que se edite.
        if (payload.status !== 'ok' || conCopia) return
        sessionExpiredRef.current = false
        setSessionNotice(null)
        applyEnteredOverview(payload)
        publicaTrasEntrar()
      } catch (err) {
        window.clearTimeout(plazo)
        if (isAdminHttpError(err) && isSessionExpired(err.status, err.detail)) {
          // La sesión ya no vale: la copia tampoco.
          void borrarCopia()
          olvidarArranque()
          if (conCopia) handleSessionExpired()
        } else ensenar()
      }
    }
    void abrir()
    return () => {
      cancelado = true
      window.clearTimeout(plazo)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 28/12: abierto con la copia, en cuanto el sondeo vuelve a tener respuesta se pone todo al día (una vez).
  const recargarRef = useRef(refreshOverview)
  recargarRef.current = refreshOverview
  useEffect(() => {
    if (!copiaDesde) return undefined
    const abiertaMs = Date.now()
    let pidiendo = false
    return suscribirEstadoEnVivo((e) => {
      if (pidiendo || e.fallos || e.pedidoMs < abiertaMs) return
      pidiendo = true
      void recargarRef.current(true).then((bien) => {
        pidiendo = false
        if (bien) setCopiaDesde(0)
      })
    })
  }, [copiaDesde])

  // 28/12: la copia para abrir sin red. Al rato de cada cambio y al esconderse la página (con dónde iba cada uno entonces).
  // Con nodos a medio editar no se toca: eso lo guardan los borradores.
  useEffect(() => {
    if (overviewState !== 'ready' || !overview || (saveState !== 'idle' && saveState !== 'saved')) return undefined
    const guardar = () => void guardarCopia(overview, copiaDesde || Date.now())
    const alEsconder = () => {
      if (document.visibilityState === 'hidden') guardar()
    }
    const reloj = window.setTimeout(() => {
      guardar()
      if (!copiaDesde) void prepararSinConexion()
    }, 2000)
    document.addEventListener('visibilitychange', alEsconder)
    return () => {
      window.clearTimeout(reloj)
      document.removeEventListener('visibilitychange', alEsconder)
    }
  }, [overviewState, overview, saveState, copiaDesde])

  // 24/11: lo tecleado en el formulario de la página antes de que llegase este código (ver leerEntradaPrevia): se
  // empieza a bajar el panel y, si ya se pulsó Entrar, se entra sin volver a pulsar. Va detrás de la comprobación de
  // sesión, que es la que instala el reloj de la sesión.
  useEffect(() => {
    if (!entradaPrevia?.clave) return
    precargarShell()
    if (entradaPrevia.enviado && entradaPrevia.clave.trim() && !entradaPreviaEnviada) {
      entradaPreviaEnviada = true
      // La página ya mandó el login al pulsar Entrar (tomarLoginAdelantado): se espera esa respuesta, no otra.
      void loadOverview(entradaPrevia.clave, tomarLoginAdelantado())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 14/11: lo que se hizo con poca cobertura (o antes de recargar) y espera en la cola se envía solo al volver la red; el
  // resultado llega aquí aunque la pantalla que lo pidió ya no esté.
  useEffect(() => {
    const dejar = suscribirOperaciones((evento) => alOperacionRef.current(evento))
    if (operacionesPendientes().length > 0) reanudarCola()
    // 26/11: tras un cambio de servidor el panel reenvía sus últimas acciones; sólo se dice algo si hacía falta.
    const dejarReenvio = suscribirReenvio((r) => {
      if (!r.aplicadas && !r.descartadas) return
      const partes = [
        r.aplicadas ? `se han vuelto a aplicar ${r.aplicadas} ${r.aplicadas === 1 ? 'acción reciente' : 'acciones recientes'}` : '',
        r.descartadas ? `${r.descartadas} ya no ${r.descartadas === 1 ? 'hacía' : 'hacían'} falta` : '',
      ].filter(Boolean)
      setLocalNotice(`El servidor ha cambiado: ${partes.join(' y ')}.`)
      refrescarEstadoEnVivo()
    })
    return () => {
      dejar()
      dejarReenvio()
    }
  }, [])

  async function seguirConectado() {
    try {
      const respuesta = await pingAdminSession()
      noteSessionClock(respuesta.session_expires_at ?? 0, respuesta.session_absolute_expires_at ?? 0)
      setSessionWarn(null)
    } catch (err) {
      setLocalNotice(`No se pudo renovar la sesión: ${describeAdminError(err)}`)
    }
  }

  const profiles = useMemo(() => overview?.profiles || [], [overview])
  const stages = overview?.stages || []
  // Las tarjetas de familia del panel usan las 5 familias de PRESENTACIÓN
  // (displayFamilies.ts), no las 5 técnicas del runtime. Si un backend viejo
  // todavía no manda display_family_counts, cae a family_counts para no
  // dejar los chips en blanco.
  const familyCounts =
    overview?.counts?.display_family_counts || overview?.counts?.family_counts || {}
  const overviewReady = overviewState === 'ready' && Boolean(overview)

  // Aviso 5 minutos antes de que caduque la sesión (por falta de uso, que se puede renovar, o por el tope de 12 h).
  useEffect(() => {
    if (!overviewReady) {
      setSessionWarn(null)
      return undefined
    }
    const mirar = () =>
      setSessionWarn(document.hidden ? null : sessionWarning(getSessionClock(), Date.now() / 1000))
    mirar()
    const reloj = window.setInterval(mirar, 15000)
    const dejarDeOir = onSessionClock(mirar)
    document.addEventListener('visibilitychange', mirar)
    return () => {
      window.clearInterval(reloj)
      dejarDeOir()
      document.removeEventListener('visibilitychange', mirar)
    }
  }, [overviewReady])

  const title =
    overview?.config?.admin_title || config?.admin_title || config?.site_name || 'SAGA Admin'
  const subtitle = overview?.config?.admin_subtitle || config?.admin_subtitle || TEXTOS_POR_DEFECTO.admin_subtitle

  // Los borradores de jugadores y de ajustes se construyen cuando LLEGAN datos
  // del servidor (al entrar y al recargar: `applyEnteredOverview`,
  // `refreshOverview`), no cada vez que cambia `overview`. Antes un efecto los
  // reconstruía con cada cambio de la vista -mover un nodo, pulsar «+1 nodo» de
  // un jugador- y pisaba lo que se estuviera escribiendo (informe A16).

  // La sesión caducó (403) en cualquier panel: vuelta al login SIN perder trabajo.
  const sessionExpiredHandlerRef = useRef<() => void>(() => undefined)
  sessionExpiredHandlerRef.current = handleSessionExpired
  useEffect(() => {
    const alCaducar = () => sessionExpiredHandlerRef.current()
    window.addEventListener(ADMIN_SESSION_EXPIRED_EVENT, alCaducar)
    return () => window.removeEventListener(ADMIN_SESSION_EXPIRED_EVENT, alCaducar)
  }, [])

  // Hay algo sin guardar: nodos, jugadores o ajustes.
  const hasUnsavedWork =
    saveState === 'dirty' || saveState === 'error' || playersDirty || missionDirty

  // Copia del trabajo sin guardar en esta pestaña (sessionStorage): si la sesión
  // caduca o se recarga por error, se puede recuperar al volver a entrar. Se
  // borra sola cuando no queda nada pendiente.
  useEffect(() => {
    if (!overviewReady) return undefined
    if (!hasUnsavedWork) {
      clearAdminDrafts()
      return undefined
    }
    const temporizador = window.setTimeout(() => {
      const bundle = buildDraftBundle('auto')
      if (bundle) writeAdminDrafts(bundle)
    }, 700)
    return () => window.clearTimeout(temporizador)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overviewReady, overview, hasUnsavedWork, playerDrafts, missionDraft])

  // Cuenta atrás del bloqueo de acceso (429).
  useEffect(() => {
    if (loginLockedUntil <= Date.now()) return undefined
    const reloj = window.setInterval(() => {
      const ahora = Date.now()
      setNowTick(ahora)
      if (ahora >= loginLockedUntil) window.clearInterval(reloj)
    }, 1000)
    return () => window.clearInterval(reloj)
  }, [loginLockedUntil])
  const loginLockedSeconds = Math.max(0, Math.ceil((loginLockedUntil - nowTick) / 1000))

  useMemo(() => {
    const counts = overview?.counts
    const cfg = overview?.config || config
    const players = counts?.players ?? (Array.isArray(config?.players) ? config.players.length : 0)
    const profileCount =
      counts?.profiles ??
      (Array.isArray(config?.player_profiles) ? config.player_profiles.length : 0)
    const stageCount = counts?.stages ?? 0
    const finished = counts?.finished_profiles ?? 0
    const mapCenter = Array.isArray(cfg?.map_center) ? cfg.map_center.join(', ') : 'Not configured'
    const mapZoom = cfg?.map_zoom ?? '—'

    void [stageCount, finished, mapCenter, mapZoom]
  }, [overview, config])

  function selectLocalStage(stage: AdminReactOverviewStage | null) {
    if (stage && Date.now() < suppressStageSelectUntilRef.current) {
      return
    }

    setSelectedStage(stage)
  }

  function getConfigTextValue(source: Record<string, unknown>, key: string, fallback = '') {
    const value = source[key]
    if (typeof value === 'string' || typeof value === 'number') return String(value)
    return fallback
  }

  function buildMissionDraft(source: Record<string, unknown>) {
    const center = Array.isArray(source.map_center) ? source.map_center : config?.map_center
    const centerLat = Array.isArray(center) ? center[0] : 40.4168
    const centerLon = Array.isArray(center) ? center[1] : -3.7038

    return {
      site_name: getConfigTextValue(source, 'site_name', config?.site_name || ''),
      admin_title: getConfigTextValue(source, 'admin_title', config?.admin_title || ''),
      admin_subtitle: getConfigTextValue(source, 'admin_subtitle', config?.admin_subtitle || ''),
      login_title: getConfigTextValue(source, 'login_title', ''),
      login_subtitle: getConfigTextValue(source, 'login_subtitle', ''),
      login_instructions: getConfigTextValue(source, 'login_instructions', ''),
      story_title: getConfigTextValue(source, 'story_title', ''),
      story_text: getConfigTextValue(source, 'story_text', ''),
      prologue_title: getConfigTextValue(source, 'prologue_title', ''),
      prologue_subtitle: getConfigTextValue(source, 'prologue_subtitle', ''),
      prologue_image_url: getConfigTextValue(source, 'prologue_image_url', ''),
      prologue_body: getConfigTextValue(source, 'prologue_body', ''),
      mission_launch_at: fechaParaElInput(getConfigTextValue(source, 'mission_launch_at', '')),
      player_theme: getConfigTextValue(
        source,
        'player_theme',
        config?.player_theme || TEMA_POR_DEFECTO
      ),
      // Sólo lo da la vista de administración (react-overview), no /api/config.
      require_server_proximity:
        (source as Record<string, unknown> | null)?.require_server_proximity === true ||
        (config as unknown as Record<string, unknown> | null)?.require_server_proximity === true
          ? 'true'
          : 'false',
      // Fase 3: días que se guardan las fotos de las pruebas (sólo lo da react-overview).
      field_proof_retention_days: String(
        (source as Record<string, unknown> | null)?.field_proof_retention_days ?? 30
      ),
      ui_lang: getConfigTextValue(source, 'ui_lang', config?.ui_lang || 'es'),
      // Sólo lectura (los da react-overview): lo que el servidor decide por entorno, para decírselo al organizador.
      mission_pass_from_env: (source as Record<string, unknown>).mission_pass_from_env ? '1' : '',
      // 04/12: el código de salida (sólo lectura), para dictarlo sin cobertura.
      salida_codigo: String((source as Record<string, unknown>).salida_codigo || ''),
      position_expiry_active: (source as Record<string, unknown>).position_expiry_active ? '1' : '',
      map_center_lat: String(centerLat ?? 40.4168),
      map_center_lon: String(centerLon ?? -3.7038),
      map_zoom: getConfigTextValue(source, 'map_zoom', String(config?.map_zoom || 13)),
    }
  }

  function cargarAjustes(borrador: Record<string, string>) {
    ajustesDelServidorRef.current = borrador
    setMissionDraft(borrador)
  }

  const soloAjustesTocados = (borrador: Record<string, string>) =>
    soloLoTocado(borrador, borrador, ajustesDelServidorRef.current)

  function updateMissionDraft(key: string, value: string) {
    setMissionDraft((current) => ({
      ...current,
      [key]: value,
    }))
    setSettingsSaveState('idle')
    setMissionDirty(true)
  }

  /**
   * Lo que se manda al guardar los AJUSTES: solo los campos de este panel.
   *
   * Antes viajaba la configuración entera (con la lista de jugadores y sus
   * fotos) copiada del estado del panel. Si ese estado era viejo -otra persona
   * había cambiado jugadores o ajustes mientras tanto-, guardar un ajuste
   * pisaba también todo eso. Y el centro y el zoom del mapa vacíos se mandaban
   * como `0` (informe A18); ahora un campo vacío no se manda y uno absurdo no se
   * guarda. El servidor conserva lo que no le llega.
   */
  function buildMissionConfigPayload(): { payload?: Record<string, unknown>; error?: string } {
    const mapa = readMapSettings(missionDraft)
    // 14/11: un campo vacío o con letras NO es 0 («no se borran nunca»): se avisa, y 0 pide confirmación.
    const textoDias = String(missionDraft.field_proof_retention_days ?? '').trim()
    const dias = Number(textoDias)
    if (textoDias === '' || !Number.isFinite(dias) || dias < 0 || dias > 365) {
      return { error: 'Fotos de las pruebas: pon un número de días entre 0 y 365.' }
    }
    const diasEnteros = Math.round(dias)
    const guardados = Number(overview?.config?.field_proof_retention_days ?? 30)
    if (
      diasEnteros === 0 &&
      guardados !== 0 &&
      typeof window !== 'undefined' &&
      !window.confirm('Con 0 días las fotos de las pruebas (con sus coordenadas) NO se borran nunca. ¿Seguro?')
    ) {
      return { error: 'No se guardó: las fotos de las pruebas seguirían sin caducar.' }
    }
    if (mapa.error) return { error: mapa.error }

    const payload: Record<string, unknown> = {
      site_name: missionDraft.site_name || TEXTOS_POR_DEFECTO.site_name,
      // 7/11: los valores por defecto, en castellano (salía «Mission editor»). Lo que ya esté guardado no se toca.
      admin_title: missionDraft.admin_title || TEXTOS_POR_DEFECTO.admin_title,
      admin_subtitle: missionDraft.admin_subtitle || TEXTOS_POR_DEFECTO.admin_subtitle,
      login_title: missionDraft.login_title || '',
      login_subtitle: missionDraft.login_subtitle || '',
      login_instructions: missionDraft.login_instructions || '',
      prologue_title: missionDraft.prologue_title || '',
      prologue_subtitle: missionDraft.prologue_subtitle || '',
      prologue_body: missionDraft.prologue_body || '',
      player_theme: missionDraft.player_theme || TEMA_POR_DEFECTO,
      ui_lang: missionDraft.ui_lang === 'gl' ? 'gl' : 'es',
      require_server_proximity: missionDraft.require_server_proximity === 'true',
      field_proof_retention_days: diasEnteros,
    }

    // La fecha de salida se lee de la configuración pública, no de la vista de
    // administración. Si esa lectura falló al abrir el panel, el campo está vacío
    // POR FALTA DE DATO, no porque se haya borrado: mandarlo así quitaría la fecha
    // y desbloquearía la misión. (El texto de historia ya no viaja: este panel no
    // lo edita y mandarlo vacío lo borraba.)
    if (config) {
      payload.mission_launch_at = fechaConZona(missionDraft.mission_launch_at || '')
    }

    if (mapa.center) payload.map_center = mapa.center
    // 14/11: el zoom, el token y el estilo de Mapbox y la imagen del prólogo ya no se mandan: nadie los lee en el móvil.

    // La clave de misión sólo viaja si el admin escribió una nueva. Vacío =
    // no se toca (el servidor la deja como está).
    const missionPassInput = (missionDraft.mission_pass || '').trim()
    if (missionPassInput) {
      payload.mission_pass = missionPassInput
    }

    return { payload: soloLoTocado(payload, missionDraft, ajustesDelServidorRef.current) }
  }

  async function saveMissionSettings() {
    setSettingsSaveError(null)

    const construido = buildMissionConfigPayload()
    if (!construido.payload) {
      setSettingsSaveState('error')
      setSettingsSaveError(construido.error || 'Revisa los ajustes antes de guardar.')
      return
    }
    const payload = construido.payload
    if (Object.keys(payload).length === 0) {
      setMissionDirty(false)
      setSettingsSaveState('saved')
      setLocalNotice('No había ningún ajuste cambiado.')
      return
    }

    // Una fecha de salida FUTURA en plena partida bloquea a todos hasta esa hora
    // (nadie puede completar un nodo), y hasta ahora se guardaba sin preguntar.
    const bloqueados = playersBlockedByNewLaunch(
      String((config as unknown as Record<string, unknown> | null)?.mission_launch_at || ''),
      String(payload.mission_launch_at || ''),
      profiles
    )
    if (bloqueados.length > 0) {
      const nombres = bloqueados
        .slice(0, 6)
        .map((jugador) => jugador.display_name || jugador.id)
        .join(', ')
      const seguir = window.confirm(
        `Vas a poner la salida en el futuro (${new Date(String(payload.mission_launch_at)).toLocaleString('es-ES')}) ` +
          `y hay ${bloqueados.length} jugador(es) ya en partida (${nombres}${bloqueados.length > 6 ? '…' : ''}).\n\n` +
          'Hasta esa hora NADIE podrá completar ningún nodo, tampoco ellos. ¿Guardar la fecha igualmente?'
      )
      if (!seguir) {
        setSettingsSaveState('idle')
        setLocalNotice('Ajustes sin guardar: cancelaste la nueva fecha de salida.')
        return
      }
    }

    // Una clave nueva: se enseña UNA vez, aquí, porque después no se puede volver a ver.
    if (typeof payload.mission_pass === 'string' && payload.mission_pass) {
      const seguir = window.confirm(
        `La clave de la misión será:\n\n    ${payload.mission_pass}\n\n` +
          'Los jugadores tendrán que escribir esta clave para entrar. Anótala ahora: ' +
          'no se puede volver a ver. Quien ya esté dentro tendrá que escribirla otra vez. ¿Guardar?'
      )
      if (!seguir) {
        setSettingsSaveState('idle')
        setLocalNotice('Ajustes sin guardar: no se ha cambiado la clave.')
        return
      }
    }

    setSettingsSaveState('saving')

    try {
      const saved = await saveAdminConfig(undefined, payload)

      if (saved.status !== 'ok') {
        throw new Error(saved.message || 'No se pudieron guardar los ajustes.')
      }

      // Un «ok» del servidor no prueba que se guardara: se relee y se compara.
      const [refreshed, publica] = await Promise.all([
        fetchAdminReactOverview(),
        fetchPublicConfig().catch(() => null),
      ])
      if (refreshed.status !== 'ok') {
        throw new Error(
          'Los ajustes se enviaron, pero no se pudieron releer para comprobar que se guardaron.'
        )
      }

      const desajustes = verifyMissionSettingsSaved(
        payload,
        (refreshed.config || undefined) as Record<string, unknown> | undefined,
        publica as unknown as Record<string, unknown> | null
      )
      if (desajustes.length > 0) {
        throw new Error(
          `El servidor no guardó exactamente lo enviado (${desajustes.join(', ')}). Recarga el panel y revísalo.`
        )
      }

      setConfig((current) => mergePublicConfig(current, publica ?? payload))
      setOverview((current) => mergeServerPeople(current, refreshed))
      cargarAjustes(
        buildMissionDraft({
          ...((config || {}) as unknown as Record<string, unknown>),
          ...payload,
          ...((refreshed.config || {}) as unknown as Record<string, unknown>),
        })
      )
      setMissionDirty(false)
      setSettingsSaveState('saved')
      // 04/12: la clave recién guardada (el servidor sólo guarda su hash): el enlace de invitación sale con ella.
      if (typeof payload.mission_pass === 'string' && payload.mission_pass && refreshed.config?.mission_pass_huella) {
        recordarClave(payload.mission_pass, refreshed.config.mission_pass_huella, true)
      }
      // 03/12: lo guardado manda sobre un «quitar la clave» o «dar la salida» que siguiera esperando red en la cola: si
      // saliese después, quitaría la clave nueva o pisaría la fecha recién puesta.
      // 30/12: sólo si se ha guardado ESE ajuste: cambiar el título se llevaba por delante una salida dada sin cobertura.
      operacionesPendientes()
        .filter(
          (o) =>
            o.tipo === 'mision' &&
            ((o.accion === 'salida' && 'mission_launch_at' in payload) || (o.accion === 'quitar_clave' && 'mission_pass' in payload))
        )
        .forEach((o) => descartarOperacion(o.opId))
      setLocalNotice('Ajustes guardados y verificados en el servidor.')
    } catch (err) {
      setSettingsSaveState('error')
      setSettingsSaveError(describeAdminError(err, 'guardar'))
    }
  }

  function updatePlayerDraft(index: number, key: keyof PlayerDraft, value: string) {
    setPlayerDrafts((current) =>
      current.map((draft, draftIndex) =>
        draftIndex === index
          ? {
              ...draft,
              [key]: key === 'mode' ? normalizePlayerMode(value) : value,
            }
          : draft
      )
    )
    setPlayerSaveState('idle')
    setPlayersDirty(true)
  }

  function addPlayerDraft() {
    setPlayerDrafts((current) => {
      // Un nombre que no choque con los que ya hay (tras borrar uno, «PLAYER n»
      // podía repetirse y el servidor descartaba la ficha nueva).
      const usados = new Set(current.map((draft, index) => savedPlayerId(draft, index)))
      let numero = current.length + 1
      while (usados.has(`PLAYER ${numero}`)) numero += 1
      const fallbackName = `PLAYER ${numero}`

      return [
        ...current,
        {
          id: fallbackName,
          display_name: fallbackName,
          mode: 'solo',
          members: '',
          status: 'active',
          color: getStablePlayerColor(fallbackName),
          avatar_url: '',
          avatar_initials: getPlayerInitials(fallbackName),
        },
      ]
    })
    setPlayerSaveState('idle')
    setPlayersDirty(true)
    setLocalNotice('Jugador añadido en local. Pulsa Guardar jugadores para persistir.')
  }

  function deletePlayerDraft(index: number) {
    const draft = playerDrafts[index]
    if (!draft) return

    // Antes se borraba a la primera pulsación, sin preguntar, con un solo botón
    // al lado de «Editar».
    const id = savedPlayerId(draft, index)
    const guardado = profiles.find((profile) => String(profile.id) === id)
    const objetos = Array.isArray(guardado?.inventory_snapshot?.items)
      ? guardado?.inventory_snapshot.items.length
      : 0
    const detalle = guardado
      ? ` Va por el nodo ${(guardado.level ?? 0) + 1} de ${stages.length}${
          objetos ? ` y lleva ${objetos} objeto(s) en la mochila` : ''
        }.`
      : ''

    const seguir = window.confirm(
      `¿Eliminar a «${draft.display_name || id}» (ID ${id})?${detalle}\n\n` +
        'Se quitará de la lista al pulsar «Guardar jugadores». Su progreso y su mochila se quedan en el ' +
        'servidor pero sin jugador: si más adelante creas otro con el mismo ID, los heredará.'
    )
    if (!seguir) return

    setPlayerDrafts((current) => current.filter((_, draftIndex) => draftIndex !== index))
    setPlayerSaveState('idle')
    setPlayersDirty(true)
    setLocalNotice('Jugador eliminado en local. Pulsa Guardar jugadores para persistir.')
  }

  /**
   * Lo que se manda al guardar los JUGADORES: solo la lista de jugadores y sus
   * fichas. Antes viajaba también la configuración entera copiada del panel, y
   * unos ajustes viejos pisaban los que otra persona acababa de guardar.
   */
  function buildPlayerConfigPayload() {
    const normalizedDrafts = playerDrafts.map((draft, index) => {
      const id = savedPlayerId(draft, index)
      const displayName = draft.display_name.trim() || id
      const members = draft.members
        .split(',')
        .map((member) => member.trim())
        .filter(Boolean)

      return {
        id,
        display_name: displayName,
        mode: normalizePlayerMode(draft.mode),
        members,
        status: draft.status.trim() || 'active',
        color: draft.color || getStablePlayerColor(id || displayName),
        avatar_url: draft.avatar_url.trim(),
        avatar_initials: (draft.avatar_initials.trim() || getPlayerInitials(displayName))
          .slice(0, 3)
          .toUpperCase(),
      }
    })

    return {
      players: normalizedDrafts.map((draft) => draft.id),
      player_profiles: normalizedDrafts.map((draft) => ({
        id: draft.id,
        display_name: draft.display_name,
        mode: draft.mode,
        ...(draft.mode === 'team' && draft.members.length > 0 ? { members: draft.members } : {}),
        status: draft.status,
        color: draft.color,
        avatar_url: draft.avatar_url,
        avatar_initials: draft.avatar_initials,
      })),
    }
  }

  async function runPlayerProfileAction(profileId: string, action: AdminProfileAction, extra?: ExtraDeAccion) {
    const cleanId = profileId.trim()
    if (!cleanId) {
      setLocalNotice('Este jugador aún no está guardado: pulsa «Guardar jugadores» antes de actuar sobre él.')
      return
    }

    const accionBase = String(action).split(':')[0]
    // Un solo vocabulario con la ficha: «un nodo atrás», «un nodo adelante», «partida terminada»...
    const hechoLabel = NOMBRE_DE_ACCION[accionBase] || 'partida terminada'

    // Desde la ficha ya se confirmó en una hoja (con lo que se entrega y el tiempo); con otras vías, el `confirm` de siempre.
    const nombre = profiles.find((profile) => String(profile.id) === cleanId)?.display_name || cleanId
    const nivelAntes = profiles.find((profile) => String(profile.id) === cleanId)?.level
    const pregunta = extra?.confirmado ? null : confirmacionDeAccion(accionBase, nombre)
    if (pregunta && !window.confirm(pregunta)) {
      return
    }

    // Se guarda QUÉ acción está en curso, no un genérico 'running': así sólo se
    // apaga el botón pulsado y el resto siguen disponibles.
    setProfileActionState((current) => ({ ...current, [cleanId]: action }))
    setProfileActionError((current) => ({ ...current, [cleanId]: '' }))

    // UI optimista: en el monte, con mala cobertura, la petición puede tardar
    // varios segundos. Sin esto no había ninguna señal de que el botón se
    // hubiera pulsado y se acababa pulsando varias veces.
    const optimisticDelta = action === 'level_next' ? 1 : action === 'level_prev' ? -1 : 0
    let rollbackOverview: AdminReactOverviewResponse | null = null

    if (optimisticDelta !== 0) {
      setOverview((current) => {
        if (!current) return current
        rollbackOverview = current
        return {
          ...current,
          profiles: (current.profiles || []).map((profile) =>
            String(profile.id).trim() === cleanId
              ? {
                  ...profile,
                  level: Math.max(0, Number(profile.level ?? 0) + optimisticDelta),
                }
              : profile
          ),
        }
      })
    }

    // 14/11 (poca cobertura): la acción lleva un `op_id` (un reintento tras una respuesta perdida NO la repite), se
    // reintenta sola y, si no hay forma, queda en la cola guardada y se envía al volver la cobertura. El resultado se
    // aplica en `alOperacion` (único sitio: sirve igual para lo que acaba al momento que para lo que sale de la cola).
    const opId = nuevoOpId()
    contextoDeOpRef.current.set(opId, { rollback: rollbackOverview, hecho: hechoLabel })
    await lanzarOperacion({
      opId,
      tipo: 'perfil',
      profileId: cleanId,
      accion: action,
      cuerpo: {
        profile_id: cleanId,
        action,
        ...(extra?.tiempo_modo ? { tiempo_modo: extra.tiempo_modo } : {}),
        ...((extra?.tiempo_modo === 'cifra' || extra?.tiempo_modo === 'nodo') && extra.tiempo_ms
          ? { tiempo_ms: extra.tiempo_ms }
          : {}),
        ...(extra?.tiempo_modo === 'nodo' && extra.nodo_id ? { nodo_id: extra.nodo_id } : {}),
        // 26/11: el nodo en que estaba al pulsar. Sólo cuenta si se reenvía tras un cambio de servidor: si para entonces
        // ya va por otro, el servidor no lo aplica (ver accionesDeJugador.ts, `reenviarConfirmadas`).
        ...(['level_next', 'level_prev', 'mark_finished'].includes(accionBase) && typeof nivelAntes === 'number'
          ? { nivel_antes: nivelAntes }
          : {}),
      },
      etiqueta: hechoLabel,
    })
  }

  /**
   * «Revisado» / «Penalizar» de un aviso del antitrampa (24/11, panel de campo). Por la cola de acciones: sin cobertura no
   * se pierde y se envía al volver; en el servidor es idempotente (marcar dos veces no cambia la primera marca).
   */
  async function revisarAviso(profileId: string, aviso: AntiCheatSuspicion, como: 'revisado' | 'penalizado') {
    const opId = nuevoOpId()
    contextoDeOpRef.current.set(opId, { rollback: null, hecho: como === 'penalizado' ? 'aviso penalizado' : 'aviso revisado' })
    await lanzarOperacion({
      opId,
      tipo: 'revision',
      profileId,
      accion: como,
      cuerpo: { profile_id: profileId, at: aviso.at, reason: aviso.reason, como },
      etiqueta: como === 'penalizado' ? 'aviso penalizado' : 'aviso revisado',
    })
  }

  /** Suma o resta tiempo a un jugador, sin tocar su nivel (ver ajusteDeTiempo.ts y /api/admin/jugador/tiempo). */
  async function runAjusteDeTiempo(profileId: string, segundos: number, motivo: string, extra?: ExtraDeAjuste) {
    const cleanId = profileId.trim()
    if (!cleanId || !Number.isFinite(segundos) || segundos === 0) return
    const nombre = profiles.find((profile) => String(profile.id) === cleanId)?.display_name || cleanId
    if (!extra?.confirmado && !window.confirm(preguntaDeAjuste(nombre, segundos, motivo))) return

    const etiqueta = `${segundos > 0 ? 'sumar' : 'restar'} ${etiquetaDeSegundos(segundos)}`
    // Retenida (con «Deshacer»): aún no está en curso, y se pueden apilar varios toques sin bloquear los botones.
    if (!extra?.retenerMs) setProfileActionState((current) => ({ ...current, [cleanId]: 'ajuste_de_tiempo' }))
    setProfileActionError((current) => ({ ...current, [cleanId]: '' }))
    const opId = nuevoOpId()
    contextoDeOpRef.current.set(opId, { rollback: null, hecho: etiqueta })
    await lanzarOperacion({
      opId,
      tipo: 'tiempo',
      profileId: cleanId,
      accion: 'ajuste_de_tiempo',
      cuerpo: { profile_id: cleanId, segundos, ...(motivo ? { motivo } : {}) },
      etiqueta,
      // «Deshacer» durante unos segundos antes de enviarse (los toques rápidos +1 min / +30 s).
      ...(extra?.retenerMs ? { retenerMs: extra.retenerMs } : {}),
    })
  }

  /**
   * Lo que pasa con una acción sobre un jugador, la haya enviado esta pantalla ahora o la cola al volver la
   * cobertura (incluso tras recargar). La respuesta del servidor ya trae cómo ha quedado el jugador (su ficha y sus
   * tiempos): se pone en su sitio SIN volver a pedir la vista general entera (con poca cobertura eran decenas de KB
   * y segundos por cada pulsación).
   */
  function alOperacion(evento: EventoDeOperacion) {
    const { op } = evento
    if (evento.tipo === 'descartada') {
      contextoDeOpRef.current.delete(op.opId)
      if (op.tipo !== 'mision') setProfileActionState(({ [op.profileId]: _, ...resto }) => resto)
      setLocalNotice(null)
      return
    }
    // 03/12: quitar la clave / dar la salida (AccionesDeMision enseña el estado al lado del botón). La respuesta trae cómo
    // quedó la misión: se pone en su sitio sin releer la vista general (con 2G eran ~5 KB y otra ida y vuelta).
    if (op.tipo === 'mision') {
      if (evento.tipo === 'pendiente') setLocalNotice(textoDePendiente('la misión', op.etiqueta, evento.motivo))
      if (evento.tipo === 'rechazada') setLocalNotice(`No se pudo: ${op.etiqueta}. ${evento.error}`)
      if (evento.tipo !== 'hecha') return
      const d = evento.data as {
        mission_pass_enabled?: boolean
        mission_pass_from_env?: boolean
        mission_launch_at?: string
        mision_congelada?: string
      }
      setOverview((current) =>
        current
          ? {
              ...current,
              config: {
                ...(current.config || {}),
                mission_pass_enabled: Boolean(d.mission_pass_enabled),
                mision_congelada: String(d.mision_congelada || ''),
              },
            }
          : current
      )
      // 04/12: congelar / desbloquear (CongelarMision enseña su propio estado al lado del botón).
      if (op.accion === 'congelar' || op.accion === 'descongelar') {
        anotarCongelacion(String(d.mision_congelada || ''))
        setLocalNotice(d.mision_congelada ? 'Misión congelada: la edición queda bloqueada.' : 'Misión desbloqueada: ya se puede editar.')
        return
      }
      if (op.accion === 'salida' && typeof d.mission_launch_at === 'string') {
        const at = d.mission_launch_at
        setConfig((current) => (current ? ({ ...current, mission_launch_at: at } as PublicConfig) : current))
        // El borrador también: guardar después otros ajustes no puede volver a la fecha de antes.
        ajustesDelServidorRef.current = { ...ajustesDelServidorRef.current, mission_launch_at: fechaParaElInput(at) }
        setMissionDraft((current) => ({ ...current, mission_launch_at: fechaParaElInput(at) }))
      }
      setLocalNotice(
        op.accion === 'quitar_clave' && d.mission_pass_enabled
          ? 'La clave se había quitado, pero después se puso otra y sigue puesta.'
          : op.accion === 'quitar_clave'
          ? 'Entrada abierta: la clave de misión está quitada.' +
              (d.mission_pass_from_env ? ' Ojo: la fija el entorno del servidor y vuelve si el servidor se reinicia.' : '')
          : 'Salida dada: ya se pueden completar nodos.'
      )
      return
    }
    const id = op.profileId
    const contexto = contextoDeOpRef.current.get(op.opId)
    const etiqueta = contexto?.hecho || op.etiqueta
    // Con el NOMBRE del jugador, nunca con su id (15/11).
    const nombre = profiles.find((profile) => String(profile.id) === id)?.display_name || id
    // Dar piezas o estrellas no mueven a nadie de nodo: solo se avisa (el panel «Desbloqueables» se recarga solo). Marcar un
    // aviso del antitrampa (24/11) tampoco: al hacerse, el sondeo trae la cifra nueva del botón «Avisos».
    const esDeVestuario = op.tipo === 'conceder' || op.tipo === 'retirar' || op.tipo === 'estrellas' || op.tipo === 'revision'
    if (op.tipo === 'revision' && evento.tipo === 'hecha') {
      contextoDeOpRef.current.delete(op.opId)
      refrescarEstadoEnVivo()
      setLocalNotice(`${nombre}: aviso ${op.accion === 'penalizado' ? 'penalizado' : 'revisado'}.`)
      return
    }
    if (evento.tipo === 'enviando') return
    if (evento.tipo === 'pendiente') {
      if (!esDeVestuario) setProfileActionState((current) => ({ ...current, [id]: `pendiente:${op.accion}` }))
      setLocalNotice(textoDePendiente(esDeVestuario ? 'los jugadores' : nombre, etiqueta, evento.motivo))
      return
    }
    contextoDeOpRef.current.delete(op.opId)
    if (evento.tipo === 'rechazada') {
      const error = traducirDetalleDelServidor(evento.error) || evento.error
      if (esDeVestuario) {
        setLocalNotice(`No se pudo: ${etiqueta}. ${error}`)
        return
      }
      // Se deshace el avance optimista: el nivel mostrado no puede quedar por delante del que tiene el servidor.
      if (contexto?.rollback) setOverview(contexto.rollback)
      else refrescarEstadoEnVivo()
      setProfileActionState((current) => ({ ...current, [id]: 'error' }))
      setProfileActionError((current) => ({ ...current, [id]: error }))
      setLocalNotice(`${nombre}: no se pudo aplicar. ${error}`)
      return
    }
    if (esDeVestuario) {
      setLocalNotice(textoDeVestuarioHecho(etiqueta, evento.repetida))
      return
    }

    const datos = evento.data as AdminProfileActionResponse & RespuestaDeAccion
    setOverview((current) => {
      if (!current) return current
      return {
        ...current,
        profiles: (current.profiles || []).map((profile) => {
          if (String(profile.id).trim() !== id) return profile
          return {
            ...profile,
            ...(datos.perfil || {}),
            ...(typeof datos.level === 'number'
              ? { level: datos.level, finished: datos.level >= (current.stages || []).length }
              : {}),
            ...(datos.tiempo ? { tiempo: datos.tiempo } : {}),
          }
        }),
      }
    })
    setProfileActionState((current) => ({ ...current, [id]: `saved:${op.accion}` }))
    // «Marta Rivas pasa del nodo 4 al 5. Lo verá en su móvil al reconectar.» (con lo que se entregó y el tiempo cobrado,
    // si el servidor lo dice).
    setLocalNotice(textoDeResultado(op.accion, nombre, etiqueta, datos, evento.repetida))
  }

  async function savePlayerProfiles() {
    setPlayerSaveError(null)

    // 1. Lo que el servidor descartaría en silencio, se dice ANTES.
    if (playerDrafts.length > MAX_PLAYER_PROFILES) {
      setPlayerSaveState('error')
      setPlayerSaveError(
        `Hay ${playerDrafts.length} jugadores y el servidor admite ${MAX_PLAYER_PROFILES} como mucho: el resto se perdería.`
      )
      return
    }

    const repetidos = findDuplicatePlayerIds(playerDrafts)
    if (repetidos.length > 0) {
      setPlayerSaveState('error')
      setPlayerSaveError(
        `Hay IDs repetidos: ${repetidos.map((id) => `«${id}»`).join(', ')}. Cada jugador necesita un ID distinto; ` +
          'con dos iguales el servidor se quedaría solo con el primero y tiraría la otra ficha.'
      )
      return
    }

    // 2. Quien deja de existir (borrado o con el ID cambiado) deja su progreso sin dueño.
    const huerfanos = findOrphanedPlayerIds(
      profiles.map((profile) => String(profile.id)),
      playerDrafts
    )
    if (huerfanos.length > 0) {
      const detalle = huerfanos
        .slice(0, 8)
        .map((id) => {
          const perfil = profiles.find((profile) => String(profile.id) === id)
          return perfil
            ? `• ${perfil.display_name || id} (ID ${id}, nodo ${(perfil.level ?? 0) + 1})`
            : `• ${id}`
        })
        .join('\n')
      const seguir = window.confirm(
        `Este guardado deja sin jugador el progreso de ${huerfanos.length} ID(s):\n\n${detalle}\n\n` +
          'Su nivel, sus tiempos y su mochila se quedan en el servidor pero ya no los ve nadie. ' +
          'Si solo querías cambiar el nombre que se ve, usa «Nombre que se ve» en vez del ID. ¿Guardar igualmente?'
      )
      if (!seguir) {
        setPlayerSaveState('idle')
        setLocalNotice('Jugadores sin guardar: cancelaste el cambio de IDs.')
        return
      }
    }

    setPlayerSaveState('saving')

    try {
      const payload = buildPlayerConfigPayload()
      const saved = await saveAdminConfig(undefined, payload)

      if (saved.status !== 'ok') {
        throw new Error(saved.message || 'No se pudieron guardar los jugadores.')
      }

      // Un «ok» del servidor no prueba que se guardara: se relee y se compara.
      const refreshed = await fetchAdminReactOverview()
      if (refreshed.status !== 'ok') {
        throw new Error(
          'Los jugadores se enviaron, pero no se pudieron releer para comprobar que se guardaron.'
        )
      }

      const desajustes = verifyPlayersSaved(
        payload.player_profiles as unknown as Array<Record<string, unknown>>,
        refreshed.player_profiles
      )
      if (desajustes.length > 0) {
        // 13/11: si el servidor dijo qué dejó fuera (más de 60, ids repetidos, fotos enormes), se dice eso.
        const dejado = avisoDescartados(saved.descartados)
        throw new Error(
          dejado ||
            `El servidor no guardó exactamente lo enviado: ${desajustes.slice(0, 5).join(', ')}.`
        )
      }

      setOverview((current) => mergeServerPeople(current, refreshed))
      setConfig((current) => ({
        ...(current || {}),
        players: payload.players,
        player_profiles: (refreshed.player_profiles ||
          payload.player_profiles) as unknown as PublicConfig['player_profiles'],
      }))
      setPlayerDrafts(
        buildPlayerDrafts(refreshed.profiles || [], {
          ...((config || {}) as unknown as Record<string, unknown>),
          player_profiles: refreshed.player_profiles || payload.player_profiles,
        } as unknown as PublicConfig)
      )

      setPlayersDirty(false)
      setPlayerSaveState('saved')
      setLocalNotice(
        [avisoDescartados(saved.descartados), avisoJugadoresSinPin(saved.jugadoresSinPin)]
          .filter(Boolean)
          .join(' ') || 'Jugadores guardados y verificados en el servidor.'
      )
    } catch (err) {
      setPlayerSaveState('error')
      setPlayerSaveError(describeAdminError(err, 'guardar'))
    }
  }

  /**
   * Copia de lo que está sin guardar (nodos, jugadores, ajustes) para dejarla en
   * `sessionStorage` o descargarla. Nunca lleva la contraseña de misión escrita.
   */
  function buildDraftBundle(reason: string): AdminDraftBundle | null {
    const actual = latestRef.current
    const nodos =
      actual.saveState === 'dirty' || actual.saveState === 'error' || actual.saveState === 'saving'
    if (!nodos && !actual.playersDirty && !actual.missionDirty) return null

    return {
      savedAt: Date.now(),
      reason,
      ...(nodos && actual.overview
        ? {
            stages: actual.overview.stages || [],
            stagesBaseRevision: actual.overview.stages_revision,
          }
        : {}),
      ...(actual.playersDirty ? { players: actual.playerDrafts } : {}),
      ...(actual.missionDirty ? { mission: withoutMissionPass(soloAjustesTocados(actual.missionDraft)) } : {}),
    }
  }

  /**
   * El servidor contestó 403 a la sesión (dura una hora y no se renueva). Se
   * vuelve al login, pero ANTES se guarda una copia del trabajo sin guardar:
   * antes se tiraba todo lo editado y solo se veía «Access denied».
   */
  function handleSessionExpired() {
    if (sessionExpiredRef.current) return
    sessionExpiredRef.current = true

    const bundle = buildDraftBundle('session')
    pendingRestoreRef.current = bundle
    const guardada = bundle ? writeAdminDrafts(bundle) : false

    resetSessionClock()
    void borrarCopia()
    olvidarArranque()
    setCopiaDesde(0)
    setSessionNotice(
      bundle
        ? guardada
          ? 'La sesión de administración ha caducado. Vuelve a entrar: tus cambios sin guardar están a salvo en este navegador y podrás recuperarlos.'
          : 'La sesión de administración ha caducado. Vuelve a entrar SIN cerrar ni recargar esta pestaña: tus cambios sin guardar siguen en ella.'
        : 'La sesión de administración ha caducado. Vuelve a entrar.'
    )
    setOverviewError(null)
    setOverviewState('locked')
  }

  function downloadLocalChanges() {
    const ahora = new Date()
    const dos = (n: number) => String(n).padStart(2, '0')
    const marca = `${ahora.getFullYear()}${dos(ahora.getMonth() + 1)}${dos(ahora.getDate())}-${dos(ahora.getHours())}${dos(ahora.getMinutes())}`
    descargarJson(`saga-mis-cambios-${marca}.json`, {
      formato: 'saga-cambios-sin-guardar',
      exportado: ahora.toISOString(),
      nodos: overview?.stages || [],
      jugadores: playersDirty ? playerDrafts : undefined,
      ajustes: missionDirty ? withoutMissionPass(soloAjustesTocados(missionDraft)) : undefined,
    })
  }

  // Si la relectura de los nodos guardados falla al cargar, los editores enseñarían
  // el requisito de mochila y el código de emergencia vacíos: se avisa.
  const hydrationFailedRef = useRef(false)

  /**
   * La vista general del servidor, completada con lo que el resumen no trae
   * (requisito de mochila y código de emergencia de cada nodo, ver
   * stageFields.ts). Si alguien guardó justo entre las dos lecturas, se repite
   * una vez para no mezclar dos versiones.
   */
  async function fetchHydratedOverview(): Promise<AdminReactOverviewResponse> {
    hydrationFailedRef.current = false
    publicaDeArranqueRef.current = null

    // 15/11: vista general, nodos, configuración y estado en vivo en UNA ida y vuelta (con 2G eran tres rondas seguidas).
    if (arranqueDisponible) {
      const pedidoMs = Date.now()
      try {
        const viaArranque = hidratarArranque(await fetchAdminArranque(huellasConocidas()), pedidoMs)
        if (viaArranque) return viaArranque
      } catch (err) {
        // Un servidor sin el endpoint: se sigue como antes y no se vuelve a probar. Cualquier otro fallo (sesión, red)
        // sube igual que antes.
        if (isAdminHttpError(err) && (err.status === 404 || err.status === 405)) arranqueDisponible = false
        else throw err
      }
    }

    for (let intento = 0; intento < 2; intento += 1) {
      const [vista, guardados] = await Promise.all([fetchAdminReactOverview(), fetchAdminStages()])

      if (vista.status !== 'ok') return vista
      if (guardados.status !== 'ok' || !guardados.stages) {
        hydrationFailedRef.current = true
        return vista
      }

      const desfase =
        Boolean(vista.stages_revision) &&
        Boolean(guardados.stages_revision) &&
        vista.stages_revision !== guardados.stages_revision
      if (desfase && intento === 0) continue

      return { ...vista, stages: hydrateStagesFromRaw(vista.stages || [], guardados.stages) }
    }

    return fetchAdminReactOverview()
  }

  /**
   * El arranque (de `/api/admin/arranque` o de la respuesta del login) convertido en la vista general completa, como la
   * daba `fetchHydratedOverview`. `null` = no sirve (falta algo, los nodos cambiaron entre las dos lecturas): hay que
   * pedirlo por el camino de siempre.
   */
  function hidratarArranque(
    bruta: AdminArranqueRespuesta | undefined,
    pedidoMs: number
  ): AdminReactOverviewResponse | null {
    if (!bruta) return null
    if (bruta.status === 'password_change_required') {
      return { status: 'password_change_required', message: bruta.message }
    }
    const r = resolverArranque(bruta)
    if (!r || !r.guardados.stages) return null
    const desfase =
      Boolean(r.vista.stages_revision) &&
      Boolean(r.guardados.stages_revision) &&
      r.vista.stages_revision !== r.guardados.stages_revision
    if (desfase) return null
    publicaDeArranqueRef.current = r.publica
    sembrarEstadoEnVivo(r.vivo, pedidoMs)
    return { ...r.vista, stages: hydrateStagesFromRaw(r.vista.stages || [], r.guardados.stages) }
  }

  /** La configuración pública tras entrar: la que trajo el arranque o, por el camino de siempre, pedida aparte. */
  function publicaTrasEntrar() {
    const traida = publicaDeArranqueRef.current
    if (traida) {
      guardarPublica(traida)
      setConfig(traida as unknown as PublicConfig)
      return
    }
    // 15/10: con la clave de misión puesta, la configuración pública sólo llega ya con la sesión de admin.
    fetchPublicConfig()
      .then((publica) => {
        guardarPublica(publica)
        setConfig(publica)
      })
      .catch(() => undefined)
  }

  /** Sin red al abrir (28/12): lo último que se vio, mientras dure aquella sesión. Lo que se haga con los jugadores va a la cola. */
  function abrirConLaCopia(copia: CopiaDelPanel) {
    precargarShell()
    noteSessionClock(copia.caducaMs / 1000)
    sembrarEstadoEnVivo(copia.vivo, copia.vivoMs)
    publicaDeArranqueRef.current = copia.arranque.config as Record<string, unknown>
    sessionExpiredRef.current = false
    setSessionNotice(null)
    applyEnteredOverview(copia.vista)
    publicaTrasEntrar()
    setState('ready')
    setCopiaDesde(copia.guardadaMs)
    const hace = textoDatosDeHace(Math.max(1, Math.round((Date.now() - copia.guardadaMs) / 1000)))
    setLocalNotice(`Sin conexión con el servidor: ${hace}. Lo que hagas con los jugadores se enviará al volver la red.`)
  }

  /** Pone en pantalla lo que llegó del servidor al ENTRAR, y ofrece recuperar lo que quedó sin guardar. */
  function applyEnteredOverview(payload: AdminReactOverviewResponse) {
    // Volver a entrar (o entrar solo con la sesión abierta) reanuda lo que esperaba la sesión o la cobertura.
    if (operacionesPendientes().length > 0) reanudarCola()
    /**
     * Las fotos de los jugadores llegan por aquí, no por /api/config.
     *
     * En /api/config iban incrustadas en base64 y eran 134 KB de los 135 KB
     * que el jugador se bajaba cada treinta segundos, además de dejar las
     * caras de los catorce a la vista de cualquiera: ese endpoint es público.
     * Ahora sale ligero, y los perfiles completos vienen en esta respuesta,
     * que sí pide contraseña.
     *
     * Hay que meterlos en `config` antes de construir nada: todo lo que
     * edita y guarda jugadores lee de ahí, y con las fotos vacías guardar las
     * borraría.
     */
    const configConFotos = {
      ...((config || {}) as unknown as Record<string, unknown>),
      ...(Array.isArray(payload.player_profiles)
        ? { player_profiles: payload.player_profiles }
        : {}),
    } as PublicConfig

    setConfig(configConFotos)

    const sourceConfig = {
      ...(configConFotos as unknown as Record<string, unknown>),
      ...((payload.config || {}) as unknown as Record<string, unknown>),
    }

    let vista = payload
    let jugadores = buildPlayerDrafts(
      payload.profiles || [],
      sourceConfig as unknown as PublicConfig
    )
    let ajustes: Record<string, string> = buildMissionDraft(sourceConfig)
    ajustesDelServidorRef.current = ajustes
    let nodosSinGuardar = false
    let jugadoresSinGuardar = false
    let ajustesSinGuardar = false
    let recuperado = false

    // ¿Quedó trabajo sin guardar de antes de que caducara la sesión?
    const copia = pendingRestoreRef.current ?? readAdminDrafts()
    pendingRestoreRef.current = null

    if (copia && draftHasContent(copia) && isDraftFresh(copia)) {
      const partes: string[] = []
      if (Array.isArray(copia.stages)) partes.push('nodos')
      if (Array.isArray(copia.players)) partes.push('jugadores')
      if (copia.mission) partes.push('ajustes')

      const cambioDeBase =
        Array.isArray(copia.stages) &&
        Boolean(copia.stagesBaseRevision) &&
        Boolean(payload.stages_revision) &&
        copia.stagesBaseRevision !== payload.stages_revision

      const recuperar = window.confirm(
        `Hay cambios sin guardar de tu sesión anterior (${describeDraftAge(copia.savedAt)}): ${partes.join(', ')}.\n\n` +
          (cambioDeBase
            ? 'Ojo: la misión ha cambiado en el servidor desde entonces. Si los recuperas y luego guardas, sobrescribirás esos cambios.\n\n'
            : '') +
          'Aceptar: recuperarlos.\nCancelar: descartarlos (se descargará una copia por si acaso).'
      )

      if (recuperar) {
        recuperado = true
        if (Array.isArray(copia.stages)) {
          vista = { ...payload, stages: copia.stages as AdminReactOverviewStage[] }
          nodosSinGuardar = true
        }
        if (Array.isArray(copia.players)) {
          jugadores = copia.players as PlayerDraft[]
          jugadoresSinGuardar = true
        }
        if (copia.mission) {
          ajustes = { ...ajustes, ...copia.mission }
          ajustesSinGuardar = true
        }
      } else {
        descargarJson(`saga-cambios-descartados-${Date.now()}.json`, copia)
        clearAdminDrafts()
      }
    }

    setOverview(vista)
    setPlayerDrafts(jugadores)
    setMissionDraft(ajustes)
    setPlayersDirty(jugadoresSinGuardar)
    setMissionDirty(ajustesSinGuardar)
    setPlayerSaveState('idle')
    setSettingsSaveState('idle')
    setSaveState(nodosSinGuardar ? 'dirty' : 'idle')
    setSaveError(null)
    setSaveConflict(false)
    setSelectedStage(null)
    setOverviewState('ready')

    if (recuperado) {
      setLocalNotice('Recuperados tus cambios sin guardar. Revísalos y pulsa Guardar.')
    } else if (hydrationFailedRef.current) {
      setLocalNotice(HYDRATION_WARNING)
    }
  }

  // `passwordOverride`: al cambiar la contraseña se entra con la NUEVA, y el estado
  // `password` de esta pintada aún no la tiene (el `setTimeout` de
  // `handleCambioClave` cierra sobre la pintada anterior): sin esto, tras cambiarla
  // salía «Escribe la contraseña de admin para entrar».
  async function loadOverview(passwordOverride?: string, loginPrevio?: Promise<AdminLoginResponse> | null) {
    const typedPassword = (passwordOverride ?? password).trim()

    if (!typedPassword && !overviewReady) {
      setOverviewError('Escribe la contraseña de admin para entrar.')
      setOverviewState('error')
      return
    }

    // Bloqueado por intentos fallidos: el botón ya está apagado, pero un Enter llega igual.
    if (Date.now() < loginLockedUntil) return

    setOverviewState('loading')
    setOverviewError(null)
    // Mientras se entra, un 403 no es «sesión caducada»: es que aún no hay sesión.
    sessionExpiredRef.current = true
    // 15/11: el panel entero se empieza a bajar ya, a la vez que la entrada (ver precargarShell).
    precargarShell()

    try {
      let arranqueDelLogin: AdminArranqueRespuesta | undefined
      const pedidoLoginMs = Date.now()
      if (typedPassword) {
        const login = await (loginPrevio ?? loginAdmin(typedPassword, rememberSession, arranqueDisponible))
        noteSessionClock(login.session_expires_at ?? 0, login.session_absolute_expires_at ?? 0)
        arranqueDelLogin = login.arranque

        if (login.status !== 'ok') {
          setSelectedStage(null)
          setOverviewError(login.message || 'No se pudo entrar.')
          setOverviewState('error')
          return
        }

        setPassword('')

        if (login.must_change) {
          setCambioClave({ actual: typedPassword })
          setOverviewState('locked')
          return
        }
      }

      publicaDeArranqueRef.current = null
      const payload =
        (arranqueDelLogin ? hidratarArranque(arranqueDelLogin, pedidoLoginMs) : null) ??
        (await fetchHydratedOverview())

      if (payload.status === 'password_change_required') {
        // Sesión abierta de antes, pero la clave hay que cambiarla: pedir la actual.
        setCambioClave({ actual: '' })
        setOverviewState('locked')
        return
      }

      if (payload.status !== 'ok') {
        setSelectedStage(null)
        setOverviewError(payload.message || 'La vista de administración no está disponible.')
        setOverviewState('error')
        return
      }

      sessionExpiredRef.current = false
      setSessionNotice(null)
      applyEnteredOverview(payload)
      publicaTrasEntrar()
    } catch (err) {
      setSelectedStage(null)

      const espera = lockoutSeconds(err)
      if (espera) {
        setNowTick(Date.now())
        setLoginLockedUntil(Date.now() + espera * 1000)
      }

      if (isAdminHttpError(err) && isPasswordChangeRequired(err.status, err.detail)) {
        setCambioClave({ actual: '' })
        setOverviewState('locked')
        return
      }

      setOverviewError(describeAdminError(err, typedPassword ? 'login' : 'cargar'))
      setOverviewState('error')
    }
  }

  /**
   * Volver a pedir los datos al servidor SIN salir del panel. Antes «Recargar»
   * usaba la misma función que el login: ponía el estado en «cargando», con lo
   * que el panel entero se cambiaba por la pantalla de entrada, y si la petición
   * fallaba se quedaba ahí con todo lo editado tirado.
   */
  async function refreshOverview(alVolverLaRed = false): Promise<boolean> {
    // Nodos editados sin red: no se pisan. Al guardar, el servidor avisa si la misión cambió entretanto.
    const editando = () => ['dirty', 'error', 'saving'].includes(latestRef.current.saveState)
    try {
      const payload = await fetchHydratedOverview()
      if (alVolverLaRed && payload.status === 'ok' && editando()) {
        setLocalNotice('Ya hay conexión. Tienes nodos sin guardar: pulsa Guardar.')
        return true
      }
      const publica =
        (publicaDeArranqueRef.current as unknown as PublicConfig | null) ??
        (await fetchPublicConfig().catch(() => null))

      if (payload.status === 'password_change_required') {
        setCambioClave({ actual: '' })
        setOverviewState('locked')
        return false
      }

      if (payload.status !== 'ok') {
        setLocalNotice(
          `No se pudo recargar (${payload.message || 'la vista no está disponible'}). Sigues con lo que tenías.`
        )
        return false
      }

      const configConFotos = mergePublicConfig(
        {
          ...((config || {}) as unknown as Record<string, unknown>),
          ...(Array.isArray(payload.player_profiles)
            ? { player_profiles: payload.player_profiles }
            : {}),
        } as PublicConfig,
        publica
      )
      setConfig(configConFotos)

      const sourceConfig = {
        ...(configConFotos as unknown as Record<string, unknown>),
        ...((payload.config || {}) as unknown as Record<string, unknown>),
      }

      // Los nodos sí se sustituyen (el panel ya avisó de lo que se perdía). Los
      // borradores de jugadores y de ajustes NO se pisan si tienen cambios.
      setOverview(payload)
      // 29/12: una acción que siga en la cola y acabe rechazada ya no puede deshacer hasta la misión de antes.
      contextoDeOpRef.current.forEach((contexto) => (contexto.rollback = null))
      // Al volver la red no se cierra el nodo que se está mirando.
      setSelectedStage((actual) =>
        alVolverLaRed && actual ? (payload.stages?.find((s) => String(s.id) === String(actual.id)) ?? null) : null
      )
      setSaveState('idle')
      setSaveError(null)
      setSaveConflict(false)

      const { playersDirty: jugadoresSinGuardar, missionDirty: ajustesSinGuardar } =
        latestRef.current
      if (!jugadoresSinGuardar) {
        setPlayerDrafts(
          buildPlayerDrafts(payload.profiles || [], sourceConfig as unknown as PublicConfig)
        )
      }
      if (!ajustesSinGuardar) {
        cargarAjustes(buildMissionDraft(sourceConfig))
      }

      setLocalNotice(
        jugadoresSinGuardar || ajustesSinGuardar
          ? 'Datos recargados. Tus borradores de jugadores y ajustes sin guardar se han conservado.'
          : hydrationFailedRef.current
            ? HYDRATION_WARNING
            : alVolverLaRed
              ? 'Ya hay conexión: datos al día.'
              : 'Datos recargados desde el servidor.'
      )
      return true
    } catch (err) {
      if (alVolverLaRed) return false // Se vuelve a intentar con la siguiente respuesta del sondeo.
      setLocalNotice(
        `No se pudo recargar: ${describeAdminError(err, 'cargar')} Sigues con lo que tenías.`
      )
      return false
    }
  }

  async function handleLogout() {
    // El 403 de una sesión ya cerrada no es una «caducidad».
    sessionExpiredRef.current = true
    try {
      await logoutAdmin()
    } catch {
      // Aunque el servidor no conteste, esta pestaña sale igual.
    }

    clearAdminDrafts()
    resetSessionClock()
    void borrarCopia()
    olvidarArranque()
    setCopiaDesde(0)
    pendingRestoreRef.current = null
    setOverview(null)
    setSelectedStage(null)
    setCmsPanel('none')
    setLocalNotice(null)
    setSaveState('idle')
    setSaveError(null)
    setSaveConflict(false)
    setPlayersDirty(false)
    setMissionDirty(false)
    setPlayerDrafts([])
    setMissionDraft({})
    setCambioClave(null)
    setOverviewError(null)
    setSessionNotice('Has cerrado la sesión de administración.')
    setOverviewState('locked')
  }

  /** «Recargar la misión» tras un conflicto: descarta los nodos locales y trae los del servidor. */
  async function reloadMissionAfterConflict() {
    const recargado = await refreshOverview()
    if (recargado) clearAdminDrafts()
    return recargado
  }

  async function saveLocalStages() {
    if (!overview) {
      setSaveState('error')
      setSaveError('No hay vista de administración cargada.')
      return
    }

    // Un segundo «Guardar» mientras el primero sigue en vuelo guardaría dos veces.
    if (saveInFlightRef.current) return
    saveInFlightRef.current = true

    const instantanea = overview
    const edicionesAlEmpezar = editCounterRef.current

    setSaveState('saving')
    setSaveError(null)
    setSaveConflict(false)

    try {
      const resultado = await runStagesSave(instantanea, {
        fetchStages: () => fetchAdminStages(),
        saveStages: (nodos, opciones) => saveAdminStages(undefined, nodos, opciones),
        fetchOverview: () => fetchAdminReactOverview(),
        confirm: (mensaje) => window.confirm(mensaje),
        // En cuanto el servidor confirma, los nodos nuevos (`local-...`) pasan a
        // llevar su id numérico: si algo falla DESPUÉS, el segundo «Guardar» no
        // los duplica.
        onPosted: (guardados) => {
          const mapa = localIdMap(instantanea.stages || [], guardados)
          setOverview((actual) =>
            actual ? { ...actual, stages: applyLocalIdMap(actual.stages || [], mapa) } : actual
          )
          setSelectedStage((actual) => {
            const nuevo = actual && typeof actual.id === 'string' ? mapa.get(actual.id) : undefined
            return actual && nuevo !== undefined ? { ...actual, id: nuevo } : actual
          })
        },
      })

      // ¿Se tocó algún nodo mientras se guardaba? Entonces la vista relevida del
      // servidor NO se pone encima (borraría esos cambios).
      const editadoMientras = editCounterRef.current !== edicionesAlEmpezar

      if (resultado.kind === 'saved') {
        if (resultado.refreshed && !editadoMientras) {
          setOverview(resultado.refreshed)
          setSelectedStage(null)
          setSaveState('saved')
        } else {
          setOverview((actual) =>
            actual
              ? { ...actual, stages_revision: resultado.stagesRevision ?? actual.stages_revision }
              : actual
          )
          setSaveState(editadoMientras ? 'dirty' : 'saved')
        }
        setLocalNotice(
          editadoMientras
            ? 'Guardado. Pero cambiaste algo mientras se guardaba: pulsa Guardar otra vez para incluirlo.'
            : resultado.notice
        )
      } else if (resultado.kind === 'cancelled') {
        // Los cambios siguen sin guardar: NO es «idle».
        setSaveState('dirty')
        setLocalNotice(resultado.message)
      } else if (resultado.kind === 'conflict') {
        setSaveState('dirty')
        setSaveConflict(true)
        setLocalNotice(resultado.message)
      } else {
        if (resultado.postDone) {
          // El servidor sí guardó, pero falló la comprobación: la huella nueva
          // se adopta para que el siguiente guardado no choque con el propio.
          setOverview((actual) =>
            actual ? { ...actual, stages_revision: resultado.stagesRevision } : actual
          )
        }
        setSaveState('error')
        setSaveError(resultado.message)
      }
    } catch (err) {
      setSaveState('error')
      setSaveError(describeAdminError(err, 'guardar'))
    } finally {
      saveInFlightRef.current = false
    }
  }

  /** Marca los nodos como modificados (y cuenta el cambio, ver `editCounterRef`). */
  function markStagesEdited() {
    editCounterRef.current += 1
    // Mientras se guarda, el botón sigue en «Guardando»: el estado final lo decide el guardado.
    setSaveState((actual) => (actual === 'saving' ? actual : 'dirty'))
  }

  function deleteLocalStage(stageToDelete: AdminReactOverviewStage) {
    const deleteIdentity = stageSaveIdentity(stageToDelete)

    // Borrar un nodo por el que ya han pasado jugadores les hace saltarse o repetir
    // otro (el progreso va por posición). Un nodo nuevo sin guardar no afecta a nadie.
    const esNuevo = typeof stageToDelete.id === 'string' && stageToDelete.id.startsWith('local-')
    if (!esNuevo) {
      const posicion = stages.findIndex((stage) => stageSaveIdentity(stage) === deleteIdentity)
      const aviso =
        posicion >= 0
          ? confirmationForStructuralChange(
              'borrar',
              stageToDelete.title || 'este nodo',
              profiles,
              posicion
            )
          : ''
      if (aviso && !window.confirm(aviso)) return
    }

    markStagesEdited()
    setOverview((current) => {
      if (!current) return current

      const nextStages = (current.stages || [])
        .filter((stage) => stageSaveIdentity(stage) !== deleteIdentity)
        .map((stage, index) => ({
          ...stage,
          index,
        }))

      const familyCounts = nextStages.reduce<Record<string, number>>((acc, stage) => {
        const family = stage.type || 'motion_challenge'
        acc[family] = (acc[family] || 0) + 1
        return acc
      }, {})

      return {
        ...current,
        stages: nextStages,
        counts: current.counts
          ? {
              ...current.counts,
              stages: nextStages.length,
              family_counts: familyCounts,
            }
          : current.counts,
      }
    })

    setSelectedStage(null)
    setLocalNotice('Nodo quitado en local. Pulsa Guardar para persistir el borrado.')
  }

  function reorderLocalStage(stageToMove: AdminReactOverviewStage, direction: 'up' | 'down') {
    const moveIdentity = stageSaveIdentity(stageToMove)
    let movedStage: AdminReactOverviewStage | null = null

    // Reordenar nodos por los que ya han pasado jugadores les hace repetir uno ya
    // hecho o saltarse otro: se pide confirmación EXPLÍCITA antes de moverlos. La
    // lista exacta de afectados la da el servidor al guardar (ensayo `dry_run`).
    const desde = stages.findIndex((stage) => stageSaveIdentity(stage) === moveIdentity)
    const hasta = direction === 'up' ? desde - 1 : desde + 1
    if (desde >= 0 && hasta >= 0 && hasta < stages.length) {
      const aviso = confirmationForStructuralChange(
        'reordenar',
        stageToMove.title || 'este nodo',
        profiles,
        Math.min(desde, hasta)
      )
      if (aviso && !window.confirm(aviso)) return
    }

    setOverview((current) => {
      if (!current) return current

      const currentStages = current.stages || []
      const fromIndex = currentStages.findIndex(
        (stage) => stageSaveIdentity(stage) === moveIdentity
      )
      if (fromIndex < 0) return current

      const toIndex = direction === 'up' ? fromIndex - 1 : fromIndex + 1
      if (toIndex < 0 || toIndex >= currentStages.length) return current

      const nextStages = [...currentStages]
      const [stage] = nextStages.splice(fromIndex, 1)
      nextStages.splice(toIndex, 0, stage)

      const reindexedStages = nextStages.map((item, index) => ({
        ...item,
        index,
      }))

      movedStage = reindexedStages[toIndex] || null

      return {
        ...current,
        stages: reindexedStages,
        counts: current.counts
          ? {
              ...current.counts,
              stages: reindexedStages.length,
            }
          : current.counts,
      }
    })

    if (movedStage) {
      markStagesEdited()
      setLocalNotice('Orden de ruta actualizado en local. Pulsa Guardar para persistir.')
    }
  }

  /**
   * Cambia campos de un nodo (buscándolo por su identidad, no por el objeto que
   * tenga a mano quien llama) sin devolver una copia entera: arrastrar el pin o
   * moldear un tramo desde el mapa solo toca `lat/lon` o `route_*`, y no puede
   * pisar lo que se acaba de escribir en el cajón de edición.
   */
  function patchLocalStage(target: AdminReactOverviewStage, patch: Record<string, unknown>) {
    const identity = stageSaveIdentity(target)
    markStagesEdited()
    setOverview((current) => {
      if (!current) return current
      return {
        ...current,
        stages: (current.stages || []).map((stage) =>
          stageSaveIdentity(stage) === identity
            ? ({ ...stage, ...patch } as AdminReactOverviewStage)
            : stage
        ),
      }
    })
  }

  function syncLocalStage(
    editedStage: AdminReactOverviewStage,
    options: { select?: boolean; notice?: string | false } = {}
  ) {
    // Todo cambio hecho desde el cajón de edición o el selector de tipo pasa por
    // aquí. Antes NO marcaba «sin guardar»: el botón seguía en «✓ Guardado» con
    // cambios sin persistir y el navegador no avisaba al cerrar la pestaña.
    markStagesEdited()

    // Si se ha tocado el requisito de mochila o el código de emergencia, el nodo
    // lleva una marca: solo los marcados se reescriben al guardar (ver
    // lib/stageFields.ts). Sin ella se conserva lo que hay guardado.
    const previousStage = (overviewRef.current?.stages || []).find(
      (stage) => stage.index === editedStage.index
    )
    const nextStage = markEditedFields(
      previousStage as unknown as Record<string, unknown> | undefined,
      editedStage as unknown as Record<string, unknown>
    ) as unknown as AdminReactOverviewStage

    setOverview((current) => {
      if (!current) return current

      const currentStages = current.stages || []
      const exists = currentStages.some((stage) => stage.index === nextStage.index)
      const nextStages = exists
        ? currentStages.map((stage) =>
            stage.index === nextStage.index
              ? (preservePhysicalStageFields(
                  stage as unknown as Record<string, unknown>,
                  nextStage as unknown as Record<string, unknown>
                ) as typeof stage)
              : stage
          )
        : [...currentStages, nextStage]

      const familyCounts = nextStages.reduce<Record<string, number>>((acc, stage) => {
        const family = stage.type || 'motion_challenge'
        acc[family] = (acc[family] || 0) + 1
        return acc
      }, {})

      return {
        ...current,
        stages: nextStages,
        counts: current.counts
          ? {
              ...current.counts,
              stages: nextStages.length,
              family_counts: familyCounts,
            }
          : current.counts,
      }
    })

    if (options.select !== false) {
      setSelectedStage(nextStage)
    }

    if (options.notice !== false) {
      setLocalNotice(options.notice || 'Vista local actualizada. Pulsa Guardar para persistir.')
    }
  }

  function applyMissionTemplate(templateId: MissionTemplateId) {
    if (!overview) return

    const template = getMissionTemplateById(templateId)
    // La plantilla trae nodos con ids nuevos: si ya hay gente con progreso, al
    // guardar dejaría de tener sentido el punto en que iban.
    const conProgreso = playersPastIndex(profiles, 0)
    const shouldReplace =
      stages.length === 0 ||
      window.confirm(
        `Reemplazar la ruta local actual por la plantilla "${template.title}"? Guarda después para persistir.` +
          (conProgreso.length > 0
            ? `\n\nOjo: ${conProgreso.length} jugador(es) ya han avanzado en la ruta actual; al guardar la plantilla perderán su punto.`
            : '')
      )

    if (!shouldReplace) return

    const mapCenter =
      overview?.config?.map_center || config?.map_center || ([40.4168, -3.7038] as [number, number])

    const centerLat = Number(mapCenter[0] || 40.4168)
    const centerLon = Number(mapCenter[1] || -3.7038)
    let lastPhysicalItem: { id: string; label: string } | null = null

    const nextStages = template.stages.map((item, index) => {
      const patch = getDefaultAdminStagePatchForGame(item.gameId)
      const lat = centerLat + item.offsetLat
      const lon = centerLon + item.offsetLon
      const physicalFields = item.physicalKind
        ? buildTemplatePhysicalFields(item.physicalKind, item.itemLabel || item.title)
        : {}

      if (item.physicalKind) {
        const record = physicalFields as { physical_item_id?: string; physical_item_label?: string }
        lastPhysicalItem = {
          id: record.physical_item_id || slugifyMissionItemId(item.itemLabel || item.title),
          label: record.physical_item_label || item.itemLabel || item.title,
        }
      }

      const requirementConfig =
        item.requiresPreviousItem && lastPhysicalItem
          ? {
              required_item_id: lastPhysicalItem.id,
              required_item_label: lastPhysicalItem.label,
              required_item_quantity: 1,
              required_item_consume: false,
            }
          : {}

      return {
        id: `local-template-${Date.now()}-${index}`,
        index,
        title: item.title,
        type: patch.type,
        label: patch.label,
        icon: patch.icon,
        lat,
        lon,
        radius: item.radius || 50,
        entry_mode: 'gps',
        require_proximity: true,
        has_hint: false,
        has_manual_fallback: false,
        content: item.content || patch.content,
        objective: patch.objective,
        config: {
          ...patch.config,
          ...requirementConfig,
        },
        config_summary: Array.from(
          new Set([...patch.config_summary, ...Object.keys(requirementConfig)])
        ),
        messages: patch.messages,
        ...physicalFields,
      } as EditableAdminStage
    })

    const familyCounts = nextStages.reduce<Record<string, number>>((acc, stage) => {
      const family = stage.type || 'motion_challenge'
      acc[family] = (acc[family] || 0) + 1
      return acc
    }, {})

    setOverview((current) =>
      current
        ? {
            ...current,
            stages: nextStages,
            counts: current.counts
              ? {
                  ...current.counts,
                  stages: nextStages.length,
                  family_counts: familyCounts,
                }
              : current.counts,
          }
        : current
    )

    setSelectedStage(nextStages[0] || null)
    setCmsPanel('none')
    markStagesEdited()
    setLocalNotice(
      `Plantilla "${template.title}" creada en local. Revisa los nodos y pulsa Guardar.`
    )
  }

  // 05/12: `conTipo` = el tipo elegido en la ventanita: el nodo nace ya con él. Sin sitio, en el centro de la ruta.
  function createLocalNodeAt(
    lat: number | undefined,
    lon: number | undefined,
    conTipo: (stage: EditableAdminStage) => EditableAdminStage
  ) {
    const mapCenter =
      overview?.config?.map_center || config?.map_center || ([40.4168, -3.7038] as [number, number])

    const mappedStagesForCenter = stages.filter(
      (stage) => typeof stage.lat === 'number' && typeof stage.lon === 'number'
    )

    const routeCenter: [number, number] =
      mappedStagesForCenter.length > 0
        ? [
            mappedStagesForCenter.reduce((sum, stage) => sum + Number(stage.lat), 0) /
              mappedStagesForCenter.length,
            mappedStagesForCenter.reduce((sum, stage) => sum + Number(stage.lon), 0) /
              mappedStagesForCenter.length,
          ]
        : mapCenter

    const nextIndex = stages.length
    const nextLat = typeof lat === 'number' ? lat : routeCenter[0]
    const nextLon = typeof lon === 'number' ? lon : routeCenter[1]
    const defaultGamePatch = getDefaultAdminStagePatchForGame('shake_charge')

    const nuevo: EditableAdminStage = {
      id: `local-${Date.now()}`,
      index: nextIndex,
      title: `Nuevo nodo ${nextIndex + 1}`,
      type: defaultGamePatch.type,
      label: defaultGamePatch.label,
      lat: nextLat,
      lon: nextLon,
      radius: 50,
      entry_mode: 'free',
      require_proximity: false,
      has_hint: false,
      has_manual_fallback: false,
      content: defaultGamePatch.content,
      objective: defaultGamePatch.objective,
      config: defaultGamePatch.config,
      config_summary: defaultGamePatch.config_summary,
      messages: defaultGamePatch.messages,
    }
    const nextStage = conTipo(nuevo)

    setCmsPanel('none')
    markStagesEdited()
    syncLocalStage(nextStage)
    setSelectedStage(nextStage)
    setLocalNotice(
      typeof lat === 'number' && typeof lon === 'number'
        ? 'Nodo creado. Complétalo y guarda cuando esté listo.'
        : 'Nodo creado en el centro de la ruta. Arrástralo a su sitio antes de guardar.'
    )
  }

  function createLocalNodesWithItems(itemsToCreate: Array<{ id: string; label: string }>) {
    if (!itemsToCreate.length) return

    const mapCenter =
      overview?.config?.map_center || config?.map_center || ([40.4168, -3.7038] as [number, number])

    const mappedStagesForCenter = stages.filter(
      (stage) => typeof stage.lat === 'number' && typeof stage.lon === 'number'
    )

    const routeCenter: [number, number] =
      mappedStagesForCenter.length > 0
        ? [
            mappedStagesForCenter.reduce((sum, stage) => sum + Number(stage.lat), 0) /
              mappedStagesForCenter.length,
            mappedStagesForCenter.reduce((sum, stage) => sum + Number(stage.lon), 0) /
              mappedStagesForCenter.length,
          ]
        : mapCenter

    const defaultGamePatch = getDefaultAdminStagePatchForGame('shake_charge')

    itemsToCreate.forEach((item, idx) => {
      const offset = (idx - (itemsToCreate.length - 1) / 2) * 0.00035
      const nextIndex = stages.length + idx

      const nextStage: EditableAdminStage = {
        id: `local-${Date.now()}-${idx}`,
        index: nextIndex,
        title: item.label,
        type: defaultGamePatch.type,
        label: 'Objeto Coleccionable',
        lat: routeCenter[0] + offset,
        lon: routeCenter[1] + offset,
        radius: 35,
        entry_mode: 'free',
        require_proximity: false,
        has_hint: false,
        has_manual_fallback: false,
        physical_node_kind: 'collectible',
        physical_item_id: item.id,
        physical_item_label: item.label,
        content: '',
        objective: `Objeto: ${item.label}`,
        config: {
          ...defaultGamePatch.config,
          is_map_collectible: true,
          reward_item_id: item.id,
          reward_item_label: item.label,
        },
        config_summary: [`Coleccionable: ${item.label}`],
        messages: defaultGamePatch.messages,
      }

      syncLocalStage(nextStage, { select: false, notice: false })
    })

    setCmsPanel('none')
    setSelectedStage(null)
    markStagesEdited()
    setLocalNotice(
      itemsToCreate.length === 1
        ? `Chincheta colocada en el mapa para "${itemsToCreate[0].label}". Arrástrala a su posición final.`
        : `Se han colocado ${itemsToCreate.length} chinchetas en el mapa. Arrástralas a sus posiciones finales.`
    )
  }

  // Arrastrar el pin o moldear un tramo desde el mapa cambia SOLO lat/lon o
  // route_*, y se aplica sobre el nodo tal y como está ahora en la vista (no
  // sobre la copia que tenía el mapa): antes se devolvía el nodo entero del mapa
  // y podía pisar lo que se acababa de escribir en el cajón de edición (A6).
  function moveLocalStage(
    stageToMove: AdminReactOverviewStage,
    lat: number,
    lon: number,
    options: { select?: boolean } = {}
  ) {
    suppressStageSelectUntilRef.current = Date.now() + 700
    patchLocalStage(stageToMove, { lat, lon })
    if (options.select !== false) {
      setSelectedStage({ ...stageToMove, lat, lon })
    }
    setLocalNotice('Nodo movido en el mapa. Pulsa Guardar para persistir la nueva posición.')
  }

  function setLegViaLocal(targetStage: AdminReactOverviewStage, via: [number, number] | null) {
    suppressStageSelectUntilRef.current = Date.now() + 700
    patchLocalStage(targetStage, { route_via: via ? [via] : [] })
    setLocalNotice(
      via
        ? 'Camino moldeado. Pulsa Guardar para persistir la nueva ruta.'
        : 'Moldeado del camino eliminado. Pulsa Guardar para persistir.'
    )
  }

  function setLegTrackLocal(targetStage: AdminReactOverviewStage, track: Array<[number, number]>) {
    suppressStageSelectUntilRef.current = Date.now() + 700
    patchLocalStage(targetStage, { route_track: track })
    setLocalNotice('Trazado ajustado. Pulsa Guardar para persistirlo.')
  }

  function handleOverviewSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    loadOverview()
  }

  async function handleCambioClave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!cambioClave) return
    const actual = cambioClave.actual || claveActualCampo.trim()
    if (!actual) {
      setCambioClaveError('Escribe la contraseña actual.')
      return
    }
    setCambiandoClave(true)
    setCambioClaveError(null)
    try {
      const resultado = await changeAdminPassword(actual, claveNueva.trim(), claveRepetida.trim())
      if (!resultado.ok) {
        setCambioClaveError(motivoDelCambioDeClave(resultado.detalle))
        return
      }
      // Hecho: se entra ya con la nueva.
      setCambioClave(null)
      setClaveNueva('')
      setClaveRepetida('')
      setClaveActualCampo('')
      setPassword(claveNueva.trim())
      window.setTimeout(() => void loadOverview(claveNueva.trim()), 0)
    } catch (fallo) {
      setCambioClaveError(fallo instanceof Error ? fallo.message : 'No se pudo cambiar.')
    } finally {
      setCambiandoClave(false)
    }
  }

  if (!overviewReady) {
    return (
      <div className="admin-root">
        <style>{styles}</style>

        <section className="admin-login-minimal" aria-label="Admin login">
          <div className="admin-login-orb admin-login-orb-a" aria-hidden="true" />
          <div className="admin-login-orb admin-login-orb-b" aria-hidden="true" />

          <form
            onSubmit={(event) =>
              cambioClave ? void handleCambioClave(event) : handleOverviewSubmit(event)
            }
            className="admin-login-card admin-login-card-minimal"
          >
            <div className="admin-brand">SAGA ENGINE · ADMIN</div>

            <div className="admin-login-copy">
              <h1>Control de misión</h1>
              <p>{cambioClave ? 'Antes de entrar, cambia la contraseña' : 'Acceso protegido'}</p>
            </div>

            {cambioClave ? (
              <div className="admin-login-form">
                {!cambioClave.actual ? (
                  <>
                    <label>Contraseña actual</label>
                    <input
                      type="password"
                      value={claveActualCampo}
                      autoComplete="current-password"
                      onChange={(event) => setClaveActualCampo(event.target.value)}
                    />
                  </>
                ) : null}
                <label>Contraseña nueva (10 caracteres o más)</label>
                <input
                  type="password"
                  value={claveNueva}
                  autoComplete="new-password"
                  autoFocus
                  onChange={(event) => setClaveNueva(event.target.value)}
                />
                <label>Repite la nueva</label>
                <input
                  type="password"
                  value={claveRepetida}
                  autoComplete="new-password"
                  onChange={(event) => setClaveRepetida(event.target.value)}
                />
                <button type="submit" disabled={cambiandoClave}>
                  {cambiandoClave ? 'Cambiando…' : 'Cambiar y entrar'}
                </button>
              </div>
            ) : (
              <div className="admin-login-form">
                {/* Campo de usuario oculto: sin él, el iPhone y los gestores de contraseñas no ofrecen guardarla. */}
                <input
                  type="text"
                  name="username"
                  autoComplete="username"
                  defaultValue="admin"
                  tabIndex={-1}
                  aria-hidden="true"
                  style={{ position: 'absolute', opacity: 0, height: 0, width: 0, padding: 0, border: 0, pointerEvents: 'none' }}
                />
                <label htmlFor="admin-clave">Contraseña de admin</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="admin-clave"
                    name="password"
                    style={{ flex: 1, minWidth: 0 }}
                    type={mostrarClave ? 'text' : 'password'}
                    value={password}
                    placeholder="Contraseña"
                    autoComplete="current-password"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="go"
                    autoFocus
                    onChange={(event) => {
                      // Mientras se teclea, se baja el resto del panel (24/11: ya no al abrir la página).
                      precargarShell()
                      setPassword(event.target.value)
                    }}
                  />
                  <button
                    type="button"
                    style={{ padding: '0 16px', flex: '0 0 auto' }}
                    aria-pressed={mostrarClave}
                    aria-label={mostrarClave ? 'Ocultar la contraseña' : 'Mostrar la contraseña'}
                    onClick={() => setMostrarClave((v) => !v)}
                  >
                    {mostrarClave ? 'Ocultar' : 'Ver'}
                  </button>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={rememberSession}
                    onChange={(event) => setRememberSession(event.target.checked)}
                    style={{ height: 20, width: 20, padding: 0, flex: '0 0 auto' }}
                  />
                  Mantener la sesión (hasta 6 h sin usarla)
                </label>
                <button
                  type="submit"
                  disabled={overviewState === 'loading' || loginLockedSeconds > 0}
                >
                  {overviewState === 'loading'
                    ? 'Entrando…'
                    : loginLockedSeconds > 0
                      ? `Espera ${formatWait(loginLockedSeconds)}`
                      : 'Entrar'}
                </button>
              </div>
            )}

            {/* Sesión caducada o cerrada: se dice, y si había cambios sin guardar
                se avisa de que se recuperarán al entrar. */}
            {sessionNotice ? (
              <div className="admin-error" role="status">
                <strong>Sesión</strong>
                <span>{sessionNotice}</span>
              </div>
            ) : null}

            {cambioClave && cambioClaveError ? (
              <div className="admin-error">
                <strong>No se ha cambiado</strong>
                <span>{cambioClaveError}</span>
              </div>
            ) : null}

            {!cambioClave && overviewState === 'error' ? (
              <div className="admin-error" role="alert">
                <strong>No se ha podido entrar</strong>
                <span>{overviewError}</span>
              </div>
            ) : null}

            {state === 'error' ? (
              <div className="admin-error">
                <strong>No se pudo leer la configuración pública</strong>
                <span>
                  {/failed to|http \d{3}|networkerror|load failed/i.test(String(error))
                    ? 'El servidor no responde o se está reiniciando. Espera un minuto y recarga la página.'
                    : error}
                </span>
              </div>
            ) : null}

            <div className="admin-login-foot">
              <span>Sin entrar no se enseña ningún dato de la misión.</span>
              <div>
                <a href="/">Entrada de jugadores</a>
              </div>
            </div>
          </form>
        </section>
      </div>
    )
  }

  return (
    <>
      <style>{styles}</style>
      {sessionWarn ? (
        <div
          className="admin-error"
          role="status"
          style={{
            position: 'fixed',
            top: 8,
            left: 8,
            right: 8,
            zIndex: 9999,
            display: 'flex',
            gap: 12,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>
            {sessionWarn.tipo === 'tope'
              ? `La sesión llega a su límite de 12 h en ${Math.max(1, Math.ceil(sessionWarn.segundos / 60))} min. Guarda tu trabajo y vuelve a entrar.`
              : `Tu sesión caduca en ${Math.max(1, Math.ceil(sessionWarn.segundos / 60))} min por falta de uso.`}
          </span>
          {sessionWarn.tipo === 'inactividad' ? (
            <button type="button" onClick={() => void seguirConectado()}>
              Seguir conectado
            </button>
          ) : null}
        </div>
      ) : null}
      <Suspense
        fallback={
          <div className="admin-root" role="status" style={{ padding: 24 }}>
            Cargando el panel…
          </div>
        }
      >
      {modo === 'campo' ? (
        <PanelDeCampo
          profiles={profiles}
          stages={stages}
          profileProgress={Object.fromEntries(
            (profiles || []).map((profile) => [
              profile.id,
              { level: profile.level ?? 0, finished: Boolean(profile.finished) },
            ])
          )}
          profileActionState={profileActionState}
          profileActionError={profileActionError}
          localNotice={localNotice}
          onProfileAction={runPlayerProfileAction}
          onAjustarTiempo={runAjusteDeTiempo}
          onRevisarAviso={(id, aviso, como) => void revisarAviso(id, aviso, como)}
          missionDraft={missionDraft}
          ajustesSinGuardar={missionDirty}
          settingsSaveState={settingsSaveState}
          settingsSaveError={settingsSaveError}
          onUpdateMissionDraft={updateMissionDraft}
          onSaveSettings={saveMissionSettings}
          pestanaInicial={pestanaDeCampo}
          onAbrirEditor={(panel, seccion) => {
            setPedirNodoAlAbrir(false)
            setSeccionAjustesInicial(seccion)
            setCmsPanel(panel)
            setVolverACampo(panel !== 'none')
            fijarSinMapa(panel !== 'none')
            cambiarModo('editor')
          }}
          onAnadirNodo={() => {
            setPedirNodoAlAbrir(true)
            setCmsPanel('none')
            setVolverACampo(false)
            fijarSinMapa(false)
            cambiarModo('editor')
          }}
          onLogout={() => void handleLogout()}
        />
      ) : (
      <AdminMissionControlShell
        seccionAjustesInicial={seccionAjustesInicial}
        sinMapa={volverACampo}
        onAbrirNodoEnEditor={(stage) => {
          setCmsPanel('none')
          setVolverACampo(false)
          fijarSinMapa(false)
          selectLocalStage(stage)
        }}
        onAbrirCampo={() => {
          setVolverACampo(false)
          fijarSinMapa(false)
          setPestanaDeCampo('mapa')
          setCmsPanel('none')
          setSelectedStage(null)
          cambiarModo('campo')
        }}
        title={title}
        subtitle={subtitle}
        profiles={profiles}
        stages={stages}
        familyCounts={familyCounts}
        selectedStage={selectedStage}
        cmsPanel={cmsPanel}
        localNotice={localNotice}
        saveState={saveState}
        saveError={saveError}
        hasUnsavedWork={hasUnsavedWork}
        saveConflict={saveConflict}
        onReloadMission={reloadMissionAfterConflict}
        onDismissConflict={() => setSaveConflict(false)}
        onDownloadLocalChanges={downloadLocalChanges}
        onLogout={() => void handleLogout()}
        missionLaunchAt={String(
          (config as unknown as Record<string, unknown> | null)?.mission_launch_at || ''
        )}
        playerDrafts={playerDrafts}
        playerSaveState={playerSaveState}
        playerSaveError={playerSaveError}
        profileProgress={Object.fromEntries(
          (profiles || []).map((profile) => [
            profile.id,
            {
              level: profile.level ?? 0,
              finished: Boolean(profile.finished),
            },
          ])
        )}
        profileActionState={profileActionState}
        profileActionError={profileActionError}
        onProfileAction={runPlayerProfileAction}
        onAjustarTiempo={runAjusteDeTiempo}
        missionDraft={missionDraft}
        settingsSaveState={settingsSaveState}
        settingsSaveError={settingsSaveError}
        onRefresh={() => void refreshOverview()}
        onSelectStage={selectLocalStage}
        pedirNodoAlAbrir={pedirNodoAlAbrir}
        onCreateNodeAt={createLocalNodeAt}
        onMoveStage={moveLocalStage}
        onSetLegVia={setLegViaLocal}
        onSetLegTrack={setLegTrackLocal}
        onApplyStage={syncLocalStage}
        onDeleteStage={deleteLocalStage}
        onReorderStage={reorderLocalStage}
        onSaveStages={saveLocalStages}
        onSetCmsPanel={fijarPanelDelEditor}
        onUpdatePlayer={updatePlayerDraft}
        onDeletePlayer={deletePlayerDraft}
        onAddPlayer={addPlayerDraft}
        onSavePlayers={savePlayerProfiles}
        onUpdateMissionDraft={updateMissionDraft}
        onSaveSettings={saveMissionSettings}
        missionPassEnabled={overview?.config?.mission_pass_enabled ?? false}
        onApplyMissionTemplate={applyMissionTemplate}
        onCreateNodesWithItems={createLocalNodesWithItems}
      />
      )}
      </Suspense>
    </>
  )
}
