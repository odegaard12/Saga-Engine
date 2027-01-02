import { Pasos } from '../../core/Pasos'
import buena from '../../objetos3d/chispa.webp'
import falsa from '../../objetos3d/chispa_falsa.webp'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useVictoriaAlMomento } from '../../core/victoriaAlMomento'
import type { CSSProperties } from 'react'
import type { PlayerStage } from '../../../../types/player'
import type { ResolvedMinigame } from '../../core/resolver'
import { sounds, haptics } from '../../../utils/haptics'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import { useTextos } from '../../core/useTextos'
import { registrarEvidencia } from '../../../avance/evidencia'
import { RITMO_ENTRA, RITMO_SALE, usePresencia, useValorCongelado } from '../../../ui/movimiento'
import { SALIDA_MINIMA_MS } from '../../../hooks/salidasDeLaApp'
import {
  GRACIA_SENAL_APAGADA_MS,
  finTrasSalida,
  readNumberOCero,
  sitioLibre,
  tocaSenalRecienApagada,
} from './reglas'

/**
 * Caza-Señales: radar de reflejos.
 *
 * Aparecen chispas verdes durante un instante y hay que tocarlas antes de que
 * se apaguen. Las rojas son señales falsas: tocarlas resta acierto y tiempo.
 *
 * El texto es neutro a propósito: la ambientación de cada misión va en los
 * textos del nodo, no dentro del motor.
 *
 * Pensado para jugarse de pie en el monte, con una mano y guantes puestos: los
 * blancos son grandes, no hay que memorizar nada y una partida dura menos de
 * un minuto.
 */

interface SparkRadarRuntimeProps {
  resolved: ResolvedMinigame
  stage: PlayerStage
  helperText: string
  submitting: boolean
  /** `false` = el nodo no se aceptó: el botón Continuar tiene que volver a servir. */
  onWin: (penaltyMs?: number, tempoDaPartidaMs?: number) => Promise<void | boolean>
  /** El reloj del nodo no corre hasta aquí: lo arranca Comenzar. */
  onComezar?: () => void
  /** Cierra la hoja: la victoria ya salió al ganar. */
  onCerrar?: () => void
}

type Spark = {
  id: number
  kind: 'signal' | 'echo'
  /** Posición en porcentaje del radar, para que escale con la pantalla. */
  x: number
  y: number
  bornAt: number
  lifeMs: number
  /** Niveles (30/10): señal que pide DOS toques; `tocada` = ya lleva el primero. */
  doble?: boolean
  tocada?: boolean
}

type Phase = 'ready' | 'playing' | 'won' | 'lost'

const SPARK_SIZE = 66


function readNumber(config: unknown, key: string, fallback: number): number {
  const raw = (config as Record<string, unknown>)?.[key]
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : fallback
}

/** Lo mínimo que vive una chispa por mucho que el radar acelere (15/11: antes 420 ms; 700 ms es lo que ve y toca un dedo). */
const VIDA_MINIMA_MS = 700

