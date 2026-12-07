import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import BarraDeNodos from './BarraDeNodos'
import AvisoNodosCercanos from './AvisoNodosCercanos'
import { metrosEntre } from '../lib/nodosCercanos'
import { MOTIVO_CONGELADA, textoCongelada, useCongelada } from '../lib/congelacion'
import '../styles/congelar.css'
import { ETIQUETA_FAMILIA, IconoAdmin } from './IconosAdmin'
import { instalarVistaTrasTeclado, reponerTrasTeclado } from '../../player/utils/vistaTrasTeclado'
import type {
  AdminProfileAction,
  AdminReactOverviewProfile,
  AdminReactOverviewStage,
} from '../lib/adminApi'
import { displayFamilyCards } from '../lib/displayFamilies'
import { validateStagesBeforeSave } from '../lib/adminSaveChecks'
import { describeAdminError } from '../lib/adminErrors'
import { fetchMissionBackup } from '../lib/adminApi'
import AdminModal from './AdminModal'
import HojaDeConfirmacion from './HojaDeConfirmacion'
import type { MissionTemplateId } from '../lib/gameCatalog'
import type { PlayerDraft } from '../lib/playerDrafts'
import type { EditableAdminStage } from '../lib/familyConfigs'
import { TIPOS_DE_NODO_NUEVO, confirmarNodoPorCrear, type NodoPorCrear } from '../lib/nodoPorCrear'
import { useI18n } from '../../i18n/useI18n'
import { usePocosDatos } from '../lib/pocosDatos'
import { TEXTO_POCOS_DATOS } from '../lib/textosDeAjustes'
import '../styles/admin-modern-shell.css'
// Después del anterior, a propósito: la piel de la ronda 5 (barras opacas,
// menú agrupado, barra de nodos y navegación del móvil) manda sobre él.
import '../styles/admin-r5.css'
import '../styles/admin-r7.css'
import '../styles/admin-r7-editor.css'
import '../styles/admin-r7-paneles.css'
import '../styles/admin-r8-ficha.css'
import '../styles/admin-pulido.css'
import '../styles/admin-editor-campo.css'

import type { ExtraDeAccion, ExtraDeAjuste } from './FichaDeCampo'

/**
 * 21/11: imprimir QR necesita `react-dom/server` (69 KB, 22 KB gz) y antes entraba con el panel. Ahora es su propio
 * paquete: se pide en cuanto se evalúa este módulo (sin esperar a nadie) y al pulsar ya está, así `window.open`
 * sigue dentro del clic y el bloqueador de ventanas de Safari no la corta. Si aún no llegó, se espera a él.
 */
let impresion: typeof import('../utils/printQrs') | null = null
const cargarImpresion = () => import('../utils/printQrs').then((m) => (impresion = m))
const imprimirQrs = (stages: Parameters<typeof import('../utils/printQrs').printAllQrs>[0]) => {
  if (impresion) impresion.printAllQrs(stages)
  else void cargarImpresion().then((m) => m.printAllQrs(stages))
}

// 13/11: los paneles más pesados que sólo se abren a demanda se bajan al abrirlos, no al entrar al panel.
// 03/12: también el mapa (Leaflet, ~150 KB), el editor de nodos (con todos los editores de minijuegos y los QR) y el
// resto de paneles: el editor del PC bajaba 1 MB de JS antes de ser usable. Primero se pinta la barra y el menú; el mapa
// llega detrás, y lo demás se baja sin prisa cuando el navegador está libre (`precargarPartes`), para que una vez
// abierto el panel todo siga funcionando sin red (y el service worker, si lo hay, lo guarde).
const partes = {
  mapa: () => import('../AdminMissionMap'),
  nodo: () => import('./NodeDetailDrawer'),
  tipoDeNodo: () => import('./NodePhysicalTypePanel'),
  jugadores: () => import('./PlayersPanel'),
  objetos: () => import('./ObjectsPanel'),
  plantillas: () => import('./MissionBuilderPanel'),
  juegos: () => import('./FamiliesPanel'),
  actividad: () => import('./ActivityPanel'),
  registro: () => import('./MatchLogPanel'),
  ajustes: () => import('./SettingsPanel'),
  banco: () => import('./SimulationBenchPanel'),
  desbloqueables: () => import('./vestuario/DesbloqueablesPanel'),
  tiempos: () => import('./vestuario/TiemposPanel'),
  verificar: () => import('./vestuario/VerificarGanadorPanel'),
  historia: () => import('./HistoriaPanel'),
  exportar: () => import('./ExportarPartidaPanel'),
  avisos: () => import('./AvisosPanel'),
  listos: () => import('./ListosParaSalirPanel'),
  novedades: () => import('./ReleaseNotesModal'),
}
const AdminMissionMap = lazy(partes.mapa)
const NodeDetailDrawer = lazy(partes.nodo)
const NodePhysicalTypePanel = lazy(partes.tipoDeNodo)
const PlayersPanel = lazy(partes.jugadores)
const ObjectsPanel = lazy(partes.objetos)
const MissionBuilderPanel = lazy(partes.plantillas)
const FamiliesPanel = lazy(partes.juegos)
const ActivityPanel = lazy(partes.actividad)
const MatchLogPanel = lazy(partes.registro)
const SettingsPanel = lazy(partes.ajustes)
const SimulationBenchPanel = lazy(partes.banco)
const DesbloqueablesPanel = lazy(partes.desbloqueables)
const TiemposPanel = lazy(partes.tiempos)
const VerificarGanadorPanel = lazy(partes.verificar)
const HistoriaPanel = lazy(partes.historia)
const ExportarPartidaPanel = lazy(partes.exportar)
const AvisosPanel = lazy(partes.avisos)
const ListosParaSalirPanel = lazy(partes.listos)
const ReleaseNotesModal = lazy(partes.novedades)

/**
 * Todo lo perezoso, de uno en uno y con el navegador libre. Empieza 5 s después de que llegue el mapa: antes se comía el
 * ancho de banda del propio mapa y de sus teselas (con 3G el mapa salía más tarde que sin trocear).
 */
let partesPrecargadas = false
function precargarPartes(sinMapa = false) {
  if (partesPrecargadas) return
  partesPrecargadas = true
  const { mapa: partesDelMapa, ...partesSinMapa } = partes
  const cola: Array<() => Promise<unknown>> = [...Object.values(sinMapa ? partesSinMapa : { partesDelMapa, ...partesSinMapa }), cargarImpresion]
  const enReposo = (fn: () => void) =>
    typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 300)
  const siguiente = () => {
    const parte = cola.shift()
    if (!parte) return
    // Un fallo (sin red) no para la cola: esa parte se volverá a pedir al abrirla.
    void parte()
      .catch(() => undefined)
      .then(() => enReposo(siguiente))
  }
  // 7/12: en una visita sin mapa no se baja Leaflet y lo demás empieza antes (no hay mapa que dejar pintar primero).
  if (sinMapa) {
    setTimeout(() => enReposo(siguiente), 1500)
    return
  }
  void partes
    .mapa()
    .catch(() => undefined)
    .then(() => setTimeout(() => enReposo(siguiente), 5000))
}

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
type StandardSaveState = 'idle' | 'saving' | 'saved' | 'error'
type MissionSaveState = StandardSaveState | 'dirty'

