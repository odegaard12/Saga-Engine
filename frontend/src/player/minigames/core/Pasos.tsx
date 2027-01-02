import './objetoDeJuego.css'

/** Las reglas de un juego antes de empezar, de una en una. 02/01: iban en un párrafo de letra pequeña que nadie leía. */
export function Pasos({ pasos }: { pasos: string[] }) {
  return (
    <ol className="juego-pasos">
      {pasos.map((texto, i) => (
        <li key={texto}>
          <b aria-hidden="true">{i + 1}</b>
          <span>{texto}</span>
        </li>
      ))}
    </ol>
  )
}