export function SparkRadarRuntimeScreen({
  resolved,
  helperText,
  submitting,
  onComezar,
  onCerrar,
  onWin,
  stage,
}: SparkRadarRuntimeProps) {
  const tx = useTextos().spark
  const config = resolved.config as Record<string, unknown>

  const targetHits = Math.round(readNumber(config, 'target_hits', 20))
  const timeLimitS = Math.round(readNumber(config, 'time_limit_s', 45))
  const spawnMs = Math.round(readNumber(config, 'spawn_interval_ms', 700))
  const lifeMs = Math.round(readNumber(config, 'spark_life_ms', 1600))
  const echoRatio = Math.min(0.6, Math.max(0, readNumberOCero(config, 'echo_ratio', 0.28)))
  const dobleRatio = Math.min(0.6, Math.max(0, readNumber(config, 'double_tap_ratio', 0)))
  const echoPenaltyS = Math.round(readNumberOCero(config, 'echo_penalty_s', 2))
  /**
   * Cuánto se acelera el radar de principio a fin de la partida.
   *
   * 0 = ritmo constante. 0.25 (15/11, antes 0.55) = al llegar al último acierto las chispas salen y se apagan a un
   * 75 % del tiempo del principio. Con 0.55 el final del nivel era un reflejo imposible para un jugador normal; ahora
   * empieza asequible y aprieta un poco, sin bajar nunca de `VIDA_MINIMA_MS` (ver abajo).
   */
  const aceleracion = Math.min(0.8, Math.max(0, readNumber(config, 'speed_ramp', 0.25)))

  const [phase, setPhase] = useState<Phase>('ready')
  // 21/11: el velo (reglas, ganado, tiempo agotado) entra y sale fundido; antes, al pulsar Comenzar o Reintentar, se
  // iba en seco y al acabar aparecía de golpe. Mientras sale, lo que decía.
  const conVelo = phase === 'won' || phase === 'lost'
  const veloPresencia = usePresencia(conVelo)
  const faseVelo = useValorCongelado(phase, conVelo)
  const [sparks, setSparks] = useState<Spark[]>([])
  /** 02/01: lo que deja cada toque: un aro que se abre y lo que suma o quita. Antes la chispa desaparecía sin más y los 2 s que se perdían no se veían. */
  const [toques, setToques] = useState<{ id: number; x: number; y: number; bien: boolean }[]>([])
  const marcarToque = (x: number, y: number, bien: boolean) =>
    setToques((previos) => [...previos.slice(-5), { id: nextIdRef.current++, x, y, bien }])
  const [hits, setHits] = useState(0)
  // Reintentar pone los aciertos a 0 mientras el velo aún se va: que siga diciendo los que fueron.
  const hitsVelo = useValorCongelado(hits, conVelo)
  const [misses, setMisses] = useState(0)
  const [remainingMs, setRemainingMs] = useState(timeLimitS * 1000)
  const [flash, setFlash] = useState<'none' | 'good' | 'bad'>('none')

  const nextIdRef = useRef(1)
  /** Señales reales que se apagaron solas hace un instante (para perdonar el toque que llega tarde). */
  const apagadasRef = useRef<{ x: number; y: number; t: number }[]>([])
  const endsAtRef = useRef(0)
  /** Lo que las rojas de este intento quitaron al reloj: el resumen no lo cuenta como tiempo jugado (va en la penalización). */
  const restadoMsRef = useRef(0)
  const wonRef = useRef(false)
  /** 4/12: cuándo empezó este intento, para la evidencia (el servidor rehace el mínimo de Chispas con la config). */
  const inicioRef = useRef(0)
  /**
   * 29/11 (decisión del organizador): cada fallo -roja o toque al aire- cuesta UNA vez: sus segundos de la cuenta atrás.
   * Antes sumaba además +N s al tiempo del nodo. Tocar al aire sigue sin ser gratis (aporrear la pantalla gasta reloj).
   */
  const sumarFallo = () => {
    setMisses((value) => value + 1)
    endsAtRef.current -= echoPenaltyS * 1000
    restadoMsRef.current += echoPenaltyS * 1000
  }

  const reset = useCallback(() => {
    setSparks([])
    setHits(0)
    setMisses(0)
    setRemainingMs(timeLimitS * 1000)
    setFlash('none')
    wonRef.current = false
  }, [timeLimitS])

  // Sin reto delante (reglas, ganado, perdido): salir de la app no cuenta.
  useSinRetoEnPantalla(phase !== 'playing')

  function start() {
    // Doble toque en «Comenzar»: el segundo no rehace una partida que ya corre (borraba las chispas y el reloj).
    if (phase === 'playing') return
    reset()
    // El reloj del nodo arranca en el primer Comezar y no se reinicia (ver
    // `comezarOReloxo` en InteractionSheet): el tiempo que se guarda es el de
    // todos los intentos, no sólo el último.
    onComezar?.()
    endsAtRef.current = Date.now() + timeLimitS * 1000
    inicioRef.current = Date.now()
    restadoMsRef.current = 0
    setPhase('playing')
  }

  // Reloj y limpieza de chispas apagadas en un solo intervalo: dos temporizadores
  // separados desincronizaban el contador con lo que se veía en pantalla.
  useEffect(() => {
    if (phase !== 'playing') return

    const id = window.setInterval(() => {
      const now = Date.now()
      setSparks((prev) => {
        const vivas = prev.filter((spark) => now - spark.bornAt < spark.lifeMs)
        if (vivas.length !== prev.length) {
          const recientes = apagadasRef.current.filter((a) => now - a.t <= GRACIA_SENAL_APAGADA_MS)
          for (const s of prev) {
            if (
              s.kind === 'signal' &&
              now - s.bornAt >= s.lifeMs &&
              !recientes.some((a) => a.x === s.x && a.y === s.y)
            ) {
              recientes.push({ x: s.x, y: s.y, t: now })
            }
          }
          apagadasRef.current = recientes
        }
        return vivas
      })

      const left = endsAtRef.current - now
      setRemainingMs(left > 0 ? left : 0)
      if (left <= 0) {
        // 30/10: al acabarse el tiempo se apagan las chispas (seguían pintadas detrás de «Tiempo agotado»).
        setSparks([])
        setPhase((current) => (current === 'playing' ? 'lost' : current))
      }
    }, 100)

    return () => window.clearInterval(id)
  }, [phase])

  // 14/11: una salida corta de la app (menos de 6 s: llamada rechazada, aviso) no cuenta como trampa, y tampoco debe
  // comerse el tiempo de la partida: el radar corre con el reloj de pared. Se devuelve lo que se estuvo fuera.
  useEffect(() => {
    if (phase !== 'playing') return undefined
    let desde: number | null = null
    const alCambiar = () => {
      if (document.visibilityState === 'hidden') {
        desde = Date.now()
        return
      }
      if (desde === null) return
      endsAtRef.current = finTrasSalida(endsAtRef.current, desde, Date.now(), SALIDA_MINIMA_MS)
      desde = null
    }
    document.addEventListener('visibilitychange', alCambiar)
    return () => document.removeEventListener('visibilitychange', alCambiar)
  }, [phase])

  // Generador de chispas, cada vez más rápido.
  //
  // Va con setTimeout encadenado y no con setInterval: el ritmo cambia sobre la
  // marcha según los aciertos que lleve, y un intervalo fijo no puede acelerar.
  // El progreso se lee de un ref para no reiniciar el temporizador en cada
  // acierto, que dejaba un hueco muerto justo después de tocar una chispa.
  const progresoRef = useRef(0)
  progresoRef.current = targetHits > 0 ? Math.min(1, hits / targetHits) : 0

  useEffect(() => {
    if (phase !== 'playing') return

    let id: number | undefined
    let vivo = true

    const factor = () => 1 - aceleracion * progresoRef.current

    const soltarChispa = () => {
      if (!vivo) return

      setSparks((prev) => {
        // Tope de chispas simultáneas: con más, el radar se vuelve ruido y deja
        // de premiar el reflejo.
        if (prev.length >= 4) return prev

        const kind: Spark['kind'] = Math.random() < echoRatio ? 'echo' : 'signal'
        const doble = kind === 'signal' && Math.random() < dobleRatio
        // La doble dura un poco más: hay que darle dos veces.
        const duracion =
          Math.max(Math.min(VIDA_MINIMA_MS, lifeMs), lifeMs * factor()) * (doble ? 1.35 : 1)

        return [
          ...prev,
          {
            id: nextIdRef.current++,
            kind,
            ...sitioLibre([...prev, ...apagadasRef.current], Math.random),
            bornAt: Date.now(),
            lifeMs: kind === 'echo' ? duracion * 0.9 : duracion,
            doble,
          },
        ]
      })

      id = window.setTimeout(soltarChispa, Math.max(220, spawnMs * factor()))
    }

    id = window.setTimeout(soltarChispa, spawnMs)

    return () => {
      vivo = false
      if (id !== undefined) window.clearTimeout(id)
    }
  }, [phase, spawnMs, lifeMs, echoRatio, aceleracion, targetHits])

  /**
   * Al completar los aciertos se PARA, pero no se avanza todavía.
   *
   * Antes se llamaba a onWin en el acto: el nodo avanzaba, la pantalla se
   * cerraba de golpe y nadie llegaba a ver cuánto había tardado ni cuántas
   * falsas había tocado. El reloj deja de correr aquí; avanzar lo decide el
   * jugador con el botón.
   */
  useEffect(() => {
    if (phase !== 'playing' || hits < targetHits || wonRef.current) return
    wonRef.current = true
    // 4/12: la evidencia de la partida (antes ninguna: el servidor sólo miraba el tiempo mínimo).
    registrarEvidencia(String(stage?.id ?? ''), {
      game: 'spark_radar',
      aciertos: hits,
      fallos: misses,
      ms: Math.max(0, Date.now() - inicioRef.current),
    })
    setPhase('won')
    setSparks([])
    sounds.success()
    haptics.success()
  }, [phase, hits, targetHits, misses, stage?.id])

  /**
   * El botón de continuar tarda dos segundos en habilitarse.
   *
   * Al cazar la última señal el dedo sigue en marcha, y el toque siguiente caía
   * justo encima del botón: se salía del nodo sin haber visto el resultado.
   */
  const [podeContinuar, setPodeContinuar] = useState(false)

  useEffect(() => {
    if (phase !== 'won') {
      setPodeContinuar(false)
      return
    }
    const id = window.setTimeout(() => setPodeContinuar(true), 2000)
    return () => window.clearTimeout(id)
  }, [phase])

  // 29/11: la victoria sale al ganar (sin penalización: los fallos ya costaron reloj); «Continuar» sólo cierra.
  const victoria = useVictoriaAlMomento(phase === 'won', () => onWin(0), onCerrar)

  /**
   * Tocar donde no hay nada también cuenta como fallo.
   *
   * Sin esto, la forma más rápida de ganar era aporrear la pantalla: todos los
   * toques a ciegas eran gratis y alguno acertaba. Ahora el manotazo cuesta lo
   * mismo que tocar una señal falsa.
   */
  function tapVacio(evento: { clientX: number; clientY: number; currentTarget: Element }) {
    if (phase !== 'playing') return
    // Una señal real que se apagó hace un instante justo ahí: el toque iba a ella, no cuenta como fallo.
    const caja = evento.currentTarget.getBoundingClientRect()
    if (caja.width > 0 && caja.height > 0) {
      const x = ((evento.clientX - caja.left) / caja.width) * 100
      const y = ((evento.clientY - caja.top) / caja.height) * 100
      const radioPct = ((SPARK_SIZE / 2 + 6) / Math.min(caja.width, caja.height)) * 100
      if (tocaSenalRecienApagada(apagadasRef.current, x, y, Date.now(), radioPct)) return
      marcarToque(x, y, false)
    }
    sumarFallo()
    setFlash('bad')
    haptics.error()
  }

  function tapSpark(spark: Spark) {
    if (phase !== 'playing') return

    if (spark.doble && !spark.tocada) {
      // Primer toque de una doble: se queda, marcada; el segundo la cuenta.
      setSparks((prev) =>
        prev.map((item) => (item.id === spark.id ? { ...item, tocada: true } : item))
      )
      haptics.vibrate(12)
      return
    }

    setSparks((prev) => prev.filter((item) => item.id !== spark.id))
    marcarToque(spark.x, spark.y, spark.kind === 'signal')

    if (spark.kind === 'signal') {
      setHits((value) => value + 1)
      setFlash('good')
      sounds.qrScan()
      haptics.qrScan()
      return
    }

    sumarFallo()
    setFlash('bad')
    haptics.error()
  }

  useEffect(() => {
    if (flash === 'none') return
    const id = window.setTimeout(() => setFlash('none'), 180)
    return () => window.clearTimeout(id)
  }, [flash])

  const seconds = Math.max(0, remainingMs / 1000)
  const progress = Math.min(1, hits / targetHits)

  const radarStyle = useMemo<CSSProperties>(
    () => ({
      ...radar,
      boxShadow:
        flash === 'good'
          ? '0 0 0 2px rgba(var(--theme-done-soft), .75), inset 0 0 60px rgba(var(--theme-done-soft), .25)'
          : flash === 'bad'
            ? '0 0 0 2px color-mix(in srgb, var(--mg-bad) 80%, transparent), inset 0 0 60px color-mix(in srgb, var(--mg-bad) 30%, transparent)'
            : 'inset 0 0 60px rgba(var(--theme-info), .2)',
    }),
    [flash]
  )

  // 01/01: las reglas, antes y aparte. Iban dentro del radar, apretadas y con el marcador de una partida sin empezar encima.
  if (phase === 'ready') {
    return (
      <div key="inicio" className="mg-entra" style={wrapper}>
        <style>{STYLES}</style>
        <div style={{ ...radar, aspectRatio: '2 / 1', maxWidth: '100%', maxHeight: '24vh' }} aria-hidden="true">
          <div style={{ ...crosshairH }} />
          <div style={{ ...crosshairV }} />
          <div style={{ ...sweep, inset: '-50% 0' }} />
          {/* Cómo se juega, sin leer: la verde se toca y suma; la roja se deja pasar. */}
          <span className="chispa-demo buena" style={{ ...sparkButton, left: '33%', top: '50%' }}>
            <img src={buena} alt="" style={dibujo} />
          </span>
          <span className="chispa-demo dedo" style={{ left: '33%', top: '50%' }} />
          <b className="chispa-demo suma" style={{ left: '33%', top: '50%' }}>
            +1
          </b>
          <span className="chispa-demo falsa" style={{ ...sparkButton, left: '67%', top: '50%' }}>
            <img src={falsa} alt="" style={dibujo} />
          </span>
        </div>
        <h2 style={{ margin: 0 }}>{tx.titulo}</h2>
        <p style={reglas}>{tx.objetivo(targetHits, timeLimitS)}</p>
        <Pasos pasos={tx.pasos(echoPenaltyS, dobleRatio > 0)} />
        <button type="button" style={{ ...primaryButton, width: '100%' }} onClick={start}>
          {tx.comenzar}
        </button>
      </div>
    )
  }

  return (
    <div key="juego" className="mg-entra" style={wrapper}>
      <style>{STYLES}</style>
      <div style={hud}>
        <div style={hudBlock}>
          <span style={hudLabel}>{tx.hudSenales}</span>
          <strong style={hudValue}>
            {hits}
            <span style={hudTotal}>/{targetHits}</span>
          </strong>
        </div>
        <div style={hudBlock}>
          <span style={hudLabel}>{tx.hudTiempo}</span>
          <strong style={{ ...hudValue, color: seconds <= 5 ? 'var(--mg-bad)' : 'var(--mg-text)' }}>
            {seconds.toFixed(1).replace('.', ',')} s
          </strong>
        </div>
        <div style={hudBlock}>
          <span style={hudLabel}>{tx.hudEcos}</span>
          <strong style={{ ...hudValue, color: misses > 0 ? 'var(--mg-warn)' : 'var(--mg-text)' }}>
            {misses}
          </strong>
        </div>
      </div>

      <div style={progressTrack}>
        <div style={{ ...progressFill, transform: `scaleX(${progress})` }} />
      </div>

      <div
        style={radarStyle}
        onPointerDown={(evento) => {
          // Sólo si el toque cae en el radar y no en una chispa: las chispas
          // paran el evento por su cuenta.
          if (evento.target === evento.currentTarget) tapVacio(evento)
        }}
      >
        <div style={ring(0.35)} />
        <div style={ring(0.68)} />
        <div style={ring(1)} />
        <div style={crosshairH} />
        <div style={crosshairV} />
        {phase === 'playing' ? <div style={sweep} /> : null}

        {sparks.map((spark) => (
          <button
            key={spark.id}
            type="button"
            aria-label={spark.kind === 'signal' ? tx.ariaSenal : tx.ariaSenalFalsa}
            onPointerDown={(event) => {
              // pointerdown y no click: en móvil el click llega ~300 ms tarde y
              // la chispa ya se había apagado.
              event.preventDefault()
              event.stopPropagation()
              tapSpark(spark)
            }}
            style={{
              ...sparkButton,
              // 21/11: se apaga fundiéndose en su último instante (antes desaparecía en seco); se puede tocar igual.
              animation: `${sparkButton.animation}, sagaSparkOut .16s ease-in ${Math.max(160, spark.lifeMs - 160)}ms forwards`,
              left: `${spark.x}%`,
              top: `${spark.y}%`,
              boxShadow:
                spark.kind === 'signal'
                  ? spark.doble && !spark.tocada
                    ? '0 0 0 3px var(--mg-text), 0 0 24px rgba(var(--theme-done), .85)'
                    : '0 0 24px rgba(var(--theme-done), .7)'
                  : undefined,
            }}
          >
            <img src={spark.kind === 'signal' ? buena : falsa} alt="" draggable={false} style={dibujo} />
            {spark.doble && !spark.tocada ? <b style={dosToques}>2×</b> : null}
          </button>
        ))}

        {toques.map((t) => (
          <b
            key={t.id}
            className="chispa-toque"
            aria-hidden="true"
            style={{ left: `${t.x}%`, top: `${t.y}%`, color: t.bien ? 'rgb(var(--theme-done-soft))' : 'var(--mg-bad)' }}
            onAnimationEnd={(e) => {
              if (e.animationName === 'sagaToqueSube') setToques((previos) => previos.filter((o) => o.id !== t.id))
            }}
          >
            {t.bien ? '+1' : echoPenaltyS ? `−${echoPenaltyS} s` : '✖'}
          </b>
        ))}

        {veloPresencia.montada ? (
          <div
            style={{
              ...overlay,
              opacity: veloPresencia.estado === 'abierta' ? 1 : 0,
              transition: `opacity ${veloPresencia.estado === 'saliendo' ? RITMO_SALE : RITMO_ENTRA}`,
              pointerEvents: veloPresencia.estado === 'saliendo' ? 'none' : undefined,
            }}
            onTransitionEnd={veloPresencia.alTerminar}
          >
            {faseVelo === 'won' ? (
              <>
                <strong style={overlayTitle}>{tx.recuperada}</strong>
                <p style={overlayText}>
                  {tx.aciertosAntes}
                  <strong>{hits}</strong>
                  {tx.aciertosDespues(hits + misses)}
                </p>
                <p style={overlayText}>
                  {misses > 0 ? tx.fallosReloj(misses, misses * echoPenaltyS) : tx.sinFallos}
                </p>
                <p style={overlayGoal}>
                  {tx.tiempo((Math.max(0, timeLimitS * 1000 - remainingMs - restadoMsRef.current) / 1000).toFixed(1))}
                </p>
                <div style={resumo}>
                  <div style={resumoFila}>
                    <span>{tx.filaCazadas}</span>
                    <b>
                      {hits}/{targetHits}
                    </b>
                  </div>
                  <div style={resumoFila}>
                    <span>{tx.filaFalsas}</span>
                    <b
                      style={{
                        color: misses > 0 ? 'var(--mg-warn)' : 'rgb(var(--theme-done-soft))',
                      }}
                    >
                      {misses}
                    </b>
                  </div>
                </div>

                <button
                  type="button"
                  style={{ ...primaryButton, ...(podeContinuar ? null : { opacity: 0.55 }) }}
                  onClick={victoria.continuar}
                  disabled={submitting || victoria.estado === 'enviando' || !podeContinuar}
                >
                  {submitting || victoria.estado === 'enviando'
                    ? tx.guardando
                    : !podeContinuar
                      ? tx.leeElResultado
                      : victoria.estado === 'rechazada'
                        ? tx.reintentar
                        : tx.continuar}
                </button>
              </>
            ) : (
              <>
                <strong style={overlayTitle}>{tx.tiempoAgotado}</strong>
                <p style={overlayText}>{tx.llegaste(hitsVelo, targetHits)}</p>
                <button type="button" style={primaryButton} onClick={start}>
                  {tx.reintentar}
                </button>
              </>
            )}
          </div>
        ) : null}
      </div>

      <p style={helper}>{helperText}</p>
    </div>
  )
}

