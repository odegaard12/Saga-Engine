import { useEffect, useMemo, useRef, useState } from 'react'
import type { PlayerStage } from '../../../../types/player'
import type { ResolvedSignalHuntMinigame } from '../../core/resolver'
import { haptics, sounds } from '../../../utils/haptics'
import { useI18n } from '../../../../i18n/useI18n'
import { useTextos } from '../../core/useTextos'
import { registrarEvidencia } from '../../../avance/evidencia'
import { partidasGuardadas } from '../../core/partidasGuardadas'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import { sigueDentro } from '../../../gps/decisiones'
import contador from '../../objetos3d/contador_vacio.webp'

interface Props {
  resolved: ResolvedSignalHuntMinigame
  stage: PlayerStage
  helperText: string
  submitting: boolean
  onWin: (penaltyMs?: number) => Promise<void | boolean>
  /** Posición que ya conoce la app (GPS real o modo debug). */
  appPosition?: { lat: number; lon: number } | null
  /** Precisión (m) de `appPosition`. */
  appAccuracy?: number | null
}

type GpsState = 'idle' | 'requesting' | 'tracking' | 'denied' | 'unsupported' | 'missing_source'

type LatLon = { lat: number; lon: number }

const DEFAULT_MAX_ATTEMPTS = 3
const DEFAULT_PENALTY_MS = 30000

/**
 * Los intentos y la penalización de cada nodo, fuera del componente (como
 * `nodeClock`). Revisión 19/10: cerrar y reabrir la hoja desmontaba el juego y
 * devolvía los intentos y la penalización a cero: tras dos fallos bastaba con
 * cerrar y abrir para no pagar nunca. Se borra al acertar.
 */
interface PartidaGuardada {
  attempts: number
  penalty: number
  respuestas: number[]
  /** 5/11: por qué pregunta va (varias por nodo) y las respuestas dadas a cada una. */
  pregunta?: number
  porPregunta?: number[][]
  /** 6/12: preguntas que ya dieron su pista: sin guardarlo, cerrar y abrir la hoja la daba otra vez (búsqueda binaria). */
  pistas?: number[]
}
type Pregunta = { question: string; hint_image_data_url: string; answer_hashes: string[]; salt: string }
const partidas = partidasGuardadas<PartidaGuardada>('cuenta_senales')

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value)
  }
  return null
}

