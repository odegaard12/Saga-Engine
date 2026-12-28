/**
 * Casos propios del Interrogatorio (30/10).
 *
 * Por defecto el móvil genera los casos a partir de una semilla por jugador (cada uno tiene los suyos y no hay nada
 * que pasarse). Aquí el organizador puede escribir los suyos: pregunta, regla, qué dice cada sospechoso y quién es el
 * culpable. Entonces todos los jugadores ven los mismos casos, en orden. minigames.py (`_normalize_casos_propios`)
 * descarta los que estén a medio escribir.
 */
type Sospechoso = { nombre: string; frase: string }
type Caso = { pregunta: string; regla: string; sospechosos: Sospechoso[]; culpable: number }

type Props = {
  config: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
}

const MAX_CASOS = 8
const MIN_SOSPECHOSOS = 2
const MAX_SOSPECHOSOS = 6

/** Inventado: oficios, no nombres de nadie. Sólo uno dice la verdad → el farero (sólo el panadero acierta). */
const EJEMPLO: Caso = {
  pregunta: '¿Quién se comió la empanada de la merienda?',
  regla: 'Sólo uno dice la verdad.',
  sospechosos: [
    { nombre: 'Panadero', frase: 'Fue el farero.' },
    { nombre: 'Farero', frase: 'Yo no fui.' },
    { nombre: 'Cartera', frase: 'El panadero miente.' },
  ],
  culpable: 1,
}

const CASO_VACIO: Caso = {
  pregunta: '',
  regla: 'Sólo uno dice la verdad.',
  sospechosos: [
    { nombre: '', frase: '' },
    { nombre: '', frase: '' },
    { nombre: '', frase: '' },
  ],
  culpable: 0,
}

function leerCasos(config: Record<string, unknown>): Caso[] {
  const lista = Array.isArray(config.casos_propios) ? config.casos_propios : []
  return lista
    .filter(
      (c): c is Caso => !!c && typeof c === 'object' && Array.isArray((c as Caso).sospechosos)
    )
    .map((c) => ({
      pregunta: String(c.pregunta ?? ''),
      regla: String(c.regla ?? ''),
      sospechosos: c.sospechosos.map((s) => ({
        nombre: String(s?.nombre ?? ''),
        frase: String(s?.frase ?? ''),
      })),
      culpable: Number(c.culpable) || 0,
    }))
}

export function InterrogatorioEditor({ config, onChange }: Props) {
  const casos = leerCasos(config)
  const guardar = (next: Caso[]) => onChange({ casos_propios: next })
  const cambiarCaso = (i: number, patch: Partial<Caso>) =>
    guardar(casos.map((c, k) => (k === i ? { ...c, ...patch } : c)))
  const cambiarSosp = (i: number, j: number, patch: Partial<Sospechoso>) =>
    cambiarCaso(i, {
      sospechosos: casos[i].sospechosos.map((s, k) => (k === j ? { ...s, ...patch } : s)),
    })

  return (
    <div className="je">
      <h4 className="fl-grupo">Casos propios (opcional)</h4>
      <p className="fl-nota">
          Si no escribes ninguno, cada jugador recibe casos generados distintos, con la dificultad
          del nivel. Si escribes los tuyos, se juegan éstos en orden y el número de casos es el de
          la lista. Un fallo suma la penalización y repite el mismo caso.
        </p>
      {casos.length ? (
        <p className="fl-nota" data-tono="aviso">
          Con casos propios todos los jugadores ven los mismos: se pueden pasar la respuesta.
          Comprueba que sólo un sospechoso encaja con la regla.
        </p>
      ) : null}
      {casos.map((caso, i) => (
        <div className="je-item" key={i}>
          <div className="je-cab">
            <b>Caso {i + 1}</b>
            <button
              type="button"
              className="fl-accion peligro"
              onClick={() => guardar(casos.filter((_, k) => k !== i))}
            >
              Quitar caso
            </button>
          </div>
          <label>
            <span>Pregunta</span>
            <input
              value={caso.pregunta}
              maxLength={120}
              placeholder="p.ej. ¿Quién tiene la llave?"
              onChange={(e) => cambiarCaso(i, { pregunta: e.target.value })}
            />
          </label>
          <label>
            <span>Regla (se enseña arriba)</span>
            <input
              value={caso.regla}
              maxLength={120}
              placeholder="p.ej. Sólo uno dice la verdad."
              onChange={(e) => cambiarCaso(i, { regla: e.target.value })}
            />
          </label>
          {caso.sospechosos.map((s, j) => (
            <div className="je-sospechoso" key={j}>
              <input
                value={s.nombre}
                maxLength={24}
                placeholder={`Sospechoso ${j + 1}`}
                aria-label={`Nombre del sospechoso ${j + 1}`}
                onChange={(e) => cambiarSosp(i, j, { nombre: e.target.value })}
              />
              <input
                value={s.frase}
                maxLength={160}
                placeholder="Lo que dice"
                aria-label={`Lo que dice el sospechoso ${j + 1}`}
                onChange={(e) => cambiarSosp(i, j, { frase: e.target.value })}
              />
              <label className="checkbox">
                <input
                  type="radio"
                  name={`itg-culpable-${i}`}
                  checked={caso.culpable === j}
                  onChange={() => cambiarCaso(i, { culpable: j })}
                />
                Culpable
              </label>
              <button
                type="button"
                className="fl-accion peligro"
                disabled={caso.sospechosos.length <= MIN_SOSPECHOSOS}
                aria-label={`Quitar sospechoso ${j + 1}`}
                onClick={() =>
                  cambiarCaso(i, {
                    sospechosos: caso.sospechosos.filter((_, k) => k !== j),
                    culpable:
                      caso.culpable === j
                        ? 0
                        : caso.culpable > j
                          ? caso.culpable - 1
                          : caso.culpable,
                  })
                }
              >
                Quitar
              </button>
            </div>
          ))}
          <button
            type="button"
            className="fl-accion verde"
            disabled={caso.sospechosos.length >= MAX_SOSPECHOSOS}
            onClick={() =>
              cambiarCaso(i, { sospechosos: [...caso.sospechosos, { nombre: '', frase: '' }] })
            }
          >
            + Sospechoso
          </button>
        </div>
      ))}
      <div className="fl-acciones">
        <button
          type="button"
          className="fl-accion verde"
          disabled={casos.length >= MAX_CASOS}
          onClick={() => guardar([...casos, structuredClone(CASO_VACIO)])}
        >
          + Caso
        </button>
        <button
          type="button"
          className="fl-accion verde"
          disabled={casos.length >= MAX_CASOS}
          onClick={() => guardar([...casos, structuredClone(EJEMPLO)])}
        >
          + Ejemplo inventado
        </button>
        {casos.length ? (
          <button type="button" className="fl-accion peligro" onClick={() => guardar([])}>
            Volver a casos generados
          </button>
        ) : null}
      </div>
    </div>
  )
}

export default InterrogatorioEditor