// ─── Estilos ──────────────────────────────────────────────────────────────────

const STYLES = `
@keyframes sagaRadarSweep {
  to { transform: rotate(360deg); }
}

@keyframes sagaSparkIn {
  from { transform: translate(-50%, -50%) scale(.4); opacity: 0; }
  to { transform: translate(-50%, -50%) scale(1); opacity: 1; }
}

/* Sólo opacidad: también vale con «reducir movimiento». */
@keyframes sagaSparkOut {
  to { opacity: 0; }
}

@keyframes sagaToqueSube {
  from { transform: translate(-50%, -50%) scale(.7); opacity: 1; }
  60% { opacity: 1; }
  to { transform: translate(-50%, -140%) scale(1.1); opacity: 0; }
}
@keyframes sagaToqueAro {
  from { transform: scale(.5); opacity: .9; }
  to { transform: scale(1.5); opacity: 0; }
}
.chispa-toque, .chispa-demo.suma { position: absolute; font-size: 20px; font-weight: 800; white-space: nowrap; pointer-events: none; text-shadow: 0 1px 3px color-mix(in srgb, black 60%, transparent); }
.chispa-toque { animation: sagaToqueSube .7s ease-out both; }
.chispa-toque::before { content: ''; position: absolute; left: 50%; top: 50%; width: 72px; height: 72px; margin: -36px; border-radius: 50%; border: 4px solid currentColor; animation: sagaToqueAro .35s ease-out both; }

@keyframes sagaDemoBuena {
  0% { transform: translate(-50%, -50%) scale(.4); opacity: 0; }
  12%, 44% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
  50% { transform: translate(-50%, -50%) scale(.86); opacity: 1; }
  60%, 100% { transform: translate(-50%, -50%) scale(1.35); opacity: 0; }
}
@keyframes sagaDemoDedo {
  0%, 28% { transform: translate(-50%, -50%) scale(1.8); opacity: 0; }
  46% { transform: translate(-50%, -50%) scale(1); opacity: .9; }
  58%, 100% { transform: translate(-50%, -50%) scale(.9); opacity: 0; }
}
@keyframes sagaDemoSuma {
  0%, 50% { transform: translate(-50%, -50%); opacity: 0; }
  58% { opacity: 1; }
  90%, 100% { transform: translate(-50%, -150%); opacity: 0; }
}
@keyframes sagaDemoFalsa {
  0%, 30% { transform: translate(-50%, -50%) scale(.4); opacity: 0; }
  42%, 84% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
  96%, 100% { transform: translate(-50%, -50%) scale(1); opacity: 0; }
}
.chispa-demo.buena { animation: sagaDemoBuena 2.8s ease-out infinite !important; }
.chispa-demo.falsa { animation: sagaDemoFalsa 2.8s ease-out infinite !important; }
.chispa-demo.suma { color: rgb(var(--theme-done-soft)); opacity: 0; animation: sagaDemoSuma 2.8s ease-out infinite; }
.chispa-demo.dedo { position: absolute; width: 34px; height: 34px; border-radius: 50%; background: color-mix(in srgb, white 45%, transparent); border: 2px solid white; opacity: 0; animation: sagaDemoDedo 2.8s ease-out infinite; }

/* Quien tenga activado "reducir movimiento" no necesita el barrido girando
   delante de los ojos para jugar. */
@media (prefers-reduced-motion: reduce) {
  @keyframes sagaRadarSweep { to { transform: rotate(0deg); } }
  @keyframes sagaSparkIn { from { opacity: 0; } to { opacity: 1; } }
  @keyframes sagaToqueSube { from { transform: translate(-50%, -50%); opacity: 1; } to { transform: translate(-50%, -50%); opacity: 0; } }
  .chispa-toque::before { animation: none; opacity: 0; }
  .chispa-demo { animation: none !important; }
}
`

