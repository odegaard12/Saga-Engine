import { useEffect, useRef, useState } from 'react'
import {
  fetchAdminEvents,
  fetchAntiCheatFlags,
  markAdminEvent,
  type AdminEvent,
  type AdminEventStatus,
  type AntiCheatPlayerFlags,
} from '../lib/adminApi'
import { describeAdminError } from '../lib/adminErrors'
import { tituloDeMotivo } from '../lib/campo'
import { etiquetaProximidad } from '../lib/etiquetasProximidad'
import { useEstadoEnVivo } from '../lib/estadoEnVivo'
import { Fila, Grupo } from './Fila'
import {
  EVENTS_PAGE_LIMIT,
  describePendingCount,
  pendientesTrasMarcar,
  sortEventsNewestFirst,
} from '../lib/adminEventsView'

const ETIQUETA_MOTIVO: Record<string, string> = {
  impossible_travel_speed: 'Velocidad imposible entre nodos',
  completion_faster_than_possible: 'Reto superado demasiado rápido',
  offline_event_timestamp_in_future: 'Evento offline con fecha futura',
  left_app_during_minigame: 'Salió de la app durante el minijuego',
  opened_app_switcher_during_minigame: 'Abrió el selector de apps durante el minijuego',
  manual_position_used: 'Posición puesta a mano (modo prueba)',
  // Revisión de la evidencia de la partida (backend/app/runtime/evidencia.py):
  // el servidor vuelve a comprobar lo que el móvil dio por bueno. Son avisos,
  // no bloqueos: el jugador avanzó igual.
  evidence_answer_mismatch: 'La respuesta enviada no cuadra con la del servidor',
  evidence_rounds_mismatch: 'Las rondas de la partida no cuadran con lo que tocaba',
  evidence_penalty_short: 'Penalización recortada respecto a los fallos',
  evidence_too_fast: 'Rondas contestadas más rápido de lo humano',
  evidence_qr_mismatch: 'El QR leído no es el del nodo',
  evidence_gps_far_mapa_mudo: 'Mapa mudo: ningún GPS cerca del punto real',
  evidence_gps_missing: 'Mapa mudo completado sin muestras de GPS',
  evidence_missing: 'Partida sin la evidencia que exige el juego (móvil modificado)',
  juego_retirado: 'Nodo con un juego retirado del editor (revisar la partida)',
  evidence_legacy_client: 'Nodo completado sin evidencia (app antigua)',
  evidence_unreadable: 'Evidencia ilegible',
}

type Estado = 'idle' | 'loading' | 'done' | 'error'

const ETIQUETA_ESTADO: Record<AdminEventStatus, string> = {
  pending: 'Pendiente',
  synced: 'Leído',
  failed: 'Fallido',
  ignored: 'Ignorado',
}

function formatFecha(iso?: string): string {
  if (!iso) return '—'
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return iso
  return fecha.toLocaleString()
}

function formatFechaMs(ms?: number): string {
  if (!ms) return '—'
  const fecha = new Date(ms)
  if (Number.isNaN(fecha.getTime())) return String(ms)
  return fecha.toLocaleString()
}

/**
 * Registro de actividad del servidor: heartbeats, QR escaneados, acciones de
 * admin... Antes esto sólo se podía ver leyendo events.json a mano en el
 * servidor. Aquí se lista con /api/admin/events y se puede marcar como
 * leído (estado "synced") con /api/admin/events/mark.
 */
