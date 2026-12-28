import { getRegistryGame, registryGames } from '../../../shared/gameRegistry'
import { generarPayloadQr } from '../../../shared/qrPayload'
import {
  adminGameCatalog,
  getAdminGame,
  type AdminGameCatalogItem,
  type AdminGameId,
} from '../../lib/gameCatalog'
import type { PhysicalQrKind } from '../PhysicalQrCardsPanel'
import type { QrCardDesign } from '../QrCardStudio'

export type StageLike = Record<string, any>

export type GuidedNodeEditorFlowProps = {
  stage: StageLike
  onPatch: (patch: Record<string, any>) => void
  onClose: () => void
  onDelete: () => void
  onRequestChangeType?: () => void
  stages?: StageLike[]
}

export type StepKey = 'rules' | 'config' | 'content'
export type EditorMode = 'game' | 'qr' | 'map_collectible'

export const READY_STATUSES = new Set(['runtime_ready'])

export const TECHNICAL_CONFIG_KEYS = new Set([
  'completion_method',
  'game_id',
  'game_title',
  'objective',
  'source_lat',
  'source_lon',
  'max_signal',
  'noise_floor',
  'jitter',
  'decay_curve',
  'timeout_ms',
  'update_rate_ms',
  'use_audio',
  'use_vibration',
  'use_direction_hint',
  'false_peaks',
  'dead_zones',
  'seed',
  'path_cells',
  'pattern_mode',
  'shuffle_choices',
  'hint_text',
  'image_data_url',
  'image_alt',
  'grid_size',
  'preview_ms',
  'max_moves',
  'require_final_question',
  'final_question',
  'final_choices',
  'final_correct_index',
  // "Rumbo doble": lista de objetivos {label, bearing_deg}. La edita
  // RumboDobleEditor.tsx, no el bucle genérico de campos clave/valor.
  'targets',
  // "Cuenta las señales": lista de preguntas {question, answer, tolerance,
  // hint_image_data_url}. La edita CuentaSenalesEditor.tsx, igual que
  // `targets` de arriba.
  'questions',
  // "Trampa de palabras": banco de preguntas {question, options,
  // correct_index, explanation} y sus 2 ajustes. Los edita
  // TrampaPalabrasEditor.tsx, igual que `targets`/`questions` de arriba.
  'n_rounds',
  'time_limit_s',
])

export const LEGACY_MESSAGE_FALLBACKS: Record<string, string> = {
  'GPS unavailable message.': 'Activa GPS para localizar la señal.',
  'Move closer to unlock this node.': 'Acércate más al punto para desbloquear el nodo.',
  'Complete this node to continue.': 'Completa este nodo para continuar.',
}

// Derivados del registro (`qr_kind` de cada juego). `qr` (tarjeta QR genérica)
// resuelve al juego de tipo coleccionable.
export const QR_KIND_BY_GAME_ID: Partial<Record<AdminGameId, PhysicalQrKind>> = Object.fromEntries(
  registryGames.filter((game) => game.qr_kind).map((game) => [game.id, game.qr_kind])
) as Partial<Record<AdminGameId, PhysicalQrKind>>

const juegoDeQr = (kind: string) =>
  registryGames.find((game) => game.qr_kind === kind)?.id as AdminGameId

export const QR_GAME_BY_KIND: Record<PhysicalQrKind, AdminGameId> = {
  collectible: juegoDeQr('collectible'),
  requirement: juegoDeQr('requirement'),
  clue: juegoDeQr('clue'),
  bonus: juegoDeQr('bonus'),
  qr: juegoDeQr('collectible'),
}

export const CONFIG_FIELD_META: Record<
  string,
  {
    label: string
    help: string
    type: 'text' | 'number' | 'select' | 'sequence' | 'boolean'
    options?: Array<{ value: string; label: string }>
    /** Topes del servidor (minigames.py). Con ellos el número se teclea en `CampoNumero`: se puede vaciar y no se guarda 0. */
    min?: number
    max?: number
    /** Lo que se juega si el nodo no lo trae escrito. */
    defecto?: number
  }
