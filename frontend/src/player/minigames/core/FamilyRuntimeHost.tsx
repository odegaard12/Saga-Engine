import { Suspense, type CSSProperties } from 'react'
import { lazySeguro } from '../../../shared/lazySeguro'
import type { PlayerStage } from '../../../types/player'
import type { ResolvedMinigame } from './resolver'
import { useTextos } from './useTextos'
import { useSinRetoEnPantalla } from '../../hooks/useSinRetoEnPantalla'
import { penalizacionDelResultado } from './modoAlternativo'
import './mg-tokens.css'

/**
 * Cada familia de minijuego va en su propio paquete y se baja al abrir un nodo
 * de ese tipo. Antes iban las trece pantallas dentro del paquete de arranque,
 * y cada jugador se descargaba juegos que quizá no juegue nunca.
 *
 * Sin cobertura siguen estando: la lista de paquetes del jugador
 * (`/player-precache.json`) los incluye y se guardan al preparar el modo offline.
 */
// 6/12: la familia bearing_hunt ya sólo es Faros (la Caza de rumbo se retiró; sus nodos llegan como rumbo_doble).
const cargarFarosRuntimeScreen = () =>
  import('../families/bearingHunt/FarosRuntimeScreen').then((modulo) => ({ default: modulo.FarosRuntimeScreen }))
const FarosRuntimeScreen = lazySeguro(cargarFarosRuntimeScreen)
const cargarCircuitMatrixRuntimeScreen = () =>
  import('../families/circuitMatrix/RuntimeScreen').then((modulo) => ({ default: modulo.CircuitMatrixRuntimeScreen }))
const CircuitMatrixRuntimeScreen = lazySeguro(cargarCircuitMatrixRuntimeScreen)
// 30/10: el Simón pasa a ser el Eco rítmico, con el mismo game_id (sequence_code).
const cargarEcoRitmico = () =>
  import('../families/sequenceCode/EcoRitmicoRuntimeScreen').then((modulo) => ({ default: modulo.EcoRitmicoRuntimeScreen }))
const EcoRitmicoRuntimeScreen = lazySeguro(cargarEcoRitmico)
const cargarPlaceMosaicRuntimeScreen = () =>
  import('../families/placeMosaic/RuntimeScreen').then((modulo) => ({ default: modulo.PlaceMosaicRuntimeScreen }))
const PlaceMosaicRuntimeScreen = lazySeguro(cargarPlaceMosaicRuntimeScreen)
const cargarTiltMazeRuntimeScreen = () =>
  import('../families/tiltMaze/RuntimeScreen').then((modulo) => ({ default: modulo.TiltMazeRuntimeScreen }))
const TiltMazeRuntimeScreen = lazySeguro(cargarTiltMazeRuntimeScreen)
const cargarSparkRadarRuntimeScreen = () =>
  import('../families/sparkRadar/RuntimeScreen').then((modulo) => ({ default: modulo.SparkRadarRuntimeScreen }))
const SparkRadarRuntimeScreen = lazySeguro(cargarSparkRadarRuntimeScreen)
const cargarCheckpointRuntimeScreen = () =>
  import('../families/signalHunt/CheckpointRuntimeScreen').then((modulo) => ({ default: modulo.CheckpointRuntimeScreen }))
const CheckpointRuntimeScreen = lazySeguro(cargarCheckpointRuntimeScreen)
const cargarCuentaSenalesRuntimeScreen = () =>
  import('../families/signalHunt/CuentaSenalesRuntimeScreen').then((modulo) => ({ default: modulo.CuentaSenalesRuntimeScreen }))
const CuentaSenalesRuntimeScreen = lazySeguro(cargarCuentaSenalesRuntimeScreen)
const cargarMotionChallengeRuntimeScreen = () =>
  import('../families/motionChallenge/RuntimeScreen').then((modulo) => ({ default: modulo.MotionChallengeRuntimeScreen }))
const MotionChallengeRuntimeScreen = lazySeguro(cargarMotionChallengeRuntimeScreen)
const cargarWordTrapRuntimeScreen = () =>
  import('../families/wordTrap/RuntimeScreen').then((modulo) => ({ default: modulo.WordTrapRuntimeScreen }))
