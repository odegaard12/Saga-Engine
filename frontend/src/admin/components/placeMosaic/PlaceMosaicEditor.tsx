import { useMemo, useState, type ChangeEvent } from 'react'
// La reducción de fotos (cuadrado + tope de 520 000 caracteres) es común a los
// editores con foto: vive en lib/imageCompression.ts.
import { compressImage, dataUrlKilobytes } from '../../lib/imageCompression'
import { Opciones } from '../Fila'

const TAMANOS = [
  [2, '2×2'],
  [3, '3×3'],
  [4, '4×4'],
] as const

type Props = {
  config: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
}

function clampInteger(value: unknown, fallback: number, minimum: number, maximum: number) {
  const parsed = Number(value)

  if (!Number.isFinite(parsed)) {
    return fallback
  }

  return Math.max(minimum, Math.min(maximum, Math.round(parsed)))
}

function validImage(value: unknown) {
  const image = String(value || '').trim()

  return (
    image.length <= 600_000 &&
    (image.startsWith('data:image/jpeg;base64,') ||
      image.startsWith('data:image/png;base64,') ||
      image.startsWith('data:image/webp;base64,'))
  )
}

function answerChoices(value: unknown) {
  const items = Array.isArray(value) ? value.map((item) => String(item)).slice(0, 4) : []

  if (items.length >= 2) {
    return items
  }

  return ['Puerta', 'Escudo', 'Campana']
}