> = {
  objective: {
    label: 'Objetivo interno',
    help: 'Define que intenta resolver el juego. Normalmente viene de la plantilla.',
    type: 'text',
  },
  completion_method: {
    label: 'Cómo se completa',
    help: 'Forma principal de cerrar el nodo en el móvil del jugador.',
    type: 'select',
    options: [
      { value: 'proximity', label: 'Llegar a la zona' },
      { value: 'hold', label: 'Mantenerse en la zona' },
      { value: 'bearing', label: 'Rumbo / brújula' },
      { value: 'puzzle', label: 'Puzzle visual' },
      { value: 'manual_code', label: 'Código manual' },
      { value: 'sequence', label: 'Secuencia' },
      { value: 'qr_complete', label: 'QR completa el nodo' },
      { value: 'photo', label: 'Foto' },
      { value: 'inventory_only', label: 'Objeto/mochila' },
      { value: 'team', label: 'Equipo' },
      { value: 'motion', label: 'Movimiento / sensor' },
      { value: 'quiz', label: 'Cuestionario' },
    ],
  },
  volume_threshold: {
    label: 'Umbral de volumen',
    help: 'Volumen (0-255) que hay que superar soplando o haciendo ruido. Más alto = hay que soplar más fuerte. Por defecto 95.',
    type: 'number',
  },
  sustain_ms: {
    label: 'Tiempo seguido (ms)',
    help: 'Milisegundos SEGUIDOS por encima del umbral para completar. Por defecto 2500: una racha de viento suelta no llega.',
    type: 'number',
  },
  hold_ms: {
    label: 'Tiempo de espera',
    help: 'Milisegundos que debe mantenerse la condición antes de completar.',
    type: 'number',
  },
  target_bearing_deg: {
    label: 'Rumbo objetivo',
    help: 'Dirección en grados: 0 norte, 90 este, 180 sur, 270 oeste.',
    type: 'number',
  },
  tolerance_deg: {
    label: 'Tolerancia de rumbo',
    help: 'Margen permitido alrededor del rumbo objetivo.',
    type: 'number',
  },
  grid_cols: {
    label: 'Columnas',
    help: 'Casillas a lo ancho (4-7).',
    type: 'number',
    min: 4,
    max: 7,
  },
  grid_rows: {
    label: 'Filas',
    help: 'Casillas a lo alto (4-7).',
    type: 'number',
    min: 4,
    max: 7,
  },
  difficulty: {
    label: 'Dificultad',
    help: 'Nivel de dificultad del reto.',
    type: 'select',
    options: [
      { value: 'easy', label: 'Fácil' },
      { value: 'normal', label: 'Normal' },
      { value: 'hard', label: 'Difícil' },
    ],
  },
  expected_code: {
    label: 'Código esperado',
    help: 'Palabra o código que deberá introducir el jugador.',
    type: 'text',
  },
  sequence: {
    label: 'Secuencia',
    help: 'Lista de valores separados por coma.',
    type: 'sequence',
  },
  clue_text: {
    label: 'Pista (texto)',
    help: 'Es lo único que orienta al jugador: en el mapa no hay pin.',
    type: 'text',
  },
  // 6/12: juegos de grupo (backend/app/runtime/grupo.py: normalizar_config acota cada uno).
  premio_estrellas: {
    label: 'Premio (estrellas)',
    help: 'Estrellas para cada jugador del grupo (0-5). Los juegos de grupo nunca tocan el tiempo.',
    type: 'number',
  },
  premio_ganador: {
    label: 'Extra para quien gana',
    help: 'Estrellas de más para quien gana la partida de Contrabando (0-3).',
    type: 'number',
  },
  rondas_max: {
    label: 'Rondas como mucho',
    help: 'La partida de Contrabando acaba sola al llegar aquí (3-20).',
    type: 'number',
  },
  tiempo_fijo_s: {
    label: 'Tiempo fijo del nodo (s)',
    help: 'Lo que cuenta este nodo en el tiempo de cada jugador, igual para todos, tarde lo que tarde el grupo (30-900 s).',
    type: 'number',
  },
  destino_lat: {
    label: 'Sitio escondido: latitud',
    help: 'Rumbo compartido: el sitio al que llevan los tramos, a 60-200 m del nodo y en un lugar seguro. Vacío = el nodo deja seguir sin jugar.',
    type: 'text',
  },
  destino_lon: {
    label: 'Sitio escondido: longitud',
    help: 'Rumbo compartido: longitud del sitio escondido.',
    type: 'text',
  },
  radio_m: {
    label: 'Radio de llegada (m)',
    help: 'Rumbo compartido: a cuántos metros del sitio cuenta como llegada (10-60).',
    type: 'number',
  },
  search_radius_m: {
    label: 'Círculo de búsqueda (m)',
    help: 'El círculo que ve el jugador en el mapa, de 150 a 400 m.',
    type: 'number',
    min: 150,
    max: 400,
  },
  hot_cold_hint: {
    label: 'Pista frío/caliente',
    help: 'El jugador ve frío, templado o caliente en vez de los metros.',
    type: 'boolean',
  },
  // Dinamo: lo que lee el juego (DinamoRuntimeScreen.tsx). Antes salían su dificultad y dos tiempos que nadie usaba.
  dinamo_fases: { label: 'Fases', help: 'Veces que hay que llenar la carga, cada una a un ritmo (1-6).', type: 'number', min: 1, max: 6, defecto: 3 },
  dinamo_segundos: { label: 'Segundos por fase', help: 'Lo que hay que aguantar a buen ritmo para llenar cada fase (5-90).', type: 'number', min: 5, max: 90, defecto: 12 },
  penalty_s: { label: 'Castigo por fallo (s)', help: 'Segundos que se suman en cada fallo (10-120).', type: 'number', min: 10, max: 120, defecto: 30 },
  rounds: { label: 'Rondas', help: 'Cuántas hay que resolver para pasar.', type: 'number', min: 1, max: 5 },
  code_length: { label: 'Largo del código', help: 'Símbolos que hay que adivinar (3-5).', type: 'number', min: 3, max: 5 },
  symbols: { label: 'Símbolos distintos', help: 'Entre cuántos se elige (4-8).', type: 'number', min: 4, max: 8 },
  max_attempts: { label: 'Intentos', help: 'Antes de que cuente como fallo (6-12).', type: 'number', min: 6, max: 12 },
  repeats: { label: 'Puede repetir símbolos', help: 'Más difícil: el mismo símbolo puede salir dos veces.', type: 'boolean' },
  balls: { label: 'Bolas', help: 'Entre ellas está la distinta. Con 2 pesadas, 9 como mucho; con 3, 27.', type: 'number', min: 4, max: 27 },
  weighings: { label: 'Pesadas', help: 'Las que se pueden hacer en cada ronda (2-4).', type: 'number', min: 2, max: 4 },
  suspects: { label: 'Sospechosos', help: 'En cada caso (3-5).', type: 'number', min: 3, max: 5 },
  cases: { label: 'Casos', help: 'Cuántos hay que resolver (1-8). Con casos escritos por ti, mandan los tuyos.', type: 'number', min: 1, max: 8 },
  meta: { label: 'Se acusan entre ellos', help: 'Salen frases del tipo «el otro miente».', type: 'boolean' },
  regla_mixta: { label: 'La regla cambia de un caso a otro', help: 'Más difícil: a veces uno dice la verdad y a veces uno miente.', type: 'boolean' },
  premio_equipo: { label: 'Extra si se abre entera', help: 'Estrellas de más para cada uno si el grupo la completa (0-3).', type: 'number', min: 0, max: 3 },
  game_id: {
    label: 'ID de juego',
    help: 'Identificador del catálogo. No suele hacer falta tocarlo.',
    type: 'text',
  },
  game_title: {
    label: 'Nombre de juego',
    help: 'Nombre de referencia de la plantilla.',
    type: 'text',
  },
}