const WordTrapRuntimeScreen = lazySeguro(cargarWordTrapRuntimeScreen)
// 30/10: juegos de lógica (Interrogatorio, Mastermind, Balanza), game_ids de circuit_matrix.
const cargarInterrogatorio = () =>
  import('../families/logica/InterrogatorioRuntimeScreen').then((m) => ({ default: m.InterrogatorioRuntimeScreen }))
const InterrogatorioRuntimeScreen = lazySeguro(cargarInterrogatorio)
const cargarMastermind = () =>
  import('../families/logica/MastermindRuntimeScreen').then((m) => ({ default: m.MastermindRuntimeScreen }))
const MastermindRuntimeScreen = lazySeguro(cargarMastermind)
const cargarBalanza = () => import('../families/logica/BalanzaRuntimeScreen').then((m) => ({ default: m.BalanzaRuntimeScreen }))
const BalanzaRuntimeScreen = lazySeguro(cargarBalanza)
// 30/11: Cerradura de tres llaves (juego de grupo; su reto corto es otro juego de los de siempre).
const cargarCerradura = () =>
  import('../families/cerradura/CerraduraRuntimeScreen').then((m) => ({ default: m.CerraduraRuntimeScreen }))
const CerraduraRuntimeScreen = lazySeguro(cargarCerradura)
// 4/12: Semáforo de brazos y Contrabando ¡dudo! (juegos de grupo ligeros; ver runtime/grupo.py).
const cargarSemaforo = () =>
  import('../families/grupo/SemaforoRuntimeScreen').then((m) => ({ default: m.SemaforoRuntimeScreen }))
const SemaforoRuntimeScreen = lazySeguro(cargarSemaforo)
const cargarDudo = () => import('../families/grupo/DudoRuntimeScreen').then((m) => ({ default: m.DudoRuntimeScreen }))
const DudoRuntimeScreen = lazySeguro(cargarDudo)
// 6/12: Código partido, Rumbo compartido y Cadena de códigos (juegos de grupo de 2 a 5; ver runtime/grupo.py).
const cargarCodigo = () =>
  import('../families/grupo/CodigoPartidoRuntimeScreen').then((m) => ({ default: m.CodigoPartidoRuntimeScreen }))
const CodigoPartidoRuntimeScreen = lazySeguro(cargarCodigo)
const cargarRumboCompartido = () =>
  import('../families/grupo/RumboCompartidoRuntimeScreen').then((m) => ({ default: m.RumboCompartidoRuntimeScreen }))
const RumboCompartidoRuntimeScreen = lazySeguro(cargarRumboCompartido)
const cargarRelevo = () =>
  import('../families/grupo/RelevoEncadenadoRuntimeScreen').then((m) => ({ default: m.RelevoEncadenadoRuntimeScreen }))
const RelevoEncadenadoRuntimeScreen = lazySeguro(cargarRelevo)
const PANTALLAS_DE_LOGICA = {
  interrogatorio: InterrogatorioRuntimeScreen,
  mastermind: MastermindRuntimeScreen,
  balanza: BalanzaRuntimeScreen,
} as const
const CARGAS_DE_LOGICA: Record<string, () => Promise<unknown>> = {
  interrogatorio: cargarInterrogatorio,
  mastermind: cargarMastermind,
  balanza: cargarBalanza,
}

export interface FamilyRuntimeHostProps {
  resolved: ResolvedMinigame
  stage: PlayerStage
  helperText: string
  submitting: boolean
  /**
   * El juego se ha ganado: manda el resultado al servidor.
   *
   * Devuelve `true` si el nodo se superó, `false` si NO se aceptó (el juego
   * tiene que soltar su «Avanzando…» y volver a ofrecer «Continuar») y
   * `undefined` si la llamada se ignoró por haber ya un envío en marcha. Los
   * juegos que no miran el resultado reciben una versión que devuelve `void`
   * (ver `FamilyRuntimeHostInterno`); la hoja les ofrece un «Reintentar» aparte.
   */
  onWin: (penaltyMs?: number, tempoDaPartidaMs?: number, quedarse?: boolean) => Promise<void | boolean>
  /**
   * Lo llama el juego cuando el jugador pulsa Comenzar.
   *
   * El reloj del nodo arrancaba al abrir la hoja, o sea que la pantalla que
   * explica el reto ya sumaba segundos. Cada juego sabe cuándo empieza de
   * verdad; que lo diga él.
   */
  onComezar?: () => void
  /** 29/11: cierra la hoja tras una victoria ya enviada («Continuar» de los juegos con pantalla de resultado). */
  onCerrar?: () => void
  /** Posición que ya conoce la app, para no abrir un segundo GPS. */
  appPosition?: { lat: number; lon: number } | null
  /** Precisión (m) de `appPosition`. */
  appAccuracy?: number | null
  /** 30/11: quién juega (la Cerradura encola «gané mi llave» y guarda sus llaves por jugador). */
  user?: string
}

