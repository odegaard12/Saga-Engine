import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import type { PlayerGamePayload } from '../../types/player'
import {
  getOfflineMissionSummary,
  saveLocalProgressSnapshot,
  type OfflineMissionSummary,
} from '../offline/missionPack'
import { flushOfflineEvents } from '../offline/localFirst'
import { avancesYaContados, contarAvancesPendentes } from '../offline/cola'
import { cadaMientrasVisible } from '../../shared/cadaMientrasVisible'
import { useTextosDePantallas } from './useTextosDePantallas'

type Props = {
  user: string
  payload: PlayerGamePayload
  /**
   * Abre «Prepararse»: la misma comprobación y descarga que la pantalla de carga
   * (app, misión y mapa, con su barra cada una) y los permisos.
   *
   * Este panel tenía su propia descarga, aparte: bajaba la configuración, la
   * partida y el mapa a la vez, sin comprobar nada, sin mirar la cola pendiente
   * (el jugador retrocedía) y diciendo «preparado» aunque algo hubiera fallado.
   * Ya no: hay UNA sola, y esto la abre.
   */
  onPrepararTodo?: () => void
}

type Action = 'save' | 'sync' | null

export function MissionPackPanel({ user, payload, onPrepararTodo }: Props) {
  const tx = useTextosDePantallas().pack
  const [summary, setSummary] = useState<OfflineMissionSummary | null>(null)

  // 05/12: los avances sin enviar, con la MISMA cuenta que la cabecera del mapa y el chip de cobertura (sólo nodos, de
  // la cola única) y desde el primer pintado. Antes sumaba todo lo de la cola (aperturas, posiciones) más la cola vieja
  // de localStorage, y empezaba en 0: «Todo al día» con «1 avance espera» encima tras recargar sin red.
  const [contados, setContados] = useState<number | undefined>(() => avancesYaContados(user))
  const pending = contados ?? 0

  const [action, setAction] = useState<Action>(null)

  const [message, setMessage] = useState<string | null>(null)

  const [error, setError] = useState(false)

  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  )

  const refresh = useCallback(async () => {
    setOnline(typeof navigator === 'undefined' ? true : navigator.onLine !== false)

    setContados(await contarAvancesPendentes(user).catch(() => avancesYaContados(user)))

    try {
      setSummary(await getOfflineMissionSummary(user))
    } catch {
      setSummary(null)
    }
  }, [user])

  useEffect(() => {
    void refresh()

    const parar = cadaMientrasVisible(refresh, 5000)

    window.addEventListener('online', refresh)
    window.addEventListener('offline', refresh)
    window.addEventListener('storage', refresh)

    return () => {
      parar()
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [refresh])

  const downloaded = Boolean(summary?.hasPack)

  const busy = action !== null

  function download() {
    if (busy || !onPrepararTodo) return
    onPrepararTodo()
  }

  async function save() {
    if (busy) return

    setAction('save')
    setMessage(null)
    setError(false)

    try {
      await saveLocalProgressSnapshot(payload)
      await refresh()
      setMessage(tx.guardado)
    } catch {
      setError(true)
      setMessage(tx.noGuardado)
    } finally {
      setAction(null)
    }
  }

  async function sync() {
    if (busy || !online) return

    setAction('sync')
    setMessage(null)
    setError(false)

    try {
      await flushOfflineEvents(user)
      await refresh()

      const remaining = await contarAvancesPendentes(user).catch(() => 0)

      if (remaining > 0) {
        setError(true)
        setMessage(tx.quedan(remaining))
      } else {
        setMessage(tx.sincronizado)
      }
    } catch {
      setError(true)
      setMessage(tx.errorSync)
    } finally {
      setAction(null)
    }
  }

  const statusLabel = downloaded
    ? online
      ? tx.preparado
      : tx.listoSinRed
    : online
      ? tx.porPreparar
      : tx.sinConexion

  return (
    <section style={card}>
      <div style={topRow}>
        <strong style={title}>{tx.titulo}</strong>

        <span style={{ ...estado, color: downloaded ? 'var(--s-ok)' : online ? 'var(--s-texto-2)' : 'var(--s-aviso)' }}>
          {statusLabel}
        </span>
      </div>

      <button
        type="button"
        // 28/12: con todo guardado ya no es lo que hay que hacer aquí: pasa a secundario.
        className={downloaded ? 'saga-btn-secondary' : 'saga-btn-primary'}
        disabled={busy || !online || !onPrepararTodo}
        onClick={download}
      >
        {downloaded ? tx.actualizar : tx.preparar}
      </button>

      {/* 2/11: «Guardar progreso» y «Sincronizar» son de rescate (la app sincroniza sola): plegados en «Avanzado». Con
          avances pendientes se avisa en el título para que no se escondan del todo. */}
      <details style={avanzado}>
        <summary style={avanzadoTitulo}>
          {/* 4/11: había dos «Avanzado» iguales en Herramientas: cada uno dice ya qué guarda. */}
          {tx.avanzado}{pending > 0 ? tx.pendientes(pending) : ''}
        </summary>
      <div style={actions}>
        <button
          type="button"
          className="saga-btn-secondary"
          disabled={busy}
          onClick={save}
        >
          {action === 'save' ? tx.guardando : tx.guardarProgreso}
        </button>

        <button
          type="button"
          className="saga-btn-secondary"
          disabled={busy || !online || pending === 0}
          onClick={sync}
        >
          {action === 'sync'
            ? tx.sincronizando
            : pending > 0
              ? tx.sincronizar(pending)
              : contados === 0
                ? tx.todoAlDia
                : '…'}
        </button>
      </div>
      </details>

      {message ? <div style={error ? messageError : messageOk}>{message}</div> : null}
    </section>
  )
}

const avanzado: CSSProperties = { marginTop: 4 }
const avanzadoTitulo: CSSProperties = {
  cursor: 'pointer',
  // 14/11: 44 px de alto (se toca con el dedo) y el color del tema: el fijo claro era invisible en Día (1,1:1).
  minHeight: 44,
  display: 'flex',
  alignItems: 'center',
  padding: '0 2px',
  color: 'rgba(var(--a-texto-rgb, 226, 238, 255), 0.8)',
  font: '700 12.5px system-ui, sans-serif',
}

const card: CSSProperties = {
  display: 'grid',
  gap: 10,
}

const topRow: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: 10,
}

const title: CSSProperties = {
  color: 'var(--s-texto)',
  fontSize: 16,
  fontWeight: 800,
}

/** El estado del mapa guardado: el dato por el que se abre esta hoja. Texto, sin píldora. */
const estado: CSSProperties = { fontSize: 13, fontWeight: 700, textAlign: 'right' }

const actions: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: 7,
}

const messageBase: CSSProperties = {
  padding: '8px 10px',
  borderRadius: 'var(--theme-radius-card)',
  fontSize: 12,
  fontWeight: 850,
}

const messageOk: CSSProperties = {
  ...messageBase,
  background: 'rgba(var(--theme-done), .11)',
  color: '#dcfce7',
}

const messageError: CSSProperties = {
  ...messageBase,
  background: 'rgba(220,38,38,.13)',
  color: '#fee2e2',
}