export function configOf(stage: StageLike): Record<string, unknown> {
  return stage.config && typeof stage.config === 'object' ? stage.config : {}
}

export function titleOf(stage: StageLike) {
  return String(stage.title || stage.name || 'Nuevo nodo')
}

export function nodeNumber(stage: StageLike) {
  if (typeof stage.index === 'number') return String(stage.index + 1)
  const raw = String(stage.title || stage.name || stage.id || stage.node_id || '')
  return raw.match(/\d+/)?.[0] || ''
}

export function displayTitle(stage: StageLike) {
  const title = titleOf(stage)
  return title.replace(/^\d+\.\s*/, '')
}

export function normalizeQrKind(value: unknown): PhysicalQrKind {
  const raw = String(value || 'collectible')
  if (raw === 'object') return 'collectible'
  if (raw === 'key') return 'requirement'
  if (raw === 'requirement' || raw === 'clue' || raw === 'bonus' || raw === 'collectible')
    return raw
  return 'collectible'
}

export function hasExplicitQrMarker(stage: StageLike): boolean {
  // Solo cuentan marcadores de QR REAL: tarjeta guardada, payload, o kinds de
  // tarjeta física (llave/pista/bonus). Un coleccionable de mapa (kind
  // 'collectible' sin payload) NO es un nodo QR: se recoge por GPS.
  const kind = String(stage.physical_node_kind || stage.physical_item_kind || '')
  return Boolean(
    stage.physical_qr ||
    stage.qr_payload ||
    kind === 'requirement' ||
    kind === 'clue' ||
    kind === 'bonus' ||
    kind === 'qr' ||
    String(stage.game_type || '').includes('qr_') ||
    String(stage.game_template_id || '').includes('qr_')
  )
}

