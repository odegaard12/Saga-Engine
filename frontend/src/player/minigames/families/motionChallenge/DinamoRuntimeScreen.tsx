import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PlayerStage } from '../../../../types/player'
import type { ResolvedMotionChallengeMinigame } from '../../core/resolver'
import { useI18n } from '../../../../i18n/useI18n'
import { avisarPeticionDePermisoPropia } from '../../../utils/permissionPromptGuard'
import { registrarEvidencia } from '../../../avance/evidencia'
import { partidasGuardadas } from '../../core/partidasGuardadas'
import {
  crearLimitadorDeToques,
  ESPERA_SENSOR_MUDO_MS,
  marcarModoAlternativo,
  penalizacionDelModo,
  puedeUsarModoAlternativo,
  type EstadoDelSensor,
} from '../../core/modoAlternativo'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import { usePrefiereMenosMovimiento } from '../../../ui/movimiento'
import { IconoMano } from '../../../components/PlayerIcons'
import {
  baseCalibrada,
  enZona,
  fasesDinamo,
  intensidad,
  pasoDinamo,
  suavizar,
  type EstadoDinamo,
} from './dinamo'
import { Farol } from './Farol'

/**
 * Dinamo: el farol de manivela (01/01/2027). Agitas el móvil, la manivela gira a tu ritmo y el farol se va encendiendo.
 * En pantalla sólo hay una orden cada vez, en grande: «Más rápido», «Más despacio» o «¡Así!».
 * Las reglas no cambian: 3 s para tomar tu ritmo cómodo, cada fase pide uno (lento, rápido, lento) y la carga sólo sube
 * dentro de la zona; fuera baja despacio. Sin sensor (o sin permiso): tocar un botón al ritmo (+1 min).
 */

interface Props {
  resolved: ResolvedMotionChallengeMinigame
  stage: PlayerStage
  helperText: string
  submitting: boolean
  onWin: (penaltyMs?: number) => Promise<void | boolean>
  /** 4/11: el reloj del nodo arranca al empezar a jugar, no al abrir (las reglas no cuentan). */
  onComezar?: () => void
}

type Fase = 'reglas' | 'calibrando' | 'jugando' | 'hecho'

const CALIBRAR_MS = 3000
/** Al llenar una fase, el juego espera a que se lea la orden nueva (ni carga ni descarga). */
const CAMBIO_MS = 1100
/** Lo que aguanta una orden nueva antes de salir: en el borde de la zona las dos se pisaban varias veces por segundo. */
const ORDEN_MS = 200

type Orden = 'bien' | 'lento' | 'rapido'

const TX = {
  es: {
    titulo: 'Dinamo',
    reglas: 'Agita el móvil y enciende el farol.',
    empezar: 'Empezar',
    calibrando: 'Agita el móvil',
    lento: 'Más despacio',
    rapido: 'Más rápido',
    bien: '¡Así!',
    ahoraLento: '¡Bien! Ahora más despacio',
    ahoraRapido: '¡Bien! Ahora más rápido',
    hecho: '¡Farol encendido!',
    farol: (p: number) => `Farol encendido al ${p} %`,
    sinSensor: 'Este móvil no nota el movimiento. Puedes jugar tocando un botón.',
    jugarTactil: 'Jugar tocando (+1 min)',
    toca: 'Toca a ritmo',
    permiso: 'Hace falta permiso de movimiento para jugar.',
  },
  gl: {
    titulo: 'Dínamo',
    reglas: 'Axita o móbil e acende o farol.',
    empezar: 'Comezar',
    calibrando: 'Axita o móbil',
    lento: 'Máis amodo',
    rapido: 'Máis rápido',
    bien: 'Así!',
    ahoraLento: 'Ben! Agora máis amodo',
    ahoraRapido: 'Ben! Agora máis rápido',
    hecho: 'Farol aceso!',
    farol: (p: number) => `Farol aceso ao ${p} %`,
    sinSensor: 'Este móbil non nota o movemento. Podes xogar tocando un botón.',
    jugarTactil: 'Xogar tocando (+1 min)',
    toca: 'Toca a ritmo',
    permiso: 'Fai falta permiso de movemento para xogar.',
  },
}