function FamilyRuntimeHostInterno({
  resolved,
  stage,
  helperText,
  submitting,
  onWin,
  onComezar,
  onCerrar,
  appPosition = null,
  appAccuracy = null,
  user = '',
}: FamilyRuntimeHostProps) {
  // 29/11: los juegos con pantalla de resultado y «Continuar» mandan la victoria al ganar y la hoja sigue abierta.
  const onWinAlMomento = (penaltyMs?: number, tempoDaPartidaMs?: number) => onWin(penaltyMs, tempoDaPartidaMs, true)
  /**
   * Para los juegos que no miran si el nodo se aceptó: lo mismo que `onWin`
   * pero sin resultado. Un `Promise<boolean>` no cabe donde se espera un
   * `Promise<void>`, y así queda claro quién sabe reaccionar al `false`.
   */
  const onWinSinResultado = async (penaltyMs?: number) => {
    await onWin(penaltyMs)
  }

  const juegoDeLogica = String((resolved.config as unknown as { game_id?: string }).game_id ?? '') as keyof typeof PANTALLAS_DE_LOGICA
  if (resolved.family === 'circuit_matrix' && String(juegoDeLogica) === 'semaforo_brazos') {
    return (
      <SemaforoRuntimeScreen
        resolved={resolved}
        stage={stage}
        user={user}
        submitting={submitting}
        onWin={(penaltyMs, tecleoMs) => onWin(penaltyMs, tecleoMs)}
        onComezar={onComezar}
        onCerrar={onCerrar}
      />
    )
  }
  if (resolved.family === 'circuit_matrix' && String(juegoDeLogica) === 'dudo_contrabando') {
    return (
      <DudoRuntimeScreen
        resolved={resolved}
        stage={stage}
        user={user}
        submitting={submitting}
        onWin={(penaltyMs, tecleoMs) => onWin(penaltyMs, tecleoMs)}
        onComezar={onComezar}
        onCerrar={onCerrar}
      />
    )
  }
  if (resolved.family === 'circuit_matrix' && String(juegoDeLogica) === 'codigo_partido') {
    return (
      <CodigoPartidoRuntimeScreen
        resolved={resolved}
        stage={stage}
        user={user}
        submitting={submitting}
        onWin={(penaltyMs, tecleoMs) => onWin(penaltyMs, tecleoMs)}
        onComezar={onComezar}
        onCerrar={onCerrar}
      />
    )
  }
  if (resolved.family === 'circuit_matrix' && String(juegoDeLogica) === 'rumbo_compartido') {
    return (
      <RumboCompartidoRuntimeScreen
        resolved={resolved}
        stage={stage}
        user={user}
        submitting={submitting}
        onWin={(penaltyMs, tecleoMs) => onWin(penaltyMs, tecleoMs)}
        onComezar={onComezar}
        onCerrar={onCerrar}
        appPosition={appPosition}
        appAccuracy={appAccuracy}
      />
    )
  }
  if (resolved.family === 'circuit_matrix' && String(juegoDeLogica) === 'relevo_encadenado') {
    return (
      <RelevoEncadenadoRuntimeScreen
        resolved={resolved}
        stage={stage}
        user={user}
        submitting={submitting}
        onWin={(penaltyMs, tecleoMs) => onWin(penaltyMs, tecleoMs)}
        onComezar={onComezar}
        onCerrar={onCerrar}
      />
    )
  }
  if (resolved.family === 'circuit_matrix' && String(juegoDeLogica) === 'cerradura_tres_llaves') {
    return (
      <CerraduraRuntimeScreen
        resolved={resolved}
        stage={stage}
        user={user}
        submitting={submitting}
        onWin={(penaltyMs, tecleoMs) => onWin(penaltyMs, tecleoMs)}
        onComezar={onComezar}
        onCerrar={onCerrar}
      />
    )
  }
  if (resolved.family === 'circuit_matrix' && juegoDeLogica in PANTALLAS_DE_LOGICA) {
    const Pantalla = PANTALLAS_DE_LOGICA[juegoDeLogica]
    return <Pantalla resolved={resolved} stage={stage} submitting={submitting} onWin={onWin} onComezar={onComezar} />
  }

  if (resolved.family === 'circuit_matrix' && resolved.config.game_id === 'spark_radar') {
    return (
      <SparkRadarRuntimeScreen
        resolved={resolved}
        stage={stage}
        helperText={helperText}
        submitting={submitting}
        onWin={onWinAlMomento}
        onComezar={onComezar}
        onCerrar={onCerrar}
      />
    )
  }

  if (resolved.family === 'circuit_matrix' && resolved.config.game_id === 'tilt_maze') {
    return (
      <TiltMazeRuntimeScreen
        resolved={resolved}
        stage={stage}
        helperText={helperText}
        submitting={submitting}
        onWin={onWinAlMomento}
        onComezar={onComezar}
        onCerrar={onCerrar}
      />
    )
  }

  if (resolved.family === 'circuit_matrix' && resolved.config.game_id === 'place_mosaic') {
    return (
      <PlaceMosaicRuntimeScreen
        resolved={resolved}
        stage={stage}
        helperText={helperText}
        submitting={submitting}
        onWin={onWinAlMomento}
        onComezar={onComezar}
        onCerrar={onCerrar}
      />
    )
  }

  if (resolved.family === 'circuit_matrix' && resolved.config.game_id === 'sequence_code') {
    return (
      <EcoRitmicoRuntimeScreen
        resolved={resolved}
        stage={stage}
        submitting={submitting}
        onWin={onWin}
        onComezar={onComezar}
      />
    )
  }

  if (resolved.family === 'circuit_matrix') {
    return (
      <CircuitMatrixRuntimeScreen
        resolved={resolved}
        stage={stage}
        helperText={helperText}
        submitting={submitting}
        onWin={onWinAlMomento}
        onComezar={onComezar}
        onCerrar={onCerrar}
      />
    )
  }

  if (resolved.family === 'bearing_hunt') {
    return (
      <FarosRuntimeScreen
        resolved={resolved}
        stage={stage}
        submitting={submitting}
        // Esta familia llama a onWin con su propio resultado: de él sólo se
        // toma `penaltyMs` (el minuto del deslizador sin brújula).
        onWin={(resultado) => onWinSinResultado(penalizacionDelResultado(resultado))}
        onComezar={onComezar}
      />
    )
  }

  if (resolved.family === 'motion_challenge') {
    return (
      <MotionChallengeRuntimeScreen
        resolved={resolved}
        stage={stage}
        helperText={helperText}
        submitting={submitting}
        onWin={onWinSinResultado}
        onComezar={onComezar}
      />
    )
  }

  if (resolved.family === 'word_trap') {
    return (
      <WordTrapRuntimeScreen
        resolved={resolved}
        stage={stage}
        helperText={helperText}
        submitting={submitting}
        onWin={(penaltyMs) => onWin(penaltyMs)}
        onComezar={onComezar}
      />
    )
  }

  if ((resolved.config as any)?.game_id === 'cuenta_senales') {
    return (
      <CuentaSenalesRuntimeScreen
        resolved={resolved}
        stage={stage}
        helperText={helperText}
        submitting={submitting}
        onWin={(penaltyMs) => onWin(penaltyMs)}
        appPosition={appPosition}
        appAccuracy={appAccuracy}
      />
    )
  }

  // El antiguo minijuego "Signal Hunt" (capturar señal y mantener) se eliminó:
  // todos los nodos de esta familia se comportan como checkpoint de llegada.
  return (
    <CheckpointRuntimeScreen
      resolved={resolved}
      stage={stage}
      helperText={helperText}
      submitting={submitting}
      onWin={onWin}
      // Sin esto abría su propio GPS: con la posición del modo prueba (tocar el
      // mapa) el punto de control no se completaba nunca.
      appPosition={appPosition}
      appAccuracy={appAccuracy}
    />
  )
}