export function gameFromStage(stage: StageLike): AdminGameCatalogItem {
  const config = configOf(stage)

  const configId = typeof config.game_id === 'string' ? config.game_id : ''

  const gameTypeId = typeof stage.game_type === 'string' ? stage.game_type : ''

  const templateId = typeof stage.game_template_id === 'string' ? stage.game_template_id : ''

  const byConfig = configId ? adminGameCatalog.find((game) => game.id === configId) : null

  const byGameType = gameTypeId ? adminGameCatalog.find((game) => game.id === gameTypeId) : null

  const byTemplate = templateId ? adminGameCatalog.find((game) => game.id === templateId) : null

  // Al cambiar de juego, los dos identificadores superiores
  // se actualizan juntos. Si coinciden, son la identidad más
  // reciente y evitan mostrar un editor antiguo por config obsoleta.
  if (byGameType && byTemplate && byGameType.id === byTemplate.id) {
    return byGameType
  }

  if (byConfig) return byConfig
  if (byTemplate) return byTemplate
  if (byGameType) return byGameType

  // Legacy: los nodos antiguos signal_hunt sin game_id eran GPS/señal.
  // Como hemos quitado GPS del catálogo visible, NO deben caer en el primer
  // signal_hunt físico/QR. Misma migración que runtime-bridge.ts en el
  // jugador: al puzle de circuitos.
  if (stage.type === 'signal_hunt' && !hasExplicitQrMarker(stage)) {
    return adminGameCatalog.find((game) => game.id === 'logic_circuit') || adminGameCatalog[0]
  }

  return (
    adminGameCatalog.find((game) => game.family === stage.type && game.category !== 'physical') ||
    adminGameCatalog.find((game) => game.family === stage.type) ||
    adminGameCatalog[0]
  )
}

