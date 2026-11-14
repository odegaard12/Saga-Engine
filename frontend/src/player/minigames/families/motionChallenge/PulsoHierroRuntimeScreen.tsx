import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { cabeceraRepetida } from '../../core/cabecera'
import type { PlayerStage } from '../../../../types/player'
import type { ResolvedMotionChallengeMinigame } from '../../core/resolver'
import { useI18n } from '../../../../i18n/useI18n'
import { useRegenerarAoOcultar } from '../../core/useRegenerarAoOcultar'
import { crearReproductorDeTonos } from '../../core/tonos'
import { useTextos } from '../../core/useTextos'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import { haptics, sounds } from '../../../utils/haptics'
import { avisarPeticionDePermisoPropia } from '../../../utils/permissionPromptGuard'
import { registrarEvidencia } from '../../../avance/evidencia'
import { partidasGuardadas } from '../../core/partidasGuardadas'
import {
  ESPERA_SENSOR_MUDO_MS,
  marcarModoAlternativo,
  PENALIZACION_MODO_ALTERNATIVO_LENTO_MS,
  penalizacionDelModo,
  puedeUsarModoAlternativo,
  type EstadoDelSensor,
} from '../../core/modoAlternativo'

interface Props {
  resolved: ResolvedMotionChallengeMinigame
  stage: PlayerStage
  helperText: string
  submitting: boolean
  /** `penaltyMs`: el minuto del modo táctil, si se jugó así. */
  onWin: (penaltyMs?: number) => Promise<void>
  /** 30/10: el reloj del nodo arranca en «Empezar», no al abrir (las reglas no cuentan). */
  onComezar?: () => void
}

/**
 * "Pulso de hierro" (owner-approved): reto de dos manos a la vez, cada una
 * con su propio sensor/entrada -es lo que lo hace de verdad más difícil que
 * el resto del catálogo, no solo un número más alto-.
 *
 * - Una mano SUJETA el móvil lo más quieto posible: se mide la varianza del
 *   acelerómetro en una ventana deslizante y tiene que quedarse por debajo
 *   de `pulso_stability_variance_max`. Es motionChallenge invertido -aquí
 *   la quietud es el objetivo, no el movimiento (ver RuntimeScreen.tsx de
 *   esta misma familia)-.
 * - La otra mano repite una secuencia de colores tipo Simón Dice
 *   (el antiguo Simón, sequenceCode/, adaptada) que crece cada ronda.
 *
 * Los dos streams corren A LA VEZ y todo el rato, no solo durante una fase:
 * si la quietud se rompe en cualquier momento -incluso mientras se observa
 * la secuencia-, se reinicia SOLO la ronda de toques en curso (el jugador
 * vuelve a "estabilizar" antes de que la secuencia se repita), nunca la
 * partida entera. Unos pocos reinicios por temblor natural de la mano son
 * parte esperada del diseño -por eso el suelo de anti-trampas
 * (`_suelo_pulso_hierro`, backend/app/runtime/anti_cheat.py) se calcula
 * SOLO con el tiempo de toque real, sin sumar nada por estabilización: es
 * un mínimo físico, no la duración esperada de una partida real.
 */

type Phase = 'ready' | 'stabilizing' | 'showing' | 'input' | 'success' | 'blocked'

type SagaDeviceMotionEvent = Event & {
  acceleration?: { x: number | null; y: number | null; z: number | null } | null
  accelerationIncludingGravity?: { x: number | null; y: number | null; z: number | null } | null
}

/** El nombre de cada pad sale de `textos.coloresDePulso` (mismo orden), en el idioma del jugador. */
const ALL_PADS = [
  { id: 0, base: '#15803d', lit: '#4ade80', tone: 329.6 },
  { id: 1, base: '#b91c1c', lit: '#f87171', tone: 261.6 },
  { id: 2, base: '#1d4ed8', lit: '#60a5fa', tone: 220.0 },
  { id: 3, base: '#b45309', lit: '#fbbf24', tone: 392.0 },
  { id: 4, base: '#6d28d9', lit: '#c4b5fd', tone: 293.7 },
  { id: 5, base: '#0e7490', lit: '#67e8f9', tone: 349.2 },
]

