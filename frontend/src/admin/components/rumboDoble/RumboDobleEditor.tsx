/**
 * Editor de "Rumbo doble".
 *
 * Segundo game_id de la familia bearing_hunt (ver
 * frontend/src/player/minigames/families/bearingHunt/RuntimeScreen.tsx):
 * en vez de un solo rumbo objetivo, el jugador apunta a 2 (admin-configurable
 * 2-3) cosas reales visibles desde el nodo, una tras otra. Cada objetivo es
 * solo una etiqueta libre -lo que escribe el organizador, p.ej. "la torre de
 * la iglesia"- y un rumbo en grados. No hay helper de captura de brújola del
 * propio admin: bearing_hunt (el juego del que viene) tampoco lo tiene, así
 * que no se inventa uno nuevo aquí (ver target_bearing_deg en
 * guidedEditorUtils.ts, es un simple <input type="number">).
 */

type Target = { label: string; bearing_deg: number }

type Props = {
  config: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
}

const MIN_TARGETS = 2
const MAX_TARGETS = 3

const LIMITS = {
  tolerance_deg: { min: 1, max: 90, fallback: 12 },
  hold_ms: { min: 100, max: 8000, fallback: 1200 },
} as const

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.max(min, Math.min(max, value))
}

function normalizeBearing(value: number): number {
  if (!Number.isFinite(value)) return 0
  return ((value % 360) + 360) % 360
}

function readTargets(config: Record<string, unknown>): Target[] {
  const raw = Array.isArray(config.targets) ? config.targets : []
  const targets: Target[] = raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .slice(0, MAX_TARGETS)
    .map((item) => ({
      label: String(item.label ?? '').slice(0, 120),
      bearing_deg: normalizeBearing(Number(item.bearing_deg) || 0),
    }))

  while (targets.length < MIN_TARGETS) {
    targets.push({
      label: `Objetivo ${targets.length + 1}`,
      bearing_deg: targets.length === 0 ? 0 : 90,
    })
  }

  return targets
}

export function RumboDobleEditor({ config, onChange }: Props) {
  const targets = readTargets(config)
  const tolerance = clampNumber(
    Number(config.tolerance_deg),
    LIMITS.tolerance_deg.min,
    LIMITS.tolerance_deg.max,
    LIMITS.tolerance_deg.fallback
  )
  const holdMs = clampNumber(
    Number(config.hold_ms),
    LIMITS.hold_ms.min,
    LIMITS.hold_ms.max,
    LIMITS.hold_ms.fallback
  )

  const updateTargets = (next: Target[]) => onChange({ targets: next })

  const updateTarget = (index: number, patch: Partial<Target>) => {
    const next = targets.map((target, i) => (i === index ? { ...target, ...patch } : target))
    updateTargets(next)
  }

  const addTarget = () => {
    if (targets.length >= MAX_TARGETS) return
    updateTargets([...targets, { label: `Objetivo ${targets.length + 1}`, bearing_deg: 180 }])
  }

  const removeTarget = (index: number) => {
    if (targets.length <= MIN_TARGETS) return
    updateTargets(targets.filter((_, i) => i !== index))
  }

  return (
    <div className="je">
      <p className="fl-nota">
            El jugador apunta el móvil, uno tras otro, a cada objetivo de la lista y mantiene el
            rumbo el tiempo pedido. Escribe una pista corta por objetivo (lo único que ve el
            jugador para orientarse: no hay pin en el mapa) y su rumbo en grados. Perder el rumbo
            de un objetivo solo reinicia ESE objetivo, nunca los ya conseguidos.
          </p>

      <div className="je">
        {targets.map((target, index) => (
          <div className="je-objetivo" key={index}>
            <label>
              <span>Pista del objetivo {index + 1}</span>
              <input
                type="text"
                value={target.label}
                maxLength={120}
                placeholder="p.ej. la torre de la iglesia"
                onChange={(event) => updateTarget(index, { label: event.target.value })}
              />
            </label>
            <label>
              <span>Rumbo (0-359°)</span>
              <input
                type="number"
                min={0}
                max={359}
                value={Math.round(target.bearing_deg)}
                onChange={(event) =>
                  updateTarget(index, { bearing_deg: normalizeBearing(Number(event.target.value)) })
                }
              />
            </label>
            <button
              type="button"
              className="fl-accion peligro"
              disabled={targets.length <= MIN_TARGETS}
              onClick={() => removeTarget(index)}
            >
              Quitar
            </button>
          </div>
        ))}

        <button type="button" className="fl-accion verde" disabled={targets.length >= MAX_TARGETS} onClick={addTarget}>
          + Añadir objetivo {targets.length >= MAX_TARGETS ? '(máximo 3)' : ''}
        </button>
      </div>

      <div className="fl-campos">
        <label>
          <span>Tolerancia de rumbo</span>
          <input
            type="number"
            min={LIMITS.tolerance_deg.min}
            max={LIMITS.tolerance_deg.max}
            value={tolerance}
            onChange={(event) =>
              onChange({
                tolerance_deg: clampNumber(
                  Number(event.target.value),
                  LIMITS.tolerance_deg.min,
                  LIMITS.tolerance_deg.max,
                  LIMITS.tolerance_deg.fallback
                ),
              })
            }
          />
          <small>Margen permitido alrededor de cada rumbo objetivo.</small>
        </label>
        <label>
          <span>Tiempo de espera (ms)</span>
          <input
            type="number"
            min={LIMITS.hold_ms.min}
            max={LIMITS.hold_ms.max}
            step={100}
            value={holdMs}
            onChange={(event) =>
              onChange({
                hold_ms: clampNumber(
                  Number(event.target.value),
                  LIMITS.hold_ms.min,
                  LIMITS.hold_ms.max,
                  LIMITS.hold_ms.fallback
                ),
              })
            }
          />
          <small>Milisegundos que hay que mantener CADA rumbo antes de pasar al siguiente.</small>
        </label>
      </div>

      <p className="fl-nota">
        2-3 objetivos, mínimo 2. El mapa de la mochila no marca ningún pin para este juego: la
        única guía del jugador es la pista de texto que escribas aquí.
      </p>
    </div>
  )
}

export default RumboDobleEditor
