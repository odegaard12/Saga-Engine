import { useEffect, useMemo, useRef, useState } from 'react'
import type { PlayerStage } from '../../../../types/player'
import type { ResolvedSignalHuntMinigame } from '../../core/resolver'
import { haptics, sounds } from '../../../utils/haptics'
import { useTextos } from '../../core/useTextos'
import { ObjetoDeJuego } from '../../core/ObjetoDeJuego'
import banderaHecha from '../../objetos3d/control.webp'
import bandera from '../../objetos3d/control_lejos.webp'
import mapa from '../../objetos3d/mapa.webp'
import { margenQueSePerdona, sigueDentro } from '../../../gps/decisiones'
import { haLlegadoAlMapaMudo, leerLlegada } from '../../../utils/mapaMudo'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import { duracionLegible, penalizacionDeRespaldo, textoDePenalizacion } from '../../../avance/decisiones'
import { marcarModoAlternativo } from '../../core/modoAlternativo'
import { registrarEvidencia } from '../../../avance/evidencia'

interface Props {
  resolved: ResolvedSignalHuntMinigame
  stage: PlayerStage
  helperText: string
  submitting: boolean
  /** `false` = el nodo no se aceptó: el botón tiene que volver a servir. */
  /** Con el GPS roto se llama con lo que cuesta (como el código de respaldo); con GPS, sin nada. */
  onWin: (penaltyMs?: number) => Promise<void | boolean>
  /** Posición que ya conoce la app (GPS real o modo debug). */
  appPosition?: { lat: number; lon: number } | null
  /** Precisión (m) de `appPosition`, para descontar el mismo margen que el mapa. */
  appAccuracy?: number | null
}

type GpsState = 'idle' | 'requesting' | 'tracking' | 'denied' | 'unsupported' | 'missing_source'

type LatLon = { lat: number; lon: number }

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
    { lat: raw.source_lat, lon: raw.source_lon },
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

const STYLES = `
.cp-root {
  width: 100%;
  margin-top: 8px;
  color: rgba(var(--a-texto-rgb, 255, 255, 255), .96);
}
.cp-card {
  position: relative;
  overflow: hidden;
  border-radius: 24px;
  padding: 18px 16px;
  background:
    radial-gradient(circle at 50% 0%, rgba(var(--a-texto-rgb, 255, 255, 255), .10), transparent 34%),
    linear-gradient(180deg, rgba(var(--a-texto-rgb, 255, 255, 255), .075), rgba(var(--a-texto-rgb, 255, 255, 255), .035));
  border: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), .12);
  box-shadow: inset 0 1px 0 rgba(var(--a-texto-rgb, 255, 255, 255), .13), 0 16px 42px rgba(var(--theme-ink-deep, 0, 0, 0), .16);
  /* 4/12: sin desenfoque de fondo; la hoja deja ver el mapa y el desenfoque se rehacía con cada cambio del mapa. */
  display: grid;
  gap: 14px;
  text-align: center;
}
.cp-overline {
  font-size: 12px;
  letter-spacing: .16em;
  text-transform: uppercase;
  color: rgba(var(--a-texto-rgb, 226, 238, 255), .8);
  font-weight: 800;
}
.cp-distance {
  font-size: 34px;
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1;
}
.cp-distance small {
  display: block;
  margin-top: 6px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0;
  color: rgba(var(--a-texto-rgb, 226, 238, 255), .78);
}
.cp-status {
  font-size: 13px;
  font-weight: 700;
  color: rgba(var(--a-texto-rgb, 226, 238, 255), .78);
  line-height: 1.4;
}
.cp-btn {
  width: 100%;
  min-height: 54px;
  border: none;
  border-radius: 18px;
  background: var(--theme-primary);
  color: var(--mg-on-primary);
  font-size: 16px;
  font-weight: 900;
  cursor: pointer;
  box-shadow: 0 10px 28px var(--mg-sombra);
}
.cp-btn:disabled {
  background: rgba(var(--a-texto-rgb, 255, 255, 255), .10);
  color: rgba(var(--a-texto-rgb, 255, 255, 255), .45);
  box-shadow: none;
  cursor: default;
}
.cp-fallback {
  font-size: 12px;
  color: rgba(var(--a-texto-rgb, 226, 238, 255), .8);
  font-weight: 600;
}
`

