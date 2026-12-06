import type { PlayerGamePayload, TeamProfileLiveStatus } from '../../types/player'
import {
  getPlayerAvatarInitials,
  getPlayerAvatarUrl,
  getPlayerColor,
} from '../../shared/playerIdentity'
import { useEffect, useRef, useState } from 'react'
import { finishOverlayStyle } from './PlayerLayout'
import { usePresencia } from '../ui/movimiento'
import { filasDelFinal, medallaDe, ordenarPorTiempoTotal } from './clasificacion'
import { tiempoDeEquipo } from '../../shared/fechas'
import { useCubreElMapa } from '../hooks/useCubreElMapa'
import { useTextosDePantallas } from './useTextosDePantallas'
import { contarAvancesPendentes, contarPendientes } from '../offline/cola'
import { cadaMientrasVisible } from '../../shared/cadaMientrasVisible'
import { sinRedAhora } from '../offline/redEstado'
import { getCachedTeamProfiles } from '../offline/teamPresence'
import { useClasificacionDeEquipos } from './ClasificacionDeEquipos'

/**
 * Pantalla de cierre de la misión (4/12, maquetas A y B).
 *
 * A «Misión completada»: tu puesto y tu tiempo arriba, a la misma altura; debajo los equipos (si los hay) y la tabla
 * individual en filas planas. Provisional mientras quede gente; definitiva cuando acaban todos o el organizador cierra
 * la clasificación (entonces quien no acabó sale como «no terminó»).
 *
 * B «¡Llegaste!»: acabaste sin red y tu llegada aún no consta en el servidor (o queda algo en la cola). Tu puesto sale
 * como «?» y se resuelve solo: el latido sigue en esta pantalla, la cola sube al volver la cobertura y en cuanto el
 * servidor da tu final por bueno se pasa a A. Gana quien menos tiempo total acumule.
 */

interface MissionCompleteScreenProps {
  displayName: string
  selfUser: string
  /** Todos los jugadores, el propio incluido. */
  players: TeamProfileLiveStatus[]
  totalNodes: number
  /** El servidor ya dio tu llegada por buena. Sin eso se ve «¡Llegaste!» (fin hecho sin red). */
  finConfirmado?: boolean
  /** El organizador cerró la clasificación: es definitiva y quien no acabó queda como «no terminó». */
  cerrada?: boolean
  equipos?: PlayerGamePayload['equipos']
  onDismiss: () => void
  onExit: () => void
}

export function formatTotalTime(ms: number): string {
  const totalSecs = Math.max(0, Math.floor((ms || 0) / 1000))
  const hrs = Math.floor(totalSecs / 3600)
  const mins = Math.floor((totalSecs % 3600) / 60)
  const secs = totalSecs % 60

  if (hrs > 0) {
    return `${hrs}h ${mins.toString().padStart(2, '0')}m ${secs.toString().padStart(2, '0')}s`
  }
  return `${mins}m ${secs.toString().padStart(2, '0')}s`
}

/**
 * Quien ha terminado va siempre por delante de quien sigue jugando: si no, un
 * jugador por el nodo 3 adelantaría al que acabó sólo por llevar menos tiempo
 * acumulado. Entre los que han terminado gana el tiempo total más bajo, y un
 * tiempo de 0 -«no se sabe»- no gana: va detrás de los que sí lo tienen.
 *
 * La lógica vive en `clasificacion.ts` (sin React, probada en Node).
 */
export function sortByTotalTime(players: TeamProfileLiveStatus[]): TeamProfileLiveStatus[] {
  return ordenarPorTiempoTotal(players)
}

