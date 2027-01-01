import { useEffect, useMemo, useRef, useState } from 'react'
import {
  downloadMatchLogExport,
  fetchAdminReactOverview,
  fetchMatchLog,
  type AdminReactOverviewProfile,
  type MatchLogEntry,
} from '../lib/adminApi'
import { describeAdminError } from '../lib/adminErrors'
import { etiquetaProximidad } from '../lib/etiquetasProximidad'
import { Cuenta, Fila, Grupo, Opciones } from './Fila'
import IncidenciasDeLaApp from './IncidenciasDeLaApp'

type Estado = 'idle' | 'loading' | 'done' | 'error'
type Vista = 'nodos' | 'cronologica'

// Tipos de evento que merecen una «!» delante; el resto lleva un punto (el texto ya dice qué pasó).
const TIPOS_CON_PROBLEMA = new Set([
  'advance_rejected', 'suspicion', 'app_sin_red', 'app_gps_error', 'app_reto_fallo', 'app_avance_rechazado',
  'app_avance_error', 'app_codigo_mal', 'app_qr_fallo', 'app_camara_denegada', 'app_error',
])

const ETIQUETA_POR_TIPO: Record<string, string> = {
  session_open: 'Sesión abierta',
  position_sample: 'Posición',
  node_opened: 'Nodo abierto',
  node_completed: 'Nodo completado',
  advance: 'Nodo completado',
  advance_rejected: 'Avance NO aplicado por el servidor',
  minigame_started: 'Minijuego iniciado',
  minigame_finished: 'Minijuego terminado',
  minigame_restarted: 'Minijuego reiniciado',
  qr_scanned: 'QR escaneado',
  nfc_url_opened: 'NFC abierto',
  inventory_item_collected: 'Objeto recogido',
  inventory_item_used: 'Objeto usado',
  team_ready: 'Equipo listo',
  team_proof_created: 'Prueba de equipo creada',
  team_proof_accepted: 'Prueba de equipo aceptada',
  offline_sync_batch: 'Sincronización tras un tramo sin cobertura',
  offline_sync_received: 'Sincronización sin cobertura',
  suspicion: 'Sospecha de trampa',
  info_note: 'Nota informativa',
  time_returned: 'Tiempo devuelto por fallos de la app',
  // Caja negra del móvil (llega en lotes al volver la cobertura).
  app_inicio: 'Abre la app',
  app_dentro: 'Entra en el mapa',
  app_oculta: 'Sale de la app',
  app_visible: 'Vuelve a la app',
  app_sin_red: 'Se queda sin red',
  app_con_red: 'Vuelve la red',
  app_gps_error: 'Falla el GPS',
  app_gps_vuelve: 'Vuelve el GPS',
  app_hoja: 'Abre el nodo',
  app_comenzar: 'Pulsa «Comenzar»',
  app_reto_fallo: 'Fallo en el reto',
  app_reto_superado: 'Reto superado',
  app_reto_reinicio: 'El reto se reinicia (salió de la app)',
  app_avance_ok: 'Avance aceptado',
  app_avance_sin_red: 'Avance guardado sin red',
  app_avance_rechazado: 'Avance rechazado',
  app_avance_error: 'Error al avanzar',
  app_codigo_mal: 'Código incorrecto',
  app_qr_fallo: 'La cámara o el QR fallan',
  app_camara_denegada: 'Sin permiso de cámara',
  app_error: 'Error de la app',
  app_reloj: 'Cambió la hora del móvil',
  app_otro: 'Otro paso de la app',
}

/** Los motivos del motor antitrampas, en español. Mismo texto que en Actividad. */
const ETIQUETA_MOTIVO: Record<string, string> = {
  impossible_travel_speed: 'Velocidad imposible entre nodos',
  completion_faster_than_possible: 'Reto superado demasiado rápido',
  offline_event_timestamp_in_future: 'Evento offline con fecha futura',
  left_app_during_minigame: 'Salió de la app durante el minijuego',
  opened_app_switcher_during_minigame: 'Abrió el selector de apps durante el minijuego',
  manual_position_used: 'Posición puesta a mano (modo prueba)',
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
}

