/**
 * Editor de "Cuenta las señales" (owner-approved).
 *
 * game_id dentro de la familia signal_hunt (ver
 * frontend/src/player/minigames/families/signalHunt/CuentaSenalesRuntimeScreen.tsx):
 * el jugador tiene que estar en el punto real (entry_mode gps,
 * require_proximity true, igual que un checkpoint) y contar algo que ve
 * desde ahí -bancos, ventanas, farolas...- y teclear el número.
 *
 * El servidor NUNCA manda la lista completa ni la respuesta en claro a un
 * jugador: aquí, en admin, sí se edita en claro (es el organizador quien
 * cuenta primero, al recorrer la ruta) porque esta pantalla solo la ve
 * quien organiza. `project_cuenta_senales_for_player` (minigames.py) es
 * quien recorta a UNA pregunta por jugador y sustituye la respuesta por su
 * hash justo antes de que el payload salga hacia el móvil.
 */
import { useState } from 'react'
import { compressImage, dataUrlKilobytes, describeImageError } from '../../lib/imageCompression'

type Question = {
  question: string
  answer: number
  tolerance: number
  hint_image_data_url: string
}

type Props = {
  config: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
}

const MIN_QUESTIONS = 2
const MAX_QUESTIONS = 5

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
    .map((item) => ({
      question: String(item.question ?? '').slice(0, 240),
      answer: clampInt(item.answer, 0, 999, 0),
      tolerance: clampInt(item.tolerance, 0, 20, 0),
      hint_image_data_url: String(item.hint_image_data_url ?? ''),
    }))

  while (questions.length < MIN_QUESTIONS) {
    questions.push({
      question: '',
      answer: 0,
      tolerance: 0,
      hint_image_data_url: '',
    })
  }

  return questions
}

export function CuentaSenalesEditor({ config, onChange }: Props) {
  const questions = readQuestions(config)
  // Aviso de la última foto que se ha intentado subir (o de si era demasiado grande).
  const [photoNotice, setPhotoNotice] = useState<{ index: number; text: string; failed: boolean } | null>(null)

  const updateQuestions = (next: Question[]) => onChange({ questions: next })

  const updateQuestion = (index: number, patch: Partial<Question>) => {
    const next = questions.map((question, i) => (i === index ? { ...question, ...patch } : question))
    updateQuestions(next)
  }

  const addQuestion = () => {
    if (questions.length >= MAX_QUESTIONS) return
    updateQuestions([...questions, { question: '', answer: 0, tolerance: 0, hint_image_data_url: '' }])
  }

  const removeQuestion = (index: number) => {
    if (questions.length <= MIN_QUESTIONS) return
    updateQuestions(questions.filter((_, i) => i !== index))
  }

  // La foto se recorta en cuadrado y se comprime hasta que quepa (≤ 520 000
  // caracteres, como el mosaico). Antes se leía el fichero tal cual: una foto de
  // móvil de varios MB viajaba a todos los jugadores y, pasando de 600 000
  // caracteres, el servidor la borraba sin decir nada.
  const handlePhoto = async (index: number, file: File | undefined, input?: HTMLInputElement) => {
    if (!file) return
    setPhotoNotice({ index, text: 'Preparando la foto…', failed: false })
    try {
      const compressed = await compressImage(file)
      updateQuestion(index, { hint_image_data_url: compressed })
      setPhotoNotice({
        index,
        text: `Foto preparada (${dataUrlKilobytes(compressed)} KB). Guarda el nodo.`,
        failed: false,
      })
    } catch (error) {
      setPhotoNotice({ index, text: describeImageError(error), failed: true })
    } finally {
      if (input) input.value = ''
    }
  }

  return (
    <div className="je">
      <p className="fl-nota">
        El jugador llega al punto y cuenta algo que se ve desde ahí: bancos, ventanas, farolas… Escribe entre 2 y 5
        preguntas: a cada uno le tocan unas, siempre las mismas, para que no se pasen la respuesta.
          </p>

      <p className="fl-nota" data-tono="aviso">
        Escríbelas recorriendo la ruta: cuenta tú primero lo que ve el jugador desde el nodo.
      </p>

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
                maxLength={240}
                placeholder="p.ej. ¿Cuántos bancos hay alrededor del cruceiro?"
                onChange={(event) => updateQuestion(index, { question: event.target.value })}
              />
            </label>

            <div className="fl-campos">
              <label>
                <span>Respuesta correcta</span>
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={question.answer}
                  onChange={(event) => updateQuestion(index, { answer: clampInt(event.target.value, 0, 999, 0) })}
                />
              </label>
              <label>
                <span>Tolerancia ±</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={question.tolerance}
                  onChange={(event) =>
                    updateQuestion(index, { tolerance: clampInt(event.target.value, 0, 20, 0) })
                  }
                />
              </label>
              <label>
                <span>Foto de pista (opcional)</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) =>
                    void handlePhoto(index, event.target.files?.[0], event.currentTarget)
                  }
                />
              </label>
            </div>

            {photoNotice && photoNotice.index === index ? (
              <p className="fl-nota" role={photoNotice.failed ? 'alert' : 'status'} data-tono={photoNotice.failed ? 'error' : undefined}>
                {photoNotice.text}
              </p>
            ) : null}

            {question.hint_image_data_url ? (
              <img className="je-foto" src={question.hint_image_data_url} alt={`Pista de la pregunta ${index + 1}`} />
            ) : null}
          </div>
        ))}

        <button type="button" className="fl-accion verde" disabled={questions.length >= MAX_QUESTIONS} onClick={addQuestion}>
          + Añadir pregunta {questions.length >= MAX_QUESTIONS ? '(máximo 5)' : ''}
        </button>
      </div>

      {/* 5/11: cuántas responde cada jugador seguidas (el nivel también lo fija: 1, 2 o 3). */}
      <label>
        <span>Preguntas que responde cada jugador, seguidas</span>
        <select
          value={clampInt(config.preguntas_por_jugador, 1, 3, 2)}
          onChange={(event) => onChange({ preguntas_por_jugador: clampInt(event.target.value, 1, 3, 2) })}
        >
          <option value={1}>1</option>
          <option value={2}>2</option>
          <option value={3}>3</option>
        </select>
      </label>

      <p className="fl-nota">
        2-5 preguntas, mínimo 2. La respuesta nunca se guarda en claro en el móvil del jugador: el
        servidor sustituye la respuesta por un hash antes de enviarla, y cada jugador recibe sólo sus
        preguntas (una, dos o tres seguidas, nunca más de las que hay escritas; cada fallo cuesta lo mismo).
      </p>
    </div>
  )
}

export default CuentaSenalesEditor