/** «HH:MM» de una marca (ISO o segundos); '' si no hay. */
function horaDe(marca: string | number | undefined | null): string {
  if (!marca) return ''
  const d = new Date(typeof marca === 'number' ? marca * 1000 : marca)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 06/12: sin interfaz de red es «Sin cobertura»; con ella y sin respuesta, «Sin servidor» (como el chip). */
const sinInterfaz = () => typeof navigator !== 'undefined' && navigator.onLine === false

/** Lo que falta por subir y si hay red, mirado cada 5 s mientras se ve la pantalla. */
function useSubida(user: string) {
  const [porSubir, setPorSubir] = useState(0)
  const [sinRed, setSinRed] = useState(() => sinRedAhora())
  useEffect(() => {
    let vivo = true
    const mirar = () => {
      setSinRed(sinRedAhora())
      void contarAvancesPendentes(user)
        .catch(() => 0)
        .then((n) => {
          if (vivo) setPorSubir(n)
        })
    }
    mirar()
    const parar = cadaMientrasVisible(mirar, 5_000)
    return () => {
      vivo = false
      parar()
    }
  }, [user])
  return { porSubir, sinRed }
}

export function MissionCompleteScreen({
  displayName,
  selfUser,
  players,
  totalNodes,
  finConfirmado = true,
  cerrada = false,
  equipos,
  onDismiss,
  onExit,
}: MissionCompleteScreenProps) {
  // Pantalla completa: el mapa de detrás no necesita latir (ver useCubreElMapa).
  useCubreElMapa(true)

  /**
   * «Seguir viendo el mapa» tambien SALE con transicion: el boton solo pide
   * cerrar y `onDismiss` se llama cuando el navegador avisa de que la pantalla
   * ya se fue (el padre la desmonta en ese momento). Una sola vez.
   */
  const [cerrando, setCerrando] = useState(false)
  const presencia = usePresencia(!cerrando)
  const avisadoRef = useRef(false)
  useEffect(() => {
    if (!cerrando || presencia.montada || avisadoRef.current) return
    avisadoRef.current = true
    onDismiss()
  }, [cerrando, presencia.montada, onDismiss])
  // Un solo idioma, el del jugador.
  const tx = useTextosDePantallas().final

  const { porSubir, sinRed } = useSubida(selfUser)
  // «¡Llegaste!» hasta que el servidor da tu final por bueno y no queda nada tuyo en la cola.
  const llegando = !finConfirmado || porSubir > 0
  const hayEquipos = (equipos?.lista?.length || 0) >= 2
  const { datos: deEquipos } = useClasificacionDeEquipos(selfUser, hayEquipos && !llegando)

  const sorted = sortByTotalTime(players)
  const filas = filasDelFinal(sorted, { yo: selfUser, yoSinConfirmar: llegando, cerrada })
  const selfIndex = sorted.findIndex((p) => p.user === selfUser)
  const selfEntry = selfIndex >= 0 ? sorted[selfIndex] : null
  const selfFila = selfIndex >= 0 ? filas[selfIndex] : null
  const difConElPrimero = (Number(selfEntry?.total_time_ms) || 0) - (Number(sorted[0]?.total_time_ms) || 0)

  const finishedCount = sorted.filter((p) => p.finished).length
  const allFinished = sorted.length > 0 && finishedCount === sorted.length
  const definitiva = allFinished || cerrada
  const horaDatos = horaDe(getCachedTeamProfiles(selfUser).cached_at)

  if (!presencia.montada) return null

  const salir = (
    <button
      type="button"
      className="saga-finish-btn-secondary"
      onClick={async () => {
        // 04/12: la cola sólo sube con la app abierta como este jugador (no hay subida en segundo plano), y «Salir»
        // lo olvida: con algo sin subir (el último nodo hecho sin red), su llegada se quedaba en el móvil.
        const pendientes = await contarPendientes(selfUser).catch(() => 0)
        if (!pendientes || window.confirm(tx.salirSinConfirmar)) onExit()
      }}
    >
      {llegando ? tx.salirEspera : tx.salir}
    </button>
  )

  const tabla = (
    <ol className="saga-rank-list">
      {sorted.map((player, idx) => {
        const fila = filas[idx]
        const isSelf = player.user === selfUser
        const finished = Boolean(player.finished)
        // Sin puesto (no acabó, o tu llegada sin confirmar): «–» o «?» en lugar de la medalla.
        const medal = fila.puesto === null ? (finished ? '#?' : '#–') : medallaDe(idx + 1, finished)
        const avatarSrc = getPlayerAvatarUrl(player)
        const nodo = Math.min(Number(player.level) || 0, totalNodes)
        const estado =
          fila.estado === 'no_termino'
            ? tx.noTermino(nodo, totalNodes)
            : fila.estado === 'sin_senal'
              ? tx.sinSenal(nodo, horaDe(player.pos_at))
              : fila.estado === 'jugando'
                ? tx.jugando(nodo, totalNodes)
                : isSelf && llegando
                  ? tx.seConfirma
                  : ''
        const clases = [
          'saga-rank-row',
          isSelf ? 'saga-rank-row--self' : '',
          fila.puesto === 1 ? 'saga-rank-row--gana' : '',
          finished ? '' : 'saga-rank-row--fuera',
        ]
          .filter(Boolean)
          .join(' ')

        return (
          <li key={player.user} className={clases}>
            <span
              className={medal.startsWith('#') ? 'saga-rank-pos' : 'saga-rank-pos saga-rank-pos--medalla'}
              style={medal.startsWith('#') ? undefined : { animationDelay: `${180 + idx * 140}ms` }}
            >
              {medal.replace(/^#/, '')}
            </span>

            <span className="saga-rank-avatar" style={{ background: getPlayerColor(player) }}>
              {avatarSrc ? (
                // Sin foto se pedía /default-avatar.png, que no existe: salía el icono de imagen rota.
                <img
                  src={avatarSrc}
                  alt=""
                  onError={(event) => {
                    event.currentTarget.style.display = 'none'
                  }}
                />
              ) : (
                <span className="saga-rank-initials">{getPlayerAvatarInitials(player)}</span>
              )}
            </span>

            <span className="saga-rank-name">
              <span className="saga-rank-nombre">
                {player.display_name || player.user}
                {isSelf ? <span className="saga-rank-you">{tx.tu}</span> : null}
              </span>
              {estado ? <span className="saga-rank-estado">{estado}</span> : null}
            </span>

            <span className="saga-rank-time">
              {finished ? tiempoDeEquipo(player.total_time_ms || 0) : ''}
              {fila.dif ? <span className="saga-rank-dif">{fila.dif === 'empate' ? tx.empate : fila.dif}</span> : null}
            </span>
          </li>
        )
      })}
    </ol>
  )

  return (
    <div
      className="saga-finish-overlay saga-mov-capa"
      data-saga-anim="final-fondo"
      data-estado={presencia.estado}
      data-animando={presencia.animando ? 'true' : 'false'}
      onTransitionEnd={presencia.alTerminar}
      role="dialog"
      aria-modal="true"
    >
      <style>{finishOverlayStyle}{missionCompleteStyle}</style>
      <div
        className="saga-finish-card saga-finish-card--wide saga-mov-tarjeta"
        data-saga-anim="final-tarjeta"
        data-estado={presencia.estado}
        data-animando={presencia.animando ? 'true' : 'false'}
        data-final={llegando ? 'llegaste' : 'resultado'}
      >
        {llegando ? (
          <>
            <h2 className="saga-finish-title saga-fin-titulo">{tx.llegaste}</h2>
            <p className="saga-finish-subtitle saga-fin-texto">
              <strong>{displayName}</strong> · {tx.llegasteTexto}
            </p>
            <div className="saga-fin-cifras">
              <div>
                <span className="saga-fin-cifra">
                  {totalNodes}/{totalNodes}
                </span>
                <span className="saga-fin-etq">{tx.nodos}</span>
              </div>
              <div>
                <span className="saga-fin-cifra saga-fin-cifra--oro">{tiempoDeEquipo(selfEntry?.total_time_ms || 0)}</span>
                <span className="saga-fin-etq">{tx.tuTiempo}</span>
              </div>
              <div>
                <span className="saga-fin-cifra">{porSubir}</span>
                <span className="saga-fin-etq">{tx.porSubir}</span>
              </div>
            </div>
            <div className="saga-fin-estado" role="status">
              {sinRed ? (
                <span className="saga-fin-pildora saga-fin-pildora--sinred">{sinInterfaz() ? tx.sinCobertura(horaDatos) : tx.sinServidor(horaDatos)}</span>
              ) : (
                <span className="saga-fin-pildora">
                  <span className="saga-rank-spinner" aria-hidden="true" />
                  {tx.subiendo}
                </span>
              )}
            </div>
            <div className="saga-rank-title">{tx.clasificacionDe(horaDatos)}</div>
            {tabla}
            <p className="saga-rank-regra">{tx.puedeCambiar}</p>
            {salir}
          </>
        ) : (
          <>
            <div className="saga-fin-cabecera">
              <span className="saga-rank-title">{tx.titulo}</span>
              <span className={definitiva ? 'saga-fin-pildora saga-fin-pildora--ok' : 'saga-fin-pildora'}>
                {cerrada ? tx.cerrada : allFinished ? tx.definitiva(sorted.length) : tx.provisional(finishedCount, sorted.length)}
              </span>
            </div>

            {/* 4/12: tu tiempo sube a la altura del puesto; así la tabla gana sitio. */}
            <div className="saga-fin-yo">
              <div className="saga-fin-puesto">
                <span className="saga-fin-puesto-n">
                  {selfFila?.puesto ?? '–'}
                  {selfFila?.puesto ? <span className="saga-fin-puesto-o">.º</span> : null}
                </span>
                <span className="saga-fin-puesto-de">{tx.deTotal(sorted.length)}</span>
              </div>
              <div className="saga-fin-tiempo">
                <span className="saga-fin-etq">{tx.tuTiempo}</span>
                <span className="saga-fin-cifra saga-fin-cifra--oro">{tiempoDeEquipo(selfEntry?.total_time_ms || 0)}</span>
                <span className="saga-fin-etq">
                  {/* Con empate también se dice cuánto le sacas al primero: «empate» solo no dice nada. */}
                  {selfFila?.puesto === 1
                    ? tx.enCabeza
                    : selfFila?.puesto && difConElPrimero > 0
                      ? tx.delPrimero(`+${tiempoDeEquipo(difConElPrimero)}`)
                      : ''}
                </span>
              </div>
            </div>

            {hayEquipos && deEquipos?.equipos?.length ? (
              <>
                <div className="saga-rank-title">{tx.equipos}</div>
                <ul className="saga-fin-equipos">
                  {deEquipos.equipos.map((e) => (
                    <li key={e.id} className={e.id === equipos?.mio ? 'saga-fin-equipo saga-fin-equipo--mio' : 'saga-fin-equipo'}>
                      <span className="saga-fin-punto" style={{ background: e.color }} aria-hidden="true" />
                      <span className="saga-fin-equipo-nombre">
                        {e.nombre}
                        {e.id === equipos?.mio ? <span className="saga-fin-tuyo"> · {tx.elTuyo}</span> : null}
                      </span>
                      <span className="saga-fin-equipo-n">
                        {e.terminados}/{e.miembros.length}
                      </span>
                      <span className="saga-fin-equipo-t">
                        {e.puesto ? `${tx.puesto(e.puesto)} · ` : ''}
                        {e.tiempo_ms != null ? tiempoDeEquipo(e.tiempo_ms) : '–'}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}

            <div className="saga-rank-title">{tx.individual}</div>
            {tabla}
            {/* Lo que mide el reloj, dicho donde se lee la clasificación: sólo cuenta el tiempo DENTRO de cada nodo. */}
            <p className="saga-rank-regra">{tx.regla}</p>

            <button type="button" className="saga-finish-btn-primary" disabled={cerrando} onClick={() => setCerrando(true)}>
              {tx.verMapa}
            </button>
            {salir}
          </>
        )}
      </div>
    </div>
  )
}

const missionCompleteStyle = `
/* Entrada y salida por el contrato comun (.saga-mov-*): sin animaciones de
   fotogramas clave, que ganan a la transicion y no dejan animar la salida, y
   sin will-change permanente (solo lo pone .saga-mov-* mientras se mueve). */
.saga-finish-overlay.saga-mov-capa { animation: none; will-change: auto; }
.saga-finish-card.saga-mov-tarjeta { animation: none; will-change: auto; }
.saga-finish-overlay.saga-mov-capa[data-animando="true"],
.saga-finish-card.saga-mov-tarjeta[data-animando="true"] { will-change: transform, opacity; }
.saga-finish-card--wide {
  --fin-oro: #fbbf24;
  --fin-oro-rgb: 251, 191, 36;
  --fin-texto: #f1f5f9;
  --fin-texto-2: rgba(226, 232, 240, 0.72);
  --fin-raya-rgb: 255, 255, 255;
  width: min(100%, 440px);
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  gap: 12px;
  text-align: left;
  padding: 20px 18px;
}
/* Cabecera: «Misión completada» y el estado de la clasificación en una línea. */
.saga-fin-cabecera {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.saga-fin-pildora {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 11.5px;
  font-weight: 800;
  color: var(--fin-oro);
  background: rgba(var(--fin-oro-rgb), 0.12);
  border-radius: 999px;
  padding: 5px 11px;
  white-space: nowrap;
}
.saga-fin-pildora--ok {
  color: rgb(var(--theme-ok-soft));
  background: rgba(var(--theme-ok), 0.14);
}
.saga-fin-pildora--sinred {
  color: var(--fin-texto-2);
  background: rgba(var(--fin-raya-rgb), 0.08);
}
/* Tu puesto a la izquierda y tu tiempo a la derecha, a la misma altura. */
.saga-fin-yo {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0 10px;
  border-bottom: 1px solid rgba(var(--fin-raya-rgb), 0.1);
}
.saga-fin-puesto { display: flex; align-items: baseline; gap: 8px; }
.saga-fin-puesto-n {
  font-size: 46px;
  line-height: 1;
  font-weight: 950;
  letter-spacing: -0.04em;
  color: var(--fin-oro);
  font-variant-numeric: tabular-nums;
}
.saga-fin-puesto-o { font-size: 22px; vertical-align: 18px; letter-spacing: 0; }
.saga-fin-puesto-de { font-size: 16px; font-weight: 800; color: var(--fin-texto-2); }
.saga-fin-tiempo { display: grid; justify-items: end; gap: 1px; }
.saga-fin-cifra {
  font-size: 22px;
  font-weight: 900;
  color: var(--fin-texto);
  font-variant-numeric: tabular-nums;
}
.saga-fin-cifra--oro { color: var(--fin-oro); }
.saga-fin-etq {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: var(--fin-texto-2);
}
/* «¡Llegaste!» */
.saga-fin-titulo { text-align: center; text-transform: none; font-size: 28px; }
.saga-fin-texto { text-align: center; }
.saga-fin-cifras {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  text-align: center;
  padding: 8px 0 10px;
  border-bottom: 1px solid rgba(var(--fin-raya-rgb), 0.1);
}
.saga-fin-cifras > div { display: grid; gap: 2px; }
.saga-fin-estado { display: flex; justify-content: center; }
/* Equipos: punto de color, nombre, acabados y tiempo, en filas planas. */
.saga-fin-equipos { list-style: none; margin: 0; padding: 0; display: grid; }
.saga-fin-equipo {
  display: grid;
  grid-template-columns: 12px minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 10px;
  padding: 9px 2px;
  border-bottom: 1px solid rgba(var(--fin-raya-rgb), 0.07);
  font-size: 15px;
  font-weight: 800;
  color: var(--fin-texto);
}
.saga-fin-punto { width: 12px; height: 12px; border-radius: 50%; }
.saga-fin-equipo-nombre { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.saga-fin-tuyo { font-weight: 700; color: var(--fin-texto-2); }
.saga-fin-equipo-n { font-size: 13px; color: var(--fin-texto-2); font-variant-numeric: tabular-nums; }
.saga-fin-equipo-t { color: var(--fin-oro); font-variant-numeric: tabular-nums; }
.saga-fin-equipo--mio .saga-fin-equipo-nombre { color: var(--fin-texto); }
/* A regra do reloxo, en pequeno pero visible. */
.saga-rank-regra {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
  color: rgba(var(--theme-line-soft), .78);
  text-align: left;
}
.saga-rank-spinner {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid rgba(var(--fin-oro-rgb), 0.25);
  border-top-color: var(--fin-oro);
  flex-shrink: 0;
  animation: sagaRankSpin 0.9s linear infinite;
}
@keyframes sagaRankSpin {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .saga-rank-spinner { animation: none; }
}
.saga-rank-title {
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(var(--fin-raya-rgb), 0.55);
  text-align: left;
}
.saga-rank-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  /* 18/11: sin esto, un nombre largo (nowrap) ensanchaba la lista y la tarjeta entera más allá de la pantalla. */
  grid-template-columns: minmax(0, 1fr);
  text-align: left;
}
/* Filas planas separadas por una raya fina: más sitio para el nombre, que es lo que se busca. */
.saga-rank-row {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 9px 4px;
  border-bottom: 1px solid rgba(var(--fin-raya-rgb), 0.08);
  transition: background 0.3s ease;
}
.saga-rank-row--self:not(.saga-rank-row--gana) {
  /* Tu fila: degradado del acento que nace a la izquierda y se desvanece a la derecha. */
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--theme-primary) var(--yo-a1, 26%), transparent),
    color-mix(in srgb, var(--theme-primary) var(--yo-a2, 10%), transparent) 55%,
    transparent
  );
}
/* El primero se ve de lejos: su tiempo en oro y un degradado suave detrás. */
.saga-rank-row--gana {
  background: linear-gradient(90deg, rgba(var(--fin-oro-rgb), .22), rgba(var(--fin-oro-rgb), .04) 70%, transparent);
}
.saga-rank-row--gana .saga-rank-time { color: var(--fin-oro); }
.saga-rank-row--fuera .saga-rank-nombre { color: var(--fin-texto-2); }
.saga-rank-row--self .saga-rank-pos:not(.saga-rank-pos--medalla) {
  height: 26px;
  line-height: 26px;
  border-radius: 999px;
  background: var(--theme-primary);
  color: var(--theme-on-primary);
}
.saga-rank-row--self .saga-rank-avatar { border-color: var(--theme-primary); }
.saga-rank-pos {
  width: 28px;
  flex-shrink: 0;
  font-size: 15px;
  font-weight: 900;
  color: rgba(var(--fin-raya-rgb), 0.65);
  text-align: center;
  font-variant-numeric: tabular-nums;
}
/* 31/10: las medallas, grandes y con brillo dorado; entran una tras otra (sin animación con reducir movimiento). */
.saga-rank-pos--medalla {
  width: 34px;
  font-size: 26px;
  line-height: 1;
  color: var(--fin-texto);
  filter: drop-shadow(0 0 6px rgba(251, 191, 36, 0.75)) drop-shadow(0 2px 2px rgba(0, 0, 0, 0.35));
  animation: sagaMedallaEntra 620ms cubic-bezier(0.2, 0.9, 0.3, 1.25) both;
}
@keyframes sagaMedallaEntra {
  0% { opacity: 0; transform: scale(0.2) rotate(-35deg); }
  60% { opacity: 1; transform: scale(1.25) rotate(8deg); }
  100% { opacity: 1; transform: scale(1) rotate(0); }
}
@media (prefers-reduced-motion: reduce) {
  .saga-rank-pos--medalla { animation: none; }
}
.saga-rank-avatar {
  width: 40px;
  height: 40px;
  border: 2px solid rgba(var(--fin-raya-rgb), 0.28);
  border-radius: 999px;
  overflow: hidden;
  flex-shrink: 0;
  display: inline-flex;
}
.saga-rank-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.saga-rank-initials {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  font-size: 15px;
  font-weight: 900;
  color: #0b1220;
}
.saga-rank-name {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 1px;
}
/* 4/12: el nombre más grande (era 14 px). */
.saga-rank-nombre {
  font-size: 16.5px;
  font-weight: 800;
  color: var(--fin-texto);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.saga-rank-estado {
  font-size: 12.5px;
  font-weight: 700;
  color: rgba(var(--theme-line), 0.85);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.saga-rank-you {
  margin-left: 7px;
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgb(var(--theme-ok-soft));
  vertical-align: 2px;
}
.saga-rank-time {
  flex-shrink: 0;
  font-size: 16.5px;
  font-weight: 900;
  color: var(--fin-oro);
  text-align: right;
  font-variant-numeric: tabular-nums;
}
/* Lo que le sacas al primero, en pequeño y debajo del tiempo. */
.saga-rank-dif {
  display: block;
  margin-top: 1px;
  font-size: 12px;
  font-weight: 800;
  color: var(--fin-texto-2);
}
`