/** Campos del payload que son fontanería de la cola y no ayudan a revisar. */
const CAMPOS_RUIDO = new Set([
  'client_event_id',
  'local_event_id',
  'local_created_at',
  'retry_count',
  'seq',
  'offline_at_creation',
  'offline',
  'sync_delay_ms',
  'node_id',
  'via',
  'local_progress',
  'level_after',
])

const SIN_NODO = '__sin_nodo__'

function formatFecha(iso?: string): string {
  if (!iso) return '—'
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return iso
  return fecha.toLocaleString()
}

function formatHora(iso?: string): string {
  if (!iso) return '—'
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return iso
  return fecha.toLocaleTimeString()
}

function formatDuracion(ms: number): string {
  const segundos = Math.round(ms / 1000)
  if (segundos < 90) return `${segundos} s`
  const minutos = Math.round(segundos / 60)
  if (minutos < 90) return `${minutos} min`
  return `${(minutos / 60).toFixed(1)} h`
}

function payloadDe(entrada: MatchLogEntry): Record<string, unknown> {
  return entrada.payload && typeof entrada.payload === 'object' ? entrada.payload : {}
}

function resumenPayload(payload?: Record<string, unknown>): string {
  if (!payload || Object.keys(payload).length === 0) return '—'
  const texto = Object.entries(payload)
    .filter(
      ([clave, valor]) =>
        !CAMPOS_RUIDO.has(clave) && valor !== null && valor !== undefined && valor !== ''
    )
    .map(
      ([clave, valor]) =>
        `${clave}: ${typeof valor === 'object' ? JSON.stringify(valor) : String(valor)}`
    )
    .join(' · ')
  return texto || '—'
}

function descargarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  document.body.removeChild(enlace)
  URL.revokeObjectURL(url)
}

function esSospecha(entrada: MatchLogEntry): boolean {
  return entrada.severity === 'suspicion' || entrada.type === 'suspicion'
}

function sinCobertura(entrada: MatchLogEntry): boolean {
  return Boolean(payloadDe(entrada).offline)
}

function retrasoMs(entrada: MatchLogEntry): number {
  const retraso = Number(payloadDe(entrada).sync_delay_ms)
  return Number.isFinite(retraso) ? retraso : 0
}

function cuando(entrada: MatchLogEntry): string {
  return entrada.occurred_at || entrada.client_created_at || entrada.created_at
}

type GrupoDeNodo = {
  clave: string
  titulo: string
  entradas: MatchLogEntry[]
}

type GrupoDeJugador = {
  user: string
  nombre: string
  entradas: MatchLogEntry[]
  nodos: GrupoDeNodo[]
}

/**
 * Agrupa la línea de tiempo por jugador y, dentro, por nodo.
 *
 * Las filas llegan ordenadas por CUÁNDO OCURRIERON. Una fila sin nodo -una
 * posición, la apertura de sesión- se pega al nodo en curso, que es en lo que
 * estaba el jugador en ese momento; antes del primer nodo van a «Antes del
 * primer nodo». Un nodo nuevo abre grupo en la primera fila que lo nombra.
 */
