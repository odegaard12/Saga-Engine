// Juegos de grupo ligeros sin React (4/12): la «carta secreta», el Semáforo de brazos y Contrabando ¡dudo!.
// Mismas fórmulas que backend/app/runtime/grupo.py; probado en tests/js/grupo.cjs (los mismos mensajes, dados y
// huellas para las mismas claves). Sin red el móvil lo saca todo de SU clave; el servidor rehace la partida al subir.
import { sha256Hex } from '../../../utils/sha256'

export type Miembro = { id: string; nombre: string }

export type ConfigSemaforo = {
  game_id: 'semaforo_brazos'
  equipo: string
  rondas: number
  intentos: number
  gestos: number
  clave: string
  huellas: Record<string, { sal: string; h: string }>
  solo: boolean
  cadena: Miembro[]
  premio_estrellas: number
}

export type ConfigDudo = {
  game_id: 'dudo_contrabando'
  equipo: string
  dados: number
  clave: string
  solo: boolean
  mesa: Miembro[]
  premio_estrellas: number
  premio_ganador: number
  rondas_max: number
}

export const h = (texto: string): string => sha256Hex(texto)

// ---------------------------------------------------------------------------
// Semáforo de brazos
// ---------------------------------------------------------------------------

export const RONDAS = 3
/** Cada gesto se mantiene ~3 s: por debajo de la mitad no hay manera de que sea real (igual en el servidor). */
export const MS_MINIMO_POR_GESTO = 1500

/** Quién señala (el primero), quién retransmite y quién comprueba (el último) en la ronda `r`: la cadena gira. */
export function ordenDeRonda(cadena: string[], r: number): string[] {
  const k = cadena.length ? r % cadena.length : 0
  return [...cadena.slice(k), ...cadena.slice(0, k)]
}

export function presentes(orden: string[], ausentes: string[]): string[] {
  return orden.filter((p) => !ausentes.includes(p))
}

/** El mensaje de la ronda `r` de quien señala: 3 + r gestos de 8. */
export function mensajeDe(clave: string, r: number): number[] {
  return Array.from(
    { length: 3 + r },
    (_, k) => parseInt(h(`${clave}:m:${r}:${k}`).slice(0, 8), 16) % 8
  )
}

export function huellaDe(sal: string, msg: number[]): string {
  return h(`${sal}:${msg.join('')}`).slice(0, 10)
}

export type Rol = 's' | 'r' | 'v' | '-'

/** El papel de `user` en la ronda `r`, con los ausentes que el grupo haya marcado en este móvil. */
export function rolDe(cadena: Miembro[], user: string, r: number, ausentes: string[]): Rol {
  const ids = cadena.map((m) => m.id)
  const pres = presentes(ordenDeRonda(ids, r), ausentes)
  if (pres.length < 2 || !pres.includes(user)) return '-'
  if (pres[0] === user) return 's'
  return pres[pres.length - 1] === user ? 'v' : 'r'
}

/** ¿Puede este móvil comprobar el mensaje? Sólo si quien señala y quien comprueba son los planeados (la huella). */
export function puedeComprobar(
  config: ConfigSemaforo,
  user: string,
  r: number,
  ausentes: string[]
): boolean {
  const ids = config.cadena.map((m) => m.id)
  const plan = ordenDeRonda(ids, r)
  const pres = presentes(plan, ausentes)
  return (
    Boolean(config.huellas[String(r)]) &&
    pres.length >= 2 &&
    pres[0] === plan[0] &&
    pres[pres.length - 1] === user &&
    plan[plan.length - 1] === user
  )
}

export function comprobar(config: ConfigSemaforo, r: number, tecleado: number[]): boolean {
  const hu = config.huellas[String(r)]
  return Boolean(hu) && huellaDe(hu.sal, tecleado) === hu.h
}

/** [ronda, rol, tecleado, intentos, ms, llegó entero (1/0)]: lo que viaja al servidor. */
export type FilaSemaforo = [number, string, string, number, number, number]

