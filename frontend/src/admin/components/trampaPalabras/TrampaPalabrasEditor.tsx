/**
 * Editor de "Trampa de palabras" (owner-approved).
 *
 * Único game_id de la familia TÉCNICA nueva `word_trap` (presentación admin
 * "Desafío"): varias rondas seguidas de preguntas trampa con 4 opciones
 * casi idénticas y un temporizador corto por pregunta -pensado para durar
 * más de 1 minuto, a diferencia del resto de minijuegos (20-90 s)-.
 *
 * El organizador escribe aquí un BANCO de preguntas (puede ser mayor que
 * las rondas por partida, para que no sea memorizable con una sola
 * partida) y cuántas rondas/segundos por pregunta quiere. El servidor
 * NUNCA manda el banco completo ni el índice correcto en claro a un
 * jugador: recorta a las `n_rounds` rondas que le tocan (barajadas de
 * forma estable) y sustituye la respuesta por su hash salado justo antes
 * de que el payload salga hacia el móvil -ver project_word_trap_for_player
 * en minigames.py-.
 */
type Question = {
  question: string
  options: string[]
  correct_index: number
  explanation: string
}

type Props = {
  config: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
}

const MIN_QUESTIONS = 4
const MAX_QUESTIONS = 40
const MIN_ROUNDS = 4
const MAX_ROUNDS = 12
const MIN_TIME_LIMIT_S = 4
const MAX_TIME_LIMIT_S = 30

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.max(min, Math.min(max, Math.round(num)))
}

function readQuestions(config: Record<string, unknown>): Question[] {
  const raw = Array.isArray(config.questions) ? config.questions : []
  const questions: Question[] = raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .slice(0, MAX_QUESTIONS)
    .map((item) => {
      const rawOptions = Array.isArray(item.options) ? item.options : []
      const options = rawOptions.map((opt) => String(opt ?? '').slice(0, 120))
      while (options.length < 4) options.push('')
      return {
        question: String(item.question ?? '').slice(0, 300),
        options: options.slice(0, 4),
        correct_index: clampInt(item.correct_index, 0, 3, 0),
        explanation: String(item.explanation ?? '').slice(0, 400),
      }
    })

  while (questions.length < MIN_QUESTIONS) {
    questions.push({
      question: '',
      options: ['', '', '', ''],
      correct_index: 0,
      explanation: '',
    })
  }

  return questions
}

