import type { AdminReactOverviewStage } from '../lib/adminApi'

type Props = {
  stages: AdminReactOverviewStage[]
  prologoTitulo: string
  prologoCuerpo: string
  onPrologo: () => void
  onIdentidad: () => void
  onNodo: (stage: AdminReactOverviewStage) => void
}

function resumen(texto: string | undefined): string {
  const limpio = (texto || '').replace(/\s+/g, ' ').trim()
  return limpio.length > 110 ? `${limpio.slice(0, 107)}…` : limpio
}

/**
 * «Historia y textos» (8/12, Historia A): la historia en el orden en que la lee el jugador. Primero el prólogo, luego
 * cada nodo con su texto de entrada (y el último, que cierra la ruta), cada uno con su botón «Editar». El editor de cada
 * elemento es el de siempre (Prólogo en Ajustes, el texto de cada nodo en su sección «Historia»); aquí solo se ve de un
 * vistazo qué tiene texto y qué no.
 */
export default function HistoriaPanel({ stages, prologoTitulo, prologoCuerpo, onPrologo, onIdentidad, onNodo }: Props) {
  const filas = [...stages].sort((a, b) => a.index - b.index)
  return (
    <div className="historia-lista">
      <ol>
        <li>
          <span className="historia-orden">Antes de salir</span>
          <button type="button" onClick={onPrologo}>
            <strong>{prologoTitulo || 'Prólogo'}</strong>
            <small>{resumen(prologoCuerpo) || 'Sin historia inicial todavía'}</small>
            <span>Editar</span>
          </button>
        </li>
        {filas.map((s, i) => {
          const texto = resumen(s.intro_body || s.content)
          return (
            <li key={String(s.id ?? s.index)}>
              <span className="historia-orden">{i === filas.length - 1 && filas.length > 1 ? `Nodo ${i + 1}, el final` : `Nodo ${i + 1}`}</span>
              <button type="button" onClick={() => onNodo(s)}>
                <strong>{s.intro_title || s.title || `Nodo ${i + 1}`}</strong>
                <small>{texto || 'Sin texto de historia'}</small>
                <span>Editar</span>
              </button>
            </li>
          )
        })}
      </ol>
      <button type="button" className="historia-aparte" onClick={onIdentidad}>
        Nombre de la misión y pantalla de acceso
      </button>
    </div>
  )
}