/** Ventana de muestras de acelerómetro sobre la que se mide la varianza. */
const STABILITY_WINDOW_SAMPLES = 16
/** Tiempo que hay que aguantar por debajo del umbral para (re)entrar en juego. */
const STABILIZE_HOLD_MS = 700

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number(value)
  const n = Number.isFinite(parsed) ? Math.round(parsed) : fallback
  return Math.max(min, Math.min(max, n))
}

function clampFloat(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number(value)
  const n = Number.isFinite(parsed) ? parsed : fallback
  return Math.max(min, Math.min(max, n))
}

function getMotionMagnitude(event: SagaDeviceMotionEvent): number | null {
  const reading = event.accelerationIncludingGravity || event.acceleration
  const x = reading?.x
  const y = reading?.y
  const z = reading?.z
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') return null
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null
  return Math.sqrt(x * x + y * y + z * z)
}

async function requestMotionPermission(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  const ctor = (
    window as unknown as {
      DeviceMotionEvent?: { requestPermission?: () => Promise<'granted' | 'denied'> }
    }
  ).DeviceMotionEvent

  if (typeof ctor?.requestPermission === 'function') {
    avisarPeticionDePermisoPropia()
    const result = await ctor.requestPermission()
    return result === 'granted'
  }

  return 'DeviceMotionEvent' in window || 'ondevicemotion' in window
}

/** Secuencia determinista para esta ronda: mismo seed -> misma secuencia siempre. */
function buildRoundPattern(seed: string, roundIndex: number, length: number, padCount: number): number[] {
  let hash = 2166136261
  const full = `${seed}::round${roundIndex}`
  for (let i = 0; i < full.length; i++) {
    hash ^= full.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const out: number[] = []
  let state = hash >>> 0
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    out.push(state % padCount)
  }
  return out
}

/**
 * 5/11: fallar suma tiempo y los fallos sobreviven a cerrar o recargar. 15/11 (decisión del organizador): 10 s, la unidad común
 * de todos los juegos (antes 5 s). Falla quien se equivoca de ficha, se queda sin tiempo de tocar o MUEVE el móvil.
 */
export const PULSO_PENALIZACION_POR_FALLO_MS = 10_000
/** El medidor de quietud llega hasta este múltiplo del umbral: la zona verde ocupa 1/ESCALA de la barra. */
const ESCALA_MEDIDOR = 2
const fallosPorNodo = partidasGuardadas<number>('pulso_hierro')