export function isMapCollectibleStage(stage: StageLike): boolean {
  const config = configOf(stage)

  // Un checkpoint nunca es coleccionable.
  if (isCheckpointStage(stage)) return false

  // Con tarjeta o payload QR real es un nodo QR escaneable, no un coleccionable.
  if (stage.physical_qr || stage.qr_payload) return false

  // Coleccionable de mapa explícito (se recoge por GPS, sin escanear).
  if (config.is_map_collectible || stage.is_map_collectible) return true

  // Nodo que entrega un objeto del catálogo (kind collectible sin QR).
  const kind = String(stage.physical_node_kind || stage.physical_item_kind || '')
  if (kind === 'collectible' && (stage.physical_item_id || stage.physical_item_label)) {
    return true
  }

  // reward_item_id NO basta por sí solo: cualquier minijuego normal
  // (circuit_matrix, tilt_maze...) también lo lleva en cuanto se le pone un
  // premio desde "¿Entrega algún objeto de regalo al superar el juego?"
  // (ver AdminGameEditor). Antes esto lo enviaba aquí igual que a un
  // coleccionable de mapa de verdad: el admin daba un premio a un
  // minijuego, guardaba, y al reabrir el nodo GuidedNodeEditorFlow montaba
  // AdminCollectibleEditor en vez de AdminGameEditor -el minijuego
  // "desaparecía" detrás de la pantalla de recogida GPS, sin forma de
  // volver a ver su configuración-. Sólo cuenta como señal de coleccionable
  // cuando NO hay ya un game_id de un minijuego real detrás.
  const gameId = typeof config.game_id === 'string' ? config.game_id : ''
  if (gameId && gameId !== 'qr_collectible') return false

  return Boolean(config.reward_item_id)
}

export function isCheckpointStage(stage: StageLike): boolean {
  const config = configOf(stage)
  return (
    String(stage.game_type || '') === 'simple_checkpoint' ||
    String(stage.game_template_id || '') === 'simple_checkpoint' ||
    String(config.game_id || '') === 'simple_checkpoint'
  )
}

export function isQrStage(stage: StageLike): boolean {
  if (isMapCollectibleStage(stage)) return false
  // Un checkpoint nunca abre el editor de QR/coleccionable aunque el nodo
  // arrastre campos physical_* residuales de un tipo anterior.
  if (isCheckpointStage(stage)) return false
  const config = configOf(stage)
  const gameId =
    typeof config.game_id === 'string'
      ? config.game_id
      : typeof stage.game_type === 'string'
        ? stage.game_type
        : typeof stage.game_template_id === 'string'
          ? stage.game_template_id
          : ''
  const explicit = gameId ? adminGameCatalog.find((game) => game.id === gameId) : null

  return Boolean(hasExplicitQrMarker(stage) || explicit?.category === 'physical')
}

export function gameOptions(showExperimental = false): AdminGameCatalogItem[] {
  return adminGameCatalog.filter((game) => {
    if (game.category === 'physical') return false
    if (game.id === 'simple_checkpoint') return false
    // Retirado: sigue en el catálogo para los nodos que ya lo tienen, pero no se ofrece.
    if (game.retiredFor) return false
    if (showExperimental) return true
    return isPlayableNow(game)
  })
}

export function qrOptions(): AdminGameCatalogItem[] {
  return adminGameCatalog.filter((game) => game.category === 'physical')
}

export function statusLabel(game: AdminGameCatalogItem) {
  if (game.runtimeStatus === 'runtime_ready') return 'Jugable'
  if (game.runtimeStatus === 'runtime_partial') return 'Experimental'
  if (game.runtimeStatus === 'preset_only') return 'Plantilla'
  return 'No listo'
}

export function offlineLabel(game: AdminGameCatalogItem) {
  if (game.offlineStatus === 'offline_ready') return 'Offline listo'
  if (game.offlineStatus === 'offline_partial') return 'Offline parcial'
  return 'Offline pendiente'
}

export function isPlayableNow(game: AdminGameCatalogItem) {
  return READY_STATUSES.has(game.runtimeStatus)
}