type MotionEv = Event & {
  acceleration?: { x: number | null; y: number | null; z: number | null } | null
  accelerationIncludingGravity?: { x: number | null; y: number | null; z: number | null } | null
}

async function pedirPermiso(): Promise<boolean> {
  const ctor = (
    window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }
  ).DeviceMotionEvent
  if (typeof ctor?.requestPermission === 'function') {
    avisarPeticionDePermisoPropia()
    try {
      return (await ctor.requestPermission()) === 'granted'
    } catch {
      return false
    }
  }
  return 'DeviceMotionEvent' in window
}

/** 13/12: la victoria ya ganada y aún no aceptada por el servidor; reabrir la manda otra vez sin volver a jugar. */
const partidasDinamo = partidasGuardadas<{ penaltyMs: number }>('dinamo')

export function DinamoRuntimeScreen({ resolved, stage, onWin, submitting, onComezar }: Props) {
  const { locale } = useI18n()
  const tx = TX[(locale as keyof typeof TX) in TX ? (locale as keyof typeof TX) : 'es']
  const cfg = resolved.config as unknown as Record<string, unknown>
  const fases = useMemo(
    () => fasesDinamo(Number(cfg.dinamo_fases) || 3, Number(cfg.dinamo_ancho) || 0.5),
    [cfg.dinamo_fases, cfg.dinamo_ancho]
  )
  const segundosPorFase = Math.max(5, Math.min(90, Number(cfg.dinamo_segundos) || 12))
  const permiteTactil = cfg.allow_touch_fallback !== false

  const claveNodo = String(stage.id ?? '')
  const [guardada] = useState(() => partidasDinamo.get(claveNodo))
  const [fase, setFase] = useState<Fase>(guardada ? 'hecho' : 'reglas')
  const [sensor, setSensor] = useState<EstadoDelSensor>('sin_comprobar')
  const [tactil, setTactil] = useState(false)
  const [vista, setVista] = useState<{
    rel: number
    estado: EstadoDinamo
    orden: Orden
    cambiando: boolean
  }>({
    rel: 0,
    estado: { fase: guardada ? fases.length : 0, carga: 0, enZonaMs: 0 },
    orden: 'rapido',
    cambiando: false,
  })

  const medidaRef = useRef(0)
  const ultimaRef = useRef(0)
  const muestrasRef = useRef<number[]>([])
  const baseRef = useRef(1.2)
  const estadoRef = useRef<EstadoDinamo>({ fase: 0, carga: 0, enZonaMs: 0 })
  const inicioRef = useRef(0)
  const toqueRef = useRef(0)
  const pausaRef = useRef(0)
  const ordenRef = useRef<{ vista: Orden; otraDesde: number }>({ vista: 'rapido', otraDesde: 0 })
  const limitador = useMemo(() => crearLimitadorDeToques(), [])
  const ganadoRef = useRef(!!guardada)
  // 22/11: un doble toque en «Empezar» pedía el permiso dos veces y arrancaba la calibración dos veces.
  const empezandoRef = useRef(false)
  // Antes se leía una vez al cargar el módulo: cambiarlo con el juego abierto no se notaba.
  const reducido = usePrefiereMenosMovimiento()

  useSinRetoEnPantalla(fase !== 'calibrando' && fase !== 'jugando')

  // Lecturas del sensor: intensidad suavizada del meneo (sin gravedad).
  useEffect(() => {
    if (fase !== 'calibrando' && fase !== 'jugando') return undefined
    if (tactil) return undefined
    let previo = performance.now()
    const alMoverse = (e: Event) => {
      const ev = e as MotionEv
      const a = ev.acceleration
      let x: number
      if (a && a.x !== null && a.y !== null && a.z !== null) x = intensidad(a.x, a.y ?? 0, a.z ?? 0)
      else {
        const g = ev.accelerationIncludingGravity
        if (!g || g.x === null) return
        x = Math.abs(intensidad(g.x ?? 0, g.y ?? 0, g.z ?? 0) - 9.81)
      }
      const ahora = performance.now()
      medidaRef.current = suavizar(medidaRef.current, x, (ahora - previo) / 1000)
      previo = ahora
      ultimaRef.current = ahora
    }
    window.addEventListener('devicemotion', alMoverse)
    const mudo = window.setTimeout(() => {
      if (ultimaRef.current) return
      // Sin lecturas: de vuelta a las reglas, donde se ofrece jugar sin sensor.
      setSensor('mudo')
      setFase('reglas')
    }, ESPERA_SENSOR_MUDO_MS)
    return () => {
      window.removeEventListener('devicemotion', alMoverse)
      window.clearTimeout(mudo)
    }
  }, [fase, tactil])

  // El reloj del juego: 20 veces por segundo. La manivela la mueve el navegador (ver Farol).
  useEffect(() => {
    if (fase !== 'calibrando' && fase !== 'jugando') return undefined
    let previo = performance.now()
    const id = window.setInterval(() => {
      const ahora = performance.now()
      const dt = ahora - previo
      previo = ahora
      if (tactil && ahora - toqueRef.current > 900)
        medidaRef.current = suavizar(medidaRef.current, 0, dt / 1000, 0.8)
      const valor = medidaRef.current
      const rel = valor / Math.max(0.5, baseRef.current)
      if (fase === 'calibrando') {
        muestrasRef.current.push(valor)
        const progreso = Math.min(1, (ahora - inicioRef.current) / CALIBRAR_MS)
        setVista((v) => ({ ...v, rel }))
        if (progreso >= 1) {
          baseRef.current = baseCalibrada(
            muestrasRef.current.slice(Math.floor(muestrasRef.current.length / 3)),
            tactil ? 1.5 : 1.2
          )
          setFase('jugando')
        }
        return
      }
      if (ahora >= pausaRef.current) {
        const antes = estadoRef.current.fase
        estadoRef.current = pasoDinamo(estadoRef.current, rel, dt, fases, segundosPorFase)
        if (estadoRef.current.fase > antes) {
          pausaRef.current = ahora + CAMBIO_MS
          navigator.vibrate?.(30)
        }
      }
      const faseAhora = fases[Math.min(estadoRef.current.fase, fases.length - 1)]
      const toca: Orden = enZona(rel, faseAhora) ? 'bien' : rel > faseAhora.centro ? 'lento' : 'rapido'
      const o = ordenRef.current
      if (toca === o.vista) o.otraDesde = 0
      else if (!o.otraDesde) o.otraDesde = ahora
      else if (ahora - o.otraDesde >= ORDEN_MS) ordenRef.current = { vista: toca, otraDesde: 0 }
      setVista({ rel, estado: estadoRef.current, orden: ordenRef.current.vista, cambiando: ahora < pausaRef.current })
      if (estadoRef.current.fase >= fases.length && !ganadoRef.current) {
        ganadoRef.current = true
        setFase('hecho')
      }
    }, 50)
    return () => window.clearInterval(id)
  }, [fase, fases, segundosPorFase, tactil])

  useEffect(() => {
    if (fase !== 'hecho') return
    if (!guardada) navigator.vibrate?.([20, 40, 60])
    registrarEvidencia(String(stage.id ?? ''), {
      game: 'dinamo',
      fases: fases.length,
      en_zona_ms: Math.round(estadoRef.current.enZonaMs),
      base: Math.round(baseRef.current * 100) / 100,
    })
    if (tactil && !guardada)
      marcarModoAlternativo(stage.id, sensor === 'sin_comprobar' ? 'no_disponible' : sensor)
    // 15/11: sin penalización por fallo (0 s) a propósito: fuera de la zona verde la carga BAJA, así que el fallo ya cuesta
    // tiempo de juego. Sin sensor se queda en 60 s (no los 25 s de Faros/Pulso): tocar un botón es más fácil que agitar a ritmo.
    const penaltyMs = guardada?.penaltyMs ?? penalizacionDelModo(tactil)
    if (!guardada) partidasDinamo.set(claveNodo, { penaltyMs })
    void Promise.resolve(onWin(penaltyMs)).then(
      (ok) => {
        if (ok !== false) partidasDinamo.delete(claveNodo)
      },
      () => undefined
    )
  }, [fase]) // eslint-disable-line react-hooks/exhaustive-deps -- una sola vez al terminar

  const empezar = useCallback(async () => {
    if (empezandoRef.current) return
    if (!('DeviceMotionEvent' in window)) {
      setSensor('no_disponible')
      return
    }
    empezandoRef.current = true
    const ok = await pedirPermiso().finally(() => (empezandoRef.current = false))
    if (!ok) {
      setSensor('denegado')
      return
    }
    setSensor('disponible')
    onComezar?.()
    muestrasRef.current = []
    inicioRef.current = performance.now()
    setFase('calibrando')
  }, [onComezar])

  const empezarTactil = useCallback(() => {
    setTactil(true)
    onComezar?.()
    muestrasRef.current = []
    inicioRef.current = performance.now()
    setFase('calibrando')
  }, [onComezar])

  const pulsar = useCallback(() => {
    const ahora = performance.now()
    if (!limitador(ahora)) return
    if (toqueRef.current) {
      const ritmo = 1000 / Math.max(120, ahora - toqueRef.current)
      medidaRef.current = suavizar(medidaRef.current, ritmo, 0.25, 0.6)
    }
    toqueRef.current = ahora
  }, [limitador])

  const ofrecerTactil = puedeUsarModoAlternativo(sensor, permiteTactil)
  const actual = fases[Math.min(vista.estado.fase, fases.length - 1)]
  const hecho = fase === 'hecho'
  const luz = hecho ? 1 : Math.min(1, (vista.estado.fase + vista.estado.carga) / fases.length)
  const cambiando = fase === 'jugando' && vista.cambiando
  const bien = hecho || cambiando || (fase === 'jugando' && vista.orden === 'bien')
  const orden = hecho
    ? tx.hecho
    : fase === 'calibrando'
      ? tx.calibrando
      : cambiando
        ? actual.centro < 1 ? tx.ahoraLento : tx.ahoraRapido
        : tx[vista.orden]

  return (
    <div className="dinamo">
      <h2>{tx.titulo}</h2>
      <Farol
        luz={luz}
        ritmo={fase === 'reglas' ? 1.5 : hecho ? 0 : vista.rel}
        demo={fase === 'reglas'}
        celebra={hecho}
        quieto={reducido}
        texto={tx.farol(Math.round(luz * 100))}
      />
      {fase === 'reglas' ? (
        <div key="inicio" className="mg-entra">
          <p className="dn-orden">{tx.reglas}</p>
          {sensor === 'denegado' ? <p className="dn-aviso">{tx.permiso}</p> : null}
          {/* 22/11: con el permiso denegado ya sale su aviso; «no nota el movimiento» lo contradecía. */}
          {ofrecerTactil && sensor !== 'denegado' ? <p className="dn-aviso">{tx.sinSensor}</p> : null}
          <button
            type="button"
            className="dn-boton"
            onClick={ofrecerTactil ? empezarTactil : () => void empezar()}
            disabled={submitting}
          >
            {ofrecerTactil ? tx.jugarTactil : tx.empezar}
          </button>
        </div>
      ) : (
        <>
          <p key={orden} className={`dn-orden mg-entra${bien ? ' bien' : ''}`} aria-live="polite">
            {orden}
          </p>
          <div className="dn-barra" aria-hidden="true">
            <span style={{ transform: `scaleX(${luz})` }} />
          </div>
          {tactil && !hecho ? (
            <button type="button" className="dn-boton dn-tactil" onPointerDown={pulsar}>
              <IconoMano size={18} style={{ verticalAlign: '-4px', marginRight: 6 }} />
              {tx.toca}
            </button>
          ) : null}
        </>
      )}
    </div>
  )
}

export default DinamoRuntimeScreen
