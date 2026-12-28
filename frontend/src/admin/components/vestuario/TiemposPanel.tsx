import { Fragment, useEffect, useState } from 'react'
import { fetchTiempos, type TiemposResponse } from '../../lib/adminApi'
import { describeAdminError } from '../../lib/adminErrors'
import { etiquetaVeredicto } from '../../lib/etiquetasProximidad'
import {
  boton,
  formatoHora,
  formatoTiempo,
  nota,
  notaError,
  tabla,
  tablaWrap,
  td as tdBase,
  th,
} from './estilos'

// 16/10: en el móvil «0m 00s» se partía en dos líneas y el nombre se separaba de su flecha. La tabla ya se
// desliza de lado (tablaWrap) cuando no cabe. 28/12: lo que sobra se esconde según lo que mida la caja, no la pantalla.
const td = { ...tdBase, whiteSpace: 'nowrap' as const }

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
  const [abierto, setAbierto] = useState<string>('')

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
    <div className="admin-cms-local-panel admin-settings-panel admin-panel-modern">
      <div className="admin-panel-hero">
        <div>
          <h2>Tiempos calculados por el servidor</h2>
          <p>
            Tiempo de cada nodo = el mayor entre lo que declara el móvil y lo que el servidor vio
            pasar desde que el jugador abrió el nodo hasta que lo superó (como mucho 30 min).
            Caminar entre nodos no cuenta. Las penalizaciones se suman siempre. A igual tiempo, gana
            quien acabó antes.
          </p>
        </div>
        <div className="admin-panel-count">
          <strong>{jugadores.filter((j) => j.finished).length}</strong>
          <span>han terminado</span>
        </div>
      </div>

      <section className="admin-settings-section-modern">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" style={{ ...boton, flex: '1 1 140px' }} disabled={cargando} onClick={() => void cargar()}>
            {cargando ? 'Cargando…' : 'Recargar'}
          </button>
          {onVerificar ? (
            <button type="button" style={{ ...boton, flex: '1 1 140px' }} onClick={onVerificar}>
              Verificar ganador
            </button>
          ) : null}
        </div>
        {error ? <p style={notaError}>{error}</p> : null}

        <div style={{ ...tablaWrap, marginTop: 10 }} className="saga-tabla-caja">
          <table style={tabla} className="saga-tabla-estrecha">
            <thead>
              <tr>
                <th style={th}>#</th>
                <th style={th}>Jugador</th>
                <th style={th}>Nodos</th>
                <th style={th}>Total</th>
                <th style={th} className="saga-col-ancha">
                  Penaliz.
                </th>
                <th style={th} className="saga-col-ancha">
                  Acabó
                </th>
                <th style={th}>Sospechas</th>
              </tr>
            </thead>
            <tbody>
              {jugadores.map((j, i) => (
                <Fragment key={j.user}>
                  <tr
                    style={{
                      cursor: 'pointer',
                      background: abierto === j.user ? 'rgba(255,255,255,.05)' : undefined,
                    }}
                    onClick={() => setAbierto(abierto === j.user ? '' : j.user)}
                  >
                    <td style={td}>{i + 1}</td>
                    <td style={{ ...td, fontWeight: 800 }}>
                      {abierto === j.user ? '▾ ' : '▸ '}
                      {j.display_name}
                      {j.apto_premio === false ? (
                        <small style={{ display: 'block', color: '#f87171', fontWeight: 800 }}>
                          No apto para premio (modo prueba o nodo sospechoso)
                        </small>
                      ) : null}
                      {j.nodos_modo_prueba?.length || j.nodos_sin_gps?.length ? (
                        <small
                          style={{ display: 'block', color: '#fbbf24', fontWeight: 600 }}
                          title="Sólo informativo: no penaliza"
                        >
                          {j.nodos_modo_prueba?.length
                            ? `${etiquetaVeredicto('modo_prueba')}: ${j.nodos_modo_prueba.length} `
                            : ''}
                          {j.nodos_sin_gps?.length
                            ? `${etiquetaVeredicto('sin_gps')}: ${j.nodos_sin_gps.length}`
                            : ''}
                        </small>
                      ) : null}
                    </td>
                    <td style={td}>
                      {j.level}/{datos?.total_nodes ?? '—'}
                    </td>
                    <td style={{ ...td, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                      {j.total_time_ms ? formatoTiempo(j.total_time_ms) : '—'}
                    </td>
                    <td style={td} className="saga-col-ancha">
                      {j.penalties_ms ? formatoTiempo(j.penalties_ms) : '—'}
                    </td>
                    <td style={td} className="saga-col-ancha">
                      {j.finished ? formatoHora(j.finished_at) : '—'}
                    </td>
                    <td
                      style={{
                        ...td,
                        color: j.suspicion_count ? '#fbbf24' : '#94a3b8',
                        fontWeight: 800,
                      }}
                    >
                      {j.suspicion_count ? `${j.suspicion_count} ${j.suspicion_count === 1 ? 'aviso' : 'avisos'}` : '0'}
                    </td>
                  </tr>
                  {abierto === j.user ? (
                    <tr>
                      <td style={tdBase} colSpan={7}>
                        {/* En el móvil esas dos columnas no caben (17/10): van aquí, al abrir al jugador. */}
                        <p style={nota} className="saga-solo-estrecho">
                          Penalización: {formatoTiempo(j.penalties_ms)} · Acabó:{' '}
                          {j.finished ? formatoHora(j.finished_at) : '—'}
                        </p>
                        {j.nodos.length === 0 ? (
                          <p style={nota}>Aún no ha superado ningún nodo.</p>
                        ) : (
                          <table style={tabla} className="saga-tabla-apilada">
                            <thead>
                              <tr>
                                <th style={th}>Nodo</th>
                                <th style={th}>Declarado</th>
                                <th style={th}>Observado</th>
                                <th style={th}>Aplicado</th>
                                <th style={th}>Penaliz.</th>
                                <th style={th}>Vía</th>
                                <th style={th}>Proximidad</th>
                                <th style={th}>Sospechas</th>
                              </tr>
                            </thead>
                            <tbody>
                              {j.nodos.map((n) => (
                                <tr key={n.level}>
                                  <td data-t="Nodo" style={td}>
                                    {n.level + 1}. {n.title}
                                  </td>
                                  <td data-t="Declarado" style={td}>{formatoTiempo(n.declared_ms)}</td>
                                  <td data-t="Observado" style={td}>{formatoTiempo(n.observed_ms)}</td>
                                  <td data-t="Aplicado"
                                    style={{
                                      ...td,
                                      fontWeight: 800,
                                      color: n.fuente === 'observado' ? '#fbbf24' : '#e2e8f0',
                                    }}
                                    title={FUENTE[n.fuente] || n.fuente}
                                  >
                                    {formatoTiempo(n.applied_ms)}
                                    <small className="saga-solo-estrecho">{FUENTE[n.fuente] || n.fuente}</small>
                                  </td>
                                  <td data-t="Penaliz." style={td}>
                                    {n.penalty_ms ? formatoTiempo(n.penalty_ms) : '—'}
                                  </td>
                                  <td data-t="Vía" style={td}>
                                    {n.origen === 'offline'
                                      ? 'sin cobertura'
                                      : n.origen === 'online'
                                        ? 'con red'
                                        : '—'}
                                  </td>
                                  <td data-t="Proximidad"
                                    style={{
                                      ...td,
                                      color:
                                        n.proximidad === 'lejos'
                                          ? '#f87171'
                                          : n.proximidad === 'modo_prueba' ||
                                              n.prueba ||
                                              n.proximidad === 'sin_gps'
                                            ? '#fbbf24'
                                            : '#94a3b8',
                                    }}
                                    title="Sólo informativo: no penaliza"
                                  >
                                    {n.prueba && n.proximidad !== 'modo_prueba'
                                      ? `${etiquetaVeredicto('modo_prueba')}${n.proximidad === 'lejos' ? ` · ${etiquetaVeredicto('lejos')}` : ''}`
                                      : etiquetaVeredicto(n.proximidad) || '—'}
                                  </td>
                                  <td data-t="Sospechas"
                                    style={{
                                      ...td,
                                      color: n.sospechas.length ? '#fbbf24' : '#94a3b8',
                                    }}
                                  >
                                    {n.sospechas.length
                                      ? n.sospechas
                                          .map((s) => MOTIVO[s.reason] || s.reason)
                                          .join(' · ')
                                      : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                        <p style={nota}>
                          En amarillo, los nodos donde manda lo que vio el servidor (el móvil
                          declaró menos). El porqué, al pasar el ratón por el aplicado; en el móvil sale debajo.
                        </p>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