export function usesLocationRadius(game: AdminGameCatalogItem) {
  return (
    game.category === 'gps' ||
    game.category === 'compass' ||
    game.category === 'photo' ||
    game.category === 'team' ||
    game.completionMethod === 'proximity' ||
    game.completionMethod === 'hold' ||
    game.completionMethod === 'bearing'
  )
}

export function normalizeDifficultyForEditor(value: unknown) {
  const raw = String(value ?? '')
    .trim()
    .toLowerCase()

  if (raw === 'easy' || raw === 'facil' || raw === 'fácil' || raw === '1') {
    return 'easy'
  }

  if (
    raw === 'hard' ||
    raw === 'dificil' ||
    raw === 'difícil' ||
    raw === '3' ||
    raw === '4' ||
    raw === '5'
  ) {
    return 'hard'
  }

  return 'normal'
}

export function isValidFixedCircuitConfig(config: Record<string, unknown>) {
  if (config.pattern_mode !== 'fixed') return true
  if (!Array.isArray(config.path_cells)) return false
  if (config.path_cells.length < 4) return false

  const rows = Math.max(4, Math.min(7, Number(config.grid_rows || 6)))

  const cols = Math.max(4, Math.min(7, Number(config.grid_cols || 6)))

  const seen = new Set<string>()
  let previous: [number, number] | null = null

  for (const rawCell of config.path_cells) {
    const cell = String(rawCell)

    if (!/^\d+:\d+$/.test(cell)) return false
    if (seen.has(cell)) return false

    const [row, col] = cell.split(':').map(Number)

    if (row < 0 || row >= rows || col < 0 || col >= cols) {
      return false
    }

    if (previous && Math.abs(row - previous[0]) + Math.abs(col - previous[1]) !== 1) {
      return false
    }

    seen.add(cell)
    previous = [row, col]
  }

  return true
}

export function isValidTiltMazeConfig(config: Record<string, unknown>) {
  const rows = Number(config.grid_rows ?? 9)

  const cols = Number(config.grid_cols ?? 9)

  const timeLimit = Number(config.time_limit_s ?? 75)

  const lives = Number(config.lives ?? 3)

  return (
    Number.isInteger(rows) &&
    rows >= 5 &&
    rows <= 25 &&
    Number.isInteger(cols) &&
    cols >= 5 &&
    cols <= 25 &&
    Number.isInteger(timeLimit) &&
    timeLimit >= 20 &&
    timeLimit <= 180 &&
    Number.isInteger(lives) &&
    lives >= 1 &&
    lives <= 5
  )
}

export function isValidPlaceMosaicConfig(config: Record<string, unknown>) {
  const image = String(config.image_data_url || '').trim()

  const imageValid =
    image.length <= 600000 &&
    (image.startsWith('data:image/jpeg;base64,') ||
      image.startsWith('data:image/png;base64,') ||
      image.startsWith('data:image/webp;base64,'))

  const gridSize = Number(config.grid_size ?? config.grid_cols ?? 3)

  if (!imageValid || !Number.isInteger(gridSize) || gridSize < 2 || gridSize > 4) {
    return false
  }

  // 6/12: la pregunta del lugar va siempre.
  const question = String(config.final_question || '').trim()

  const choices = Array.isArray(config.final_choices)
    ? config.final_choices.map((item) => String(item).trim()).filter(Boolean)
    : []

  const correctIndex = Number(config.final_correct_index ?? 0)

  return (
    question.length >= 3 &&
    choices.length >= 2 &&
    choices.length <= 4 &&
    Number.isInteger(correctIndex) &&
    correctIndex >= 0 &&
    correctIndex < choices.length
  )
}

export function normalizeCopy(value: unknown) {
  return String(value || '')
    .trim()
    .toLocaleLowerCase()
}

export function shouldReplaceGeneratedGameTitle(value: unknown) {
  const title = normalizeCopy(value)

  if (!title) return true
  if (/^new node(?:\s+\d+)?$/.test(title)) return true
  if (/^nuevo nodo(?:\s+\d+)?$/.test(title)) return true

  return new Set([
    'restaurar el circuito',
    'matriz de circuitos',
    'código secuencial',
    'codigo secuencial',
    'la clave del tríptico',
    'la clave del triptico',
    'mosaico del lugar',
    'laberinto de equilibrio',
  ]).has(title)
}

