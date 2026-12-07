import { useEffect, useMemo, useState } from 'react'
import {
  fetchAntiCheatFlags,
  fetchTiempos,
  fetchVerificacion,
  marcarVerificado,
  type AntiCheatSuspicion,
  type TiemposResponse,
  type VerificacionDeJugador,
} from '../../lib/adminApi'
import { describeAdminError } from '../../lib/adminErrors'
import { fraseDeAviso } from '../../lib/campo'
import { nuevoOpId } from '../../lib/accionesDeJugador'
import '../../styles/admin-verificar.css'

type Sospecha = AntiCheatSuspicion & { revisada_en?: number; revisada_como?: string }
type Jugador = TiemposResponse['jugadores'][number]

/** Motivos que dicen algo sobre la posición (a mano, simulada, saltos imposibles): van en su propio bloque. */
const MOTIVOS_DE_POSICION = new Set(['manual_position_used', 'manual_gps_outside_test_mode', 'impossible_travel_speed', 'gps_frozen', 'gps_exact_on_node'])

const FRANJA_RARA = 0.4 // a menos de un 40 % de la media, o a más del doble: se enseña

function minutos(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
  const s = Math.round(ms / 1000)
  return s >= 3600
    ? `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`
    : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`
}

function hora(ms: number | null | undefined): string {
  if (!ms) return '—'
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

/**
 * «Verificar ganador» (08/12): en una sola vista, todo lo que hay que mirar antes de entregar el premio a quien va
 * primero (o segundo o tercero): avisos del antitrampas con su motivo en palabras, nodos sospechosos, tiempos frente a
 * la media, posición a mano o con saltos, avances que llegaron por la cola sin red, y «Marcar como verificado» con nota
 * y deshacer. Sólo junta datos que ya existen (tiempos, anti-cheat-flags); lo único nuevo es guardar la marca.
 */
export default function VerificarGanadorPanel({ inicial }: { inicial?: string }) {
  const [tiempos, setTiempos] = useState<TiemposResponse | null>(null)
  const [avisos, setAvisos] = useState<Record<string, Sospecha[]>>({})
  const [marcas, setMarcas] = useState<Record<string, VerificacionDeJugador>>({})
  const [elegido, setElegido] = useState(inicial || '')
  const [nota, setNota] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  async function cargar() {
    setError('')
    try {
      const [t, a, v] = await Promise.all([fetchTiempos(), fetchAntiCheatFlags(), fetchVerificacion()])
      setTiempos(t)
      const porJugador: Record<string, Sospecha[]> = {}
      for (const p of a.players || []) porJugador[p.user] = p.suspicions as Sospecha[]
      setAvisos(porJugador)
      setMarcas(v.jugadores || {})
    } catch (e) {
      setError(describeAdminError(e, 'cargar'))
    }
  }

  useEffect(() => {
    void cargar()
  }, [])

  // La clasificación del servidor: terminados primero, por tiempo. Los tres de arriba se pueden elegir.
  const podio = useMemo(() => (tiempos?.jugadores || []).slice(0, 3), [tiempos])
  const j: Jugador | undefined = podio.find((p) => p.user === elegido) || podio[0]

  const datos = useMemo(() => {
    if (!j || !tiempos) return null
    const lista = avisos[j.user] || []
    const sospechas = lista.filter((s) => s.severity !== 'info')
    const sinRevisar = sospechas.filter((s) => !s.revisada_en)
    const deLaPosicion = lista.filter((s) => MOTIVOS_DE_POSICION.has(s.reason))
    const otros = tiempos.jugadores.filter((p) => p.user !== j.user)
    const mediaDe = (nodeId: string) => {
      const v = otros.flatMap((p) => p.nodos.filter((n) => n.node_id === nodeId && (n.applied_ms || 0) > 0).map((n) => n.applied_ms as number))
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
    }
    const frente = j.nodos
      .map((n) => ({ n, media: mediaDe(n.node_id) }))
      .filter((x) => x.media && x.n.applied_ms)
    const raros = frente.filter((x) => {
      const r = (x.n.applied_ms as number) / (x.media as number)
      return r < FRANJA_RARA || r > 2
    })
    return {
      lista,
      sospechas,
      sinRevisar,
      deLaPosicion,
      sospechosos: j.nodos.filter((n) => n.sospechoso),
      enPrueba: j.nodos.filter((n) => n.prueba || n.proximidad === 'modo_prueba'),
      sinGps: j.nodos.filter((n) => n.proximidad === 'sin_gps'),
      sinCola: j.nodos.filter((n) => n.origen === 'offline'),
      raros,
      comparados: frente.length,
    }
  }, [j, avisos, tiempos])

  if (error) return <p className="verif" role="alert">{error}</p>
  if (!tiempos) return <p className="verif" role="status">Cargando…</p>
  if (!j || !datos) return <p className="verif verif-nada">Todavía no hay jugadores con avances que verificar.</p>

  const marca = marcas[j.user]
  const verificado = Boolean(marca?.verificado)
  const pendientes = datos.sinRevisar.length + datos.sospechosos.length + datos.enPrueba.length

  async function guardar(valor: boolean) {
    if (!j) return
    setGuardando(true)
    setError('')
    try {
      const r = await marcarVerificado(j.user, valor, valor ? nota : '', nuevoOpId())
      setMarcas((m) => ({ ...m, [j.user]: { verificado: r.verificado, nota: r.nota, en: r.en, historial: r.historial } }))
      if (valor) setNota('')
    } catch (e) {
      setError(describeAdminError(e, 'guardar'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="verif">
      <div className="verif-elegir" role="group" aria-label="Quién verificar">
        {podio.map((p, i) => (
          <button key={p.user} type="button" aria-pressed={p.user === j.user} onClick={() => setElegido(p.user)}>
            {i + 1}.º {p.display_name}
            {marcas[p.user]?.verificado ? ' · verificado' : ''}
          </button>
        ))}
      </div>

      <p>
        <strong>{j.display_name}</strong> · {j.finished ? `terminó a las ${hora(j.finished_at)}` : `va por el nodo ${j.level} de ${tiempos.total_nodes}`} ·{' '}
        <span className="verif-num">{minutos(j.total_time_ms)}</span>
        {j.penalties_ms ? <span className="verif-num"> (penaliz. {minutos(j.penalties_ms)})</span> : null}
      </p>

      {pendientes > 0 ? (
        <div className="verif-veredicto grave" role="alert">
          <strong>Revisa esto antes de dar el premio</strong>
          <span>
            {datos.sinRevisar.length ? `${datos.sinRevisar.length} ${datos.sinRevisar.length === 1 ? 'aviso sin revisar' : 'avisos sin revisar'}` : null}
            {datos.sinRevisar.length && (datos.sospechosos.length || datos.enPrueba.length) ? ' · ' : null}
            {datos.sospechosos.length ? `${datos.sospechosos.length} ${datos.sospechosos.length === 1 ? 'nodo sospechoso' : 'nodos sospechosos'}` : null}
            {datos.sospechosos.length && datos.enPrueba.length ? ' · ' : null}
            {datos.enPrueba.length ? `${datos.enPrueba.length} ${datos.enPrueba.length === 1 ? 'nodo' : 'nodos'} en modo prueba` : null}
          </span>
        </div>
      ) : (
        <div className="verif-veredicto limpio">
          <strong>Sin avisos pendientes</strong>
          <span>Nada sin revisar en el antitrampas ni en los nodos.</span>
        </div>
      )}

      <section aria-label="Avisos del antitrampas">
        <h3>Avisos del antitrampas</h3>
        {datos.lista.length === 0 ? (
          <p className="verif-nada">Ninguno.</p>
        ) : (
          <ul className="verif-lista">
            {datos.lista.map((s, i) => {
              const { titulo, frase } = fraseDeAviso(s, [])
              return (
                <li key={`${s.reason}-${s.at}-${i}`}>
                  <span className="verif-fila-doble">
                    <span className="verif-etiqueta">{titulo}</span>
                    <span className="verif-num verif-nada">{hora(s.at * (s.at < 1e12 ? 1000 : 1))}</span>
                  </span>
                  <small>{frase}</small>
                  <small className={s.revisada_en || s.severity === 'info' ? undefined : 'verif-etiqueta pendiente'}>
                    {s.revisada_en ? `${s.revisada_como === 'penalizado' ? 'Penalizado' : 'Revisado'} a las ${hora(s.revisada_en)}` : s.severity === 'info' ? 'Nota, no acusa' : 'Sin revisar'}
                  </small>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section aria-label="Nodos sospechosos">
        <h3>Nodos marcados como sospechosos</h3>
        {datos.sospechosos.length === 0 && datos.enPrueba.length === 0 ? (
          <p className="verif-nada">Ninguno.</p>
        ) : (
          <ul className="verif-lista">
            {datos.sospechosos.map((n) => (
              <li key={`s-${n.node_id}`}>
                <span className="verif-etiqueta">{n.title || n.node_id}</span>
                <small>Marcado sospechoso por el servidor (p. ej. un juego superado sin haber abierto el nodo)</small>
              </li>
            ))}
            {datos.enPrueba.map((n) => (
              <li key={`p-${n.node_id}`}>
                <span className="verif-etiqueta">{n.title || n.node_id}</span>
                <small>Hecho en modo prueba: la posición no se comprobó</small>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Tiempos frente a la media">
        <h3>Tiempos en cada reto frente a la media</h3>
        {datos.comparados === 0 ? (
          <p className="verif-nada">No hay otros jugadores con los que comparar todavía.</p>
        ) : datos.raros.length === 0 ? (
          <p className="verif-nada">Los {datos.comparados} nodos que se pueden comparar están en línea con la media.</p>
        ) : (
          <ul className="verif-lista">
            {datos.raros.map(({ n, media }) => (
              <li key={n.node_id}>
                <span className="verif-fila-doble">
                  <span className="verif-etiqueta">{n.title || n.node_id}</span>
                  <span className="verif-num">{minutos(n.applied_ms)}</span>
                </span>
                <small>
                  Media de los demás: {minutos(media)} ·{' '}
                  {(n.applied_ms as number) < (media as number) ? 'mucho más rápido' : 'mucho más lento'}
                </small>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Posición">
        <h3>Posición a mano o saltos</h3>
        {datos.deLaPosicion.length === 0 && datos.sinGps.length === 0 ? (
          <p className="verif-nada">Sin posiciones puestas a mano ni saltos imposibles.</p>
        ) : (
          <ul className="verif-lista">
            {datos.deLaPosicion.map((s, i) => (
              <li key={`${s.reason}-${s.at}-${i}`}>
                <span className="verif-etiqueta">{fraseDeAviso(s, []).titulo}</span>
                <small>{fraseDeAviso(s, []).frase}</small>
              </li>
            ))}
            {datos.sinGps.map((n) => (
              <li key={`g-${n.node_id}`}>
                <span className="verif-etiqueta">{n.title || n.node_id}</span>
                <small>Avanzó sin dar ninguna posición de GPS</small>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Avances por la cola sin red">
        <h3>Avances que llegaron sin red</h3>
        {datos.sinCola.length === 0 ? (
          <p className="verif-nada">Todos los avances llegaron con red.</p>
        ) : (
          <ul className="verif-lista">
            {datos.sinCola.map((n) => (
              <li key={n.node_id}>
                <span className="verif-fila-doble">
                  <span className="verif-etiqueta">{n.title || n.node_id}</span>
                  <span className="verif-num">{hora(n.completed_at_ms)}</span>
                </span>
                <small>
                  Hora que dijo el móvil: {hora(n.completed_at_ms)} · declaró {minutos(n.declared_ms)}, el servidor vio {minutos(n.observed_ms)} ·{' '}
                  {n.fuente === 'observado' ? 'manda lo observado' : n.fuente === 'declarado' ? 'manda lo declarado' : 'sin apertura: vale lo declarado'}
                </small>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="verif-cierre" aria-label="Verificación">
        <h3>Verificación</h3>
        {verificado ? (
          <div className="verif-hecho">
            <strong>Verificado a las {hora(marca.en)}</strong>
            {marca.nota ? <span>{marca.nota}</span> : null}
          </div>
        ) : marca?.historial?.length ? (
          <p className="verif-nada">Se deshizo la verificación a las {hora(marca.en)}.</p>
        ) : null}
        {verificado ? (
          <button type="button" className="verif-boton" disabled={guardando} onClick={() => void guardar(false)}>
            {guardando ? 'Guardando…' : 'Deshacer verificación'}
          </button>
        ) : (
          <>
            <textarea aria-label="Nota (opcional)" placeholder="Nota (opcional): qué has comprobado" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} />
            <button type="button" className="verif-boton principal" disabled={guardando} onClick={() => void guardar(true)}>
              {guardando ? 'Guardando…' : 'Marcar como verificado'}
            </button>
          </>
        )}
        <p className="verif-nada">Queda anotado en el registro del panel, con su hora.</p>
      </section>
    </div>
  )
}
