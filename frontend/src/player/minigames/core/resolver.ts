import type {
  BearingHuntConfig,
  CircuitMatrixConfig,
  SignalHuntConfig,
  MotionChallengeConfig,
} from './family-types'
import type { MinigameFamily, MinigameVersion } from './types'

import { bearingHuntDefinition } from '../families/bearingHunt/definition'
import { circuitMatrixDefinition } from '../families/circuitMatrix/definition'
import { signalHuntDefinition } from '../families/signalHunt/definition'
import { motionChallengeDefinition } from '../families/motionChallenge/definition'
import { wordTrapDefinition } from '../families/wordTrap/definition'
import type { WordTrapConfig } from './family-types'

export type MinigameCompatibility = 'native'

export interface ResolveMinigameInput {
  type?: string | null
  version?: string | null
  config?: unknown
}

export type ResolvedCircuitMatrixMinigame = {
  family: 'circuit_matrix'
  type: 'circuit_matrix'
  version: 'v1'
  compatibility: MinigameCompatibility
  label: string
  definition: typeof circuitMatrixDefinition
  config: CircuitMatrixConfig
}

export type ResolvedBearingHuntMinigame = {
  family: 'bearing_hunt'
  type: 'bearing_hunt'
  version: 'v1'
  compatibility: MinigameCompatibility
  label: string
  definition: typeof bearingHuntDefinition
  config: BearingHuntConfig
}

export type ResolvedSignalHuntMinigame = {
  family: 'signal_hunt'
  type: 'signal_hunt'
  version: 'v1'
  compatibility: MinigameCompatibility
  label: string
  definition: typeof signalHuntDefinition
  config: SignalHuntConfig
}

export type ResolvedMotionChallengeMinigame = {
  family: 'motion_challenge'
  type: 'motion_challenge'
  version: 'v1'
  compatibility: MinigameCompatibility
  label: string
  definition: typeof motionChallengeDefinition
  config: MotionChallengeConfig
}

export type ResolvedWordTrapMinigame = {
  family: 'word_trap'
  type: 'word_trap'
  version: 'v1'
  compatibility: MinigameCompatibility
  label: string
  definition: typeof wordTrapDefinition
  config: WordTrapConfig
}

export type ResolvedMinigame =
  | ResolvedCircuitMatrixMinigame
  | ResolvedBearingHuntMinigame
  | ResolvedSignalHuntMinigame
  | ResolvedMotionChallengeMinigame
  | ResolvedWordTrapMinigame

function asObject<T>(value: unknown): Partial<T> {
  return value && typeof value === 'object' ? (value as Partial<T>) : {}
}

function normalizeVersion(value?: string | null): MinigameVersion {
  return value === 'v1' ? 'v1' : 'v1'
}

export function isNativeMinigameFamily(value: string): value is MinigameFamily {
  return (
    value === 'circuit_matrix' ||
    value === 'bearing_hunt' ||
    value === 'signal_hunt' ||
    value === 'motion_challenge' ||
    value === 'word_trap'
  )
}

function resolveCircuitMatrixNative(input: ResolveMinigameInput): ResolvedCircuitMatrixMinigame {
  const config: CircuitMatrixConfig = {
    ...circuitMatrixDefinition.default_config,
    ...asObject<CircuitMatrixConfig>(input.config),
  }

  return {
    family: 'circuit_matrix',
    type: 'circuit_matrix',
    version: normalizeVersion(input.version),
    compatibility: 'native',
    label:
      config.game_id === 'sequence_code'
        ? 'Eco rítmico'
        : config.game_id === 'place_mosaic'
          ? 'Mosaico del lugar'
          : config.game_id === 'tilt_maze'
            ? 'Laberinto de equilibrio'
            : circuitMatrixDefinition.label,
    definition: circuitMatrixDefinition,
    config,
  }
}

function resolveBearingHuntNative(input: ResolveMinigameInput): ResolvedBearingHuntMinigame {
  return {
    family: 'bearing_hunt',
    type: 'bearing_hunt',
    version: normalizeVersion(input.version),
    compatibility: 'native',
    label: bearingHuntDefinition.label,
    definition: bearingHuntDefinition,
    config: {
      ...bearingHuntDefinition.default_config,
      ...asObject<BearingHuntConfig>(input.config),
    },
  }
}