export function shouldReplaceSequenceTitle(value: unknown) {
  return shouldReplaceGeneratedGameTitle(value)
}

export function shouldReplacePlaceMosaicTitle(value: unknown) {
  return shouldReplaceGeneratedGameTitle(value)
}

export function isLegacySequenceCopy(value: unknown) {
  const content = normalizeCopy(value)

  if (!content) return true

  return (
    content.includes('memoriza la secuencia') ||
    content.includes('memoriza la ruta de energía') ||
    content.includes('memoriza la ruta de energia') ||
    content.includes('busca el punto marcado') ||
    content === 'ordena las fichas para reconstruir el código.' ||
    content === 'ordena las fichas para reconstruir el codigo.'
  )
}

export function isLegacySequenceHint(value: unknown) {
  const hint = normalizeCopy(value)

  if (!hint) return true

  return (
    hint.includes('memoriza la secuencia') ||
    hint.includes('recuerda el orden en el que encontraste')
  )
}

export function isExperimentalOrPlanned(game: AdminGameCatalogItem) {
  return !isPlayableNow(game)
}

export function normalizeMessage(value: unknown, fallback: string) {
  const raw = String(value || '').trim()
  if (!raw) return fallback
  return LEGACY_MESSAGE_FALLBACKS[raw] || raw
}

// Juegos con editor propio: `custom_editor` en el registro. El componente
// concreto se cablea en AdminGameEditor.tsx (CUSTOM_EDITOR_COMPONENTS).
export const CUSTOM_GAME_EDITOR_IDS = new Set(
  registryGames.filter((game) => game.custom_editor).map((game) => game.id)
)

export function hasCustomGameEditor(game: AdminGameCatalogItem) {
  return CUSTOM_GAME_EDITOR_IDS.has(game.id)
}

/**
 * Campos que el editor genérico enseñaba para un juego pero que NADIE lee: ni
 * el servidor (minigames.py) ni el móvil. Se esconden del panel; los valores
 * ya guardados en nodos existentes NO se borran (siguen en la config).
 * - pulso_hierro / logic_circuit / spark_radar: `difficulty` no cambia nada.
 *   El servidor siempre manda filas, columnas, recorrido, errores y ritmo ya
 *   resueltos (circuito) o no la emite (Caza-Señales); Pulso de hierro no la lee.
 */
export const GUIDED_KEYS_SIN_EFECTO: Record<string, ReadonlySet<string>> = {
  logic_circuit: new Set(['difficulty']),
}

export function guidedConfigKeysForGame(game: AdminGameCatalogItem, config: Record<string, unknown>) {
  const registryGame = getRegistryGame(game.id)

  // hide_guided_keys: el juego edita todo en su editor propio.
  if (registryGame?.hide_guided_keys) {
    return []
  }

  const keys = new Set<string>()

  if (game.category === 'compass' || game.completionMethod === 'bearing') {
    for (const key of ['target_bearing_deg', 'tolerance_deg', 'hold_ms']) {
      if (key in config) keys.add(key)
    }
  }

  if (game.category === 'logic' || game.completionMethod === 'puzzle') {
    for (const key of ['grid_cols', 'grid_rows', 'difficulty']) {
      if (key in config) keys.add(key)
    }
  }

  // extra_guided_keys (registro): campos planos de un juego concreto que el
  // editor genérico ya sabe renderizar, sin necesidad de un editor propio
  // (p. ej. los knobs pulso_* de "Pulso de hierro").
  for (const key of registryGame?.extra_guided_keys || []) {
    if (key in config || CONFIG_FIELD_META[key]?.defecto !== undefined) keys.add(key)
  }

  if (game.completionMethod === 'manual_code') {
    for (const key of ['expected_code', 'difficulty']) {
      if (key in config) keys.add(key)
    }
  }

  if (game.completionMethod === 'sequence') {
    for (const key of ['sequence', 'difficulty']) {
      if (key in config) keys.add(key)
    }
  }

  const sinEfecto = GUIDED_KEYS_SIN_EFECTO[game.id]

  return Array.from(keys).filter(
    (key) => !TECHNICAL_CONFIG_KEYS.has(key) && !(sinEfecto && sinEfecto.has(key))
  )
}

