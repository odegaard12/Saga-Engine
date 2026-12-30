import type { Pista } from './movimientoSuave'

/**
 * 30/12 (iPhone, en casa: «el personaje andaba por el mapa»): si el móvil no se mueve, quien lo lleva no anda, diga lo que diga el GPS.
 *
 * Con el móvil en la mano, sentado, lo que mide el acelerómetro (la fuerza total, que no cambia al girarlo) varía 0,05-0,3 m/s²; andando, más de 0,8.
 * En el iPhone sólo llega con el permiso de movimiento, el mismo de la brújula: aquí no se pide nada. Sin él, vale la velocidad que da el GPS.
 */
const VARIA_QUIETO = 0.5
const VARIA_ANDANDO = 0.8
const MEMORIA_MS = 2000
/** Lo que tiene que durar para creérselo: tocar la pantalla o cambiar de mano no es andar, ni una pausa entre dos pasos es pararse. */
const SOSTENIDO_MS = 3000
/** Sin medidas desde hace tanto (permiso no dado, pantalla recién encendida), no se sabe. */
const VIGENTE_MS = 3000
/** Lo que vale la última velocidad del GPS para el latido (cada 30-60 s): parado, el móvil manda lecturas muy de tarde en tarde. */
const VELOCIDAD_VIGENTE_MS = 60_000

/** El que escucha ahora (el del mapa): el latido lo lee. */
const vivos = new Set<MovilQuieto>()
/** ¿Está quieto este móvil? `undefined` si no se sabe o anda (así no viaja). */
export function quietoParaLatido(ahora: number): true | undefined {
  for (const m of vivos) if (m.quietoAhora(ahora)) return true
  return undefined
}

export class MovilQuieto {
  private media = 9.8
  private varianza = VARIA_ANDANDO ** 2
  private en = Number.NEGATIVE_INFINITY
  private cambiaDesde = Number.NaN
  private quieto = false
  private velocidad: { v: number | null | undefined; en: number } = { v: null, en: Number.NEGATIVE_INFINITY }

  anotar(fuerza: number, ahora: number): void {
    if (!Number.isFinite(fuerza)) return
    const dt = ahora - this.en
    if (dt > VIGENTE_MS) {
      this.media = fuerza
      this.varianza = VARIA_ANDANDO ** 2
      this.quieto = false
      this.cambiaDesde = Number.NaN
    }
    this.en = ahora
    const k = 1 - Math.exp(-Math.max(0, Math.min(dt, 200)) / MEMORIA_MS)
    this.media += (fuerza - this.media) * k
    this.varianza += ((fuerza - this.media) ** 2 - this.varianza) * k
    const cambia = this.quieto ? this.varianza > VARIA_ANDANDO ** 2 : this.varianza < VARIA_QUIETO ** 2
    if (!cambia) this.cambiaDesde = Number.NaN
    else if (!(this.cambiaDesde <= ahora)) this.cambiaDesde = ahora
    else if (ahora - this.cambiaDesde >= SOSTENIDO_MS) {
      this.quieto = !this.quieto
      this.cambiaDesde = Number.NaN
    }
  }

  /** `velocidad`: la del GPS (m/s), si la da. */
  pista(velocidad: number | null | undefined, ahora: number): Pista {
    this.velocidad = { v: velocidad, en: ahora }
    return this.segun(velocidad, ahora)
  }

  quietoAhora(ahora: number): boolean {
    return this.segun(ahora - this.velocidad.en <= VELOCIDAD_VIGENTE_MS ? this.velocidad.v : null, ahora) === 'quieto'
  }

  private segun(velocidad: number | null | undefined, ahora: number): Pista {
    const v = typeof velocidad === 'number' && Number.isFinite(velocidad) && velocidad >= 0 ? velocidad : null
    const hayMovil = ahora - this.en <= VIGENTE_MS
    // En coche el móvil va casi quieto: a esa velocidad manda el GPS.
    if (hayMovil && this.quieto) return v !== null && v > 3 ? 'anda' : 'quieto'
    if (v === null) return null
    if (v >= 0.5) return 'anda'
    return v < 0.3 && !hayMovil ? 'quieto' : null
  }

  escuchar(): () => void {
    const al = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity
      if (a && a.x !== null && a.y !== null && a.z !== null) this.anotar(Math.hypot(a.x, a.y, a.z), performance.now())
    }
    window.addEventListener('devicemotion', al)
    vivos.add(this)
    return () => {
      window.removeEventListener('devicemotion', al)
      vivos.delete(this)
    }
  }
}