type AdminMissionControlShellProps = {
  title: string
  subtitle: string
  profiles: AdminReactOverviewProfile[]
  stages: AdminReactOverviewStage[]
  familyCounts: Record<string, number>
  selectedStage: AdminReactOverviewStage | null
  cmsPanel: CmsPanel
  localNotice: string | null
  saveState: MissionSaveState
  saveError: string | null
  /** Hay algo sin guardar: nodos, jugadores o ajustes. */
  hasUnsavedWork: boolean
  /** Otra pestaña o persona guardó antes: el servidor rechazó el guardado (409). */
  saveConflict: boolean
  onReloadMission: () => void
  onDismissConflict: () => void
  onDownloadLocalChanges: () => void
  onLogout: () => void
  /** Fecha de salida guardada (vacía = sin fecha: el Registro de partida está apagado). */
  missionLaunchAt: string
  playerDrafts: PlayerDraft[]
  playerSaveState: StandardSaveState
  playerSaveError: string | null
  profileProgress: Record<string, { level: number | null; finished: boolean }>
  profileActionState: Record<string, string>
  profileActionError: Record<string, string>
  missionDraft: Record<string, string>
  settingsSaveState: StandardSaveState
  settingsSaveError: string | null
  onRefresh: () => void
  onSelectStage: (stage: AdminReactOverviewStage | null) => void
  /** 8/12: «Historia y textos» abre un nodo en el editor completo (sale de la visita del campo). */
  onAbrirNodoEnEditor?: (stage: AdminReactOverviewStage) => void
  onCreateNode: () => void
  onCreateNodeAt: (
    lat: number,
    lon: number,
    conTipo?: (stage: EditableAdminStage) => EditableAdminStage
  ) => void
  onInsertNodeAt?: (lat: number, lon: number, index: number) => void
  onMoveStage: (stage: AdminReactOverviewStage, lat: number, lon: number) => void
  onSetLegVia?: (stage: AdminReactOverviewStage, via: [number, number] | null) => void
  onSetLegTrack?: (stage: AdminReactOverviewStage, track: Array<[number, number]>) => void
  onApplyStage: (stage: AdminReactOverviewStage) => void
  onDeleteStage: (stage: AdminReactOverviewStage) => void
  onReorderStage: (stage: AdminReactOverviewStage, direction: 'up' | 'down') => void
  onSaveStages: () => void
  onSetCmsPanel: (panel: CmsPanel) => void
  onUpdatePlayer: (index: number, key: keyof PlayerDraft, value: string) => void
  onDeletePlayer: (index: number) => void
  onAddPlayer: () => void
  onSavePlayers: () => void
  onProfileAction: (profileId: string, action: AdminProfileAction, extra?: ExtraDeAccion) => void
  onAjustarTiempo: (profileId: string, segundos: number, motivo: string, extra?: ExtraDeAjuste) => void
  onUpdateMissionDraft: (key: string, value: string) => void
  onSaveSettings: () => void
  missionPassEnabled: boolean
  onApplyMissionTemplate: (templateId: MissionTemplateId) => void
  onCreateNodesWithItems?: (items: Array<{ id: string; label: string }>) => void
  /** 24/11: vuelve al panel de campo (mapa, jugadores y avisos del día de partida). */
  onAbrirCampo?: () => void
  /** 7/12: visita desde «Más» del campo: sin el mapa de edición (no se baja ni se monta). */
  sinMapa?: boolean
  /** Sección de Ajustes con la que llega desde «Más» del panel de campo (Historia y textos → identidad). */
  seccionAjustesInicial?: string
}

/** Una entrada del menú del admin: abre un panel o hace algo. */
type EntradaMenu = {
  id: string
  icono: string
  etiqueta: string
  panel?: CmsPanel
  accion?: () => void
  /** Sólo en el menú del móvil: en escritorio ya está en la barra de arriba. */
  soloMovil?: boolean
  activa?: boolean
  ocupada?: boolean
  titulo?: string
  /** En la hoja del móvil va separada del resto, al final (cerrar sesión: que no se pulse por error). */
  aparte?: boolean
  /** Una línea debajo del nombre: para qué sirve (25/11, menú por temas). */
  detalle?: string
  /** Sección de Ajustes a la que lleva (Historia y textos y Ajustes abren el mismo panel por sitios distintos). */
  seccion?: string
}

type GrupoMenu = {
  id: 'directo' | 'ruta' | 'juegos' | 'tienda' | 'historia' | 'ajustes'
  titulo: string
  /** Nombre corto para la barra de abajo del móvil. */
  corto?: string
  icono: string
  entradas: EntradaMenu[]
}

export type RouteMetrics = {
  distanceKm: number
  trailKm: number
  elevationM: number
  durationMin: number
  mappedCount: number
  routeCoords: [number, number][]
  /** true cuando la distancia viene del router (camino real), no de la recta */
  measured?: boolean
}

function selectedStageKey(stage: AdminReactOverviewStage | null) {
  if (!stage) return ''
  return String(stage.id ?? stage.index)
}

function getUiBoolean(stage: AdminReactOverviewStage | null, key: string) {
  if (!stage) return false
  return Boolean((stage as unknown as Record<string, unknown>)[key])
}

