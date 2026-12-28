import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import {
  fetchDatosPersonales,
  purgeDatosPersonales,
  type AdminDatosPersonalesConteo,
  type AdminPerfilEnVivo,
  type AdminProfileAction,
  type AdminReactOverviewProfile,
  type AdminReactOverviewStage,
} from '../lib/adminApi'
import { describeAdminError } from '../lib/adminErrors'
import { MOTIVO_CONGELADA, useCongelada } from '../lib/congelacion'
import {
  colaNoSePuedeGuardar,
  descartarOperacion,
  estaRetenida,
  reanudarCola,
  useOperacionesPendientes,
  type Operacion,
} from '../lib/accionesDeJugador'
import { RetratoDePersonaje } from './RetratoDePersonaje'
import AjusteDeTiempo from './AjusteDeTiempo'
import EquiposPanel from './EquiposPanel'
import { Buscador, Cuenta, Fila, Grupo } from './Fila'
import Deshacer from './Deshacer'
import FichaDeCampo, { type ExtraDeAccion, type ExtraDeAjuste } from './FichaDeCampo'
import { estaSinActividad, textoSinJugadores, type FiltroDeJugadores } from '../lib/adminRouteGuards'
import {
  atencionDe,
  chipsDeFila,
  ordenarPorAtencion,
  resumenDeLista,
  textoDeNodo,
  type Atencion,
  type ResumenDeLista,
} from '../lib/estadoDeJugador'
import {
  datosViejosS,
  estaAtascado,
  progresoMasFiable,
  refrescarEstadoEnVivo,
  textoDatosDeHace,
  useEstadoEnVivo,
} from '../lib/estadoEnVivo'
import { usePocosDatos } from '../lib/pocosDatos'
import {
  findDuplicatePlayerIds,
  isPlayerIdChanged,
  savedPlayerId,
  type PlayerDraft,
} from '../lib/playerDrafts'
import { getPlayerInitials, getStablePlayerColor } from '../../shared/playerIdentity'
import { fotoVigente, useFotosCambiadas } from '../lib/fotosDeJugadores'

