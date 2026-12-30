import type { AdminReactOverviewStage } from '../lib/adminApi'
import { textoAlLlegar } from '../../shared/gameRegistry'
import { Cuenta, Fila, Grupo } from './Fila'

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
 * cada nodo con su texto de entrada (y el último, que cierra la ruta), y al tocar una fila se abre su editor. El editor de cada
 * elemento es el de siempre (Prólogo en Ajustes, el texto de cada nodo en su sección «Historia»); aquí solo se ve de un
 * vistazo qué tiene texto y qué no.
 */
export default function HistoriaPanel({ stages, prologoTitulo, prologoCuerpo, onPrologo, onIdentidad, onNodo }: Props) {
  const filas = [...stages].sort((a, b) => a.index - b.index)
  return (
    <div className="fl-panel">
      <Cuenta>{filas.length} nodos</Cuenta>
      <Grupo>Antes de salir</Grupo>
      <Fila titulo="Nombre de la misión y pantalla de acceso" onPulsar={onIdentidad} />
      <Fila
        titulo={prologoTitulo || 'Prólogo'}
        nota={resumen(prologoCuerpo) || undefined}
        valor={prologoCuerpo.trim() ? undefined : 'Sin escribir'}
        tono="aviso"
        onPulsar={onPrologo}
      />
      <Grupo>En la ruta</Grupo>
      {filas.map((s, i) => {
        const texto = resumen(textoAlLlegar(s))
        return (
          <Fila
            key={String(s.id ?? s.index)}
            delante={<span className="fl-numero-de-fila">{i + 1}</span>}
            titulo={s.intro_title || s.title || `Nodo ${i + 1}`}
            nota={texto || undefined}
            valor={texto ? undefined : 'Sin texto'}
            tono="aviso"
            onPulsar={() => onNodo(s)}
          />
        )
      })}
    </div>
  )
}
