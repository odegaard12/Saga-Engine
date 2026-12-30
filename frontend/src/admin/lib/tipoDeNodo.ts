import { textoAlLlegar } from '../../shared/gameRegistry'
import { generarPayloadQr } from '../../shared/qrPayload'
import type { SavedPhysicalQrCard } from '../components/PhysicalQrCardsPanel'
import type { AdminReactOverviewStage } from './adminApi'
import { getDefaultAdminStagePatchForGame } from './gameCatalog'
import { savedFallbackCode } from './stageFields'
import { shouldReplaceGeneratedGameTitle } from '../components/guided-editor/guidedEditorUtils'

function clearPhysicalFields(stage: AdminReactOverviewStage): AdminReactOverviewStage {
  const next = { ...(stage as unknown as Record<string, unknown>) }

  delete next.physical_node_kind
  delete next.physical_qr
  delete next.qr_payload
  delete next.physical_item_id
  delete next.physical_item_label
  delete next.physical_item_kind
  delete next.is_map_collectible

  const config =
    next.config && typeof next.config === 'object'
      ? { ...(next.config as Record<string, unknown>) }
      : {}
  delete config.is_map_collectible
  delete config.physical_item_id
  delete config.physical_item_label
  delete config.game_id
  delete config.game_title
  delete config.success_code
  delete config.fallback_code

  next.config = config
  next._type_choice_done = true
  next._clear_physical_fields = true

  return next as unknown as AdminReactOverviewStage
}

function buildFallbackCodeForPhysicalStage(stage: AdminReactOverviewStage) {
  // Primero el código que el nodo ya tiene guardado (aunque viva en `answer` o en
  // el propio nodo y no en `config`); solo si no hay ninguno, el sugerido.
  const existing = savedFallbackCode(stage)
  if (existing) return existing

  // Antes se sugería `SAGA-01`, `SAGA-02`…: con saber el número del nodo se
  // podía teclear el respaldo sin buscar nada. Ahora uno al azar, el mismo
  // para este nodo mientras el panel esté abierto (se calcula en cada render).
  const clave = String(stage.id ?? stage.index ?? '')
  let sugerido = respaldoSugerido.get(clave)
  if (!sugerido) {
    sugerido = generarPayloadQr()
    respaldoSugerido.set(clave, sugerido)
  }
  return sugerido
}

const respaldoSugerido = new Map<string, string>()

function slugifyPhysicalValue(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80)
}

function tarjetaPorDefecto(stage: AdminReactOverviewStage): SavedPhysicalQrCard {
  const record = stage as unknown as Record<string, unknown>
  const physicalQr =
    record.physical_qr && typeof record.physical_qr === 'object'
      ? (record.physical_qr as Partial<SavedPhysicalQrCard>)
      : {}

  const label = String(
    record.physical_item_label || physicalQr.label || stage.title || 'Objeto SAGA'
  ).trim()

  const itemId = String(
    record.physical_item_id || physicalQr.item_id || slugifyPhysicalValue(label) || 'objeto_saga'
  ).trim()

  // Código corto al azar: el de antes llevaba el título del nodo dentro
  // (tildes = código más denso; y el nombre del sitio, legible por cualquiera)
  // y se podía deducir. Ver shared/qrPayload.ts. Los existentes no se tocan.
  const payload = physicalQr.payload || String(record.qr_payload || '') || generarPayloadQr()

  return {
    item_id: itemId,
    label,
    kind: 'collectible',
    payload,
    card_text:
      physicalQr.card_text ||
      `${label}\nColeccionable\nEscanea esta tarjeta en SAGA.`,
    updated_at: physicalQr.updated_at || new Date().toISOString(),
  }
}

const TEXTO_SIN_ESCRIBIR = 'Escribe aquí el texto o pista que se mostrará al jugador en este nodo.'

/** Lo que ya había escrito el organizador en el nodo (no el texto de relleno), o el de repuesto. */
function textoPropio(stage: AdminReactOverviewStage, repuesto: string): string {
  const texto = String((stage as { content?: unknown }).content || '').trim()
  return texto && texto !== TEXTO_SIN_ESCRIBIR ? texto : repuesto
}

/** Los cuatro tipos que se eligen al crear un nodo (ventanita del mapa). */
export type TipoDeNodoNuevo = 'llegada' | 'minijuego' | 'coleccionable' | 'qr'

/**
 * El nodo con el tipo elegido aplicado: al crearlo desde la ventanita del mapa y al cambiarle el tipo a uno que ya está.
 */
