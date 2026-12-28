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
import { Fila, Grupo, Opciones } from '../Fila'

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

  if (!tiempos || !j || !datos)
    return (
      <div className="fl-panel">
        <p className="fl-suelta" data-tono={error ? 'error' : undefined} role={error ? 'alert' : 'status'}>
          {error || (tiempos ? 'Todavía no hay jugadores con avances que verificar.' : 'Cargando…')}
        </p>
      </div>
    )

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
    <div className="fl-panel">
      <Opciones
        etiqueta="Quién verificar"
        opciones={podio.map((p, i) => [p.user, `${i + 1}.º ${p.display_name}`] as const)}
        valor={j.user}
        onCambiar={setElegido}
      />
      <Fila
        titulo={j.finished ? `Terminó a las ${hora(j.finished_at)}` : `Va por el nodo ${j.level} de ${tiempos.total_nodes}`}
        nota={j.penalties_ms ? `Penalización ${minutos(j.penalties_ms)}` : undefined}
        valor={minutos(j.total_time_ms)}
      />
      <div role={pendientes > 0 ? 'alert' : undefined}>
        <Fila
          titulo={pendientes > 0 ? 'Revisa esto antes de dar el premio' : 'Sin avisos pendientes'}
          nota={
            pendientes > 0
              ? [
                  datos.sinRevisar.length ? `${datos.sinRevisar.length} ${datos.sinRevisar.length === 1 ? 'aviso sin revisar' : 'avisos sin revisar'}` : '',
                  datos.sospechosos.length ? `${datos.sospechosos.length} ${datos.sospechosos.length === 1 ? 'nodo sospechoso' : 'nodos sospechosos'}` : '',
                  datos.enPrueba.length ? `${datos.enPrueba.length} ${datos.enPrueba.length === 1 ? 'nodo' : 'nodos'} en modo prueba` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              : 'Nada sin revisar en el antitrampas ni en los nodos'
          }
          valor={pendientes > 0 ? pendientes : 'Limpio'}
          tono={pendientes > 0 ? 'error' : 'bien'}
        />
      </div>

      <Grupo>Qué mirar</Grupo>
      <Fila titulo="Avisos del antitrampas" valor={datos.lista.length || 'Ninguno'} tono={datos.sinRevisar.length ? 'aviso' : undefined}>
        {datos.lista.length
          ? datos.lista.map((s, i) => {
              const { titulo, frase } = fraseDeAviso(s, [])
              const sinRevisar = !s.revisada_en && s.severity !== 'info'
              return (
                <Fila
                  key={`${s.reason}-${s.at}-${i}`}
                  titulo={titulo}
                  nota={`${hora(s.at * (s.at < 1e12 ? 1000 : 1))} · ${frase}`}
                  valor={
                    s.revisada_en
                      ? `${s.revisada_como === 'penalizado' ? 'Penalizado' : 'Revisado'} a las ${hora(s.revisada_en)}`
                      : sinRevisar
                        ? 'Sin revisar'
                        : 'Nota, no acusa'
                  }
                  tono={sinRevisar ? 'aviso' : undefined}
                />
              )
            })
          : undefined}
      </Fila>
      <Fila
        titulo="Nodos sospechosos"
        valor={datos.sospechosos.length + datos.enPrueba.length || 'Ninguno'}
        tono={datos.sospechosos.length + datos.enPrueba.length ? 'aviso' : undefined}
      >
        {datos.sospechosos.length + datos.enPrueba.length ? (
          <>
            {datos.sospechosos.map((n) => (
              <Fila
                key={`s-${n.node_id}`}
                titulo={n.title || n.node_id}
                nota="Marcado sospechoso por el servidor (p. ej. un juego superado sin haber abierto el nodo)"
              />
            ))}
            {datos.enPrueba.map((n) => (
              <Fila key={`p-${n.node_id}`} titulo={n.title || n.node_id} nota="Hecho en modo prueba: la posición no se comprobó" />
            ))}
          </>
        ) : undefined}
      </Fila>
      <Fila
        titulo="Tiempos frente a la media"
        nota={
          datos.comparados === 0
            ? 'No hay otros jugadores con los que comparar todavía'
            : datos.raros.length === 0
              ? `Los ${datos.comparados} nodos que se pueden comparar están en línea`
              : undefined
        }
        valor={datos.raros.length ? `${datos.raros.length} raros` : undefined}
        tono="aviso"
      >
        {datos.raros.length
          ? datos.raros.map(({ n, media }) => (
              <Fila
                key={n.node_id}
                titulo={n.title || n.node_id}
                nota={`Media de los demás: ${minutos(media)} · ${(n.applied_ms as number) < (media as number) ? 'mucho más rápido' : 'mucho más lento'}`}
                valor={minutos(n.applied_ms)}
              />
            ))
          : undefined}
      </Fila>
      <Fila
        titulo="Posición a mano o saltos"
        valor={datos.deLaPosicion.length + datos.sinGps.length || 'Ninguno'}
        tono={datos.deLaPosicion.length + datos.sinGps.length ? 'aviso' : undefined}
      >
        {datos.deLaPosicion.length + datos.sinGps.length ? (
          <>
            {datos.deLaPosicion.map((s, i) => (
              <Fila key={`${s.reason}-${s.at}-${i}`} titulo={fraseDeAviso(s, []).titulo} nota={fraseDeAviso(s, []).frase} />
            ))}
            {datos.sinGps.map((n) => (
              <Fila key={`g-${n.node_id}`} titulo={n.title || n.node_id} nota="Avanzó sin dar ninguna posición de GPS" />
            ))}
          </>
        ) : undefined}
      </Fila>
      <Fila titulo="Avances que llegaron sin red" valor={datos.sinCola.length || 'Ninguno'}>
        {datos.sinCola.length
          ? datos.sinCola.map((n) => (
              <Fila
                key={n.node_id}
                titulo={n.title || n.node_id}
                nota={`Declaró ${minutos(n.declared_ms)}, el servidor vio ${minutos(n.observed_ms)} · ${
                  n.fuente === 'observado' ? 'manda lo observado' : n.fuente === 'declarado' ? 'manda lo declarado' : 'sin apertura: vale lo declarado'
                }`}
                valor={hora(n.completed_at_ms)}
              />
            ))
          : undefined}
      </Fila>

      <Grupo>Verificación</Grupo>
      {verificado ? (
        <Fila titulo={`Verificado a las ${hora(marca.en)}`} nota={marca.nota || undefined} />
      ) : (
        <div className="fl-cuerpo fl-suelta">
          {marca?.historial?.length ? <p>Se deshizo la verificación a las {hora(marca.en)}.</p> : null}
          <label>
            Nota (opcional): qué has comprobado
            <textarea maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} />
          </label>
        </div>
      )}
      <p className="fl-suelta fl-nota">Queda anotado en el registro del panel, con su hora.</p>

      <div className="fl-pie">
        {error ? (
          <p data-tono="error" role="alert">
            {error}
          </p>
        ) : null}
        {verificado ? (
          <button type="button" className="fl-accion" disabled={guardando} onClick={() => void guardar(false)}>
            {guardando ? 'Guardando…' : 'Deshacer verificación'}
          </button>
        ) : (
          <button type="button" className="fl-guardar" disabled={guardando} onClick={() => void guardar(true)}>
            {guardando ? 'Guardando…' : 'Marcar como verificado'}
          </button>
        )}
      </div>
    </div>
  )
}