/**
 * Mientras llega el paquete de la familia: un esqueleto, no un texto.
 *
 * Con el paquete ya guardado (segunda vez que se abre un juego de la familia,
 * o tras precargarlo) el juego llega antes de que se pinte nada, y el cartel
 * «Cargando juego…» salia UN fotograma y se iba: un destello que hacia que
 * abrir un juego pareciera lento justo cuando era instantaneo. El esqueleto
 * nace transparente y solo se hace visible pasados 160 ms (`.saga-esqueleto`
 * en mobile-themes.css): si el juego llega antes, nadie lo ve nunca.
 *
 * Reserva alto para que, al llegar el juego, la hoja no pegue un salto. El
 * texto sigue ahi para lectores de pantalla, escondido a la vista.
 */
function CargandoJuego() {
  const t = useTextos()
  // Mientras llega el paquete del juego no hay reto delante: si la red va lenta
  // y el jugador mira otra app esperando, no cuenta como salida.
  useSinRetoEnPantalla(true)

  return (
    <div
      role="status"
      className="saga-esqueleto"
      data-saga-anim="esqueleto-juego"
      style={{ display: 'grid', gap: 12, minHeight: 320, padding: 16, alignContent: 'start' }}
    >
      <span style={soloLectoresDePantalla}>{t.juego.cargando}</span>
      <div className="saga-esqueleto-bloque" style={{ height: 26, width: '58%' }} />
      <div className="saga-esqueleto-bloque" style={{ height: 14, width: '90%' }} />
      <div className="saga-esqueleto-bloque" style={{ height: 14, width: '74%' }} />
      <div className="saga-esqueleto-bloque" style={{ height: 150, marginTop: 8 }} />
      <div className="saga-esqueleto-bloque" style={{ height: 48, marginTop: 4 }} />
    </div>
  )
}