export function etapaConTipo(stage: AdminReactOverviewStage, tipo: TipoDeNodoNuevo): AdminReactOverviewStage {
  if (tipo === 'llegada') {
    const baseCheckpoint = getDefaultAdminStagePatchForGame('simple_checkpoint')
    const cleared = clearPhysicalFields(stage) as unknown as Record<string, unknown>

    return {
      ...cleared,
      ...baseCheckpoint,
      type: baseCheckpoint.type,
      label: 'Llegada',
      icon: baseCheckpoint.icon,
      title: stage.title || 'Punto de control',
      game_type: 'simple_checkpoint',
      game_template_id: 'simple_checkpoint',
      game_family: baseCheckpoint.type,
      entry_mode: 'gps',
      completion_method: 'proximity',
      require_proximity: true,
      content: textoPropio(stage, TEXTO_SIN_ESCRIBIR),
      config: {
        ...((cleared.config as Record<string, unknown>) || {}),
        ...((baseCheckpoint.config as Record<string, unknown>) || {}),
        is_map_collectible: false,
        game_id: 'simple_checkpoint',
        game_title: 'Checkpoint',
        objective: 'checkpoint',
        completion_method: 'proximity',
      },
      _clear_physical_fields: true,
      _type_choice_done: true,
    } as unknown as AdminReactOverviewStage
  }

  if (tipo === 'minijuego') {
    const cleared = clearPhysicalFields(stage) as unknown as Record<string, unknown>
    const clearedConfig =
      cleared.config && typeof cleared.config === 'object'
        ? (cleared.config as Record<string, unknown>)
        : {}

    const wasCheckpoint =
      clearedConfig.game_id === 'simple_checkpoint' ||
      cleared.game_type === 'simple_checkpoint' ||
      cleared.game_template_id === 'simple_checkpoint'

    if (wasCheckpoint) {
      // Al pasar de checkpoint a minijuego, aplicar un juego real por defecto
      // para que no se quede atrapado en la identidad de checkpoint.
      const baseGame = getDefaultAdminStagePatchForGame('logic_circuit')
      return {
        ...cleared,
        ...baseGame,
        title: stage.title || baseGame.label,
        intro_body: textoAlLlegar(stage),
        game_type: 'logic_circuit',
        game_template_id: 'logic_circuit',
        game_family: baseGame.type,
        _clear_physical_fields: true,
        _type_choice_done: true,
      } as unknown as AdminReactOverviewStage
    }

    return cleared as unknown as AdminReactOverviewStage
  }

  if (tipo === 'coleccionable') {
    const baseCheckpoint = getDefaultAdminStagePatchForGame('simple_checkpoint')
    return {
      ...(stage as unknown as Record<string, unknown>),
      type: baseCheckpoint.type,
      label: 'Coleccionable de mapa',
      title: shouldReplaceGeneratedGameTitle(stage.title) ? 'Objeto coleccionable' : stage.title,
      physical_qr: null,
      physical_node_kind: 'collectible',
      physical_item_kind: 'collectible',
      physical_item_id: (stage as any).physical_item_id || 'objeto_mapa',
      physical_item_label: (stage as any).physical_item_label || 'Objeto de mapa',
      game_family: 'physical_qr',
      game_type: 'qr_collectible',
      game_template_id: 'qr_collectible',
      entry_mode: 'gps',
      completion_method: 'proximity',
      require_proximity: true,
      qr_payload: '',
      fallback_code: buildFallbackCodeForPhysicalStage(stage),
      physical_fallback_code: buildFallbackCodeForPhysicalStage(stage),
      config: {
        ...((stage as any).config || {}),
        is_map_collectible: true,
        completion_method: 'proximity',
        game_id: 'qr_collectible',
        game_title: 'Objeto de mapa',
      },
      messages: {
        hint: 'Acércate para recoger este objeto.',
        gps_unavailable: 'Activa GPS para poder recoger el objeto.',
        locked: 'Muévete al punto para recoger el objeto.',
      },
      content: textoPropio(stage, 'Un objeto coleccionable se encuentra en esta ubicación. Acércate para recogerlo.'),
      description: 'Objeto coleccionable de mapa.',
      _type_choice_done: true,
    } as unknown as AdminReactOverviewStage
  }

  const card = tarjetaPorDefecto(stage)
  return {
    ...(stage as unknown as Record<string, unknown>),
    physical_qr: card,
    physical_node_kind: 'collectible',
    physical_item_kind: 'collectible',
    qr_payload: card.payload,
    physical_item_id: card.item_id,
    physical_item_label: card.label,
    game_family: 'physical_qr',
    game_type: 'qr_collectible',
    game_template_id: 'qr_collectible',
    entry_mode: 'qr',
    completion_method: 'qr_scan',
    require_proximity: false,
    fallback_code: buildFallbackCodeForPhysicalStage(stage),
    physical_fallback_code: buildFallbackCodeForPhysicalStage(stage),
    config: {
      ...((stage as any).config || {}),
      is_map_collectible: false,
      completion_method: 'qr_scan',
      game_id: 'qr_collectible',
      game_title: 'Pegatina QR',
    },
    _type_choice_done: true,
  } as unknown as AdminReactOverviewStage
}