/** Tinta de la inicial del avatar: la que más contraste da, blanca o casi negra (#0b1220), para que se lea. */
function tintaSobre(fondo: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(String(fondo).trim())
  if (!m) return '#fff'
  const v = [0, 2, 4].map((i) => {
    const c = parseInt(m[1].slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const luz = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
  return 1.05 / (luz + 0.05) >= (luz + 0.05) / 0.0566 ? '#fff' : '#0b1220'
}

function shortAvatarValue(value: string): string {
  if (!value) return ''
  // Nunca la dirección: «/api/admin/foto/…» no le dice nada al organizador.
  if (value.startsWith('data:image/')) return `Foto nueva, ${Math.max(1, Math.round(value.length / 1024))} KB (sin guardar todavía)`
  return 'Se verá en su ficha y en el mapa.'
}

type PlayersPanelProps = {
  playerDrafts: PlayerDraft[]
  profiles?: AdminReactOverviewProfile[]
  stages?: AdminReactOverviewStage[]
  playerSaveState: 'idle' | 'saving' | 'saved' | 'error'
  playerSaveError: string | null
  profileProgress: Record<string, { level: number | null; finished: boolean }>
  profileActionState: Record<string, string>
  profileActionError: Record<string, string>
  onUpdatePlayer: (index: number, key: keyof PlayerDraft, value: string) => void
  onDeletePlayer: (index: number) => void
  onAddPlayer: () => void
  onSavePlayers: () => void
  onProfileAction: (profileId: string, action: AdminProfileAction, extra?: ExtraDeAccion) => void
  /** Suma (o, con signo negativo, resta) segundos al tiempo de un jugador, sin tocar su nodo. */
  onAjustarTiempo: (profileId: string, segundos: number, motivo: string, extra?: ExtraDeAjuste) => void
}

/**
 * El estado de una acción es su nombre mientras está en curso, `saved:<acción>`
 * al terminar bien y `error` si falla: solo lo primero cuenta como «ocupado».
 */
function isActionInFlight(raw: string) {
  // `pendiente:` = sin cobertura, ya en la cola: no bloquea los botones (se pueden encolar más, en orden).
  return Boolean(raw) && raw !== 'error' && !raw.startsWith('saved') && !raw.startsWith('pendiente')
}

/** «3 jugando · 1 sin conexión»: sólo lo que no es cero. */
function textoDelResumen(r: ResumenDeLista): string {
  return [
    [r.jugando, 'jugando'],
    [r.atencion, r.atencion === 1 ? 'necesita atención' : 'necesitan atención'],
    [r.sinConexion, 'sin conexión'],
    [r.terminados, r.terminados === 1 ? 'terminó' : 'terminaron'],
  ]
    .filter(([n]) => n)
    .map(([n, texto]) => `${n} ${texto}`)
    .join(' · ')
}

const TEXTO_DE_ESPERA: Record<string, string> = {
  sin_red: 'sin cobertura',
  servidor: 'el servidor no responde',
  sesion: 'la sesión ha caducado: vuelve a entrar y se enviará sola',
  retenida: 'espera a que se envíe lo anterior',
}

/** Lo que espera cobertura (o sesión) para enviarse. `jugador` filtra por jugador; sin él, todo lo pendiente. */
function PendientesDeEnvio({
  pendientes,
  jugador,
  nombreDe = (id) => id,
}: {
  pendientes: Operacion[]
  jugador?: string
  /** 24/11: la cola dice «Garza: sumar 1 min», no «E01: …». */
  nombreDe?: (id: string) => string
}) {
  const lista = (jugador ? pendientes.filter((o) => o.profileId === jugador) : pendientes).filter((o) => o.enCola && !estaRetenida(o))
  if (lista.length === 0) return null
  return (
    <div className="r7-pendientes" role="status" data-pendientes>
      <strong>
        {lista.length === 1 ? '1 cambio sin enviar' : `${lista.length} cambios sin enviar`}
      </strong>
      <span>
        No se han perdido: se enviarán solos en cuanto haya cobertura, en el mismo orden
        {colaNoSePuedeGuardar() ? '. Ojo: este navegador no puede guardarlos; no cierres ni recargues esta pestaña' : ''}.
      </span>
      <ul>
        {lista.map((op) => (
          <li key={op.opId}>
            {jugador ? '' : `${nombreDe(op.profileId)}: `}
            {op.etiqueta}
            {op.motivoDeEspera ? ` (${TEXTO_DE_ESPERA[op.motivoDeEspera] || op.motivoDeEspera})` : ''}
            <button
              type="button"
              className="r7-btn"
              onClick={() => {
                if (window.confirm(`¿Descartar «${op.etiqueta}» de ${nombreDe(op.profileId)}? No se enviará.`)) descartarOperacion(op.opId)
              }}
            >
              Descartar
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="r7-btn primario" onClick={() => reanudarCola()}>
        Reintentar ahora
      </button>
    </div>
  )
}

export default function PlayersPanel({
  playerDrafts,
  profiles = [],
  stages = [],
  playerSaveState,
  playerSaveError,
  profileProgress,
  profileActionState,
  profileActionError,
  onUpdatePlayer,
  onDeletePlayer,
  onAddPlayer,
  onSavePlayers,
  onProfileAction,
  onAjustarTiempo,
}: PlayersPanelProps) {
  // 04/12: con la misión congelada no se guardan jugadores ni equipos (el servidor tampoco lo deja).
  const congelada = useCongelada()
  const pendientes = useOperacionesPendientes()
  /** Ficha desplegada, o null si están todas plegadas. */
  const [expandedPlayer, setExpandedPlayer] = useState<number | null>(null)

  // IDs que salen más de una vez en los borradores (el servidor descartaría en
  // silencio todas las fichas repetidas menos la primera).
  const duplicatedIds = findDuplicatePlayerIds(playerDrafts)

  // Datos personales: fotos de campo y posiciones GPS de gente real. Es
  // global -no de un jugador concreto-, por eso vive aparte de las fichas.
  const [conteoPersonales, setConteoPersonales] = useState<AdminDatosPersonalesConteo | null>(null)
  const [borradoPersonales, setBorradoPersonales] = useState<{ fotos: number; imagenes: number; posiciones_gps: number } | null>(null)
  const [cargandoPersonales, setCargandoPersonales] = useState(false)
  const [avisoPersonales, setAvisoPersonales] = useState('')

  async function verDatosPersonales() {
    setCargandoPersonales(true)
    setAvisoPersonales('')
    setBorradoPersonales(null)
    try {
      const respuesta = await fetchDatosPersonales()
      if (respuesta.status === 'ok' && respuesta.datos) {
        setConteoPersonales(respuesta.datos)
      } else {
        setAvisoPersonales(respuesta.detail || 'No se pudo consultar.')
      }
    } catch (error) {
      setAvisoPersonales(describeAdminError(error, 'cargar'))
    } finally {
      setCargandoPersonales(false)
    }
  }

  async function borrarDatosPersonales() {
    if (!conteoPersonales) return
    const resumen =
      `Se van a borrar ${conteoPersonales.fotos} fotos (${conteoPersonales.ficheros_de_imagen} ficheros) ` +
      `y ${conteoPersonales.posiciones_gps} posiciones GPS de jugadores reales. ` +
      `La misión, los nodos y el progreso NO se tocan. Esto no se puede deshacer.`
    // Borra fotos de personas reales y sin vuelta atrás: un "Aceptar" por
    // descuido no basta, hay que escribirlo.
    const escrito = window.prompt(`${resumen}

Para confirmar, escribe BORRAR:`)
    if ((escrito || '').trim().toUpperCase() !== 'BORRAR') return

    setCargandoPersonales(true)
    setAvisoPersonales('')
    try {
      const respuesta = await purgeDatosPersonales({ fotos: true, posiciones: true })
      if (respuesta.status === 'ok' && respuesta.borrado) {
        setBorradoPersonales(respuesta.borrado)
        setConteoPersonales(respuesta.queda || null)
      } else {
        setAvisoPersonales(respuesta.detail || 'No se pudo borrar.')
      }
    } catch (error) {
      setAvisoPersonales(describeAdminError(error))
    } finally {
      setCargandoPersonales(false)
    }
  }

  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<FiltroDeJugadores>('todos')

  /**
   * Quién va por dónde, al momento (revisión 24/10/2026): con el panel abierto se sondea el estado de la partida
   * (estadoEnVivo.ts). Antes la presencia, el «visto hace» y el nodo de cada uno eran los de la última recarga
   * entera del panel y no se movían solos.
   */
  const enVivo = useEstadoEnVivo()
  useFotosCambiadas()
  const [pocos] = usePocosDatos()
  // 24/11: sin una respuesta buena en dos turnos, lo que se ve ya no es «en vivo»: se dice de cuándo es.
  const viejosS = datosViejosS(enVivo)
  const nombreDe = (id: string) => playerDrafts.find((d) => String(d.id) === id)?.display_name || id
  const enVivoPorId = new Map((enVivo.perfiles || []).map((p) => [String(p.user), p]))
  // Hasta cuándo manda lo que dice el panel sobre cada jugador: Infinity mientras una acción suya está en curso, y
  // la hora en que acabó después (ver progresoMasFiable).
  const accionHastaRef = useRef<Record<string, number>>({})
  useEffect(() => {
    let acabo = false
    for (const [id, raw] of Object.entries(profileActionState)) {
      if (isActionInFlight(raw)) accionHastaRef.current[id] = Infinity
      else if (accionHastaRef.current[id] === Infinity) {
        accionHastaRef.current[id] = Date.now()
        acabo = true
      }
    }
    if (acabo) refrescarEstadoEnVivo()
  }, [profileActionState])

  const progresoDe = (id: string) =>
    isActionInFlight(profileActionState[id] || '')
      ? profileProgress[id]
      : progresoMasFiable(enVivoPorId.get(id), enVivo.pedidoMs, accionHastaRef.current[id], profileProgress[id])

  const perfilVivo = (draft: PlayerDraft) => {
    const id = String(draft.id || draft.display_name)
    const guardado = profiles.find((p) => String(p.id) === id)
    const sondeo = enVivoPorId.get(id)
    if (!sondeo) return guardado
    return {
      ...(guardado || { id, display_name: draft.display_name }),
      presence: sondeo.presence,
      last_seen: sondeo.last_seen,
      gps_status: sondeo.gps_status,
    }
  }

  /** Lo último que se sabe de su señal: el sondeo en vivo o, si aún no ha llegado, lo de la última carga del panel. */
  const vivoDe = (draft: PlayerDraft): AdminPerfilEnVivo | undefined => {
    const id = String(draft.id || draft.display_name)
    const sondeo = enVivoPorId.get(id)
    if (sondeo) return sondeo
    const guardado = profiles.find((p) => String(p.id) === id)
    if (!guardado?.presence) return undefined
    return {
      user: id,
      presence: guardado.presence,
      last_seen: Number(guardado.last_seen) || null,
      gps_status: guardado.gps_status,
    } as AdminPerfilEnVivo
  }
  const atencionDeJugador = (draft: PlayerDraft): Atencion =>
    atencionDe({ vivo: vivoDe(draft), serverTs: enVivo.serverTs, terminado: Boolean(progresoDe(draft.id)?.finished) })
  const resumen = resumenDeLista(playerDrafts.map(atencionDeJugador))

  const filas = playerDrafts
    .map((draft, index) => ({ draft, index, vivo: perfilVivo(draft) }))
    .filter(({ draft, vivo }) => {
      const texto = `${draft.display_name} ${draft.id} ${draft.members}`.toLowerCase()
      if (busqueda.trim() && !texto.includes(busqueda.trim().toLowerCase())) return false
      if (filtro === 'solo') return draft.mode !== 'team'
      if (filtro === 'team') return draft.mode === 'team'
      if (filtro === 'vivo') return vivo?.presence === 'live'
      if (filtro === 'fin') return Boolean(progresoDe(draft.id)?.finished)
      if (filtro === 'inactivo')
        return estaSinActividad(vivo?.last_seen, Boolean(progresoDe(draft.id)?.finished))
      if (filtro === 'atascado') return estaAtascado(enVivoPorId.get(draft.id), enVivo.serverTs)
      return true
    })
  const filasOrdenadas = ordenarPorAtencion(filas, ({ draft }) => atencionDeJugador(draft))

  /** La parte de arriba de la ficha: estado, tiempo, nodo, mochila y «Más» (ver FichaDeCampo). */
  function renderCampo(draft: PlayerDraft) {
    const id = String(draft.id)
    const nombre = draft.display_name || id
    const progreso = progresoDe(id)
    const raw = profileActionState[id] || ''
    const perfil = profiles.find((p) => String(p.id) === id)
    const sondeo = enVivoPorId.get(id)
    const aviso: { tipo: 'error' | 'espera' | 'ok'; texto: string } | null = profileActionError[id]
      ? { tipo: 'error', texto: profileActionError[id] }
      : raw.startsWith('pendiente')
        ? { tipo: 'espera', texto: 'Sin enviar: se enviará solo cuando haya cobertura (abajo, en «cambios sin enviar»).' }
        : raw.startsWith('saved')
          ? { tipo: 'ok', texto: 'Guardado en el servidor. El móvil lo aplicará en su próxima conexión.' }
          : null
    return (
      <FichaDeCampo
        foto={String(perfil?.avatar_url || '')}
        fotoBloqueada={congelada !== ''}
        profileId={id}
        nombre={nombre}
        nivel={progreso?.level ?? 0}
        total={stages.length}
        terminado={Boolean(progreso?.finished)}
        stages={stages}
        vivo={vivoDe(draft)}
        serverTs={enVivo.serverTs}
        datosViejosS={viejosS}
        tiempoTotalMs={perfil?.tiempo?.total_time_ms ?? sondeo?.total_time_ms ?? null}
        inventario={perfil?.inventory_snapshot?.items || []}
        ocupado={isActionInFlight(raw)}
        aviso={aviso}
        pendientes={pendientes}
        onAccion={(accion, extra) => onProfileAction(id, accion as AdminProfileAction, extra)}
        onAjustar={(segundos, motivo, extra) => onAjustarTiempo(id, segundos, motivo, extra)}
        ajusteLibre={
          <AjusteDeTiempo
            nombre={nombre}
            tiempo={perfil?.tiempo}
            ocupado={isActionInFlight(raw)}
            onAjustar={(segundos, motivo) => onAjustarTiempo(id, segundos, motivo)}
          />
        }
      />
    )
  }

  function renderFicha(draft: PlayerDraft, index: number) {
    return (
      <>
              {renderCampo(draft)}
              <PendientesDeEnvio pendientes={pendientes} jugador={String(draft.id)} />

              <details className="r8-datos">
                <summary>Datos del jugador</summary>
                <div className="r8-datos-cuerpo">

              <div className="admin-player-form-grid">
                <label>
                  ID del jugador
                  <input
                    value={draft.id}
                    aria-invalid={duplicatedIds.includes(savedPlayerId(draft, index))}
                    onChange={(event) => onUpdatePlayer(index, 'id', event.target.value)}
                  />
                  {duplicatedIds.includes(savedPlayerId(draft, index)) ? (
                    <small style={{ color: '#f87171', fontWeight: 700 }}>
                      ID repetido. Cada jugador necesita uno distinto: al guardar, el servidor
                      descartaría una de las dos fichas (con su foto y su nombre).
                    </small>
                  ) : null}
                  {isPlayerIdChanged(draft, index) ? (
                    <small style={{ color: '#fbbf24', fontWeight: 700 }}>
                      Cambiar el ID deja el progreso de «{draft.original_id}»
                      {profileProgress[draft.original_id || '']
                        ? ` (nodo ${(profileProgress[draft.original_id || '']?.level ?? 0) + 1})`
                        : ''}{' '}
                      sin dueño: el ID nuevo empieza de cero. Si solo quieres cambiar el nombre que se
                      ve, usa «Nombre que se ve».
                    </small>
                  ) : null}
                </label>

                <label>
                  Nombre que se ve
                  <input
                    value={draft.display_name}
                    onChange={(event) => onUpdatePlayer(index, 'display_name', event.target.value)}
                  />
                </label>

                <label>
                  Tipo
                  <select
                    value={draft.mode}
                    onChange={(event) => onUpdatePlayer(index, 'mode', event.target.value)}
                  >
                    <option value="solo">Individual</option>
                    <option value="team">Equipo</option>
                  </select>
                </label>
              </div>

              <div className="admin-player-avatar-tools">
                <div className="admin-player-avatar-preview-row">
                  <div
                    className="admin-player-avatar"
                    style={{
                      width: 74,
                      height: 74,
                      fontSize: 20,
                      background:
                        draft.color || getStablePlayerColor(draft.id || draft.display_name),
                      color: tintaSobre(draft.color || getStablePlayerColor(draft.id || draft.display_name)),
                      boxShadow: '0 14px 30px rgba(15,23,42,0.32)',
                      overflow: 'hidden',
                      flex: '0 0 auto',
                    }}
                  >
                    {fotoVigente(String(draft.id), draft.avatar_url) ? (
                      <img src={fotoVigente(String(draft.id), draft.avatar_url)} alt="" className="admin-player-avatar-image" />
                    ) : (
                      draft.avatar_initials || getPlayerInitials(draft.display_name || draft.id)
                    )}
                  </div>

                  {pocos ? null : <RetratoDePersonaje jugadorId={draft.id} lado={52} />}
                  <div>
                    <strong>{draft.avatar_url ? 'Foto guardada' : 'Sin foto'}</strong>
                    <span>
                      {draft.avatar_url
                        ? shortAvatarValue(draft.avatar_url)
                        : 'Se mostrarán iniciales hasta subir una imagen.'}
                    </span>
                  </div>
                </div>

                <div className="admin-player-avatar-preview-row">
                  <label>
                    Color
                    <input
                      type="color"
                      value={
                        /^#[0-9a-fA-F]{6}$/.test(draft.color)
                          ? draft.color
                          : getStablePlayerColor(draft.id || draft.display_name)
                      }
                      onChange={(event) => onUpdatePlayer(index, 'color', event.target.value)}
                    />
                  </label>

                  <label>
                    Iniciales
                    <input
                      value={draft.avatar_initials}
                      maxLength={3}
                      placeholder={getPlayerInitials(draft.display_name || draft.id)}
                      onChange={(event) =>
                        onUpdatePlayer(
                          index,
                          'avatar_initials',
                          event.target.value.toUpperCase().slice(0, 3)
                        )
                      }
                    />
                  </label>
                </div>
              </div>

              {draft.mode === 'team' ? (
                <label className="admin-player-members">
                  Miembros del equipo
                  <input
                    value={draft.members}
                    placeholder="Nombre 1, Nombre 2"
                    onChange={(event) => onUpdatePlayer(index, 'members', event.target.value)}
                  />
                </label>
              ) : null}

                  {/* 25/11: el «Guardar jugadores» de abajo queda tapado por la ficha; sin esto había que cerrarla para guardar
                      el nombre o la foto que se acababa de cambiar. */}
                  <button
                    type="button"
                    className="r8-boton primario"
                    onClick={onSavePlayers}
                    disabled={playerSaveState === 'saving' || Boolean(congelada)}
                    title={congelada ? MOTIVO_CONGELADA : undefined}
                  >
                    <strong>
                      {playerSaveState === 'saving'
                        ? 'Guardando jugadores…'
                        : playerSaveState === 'saved'
                          ? 'Jugadores guardados'
                          : 'Guardar jugadores'}
                    </strong>
                    <small>nombre, foto y datos de la lista</small>
                  </button>

                  <button
                    type="button"
                    className="r8-boton peligro"
                    onClick={() => {
                      if (window.confirm(`¿Eliminar a ${draft.display_name || draft.id} de la lista? Se quita al pulsar «Guardar jugadores».`)) {
                        setExpandedPlayer(null)
                        onDeletePlayer(index)
                      }
                    }}
                  >
                    <strong>Eliminar jugador</strong>
                    <small>sale de la lista al guardar</small>
                  </button>
                </div>
              </details>
      </>
    )
  }

  const fichaIndex = expandedPlayer !== null && playerDrafts[expandedPlayer] ? expandedPlayer : null
  const fichaDraft = fichaIndex !== null ? playerDrafts[fichaIndex] : null

  // Escape cierra la ficha abierta (el panel de debajo se cierra con otro Escape).
  useEffect(() => {
    if (fichaIndex === null) return undefined
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return
      setExpandedPlayer(null)
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [fichaIndex])

  return (
    <div className="fl-panel">
      <Cuenta>{playerDrafts.length === 1 ? '1 jugador' : `${playerDrafts.length} jugadores`}</Cuenta>

      <PendientesDeEnvio pendientes={pendientes} nombreDe={nombreDe} />

      <EquiposPanel />

      <Grupo dato={playerDrafts.length ? textoDelResumen(resumen) : null}>Jugadores</Grupo>

      {viejosS !== null ? (
        <p className="fl-suelta" data-tono="aviso" role="status">
          Sin conexión con el servidor: lo que ves son {textoDatosDeHace(viejosS)}.
        </p>
      ) : null}

      {/* Con pocos jugadores se ven todos de un vistazo: el buscador sólo estorbaría. */}
      {playerDrafts.length > 8 || filtro !== 'todos' || busqueda ? (
        <div className="fl-buscar-y-filtrar">
          <Buscador valor={busqueda} onCambiar={setBusqueda} texto="Buscar por nombre" etiqueta="Buscar jugadores" />
          <select className="fl-corto" aria-label="Filtrar jugadores" value={filtro} onChange={(e) => setFiltro(e.target.value as FiltroDeJugadores)}>
            <option value="todos">Todos</option>
            <option value="solo">Individuales</option>
            <option value="team">Equipos</option>
            <option value="vivo">En vivo</option>
            <option value="fin">Finalizados</option>
            <option value="inactivo">Sin actividad</option>
            <option value="atascado">Atascados</option>
          </select>
        </div>
      ) : null}

      {playerDrafts.length === 0 ? (
        <p className="fl-suelta">Todavía no hay jugadores. Añade el primero abajo.</p>
      ) : filas.length === 0 ? (
        <div className="fl-suelta">
          <p>{textoSinJugadores(filtro, busqueda.trim() !== '').titulo}</p>
          <button
            type="button"
            className="fl-accion verde"
            onClick={() => {
              setBusqueda('')
              setFiltro('todos')
            }}
          >
            Quitar filtros
          </button>
        </div>
      ) : (
        filasOrdenadas.map(({ draft, index }) => {
          const progreso = progresoDe(draft.id)
          const nivel = progreso?.level ?? 0
          const terminado = Boolean(progreso?.finished)
          const nombre = draft.display_name || draft.id || `Jugador ${index + 1}`
          const vivo = vivoDe(draft)
          const estado = chipsDeFila({ vivo, serverTs: enVivo.serverTs, terminado, datosViejosS: viejosS })
          const nunca = !terminado && vivo?.presence === 'offline' && !vivo.last_seen && viejosS === null
          return (
            <Fila
              key={`jugador-${index}`}
              etiqueta={`Abrir la ficha de ${nombre}`}
              titulo={nombre}
              nota={textoDeNodo(nivel, stages.length, stages[nivel]?.title ? String(stages[nivel].title) : null, terminado)}
              valor={nunca ? 'Nunca ha conectado' : estado.map((c) => c.texto).join(' · ')}
              tono={
                nunca
                  ? undefined
                  : estado.some((c) => c.tono === 'error')
                    ? 'error'
                    : estado.some((c) => c.tono === 'aviso')
                      ? 'aviso'
                      : undefined
              }
              onPulsar={() => setExpandedPlayer(fichaIndex === index ? null : index)}
            />
          )
        })
      )}

      {/* Con la ficha abierta, su «Deshacer» ya sale dentro de ella. */}
      {fichaIndex === null ? (
        <Deshacer
          pendientes={pendientes}
          nombreDe={(id) => playerDrafts.find((d) => String(d.id) === id)?.display_name || id}
        />
      ) : null}

      {fichaDraft !== null && fichaIndex !== null ? (
        <>
          <button
            type="button"
            className="r7-ficha-fondo"
            aria-label="Cerrar la ficha"
            onClick={() => setExpandedPlayer(null)}
          />
          <aside className="r7-ficha" role="dialog" aria-label={`Ficha de ${fichaDraft.display_name || fichaDraft.id}`}>
            <header className="r7-ficha-cabeza">
              <span
                className="r7-avatar grande"
                style={{
                  background: fichaDraft.color || getStablePlayerColor(fichaDraft.id || fichaDraft.display_name),
                  color: tintaSobre(fichaDraft.color || getStablePlayerColor(fichaDraft.id || fichaDraft.display_name)),
                }}
              >
                {fotoVigente(String(fichaDraft.id), fichaDraft.avatar_url) && !pocos ? (
                  <img src={fotoVigente(String(fichaDraft.id), fichaDraft.avatar_url)} alt="" />
                ) : (
                  fichaDraft.avatar_initials || getPlayerInitials(fichaDraft.display_name || fichaDraft.id)
                )}
              </span>
              <div>
                <h3>{fichaDraft.display_name || fichaDraft.id || 'Jugador sin nombre'}</h3>
                <small>
                  {(() => {
                    const p = progresoDe(fichaDraft.id)
                    const n = p?.level ?? 0
                    return textoDeNodo(n, stages.length, stages[n]?.title ? String(stages[n].title) : null, Boolean(p?.finished))
                  })()}
                </small>
              </div>
              <button type="button" className="r7-btn" onClick={() => setExpandedPlayer(null)}>
                Cerrar
              </button>
            </header>
            <div className="r7-ficha-cuerpo">{renderFicha(fichaDraft, fichaIndex)}</div>
          </aside>
        </>
      ) : null}

      <Grupo>Privacidad</Grupo>
      <Fila titulo="Fotos y posiciones GPS" valor={conteoPersonales ? `${conteoPersonales.fotos} fotos` : undefined}>
        <p>
          Las fotos de los jugadores y el rastro GPS de cada uno. Aquí se ve cuánto hay guardado y se borra. No toca la misión, el
          progreso ni los tiempos.
        </p>
        <div className="fl-acciones">
          <button type="button" className="fl-accion verde" disabled={cargandoPersonales} onClick={() => void verDatosPersonales()}>
            {cargandoPersonales ? 'Consultando…' : 'Ver qué hay guardado'}
          </button>
          {conteoPersonales ? (
            <button
              type="button"
              className="fl-accion peligro"
              disabled={cargandoPersonales || (conteoPersonales.fotos === 0 && conteoPersonales.posiciones_gps === 0)}
              onClick={() => void borrarDatosPersonales()}
            >
              Borrar fotos y posiciones GPS
            </button>
          ) : null}
        </div>
        {avisoPersonales ? <p data-tono="error">{avisoPersonales}</p> : null}
        {conteoPersonales ? (
          <p role="status">
            Guardado ahora: {conteoPersonales.fotos} fotos ({conteoPersonales.ficheros_de_imagen} ficheros de imagen) ·{' '}
            {conteoPersonales.posiciones_gps} posiciones GPS.
          </p>
        ) : null}
        {borradoPersonales ? (
          <p data-tono="bien" role="status">
            Borrado: {borradoPersonales.fotos} fotos · {borradoPersonales.imagenes} ficheros de imagen · {borradoPersonales.posiciones_gps}{' '}
            posiciones GPS.
          </p>
        ) : null}
      </Fila>

      <div className="fl-pie">
        {playerSaveState === 'error' && playerSaveError ? (
          <p data-tono="error" role="alert">
            No se han guardado los jugadores. {playerSaveError}
          </p>
        ) : null}
        <button type="button" className="fl-accion" onClick={onAddPlayer}>
          Añadir jugador
        </button>
        <button
          type="button"
          className="fl-guardar"
          onClick={onSavePlayers}
          disabled={playerSaveState === 'saving' || Boolean(congelada)}
          title={congelada ? MOTIVO_CONGELADA : undefined}
        >
          {playerSaveState === 'saving' ? 'Guardando jugadores…' : playerSaveState === 'saved' ? 'Jugadores guardados' : 'Guardar jugadores'}
        </button>
      </div>
    </div>
  )
}