export function PulsoHierroRuntimeScreen({ resolved, stage, submitting, onWin, onComezar }: Props) {
  const { t } = useI18n()
  const textos = useTextos()
  const pulso = textos.pulso
  const cfg = resolved.config as Record<string, unknown>

  /**
   * UN solo contexto de audio para todas las notas (ver `core/tonos.ts`): cada
   * nota creaba el suyo y el móvil dejaba de sonar a mitad de secuencia.
   */
  const [tonos] = useState(() => crearReproductorDeTonos())
  useEffect(() => () => tonos.cerrar(), [tonos])

  // Revisión 19/10: la semilla era sólo el id del nodo, así que al rearmar el
  // juego tras salir de la app (otra `key`) las rondas salían idénticas a las
  // ya vistas. Ahora es nueva en cada montaje.
  const [seed] = useState(
    () => `${String(stage?.id || stage?.title || 'pulso-hierro')}:${Date.now()}:${Math.random()}`
  )

  const startLength = clampInt(cfg.pulso_start_length, 3, 2, 6)
  const targetRounds = clampInt(cfg.pulso_target_rounds, 6, 3, 10)
  const growth = clampInt(cfg.pulso_growth_per_round, 1, 0, 3)
  const varianceMax = clampFloat(cfg.pulso_stability_variance_max, 0.9, 0.2, 3)
  const tapWindowMs = clampInt(cfg.pulso_tap_window_ms, 2600, 1200, 5000)
  const padCount = clampInt(cfg.pulso_pad_count, 4, 3, 6)
  const allowFallback = (cfg.allow_touch_fallback as boolean) !== false
  const useVibration = (cfg.use_vibration as boolean) !== false
  const soundEnabled = useVibration

  const PADS = useMemo(() => ALL_PADS.slice(0, padCount), [padCount])

  const [phase, setPhase] = useState<Phase>('ready')
  const [round, setRound] = useState(0)
  const [activePad, setActivePad] = useState<number | null>(null)
  const [inputIndex, setInputIndex] = useState(0)
  const [message, setMessage] = useState(t('player.minigames.pulsoHierro.holdSteady'))
  const [resets, setResets] = useState(0)
  // Quietud en vivo: varianza medida / umbral (<= 1 = zona verde). Sólo se actualiza con sensor y reto en marcha.
  const [quietud, setQuietud] = useState(0)
  const quietudRef = useRef(0)
  const [fallbackMode, setFallbackMode] = useState(false)
  const [sensorDenied, setSensorDenied] = useState(false)
  // El modo táctil sólo se ofrece con el sensor ausente, mudo o denegado
  // (ver core/modoAlternativo.ts), y cuesta un minuto.
  const [estadoSensor, setEstadoSensor] = useState<EstadoDelSensor>('sin_comprobar')
  const ofrecerTactil = puedeUsarModoAlternativo(estadoSensor, allowFallback)
  const lecturasRef = useRef(0)

  const phaseRef = useRef<Phase>('ready')
  const wonRef = useRef(false)
  const claveNodo = String(stage?.id ?? '')
  const fallosRef = useRef(fallosPorNodo.get(claveNodo) ?? 0)
  const [fallos, setFallos] = useState(fallosRef.current)
  const timersRef = useRef<number[]>([])
  const sampleBufferRef = useRef<number[]>([])
  const stableSinceRef = useRef<number | null>(null)
  const tapTimeoutRef = useRef<number | null>(null)

  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
    if (tapTimeoutRef.current !== null) {
      window.clearTimeout(tapTimeoutRef.current)
      tapTimeoutRef.current = null
    }
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  const sequence = useMemo(
    () => buildRoundPattern(seed, round, startLength + round * growth, padCount),
    [seed, round, startLength, growth, padCount]
  )

  // Sólo hay secuencia que apuntar mientras se enseña o se repite: en las reglas,
  // mientras se estabiliza el móvil o tras ganar no hay nada que hacer trampa.
  useSinRetoEnPantalla(phase !== 'showing' && phase !== 'input')

  const showSequence = useCallback(() => {
    clearTimers()
    setPhase('showing')
    setActivePad(null)
    setInputIndex(0)
    setMessage(t('player.minigames.pulsoHierro.watchSequence'))

    const step = Math.max(320, 640 - round * 25)

    sequence.forEach((pad, index) => {
      timersRef.current.push(
        window.setTimeout(() => {
          setActivePad(pad)
          if (soundEnabled) tonos.tono(PADS[pad].tone, step * 0.55)
        }, index * step + 450)
      )
      timersRef.current.push(
        window.setTimeout(() => setActivePad(null), index * step + 450 + step * 0.55)
      )
    })

    timersRef.current.push(
      window.setTimeout(() => {
        setPhase('input')
        setMessage(t('player.minigames.pulsoHierro.yourTurn'))
      }, sequence.length * step + 560)
    )
  }, [clearTimers, sequence, round, soundEnabled, PADS, t, tonos])

  // Revisión 19/10: tras `setRound(nextRound)` el timeout de `advanceAfterRound`
  // llamaba al `showSequence` de su cierre, que enseñaba la ronda ANTERIOR. Los
  // timeouts usan este ref, que siempre apunta al de la ronda actual.
  const showSequenceRef = useRef(showSequence)
  useEffect(() => {
    showSequenceRef.current = showSequence
  }, [showSequence])

  /** Se rompió la quietud: se pierde SOLO la ronda de toques en curso. */
  const handleInstability = useCallback(
    (porMovimiento = false) => {
      if (phaseRef.current !== 'showing' && phaseRef.current !== 'input') return
      clearTimers()
      setActivePad(null)
      setInputIndex(0)
      setResets((n) => n + 1)
      haptics.error()
      stableSinceRef.current = null
      setPhase('stabilizing')
      if (porMovimiento) {
        // 15/11: moverse es un fallo como otro cualquiera: +10 s, dicho claro. (Salir de la app ya cobra sus 30 s.)
        fallosRef.current += 1
        fallosPorNodo.set(claveNodo, fallosRef.current)
        setFallos(fallosRef.current)
        setMessage(pulso.movido(PULSO_PENALIZACION_POR_FALLO_MS / 1000))
      } else {
        setMessage(t('player.minigames.pulsoHierro.unstable'))
      }
    },
    [clearTimers, t, claveNodo, pulso]
  )

  /**
   * Salir de la app a media ronda cuenta como perder la ronda, igual que
   * el antiguo Simón: no es una pausa gratis para memorizar con calma.
   *
   * Revisión 19/10: ponía la fase 'showing' y borraba los timers sin volver a
   * enseñar la secuencia; con una salida de menos de 1,5 s el juego se quedaba
   * bloqueado en «mira la secuencia». Ahora hace lo mismo que perder la
   * quietud: vuelta a estabilizar, que es quien relanza la secuencia (con o
   * sin sensor).
   */
  useRegenerarAoOcultar(phase === 'showing' || phase === 'input', () => {
    handleInstability(false)
  })

  /** Fallo normal de secuencia (ficha equivocada o se acabó el tiempo de toque): se repite la ronda, sin exigir re-estabilizar. */
  const failRound = useCallback(() => {
    clearTimers()
    fallosRef.current += 1
    fallosPorNodo.set(claveNodo, fallosRef.current)
    setFallos(fallosRef.current)
    haptics.error()
    sounds.error()
    setInputIndex(0)
    setPhase('showing')
    timersRef.current.push(window.setTimeout(() => showSequence(), 30))
  }, [clearTimers, showSequence, claveNodo])

  const armTapTimeout = useCallback(() => {
    if (tapTimeoutRef.current !== null) window.clearTimeout(tapTimeoutRef.current)
    tapTimeoutRef.current = window.setTimeout(() => {
      if (phaseRef.current === 'input') failRound()
    }, tapWindowMs)
  }, [failRound, tapWindowMs])

  useEffect(() => {
    if (phase === 'input') armTapTimeout()
    return () => {
      if (tapTimeoutRef.current !== null) {
        window.clearTimeout(tapTimeoutRef.current)
        tapTimeoutRef.current = null
      }
    }
  }, [phase, inputIndex, armTapTimeout])

  const advanceAfterRound = useCallback(async () => {
    const nextRound = round + 1
    if (nextRound >= targetRounds) {
      if (wonRef.current) return
      wonRef.current = true
      clearTimers()
      setPhase('success')
      setMessage(t('player.minigames.pulsoHierro.completed'))
      haptics.success()
      sounds.success()
      // Para el servidor: cuántas rondas se dieron de las que pide el nodo.
      registrarEvidencia(stage.id ?? '', { game: 'pulso_hierro', rondas_ok: nextRound, fallos: fallosRef.current })
      const porFallos = fallosRef.current * PULSO_PENALIZACION_POR_FALLO_MS
      fallosPorNodo.delete(claveNodo)
      if (fallbackMode) {
        marcarModoAlternativo(stage.id, estadoSensor, PENALIZACION_MODO_ALTERNATIVO_LENTO_MS)
        await onWin(penalizacionDelModo(true, porFallos, PENALIZACION_MODO_ALTERNATIVO_LENTO_MS))
      } else {
        await onWin(porFallos || undefined)
      }
      return
    }
    setRound(nextRound)
    setMessage(pulso.rondaSuperada(nextRound))
    timersRef.current.push(window.setTimeout(() => showSequenceRef.current(), 500))
  }, [round, targetRounds, clearTimers, onWin, stage.id, t, pulso, fallbackMode, estadoSensor, claveNodo])

  function handlePad(pad: number) {
    if (phase !== 'input' || submitting) return

    const expected = sequence[inputIndex]
    setActivePad(pad)
    if (soundEnabled) tonos.tono(PADS[pad].tone, 220)
    window.setTimeout(() => setActivePad(null), 200)

    if (pad !== expected) {
      failRound()
      return
    }

    const nextIndex = inputIndex + 1
    if (nextIndex < sequence.length) {
      setInputIndex(nextIndex)
      armTapTimeout()
      return
    }

    if (tapTimeoutRef.current !== null) {
      window.clearTimeout(tapTimeoutRef.current)
      tapTimeoutRef.current = null
    }
    void advanceAfterRound()
  }

  const startPlaying = useCallback(() => {
    stableSinceRef.current = null
    sampleBufferRef.current = []
    setPhase('stabilizing')
    setMessage(t('player.minigames.pulsoHierro.holdSteady'))
  }, [t])

  const start = useCallback(async () => {
    // El audio se despierta AQUÍ, en el toque del jugador (ver core/tonos.ts).
    tonos.preparar()
    onComezar?.()
    const existe =
      typeof window !== 'undefined' && ('DeviceMotionEvent' in window || 'ondevicemotion' in window)
    const allowed = existe && (await requestMotionPermission().catch(() => false))
    if (!allowed) {
      setEstadoSensor(existe ? 'denegado' : 'no_disponible')
      setSensorDenied(true)
      if (allowFallback) {
        setFallbackMode(true)
        startPlaying()
        return
      }
      setPhase('blocked')
      setMessage(pulso.sinSensor)
      return
    }
    setFallbackMode(false)
    lecturasRef.current = 0
    startPlaying()
  }, [allowFallback, startPlaying, tonos, pulso, onComezar])

  const startFallback = useCallback(() => {
    if (!puedeUsarModoAlternativo(estadoSensor, allowFallback)) return
    tonos.preparar()
    onComezar?.()
    setFallbackMode(true)
    startPlaying()
  }, [allowFallback, estadoSensor, startPlaying, tonos, onComezar])

  // Permiso concedido pero el sensor no manda nada: se da por mudo y sólo
  // entonces se pasa al modo táctil.
  useEffect(() => {
    if (fallbackMode || phase !== 'stabilizing') return
    const id = window.setTimeout(() => {
      if (lecturasRef.current > 0) return
      setEstadoSensor('mudo')
      setSensorDenied(true)
      if (allowFallback) setFallbackMode(true)
    }, ESPERA_SENSOR_MUDO_MS)
    return () => window.clearTimeout(id)
  }, [allowFallback, fallbackMode, phase])

  // Stream 1: acelerómetro -> estabilidad, corriendo TODO el rato mientras
  // se juega (stabilizing/showing/input), no solo en una fase concreta.
  useEffect(() => {
    if (fallbackMode) return
    if (phase !== 'stabilizing' && phase !== 'showing' && phase !== 'input') return

    const handleMotion = (event: Event) => {
      const magnitude = getMotionMagnitude(event as SagaDeviceMotionEvent)
      if (magnitude === null) return
      lecturasRef.current += 1

      const buffer = sampleBufferRef.current
      buffer.push(magnitude)
      if (buffer.length > STABILITY_WINDOW_SAMPLES) buffer.shift()
      if (buffer.length < Math.min(6, STABILITY_WINDOW_SAMPLES)) return

      const mean = buffer.reduce((a, b) => a + b, 0) / buffer.length
      const variance = buffer.reduce((a, b) => a + (b - mean) * (b - mean), 0) / buffer.length
      quietudRef.current = variance / varianceMax

      const now = performance.now()
      const stable = variance <= varianceMax

      if (!stable) {
        stableSinceRef.current = null
        if (phaseRef.current === 'showing' || phaseRef.current === 'input') {
          handleInstability(true)
        }
        return
      }

      if (phaseRef.current === 'stabilizing') {
        if (stableSinceRef.current === null) stableSinceRef.current = now
        if (now - stableSinceRef.current >= STABILIZE_HOLD_MS) {
          showSequence()
        }
      }
    }

    window.addEventListener('devicemotion', handleMotion, { passive: true })
    return () => window.removeEventListener('devicemotion', handleMotion)
  }, [phase, fallbackMode, varianceMax, handleInstability, showSequence])

  // Medidor de quietud en vivo (15/11): lee el ref 8 veces por segundo; no re-renderiza por cada lectura del sensor.
  useEffect(() => {
    if (fallbackMode) return
    if (phase !== 'stabilizing' && phase !== 'showing' && phase !== 'input') return
    const id = window.setInterval(() => setQuietud(quietudRef.current), 125)
    return () => window.clearInterval(id)
  }, [phase, fallbackMode])

  // Modo táctil (fallback, sin sensor): la estabilidad se da por buena y solo
  // hay que jugar la secuencia -degraded_mode, ver definition.ts-.
  useEffect(() => {
    if (!fallbackMode) return
    if (phase === 'stabilizing') {
      const id = window.setTimeout(() => showSequence(), STABILIZE_HOLD_MS)
      timersRef.current.push(id)
      return () => window.clearTimeout(id)
    }
  }, [fallbackMode, phase, showSequence])

  const title = stage.title || pulso.tituloPorDefecto

  const stabilityLabel =
    phase === 'stabilizing'
      ? t('player.minigames.pulsoHierro.restabilize')
      : t('player.minigames.pulsoHierro.holdSteady')

  const progressLabel = t('player.minigames.pulsoHierro.roundProgress')
    .replace('{current}', String(Math.min(round + 1, targetRounds)))
    .replace('{total}', String(targetRounds))

  return (
    <div className="pulso-root">
      <style>{STYLES}</style>

      <div className="pulso-head">
        <span className="pulso-kicker">{cabeceraRepetida(pulso.kicker, title) ? '' : pulso.kicker}</span>
        <span className="pulso-progress-chip">{progressLabel}</span>
      </div>

      <h2 className="pulso-title">{title}</h2>

      {phase === 'ready' ? (
        <>
          {/* 31/10: demostración de 2 s (la secuencia se enciende en bucle) en vez del párrafo; el texto queda para lectores de pantalla. */}
          <div className="pulso-demo" role="img" aria-label={pulso.instrucciones}>
            {ALL_PADS.slice(0, 4).map((pad, i) => (
              <i
                key={pad.id}
                style={{ '--b': pad.base, '--l': pad.lit, animationDelay: `${[0, 0.5, 1.5, 1][i]}s` } as CSSProperties}
              />
            ))}
          </div>
          <p className="pulso-message pulso-demo-pie">{t('player.minigames.pulsoHierro.holdSteady')}</p>
          <button type="button" className="pulso-start" onClick={() => void start()} disabled={submitting}>
            {pulso.empezar}
          </button>
          {/* 4/11: lo que cuesta jugar sin sensor se dice antes de empezar. */}
          <p className="pulso-message">{pulso.fallarCuesta}</p>
          {ofrecerTactil ? (
            <button type="button" className="pulso-fallback-link" onClick={startFallback} disabled={submitting}>
              {pulso.jugarSinSensor}
            </button>
          ) : null}
        </>
      ) : phase === 'blocked' ? (
        <p className="pulso-message">{message}</p>
      ) : (
        <>
          <div className={`pulso-stability ${phase === 'stabilizing' ? 'is-warn' : 'is-ok'}`}>
            <b>{fallbackMode ? pulso.modoTactil : stabilityLabel}</b>
            {sensorDenied ? <span>{pulso.sinSensorUsaTactil}</span> : null}
            {!fallbackMode ? (
              <>
                {/* 15/11: la zona verde es «quieto»; la marca es tu pulso ahora mismo. Si sale de la zona, falla (+10 s). */}
                <div
                  className={`pulso-quieto ${quietud <= 1 ? 'dentro' : 'fuera'}`}
                  role="meter"
                  aria-label={pulso.quietud}
                  aria-valuemin={0}
                  aria-valuemax={ESCALA_MEDIDOR}
                  aria-valuenow={Math.min(ESCALA_MEDIDOR, Number(quietud.toFixed(2)))}
                >
                  <i className="pulso-quieto-zona" style={{ width: `${100 / ESCALA_MEDIDOR}%` }} />
                  <i
                    className="pulso-quieto-marca"
                    style={{ left: `${Math.min(100, (quietud / ESCALA_MEDIDOR) * 100)}%` }}
                  />
                </div>
                <span>{pulso.quietudAyuda(PULSO_PENALIZACION_POR_FALLO_MS / 1000)}</span>
              </>
            ) : null}
          </div>

          <p className="pulso-message">{message}</p>

          <div className={`pulso-grid ${phase === 'input' ? 'is-input' : ''}`}>
            {PADS.map((pad) => (
              <button
                key={pad.id}
                type="button"
                className={`pulso-pad ${activePad === pad.id ? 'is-lit' : ''}`}
                style={{
                  background: activePad === pad.id ? pad.lit : pad.base,
                  boxShadow: activePad === pad.id ? `0 0 34px ${pad.lit}` : 'none',
                }}
                disabled={phase !== 'input' || submitting}
                onClick={() => handlePad(pad.id)}
                aria-label={textos.coloresDePulso[pad.id]}
              />
            ))}
          </div>

          {phase === 'input' ? (
            <div className="pulso-dots">
              {sequence.map((_, index) => (
                <i key={index} className={index < inputIndex ? 'ok' : ''} />
              ))}
            </div>
          ) : null}

          {resets > 0 ? <div className="pulso-resets">{pulso.reinicios(resets)}</div> : null}
          {fallos > 0 ? <div className="pulso-resets">{pulso.penalizacion((fallos * PULSO_PENALIZACION_POR_FALLO_MS) / 1000)}</div> : null}
        </>
      )}
    </div>
  )
}

