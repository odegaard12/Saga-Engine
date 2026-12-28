import { useEffect, useState } from 'react'
import { fetchTiempos, type TiemposResponse } from '../../lib/adminApi'
import { describeAdminError } from '../../lib/adminErrors'
import { etiquetaVeredicto } from '../../lib/etiquetasProximidad'
import { Cuenta, Fila, Grupo } from '../Fila'
import { formatoHora, formatoTiempo } from './estilos'

const FUENTE: Record<string, string> = {
  observado: 'manda lo observado',
  declarado: 'manda lo declarado',
  sin_apertura: 'sin apertura: vale lo declarado',
  sin_hora: 'sin hora del evento: vale lo declarado',
  sin_registro: 'partida anterior a esta versión',
}

const MOTIVO: Record<string, string> = {
  declared_time_exceeds_observed: 'Declara más de lo que cabe',
  completion_faster_than_possible: 'Demasiado rápido',
  offline_event_timestamp_in_future: 'Hora del futuro',
  impossible_travel_speed: 'Velocidad imposible',
  manual_position_used: 'Posición puesta a mano (prueba)',
}

/**
 * Revisión de la clasificación ANTES de dar el premio: por jugador y nodo, lo
 * que declaró el móvil, lo que observó el servidor, lo que se aplicó y las
 * sospechas. Sólo lectura. La regla está en backend/app/runtime/tiempos_de_nodo.py.
 */
export default function TiemposPanel({ onVerificar }: { onVerificar?: () => void } = {}) {
  const [datos, setDatos] = useState<TiemposResponse | null>(null)
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)

  async function cargar() {
    setCargando(true)
    setError('')
    try {
      setDatos(await fetchTiempos())
    } catch (e) {
      setError(describeAdminError(e, 'cargar'))
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => {
    void cargar()
  }, [])

  const jugadores = datos?.jugadores || []

  return (
    <div className="fl-panel">
      {datos ? <Cuenta>{jugadores.filter((j) => j.finished).length} de {jugadores.length} han terminado</Cuenta> : null}
      <Fila titulo="Cómo se cuenta">
        <p>
          El tiempo de cada nodo es el mayor entre lo que declara el móvil y lo que el servidor vio pasar desde que el jugador abrió
          el nodo hasta que lo superó (como mucho 30 min). Caminar entre nodos no cuenta. Las penalizaciones se suman siempre. A igual
          tiempo, gana quien acabó antes.
        </p>
      </Fila>
      {error ? (
        <p className="fl-suelta" data-tono="error" role="alert">
          {error}
        </p>
      ) : null}
      <Grupo dato="Tiempo total">Clasificación</Grupo>
      {!datos && !error ? (
        <p className="fl-suelta" role="status">
          Cargando…
        </p>
      ) : null}
      {datos && !jugadores.length ? <p className="fl-suelta">Todavía no hay jugadores con avances.</p> : null}
      {jugadores.map((j, i) => {
        const prueba = j.nodos_modo_prueba?.length || 0
        const sinGps = j.nodos_sin_gps?.length || 0
        const dudas = [
          j.apto_premio === false ? 'no apto para premio' : '',
          j.suspicion_count ? `${j.suspicion_count} ${j.suspicion_count === 1 ? 'sospecha' : 'sospechas'}` : '',
          prueba ? `${etiquetaVeredicto('modo_prueba')}: ${prueba}` : '',
          sinGps ? `${etiquetaVeredicto('sin_gps')}: ${sinGps}` : '',
        ].filter(Boolean)
        return (
          <Fila
            key={j.user}
            perezosa
            delante={<span className="fl-numero-de-fila">{i + 1}</span>}
            titulo={j.display_name}
            nota={
              <>
                {j.finished ? `Acabó a las ${formatoHora(j.finished_at)}` : `Nodo ${j.level} de ${datos?.total_nodes ?? '—'}`}
                {j.penalties_ms ? ` · penalización ${formatoTiempo(j.penalties_ms)}` : ''}
                {dudas.length ? (
                  <span className="fl-renglon" data-tono={j.apto_premio === false ? 'error' : 'aviso'}>
                    {dudas.join(' · ')}
                  </span>
                ) : null}
              </>
            }
            valor={j.total_time_ms ? formatoTiempo(j.total_time_ms) : '—'}
          >
            {j.nodos.length === 0 ? <p>Aún no ha superado ningún nodo.</p> : null}
            {j.nodos.map((n) => {
              const enPrueba = n.prueba || n.proximidad === 'modo_prueba'
              const posicion = [
                enPrueba ? etiquetaVeredicto('modo_prueba') : '',
                n.proximidad && n.proximidad !== 'modo_prueba' ? etiquetaVeredicto(n.proximidad) : '',
              ].filter(Boolean)
              return (
                <Fila
                  key={n.level}
                  titulo={`${n.level + 1}. ${n.title}`}
                  nota={
                    <>
                      {[
                        `declaró ${formatoTiempo(n.declared_ms)}, el servidor vio ${formatoTiempo(n.observed_ms)}`,
                        FUENTE[n.fuente] || n.fuente,
                        n.penalty_ms ? `penalización ${formatoTiempo(n.penalty_ms)}` : '',
                        n.origen === 'offline' ? 'sin cobertura' : '',
                        ...posicion,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      {n.sospechas.length ? (
                        <span className="fl-renglon" data-tono="aviso">
                          {n.sospechas.map((s) => MOTIVO[s.reason] || s.reason).join(' · ')}
                        </span>
                      ) : null}
                    </>
                  }
                  valor={formatoTiempo(n.applied_ms)}
                  tono={n.proximidad === 'lejos' ? 'error' : n.fuente === 'observado' || enPrueba || n.proximidad === 'sin_gps' ? 'aviso' : undefined}
                />
              )
            })}
          </Fila>
        )
      })}

      <div className="fl-pie">
        <button type="button" className="fl-accion" disabled={cargando} onClick={() => void cargar()}>
          {cargando ? 'Cargando…' : 'Recargar'}
        </button>
        {onVerificar ? (
          <button type="button" className="fl-accion verde" onClick={onVerificar}>
            Verificar ganador
          </button>
        ) : null}
      </div>
    </div>
  )
}