export default function AdminMissionControlShell({
  title,
  subtitle,
  profiles,
  stages,
  familyCounts,
  selectedStage,
  cmsPanel,
  localNotice,
  saveState,
  saveError,
  hasUnsavedWork,
  saveConflict,
  onReloadMission,
  onDismissConflict,
  onDownloadLocalChanges,
  onLogout,
  missionLaunchAt,
  playerDrafts,
  playerSaveState,
  playerSaveError,
  profileProgress,
  profileActionState,
  profileActionError,
  missionDraft,
  settingsSaveState,
  settingsSaveError,
  onRefresh,
  onSelectStage,
  onAbrirNodoEnEditor,
  onCreateNode,
  onCreateNodeAt,
  onInsertNodeAt,
  onMoveStage,
  onSetLegVia,
  onSetLegTrack,
  onApplyStage,
  onDeleteStage,
  onReorderStage,
  onSaveStages,
  onSetCmsPanel,
  onUpdatePlayer,
  onDeletePlayer,
  onAddPlayer,
  onSavePlayers,
  onProfileAction,
  onAjustarTiempo,
  onUpdateMissionDraft,
  onSaveSettings,
  missionPassEnabled,
  onApplyMissionTemplate,
  onCreateNodesWithItems,
  onAbrirCampo,
  sinMapa = false,
  seccionAjustesInicial,
}: AdminMissionControlShellProps) {
  const { t } = useI18n()
  const [typeChooserStageKey, setTypeChooserStageKey] = useState<string | null>(null)
  const [showHeatmap, setShowHeatmap] = useState(false)
  const [freeShape, setFreeShape] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const [showReleaseNotes, setShowReleaseNotes] = useState(false)
  /** Grupo del menú abierto en la barra de abajo del móvil (null = cerrado). */
  const [grupoMovil, setGrupoMovil] = useState<GrupoMenu['id'] | null>(null)
  /** Por dónde se abrió Ajustes: «identidad» desde Historia y textos, «inicio» desde Ajustes. */
  const [seccionAjustes, setSeccionAjustes] = useState(seccionAjustesInicial || 'inicio')
  // 24/11: «Pocos datos» en este móvil (sin satélite ni fotos, sondeo cada 45 s). Ver lib/pocosDatos.ts.
  const [pocosDatos, fijarPocosDatos] = usePocosDatos()

  // iPhone: al cerrar el teclado la pantalla se quedaba subida (mismo arreglo que el jugador).
  useEffect(() => instalarVistaTrasTeclado(), [])
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false)
  const [saveValidationWarning, setSaveValidationWarning] = useState<string | null>(null)
  const [conflictCopyDownloaded, setConflictCopyDownloaded] = useState(false)

  // Una acción que sí necesita el mapa (añadir nodo, rastros, trazado) lo monta aunque sea una visita.
  const [mapaPedido, setMapaPedido] = useState(false)
  useEffect(() => precargarPartes(sinMapa), [sinMapa])
  // 04/12: misión congelada: franja a la vista y los botones de editar desactivados con el motivo.
  const congelada = useCongelada()

  // Al cerrar o recargar la pestaña con algo sin guardar, el navegador pregunta.
  // Antes solo miraba los NODOS (`saveState === 'dirty'`), y como el cajón de
  // edición nunca marcaba 'dirty', casi nunca saltaba; y no miraba jugadores ni
  // ajustes.
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedWork) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [hasUnsavedWork])

  // El aviso de conflicto empieza sin copia descargada cada vez que aparece.
  useEffect(() => {
    if (!saveConflict) setConflictCopyDownloaded(false)
  }, [saveConflict])

  const handleRefreshClick = () => {
    if (hasUnsavedWork) {
      setShowUnsavedDialog(true)
    } else {
      onRefresh()
    }
  }
  const [pendingCreateLocation, setPendingCreateLocation] = useState<NodoPorCrear | null>(null)
  const [pendingPinQueue, setPendingPinQueue] = useState<
    Array<{ label: string; item: { id: string; label: string } }>
  >([])
  const [activePinIndex, setActivePinIndex] = useState(0)

  const liveSelectedStage = selectedStage
    ? stages.find((stage) => selectedStageKey(stage) === selectedStageKey(selectedStage)) ||
      stages.find((stage) => stage.index === selectedStage.index) ||
      selectedStage
    : null

  const selectedIndex = liveSelectedStage
    ? stages.findIndex((stage) => stage.index === liveSelectedStage.index)
    : -1

  const selectedKey = selectedStageKey(liveSelectedStage)

  const hasTypeAssigned = Boolean(
    liveSelectedStage &&
    (getUiBoolean(liveSelectedStage, '_type_choice_done') ||
      Boolean((liveSelectedStage as any).physical_node_kind) ||
      (liveSelectedStage as any).game_type ||
      (liveSelectedStage as any).config?.reward_item_id)
  )

  const shouldShowTypeChooser = Boolean(
    liveSelectedStage &&
    (typeChooserStageKey === selectedKey ||
      (typeof liveSelectedStage.id === 'string' &&
        liveSelectedStage.id.startsWith('local-') &&
        !hasTypeAssigned))
  )

  useEffect(() => {
    if (!liveSelectedStage) {
      setTypeChooserStageKey(null)
      return
    }

    if (
      typeof liveSelectedStage.id === 'string' &&
      liveSelectedStage.id.startsWith('local-') &&
      !hasTypeAssigned
    ) {
      setTypeChooserStageKey(selectedStageKey(liveSelectedStage))
    }
  }, [selectedKey, hasTypeAssigned])

  function handleCreateNodesWithItemsBatch(items: Array<{ id: string; label: string }>) {
    if (!onCreateNodesWithItems || !items.length) return

    setPendingPinQueue(items.map((item) => ({ label: item.label, item })))
    setActivePinIndex(0)

    // Place ONLY the 1st pin on the map
    onCreateNodesWithItems([items[0]])
  }

  function handleConfirmCurrentPin() {
    if (activePinIndex < pendingPinQueue.length - 1) {
      const nextIdx = activePinIndex + 1
      setActivePinIndex(nextIdx)
      const nextItem = (pendingPinQueue[nextIdx] as any)?.item

      if (nextItem && onCreateNodesWithItems) {
        onCreateNodesWithItems([nextItem])
      }
    } else {
      setPendingPinQueue([])
      setActivePinIndex(0)
      onSelectStage(null)
    }
  }

  const mappedCount = stages.filter(
    (stage) => typeof stage.lat === 'number' && typeof stage.lon === 'number'
  ).length

  const liveGeodesicDistanceKm = useMemo(() => {
    const ordered = [...stages]
      .filter(
        (stage): stage is AdminReactOverviewStage & { lat: number; lon: number } =>
          typeof stage.lat === 'number' && typeof stage.lon === 'number'
      )
      .sort((a, b) => a.index - b.index)

    if (ordered.length < 2) return 0

    let totalMeters = 0
    for (let i = 0; i < ordered.length - 1; i += 1) {
      totalMeters += metrosEntre(ordered[i], ordered[i + 1])
    }
    return totalMeters / 1000
  }, [stages])

  const [metrics, setMetrics] = useState<RouteMetrics>({
    distanceKm: 0,
    trailKm: 0,
    elevationM: 0,
    durationMin: 0,
    mappedCount: 0,
    routeCoords: [],
  })
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([])
  const [playCounter, setPlayCounter] = useState(0)
  const localStageCount = stages.length

  // La distancia mostrada es la del router (distancia real por camino) cuando
  // está disponible. Si no lo está, se muestra la distancia en línea recta tal
  // cual y se avisa en la barra: antes se enseñaba la recta multiplicada por
  // 1,32 (un número inventado) y quedaba congelada sin que se notase.
  // Distancia del trazado real (route_track). Se calcula AQUÍ, directamente de
  // los datos, sin depender de que el mapa avise: antes la barra dependía de
  // un efecto del mapa y si ese aviso no llegaba se quedaba en la recta.
  const gpxDistanceKm = useMemo(() => {
    const ordered = [...stages].sort((a, b) => a.index - b.index)
    if (ordered.length < 2) return null

    let total = 0
    for (let i = 1; i < ordered.length; i++) {
      const raw = (ordered[i] as unknown as Record<string, unknown>).route_track
      if (!Array.isArray(raw) || raw.length < 2) return null

      for (let k = 0; k < raw.length - 1; k++) {
        const a = raw[k] as [number, number]
        const b = raw[k + 1] as [number, number]
        if (!Array.isArray(a) || !Array.isArray(b)) return null
        total += metrosEntre({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }) / 1000
      }
    }

    return total > 0 ? total : null
  }, [stages])

  const reportedKm =
    gpxDistanceKm !== null
      ? gpxDistanceKm
      : Number.isFinite(metrics.trailKm) && metrics.trailKm > 0
        ? metrics.trailKm
        : Number.isFinite(metrics.distanceKm) && metrics.distanceKm > 0
          ? metrics.distanceKm
          : null

  // Se muestra siempre el último valor reportado por el mapa (incluye los
  // caminos moldeados, por eso cambia en vivo al arrastrar una línea) y la
  // etiqueta dice si es la distancia real por camino o la línea recta.
  const displayDistanceKm = reportedKm ?? liveGeodesicDistanceKm ?? 0
  const distanceIsMeasured =
    gpxDistanceKm !== null || (reportedKm !== null && metrics.measured === true)

  const displayDurationMin =
    Number.isFinite(metrics.durationMin) && metrics.durationMin > 0
      ? metrics.durationMin
      : Math.round(displayDistanceKm * 15)

  const hasElevation = Number.isFinite(metrics.elevationM) && metrics.elevationM > 0
  const displayElevationM = hasElevation ? metrics.elevationM : null

  const handleRouteMetricsUpdate = (newMetrics: Partial<RouteMetrics>) => {
    setMetrics((prev) => {
      const updated = { ...prev, ...newMetrics }
      if (updated.routeCoords && updated.routeCoords.length > 0) {
        setRouteCoords(updated.routeCoords)
      }
      return updated
    })
  }

  function descargar(contenido: BlobPart, nombre: string, tipo: string) {
    const url = URL.createObjectURL(new Blob([contenido], { type: tipo }))
    const a = document.createElement('a')
    a.href = url
    a.download = nombre
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  function marcaDeTiempo() {
    const d = new Date()
    const p = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
  }

  /**
   * Copia de respaldo de la misión entera.
   *
   * Antes este botón bajaba sólo un GPX con el trazado, que no permite
   * recuperar nada: si se pierde la tarjeta del servidor se van con ella los
   * nodos, la configuración de cada juego, los textos, los jugadores y sus
   * fotos. Ahora baja un JSON con todo, y el GPX aparte para quien quiera abrir
   * la ruta en un GPS.
   */
  async function handleExportBackup() {
    if (exportando) return
    setExportando(true)
    setExportError(null)

    try {
      const copia = await fetchMissionBackup()

      if (copia.status !== 'ok') {
        throw new Error('El servidor no devolvió la copia.')
      }

      descargar(
        JSON.stringify(copia, null, 2),
        `saga-copia-${marcaDeTiempo()}.json`,
        'application/json'
      )

      // El GPX sale de la propia copia, así que los dos ficheros siempre
      // cuentan lo mismo.
      const puntos = Array.isArray(copia.route_track)
        ? (copia.route_track as Array<[number, number]>)
        : routeCoords

      if (puntos.length > 0) {
        let gpx = '<?xml version="1.0" encoding="UTF-8"?>\n'
        gpx +=
          '<gpx version="1.1" creator="SAGA Engine" xmlns="http://www.topografix.com/GPX/1/1">\n'
        gpx += '  <trk>\n    <name>Ruta SAGA</name>\n    <trkseg>\n'
        puntos.forEach(([lat, lon]) => {
          gpx += `      <trkpt lat="${lat}" lon="${lon}"></trkpt>\n`
        })
        gpx += '    </trkseg>\n  </trk>\n</gpx>'
        descargar(gpx, `saga-ruta-${marcaDeTiempo()}.gpx`, 'application/gpx+xml')
      }
    } catch (err) {
      setExportError(describeAdminError(err, 'cargar'))
    } finally {
      setExportando(false)
    }
  }

  const barraComandosRef = useRef<HTMLDivElement>(null)
  const [posicionHud, setPosicionHud] = useState<{
    top: number
    centro: number
    ancho: number
  } | null>(null)
  useEffect(() => {
    const barra = barraComandosRef.current
    if (!barra) return undefined
    const medir = () => {
      const caja = barra.getBoundingClientRect()
      if (caja.width === 0) return
      setPosicionHud({
        top: Math.round(caja.bottom + 8),
        centro: Math.round(caja.left + caja.width / 2),
        ancho: Math.round(caja.width),
      })
    }
    medir()
    const observador = new ResizeObserver(medir)
    observador.observe(barra)
    window.addEventListener('resize', medir)
    return () => {
      observador.disconnect()
      window.removeEventListener('resize', medir)
    }
  }, [])

  // La tira de familias va justo debajo de las cifras de la ruta, que cambian de alto (en el móvil, una o dos líneas).
  const hudRef = useRef<HTMLDivElement>(null)
  const [bajoHud, setBajoHud] = useState<{ top: number; centro: number } | null>(null)
  useEffect(() => {
    const hud = hudRef.current
    if (!hud) return undefined
    const medir = () => {
      const caja = hud.getBoundingClientRect()
      if (caja.width === 0) return
      setBajoHud({ top: Math.round(caja.bottom + 6), centro: Math.round(caja.left + caja.width / 2) })
    }
    medir()
    const observador = new ResizeObserver(medir)
    observador.observe(hud)
    window.addEventListener('resize', medir)
    return () => {
      observador.disconnect()
      window.removeEventListener('resize', medir)
    }
  }, [posicionHud])

  function togglePanel(panel: CmsPanel) {
    setGrupoMovil(null)
    if (cmsPanel === panel) reponerTrasTeclado()
    onSetCmsPanel(cmsPanel === panel ? 'none' : panel)
  }

  function cerrarPanel() {
    reponerTrasTeclado()
    onSetCmsPanel('none')
  }

  // Escape cierra el panel abierto, igual que «Cerrar». Si hay una ventana o la ficha de un jugador encima, cierra primero
  // esa; y dentro de un campo de texto no hace nada (Escape ahí es «deshacer», no «salir»).
  const cerrarPanelRef = useRef(cerrarPanel)
  cerrarPanelRef.current = cerrarPanel
  useEffect(() => {
    if (cmsPanel === 'none') return undefined
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return
      if (document.querySelector('[aria-modal="true"], .r7-ficha')) return
      cerrarPanelRef.current()
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [cmsPanel])

  function normalizeCreatePopoverPoint(clientPoint?: { x: number; y: number }) {
    const width = typeof window !== 'undefined' ? window.innerWidth : 390
    const height = typeof window !== 'undefined' ? window.innerHeight : 760
    const rawX = clientPoint?.x ?? width / 2
    const rawY = clientPoint?.y ?? height / 2

    // 05/12: la ventanita mide ~300 px de alto con los tipos: sin sitio encima del punto, sale debajo.
    return {
      clientX: Math.min(Math.max(rawX, 118), Math.max(118, width - 118)),
      clientY: Math.min(Math.max(rawY, 12), Math.max(12, height - 12)),
    }
  }

  function requestCreateNodeAt(lat: number, lon: number, clientPoint?: { x: number; y: number }) {
    const point = normalizeCreatePopoverPoint(clientPoint)
    setPendingCreateLocation({ lat, lon, ...point, tipo: null })
    void partes.tipoDeNodo()
  }

  /** Cerrar el selector de tipo: un nodo nuevo que aún no tiene tipo se deja sin abrir (sigue en la edición local). */
  function cerrarSelectorDeTipo() {
    setTypeChooserStageKey(null)
    if (!hasTypeAssigned) onSelectStage(null)
  }

  function cancelPendingCreateNode() {
    setPendingCreateLocation(null)
  }

  // Sólo aquí se crea el nodo (ver lib/nodoPorCrear.ts): todo lo demás cierra la ventanita sin crear nada.
  function confirmPendingCreateNode() {
    confirmarNodoPorCrear(pendingCreateLocation, (lat, lon, tipo) => {
      void partes.tipoDeNodo().then(({ etapaConTipo }) =>
        onCreateNodeAt(lat, lon, (stage) => etapaConTipo(stage, tipo) as EditableAdminStage)
      )
    })
    setPendingCreateLocation(null)
  }

  // Escape cierra la ventanita de crear nodo (sin crear) y el selector de tipo.
  const hayVentanitaDeNodo = Boolean(pendingCreateLocation) || typeChooserStageKey !== null
  const cerrarVentanitaRef = useRef<() => void>(() => undefined)
  cerrarVentanitaRef.current = () => {
    if (pendingCreateLocation) cancelPendingCreateNode()
    else cerrarSelectorDeTipo()
  }
  useEffect(() => {
    if (!hayVentanitaDeNodo) return undefined
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      cerrarVentanitaRef.current()
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [hayVentanitaDeNodo])

  // Único camino a «Guardar»: la barra lateral, la de arriba, el botón del
  // móvil y el aviso de «cambios sin guardar» pasan todos por aquí. Antes solo
  // el botón lateral comprobaba la misión; los otros la mandaban sin mirar.
  function handleSaveStages() {
    if (congelada) {
      setSaveValidationWarning(MOTIVO_CONGELADA)
      window.setTimeout(() => setSaveValidationWarning(null), 12000)
      return
    }
    const warning = validateStagesBeforeSave(stages)
    if (warning) {
      setSaveValidationWarning(warning)
      window.setTimeout(() => setSaveValidationWarning(null), 12000)
      return
    }
    setSaveValidationWarning(null)
    onSaveStages()
  }

  // 23/11: cerrar sesión siempre pregunta (en el móvil estaba pegado a «Copia de respaldo» y cerraba al primer toque).
  const [confirmarSalida, setConfirmarSalida] = useState(false)

  function handleLogoutClick() {
    setConfirmarSalida(true)
  }

  // Lo que dice el botón de guardar. 'idle' es «recién cargado, nada que
  // guardar»; 'error' ya NO se disfraza de «✓ Guardado».
  const saveLabel =
    saveState === 'saving'
      ? '⏳ Guardando…'
      : saveState === 'dirty'
        ? '✏️ Sin guardar'
        : saveState === 'error'
          ? '⚠️ Error, reintentar'
          : saveState === 'saved'
            ? '✓ Guardado'
            : '✓ Sin cambios'

  // Un solo menú para el escritorio (barra lateral) y el móvil (barra de abajo).
  // Antes había tres sitios con botones repetidos —la barra lateral, la de
  // arriba y la del móvil— y en el móvil sólo cuatro de los once paneles.
  // 25/11 (propuesta A, elegida por el organizador): por temas, con los mismos grupos, nombres y orden que «Más» del panel de
  // campo (ver campo/MasDeCampo.tsx) y una línea debajo de cada entrada. Nada se quita: sólo se reagrupa y se renombra.
  const panelEntrada = (panel: CmsPanel, icono: string, etiqueta: string, detalle?: string): EntradaMenu => ({
    id: panel,
    panel,
    icono,
    etiqueta,
    detalle,
    activa: cmsPanel === panel,
  })
  const gruposMenu: GrupoMenu[] = [
    {
      id: 'directo',
      titulo: 'Partida en directo',
      // En la barra de abajo del móvil el título entero no cabe a 375 px.
      corto: 'Directo',
      icono: 'directo',
      entradas: [
        ...(onAbrirCampo
          ? [{ id: 'campo', icono: 'campo', etiqueta: 'Panel de campo', detalle: 'Mapa, jugadores y avisos en vivo', accion: onAbrirCampo, titulo: 'Mapa, jugadores y avisos de la partida' }]
          : []),
        panelEntrada('listos', 'listos', '¿Listo para salir?', 'Qué móvil está preparado, con su hora'),
        panelEntrada('players', 'jugadores', 'Altas y equipos', 'Altas, nombres, fotos y su ficha'),
        panelEntrada('desbloqueables', 'tienda', 'Objetos de los jugadores', 'Qué tiene cada jugador, qué se gana y cómo: dar, quitar y reglas'),
        panelEntrada('match-log', 'registro', 'Registro y avisos', 'Lo último que ha pasado, con su hora, y los avisos'),
        panelEntrada('tiempos', 'tiempos', 'Tiempos', 'Clasificación y tiempos por nodo'),
        panelEntrada('verificar', 'verificar', 'Verificar ganador', 'Todo lo que revisar antes de entregar el premio'),
        panelEntrada('exportar', 'exportar', 'Exportar partida', 'Resultados en un fichero'),
      ],
    },
    {
      id: 'ruta',
      titulo: 'Ruta y nodos',
      corto: 'Ruta',
      icono: 'ruta',
      entradas: [
        {
          id: 'add',
          icono: 'anadir',
          etiqueta: t('admin.addNode'),
          detalle: 'Un nodo nuevo en el centro de la ruta',
          accion: onCreateNode,
        },
        panelEntrada('builder', 'plantillas', 'Plantillas de misión', 'Empezar una ruta entera desde un modelo'),
        {
          id: 'heatmap',
          icono: 'rastros',
          etiqueta: showHeatmap ? 'Ocultar rastros' : 'Ver rastros',
          detalle: 'Por dónde anduvo la gente',
          accion: () => setShowHeatmap((valor) => !valor),
          activa: showHeatmap,
          // En el PC ya está en la barra de arriba, junto al mapa.
          soloMovil: true,
        },
        {
          id: 'forma',
          icono: freeShape ? 'trazadoLibre' : 'trazado',
          etiqueta: freeShape ? 'Trazado: libre' : 'Trazado: caminos',
          detalle: 'Por caminos o línea libre',
          accion: () => setFreeShape((valor) => !valor),
          activa: freeShape,
          soloMovil: true,
        },
      ],
    },
    {
      id: 'juegos',
      titulo: 'Juegos y objetos',
      corto: 'Juegos',
      icono: 'juegos',
      entradas: [
        panelEntrada('labels', 'juegos', 'Juegos', 'Los minijuegos de cada nodo'),
        panelEntrada('objects', 'objetos', 'Objetos de la ruta', 'Lo que se gana y se pide en cada nodo'),
      ],
    },
    {
      id: 'historia',
      titulo: 'Historia y textos',
      corto: 'Historia',
      icono: 'historia',
      entradas: [
        panelEntrada('historia', 'historia', 'Historia de la ruta', 'Prólogo y texto de cada nodo, en el orden en que se leen'),
      ],
    },
    {
      id: 'ajustes',
      titulo: 'Ajustes',
      icono: 'ajustes',
      entradas: [
        {
          ...panelEntrada('mission', 'ajustes', 'Ajustes de la misión', 'Fecha, exigir estar cerca, mapa y contraseña'),
          seccion: 'inicio',
          activa: cmsPanel === 'mission',
        },
        panelEntrada('avisos', 'avisos', 'Avisos al organizador', 'Qué avisos llegan a tu móvil'),
        {
          id: 'pocos-datos',
          icono: 'red',
          etiqueta: pocosDatos ? 'Pocos datos: sí' : 'Pocos datos: no',
          detalle: 'Sólo este móvil: sin satélite ni fotos',
          accion: () => fijarPocosDatos(!pocosDatos),
          activa: pocosDatos,
          titulo: `Sólo en este móvil. ${TEXTO_POCOS_DATOS}`,
          // 25/11: es un ajuste del móvil; en el PC sólo ocupaba sitio y dejaba «Simular» y «Copia de respaldo» fuera de la
          // pantalla. En el PC sale únicamente si está encendido, para poder apagarlo.
          soloMovil: !pocosDatos,
        },
        panelEntrada('simulation', 'simular', 'Simular (pruebas)', 'Jugadores falsos para probar la ruta'),
        {
          id: 'refresh',
          icono: 'refrescar',
          etiqueta: t('admin.refresh'),
          detalle: 'Pedir otra vez los datos',
          accion: handleRefreshClick,
          soloMovil: true,
        },
        {
          id: 'copia',
          icono: 'copia',
          etiqueta: exportando
            ? 'Exportando…'
            : exportError
              ? 'Reintentar copia'
              : 'Copia de respaldo',
          detalle: 'Bajar todo a un fichero (y el GPX)',
          accion: () => void handleExportBackup(),
          ocupada: exportando,
          titulo:
            exportError ||
            'Copia de respaldo con nodos, juegos, historia, jugadores y trazado (+ el GPX aparte)',
        },
        {
          id: 'novedades',
          icono: 'novedades',
          etiqueta: 'Novedades',
          detalle: 'Qué cambió en cada versión',
          accion: () => setShowReleaseNotes(true),
        },
        {
          id: 'salir',
          icono: 'salir',
          etiqueta: 'Cerrar sesión',
          accion: handleLogoutClick,
          soloMovil: true,
          aparte: true,
        },
      ],
    },
  ]

  function pulsarEntrada(entrada: EntradaMenu) {
    // Historia y textos y Ajustes abren el mismo panel por secciones distintas: con él abierto, pasar de una a otra
    // no lo cierra.
    if (entrada.seccion && entrada.panel) {
      setSeccionAjustes(entrada.seccion)
      if (cmsPanel === entrada.panel) setGrupoMovil(null)
      else togglePanel(entrada.panel)
      return
    }
    if (entrada.panel) {
      togglePanel(entrada.panel)
      return
    }
    setGrupoMovil(null)
    if (entrada.id === 'add' || entrada.id === 'heatmap' || entrada.id === 'forma') setMapaPedido(true)
    entrada.accion?.()
  }

  const grupoDelPanel = gruposMenu.find((grupo) =>
    grupo.entradas.some((entrada) => entrada.panel && entrada.panel === cmsPanel)
  )?.id
  const grupoMovilAbierto = gruposMenu.find((grupo) => grupo.id === grupoMovil) || null

  // Nodos por familia: icono de línea con color y la cifra; el nombre, en `title` y para el lector de pantalla.
  const chipsDeFamilias = (
    <ul className="saga-familias" aria-label="Nodos por familia">
      {displayFamilyCards.map((family) => {
        const n = familyCounts[family.id] || 0
        const texto = `${ETIQUETA_FAMILIA[family.id] ?? family.title}: ${n} ${n === 1 ? 'nodo' : 'nodos'}`
        return (
          <li key={family.id} title={texto} className={n ? `fam-${family.id}` : `fam-${family.id} is-cero`}>
            <IconoAdmin id={family.id} />
            <span aria-hidden="true">{n}</span>
            <span className="saga-oculto-visual">{texto}</span>
          </li>
        )
      })}
    </ul>
  )

  const displayTitle = cleanAdminCopy(title, 'SAGA Engine')
  const displaySubtitle = cleanAdminCopy(subtitle, t('admin.missionControl'))

  return (
    <main
      className={selectedStage ? 'saga-admin-shell has-node-editor' : 'saga-admin-shell'}
      aria-label="Panel de administración de SAGA Engine"
      style={
        posicionHud
          ? ({ '--saga-cmd-abajo': `${posicionHud.top}px` } as React.CSSProperties)
          : undefined
      }
    >
      <aside className="saga-left-rail" aria-label="Navegación de la misión">
        <div className="saga-rail-brand">
          <span className="saga-brand-mark"><IconoAdmin id="directo" /></span>
          <div>
            <strong>SAGA Engine</strong>
            <small>{t('admin.missionPanel')}</small>
          </div>
          {onAbrirCampo ? (
            <button type="button" className="saga-cmd-campo" onClick={onAbrirCampo}>
              Panel de campo
            </button>
          ) : null}
        </div>

        <section className="saga-mission-card">
          <span className="saga-eyebrow">{t('admin.liveMission')}</span>
          <h1>{displayTitle}</h1>
          <p>{displaySubtitle}</p>

          <div className="saga-mini-stats">
            <span>
              <b>{stages.length}</b> {t('admin.nodes')}
            </span>
            <span>
              <b>{profiles.length}</b> {t('admin.profiles')}
            </span>
            <span>
              <b>{mappedCount}</b> {t('admin.mapped')}
            </span>
          </div>
        </section>

        {saveValidationWarning ? (
          <div className="saga-save-validation-warning" role="alert">
            <b>Misión incompleta</b>
            <p>{saveValidationWarning}</p>
          </div>
        ) : null}

        {/* Un guardado que falla se VE: antes `saveError` se guardaba en el
            estado y nunca se pintaba, y el botón seguía diciendo «Guardado». */}
        {saveState === 'error' && saveError ? (
          <div className="saga-save-validation-warning" role="alert">
            <b>No se ha podido guardar</b>
            <p>{saveError}</p>
            <button type="button" onClick={handleSaveStages}>
              Reintentar
            </button>
          </div>
        ) : null}

        {/*
          Menú por grupos (Seguimiento, Contenido, Jugadores, Ajustes). Añadir
          nodo, Guardar y Recargar ya NO se repiten aquí: están en la barra de
          arriba. La lista de nodos pasó a la barra horizontal de abajo.
        */}
        <nav className="saga-panel-switcher saga-menu-agrupado" aria-label="Menú del admin">
          {gruposMenu.map((grupo) => (
            <div key={grupo.id} className="saga-menu-grupo">
              <span className="saga-menu-titulo">{grupo.titulo}</span>
              <div className="saga-menu-botones">
                {grupo.entradas
                  .filter((entrada) => !entrada.soloMovil)
                  .map((entrada) => (
                    <button
                      key={entrada.id}
                      type="button"
                      className={entrada.activa ? 'active' : ''}
                      aria-pressed={entrada.panel ? Boolean(entrada.activa) : undefined}
                      disabled={entrada.ocupada}
                      title={entrada.titulo || entrada.etiqueta}
                      onClick={() => pulsarEntrada(entrada)}
                    >
                      <IconoAdmin id={entrada.icono} />
                      <span className="saga-menu-etiqueta">
                        {entrada.etiqueta}
                        {entrada.detalle ? <small className="saga-menu-detalle">{entrada.detalle}</small> : null}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="saga-rail-pie">
          <button
            type="button"
            className="saga-ghost-action"
            onClick={handleLogoutClick}
            title="Cierra la sesión de administración de este navegador"
          >
            🔒 Cerrar sesión
          </button>
        </div>
      </aside>

      <section className="saga-map-workspace" aria-label="Mapa de la misión">
        <div className="saga-command-bar" ref={barraComandosRef}>
          <div className="saga-command-main">
            <button
              type="button"
              className="saga-command-primary saga-admin-add-node-action"
              onClick={onCreateNode}
              disabled={Boolean(congelada)}
              title={congelada ? MOTIVO_CONGELADA : undefined}
            >
              ＋ {t('admin.addNode')}
            </button>
            <button
              type="button"
              className="saga-cmd-guardar"
              data-state={saveState}
              onClick={handleSaveStages}
              disabled={saveState === 'saving' || Boolean(congelada)}
              title={congelada ? MOTIVO_CONGELADA : undefined}
            >
              {saveLabel}
            </button>
            <button type="button" onClick={handleRefreshClick}>
              {t('admin.refresh')}
            </button>
            <button
              type="button"
              id="admin-heatmap-toggle"
              className={showHeatmap ? 'saga-heatmap-toggle active' : 'saga-heatmap-toggle'}
              onClick={() => setShowHeatmap(!showHeatmap)}
              title="Ver en el mapa los rastros de los jugadores"
            >
              {showHeatmap ? '🔥 Ocultar rastros' : '🔥 Ver rastros'}
            </button>

            <button
              type="button"
              className={freeShape ? 'saga-cmd-forma active' : 'saga-cmd-forma'}
              aria-pressed={freeShape}
              onClick={() => setFreeShape((value) => !value)}
              title={
                freeShape
                  ? 'Modo libre: arrastra los picos del trazado uno a uno'
                  : 'Modo normal: arrastra la línea y se ajusta a los caminos'
              }
            >
              {freeShape ? '✏️ Modo libre' : '🔗 Modo normal'}
            </button>
          </div>
          {congelada ? (
            <div className="saga-congelada" role="status" title={MOTIVO_CONGELADA}>
              {textoCongelada(congelada)}
            </div>
          ) : null}
        </div>

        {/* Centered Route Metrics HUD Bar Floating Below Command Bar */}
        <div
          className="saga-centered-route-hud"
          ref={hudRef}
          style={{
            /**
             * Debajo de la barra de botones y centrada en el hueco del mapa,
             * midiendo la barra de verdad (en el móvil la coloca la hoja de estilos).
             */
            top: posicionHud ? posicionHud.top : 75,
            left: posicionHud ? posicionHud.centro : '50%',
            maxWidth: posicionHud ? posicionHud.ancho : undefined,
          }}
        >
          <span className="saga-hud-titulo">RUTA SENDEROS</span>
          <span>
            Distancia: <strong className="saga-hud-km">{displayDistanceKm.toFixed(2).replace('.', ',')} km</strong>
            <span
              className={distanceIsMeasured ? 'saga-hud-fuente medida' : 'saga-hud-fuente'}
              title={
                distanceIsMeasured
                  ? 'Distancia real por camino, calculada por el router peatonal'
                  : 'Sin respuesta del router: distancia en línea recta entre nodos'
              }
            >
              {gpxDistanceKm !== null ? 'GPS' : distanceIsMeasured ? 'CAMINO' : 'RECTA'}
            </span>
          </span>
          <span className="saga-hud-sep" aria-hidden="true">
            |
          </span>
          <span>
            Tiempo:{' '}
            <strong className="saga-hud-tiempo">
              {displayDurationMin >= 60
                ? `${Math.floor(displayDurationMin / 60)}h ${displayDurationMin % 60}m`
                : `${displayDurationMin} min`}
            </strong>
          </span>
          <span className="saga-hud-sep" aria-hidden="true">
            |
          </span>
          <span>
            Desnivel:{' '}
            <strong className="saga-hud-desnivel">
              {displayElevationM === null ? '—' : `+${displayElevationM}m`}
            </strong>
          </span>
          <span className="saga-hud-sep" aria-hidden="true">
            |
          </span>
          <span>
            <strong>{localStageCount} nodos</strong>
          </span>
          <button
            type="button"
            className="saga-hud-play"
            onClick={() => setPlayCounter((c) => c + 1)}
            title="Reproducir recorrido"
          >
            PLAY
          </button>
          {congelada ? (
            <span className="saga-hud-congelada" title={MOTIVO_CONGELADA}>
              {textoCongelada(congelada)}
            </span>
          ) : null}
        </div>
        {bajoHud ? (
          <div className="saga-familias-tira" style={{ top: bajoHud.top, left: bajoHud.centro }}>
            {chipsDeFamilias}
          </div>
        ) : null}

        <div className="saga-map-frame">
          {sinMapa && !mapaPedido ? null : (
          <Suspense fallback={null}>
          <AdminMissionMap
            stages={stages}
            selectedStage={selectedStage}
            onSelectStage={onSelectStage}
            onCreateStageAt={requestCreateNodeAt}
            onInsertStageAt={onInsertNodeAt}
            onMoveStage={onMoveStage}
            onSetLegVia={onSetLegVia}
            onSetLegTrack={onSetLegTrack}
            freeShape={freeShape}
            showHeatmap={showHeatmap}
            onToggleHeatmap={() => setShowHeatmap(!showHeatmap)}
            onMetricsUpdate={handleRouteMetricsUpdate}
            playRouteTrigger={playCounter}
          />
          </Suspense>
          )}
        </div>

        <BarraDeNodos
          stages={stages}
          selectedStage={liveSelectedStage}
          onSelectStage={(stage) => {
            setGrupoMovil(null)
            onSelectStage(stage)
          }}
          onReorderStage={onReorderStage}
          onPrintQrs={() => imprimirQrs(stages)}
          // 25/11: sin su «＋ Añadir nodo»: crear nodos tiene un solo sitio (barra de arriba y «Ruta y nodos», mismo botón).
          textoVacio={t('admin.emptyRouteHelp')}
          sinTitulo={t('admin.untitledNode')}
        />

        <AvisoNodosCercanos
          stages={stages}
          onSelectStage={(stage) => {
            setGrupoMovil(null)
            onSelectStage(stage)
          }}
        />

        {pendingPinQueue.length > 0 ? (
          <div className="saga-pin-placement-banner">
            <div className="saga-pin-placement-info">
              <span className="saga-pin-badge">
                📍 Chincheta {activePinIndex + 1} de {pendingPinQueue.length} ({activePinIndex}/
                {pendingPinQueue.length} confirmadas)
              </span>
              <strong style={{ fontSize: '14px', color: '#f8fafc' }}>
                {pendingPinQueue[activePinIndex]?.label}
              </strong>
              <small style={{ fontSize: '11px', color: '#94a3b8' }}>
                Arrastra la chincheta en el mapa a su posición real
              </small>
            </div>
            <button
              type="button"
              className="saga-pin-confirm-btn"
              onClick={handleConfirmCurrentPin}
            >
              ✅ Confirmar ubicación ({activePinIndex}/{pendingPinQueue.length})
            </button>
          </div>
        ) : null}

        {showReleaseNotes ? (
          <Suspense fallback={null}>
            <ReleaseNotesModal onClose={() => setShowReleaseNotes(false)} />
          </Suspense>
        ) : null}
        {pendingCreateLocation ? (
          <>
            <button
              type="button"
              className="saga-map-create-scrim"
              aria-label="Descartar creación de nodo"
              onClick={cancelPendingCreateNode}
            />
            <section
              className={`saga-map-create-mini${pendingCreateLocation.clientY < 320 ? ' is-debajo' : ''}`}
              role="dialog"
              aria-modal="true"
              aria-label="Crear nodo aquí"
              style={{ left: pendingCreateLocation.clientX, top: pendingCreateLocation.clientY }}
            >
              <header>
                <strong>Nuevo nodo aquí</strong>
                <button
                  type="button"
                  className="saga-map-create-mini__cerrar"
                  aria-label="Cerrar sin crear"
                  onClick={cancelPendingCreateNode}
                >
                  ×
                </button>
              </header>
              <small>
                {pendingCreateLocation.lat.toFixed(5)}, {pendingCreateLocation.lon.toFixed(5)}
              </small>
              <div className="saga-map-create-mini__tipos" role="radiogroup" aria-label="Tipo de nodo">
                {TIPOS_DE_NODO_NUEVO.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={pendingCreateLocation.tipo === t.id}
                    onClick={() => setPendingCreateLocation({ ...pendingCreateLocation, tipo: t.id })}
                  >
                    <i aria-hidden="true">{t.icono}</i>
                    {t.titulo}
                  </button>
                ))}
              </div>
              <div className="saga-map-create-mini__acciones">
                <button
                  type="button"
                  onClick={confirmPendingCreateNode}
                  disabled={!pendingCreateLocation.tipo}
                >
                  Crear
                </button>
                <button type="button" onClick={cancelPendingCreateNode}>
                  Descartar
                </button>
              </div>
            </section>
          </>
        ) : null}

        {localNotice ? (
          <div className="saga-toast" role="status">
            {localNotice}
          </div>
        ) : null}
      </section>

      {liveSelectedStage && pendingPinQueue.length === 0 ? (
        <aside className="saga-node-editor-host is-open" aria-label="Editor de nodo">
          <Suspense fallback={<p role="status">Cargando…</p>}>
          {shouldShowTypeChooser ? (
            <div className="saga-node-type-choice-screen">
              <NodePhysicalTypePanel
                stage={liveSelectedStage}
                chooserOnly
                onApplyLocal={(nextStage) => {
                  onApplyStage({
                    ...(nextStage as unknown as Record<string, unknown>),
                    _type_choice_done: true,
                  } as unknown as AdminReactOverviewStage)
                }}
                onFinishChoice={() => setTypeChooserStageKey(null)}
                onDeleteLocal={onDeleteStage}
                onClose={cerrarSelectorDeTipo}
              />
            </div>
          ) : (
            <NodeDetailDrawer
              stage={liveSelectedStage}
              stages={stages}
              onClose={() => onSelectStage(null)}
              onApplyLocal={onApplyStage}
              onDeleteLocal={onDeleteStage}
              estadoGuardado={saveState}
              onGuardar={handleSaveStages}
              onRequestChangeType={() =>
                setTypeChooserStageKey(selectedStageKey(liveSelectedStage))
              }
            />
          )}
          </Suspense>
        </aside>
      ) : null}

      {cmsPanel !== 'none' ? (
        <aside className="saga-floating-panel" aria-label="Panel de gestión">
          <div className="saga-floating-head">
            <strong>
              {/* 25/11: el mismo nombre que la entrada del menú que lo abre. */}
              {cmsPanel === 'players'
                ? 'Altas y equipos'
                : cmsPanel === 'labels'
                  ? 'Juegos'
                  : cmsPanel === 'builder'
                    ? 'Plantillas de misión'
                    : cmsPanel === 'objects'
                      ? 'Objetos y Recetas'
                      : cmsPanel === 'simulation'
                        ? 'Banco de pruebas'
                        : cmsPanel === 'activity'
                          ? 'Actividad'
                          : cmsPanel === 'match-log'
                            ? 'Registro y avisos'
                            : cmsPanel === 'desbloqueables'
                              ? 'Objetos de los jugadores'
                              : cmsPanel === 'verificar'
                                ? 'Verificar ganador'
                                : cmsPanel === 'tiempos'
                                ? 'Tiempos'
                                : cmsPanel === 'exportar'
                                  ? 'Exportar partida'
                                  : cmsPanel === 'avisos'
                                    ? 'Avisos al organizador'
                                    : cmsPanel === 'listos'
                                      ? '¿Listo para salir?'
                                    : cmsPanel === 'historia'
                                      ? 'Historia y textos'
                                      : 'Ajustes de la misión'}
            </strong>
            <button type="button" className="saga-floating-cerrar" onClick={cerrarPanel}>
              {t('common.close')}
            </button>
          </div>

          <div className="saga-floating-body">
            <Suspense fallback={<p role="status">Cargando…</p>}>
            {cmsPanel === 'builder' ? (
              <MissionBuilderPanel
                stages={stages}
                onCreateNode={() => {
                  onSetCmsPanel('none')
                  onCreateNode()
                }}
                onApplyTemplate={onApplyMissionTemplate}
              />
            ) : null}

            {cmsPanel === 'players' ? (
              <PlayersPanel
                playerDrafts={playerDrafts}
                playerSaveState={playerSaveState}
                playerSaveError={playerSaveError}
                profiles={profiles}
                stages={stages}
                profileProgress={profileProgress}
                profileActionState={profileActionState}
                profileActionError={profileActionError}
                onProfileAction={onProfileAction}
                onAjustarTiempo={onAjustarTiempo}
                onUpdatePlayer={onUpdatePlayer}
                onDeletePlayer={onDeletePlayer}
                onAddPlayer={onAddPlayer}
                onSavePlayers={onSavePlayers}
              />
            ) : null}

            {cmsPanel === 'labels' ? <FamiliesPanel /> : null}

            {cmsPanel === 'objects' ? (
              <ObjectsPanel
                stages={stages}
                onSelectStage={onSelectStage}
                onCreateNodesWithItems={handleCreateNodesWithItemsBatch}
              />
            ) : null}

            {cmsPanel === 'mission' ? (
              <Suspense fallback={<p role="status">Cargando…</p>}>
                <SettingsPanel
                  missionDraft={missionDraft}
                  settingsSaveState={settingsSaveState}
                  settingsSaveError={settingsSaveError}
                  onUpdateMissionDraft={onUpdateMissionDraft}
                  onSaveSettings={onSaveSettings}
                  seccion={seccionAjustes}
                  missionPassEnabled={missionPassEnabled}
                />
              </Suspense>
            ) : null}

            {cmsPanel === 'simulation' ? (
              <Suspense fallback={<p role="status">Cargando…</p>}>
                <SimulationBenchPanel />
              </Suspense>
            ) : null}

            {/* 8/12: «Actividad» ya no es una entrada aparte: sus avisos y lo último van en «Registro y avisos», junto al registro. */}
            {cmsPanel === 'match-log' ? <ActivityPanel /> : null}

            {cmsPanel === 'match-log' ? (
              <Suspense fallback={<p role="status">Cargando…</p>}>
                <MatchLogPanel missionLaunchAt={missionLaunchAt} />
              </Suspense>
            ) : null}

            {cmsPanel === 'desbloqueables' ? <DesbloqueablesPanel /> : null}

            {cmsPanel === 'tiempos' ? <TiemposPanel onVerificar={() => onSetCmsPanel('verificar')} /> : null}

            {cmsPanel === 'verificar' ? <VerificarGanadorPanel /> : null}

            {cmsPanel === 'historia' ? (
              <HistoriaPanel
                stages={stages}
                prologoTitulo={String(missionDraft.prologue_title || '')}
                prologoCuerpo={String(missionDraft.prologue_body || '')}
                onPrologo={() => {
                  setSeccionAjustes('prologo')
                  onSetCmsPanel('mission')
                }}
                onIdentidad={() => {
                  setSeccionAjustes('identidad')
                  onSetCmsPanel('mission')
                }}
                onNodo={(stage) => {
                  ;(window as unknown as { __sagaSeccionPendiente?: string }).__sagaSeccionPendiente = 'historia'
                  // Solo vale para el editor que se abra ahora (otros, como el del QR, no la consumen).
                  window.setTimeout(() => {
                    delete (window as unknown as { __sagaSeccionPendiente?: string }).__sagaSeccionPendiente
                  }, 2000)
                  if (onAbrirNodoEnEditor) onAbrirNodoEnEditor(stage)
                  else {
                    cerrarPanel()
                    onSelectStage(stage)
                  }
                }}
              />
            ) : null}

            {cmsPanel === 'exportar' ? <ExportarPartidaPanel /> : null}

            {cmsPanel === 'avisos' ? <AvisosPanel /> : null}

            {cmsPanel === 'listos' ? <ListosParaSalirPanel /> : null}
            </Suspense>
          </div>
        </aside>
      ) : null}

      {grupoMovilAbierto ? (
        <>
          <button
            type="button"
            className="saga-hoja-grupo-velo"
            aria-label="Cerrar el menú"
            onClick={() => setGrupoMovil(null)}
          />
          <section className="saga-hoja-grupo" role="dialog" aria-label={grupoMovilAbierto.titulo}>
            <header>
              <strong>
                <IconoAdmin id={grupoMovilAbierto.id} /> {grupoMovilAbierto.titulo}
              </strong>
              <button type="button" onClick={() => setGrupoMovil(null)}>
                Cerrar
              </button>
            </header>
            <div className="saga-hoja-grupo-lista">
              {grupoMovilAbierto.entradas
                .filter((entrada) => !entrada.aparte)
                .map((entrada) => (
                  <button
                    key={entrada.id}
                    type="button"
                    className={entrada.activa ? 'active' : ''}
                    disabled={entrada.ocupada}
                    title={entrada.titulo || entrada.etiqueta}
                    onClick={() => pulsarEntrada(entrada)}
                  >
                    <IconoAdmin id={entrada.icono} />
                    <span>
                      {entrada.etiqueta}
                      {entrada.detalle ? <small className="saga-menu-detalle">{entrada.detalle}</small> : null}
                    </span>
                  </button>
                ))}
            </div>
            {grupoMovilAbierto.entradas
              .filter((entrada) => entrada.aparte)
              .map((entrada) => (
                <div key={entrada.id} className="saga-hoja-grupo-aparte">
                  <button type="button" onClick={() => pulsarEntrada(entrada)}>
                    <IconoAdmin id={entrada.icono} />
                    <span>{entrada.etiqueta}</span>
                  </button>
                </div>
              ))}
          </section>
        </>
      ) : null}

      <nav className="saga-nav-movil" aria-label="Menú del admin (móvil)">
        <button
          type="button"
          className="saga-nav-movil-guardar"
          data-state={saveState}
          onClick={handleSaveStages}
          title="Guarda la ruta: nodos, orden y sus textos. Los ajustes de la misión se guardan aparte, en su panel."
          disabled={saveState === 'saving'}
        >
          <span aria-hidden="true">
            <IconoAdmin id="guardar" />
          </span>
          <span>
            {saveState === 'saving'
              ? 'Guardando'
              : saveState === 'dirty'
                ? 'Guardar'
                : saveState === 'error'
                  ? 'Reintentar'
                  : t('common.save')}
          </span>
        </button>
        {gruposMenu.map((grupo) => (
          <button
            key={grupo.id}
            type="button"
            className={grupoMovil === grupo.id || grupoDelPanel === grupo.id ? 'active' : ''}
            aria-expanded={grupoMovil === grupo.id}
            // 7/11: un grupo con una sola entrada (Jugadores y objetos, Historia y textos) va directo, sin la hoja de una opción.
            onClick={() =>
              grupo.entradas.length === 1
                ? pulsarEntrada(grupo.entradas[0])
                : setGrupoMovil(grupoMovil === grupo.id ? null : grupo.id)
            }
          >
            <span aria-hidden="true">
              <IconoAdmin id={grupo.id} />
            </span>
            <span>{grupo.corto || grupo.titulo}</span>
          </button>
        ))}
      </nav>

      {confirmarSalida ? (
        <HojaDeConfirmacion
          titulo="¿Cerrar la sesión?"
          intro="Para volver a entrar en este navegador hará falta la contraseña de administración."
          avisos={hasUnsavedWork ? ['Tienes cambios sin guardar: si cierras la sesión se descartan.'] : []}
          textoConfirmar="Cerrar sesión"
          peligro={hasUnsavedWork}
          onCancelar={() => setConfirmarSalida(false)}
          onConfirmar={() => {
            setConfirmarSalida(false)
            onLogout()
          }}
        />
      ) : null}

      {showUnsavedDialog ? (
        <AdminModal
          title="⚠️ Cambios sin guardar"
          onClose={() => setShowUnsavedDialog(false)}
          actions={[
            {
              label: '💾 Guardar cambios',
              tone: 'primary',
              onClick: () => {
                setShowUnsavedDialog(false)
                handleSaveStages()
              },
            },
            {
              label: 'Recargar y perder mis cambios',
              tone: 'danger',
              onClick: () => {
                setShowUnsavedDialog(false)
                onRefresh()
              },
            },
            { label: 'Cancelar', tone: 'ghost', onClick: () => setShowUnsavedDialog(false) },
          ]}
        >
          Tienes nodos movidos, jugadores o ajustes de la misión sin guardar. Si recargas desde el
          servidor, se perderán los cambios de los nodos (los borradores de jugadores y ajustes se
          conservan).
        </AdminModal>
      ) : null}

      {saveConflict ? (
        <AdminModal
          title="⚠️ La misión ha cambiado en el servidor"
          actions={[
            {
              label: '⬇️ Descargar mis cambios (JSON)',
              tone: 'primary',
              onClick: () => {
                onDownloadLocalChanges()
                setConflictCopyDownloaded(true)
              },
            },
            {
              label: 'Recargar la misión (se pierden mis cambios)',
              tone: 'danger',
              onClick: () => {
                if (
                  !conflictCopyDownloaded &&
                  !window.confirm(
                    'No has descargado tus cambios. Si recargas, se perderán. ¿Recargar igualmente?'
                  )
                ) {
                  return
                }
                onReloadMission()
              },
            },
            { label: 'Seguir editando sin guardar', tone: 'ghost', onClick: onDismissConflict },
          ]}
        >
          Otra pestaña u otra persona ha guardado la misión desde que la cargaste. NO se ha guardado
          nada, para no pisar sus cambios. Descarga tus cambios si quieres conservarlos, recarga la
          misión y vuelve a aplicarlos.
        </AdminModal>
      ) : null}
    </main>
  )
}

function isPhysicalNode(stage: AdminReactOverviewStage | null) {
  if (!stage) return false

  const record = stage as AdminReactOverviewStage & {
    physical_node_kind?: string
    physical_item_kind?: string
    physical_qr?: { kind?: string }
    is_map_collectible?: boolean
    config?: { is_map_collectible?: boolean }
  }

  if (record.is_map_collectible || record.config?.is_map_collectible) {
    return false
  }

  const kind = record.physical_node_kind || record.physical_item_kind || record.physical_qr?.kind

  return kind === 'collectible' || kind === 'requirement' || kind === 'clue' || kind === 'bonus'
}

function cleanAdminCopy(value: string, fallback: string) {
  const normalized = value.trim()
  if (!normalized) return fallback
  if (/^PUT ADMIN (TITLE|SUBTITLE) HERE$/i.test(normalized)) return fallback
  return normalized
}