const wrapper: CSSProperties = {
  display: 'grid',
  gap: 10,
}

const hud: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(3, 1fr)',
  gap: 8,
}

const hudBlock: CSSProperties = {
  display: 'grid',
  gap: 2,
  textAlign: 'center',
}

const hudLabel: CSSProperties = {
  fontSize: 12,
  fontWeight: 900,
  letterSpacing: '.06em',
  color: 'var(--mg-text-2)',
}

const hudValue: CSSProperties = {
  fontSize: 20,
  fontWeight: 950,
  color: 'var(--mg-text)',
  fontVariantNumeric: 'tabular-nums',
}

const hudTotal: CSSProperties = {
  fontSize: 13,
  fontWeight: 800,
  // 7/11: en Día el barniz es blanco; el total va en el gris del texto (Pizarra sigue con su azul de siempre).
  color: 'var(--mg-text-2)',
}

const progressTrack: CSSProperties = {
  height: 6,
  borderRadius: 'var(--theme-radius-pill)',
  background: 'rgba(var(--theme-line), .18)',
  overflow: 'hidden',
}

const progressFill: CSSProperties = {
  height: '100%',
  background: 'linear-gradient(90deg,rgb(var(--theme-ok-soft)),rgb(var(--theme-done-soft)))',
  // 11/11: `transform`, no `width` (no recalcula la maquetación en cada acierto).
  transformOrigin: 'left',
  transition: 'transform .18s ease-out',
}

