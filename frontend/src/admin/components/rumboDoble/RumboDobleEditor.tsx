import CampoNumero from '../CampoNumero'

/**
 * Editor de «Faros» (game_id rumbo_doble).
 *
 * 29/12: pedía las pistas y los rumbos de 2-3 sitios reales, que eran del juego de antes: Faros no los lee (los faros son
 * inventados y salen alrededor del jugador). Aquí queda lo que sí cambia la partida, con los topes del juego. Los `targets`
 * de los nodos viejos se conservan sin enseñarse.
 */

type Props = {
  config: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
}

const CAMPOS = [
  { clave: 'faros', titulo: 'Faros que hay que encender', nota: 'Entre 3 y 6.', min: 3, max: 6, defecto: 6 },
  { clave: 'hold_ms', titulo: 'Milisegundos sobre cada faro', nota: '3000 son 3 segundos. Si se sale, el aro vuelve a cero.', min: 1000, max: 8000, defecto: 3000 },
  { clave: 'tolerance_deg', titulo: 'Margen de la mirilla (grados)', nota: 'Menos grados, más difícil.', min: 4, max: 40, defecto: 12 },
  { clave: 'senuelos', titulo: 'Barcos con luz roja', nota: 'Alumbrar uno suma 10 s. Con 0 no hay.', min: 0, max: 4, defecto: 2 },
] as const

export function RumboDobleEditor({ config, onChange }: Props) {
  return (
    <div className="je">
      <p className="fl-nota">
        El jugador gira con el móvil y enciende faros inventados, escondidos a su alrededor. No hay que apuntar a ningún
        sitio real: que el texto al llegar no mande buscar nada con la brújula.
      </p>
      <div className="fl-campos">
        {CAMPOS.map(({ clave, titulo, nota, min, max, defecto }) => (
          <label key={clave}>
            <span>{titulo}</span>
            <CampoNumero
              value={Number(config[clave] ?? defecto)}
              min={min}
              max={max}
              onCommit={(n) => onChange({ [clave]: n })}
            />
            <small>{nota}</small>
          </label>
        ))}
      </div>
    </div>
  )
}

export default RumboDobleEditor
