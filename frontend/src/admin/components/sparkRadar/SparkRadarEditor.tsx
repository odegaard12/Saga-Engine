import { useMemo } from 'react'

/**
 * Editor de Caza-Señales.
 *
 * Los topes son los mismos que aplica el backend (ver minigames.py): si aquí se
 * pudiera guardar algo fuera de rango, el servidor lo recortaría al vuelo y el
 * admin enseñaría un valor que el jugador nunca vería.
 */

type Props = {
  config: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
}

const LIMITS = {
  // 25, como el servidor (minigames.py, rama spark_radar): antes 12.
  target_hits: { min: 3, max: 40, fallback: 25 },
  time_limit_s: { min: 15, max: 180, fallback: 45 },
  spawn_interval_ms: { min: 250, max: 2500, fallback: 700 },
  spark_life_ms: { min: 600, max: 4000, fallback: 1600 },
  echo_penalty_s: { min: 0, max: 10, fallback: 2 },
} as const

function readInt(config: Record<string, unknown>, key: keyof typeof LIMITS): number {
  const value = Number(config[key])
  return Number.isFinite(value) ? value : LIMITS[key].fallback
}

function clamp(key: keyof typeof LIMITS, value: number): number {
  const { min, max, fallback } = LIMITS[key]
  if (!Number.isFinite(value)) return fallback
  return Math.max(min, Math.min(max, Math.round(value)))
}

export function SparkRadarEditor({ config, onChange }: Props) {
  const targetHits = readInt(config, 'target_hits')
  const timeLimitS = readInt(config, 'time_limit_s')
  const spawnMs = readInt(config, 'spawn_interval_ms')
  const lifeMs = readInt(config, 'spark_life_ms')
  const penaltyS = readInt(config, 'echo_penalty_s')

  const echoRatioRaw = Number(config.echo_ratio)
  const echoRatio = Number.isFinite(echoRatioRaw) ? Math.max(0, Math.min(0.6, echoRatioRaw)) : 0.28

  /**
   * Cuántas señales verdes puede llegar a ver el jugador con estos ajustes.
   * Es lo único que de verdad decide si el reto es superable, y sin enseñarlo
   * es facilísimo dejar un nodo imposible sin enterarse.
   */
  const preview = useMemo(() => {
    const spawned = Math.floor((timeLimitS * 1000) / Math.max(1, spawnMs))
    const greens = Math.floor(spawned * (1 - echoRatio))
    const ratio = greens / Math.max(1, targetHits)

    let verdict: string
    let tone: 'ok' | 'warn'
    if (ratio < 1.15) {
      verdict = 'Casi imposible: harían falta casi todos los aciertos y sin fallar ninguno.'
      tone = 'warn'
    } else if (ratio < 1.6) {
      verdict = 'Exigente: hay poco margen de error. Bien para jugadores rápidos.'
      tone = 'ok'
    } else if (ratio < 3) {
      verdict = 'Equilibrado: se supera con atención, se falla si te despistas.'
      tone = 'ok'
    } else {
      verdict = 'Muy fácil: sobran señales de sobra. Sube el objetivo o baja el tiempo.'
      tone = 'warn'
    }

    return { spawned, greens, verdict, tone }
  }, [timeLimitS, spawnMs, echoRatio, targetHits])

  function patch(values: Record<string, unknown>) {
    onChange(values)
  }

  return (
    <div className="je">
      <p className="fl-nota">
            Aparecen chispas verdes durante un instante y el jugador debe tocarlas. Las rojas
            son señales falsas: restan tiempo. Sin GPS, sin sensores y sin conexión.
          </p>

      <div className="fl-campos">
        <label>
          <span>Señales para ganar</span>
          <input
            type="number"
            min={LIMITS.target_hits.min}
            max={LIMITS.target_hits.max}
            value={targetHits}
            onChange={(event) => patch({ target_hits: clamp('target_hits', Number(event.target.value)) })}
          />
          <small>Entre {LIMITS.target_hits.min} y {LIMITS.target_hits.max}.</small>
        </label>

        <label>
          <span>Tiempo límite (segundos)</span>
          <input
            type="number"
            min={LIMITS.time_limit_s.min}
            max={LIMITS.time_limit_s.max}
            value={timeLimitS}
            onChange={(event) => patch({ time_limit_s: clamp('time_limit_s', Number(event.target.value)) })}
          />
          <small>Entre {LIMITS.time_limit_s.min}s y {LIMITS.time_limit_s.max}s.</small>
        </label>

        <label>
          <span>Aparece una chispa cada (ms)</span>
          <input
            type="number"
            step={50}
            min={LIMITS.spawn_interval_ms.min}
            max={LIMITS.spawn_interval_ms.max}
            value={spawnMs}
            onChange={(event) =>
              patch({ spawn_interval_ms: clamp('spawn_interval_ms', Number(event.target.value)) })
            }
          />
          <small>Menos milisegundos = más frenético.</small>
        </label>

        <label>
          <span>Cada chispa dura (ms)</span>
          <input
            type="number"
            step={100}
            min={LIMITS.spark_life_ms.min}
            max={LIMITS.spark_life_ms.max}
            value={lifeMs}
            onChange={(event) =>
              patch({ spark_life_ms: clamp('spark_life_ms', Number(event.target.value)) })
            }
          />
          <small>Cuánto tiempo tiene para tocarla antes de que se apague.</small>
        </label>

        <label>
          <span>Proporción de ecos rojos</span>
          <select
            value={String(echoRatio)}
            onChange={(event) => patch({ echo_ratio: Number(event.target.value) })}
          >
            <option value="0">Ninguno (0%)</option>
            <option value="0.15">Pocos (15%)</option>
            <option value="0.28">Normal (28%)</option>
            <option value="0.4">Muchos (40%)</option>
            <option value="0.6">Caos (60%)</option>
          </select>
          <small>Los ecos rojos nunca deben ser mayoría.</small>
        </label>

        <label>
          <span>Penalización por eco (segundos)</span>
          <input
            type="number"
            min={LIMITS.echo_penalty_s.min}
            max={LIMITS.echo_penalty_s.max}
            value={penaltyS}
            onChange={(event) =>
              patch({ echo_penalty_s: clamp('echo_penalty_s', Number(event.target.value)) })
            }
          />
          <small>Segundos que pierde al tocar una chispa roja.</small>
        </label>
      </div>

      <p className="fl-nota" data-tono={preview.tone === 'warn' ? 'aviso' : undefined}>
        <strong>Con estos ajustes:</strong> aparecerán unas {preview.spawned} chispas, de las que
        ~{preview.greens} serán verdes, para un objetivo de {targetHits}. {preview.verdict}
      </p>
    </div>
  )
}

export default SparkRadarEditor
