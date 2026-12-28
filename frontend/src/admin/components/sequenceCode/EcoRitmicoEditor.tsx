import { useMemo } from 'react'
import { generarRonda } from '../../../player/minigames/families/sequenceCode/eco'

/**
 * Editor del Eco rítmico (30/10), que sustituye al Simón Dice con su mismo id (`sequence_code`).
 *
 * Los topes son los mismos que aplican el runtime y el backend; la vista previa usa el mismo generador que el móvil.
 */

type Props = {
  config: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
}

const FICHAS = [
  { glifo: '●', color: '#22d3ee' },
  { glifo: '▲', color: '#f472b6' },
  { glifo: '■', color: '#facc15' },
  { glifo: '◆', color: '#4ade80' },
  { glifo: '★', color: '#fb923c' },
  { glifo: '✚', color: '#a78bfa' },
]

const LIMITS = {
  levels: { min: 3, max: 8, fallback: 5 },
  pad_count: { min: 3, max: 6, fallback: 4 },
  step_ms: { min: 260, max: 1200, fallback: 620 },
  long_notes: { min: 0, max: 60, fallback: 25 },
  penalty_s: { min: 5, max: 120, fallback: 10 },
} as const

function leer(config: Record<string, unknown>, key: keyof typeof LIMITS): number {
  const { min, max, fallback } = LIMITS[key]
  const value = Number(config[key] ?? fallback)
  return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : fallback
}

function Ronda({
  semilla,
  largo,
  fichas,
  largas,
}: {
  semilla: string
  largo: number
  fichas: number
  largas: number
}) {
  const r = generarRonda(semilla, largo, fichas, largas)
  return (
    <div className="je-golpes">
      {r.fichas.map((f, i) => (
        <span
          key={i}
          className="je-golpe"
          style={{ background: FICHAS[f].color, width: r.pulsos[i] === 2 ? 52 : 26 }}
          title={r.pulsos[i] === 2 ? 'largo' : 'corto'}
        >
          {FICHAS[f].glifo}
        </span>
      ))}
    </div>
  )
}

export function EcoRitmicoEditor({ config, onChange }: Props) {
  const rondas = leer(config, 'levels')
  const fichas = leer(config, 'pad_count')
  const pulso = leer(config, 'step_ms')
  const largas = leer(config, 'long_notes')
  const pena = leer(config, 'penalty_s')
  const semilla = String(config.seed || 'vista-previa')

  // Por ronda: enseñarla (pulsos × pulso) + repetirla (una vez y media eso) + leer y pulsar ~4 s.
  const estimacion = useMemo(() => {
    let ms = 0
    for (let r = 1; r <= rondas; r++)
      ms += 2.5 * (r + 2) * (1 + largas / 100) * Math.max(260, pulso - (r - 1) * 20) + 4000
    return Math.round(ms / 1000)
  }, [rondas, pulso, largas])

  const campo = (key: keyof typeof LIMITS, label: string, ayuda: string, step = 1) => (
    <label>
      <span>{label}</span>
      <input
        type="number"
        step={step}
        min={LIMITS[key].min}
        max={LIMITS[key].max}
        value={leer(config, key)}
        onChange={(event) => onChange({ [key]: Number(event.target.value) })}
      />
      <small>{ayuda}</small>
    </label>
  )

  return (
    <div className="je">
      <p className="fl-nota">
          El jugador ve (y oye, si quiere) una secuencia de golpes con su ritmo y la repite en orden
          y a ritmo. Cada ronda suma un golpe. Un fallo suma segundos y trae otra secuencia en la
          misma ronda: nunca bloquea. Sin micrófono ni red.
        </p>

          <div className="fl-campos">
            {campo('levels', 'Rondas para ganar', 'La ronda N son N + 2 golpes, con tope de 6. Al fallar se repite la misma secuencia.')}
            <label>
              <span>Fichas</span>
              <select
                value={fichas}
                onChange={(event) => onChange({ pad_count: Number(event.target.value) })}
              >
                <option value={3}>3 · fácil</option>
                <option value={4}>4 · normal</option>
                <option value={5}>5 · difícil</option>
                <option value={6}>6 · muy difícil</option>
              </select>
              <small>Cada ficha tiene icono, color y nota.</small>
            </label>
            {campo(
              'step_ms',
              'Pulso (ms)',
              'Lo que dura un golpe corto. Cada ronda va 20 ms más rápida.',
              20
            )}
            {campo(
              'long_notes',
              'Golpes largos (%)',
              '0 = sólo memoria; con largos también cuenta el ritmo.',
              5
            )}
            {campo('penalty_s', 'Segundos por fallo', 'Se suman al tiempo del nodo.')}
            <label>
              <span>Semilla</span>
              <input
                value={String(config.seed || '')}
                onChange={(event) => onChange({ seed: event.target.value.slice(0, 40) })}
                placeholder="(vacía: una por jugador)"
              />
              <small>Vacía: cada jugador tiene la suya y cambia al fallar.</small>
            </label>
            <label className="checkbox fl-ancho">
              <input
                type="checkbox"
                checked={config.sound_enabled !== false}
                onChange={(event) => onChange({ sound_enabled: event.target.checked })}
              />
              <span>Sonido de partida encendido (el jugador puede apagarlo)</span>
            </label>
          </div>

          <h4 className="fl-grupo">Así suena</h4>
          <p className="fl-nota">Primera ronda</p>
          <Ronda semilla={`${semilla}:r1`} largo={3} fichas={fichas} largas={largas} />
          <p className="fl-nota">Última ronda (la ficha ancha es un golpe largo)</p>
          <Ronda
            semilla={`${semilla}:r${rondas}`}
            largo={rondas + 2}
            fichas={fichas}
            largas={largas}
          />
          <p className="fl-nota">
            Duración estimada: <strong>~{estimacion} s</strong> sin fallos; cada fallo, +{pena} s y
            repetir la ronda.
          </p>
    </div>
  )
}

export default EcoRitmicoEditor