export function CheckpointRuntimeScreen({
  resolved,
  stage,
  submitting,
  onWin,
  appPosition = null,
  appAccuracy = null,
}: Props) {
  const t = useTextos().checkpoint
  const cfg = resolved.config as unknown as Record<string, unknown>

  const source = useMemo(() => {
    const sourceLat = toNumber(cfg.source_lat)
    const sourceLon = toNumber(cfg.source_lon)
    if (sourceLat !== null && sourceLon !== null) return { lat: sourceLat, lon: sourceLon }
    return getStageCoordinate(stage)
  }, [cfg.source_lat, cfg.source_lon, stage])

  const hasSource = source !== null

  // El radio del nodo manda: es el que se ve en admin y el que decide el
  // desbloqueo. Antes se usaba primero config.source_radius_m, así que el
  // jugador veía 30 m donde el admin ponía 40.
  const stageRadius = toNumber((stage as unknown as Record<string, unknown>).radius)
  const radius = Math.max(5, Number(stageRadius ?? cfg.source_radius_m ?? 50) || 50)

  // El servidor lo manda dentro de `entry` (mision.py, project_stage_for_player);
  // se leía en la raíz del nodo, donde no está, así que valía siempre `true`.
  const entrada = (stage as unknown as { entry?: Record<string, unknown>; require_proximity?: unknown })
  const requireProximity =
    entrada.entry?.require_proximity !== false && entrada.require_proximity !== false

  const [gpsState, setGpsState] = useState<GpsState>(hasSource ? 'idle' : 'missing_source')
  const [ownPosition, setOwnPosition] = useState<LatLon | null>(null)

  /**
   * La posición de la app manda.
   *
   * Antes esta pantalla abría su PROPIO watchPosition e ignoraba lo que la app
   * ya sabía. Con el modo debug (tocar el mapa) el checkpoint no se completaba
   * nunca: el mapa decía "ya puedes abrir este nodo" y aquí dentro seguía
   * "Buscando tu posición GPS...". Además gastaba batería con un segundo GPS.
   */
  const position = appPosition || ownPosition
  const watchIdRef = useRef<number | null>(null)
  const wonRef = useRef(false)

  // Revisión 19/10: aquí no hay nada que memorizar ni copiar; salir de la app
  // con el punto de control abierto no es trampa.
  useSinRetoEnPantalla(true)

  const distance = useMemo(() => {
    if (!source || !position) return null
    return haversineMeters(position, source)
  }, [position, source])

  useEffect(() => {
    if (!hasSource || !requireProximity) return
    // Si la app ya nos da posición, no hace falta un segundo GPS.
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
      // Revisión 19/10: un `timeout` o una posición no disponible un momento se
      // daban por permiso denegado (y eso deja completar desde cualquier
      // sitio). Sólo el código 1 es denegado; con los demás se sigue buscando.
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

  // El mismo margen de error del GPS que el mapa (gps/decisiones.ts): sin él, con
  // 30 m de precisión el mapa decía «Abrir nodo» y aquí dentro «Acércate».
  // 22/11: y la misma histéresis (aquí ya se entró): quien abrió el nodo en el borde no lee «Acércate» al entrar.
  // 6/12: en «Mapa mudo» el círculo del nodo es la zona DIFUSA (150-400 m): la llegada se mira en las celdas, como en el
  // mapa (PlayerApp). Con el círculo, quien abría la hoja por el rescate de GPS completaba desde cualquier punto de la zona.
  const llegada = leerLlegada(stage)
  const inRange = llegada
    ? Boolean(position && source && haLlegadoAlMapaMudo(position, margenQueSePerdona(appPosition ? appAccuracy : null), source, llegada))
    : distance !== null && sigueDentro(distance, radius, appPosition ? appAccuracy : null, true)
  const gpsBroken = gpsState === 'denied' || gpsState === 'unsupported'
  const canComplete =
    !requireProximity || !hasSource || inRange || gpsBroken
  // 14/11 (decisión del organizador): sin GPS «He llegado» sigue sirviendo, pero cobra lo mismo que el código de respaldo del
  // nodo (1-3 min) y queda como modo alternativo. El servidor impone el mismo precio (main.penalizacion_checkpoint_sin_gps).
  const sinGps = requireProximity && hasSource && gpsBroken && !inRange
  const costeSinGps = penalizacionDeRespaldo(stage)

  const statusText = !hasSource
    ? t.sinCoordenadas
    : !requireProximity
      ? t.informativo
      : gpsState === 'requesting' || gpsState === 'idle'
        ? t.buscandoGps
        : gpsState === 'denied'
          ? t.sinPermiso
          : gpsState === 'unsupported'
            ? t.sinGps
            : inRange
              ? t.llegaste
              : t.acercate

  async function handleComplete() {
    if (wonRef.current || submitting) return
    wonRef.current = true
    haptics.signalLock()
    sounds.signalLock()

    try {
      if (sinGps) {
        const motivo = gpsState === 'denied' ? 'denegado' : 'no_disponible'
        marcarModoAlternativo(stage?.id, motivo)
        registrarEvidencia(stage?.id ?? '', { rescate_gps: motivo })
      }
      const superado = await onWin(sinGps ? costeSinGps : undefined)
      // El nodo no se aceptó: el botón tiene que volver a servir. Antes
      // `wonRef` se quedaba puesto y el punto de control no se podía volver a
      // completar sin cerrar y reabrir la hoja.
      if (superado === false) wonRef.current = false
    } catch (error) {
      wonRef.current = false
      throw error
    }
  }

  return (
    <div className="cp-root">
      <style>{STYLES}</style>
      <div className="cp-card">
        <ObjetoDeJuego src={stage.minigame?.config?.game_id === 'mapa_mudo' ? mapa : inRange ? banderaHecha : bandera} />
        <span className="cp-overline">{t.puntoDeControl}</span>

        {requireProximity && hasSource ? (
          <div className="cp-distance">
            {formatMeters(distance)}
            <small>{t.distancia(Math.round(radius))}</small>
          </div>
        ) : null}

        <div className="cp-status">{statusText}</div>
        {sinGps ? <div className="cp-status">{t.sinGpsCuesta(duracionLegible(costeSinGps))}</div> : null}

        <button
          type="button"
          className="cp-btn"
          disabled={!canComplete || submitting}
          onClick={() => void handleComplete()}
        >
          {submitting
            ? t.registrando
            : canComplete
              ? sinGps
                ? t.heLlegadoSinGps(textoDePenalizacion(costeSinGps))
                : t.heLlegado
              : t.acercateBoton}
        </button>

        {requireProximity && hasSource && !inRange && !gpsBroken ? (
          <span className="cp-fallback">{t.gpsFalla}</span>
        ) : null}
      </div>
    </div>
  )
}

export default CheckpointRuntimeScreen