/**
 * El radar, sus anillos y el barrido NO siguen al tema, a propósito: son un
 * radar, tienen que leerse como un radar en cualquier tema. Es información
 * (la forma del propio juego), no decoración, igual que la bola de tiltMaze
 * o los alfileres del mapa en mobile-themes.css.
 */
const radar: CSSProperties = {
  position: 'relative',
  width: '100%',
  aspectRatio: '1 / 1',
  maxHeight: '44vh',
  maxWidth: '44vh',
  margin: '0 auto',
  // 31/10: tarjeta de pizarra (D1) en vez del gran radar oscuro redondo que desentonaba (auditoría de juegos).
  borderRadius: 'var(--saga-radio-hoja, 22px)',
  overflow: 'hidden',
  border: '1px solid var(--saga-pizarra-borde, rgba(var(--a-texto-rgb, 255, 255, 255), .14))',
  background: 'var(--saga-pizarra-tarjeta, rgba(var(--a-texto-rgb, 255, 255, 255), .06))',
  touchAction: 'manipulation',
  // 4/12: el destello de acierto/fallo cambia el box-shadow en seco: transicionarlo repintaba el radar entero 120 ms por toque.
}

function ring(scale: number): CSSProperties {
  return {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: `${scale * 100}%`,
    height: `${scale * 100}%`,
    transform: 'translate(-50%, -50%)',
    borderRadius: '50%',
    border: '1px solid var(--saga-pizarra-raya, rgba(var(--a-texto-rgb, 255, 255, 255), .12))',
    pointerEvents: 'none',
  }
}