export function slugOf(value: unknown) {
  return (
    String(value || 'item')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'objeto_saga'
  )
}

export function fallbackCode(stage: StageLike) {
  const config = configOf(stage)
  const raw = String(
    stage.fallback_code ||
      stage.physical_fallback_code ||
      config.success_code ||
      config.fallback_code ||
      ''
  )
  if (raw) return raw.toUpperCase()
  const n = nodeNumber(stage) || '00'
  return `SAGA-${n.padStart(2, '0')}`
}

export function qrKindForGame(game: AdminGameCatalogItem): PhysicalQrKind {
  return QR_KIND_BY_GAME_ID[game.id] || normalizeQrKind('collectible')
}

export function qrGameForKind(kind: PhysicalQrKind): AdminGameCatalogItem {
  return getAdminGame(QR_GAME_BY_KIND[kind])
}

export function qrLabel(stage: StageLike) {
  return String(stage.physical_item_label || stage.title || 'Objeto SAGA')
}

export function qrItemId(stage: StageLike) {
  return String(stage.physical_item_id || slugOf(stage.id || stage.node_id || qrLabel(stage)))
}

/** Código propuesto a un nodo que aún no tiene: estable mientras dure la sesión del panel. */
const payloadPropuesto = new Map<string, string>()

/**
 * El código de la pegatina del nodo.
 *
 * Si no tiene, se propone uno corto al azar (shared/qrPayload.ts) en vez de
 * `SAGA1:ITEM:<id>:<título>`: ese llevaba el nombre del sitio dentro, salía
 * más denso por las tildes y se podía deducir del nodo.
 */
export function qrPayload(stage: StageLike) {
  if (stage.qr_payload) return String(stage.qr_payload)
  const clave = String(stage.id ?? stage.node_id ?? qrLabel(stage))
  let propuesto = payloadPropuesto.get(clave)
  if (!propuesto) {
    propuesto = generarPayloadQr()
    payloadPropuesto.set(clave, propuesto)
  }
  return propuesto
}

export function qrDesignFromConfig(config: Record<string, unknown>): QrCardDesign {
  const preset = String(config.qr_card_preset || 'clean')

  const shape = String(config.qr_card_shape || 'rounded')

  const accent = String(config.qr_card_accent || '#2563eb')

  const imageDataUrl = String(config.qr_card_image_data_url || '')

  return {
    preset: preset === 'dark' || preset === 'photo' ? preset : 'clean',
    shape: shape === 'square' ? 'square' : 'rounded',
    accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#2563eb',
    imageDataUrl,
  }
}

export function formatConfigValue(value: unknown): string {
  if (Array.isArray(value)) return value.join(', ')
  if (value === undefined || value === null) return ''
  return String(value)
}

export function parseConfigValue(key: string, value: string): unknown {
  const meta = CONFIG_FIELD_META[key]
  if (meta?.type === 'number') {
    const parsed = Number(value)
    const rounded = Number.isFinite(parsed) ? parsed : 0
    // El círculo de búsqueda de mapa mudo se clampa aquí: por debajo de 150 m
    // deja de ser "mudo" (casi apunta al pin) y por encima de 400 m la
    // búsqueda se vuelve impracticable a pie.
    if (key === 'search_radius_m') return Math.min(400, Math.max(150, rounded))
    return rounded
  }
  if (meta?.type === 'boolean') {
    return value === 'true'
  }
  if (meta?.type === 'sequence') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return value
}