function agrupar(entradas: MatchLogEntry[]): GrupoDeJugador[] {
  const porJugador = new Map<string, GrupoDeJugador>()

  for (const entrada of entradas) {
    let grupo = porJugador.get(entrada.user)
    if (!grupo) {
      grupo = {
        user: entrada.user,
        nombre: entrada.display_name || entrada.user,
        entradas: [],
        nodos: [],
      }
      porJugador.set(entrada.user, grupo)
    }
    grupo.entradas.push(entrada)
  }

  for (const grupo of porJugador.values()) {
    let actual: GrupoDeNodo | null = null
    const vistos = new Map<string, GrupoDeNodo>()

    for (const entrada of grupo.entradas) {
      const nodoId = String(payloadDe(entrada).node_id ?? '').trim()

      if (nodoId) {
        let nodo = vistos.get(nodoId)
        if (!nodo) {
          const indice = payloadDe(entrada).node_index
          nodo = {
            clave: nodoId,
            titulo:
              indice !== undefined && indice !== null
                ? `Nodo ${Number(indice) + 1} · id ${nodoId}`
                : `Nodo id ${nodoId}`,
            entradas: [],
          }
          vistos.set(nodoId, nodo)
          grupo.nodos.push(nodo)
        }
        actual = nodo
        nodo.entradas.push(entrada)
        continue
      }

      if (!actual) {
        actual = { clave: SIN_NODO, titulo: 'Antes del primer nodo', entradas: [] }
        vistos.set(SIN_NODO, actual)
        grupo.nodos.push(actual)
      }
      actual.entradas.push(entrada)
    }
  }

  return Array.from(porJugador.values())
}

function detalleDeAvance(entrada: MatchLogEntry): string {
  const p = payloadDe(entrada)
  const partes: string[] = []
  if (p.kind) partes.push(`tipo ${String(p.kind)}`)
  if (p.game_id) partes.push(`juego ${String(p.game_id)}`)
  if (p.time_spent_ms !== undefined && p.time_spent_ms !== null)
    partes.push(`tiempo ${formatDuracion(Number(p.time_spent_ms))}`)
  if (Number(p.penalty_ms) > 0) partes.push(`penalización ${formatDuracion(Number(p.penalty_ms))}`)
  if (p.manual) partes.push('código de respaldo')
  if (p.gano_por) partes.push(`ganado por ${String(p.gano_por)}`)
  if (p.via) partes.push(`llegó por ${String(p.via)}`)
  if (p.evidencia) partes.push(`evidencia ${String(p.evidencia)}`)
  if (p.respuestas) partes.push(`respuestas ${JSON.stringify(p.respuestas)}`)
  if (p.rondas_n !== undefined) partes.push(`${String(p.rondas_n)} rondas`)
  if (p.fallos !== undefined) partes.push(`${String(p.fallos)} fallos`)
  if (p.qr_leido) partes.push(`QR «${String(p.qr_leido)}»`)
  if (p.gps_n !== undefined) {
    partes.push(
      `GPS ${String(p.gps_n)} muestras` +
        (p.gps_manual_n ? ` (${String(p.gps_manual_n)} manuales)` : '') +
        (p.gps_distancia_minima_m !== undefined
          ? `, a ${String(p.gps_distancia_minima_m)} m como mínimo`
          : '')
    )
  }
  if (Array.isArray(p.sospechas) && p.sospechas.length) {
    partes.push(
      `${(p.sospechas as string[]).map((motivo) => etiquetaProximidad(motivo) || ETIQUETA_MOTIVO[motivo] || motivo).join(', ')}`
    )
  }
  return partes.join(' · ') || '—'
}

function detalleDe(entrada: MatchLogEntry): string {
  if (entrada.type === 'advance' || entrada.type === 'node_completed')
    return detalleDeAvance(entrada)

  if (esSospecha(entrada)) {
    const p = payloadDe(entrada)
    const motivo = String(p.reason || '')
    const resto = resumenPayload({ ...p, reason: undefined })
    return `${etiquetaProximidad(motivo) || ETIQUETA_MOTIVO[motivo] || motivo}${resto !== '—' ? ` — ${resto}` : ''}`
  }

  if (entrada.type === 'advance_rejected') {
    const p = payloadDe(entrada)
    return `motivo: ${String(p.error || '?')} · el servidor iba por el nodo ${Number(p.server_level ?? 0) + 1}`
  }

  if (entrada.type === 'offline_sync_batch') {
    const p = payloadDe(entrada)
    return (
      `${String(p.event_count ?? '?')} eventos subidos de golpe` +
      (p.delay_ms ? ` · el más viejo llevaba ${formatDuracion(Number(p.delay_ms))} esperando` : '')
    )
  }

  if (entrada.type === 'position_sample') {
    const p = payloadDe(entrada)
    const lat = Number(p.lat)
    const lon = Number(p.lon)
    const coords =
      Number.isFinite(lat) && Number.isFinite(lon) ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : '—'
    return `${coords}${p.accuracy ? ` (±${String(p.accuracy)} m)` : ''}${p.source === 'manual' ? ' · manual' : ''}`
  }

  return resumenPayload(payloadDe(entrada))
}