const crosshairH: CSSProperties = {
  position: 'absolute',
  top: '50%',
  left: 0,
  right: 0,
  height: 1,
  background: 'rgba(var(--theme-info), .15)',
  pointerEvents: 'none',
}

const crosshairV: CSSProperties = {
  position: 'absolute',
  left: '50%',
  top: 0,
  bottom: 0,
  width: 1,
  background: 'rgba(var(--theme-info), .15)',
  pointerEvents: 'none',
}

const sweep: CSSProperties = {
  position: 'absolute',
  inset: 0,
  borderRadius: '50%',
  background:
    'conic-gradient(from 0deg, rgba(var(--theme-info), 0) 0deg, rgba(var(--theme-info), .22) 40deg, rgba(var(--theme-info), 0) 80deg)',
  animation: 'sagaRadarSweep 2.4s linear infinite',
  pointerEvents: 'none',
}

// El blip que se toca tampoco sigue al tema: es un punto en el radar, redondo
// en cualquier tema por la misma razón que el radar de arriba.
const sparkButton: CSSProperties = {
  position: 'absolute',
  transform: 'translate(-50%, -50%)',
  width: SPARK_SIZE,
  height: SPARK_SIZE,
  borderRadius: '50%',
  border: 'none',
  padding: 0,
  background: 'none',
  display: 'grid',
  placeItems: 'center',
  fontSize: 22,
  // El dibujo va sobre el color de la chispa, no sobre el fondo del tema: en Día salía oscuro sobre oscuro.
  color: 'white',
  cursor: 'pointer',
  animation: 'sagaSparkIn .16s ease-out',
  touchAction: 'manipulation',
}