function haversineMeters(a: LatLon, b: LatLon): number {
  const earthRadius = 6371000
  const toRad = (value: number) => (value * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return earthRadius * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

function formatMeters(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace('.', ',')} km`
  return `${Math.round(value)} m`
}

function getStageCoordinate(stage: PlayerStage): LatLon | null {
  const raw = stage as unknown as Record<string, unknown>
  const location = raw.location as Record<string, unknown> | undefined
  const candidates = [
    { lat: raw.lat, lon: raw.lon },
    { lat: raw.latitude, lon: raw.longitude },
    { lat: location?.lat, lon: location?.lon },
  ]

  for (const item of candidates) {
    const lat = toNumber(item.lat)
    const lon = toNumber(item.lon)
    if (lat !== null && lon !== null) return { lat, lon }
  }

  return null
}

/**
 * sha256(salt + ':' + respuesta), la MISMA función del servidor
 * (hash_cuenta_senales_answer en minigames.py). Web Crypto (SubtleCrypto)
 * funciona sin red: es la razón por la que se pudo elegir hashear en el
 * cliente para un juego que tiene que jugarse offline -no hay ningún
 * endpoint que valide la respuesta en el servidor, igual que NINGÚN otro
 * minijuego de SAGA revalida su partida server-side (ver MINIGAME_OK_CODE):
 * el servidor solo acepta el aviso de "completado". El hash no es una
 * defensa fuerte -un entero pequeño se fuerza en milisegundos-, solo evita
 * que la respuesta se lea a ojo en DevTools o en el payload de red.
 */
async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

const STYLES = `
/* 22/11: en la piel de los demás juegos: cabecera con título y chip, la cifra en un campo, teclado de piezas con
   relieve y una sola acción azul. Rojo sólo para el error (antes «Borrar» iba en rojo). */
.csn-root {
  width: 100%;
  margin-top: 4px;
  color: var(--mg-text);
}
.csn-card {
  position: relative;
  display: grid;
  gap: 12px;
  padding: 0;
}
.csn-cabecera {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.csn-cabecera h2 {
  margin: 0;
  font-size: clamp(20px, 6vw, 24px);
  font-weight: 800;
  line-height: 1.1;
}
.csn-chip {
  border-radius: var(--theme-radius-pill);
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 800;
  white-space: nowrap;
  background: var(--saga-pizarra-tarjeta);
  border: 1px solid var(--saga-pizarra-raya);
}
.csn-pregunta {
  display: grid;
  gap: 4px;
  padding: 12px 14px;
  border-radius: 16px;
  background: var(--saga-pizarra-tarjeta);
  border: 1px solid var(--saga-pizarra-raya);
}
.csn-paso {
  font-size: 12px;
  font-weight: 800;
  letter-spacing: .08em;
  text-transform: uppercase;
  color: var(--mg-info);
}
.csn-question {
  font-size: 18px;
  font-weight: 800;
  line-height: 1.3;
  text-wrap: pretty;
}
.csn-hint {
  width: 100%;
  max-height: 180px;
  object-fit: cover;
  border-radius: 14px;
}
.csn-display {
  position: relative;
  height: clamp(76px, 15vh, 124px);
  aspect-ratio: 618 / 292;
  margin: 0 auto;
}
.csn-display img {
  display: block;
  width: 100%;
  height: 100%;
}
/* Las tres ventanillas del contador, en su sitio de la imagen. El papel es siempre blanco: la tinta no cambia de tema. */
.csn-rueda {
  position: absolute;
  top: 27%;
  width: 25%;
  height: 50%;
  display: grid;
  place-items: center;
  overflow: hidden;
  --csn-tinta: #0b1424;
  color: var(--csn-tinta);
  font-size: clamp(34px, 6.6vh, 54px);
  font-weight: 900;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.csn-rueda:nth-of-type(1) { left: 9.5%; }
.csn-rueda:nth-of-type(2) { left: 37.2%; }
.csn-rueda:nth-of-type(3) { left: 64.8%; }
.csn-rueda b { display: block; line-height: 1; animation: csn-gira .22s cubic-bezier(.2, .8, .3, 1) both; }
@keyframes csn-gira {
  from { transform: translateY(-90%); opacity: .2; }
}
/* Lo que oye el lector de pantalla: el número entero, no cifra a cifra. */
.csn-dicho { position: absolute; inset: 0; opacity: 0; pointer-events: none; }
.csn-display[data-estado='wrong'] {
  animation: csn-temblor .4s ease-out;
}
@keyframes csn-temblor {
  25% { transform: translateX(-6px); }
  50% { transform: translateX(5px); }
  75% { transform: translateX(-3px); }
}
.csn-pad {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.csn-key {
  min-height: 56px;
  border: 1px solid var(--saga-pizarra-raya);
  border-radius: 14px;
  background: var(--saga-pizarra-tarjeta);
  color: var(--mg-text);
  font: inherit;
  font-size: 24px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  box-shadow: var(--saga-sombra-1), inset 0 -2px 0 rgba(var(--theme-ink-deep, 0, 0, 0), .12);
}
.csn-key:active {
  box-shadow: none;
  background: color-mix(in srgb, var(--mg-text) 14%, var(--mg-board));
}
.csn-key.csn-clear {
  display: grid;
  place-items: center;
  color: var(--mg-text-2);
  background: transparent;
  box-shadow: none;
}
.csn-key.csn-clear svg {
  width: 26px;
  height: 26px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.csn-btn {
  width: 100%;
  min-height: 52px;
  border: none;
  border-radius: 14px;
  background: var(--theme-primary);
  color: var(--mg-on-primary);
  font: inherit;
  font-size: 16px;
  font-weight: 800;
  cursor: pointer;
}
.csn-btn:disabled {
  background: color-mix(in srgb, var(--theme-text) 10%, var(--theme-card));
  color: var(--mg-text-2);
  border: 1px solid color-mix(in srgb, var(--theme-text) 22%, transparent);
  cursor: default;
}
.csn-status {
  font-size: 13px;
  font-weight: 700;
  color: var(--mg-text-2);
  line-height: 1.4;
  text-align: center;
}
.csn-status.csn-wrong,
.csn-status.csn-penalty {
  border-radius: 12px;
  padding: 8px 12px;
  font-size: 14px;
  font-weight: 800;
}
.csn-status.csn-wrong {
  color: var(--mg-bad);
  background: color-mix(in srgb, var(--mg-bad) 16%, transparent);
}
.csn-status.csn-penalty {
  color: var(--mg-warn);
  background: color-mix(in srgb, var(--mg-warn) 14%, transparent);
}
.csn-pena {
  color: var(--mg-warn);
}
@media (prefers-reduced-motion: reduce) {
  .csn-display, .csn-rueda b { animation: none !important; }
}
`

export function CuentaSenalesRuntimeScreen({
  resolved,
  stage,
  submitting,
  onWin,
  appPosition = null,
  appAccuracy = null,
}: Props) {
  const { t } = useI18n()
  const tx = useTextos().cuentaSenales
  const cfg = resolved.config as unknown as Record<string, unknown>

  // 5/11: 1-3 preguntas seguidas (`preguntas` del servidor); un paquete viejo trae sólo la de siempre.
  const preguntas = useMemo<Pregunta[]>(() => {
    const lista = Array.isArray(cfg.preguntas) ? (cfg.preguntas as Record<string, unknown>[]) : []
    const limpias = lista
      .filter((q) => q && Array.isArray(q.answer_hashes))
      .map((q) => ({
        question: String(q.question || ''),
        hint_image_data_url: typeof q.hint_image_data_url === 'string' ? q.hint_image_data_url : '',
        answer_hashes: (q.answer_hashes as unknown[]).map(String),
        salt: String(q.salt || ''),
      }))
    if (limpias.length) return limpias
    return [
      {
        question: String(cfg.question || ''),
        hint_image_data_url: typeof cfg.hint_image_data_url === 'string' ? cfg.hint_image_data_url : '',
        answer_hashes: Array.isArray(cfg.answer_hashes) ? (cfg.answer_hashes as unknown[]).map(String) : [],
        salt: String(cfg.salt || ''),
      },
    ]
  }, [cfg.preguntas, cfg.question, cfg.hint_image_data_url, cfg.answer_hashes, cfg.salt])
  const [preguntaIdx, setPreguntaIdx] = useState(() =>
    Math.min(partidas.get(String(stage.id ?? ''))?.pregunta ?? 0, preguntas.length - 1)
  )
  const actual = preguntas[Math.min(preguntaIdx, preguntas.length - 1)]
  const question = actual.question || tx.preguntaPorDefecto
  const hintImage = actual.hint_image_data_url
  const answerHashes = actual.answer_hashes
  const salt = actual.salt
  const maxAttempts = Number(cfg.max_attempts) > 0 ? Number(cfg.max_attempts) : DEFAULT_MAX_ATTEMPTS
  const penaltyMs = Number(cfg.penalty_ms) >= 0 ? Number(cfg.penalty_ms) : DEFAULT_PENALTY_MS

  // --- Proximidad GPS: la pregunta solo tiene sentido en el punto real. ---
  const source = useMemo(() => getStageCoordinate(stage), [stage])
  const hasSource = source !== null
  const stageRadius = toNumber((stage as unknown as Record<string, unknown>).radius)
  const radius = Math.max(5, Number(stageRadius ?? 50) || 50)
  // 27/11: va dentro de `entry`, como en el punto de control (CheckpointRuntimeScreen); en la raíz no está nunca.
  const entrada = stage as unknown as { entry?: Record<string, unknown>; require_proximity?: unknown }
  const requireProximity = entrada.entry?.require_proximity !== false && entrada.require_proximity !== false

  const [gpsState, setGpsState] = useState<GpsState>(hasSource ? 'idle' : 'missing_source')
  const [ownPosition, setOwnPosition] = useState<LatLon | null>(null)
  const position = appPosition || ownPosition
  const watchIdRef = useRef<number | null>(null)

  const distance = useMemo(() => {
    if (!source || !position) return null
    return haversineMeters(position, source)
  }, [position, source])

  useEffect(() => {
    if (!hasSource || !requireProximity) return
    if (appPosition) {
      setGpsState('tracking')
      return
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsState('unsupported')
      return
    }
    setGpsState('requesting')
    watchIdRef.current = navigator.geolocation.watchPosition(
      (reading) => {
        setOwnPosition({ lat: reading.coords.latitude, lon: reading.coords.longitude })
        setGpsState('tracking')
      },
      // Revisión 19/10: cualquier error (también el `timeout` de 12 s o la
      // posición no disponible un momento) se daba por permiso denegado, y
      // eso abre la pregunta lejos del punto. Sólo el código 1 es denegado;
      // con los demás se sigue esperando posición.
      (error) => setGpsState(error.code === 1 ? 'denied' : 'requesting'),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 }
    )
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current)
        watchIdRef.current = null
      }
    }
  }, [hasSource, requireProximity, appPosition])

  // 27/11: con el margen de la precisión, como el mapa al abrir el nodo: con ±35 m la hoja se quedaba en «Acércate».
  const inRange = distance !== null && sigueDentro(distance, radius, appPosition ? appAccuracy : null, true)
  /**
   * 22/11: una vez en el punto, la pregunta se queda. En el borde del radio el GPS baila unos metros y la pantalla
   * saltaba de la pregunta a «Acércate» y vuelta con el dedo en el teclado.
   */
  const [llegado, setLlegado] = useState(false)
  useEffect(() => {
    if (inRange) setLlegado(true)
  }, [inRange])
  const gpsBroken = gpsState === 'denied' || gpsState === 'unsupported'
  const atNode = !requireProximity || !hasSource || inRange || llegado || gpsBroken

  // --- Teclado numérico + intentos + penalización (nunca bloquea). ---
  const [digits, setDigits] = useState('')
  const claveNodo = String(stage.id ?? '')
  const [guardada] = useState(() => partidas.get(claveNodo))
  const [attempts, setAttempts] = useState(guardada?.attempts ?? 0)
  const [penaltyAccumMs, setPenaltyAccumMs] = useState(guardada?.penalty ?? 0)
  const [checking, setChecking] = useState(false)
  const [statusKind, setStatusKind] = useState<'idle' | 'wrong' | 'penalty' | 'bien'>('idle')
  /** 4/11: al agotar los intentos, si se quedó corto o se pasó (sin decir la cifra). */
  const [pista, setPista] = useState<'corto' | 'largo' | null>(null)
  /**
   * 15/11: la pista «te quedas corto / te pasas» sólo sale UNA vez por pregunta (la primera tanda de intentos agotada).
   * Antes salía en cada tanda y, con 0-999 posibles, era una búsqueda binaria: 10 tandas y se adivinaba sin contar nada
   * (en el nivel 1, con 5 intentos por tanda, muy barato). Una vez sigue ayudando a quien se equivocó contando.
   */
  const pistaUsadaRef = useRef<Set<number>>(new Set(guardada?.pistas ?? []))
  const wonRef = useRef(false)
  const [ganado, setGanado] = useState(false)
  /** Cada respuesta tecleada, en orden: es la evidencia que revisa el servidor. */
  const respuestasRef = useRef<number[]>(guardada?.respuestas ?? [])
  const porPreguntaRef = useRef<number[][]>(guardada?.porPregunta ?? [])
  const guardar = (cambios: Partial<PartidaGuardada>) =>
    partidas.set(claveNodo, {
      attempts,
      penalty: penaltyAccumMs,
      respuestas: [...respuestasRef.current],
      pregunta: preguntaIdx,
      porPregunta: porPreguntaRef.current.map((l) => [...l]),
      pistas: [...pistaUsadaRef.current],
      ...cambios,
    })

  // Revisión 19/10: hay reto (y salir cuenta) sólo con la pregunta delante.
  useSinRetoEnPantalla(!atNode || ganado)

  function pressDigit(digit: string) {
    // Acertada ya (esperando al servidor): el teclado no cambia la cifra que se ve.
    if (submitting || checking || wonRef.current) return
    setStatusKind('idle')
    setDigits((prev) => (prev.length >= 3 ? prev : prev + digit))
  }

  function clearDigits() {
    if (submitting || checking || wonRef.current) return
    setDigits('')
    setStatusKind('idle')
  }

  /** ¿La respuesta buena es mayor que `dicho`? Se busca con los mismos hashes (de 0 a 999), sólo tras agotar intentos. */
  async function direccion(dicho: number): Promise<'corto' | 'largo' | null> {
    for (let n = 0; n <= 999; n += 1) {
      if (answerHashes.includes(await sha256Hex(`${salt}:${n}`))) return n > dicho ? 'corto' : 'largo'
    }
    return null
  }

  async function submitAnswer() {
    if (wonRef.current || submitting || checking || digits === '' || answerHashes.length === 0) return
    setChecking(true)
    setPista(null)
    try {
      // 27/11: «07» es 7 (el servidor guarda el hash de `str(int)`): con el cero delante contaba como fallo.
      const candidate = await sha256Hex(`${salt}:${String(Number(digits))}`)
      const correct = answerHashes.includes(candidate)

      respuestasRef.current.push(Number(digits))
      porPreguntaRef.current[preguntaIdx] = [...(porPreguntaRef.current[preguntaIdx] ?? []), Number(digits)]

      if (correct && preguntaIdx < preguntas.length - 1) {
        // Buena, y quedan preguntas: la siguiente, con los intentos de nuevo a cero (la penalización se queda).
        haptics.signalLock()
        setPreguntaIdx(preguntaIdx + 1)
        setAttempts(0)
        setDigits('')
        setStatusKind('bien')
        guardar({ attempts: 0, pregunta: preguntaIdx + 1 })
        return
      }

      if (correct) {
        wonRef.current = true
        setGanado(true)
        partidas.delete(claveNodo)
        registrarEvidencia(stage.id ?? '', {
          game: 'cuenta_senales',
          answers: respuestasRef.current,
          fallos: respuestasRef.current.length - preguntas.length,
          ...(preguntas.length > 1 ? { respuestas_por_pregunta: porPreguntaRef.current } : {}),
        })
        haptics.signalLock()
        sounds.signalLock()
        // El nodo no se aceptó (o falló el aviso): el teclado tiene que volver a servir, como en el punto de control.
        let aceptado: void | boolean = false
        try {
          aceptado = await onWin(penaltyAccumMs)
        } finally {
          if (aceptado === false) {
            wonRef.current = false
            setGanado(false)
            // La respuesta buena se reintenta: que no cuente dos veces como fallo en la evidencia.
            respuestasRef.current.pop()
            porPreguntaRef.current[preguntaIdx]?.pop()
          }
        }
        return
      }

      const nextAttempts = attempts + 1
      haptics.error()
      setDigits('')

      if (nextAttempts >= maxAttempts) {
        // 3 fallos: no se revela nada, se suma la penalización y se deja
        // reintentar sin límite -nunca se bloquea el progreso-.
        setAttempts(0)
        setPenaltyAccumMs(penaltyAccumMs + penaltyMs)
        setStatusKind('penalty')
        if (!pistaUsadaRef.current.has(preguntaIdx)) {
          pistaUsadaRef.current.add(preguntaIdx)
          void direccion(Number(digits)).then(setPista)
        }
      } else {
        setAttempts(nextAttempts)
        setStatusKind('wrong')
      }
      guardar({
        attempts: nextAttempts >= maxAttempts ? 0 : nextAttempts,
        penalty: nextAttempts >= maxAttempts ? penaltyAccumMs + penaltyMs : penaltyAccumMs,
      })
    } finally {
      setChecking(false)
    }
  }

  const statusText = !atNode
    ? gpsState === 'requesting' || gpsState === 'idle'
      ? tx.buscandoGps
      : t('player.minigames.cuentaSenales.approach')
    : statusKind === 'penalty'
      ? `${t('player.minigames.cuentaSenales.penalty')
          .replace('{attempts}', String(maxAttempts))
          .replace('{seconds}', String(Math.round(penaltyMs / 1000)))}${
          pista === 'corto' ? ` ${tx.teQuedasCorto}` : pista === 'largo' ? ` ${tx.tePasas}` : ''
        }`
      : statusKind === 'wrong'
        ? t('player.minigames.cuentaSenales.wrong')
        : statusKind === 'bien'
          ? tx.bienSiguiente(preguntaIdx + 1, preguntas.length)
          : tx.miraAlrededor

  const attemptLabel = t('player.minigames.cuentaSenales.attempt')
    .replace('{current}', String(Math.min(attempts + 1, maxAttempts)))
    .replace('{total}', String(maxAttempts))

  return (
    <div className="csn-root">
      <style>{STYLES}</style>
      <div className="csn-card">
        <div className="csn-cabecera">
          <h2>{tx.titulo}</h2>
          {atNode ? <span className="csn-chip">{attemptLabel}</span> : null}
        </div>

        {!atNode ? (
          <>
            <div className="csn-pregunta">
              <div className="csn-question">{tx.acercate}</div>
            </div>
            <div className="csn-status">{tx.zona(formatMeters(distance), Math.round(radius))}</div>
          </>
        ) : (
          <>
            <div className="csn-pregunta">
              {preguntas.length > 1 ? (
                <div className="csn-paso">{tx.preguntaDe(preguntaIdx + 1, preguntas.length)}</div>
              ) : null}
              <div className="csn-question">{question}</div>
              {penaltyAccumMs > 0 ? (
                <div className="csn-status csn-pena">
                  {tx.penalizacionAcumulada(Math.round(penaltyAccumMs / 1000)).replace(/^\s*·\s*/, '')}
                </div>
              ) : null}
            </div>
            {hintImage ? <img className="csn-hint" src={hintImage} alt={tx.altPista} /> : null}
            <div
              className="csn-display"
              aria-live="polite"
              data-valor={digits}
              data-estado={statusKind}
              key={`${attempts}-${statusKind}`}
            >
              <img src={contador} alt="" draggable={false} />
              {digits.padStart(3, ' ').split('').map((cifra, i) => (
                <span key={i} className="csn-rueda" aria-hidden="true">
                  {cifra.trim() ? <b key={cifra}>{cifra}</b> : null}
                </span>
              ))}
              <i className="csn-dicho">{digits}</i>
            </div>
            <div className="csn-pad">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button key={digit} type="button" className="csn-key" onClick={() => pressDigit(digit)}>
                  {digit}
                </button>
              ))}
              <button type="button" className="csn-key csn-clear" onClick={clearDigits} aria-label={tx.borrar}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 5h11v14H9l-6-7z" />
                  <path d="M12.5 9.5l5 5M17.5 9.5l-5 5" />
                </svg>
              </button>
              <button key="0" type="button" className="csn-key" onClick={() => pressDigit('0')}>
                0
              </button>
              <span />
            </div>
            <button
              type="button"
              className="csn-btn"
              disabled={digits === '' || submitting || checking}
              onClick={() => void submitAnswer()}
            >
              {checking ? tx.comprobando : submitting ? tx.registrando : tx.responder}
            </button>
          </>
        )}

        <div
          className={`csn-status${statusKind === 'wrong' ? ' csn-wrong' : ''}${
            statusKind === 'penalty' ? ' csn-penalty' : ''
          }`}
        >
          {statusText}
        </div>
      </div>
    </div>
  )
}

export default CuentaSenalesRuntimeScreen