function resolveSignalHuntNative(input: ResolveMinigameInput): ResolvedSignalHuntMinigame {
  return {
    family: 'signal_hunt',
    type: 'signal_hunt',
    version: normalizeVersion(input.version),
    compatibility: 'native',
    label: signalHuntDefinition.label,
    definition: signalHuntDefinition,
    config: {
      ...signalHuntDefinition.default_config,
      ...asObject<SignalHuntConfig>(input.config),
    },
  }
}

function resolveMotionChallengeNative(
  input: ResolveMinigameInput
): ResolvedMotionChallengeMinigame {
  return {
    family: 'motion_challenge',
    type: 'motion_challenge',
    version: normalizeVersion(input.version),
    compatibility: 'native',
    label: motionChallengeDefinition.label,
    definition: motionChallengeDefinition,
    config: {
      ...motionChallengeDefinition.default_config,
      ...asObject<MotionChallengeConfig>(input.config),
    },
  }
}

function resolveWordTrapNative(input: ResolveMinigameInput): ResolvedWordTrapMinigame {
  return {
    family: 'word_trap',
    type: 'word_trap',
    version: normalizeVersion(input.version),
    compatibility: 'native',
    label: wordTrapDefinition.label,
    definition: wordTrapDefinition,
    config: {
      ...wordTrapDefinition.default_config,
      ...asObject<WordTrapConfig>(input.config),
    },
  }
}

function resolveNativeMinigame(
  input: ResolveMinigameInput & { type: MinigameFamily }
): ResolvedMinigame {
  if (input.type === 'circuit_matrix') {
    return resolveCircuitMatrixNative(input)
  }

  if (input.type === 'bearing_hunt') {
    return resolveBearingHuntNative(input)
  }

  if (input.type === 'motion_challenge') {
    return resolveMotionChallengeNative(input)
  }

  if (input.type === 'word_trap') {
    return resolveWordTrapNative(input)
  }

  return resolveSignalHuntNative(input)
}
/**
 * 6/12: juegos retirados (Relevo de equipo, Desafío de audio, Caza de rumbo). Un nodo guardado con ellos se juega con su
 * sustituto, igual que en el servidor (minigames.alias_de_juego): llegar al punto, Eco rítmico y Faros.
 */
export function aliasDeJuego(tipo: string, config: unknown): { type: string; config: unknown } {
  const cfg = asObject<Record<string, unknown>>(config)
  const gid = String(cfg.game_id || '').trim().toLowerCase()
  if (gid === 'team_relay' || (tipo === 'signal_hunt' && cfg.objective === 'team_relay')) {
    return {
      type: 'signal_hunt',
      config: { ...cfg, game_id: 'simple_checkpoint', objective: 'checkpoint', completion_method: 'proximity' },
    }
  }
  if (gid === 'audio_challenge' || tipo === 'audio_challenge') {
    return {
      type: 'circuit_matrix',
      config: { ...cfg, objective: 'sequence_order', game_id: 'sequence_code', completion_method: 'sequence' },
    }
  }
  if (gid === 'bearing_hunt' || (tipo === 'bearing_hunt' && gid !== 'rumbo_doble' && !Array.isArray(cfg.targets))) {
    const lista = Array.isArray(cfg.target_sequence_deg) ? cfg.target_sequence_deg : []
    const rumbos = lista.length ? lista : [cfg.target_bearing_deg ?? 90]
    return {
      type: 'bearing_hunt',
      config: {
        ...cfg,
        objective: 'bearing_sequence',
        game_id: 'rumbo_doble',
        targets: rumbos.slice(0, 3).map((r, i) => ({ label: `Objetivo ${i + 1}`, bearing_deg: Number(r) || 0 })),
      },
    }
  }
  return { type: tipo, config }
}

export function resolveMinigame(input: ResolveMinigameInput): ResolvedMinigame | null {
  const crudo = String(input.type || '')
    .trim()
    .toLowerCase()
  if (!crudo) return null
  const alias = aliasDeJuego(crudo, input.config)
  const type = alias.type
  input = { ...input, config: alias.config }

  if (isNativeMinigameFamily(type)) {
    return resolveNativeMinigame({
      ...input,
      type,
    })
  }
  return null
}