/** El dibujo llena el botón; la mina asoma un poco con sus pinchos. */
const dibujo: CSSProperties = { width: '116%', height: '116%', margin: '-8%', objectFit: 'contain', pointerEvents: 'none', gridArea: '1 / 1' }
const dosToques: CSSProperties = { gridArea: '1 / 1', position: 'relative', textShadow: '0 1px 4px color-mix(in srgb, black 80%, transparent)' }

const overlay: CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'grid',
  alignContent: 'center',
  justifyItems: 'center',
  gap: 8,
  padding: 22,
  textAlign: 'center',
  // 15/11: en Día --theme-ink-deep es el marrón de la sombra: a .62 sobre el tablero claro quedaba barro y el texto
  // (oscuro) ilegible. El velo sale del propio tablero del tema, así que en los tres temas el texto va sobre su fondo.
  background: 'color-mix(in srgb, var(--mg-board) 86%, transparent)',
}

const overlayTitle: CSSProperties = {
  fontSize: 19,
  fontWeight: 950,
  color: 'var(--mg-text)',
}

const overlayText: CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: 1.4,
  color: 'var(--mg-text-2)',
  maxWidth: 280,
}

const reglas: CSSProperties = {
  margin: 0,
  fontSize: 16,
  lineHeight: 1.4,
  color: 'var(--mg-text)',
}