export type EstadoSemaforo = {
  filas: FilaSemaforo[]
  ausentes: string[]
  ronda: number
  /** Lo tecleado en la ronda en curso y los intentos gastados (por si se cierra la hoja). */
  tecleado: number[]
  intentos: number
  inicioMs: number
  /** Cuándo empezó la ronda en curso (para el tiempo mínimo de la comprobación). */
  rondaInicioMs: number
  empezado: boolean
  terminado: boolean
}

export function semaforoVacio(): EstadoSemaforo {
  return {
    filas: [],
    ausentes: [],
    ronda: 0,
    tecleado: [],
    intentos: 0,
    inicioMs: 0,
    rondaInicioMs: 0,
    empezado: false,
    terminado: false,
  }
}

export function evidenciaSemaforo(e: EstadoSemaforo, ahora: number) {
  return {
    grupo: { aus: e.ausentes, ms: e.empezado ? Math.max(0, ahora - e.inicioMs) : 0, r: e.filas },
  }
}

// ---------------------------------------------------------------------------
// Contrabando: ¡dudo!
// ---------------------------------------------------------------------------

export const CARAS = 6

/** Los dados del jugador en la ronda `r`: siempre los primeros `cuantos` (perder un dado quita el último). */
export function dadosDe(clave: string, r: number, cuantos: number): number[] {
  return Array.from(
    { length: cuantos },
    (_, k) => (parseInt(h(`${clave}:d:${r}:${k}`).slice(0, 8), 16) % CARAS) + 1
  )
}

/** [cantidad, cara, quién apostó, quién dudó, quién perdió el dado] (posiciones de la mesa). */
export type Duda = [number, number, number, number, number]

export type EstadoDudo = {
  vivos: number[]
  log: Duda[]
  ausentes: string[]
  inicioMs: number
  empezado: boolean
}

export function dudoInicial(config: ConfigDudo, ausentes: string[]): EstadoDudo {
  return {
    vivos: config.mesa.map((m) => (ausentes.includes(m.id) ? 0 : config.dados)),
    log: [],
    ausentes,
    inicioMs: 0,
    empezado: false,
  }
}

export function aplicarDuda(e: EstadoDudo, d: Duda): EstadoDudo {
  const vivos = e.vivos.map((v, i) => (i === d[4] && v > 0 ? v - 1 : v))
  return { ...e, vivos, log: [...e.log, d] }
}

export function ganadoresDe(e: EstadoDudo): number[] {
  const mejor = Math.max(0, ...e.vivos)
  return mejor > 0 ? e.vivos.map((v, i) => (v === mejor ? i : -1)).filter((i) => i >= 0) : []
}

export function terminado(e: EstadoDudo, rondasMax: number): boolean {
  return e.vivos.filter((v) => v > 0).length <= 1 || e.log.length >= rondasMax
}

/** Quién pierde un dado según lo contado: si había la cantidad apostada o más, pierde quien dudó. */
export function quienPierde(
  cantidad: number,
  contados: number,
  apostador: number,
  retador: number
): number {
  return contados >= cantidad ? retador : apostador
}

export function evidenciaDudo(e: EstadoDudo, ahora: number) {
  const g = ganadoresDe(e)
  return {
    grupo: {
      aus: e.ausentes,
      ms: e.empezado ? Math.max(0, ahora - e.inicioMs) : 0,
      l: e.log,
      g: g.length === 1 ? g[0] : -1,
    },
  }
}

// ---------------------------------------------------------------------------
// Lo que el móvil recuerda (si se cierra la hoja o la app, la partida sigue donde estaba)
// ---------------------------------------------------------------------------

const clave = (juego: string, user: string, nodo: string | number) =>
  `saga-grupo:${juego}:${user}:${nodo}`

export function leer<T>(juego: string, user: string, nodo: string | number, vacio: () => T): T {
  try {
    const crudo = window.localStorage.getItem(clave(juego, user, nodo))
    return crudo ? { ...vacio(), ...(JSON.parse(crudo) as T) } : vacio()
  } catch {
    return vacio()
  }
}

export function guardar<T>(juego: string, user: string, nodo: string | number, estado: T): void {
  try {
    window.localStorage.setItem(clave(juego, user, nodo), JSON.stringify(estado))
  } catch {
    /* sin sitio: el estado sigue en pantalla mientras la hoja esté abierta */
  }
}
