// Cerradura de tres llaves sin React (30/11): las llaves y lo que el móvil guarda del cofre. Probado en
// tests/js/cerradura.cjs contra backend/app/runtime/cerradura.py (la misma llave para la misma semilla).
import { sha256Hex } from '../../../utils/sha256'

export type Cerradura = {
  simbolo: 'rombo' | 'circulo' | 'triangulo'
  color: string
  duenos: { id: string; nombre: string }[]
  libre: boolean
  semilla: string
}

export type ConfigDeCofre = {
  game_id: 'cerradura_tres_llaves'
  reto: string
  reto_config: Record<string, unknown>
  equipo: string
  mio: number
  penalizacion_prestada_s: number
  premio_estrellas: number
  premio_equipo: number
  cerraduras: Cerradura[]
}

/** Lo que el móvil recuerda del cofre (si se cierra la hoja o la app, no hay que volver a jugar los retos). */
export type EstadoDeCofre = {
  /** Llaves ya ganadas en este móvil: la propia y las que jugó por otro. */
  llaves: Record<number, { valor: number; ms: number }>
  /** Cerraduras de un compañero jugadas por ti (+1 min cada una). */
  prestadas: number[]
  fallos: number
  abierto: boolean
  /** Lo tecleado al abrir y cuánto se tardó (el tiempo del nodo), por si la hoja se cierra antes de enviarlo. */
  combinacion?: number[]
  tecleoMs?: number
  /** 6/12: hasta cuándo espera el teclado tras los fallos (guardado: recargar ya no la quita). */
  bloqueadoHasta?: number
}

export const GLIFO = ['◆', '●', '▲'] as const

/** La llave (0-9) de una semilla: igual que `llave` en cerradura.py. */
export function llaveDeSemilla(semilla: string): number {
  return parseInt(sha256Hex(`${semilla}:llave`).slice(0, 8), 16) % 10
}

export function combinacionDe(config: ConfigDeCofre): number[] {
  return config.cerraduras.map((c) => llaveDeSemilla(c.semilla))
}

export function estadoVacio(): EstadoDeCofre {
  return { llaves: {}, prestadas: [], fallos: 0, abierto: false }
}

/** Ganar la llave `i`: la propia, la de una cerradura sin dueño (gratis) o la de un compañero (prestada, +1 min). */
export function ganarLlave(
  estado: EstadoDeCofre,
  config: ConfigDeCofre,
  i: number,
  ahora: number
): EstadoDeCofre {
  if (estado.llaves[i]) return estado
  const valor = llaveDeSemilla(config.cerraduras[i].semilla)
  const prestada = i !== config.mio && !config.cerraduras[i].libre
  return {
    ...estado,
    llaves: { ...estado.llaves, [i]: { valor, ms: ahora } },
    prestadas:
      prestada && !estado.prestadas.includes(i) ? [...estado.prestadas, i] : estado.prestadas,
  }
}

/** ¿Abre? Y, si no, el estado con un fallo más. */
export function probar(
  estado: EstadoDeCofre,
  config: ConfigDeCofre,
  tecleado: number[]
): { abre: boolean; estado: EstadoDeCofre } {
  const abre = tecleado.length === 3 && combinacionDe(config).every((v, i) => v === tecleado[i])
  return {
    abre,
    estado: abre ? { ...estado, abierto: true } : { ...estado, fallos: estado.fallos + 1 },
  }
}

/** Espera tras fallar: los tres primeros fallos, nada; luego 10 s, 20 s… (probar a ciegas 100 combinaciones no compensa). */
export function esperaTrasFallos(fallos: number): number {
  return fallos < 3 ? 0 : Math.min(60, (fallos - 2) * 10) * 1000
}

export function penalizacionMs(estado: EstadoDeCofre, config: ConfigDeCofre): number {
  return estado.prestadas.length * (config.penalizacion_prestada_s || 60) * 1000
}

/** La evidencia que viaja con el avance: el servidor rehace la combinación y la cruza con las llaves del grupo. */
export function evidenciaDeCofre(estado: EstadoDeCofre, config: ConfigDeCofre, tecleado: number[]) {
  return {
    cofre: {
      simbolo: config.mio,
      combinacion: tecleado,
      prestadas: estado.prestadas,
      fallos: estado.fallos,
      llaves_ms: Object.fromEntries(Object.entries(estado.llaves).map(([i, l]) => [i, l.ms])),
    },
  }
}

const clave = (user: string, nodo: string | number) => `saga-cofre:${user}:${nodo}`

export function leerEstado(user: string, nodo: string | number): EstadoDeCofre {
  try {
    const crudo = window.localStorage.getItem(clave(user, nodo))
    return crudo ? { ...estadoVacio(), ...(JSON.parse(crudo) as EstadoDeCofre) } : estadoVacio()
  } catch {
    return estadoVacio()
  }
}

export function guardarEstado(user: string, nodo: string | number, estado: EstadoDeCofre): void {
  try {
    window.localStorage.setItem(clave(user, nodo), JSON.stringify(estado))
  } catch {
    /* sin sitio: el estado sigue en pantalla mientras la hoja esté abierta */
  }
}