const overlayGoal: CSSProperties = {
  margin: 0,
  fontSize: 12,
  fontWeight: 900,
  letterSpacing: '.06em',
  color: 'var(--mg-info)',
}

/** Resumen de la partida: lo que se cazo, lo que se fallo y lo que cuesta. */
const resumo: CSSProperties = {
  width: '100%',
  display: 'grid',
  gap: 6,
  margin: '4px 0 12px',
  padding: '10px 12px',
  borderRadius: 'var(--theme-radius-card, 16px)',
  border: '1px solid rgba(var(--a-texto-rgb, 255, 255, 255), .14)',
  background:
    'linear-gradient(180deg, rgba(var(--a-texto-rgb, 255, 255, 255), .10), rgba(var(--a-texto-rgb, 255, 255, 255), .04))',
}

const resumoFila: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  fontSize: 12.5,
  color: 'rgba(var(--a-texto-rgb, 226, 232, 240), .82)',
}

const primaryButton: CSSProperties = {
  marginTop: 6,
  minHeight: 48,
  padding: '0 26px',
  borderRadius: 'var(--saga-radio-control)',
  border: 'none',
  // 30/10 (D1): un solo azul de acción en todos los juegos (el verde queda para «superado»).
  background: 'var(--theme-primary)',
  color: 'var(--mg-on-primary)',
  fontSize: 15,
  fontWeight: 950,
  cursor: 'pointer',
}

const helper: CSSProperties = {
  margin: 0,
  fontSize: 12,
  lineHeight: 1.35,
  color: 'rgb(var(--theme-line))',
  textAlign: 'center',
}