export default function ActivityPanel() {
  const [eventos, setEventos] = useState<AdminEvent[]>([])
  // Total de pendientes según el servidor, si lo manda (la lista se corta en 200).
  const [pendientesServidor, setPendientesServidor] = useState<number | null>(null)
  const [estado, setEstado] = useState<Estado>('idle')
  const [aviso, setAviso] = useState('')
  const [filtroEstado, setFiltroEstado] = useState<'' | AdminEventStatus>('')
  const [marcando, setMarcando] = useState<string>('')

  // Sospechas de trampa: sección aparte porque no son "actividad" del
  // servidor, son avisos para que el organizador decida algo.
  const [sospechas, setSospechas] = useState<AntiCheatPlayerFlags[]>([])
  const [estadoSospechas, setEstadoSospechas] = useState<Estado>('idle')

  async function cargarSospechas() {
    setEstadoSospechas('loading')
    try {
      const respuesta = await fetchAntiCheatFlags()
      if (respuesta.status === 'ok') {
        setSospechas(respuesta.players || [])
        setEstadoSospechas('done')
      } else {
        setEstadoSospechas('error')
      }
    } catch {
      setEstadoSospechas('error')
    }
  }

  async function cargar() {
    setEstado('loading')
    setAviso('')
    try {
      const respuesta = await fetchAdminEvents({
        limit: EVENTS_PAGE_LIMIT,
        status: filtroEstado || undefined,
      })
      if (respuesta.status !== 'ok') {
        setEstado('error')
        setAviso(respuesta.detail || 'No se pudo cargar la actividad.')
        return
      }
      // Más recientes primero, por la fecha de cada evento: el orden en que los
      // devuelve el servidor no se da por supuesto.
      setEventos(sortEventsNewestFirst(respuesta.events || []))
      // El servidor cuenta los pendientes aparte (COUNT), sin depender de lo que quepa
      // en la página: es el número bueno aunque haya filtro.
      setPendientesServidor(
        typeof respuesta.pending_count === 'number' ? respuesta.pending_count : null
      )
      setEstado('done')
    } catch (error) {
      setEstado('error')
      setAviso(describeAdminError(error, 'cargar'))
    }
  }

  useEffect(() => {
    void cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtroEstado])

  useEffect(() => {
    void cargarSospechas()
  }, [])

  // 24/11: el sondeo de la partida trae cuántas sospechas quedan sin revisar; si cambia, se vuelve a pedir la lista (antes
  // sólo al abrir o con «Recargar»). La primera cifra no cuenta: la lista ya se pidió al abrir.
  const { avisos } = useEstadoEnVivo()
  const avisosVistos = useRef<number | null | undefined>(undefined)
  useEffect(() => {
    if (avisos === null || avisos === undefined) return
    if (avisosVistos.current !== undefined && avisosVistos.current !== avisos) void cargarSospechas()
    avisosVistos.current = avisos
  }, [avisos])

  async function marcarLeido(evento: AdminEvent) {
    setMarcando(evento.id)
    try {
      const respuesta = await markAdminEvent(evento.id, 'synced')
      if (respuesta.status === 'ok' && respuesta.event) {
        const marcado = respuesta.event as AdminEvent
        setEventos((actuales) => actuales.map((item) => (item.id === evento.id ? marcado : item)))
        setPendientesServidor((total) => pendientesTrasMarcar(total, evento.status, marcado.status))
      } else {
        window.alert(respuesta.detail || 'No se pudo marcar como leído.')
      }
    } catch (error) {
      window.alert(`No se pudo marcar como leído: ${describeAdminError(error)}`)
    } finally {
      setMarcando('')
    }
  }

  // No se afirma «200 pendientes» cuando solo se han cargado 200 filas.
  const pendientes = describePendingCount(eventos, EVENTS_PAGE_LIMIT, pendientesServidor)
  const contarPendientes =
    pendientesServidor !== null || !filtroEstado || filtroEstado === 'pending'

  return (
    <div className="fl-panel">
      <Grupo dato="No cambian la clasificación: lo decides tú">Avisos de trampas</Grupo>
      {estadoSospechas === 'loading' && sospechas.length === 0 ? (
        <p className="fl-suelta" role="status">
          Cargando…
        </p>
      ) : estadoSospechas === 'error' ? (
        <p className="fl-suelta" data-tono="error" role="alert">
          No se han podido cargar los avisos.
        </p>
      ) : sospechas.length === 0 ? (
        <p className="fl-suelta">Sin sospechas de momento.</p>
      ) : (
        sospechas.map((jugador) => {
          const ultima = jugador.suspicions[0]
          return (
            <Fila
              key={jugador.user}
              titulo={jugador.display_name}
              nota={
                ultima
                  ? `${etiquetaProximidad(ultima.reason) || ETIQUETA_MOTIVO[ultima.reason] || tituloDeMotivo(ultima.reason)} · ${formatFechaMs(ultima.at)}`
                  : undefined
              }
              valor={
                jugador.suspicion_count
                  ? `${jugador.suspicion_count} ${jugador.suspicion_count === 1 ? 'sospecha' : 'sospechas'}`
                  : `${jugador.info_count} ${jugador.info_count === 1 ? 'nota' : 'notas'}`
              }
              tono={jugador.suspicion_count ? 'aviso' : undefined}
            />
          )
        })
      )}

      <Grupo dato={contarPendientes ? `${pendientes.text} sin leer` : null}>Eventos del servidor</Grupo>
      <div className="fl-filtros">
        <select
          className="fl-corto"
          value={filtroEstado}
          onChange={(event) => setFiltroEstado(event.target.value as '' | AdminEventStatus)}
          aria-label="Estado de los eventos"
        >
          <option value="">Todos los estados</option>
          <option value="pending">Pendientes</option>
          <option value="synced">Leídos</option>
          <option value="failed">Fallidos</option>
          <option value="ignored">Ignorados</option>
        </select>
        <button type="button" className="fl-accion" disabled={estado === 'loading'} onClick={() => void cargar()}>
          {estado === 'loading' ? 'Cargando…' : 'Recargar'}
        </button>
      </div>
      {pendientes.exact ? null : (
        <p className="fl-nota">Sólo se cargan los {EVENTS_PAGE_LIMIT} más recientes: puede haber más pendientes.</p>
      )}
      {estado === 'error' ? (
        <p className="fl-suelta" data-tono="error" role="alert">
          {aviso}
        </p>
      ) : eventos.length === 0 ? (
        <p className="fl-suelta">No hay actividad que mostrar con este filtro.</p>
      ) : (
        eventos.map((evento) => (
          <Fila
            key={evento.id}
            titulo={evento.type}
            nota={[formatFecha(evento.created_at), evento.user, evento.source, evento.error].filter(Boolean).join(' · ')}
            valor={ETIQUETA_ESTADO[evento.status] || evento.status}
            tono={evento.status === 'failed' ? 'error' : evento.status === 'pending' ? 'aviso' : undefined}
            accion={
              evento.status === 'pending' || evento.status === 'failed' ? (
                <button type="button" className="fl-accion" disabled={marcando === evento.id} onClick={() => void marcarLeido(evento)}>
                  {marcando === evento.id ? 'Marcando…' : 'Marcar leído'}
                </button>
              ) : null
            }
          />
        ))
      )}
    </div>
  )
}