export function TrampaPalabrasEditor({ config, onChange }: Props) {
  const questions = readQuestions(config)
  const nRounds = clampInt(config.n_rounds, MIN_ROUNDS, MAX_ROUNDS, 8)
  const timeLimitS = clampInt(config.time_limit_s, MIN_TIME_LIMIT_S, MAX_TIME_LIMIT_S, 12)
  const totalSeconds = nRounds * timeLimitS

  const updateQuestions = (next: Question[]) => onChange({ questions: next })

  const updateQuestion = (index: number, patch: Partial<Question>) => {
    const next = questions.map((question, i) => (i === index ? { ...question, ...patch } : question))
    updateQuestions(next)
  }

  const updateOption = (index: number, optionIndex: number, value: string) => {
    const next = questions.map((question, i) => {
      if (i !== index) return question
      const options = question.options.slice()
      options[optionIndex] = value
      return { ...question, options }
    })
    updateQuestions(next)
  }

  const addQuestion = () => {
    if (questions.length >= MAX_QUESTIONS) return
    updateQuestions([
      ...questions,
      { question: '', options: ['', '', '', ''], correct_index: 0, explanation: '' },
    ])
  }

  const removeQuestion = (index: number) => {
    if (questions.length <= MIN_QUESTIONS) return
    updateQuestions(questions.filter((_, i) => i !== index))
  }

  return (
    <div className="je">
      <p className="fl-nota">
        Cada pregunta lleva 4 opciones casi iguales y una sola correcta.{' '}
        {questions.length > nRounds
          ? `A cada jugador le tocan ${nRounds} de tus ${questions.length} preguntas.`
          : `Tienes ${questions.length}: con más de ${nRounds}, cada jugador recibe unas distintas.`}
          </p>

      <p className="fl-nota" data-tono="aviso">
        Escribe preguntas con truco: una opción casi igual a la correcta, una negación escondida, un
        número cambiado.
      </p>

      <div className="fl-campos">
        <label>
          <span>Rondas por partida (4-8)</span>
          <input
            type="number"
            min={MIN_ROUNDS}
            max={MAX_ROUNDS}
            value={nRounds}
            onChange={(event) =>
              onChange({ n_rounds: clampInt(event.target.value, MIN_ROUNDS, MAX_ROUNDS, 8) })
            }
          />
        </label>
        <label>
          <span>Segundos por pregunta (4-30)</span>
          <input
            type="number"
            min={MIN_TIME_LIMIT_S}
            max={MAX_TIME_LIMIT_S}
            value={timeLimitS}
            onChange={(event) =>
              onChange({ time_limit_s: clampInt(event.target.value, MIN_TIME_LIMIT_S, MAX_TIME_LIMIT_S, 12) })
            }
          />
        </label>
        <p className="fl-nota fl-ancho">
          Duración mínima aproximada: {nRounds} rondas × {timeLimitS}s = {totalSeconds}s (
          {Math.round((totalSeconds / 60) * 10) / 10} min)
        </p>
      </div>

      <div className="je">
        {questions.map((question, index) => (
          <div className="je-item" key={index}>
            <div className="je-cab">
              <b>Pregunta {index + 1}</b>
              <button
                type="button"
                className="fl-accion peligro"
                disabled={questions.length <= MIN_QUESTIONS}
                onClick={() => removeQuestion(index)}
              >
                Quitar
              </button>
            </div>

            <label>
              <span>Texto de la pregunta</span>
              <textarea
                value={question.question}
                maxLength={300}
                placeholder="p.ej. ¿Cuál de estas NO es una forma de decir que algo es imposible?"
                onChange={(event) => updateQuestion(index, { question: event.target.value })}
              />
            </label>

            <div className="je-respuestas" role="group" aria-label="Opciones: marca la correcta">
              {question.options.map((option, optionIndex) => (
                <div className="je-respuesta" key={optionIndex}>
                  <input
                    type="radio"
                    name={`wtp-correct-${index}`}
                    checked={question.correct_index === optionIndex}
                    onChange={() => updateQuestion(index, { correct_index: optionIndex })}
                    aria-label={`La opción ${optionIndex + 1} es la correcta`}
                  />
                  <input
                    type="text"
                    maxLength={120}
                    value={option}
                    placeholder={`Opción ${optionIndex + 1}`}
                    onChange={(event) => updateOption(index, optionIndex, event.target.value)}
                  />
                </div>
              ))}
            </div>

            <label>
              <span>Explicación (opcional, se muestra tras responder)</span>
              <textarea
                value={question.explanation}
                maxLength={400}
                placeholder="p.ej. Pan comido significa fácil, no imposible."
                onChange={(event) => updateQuestion(index, { explanation: event.target.value })}
              />
            </label>
          </div>
        ))}

        <button type="button" className="fl-accion verde" disabled={questions.length >= MAX_QUESTIONS} onClick={addQuestion}>
          + Añadir pregunta {questions.length >= MAX_QUESTIONS ? '(máximo 40)' : ''}
        </button>
      </div>

      <p className="fl-nota">
        Mínimo 4 preguntas en el banco. La opción correcta nunca se guarda en claro en el móvil del
        jugador: el servidor sustituye la respuesta por un hash antes de enviarla, y cada jugador recibe
        solo las rondas que le tocan (nunca el banco completo).
      </p>
    </div>
  )
}

export default TrampaPalabrasEditor