/**
 * Registro de partida: qué hizo cada jugador durante la ruta, para revisar
 * después y detectar trampas. Sólo hay filas mientras la misión estuvo
 * PROGRAMADA y ACTIVA (ver backend/app/runtime/match_log.py) -fuera de esa
 * ventana no se anota nada-.
 *
 * Pensado para repasar la partida en casa: por jugador, por nodo, con la hora
 * a la que PASÓ cada cosa (la del móvil) y la hora a la que llegó, los tramos
 * sin cobertura marcados y las sospechas resaltadas.
 */
export default function MatchLogPanel({ missionLaunchAt = '' }: { missionLaunchAt?: string }) {
  // Sin fecha de inicio de la misión NO se anota nada (ni este registro ni los
  // rastros GPS): el panel se veía vacío sin decir por qué (informe A13).
  const sinFechaDeInicio = !String(missionLaunchAt || '').trim()
  const [jugadores, setJugadores] = useState<AdminReactOverviewProfile[]>([])
  const [jugadorId, setJugadorId] = useState('')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [soloSospechas, setSoloSospechas] = useState(false)
  const [soloSinCobertura, setSoloSinCobertura] = useState(false)
  const [vista, setVista] = useState<Vista>('nodos')

  const [entradas, setEntradas] = useState<MatchLogEntry[]>([])
  const [estado, setEstado] = useState<Estado>('idle')
  const [aviso, setAviso] = useState('')
  const [exportando, setExportando] = useState<'' | 'json' | 'csv'>('')

  useEffect(() => {
    void (async () => {
      try {
        const overview = await fetchAdminReactOverview()
        if (overview.status === 'ok') {
          setJugadores(overview.profiles || [])
        }
      } catch {
        // Sin lista de jugadores el filtro por texto libre sigue funcionando.
      }
    })()
  }, [])

  function consulta() {
    return {
      user: jugadorId || undefined,
      desde: desde ? new Date(desde).toISOString() : undefined,
      hasta: hasta ? new Date(hasta).toISOString() : undefined,
      solo_sospechas: soloSospechas || undefined,
      solo_sin_cobertura: soloSinCobertura || undefined,
    }
  }

  const vezRef = useRef(0)
  async function cargar() {
    // Con dos filtros seguidos y poca red, la respuesta del primero podía llegar la última.
    const vez = ++vezRef.current
    setEstado('loading')
    setAviso('')
    try {
      const respuesta = await fetchMatchLog(consulta())
      if (vez !== vezRef.current) return
      if (respuesta.status !== 'ok') {
        setEstado('error')
        setAviso(respuesta.detail || 'No se pudo cargar el registro de partida.')
        return
      }
      // Ya viene ordenado por cuándo ocurrió cada cosa.
      setEntradas([...(respuesta.entries || [])])
      setEstado('done')
    } catch (error) {
      if (vez !== vezRef.current) return
      setEstado('error')
      setAviso(describeAdminError(error, 'cargar'))
    }
  }

  // Jugador y casillas filtran al momento; las fechas, con su botón (se escriben a trozos).
  useEffect(() => {
    void cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jugadorId, soloSospechas, soloSinCobertura])

  async function exportar(formato: 'json' | 'csv') {
    setExportando(formato)
    try {
      const blob = await downloadMatchLogExport({ ...consulta(), formato })
      descargarBlob(blob, `registro-de-partida-${jugadorId || 'todos'}.${formato}`)
    } catch (error) {
      window.alert(`No se pudo exportar el registro: ${describeAdminError(error, 'cargar')}`)
    } finally {
      setExportando('')
    }
  }

  const sospechas = entradas.filter(esSospecha).length
  const sinRed = entradas.filter(sinCobertura).length
  const nodosCompletados = entradas.filter((entrada) => entrada.type === 'advance').length
  const grupos = useMemo(() => agrupar(entradas), [entradas])

  return (
    <div className="fl-panel">
      {entradas.length ? <Cuenta>{entradas.length === 1 ? '1 fila' : `${entradas.length} filas`}</Cuenta> : null}
      {sinFechaDeInicio ? (
        <p className="fl-suelta" data-tono="aviso" role="status">
          El Registro de partida está apagado: la misión no tiene fecha de inicio y, sin ella, no se anota nada (ni esto ni los
          rastros GPS). Ponla en Ajustes, en «Fecha de inicio»; vale una hora que ya haya pasado.
        </p>
      ) : null}

      <Opciones
        etiqueta="Cómo ordenarlo"
        opciones={[['nodos', 'Por nodo'], ['cronologica', 'Por hora']] as const}
        valor={vista}
        onCambiar={setVista}
      />
      <div className="fl-filtros">
        <select className="fl-corto" value={jugadorId} onChange={(event) => setJugadorId(event.target.value)} aria-label="Jugador">
          <option value="">Todos los jugadores</option>
          {jugadores.map((jugador) => (
            <option key={jugador.id} value={jugador.id}>
              {jugador.display_name || jugador.id}
            </option>
          ))}
        </select>
        <label className="fl-casilla">
          <input type="checkbox" checked={soloSospechas} onChange={(event) => setSoloSospechas(event.target.checked)} />
          Sólo sospechas
        </label>
        <label className="fl-casilla">
          <input type="checkbox" checked={soloSinCobertura} onChange={(event) => setSoloSinCobertura(event.target.checked)} />
          Sólo sin cobertura
        </label>
        {estado === 'loading' ? <small role="status">Cargando…</small> : null}
      </div>

      {/* 26/12: lo que se usa de vez en cuando, plegado; ocupaba una pantalla entera del móvil antes de la primera fila. */}
      <Fila titulo="Fechas y exportar">
        <div className="fl-campos">
          <label>
            Desde
            <input type="datetime-local" value={desde} onChange={(event) => setDesde(event.target.value)} />
          </label>
          <label>
            Hasta
            <input type="datetime-local" value={hasta} onChange={(event) => setHasta(event.target.value)} />
          </label>
        </div>
        <div className="fl-acciones">
          <button type="button" className="fl-accion verde" disabled={estado === 'loading'} onClick={() => void cargar()}>
            Aplicar fechas
          </button>
          <button type="button" className="fl-accion" disabled={exportando !== ''} onClick={() => void exportar('json')}>
            {exportando === 'json' ? 'Exportando…' : 'Exportar JSON'}
          </button>
          <button type="button" className="fl-accion" disabled={exportando !== ''} onClick={() => void exportar('csv')}>
            {exportando === 'csv' ? 'Exportando…' : 'Exportar CSV'}
          </button>
        </div>
      </Fila>

      {estado === 'error' ? (
        <p className="fl-suelta" data-tono="error" role="alert">
          {aviso}
        </p>
      ) : null}
      {entradas.length >= TOPE_DEL_SERVIDOR ? (
        <p className="fl-suelta" data-tono="aviso" role="status">
          Hay más filas de las que caben: el servidor devuelve como mucho las {TOPE_DEL_SERVIDOR} más recientes. Filtra por
          jugador o por fechas para ver el resto.
        </p>
      ) : null}

      {entradas.length === 0 ? (
        estado === 'done' ? <p className="fl-suelta">No hay nada anotado con este filtro.</p> : null
      ) : (
        <Grupo dato={`${nodosCompletados} nodos hechos · ${sinRed} sin cobertura · ${sospechas} sospechas`}>Qué hizo cada jugador</Grupo>
      )}
      {vista === 'cronologica' ? (
        entradas.length ? <Sucesos entradas={entradas} conNombre /> : null
      ) : (
        grupos.map((jugador) => (
          <section key={jugador.user} aria-label={jugador.nombre}>
            <Grupo>{jugador.nombre}</Grupo>
            {jugador.nodos.map((nodo, indice) => {
              const nSospechas = nodo.entradas.filter(esSospecha).length
              const nSinRed = nodo.entradas.filter(sinCobertura).length
              const retrasoMax = nodo.entradas.reduce((max, entrada) => Math.max(max, retrasoMs(entrada)), 0)
              return (
                <Fila
                  key={`${nodo.clave}-${indice}`}
                  perezosa
                  titulo={nodo.titulo}
                  nota={[
                    nodo.entradas.length === 1 ? '1 fila' : `${nodo.entradas.length} filas`,
                    nSinRed > 0 ? `${nSinRed} sin cobertura${retrasoMax > 0 ? `, subidas ${formatDuracion(retrasoMax)} después` : ''}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  valor={nSospechas > 0 ? `${nSospechas} ${nSospechas === 1 ? 'sospecha' : 'sospechas'}` : undefined}
                  tono="aviso"
                >
                  <Sucesos entradas={nodo.entradas} />
                </Fila>
              )
            })}
          </section>
        ))
      )}

      <IncidenciasDeLaApp />
    </div>
  )
}

/** 13/11: filas que se pintan de golpe (el servidor puede mandar 5 000 y en un móvil con una ruta larga era pesado). */
const FILAS_POR_PAGINA = 200
/** Lo máximo que devuelve el servidor por consulta (las más recientes): ver `limit` en /api/admin/match-log. */
const TOPE_DEL_SERVIDOR = 5000

/** Una línea por suceso, con la hora del móvil; si llegó tarde (sin cobertura), se dice cuánto. Sin tabla: cabe en el móvil. */
function Sucesos({ entradas: todas, conNombre }: { entradas: MatchLogEntry[]; conNombre?: boolean }) {
  const [mostrar, setMostrar] = useState(FILAS_POR_PAGINA)
  // Orden cronológico (las más viejas primero): se enseñan las más RECIENTES y «Ver más» añade las anteriores.
  const entradas = todas.length > mostrar ? todas.slice(todas.length - mostrar) : todas
  return (
    <div>
      {todas.length > mostrar ? (
        <div className="fl-acciones" role="status">
          <small>
            Las {mostrar} más recientes de {todas.length}.
          </small>
          <button type="button" className="fl-accion verde" onClick={() => setMostrar((n) => n + FILAS_POR_PAGINA)}>
            Ver {Math.min(FILAS_POR_PAGINA, todas.length - mostrar)} más
          </button>
        </div>
      ) : null}
      <ol className="fl-pasos">
        {entradas.map((entrada) => {
          const diferido = sinCobertura(entrada)
          const retraso = retrasoMs(entrada)
          const detalle = detalleDe(entrada)
          return (
            <li key={entrada.id} data-sin-cobertura={diferido ? 'si' : undefined}>
              <time title={formatFecha(cuando(entrada))}>{formatHora(cuando(entrada))}</time>
              <div>
                <strong data-tono={esSospecha(entrada) ? 'aviso' : TIPOS_CON_PROBLEMA.has(entrada.type) ? 'error' : undefined}>
                  {conNombre ? `${entrada.display_name || entrada.user}: ` : ''}
                  {ETIQUETA_POR_TIPO[entrada.type] || entrada.type}
                </strong>
                <p className="fl-nota">
                  {[
                    detalle === '—' ? '' : detalle,
                    diferido ? `sin cobertura${retraso > 0 ? `, llegó ${formatDuracion(retraso)} después` : ''}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