const STYLES = `
.pulso-root {
  width: 100%;
  display: grid;
  gap: 12px;
  padding: 14px;
  color: var(--a-texto, #f8fafc);
}
.pulso-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.pulso-kicker {
  font-size: 10px;
  letter-spacing: .18em;
  font-weight: 900;
  color: rgba(var(--a-texto-rgb, 226, 238, 255), .6);
}
.pulso-progress-chip {
  min-height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  background: rgba(var(--a-texto-rgb, 255, 255, 255), .08);
  border: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), .1);
  font-size: 11px;
  font-weight: 900;
}
.pulso-title {
  margin: 0;
  font-size: clamp(20px, 6vw, 28px);
  font-weight: 950;
  letter-spacing: -.03em;
}
.pulso-message {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: rgba(var(--a-texto-rgb, 226, 238, 255), .82);
  line-height: 1.35;
}
.pulso-stability {
  border-radius: 16px;
  border: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), .12);
  padding: 10px 12px;
  display: grid;
  gap: 2px;
}
.pulso-stability.is-warn {
  border-color: rgba(var(--a-aviso-rgb, 251, 191, 36), .4);
  background: rgba(var(--a-aviso-rgb, 251, 191, 36), .08);
}
.pulso-stability.is-ok {
  border-color: rgba(163,230,53,.25);
  background: rgba(163,230,53,.06);
}
.pulso-quieto {
  position: relative;
  height: 14px;
  margin-top: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(var(--a-error-rgb, 239, 68, 68), .28);
  border: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), .2);
}
.pulso-quieto-zona {
  position: absolute; left: 0; top: 0; bottom: 0;
  background: rgba(var(--a-ok-rgb, 114, 223, 145), .55);
}
.pulso-quieto-marca {
  position: absolute; top: -1px; bottom: -1px; width: 4px; margin-left: -2px;
  border-radius: 2px;
  background: var(--a-texto, #fff);
  box-shadow: 0 0 4px rgba(0, 0, 0, .6);
  transition: left .1s linear;
}
.pulso-quieto.fuera .pulso-quieto-marca { background: var(--a-error, #ef4444); }
@media (prefers-reduced-motion: reduce) { .pulso-quieto-marca { transition: none; } }
.pulso-stability b { font-size: 13px; }
.pulso-stability span { font-size: 11px; color: rgba(var(--a-texto-rgb, 226, 232, 240), .65); }
.pulso-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  max-width: 340px;
  margin: 0 auto;
  width: 100%;
  opacity: .75;
  transition: opacity .18s ease;
}
.pulso-grid.is-input { opacity: 1; }
.pulso-pad {
  aspect-ratio: 1 / 1;
  border: none;
  border-radius: 18px;
  cursor: pointer;
  transition: background .12s ease, box-shadow .12s ease, transform .08s ease;
}
.pulso-pad:active:not(:disabled) { transform: scale(.96); }
.pulso-pad:disabled { cursor: default; }
.pulso-dots { display: flex; gap: 6px; justify-content: center; }
.pulso-dots i {
  width: 9px; height: 9px; border-radius: 999px;
  background: rgba(var(--a-texto-rgb, 255, 255, 255), .18);
}
.pulso-dots i.ok { background: #4ade80; }
.pulso-start {
  min-height: 50px;
  border: none;
  border-radius: 16px;
  background: linear-gradient(135deg, #bef264, #4ade80);
  color: #022c22;
  font-size: 15px;
  font-weight: 900;
  cursor: pointer;
}
.pulso-fallback-link {
  background: none;
  border: none;
  color: rgba(var(--a-texto-rgb, 226, 238, 255), .6);
  font-size: 11px;
  text-decoration: underline;
  cursor: pointer;
}
.pulso-demo {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  width: min(150px, 40vw);
  margin: 2px auto 0;
}
.pulso-demo i {
  aspect-ratio: 1 / 1;
  border-radius: 14px;
  background: var(--b);
  animation: pulso-demo 2s steps(1, end) infinite;
}
@keyframes pulso-demo {
  0% { background: var(--l); box-shadow: 0 0 18px var(--l); }
  25%, 100% { background: var(--b); box-shadow: none; }
}
@media (prefers-reduced-motion: reduce) { .pulso-demo i { animation: none; } }
.pulso-demo-pie { text-align: center; }
.pulso-resets {
  text-align: center;
  font-size: 11px;
  color: rgba(var(--a-texto-rgb, 226, 232, 240), .5);
}
`

export default PulsoHierroRuntimeScreen