const soloLectoresDePantalla: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
}

/**
 * Baja por adelantado el paquete del juego de este nodo.
 *
 * Abrir un nodo montaba el juego y SOLO ENTONCES pedia su paquete: con la red
 * lenta la hoja se abria y se quedaba en esqueleto. La hoja de interaccion
 * llama a esto en cuanto conoce el nodo actual (en un rato libre), asi que al
 * abrirla el paquete ya esta y el juego entra sin esperar. Sigue el mismo
 * reparto que `FamilyRuntimeHostInterno`; si se desincronizasen, lo unico que
 * pasa es que se baja otro paquete de mas, nunca uno de menos.
 */
export function precargarJuego(resolved: ResolvedMinigame | null | undefined): void {
  if (!resolved) return
  const juego = (resolved.config as { game_id?: string } | undefined)?.game_id
  const cargas: Array<() => Promise<unknown>> = []
  if (resolved.family === 'circuit_matrix') {
    if (juego && juego in CARGAS_DE_LOGICA) cargas.push(CARGAS_DE_LOGICA[juego])
    else if (juego === 'cerradura_tres_llaves') cargas.push(cargarCerradura, cargarSparkRadarRuntimeScreen)
    else if (juego === 'semaforo_brazos') cargas.push(cargarSemaforo)
    else if (juego === 'dudo_contrabando') cargas.push(cargarDudo)
    else if (juego === 'codigo_partido') cargas.push(cargarCodigo)
    else if (juego === 'rumbo_compartido') cargas.push(cargarRumboCompartido)
    else if (juego === 'relevo_encadenado') cargas.push(cargarRelevo, cargarSparkRadarRuntimeScreen)
    else if (juego === 'spark_radar') cargas.push(cargarSparkRadarRuntimeScreen)
    else if (juego === 'tilt_maze') cargas.push(cargarTiltMazeRuntimeScreen)
    else if (juego === 'place_mosaic') cargas.push(cargarPlaceMosaicRuntimeScreen)
    else if (juego === 'sequence_code') cargas.push(cargarEcoRitmico)
    else cargas.push(cargarCircuitMatrixRuntimeScreen)
  } else if (resolved.family === 'bearing_hunt') cargas.push(cargarFarosRuntimeScreen)
  else if (resolved.family === 'motion_challenge')
    cargas.push(cargarMotionChallengeRuntimeScreen)
  else if (resolved.family === 'word_trap') cargas.push(cargarWordTrapRuntimeScreen)
  else if (juego === 'cuenta_senales') cargas.push(cargarCuentaSenalesRuntimeScreen)
  else cargas.push(cargarCheckpointRuntimeScreen)
  cargas.forEach((cargar) => void cargar().catch(() => undefined))
}

export function FamilyRuntimeHost(props: FamilyRuntimeHostProps) {
  return (
    <Suspense fallback={<CargandoJuego />}>
      <FamilyRuntimeHostInterno {...props} />
    </Suspense>
  )
}

export default FamilyRuntimeHost
