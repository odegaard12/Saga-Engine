import { toFiniteNumber, type LatLon } from './geo'

export type StoredGpsPosition = LatLon & {
  accuracy?: number
  saved_at?: number
  captured_at?: number
}

function gpsReadyStorageKey(user: string): string {
  return `saga:gps-ready:${user}`
}

function gpsLastPositionStorageKey(user: string): string {
  return `saga:gps-last-position:${user}`
}

export function readStoredGpsPosition(user: string): StoredGpsPosition | null {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(gpsLastPositionStorageKey(user))
    if (!raw) return null

    const parsed = JSON.parse(raw) as {
      lat?: unknown
      lon?: unknown
      accuracy?: unknown
      saved_at?: unknown
      captured_at?: unknown
    }

    const lat = toFiniteNumber(parsed.lat)
    const lon = toFiniteNumber(parsed.lon)
    const accuracy = toFiniteNumber(parsed.accuracy)
    const savedAt = toFiniteNumber(parsed.saved_at)
    const capturedAt = toFiniteNumber(parsed.captured_at)

    if (lat === null || lon === null) return null

    return {
      lat,
      lon,
      ...(accuracy !== null && accuracy >= 0 ? { accuracy } : {}),
      ...(savedAt !== null ? { saved_at: savedAt } : {}),
      ...(capturedAt !== null ? { captured_at: capturedAt } : {}),
    }
  } catch {
    return null
  }
}

// 05/12 (batería): las dos se llamaban en cada lectura del GPS (hasta 50 escrituras a disco por minuto andando, medido).
// «Listo» basta con escribirlo una vez por carga; la última posición sólo es el respaldo «viejo» del próximo arranque,
// y 15 s de retraso no cambian nada (ni la frescura ni abrir un nodo la leen).
const yaListo = new Set<string>()
const POSICION_CADA_MS = 15_000
const posicionEscritaEn = new Map<string, number>()

export function rememberGpsReady(user: string): void {
  if (typeof window === 'undefined' || yaListo.has(user)) return
  yaListo.add(user)

  try {
    window.localStorage.setItem(gpsReadyStorageKey(user), '1')
    // Lo que quedaba del registro de ruta que nadie leía (crecía sin límite y se reescribía entero en cada paso).
    window.localStorage.removeItem('saga-gps-tracker')
  } catch {
    // Ignore private mode/storage errors.
  }
}

export function rememberGpsPosition(
  user: string,
  position: LatLon,
  metadata: {
    accuracy?: number
    capturedAt?: number
  } = {}
): void {
  if (typeof window === 'undefined') return
  const ahora = Date.now()
  if (ahora - (posicionEscritaEn.get(user) ?? -Infinity) < POSICION_CADA_MS) return
  posicionEscritaEn.set(user, ahora)

  try {
    window.localStorage.setItem(
      gpsLastPositionStorageKey(user),
      JSON.stringify({
        ...position,
        accuracy:
          typeof metadata.accuracy === 'number' && Number.isFinite(metadata.accuracy)
            ? Math.max(0, metadata.accuracy)
            : undefined,
        captured_at:
          typeof metadata.capturedAt === 'number' && Number.isFinite(metadata.capturedAt)
            ? metadata.capturedAt
            : Date.now(),
        saved_at: Date.now(),
      })
    )
  } catch {
    // Ignore private mode/storage errors.
  }
}

export function hasRememberedGpsReady(user: string): boolean {
  if (typeof window === 'undefined') return false

  try {
    return window.localStorage.getItem(gpsReadyStorageKey(user)) === '1'
  } catch {
    return false
  }
}
