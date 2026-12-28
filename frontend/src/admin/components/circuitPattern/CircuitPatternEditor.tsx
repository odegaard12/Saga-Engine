import { useMemo, useState, type CSSProperties } from 'react'
import {
  buildCircuitPath,
  isCircuitPathValid,
  type CellKey,
} from '../../../player/minigames/families/circuitMatrix/circuitPath'
import { Opciones } from '../Fila'

const PATRONES = [
  ['random_each_game', 'Distinto en cada partida'],
  ['fixed', 'El mismo para todos'],
] as const

type Props = {
  config: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function numberOf(value: unknown, fallback: number) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.round(parsed) : fallback
}

function pathOf(value: unknown): CellKey[] {
  if (!Array.isArray(value)) return []

  return value.map(String).filter((item): item is CellKey => /^\d+:\d+$/.test(item))
}

function adjacent(a: CellKey, b: CellKey) {
  const [aRow, aCol] = a.split(':').map(Number)
  const [bRow, bCol] = b.split(':').map(Number)

  return Math.abs(aRow - bRow) + Math.abs(aCol - bCol) === 1
}

function randomSeed() {
  return `admin:${Date.now()}:${Math.random()}`
}

export default function CircuitPatternEditor({ config, onChange }: Props) {
  const [message, setMessage] = useState('')

  // 6×6 por defecto, como el servidor (minigames.py): antes se pintaba 5×5.
  const rows = clamp(numberOf(config.grid_rows, 6), 4, 7)
  const cols = clamp(numberOf(config.grid_cols, 6), 4, 7)
  const length = clamp(numberOf(config.path_length, 10), 4, rows * cols)

  const mode = config.pattern_mode === 'fixed' ? 'fixed' : 'random_each_game'

  const path = useMemo(() => pathOf(config.path_cells), [config.path_cells])

  const valid = path.length >= 4 && isCircuitPathValid(path, rows, cols)

  const boardStyle = {
    gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
  } as CSSProperties

  const generate = () => {
    const next = buildCircuitPath(rows, cols, length, randomSeed())

    onChange({
      game_id: 'logic_circuit',
      completion_method: 'puzzle',
      pattern_mode: 'fixed',
      path_cells: next,
      path_length: next.length,
    })

    setMessage('Patrón generado. Será igual para todos los jugadores.')
  }

  const chooseMode = (next: 'random_each_game' | 'fixed') => {
    if (next === 'random_each_game') {
      onChange({
        game_id: 'logic_circuit',
        completion_method: 'puzzle',
        pattern_mode: next,
        path_cells: [],
      })

      setMessage('Se generará una ruta distinta al pulsar Iniciar.')

      return
    }

    if (valid) {
      onChange({
        game_id: 'logic_circuit',
        completion_method: 'puzzle',
        pattern_mode: 'fixed',
      })

      setMessage('Este patrón fijo será igual para todos.')

      return
    }

    generate()
  }

  const press = (key: CellKey) => {
    if (path.includes(key)) {
      setMessage('Esa celda ya está usada.')
      return
    }

    const last = path[path.length - 1]

    if (last && !adjacent(last, key)) {
      setMessage('La celda debe estar junto a la anterior.')
      return
    }

    const next = [...path, key]

    onChange({
      game_id: 'logic_circuit',
      completion_method: 'puzzle',
      pattern_mode: 'fixed',
      path_cells: next,
      path_length: next.length,
    })

    setMessage(
      next.length >= 4
        ? 'Patrón válido. Guarda el nodo para persistirlo.'
        : 'Añade al menos cuatro celdas.'
    )
  }

  return (
    <section className="je">
      <p className="fl-nota">Elige si cambia en cada partida o si todos juegan el mismo.</p>

      <Opciones etiqueta="Patrón del circuito" opciones={PATRONES} valor={mode} onCambiar={chooseMode} />

      {mode === 'random_each_game' ? (
        <p className="fl-nota">
          Cada inicio crea una ruta nueva. La ruta no cambia mientras se memoriza o resuelve.
        </p>
      ) : (
        <>
          <div className="fl-acciones">
            <button type="button" className="fl-accion verde" onClick={generate}>
              Generar otro patrón
            </button>

            <button
              type="button"
              className="fl-accion"
              disabled={!path.length}
              onClick={() => {
                const next = path.slice(0, -1)

                onChange({
                  game_id: 'logic_circuit',
                  completion_method: 'puzzle',
                  pattern_mode: 'fixed',
                  path_cells: next,
                  path_length: Math.max(4, next.length),
                })

                setMessage('Última celda eliminada.')
              }}
            >
              Deshacer
            </button>

            <button
              type="button"
              className="fl-accion"
              disabled={!path.length}
              onClick={() => {
                onChange({
                  game_id: 'logic_circuit',
                  completion_method: 'puzzle',
                  pattern_mode: 'fixed',
                  path_cells: [],
                  path_length: length,
                })

                setMessage('Tablero limpio. Pulsa una celda para empezar.')
              }}
            >
              Limpiar y dibujar
            </button>
          </div>

          <div className="je-circuito">
            <div className="je-celdas" style={boardStyle}>
              {Array.from({ length: rows * cols }, (_, index) => {
                const row = Math.floor(index / cols)
                const col = index % cols
                const key = `${row}:${col}` as CellKey
                const order = path.indexOf(key)

                return (
                  <button
                    key={key}
                    type="button"
                    className={[
                      'je-celda',
                      order >= 0 ? 'on' : '',
                      order === path.length - 1 ? 'last' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => press(key)}
                  >
                    {order >= 0 ? order + 1 : ''}
                  </button>
                )
              })}
            </div>
          </div>

          <p className="fl-nota">
            Tablero {rows} × {cols} · ruta de {path.length} · {valid ? 'válida' : 'incompleta'}
          </p>
        </>
      )}

      <p className="fl-nota" role="status">{message}</p>
    </section>
  )
}