export default function PlaceMosaicEditor({ config, onChange }: Props) {
  const [message, setMessage] = useState('')

  const imageData = String(config.image_data_url || '')

  const hasImage = validImage(imageData)

  const imageKilobytes = hasImage ? dataUrlKilobytes(imageData) : 0

  const gridSize = clampInteger(config.grid_size, 4, 2, 4)

  const configuredPreviewMs = clampInteger(config.preview_ms, 5000, 0, 6000)

  // Lo que se enseña es lo que se juega: el móvil aplica EXACTAMENTE esta
  // misma regla (placeMosaic/RuntimeScreen.tsx). Se conserva por los nodos ya
  // guardados con 2500 -el valor por defecto antiguo, que el servidor sigue
  // dando a un nodo sin preview_ms- y que hoy se juegan con 5 s. Los nodos
  // nuevos ya guardan 5000 (registro y familyConfigs.ts), así que para ellos
  // lo guardado y lo jugado coinciden sin remapeo.
  const previewMs =
    configuredPreviewMs <= 0
      ? 0
      : configuredPreviewMs <= 2500
        ? 5000
        : Math.max(4000, configuredPreviewMs)

  const maxMoves = clampInteger(config.max_moves, 0, 0, 500)

  // 6/12 (el organizador): la pregunta del lugar va siempre; ya no hay casilla para quitarla.
  const requireQuestion = true

  const choices = useMemo(() => answerChoices(config.final_choices), [config.final_choices])

  const correctIndex = clampInteger(config.final_correct_index, 0, 0, choices.length - 1)

  const question = String(config.final_question || '')

  const questionValid =
    !requireQuestion ||
    (question.trim().length >= 3 &&
      choices.length >= 2 &&
      choices.every((item) => item.trim().length > 0))

  const configReady = hasImage && questionValid

  const statusText = !hasImage
    ? 'Falta la fotografía'
    : !questionValid
      ? 'Revisa la pregunta'
      : 'Listo para guardar'

  async function handleImage(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]

    if (!file) return

    setMessage('Preparando la fotografía…')

    try {
      const nextImage = await compressImage(file)

      onChange({
        objective: 'image_mosaic',
        game_id: 'place_mosaic',
        completion_method: 'puzzle',
        image_data_url: nextImage,
        image_alt: String(config.image_alt || file.name.replace(/\.[^.]+$/, '')).slice(0, 120),
        grid_size: gridSize,
        grid_cols: gridSize,
        grid_rows: gridSize,
      })

      setMessage('Fotografía preparada. Guarda el nodo.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo preparar la imagen.')
    } finally {
      input.value = ''
    }
  }

  function updateChoices(next: string[], nextCorrect = correctIndex) {
    const normalized = next.slice(0, 4)

    onChange({
      final_choices: normalized,
      final_correct_index: Math.max(0, Math.min(normalized.length - 1, nextCorrect)),
    })
  }

  return (
    <section className="je" aria-label="Editor de Mosaico del lugar">
      <p className="fl-nota">
        Sube una fotografía del punto real. Se recorta, comprime y guarda dentro de la misión para jugar sin conexión.
      </p>
      <p data-tono={configReady ? 'bien' : hasImage ? 'aviso' : 'error'} role="status">
        {statusText}
      </p>

          <h4 className="fl-grupo">Fotografía del lugar</h4>

          {hasImage ? (
            <div className="je-lienzo">
              <img src={imageData} alt={String(config.image_alt || 'Fotografía del reto')} />
            </div>
          ) : (
            <div className="je-lienzo je-vacio">
              Usa una fotografía clara del molino, estatua, fachada, grabado o detalle que el
              jugador pueda observar en el lugar real.
            </div>
          )}

          {hasImage ? <p className="fl-nota">Lista para jugar sin conexión · {imageKilobytes} KB</p> : null}
          <label>
            <span>{hasImage ? 'Cambiar fotografía' : 'Subir fotografía'}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => void handleImage(event)}
            />
            <small>JPG, PNG o WebP. Se comprime automáticamente.</small>
          </label>

          {hasImage ? (
            <button
              type="button"
              className="fl-accion peligro"
              onClick={() => {
                onChange({
                  image_data_url: '',
                })

                setMessage('Fotografía eliminada.')
              }}
            >
              Quitar fotografía
            </button>
          ) : null}

          <label>
            Descripción de la imagen
            <input
              value={String(config.image_alt || '')}
              maxLength={120}
              placeholder="Ejemplo: Fachada del molino"
              onChange={(event) =>
                onChange({
                  image_alt: event.target.value,
                })
              }
            />
          </label>
          <h4 className="fl-grupo">Vista previa del mosaico</h4>

          {hasImage ? (
            <div
              className="je-lienzo je-piezas"
              style={{
                gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
              }}
            >
              {Array.from(
                {
                  length: gridSize * gridSize,
                },
                (_, index) => {
                  const row = Math.floor(index / gridSize)

                  const col = index % gridSize

                  const x = gridSize <= 1 ? 0 : (col / (gridSize - 1)) * 100

                  const y = gridSize <= 1 ? 0 : (row / (gridSize - 1)) * 100

                  return (
                    <div
                      key={index}
                      className="je-pieza"
                      style={{
                        backgroundImage: `url("${imageData}")`,
                        backgroundSize: `${gridSize * 100}% ${gridSize * 100}%`,
                        backgroundPosition: `${x}% ${y}%`,
                      }}
                    />
                  )
                }
              )}
            </div>
          ) : (
            <div className="je-lienzo je-vacio">La cuadrícula aparecerá al subir una fotografía.</div>
          )}

          <div className="fl-campos">
            <div className="je-grupo fl-ancho">
              Tamaño del tablero
              <Opciones
                etiqueta="Tamaño del tablero"
                opciones={TAMANOS}
                valor={gridSize}
                onCambiar={(size) => onChange({ grid_size: size, grid_cols: size, grid_rows: size })}
              />
            </div>

            <label>
              Tiempo para observar la imagen
              <select
                value={previewMs}
                onChange={(event) =>
                  onChange({
                    preview_ms: Number(event.target.value),
                  })
                }
              >
                <option value={0}>No mostrar</option>

                <option value={4000}>4 segundos</option>

                <option value={5000}>5 segundos · recomendado</option>

                <option value={6000}>6 segundos</option>
              </select>
              <small>La imagen inicial nunca durará menos de cuatro segundos.</small>
            </label>

            <label>
              Límite de movimientos
              <input
                type="number"
                min={0}
                max={500}
                value={maxMoves}
                onChange={(event) =>
                  onChange({
                    max_moves: clampInteger(event.target.value, 0, 0, 500),
                  })
                }
              />
              <small>0 significa sin límite.</small>
            </label>
          </div>

          {requireQuestion ? (
            <div className="je-item">
              <label>
                Pregunta final
                <textarea
                  value={question}
                  maxLength={180}
                  placeholder="¿Qué símbolo aparece sobre la puerta?"
                  onChange={(event) =>
                    onChange({
                      final_question: event.target.value,
                    })
                  }
                />
              </label>

              <p className="fl-nota">Marca la respuesta correcta</p>

              {choices.map((choice, index) => (
                <div className="je-respuesta con-quitar" key={`mosaic-answer-${index}`}>
                  <input
                    type="radio"
                    name="mosaic-correct-answer"
                    checked={correctIndex === index}
                    aria-label={`Respuesta correcta ${index + 1}`}
                    onChange={() =>
                      onChange({
                        final_correct_index: index,
                      })
                    }
                  />

                  <input
                    value={choice}
                    maxLength={60}
                    placeholder={`Respuesta ${index + 1}`}
                    onChange={(event) => {
                      const next = [...choices]

                      next[index] = event.target.value

                      updateChoices(next)
                    }}
                  />

                  <button
                    type="button"
                    className="fl-accion peligro"
                    disabled={choices.length <= 2}
                    onClick={() => {
                      const next = choices.filter((_, itemIndex) => itemIndex !== index)

                      const nextCorrect =
                        correctIndex === index
                          ? 0
                          : correctIndex > index
                            ? correctIndex - 1
                            : correctIndex

                      updateChoices(next, nextCorrect)
                    }}
                  >
                    Quitar
                  </button>
                </div>
              ))}

              <div className="fl-acciones">
                <button
                  type="button"
                  className="fl-accion verde"
                  disabled={choices.length >= 4}
                  onClick={() => updateChoices([...choices, `Opción ${choices.length + 1}`])}
                >
                  Añadir respuesta
                </button>
              </div>
            </div>
          ) : null}

          <p className="fl-nota" aria-live="polite">
            {message}
          </p>

      <p className="fl-nota">
        En el móvil se mezclan las piezas. El jugador toca dos piezas para intercambiarlas. Cuando
        reconstruye la fotografía, completa la pregunta final si está activada.
      </p>
    </section>
  )
}
