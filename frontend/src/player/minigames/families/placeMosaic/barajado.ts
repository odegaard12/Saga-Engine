import { azar } from '../logica/motor'

/**
 * 28/11 (tercera pasada): el barajado del mosaico sale de una semilla (`<semilla del jugador>:<intento>`), no de
 * Math.random, para que el servidor pueda rehacer el tablero y ver que no se resolvió en menos movimientos de los que
 * hacen falta (backend/app/runtime/patrones_servidor.py, con el mismo `azar` de motor.ts).
 */
export function ordenDelMosaico(count: number, semilla: string): number[] {
  const r = azar(`${semilla}:orden`)
  const minimumMisplaced = count <= 4 ? Math.min(3, count) : Math.ceil(count * 0.62)

  for (let attempt = 0; attempt < 18; attempt += 1) {
    const values = Array.from({ length: count }, (_, index) => index)

    for (let index = values.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(r() * (index + 1))

      ;[values[index], values[swapIndex]] = [values[swapIndex], values[index]]
    }

    const misplaced = values.reduce((total, value, index) => total + (value === index ? 0 : 1), 0)

    if (misplaced >= minimumMisplaced) {
      return values
    }
  }

  return Array.from({ length: count }, (_, index) => (index + 1) % count)
}

/** Niveles 4-5: cada pieza empieza girada 90°, 180° o 270° (alguna derecha, pero no todas). */
export function girosDelMosaico(count: number, girar: boolean, semilla: string): number[] {
  if (!girar) return Array.from({ length: count }, () => 0)
  const r = azar(`${semilla}:giros`)
  const giros: number[] = Array.from({ length: count }, () => Math.floor(r() * 4))
  if (!giros.some((g) => g !== 0)) giros[0] = 1
  return giros
}
