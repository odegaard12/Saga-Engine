// Juegos de grupo ligeros sin React (4/12 y 6/12): la «carta secreta», el Semáforo de brazos, Contrabando ¡dudo!, Código
// partido, Rumbo compartido y Cadena de códigos.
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
  /** 01/01: por ronda, la huella del mensaje de cada uno de los DEMÁS: si falta alguien, compruebe quien compruebe. */
  huellas_de?: Record<string, Record<string, { sal: string; h: string }>>
  solo: boolean
  cadena: Miembro[]
  premio_estrellas: number
  tiempo_fijo_s?: number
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
  tiempo_fijo_s?: number
}

export const h = (texto: string): string => sha256Hex(texto)

// Palabras que se dicen igual en castellano y en gallego, y que no se confunden a voces.
const PALABRAS = ['Lobo', 'Pato', 'Gato', 'Foca', 'Burro', 'Cabra', 'Vaca', 'Tigre', 'Mapa', 'Barco', 'Bota', 'Saco', 'Limón', 'Tomate', 'Copa', 'Vela']

/**
 * 01/01: la palabra del grupo. Los móviles no se hablan, así que no pueden avisar de que juegan con grupos distintos
 * (uno se bajó la misión antes de cambiar los equipos, o no marcó a quien falta). Sale de quién juega y en qué orden:
 * si en todos pone la misma, todos reparten igual los papeles; si en uno cambia, se ve antes de empezar.
 */
export function palabraDelGrupo(equipo: string, ids: string[], ausentes: string[]): string {
  const n = parseInt(h(`${equipo}:${presentes(ids, ausentes).join('|')}`).slice(0, 8), 16)
  return `${PALABRAS[n % PALABRAS.length]} ${1 + (Math.floor(n / PALABRAS.length) % 9)}`
}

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

/** La huella del mensaje de quien señala en la ronda `r` (la de la misión sin actualizar sólo trae la de quien tocaba). */
function huellaDelMensaje(config: ConfigSemaforo, r: number, ausentes: string[]) {
  const plan = ordenDeRonda(
    config.cadena.map((m) => m.id),
    r
  )
  const senala = presentes(plan, ausentes)[0]
  return config.huellas_de?.[String(r)]?.[senala] ?? (senala === plan[0] ? config.huellas[String(r)] : undefined)
}

/** ¿Puede este móvil comprobar el mensaje? Si cierra la fila y tiene la huella de quien señala. */
export function puedeComprobar(
  config: ConfigSemaforo,
  user: string,
  r: number,
  ausentes: string[]
): boolean {
  return rolDe(config.cadena, user, r, ausentes) === 'v' && Boolean(huellaDelMensaje(config, r, ausentes))
}

export function comprobar(config: ConfigSemaforo, r: number, tecleado: number[], ausentes: string[]): boolean {
  const hu = huellaDelMensaje(config, r, ausentes)
  return hu !== undefined && huellaDe(hu.sal, tecleado) === hu.h
}

/** [ronda, rol, tecleado, intentos, ms, llegó entero (1/0), quién faltaba (máscara)]: lo que viaja al servidor. */
export type FilaSemaforo = [number, string, string, number, number, number, number]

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

/**
 * [cantidad, cara, quién apostó, quién dudó, quién perdió el dado, quién deja la mesa] (posiciones de la mesa).
 * 6/12: un móvil apunta la duda entera; los demás sólo confirman quién perdió ([-1, -1, -1, -1, perdió, …]). La sexta
 * casilla (opcional) es la máscara de puestos que dejan la mesa desde esa ronda: el servidor junta las de todos.
 */
export type Duda = [number, number, number, number, number] | [number, number, number, number, number, number]

export type EstadoDudo = {
  vivos: number[]
  log: Duda[]
  ausentes: string[]
  inicioMs: number
  empezado: boolean
  /** Lo dejan a medias: cuenta lo jugado hasta ahí. */
  dejado?: boolean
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
  const faltan = d[5] ?? 0
  const vivos = e.vivos
    .map((v, i) => ((faltan >> i) & 1 ? 0 : v))
    .map((v, i) => (i === d[4] && v > 0 ? v - 1 : v))
  return { ...e, vivos, log: [...e.log, d] }
}

/** La máscara de puestos (bit i = el puesto i de la mesa) de una lista de jugadores. */
export function mascaraDe(mesa: Miembro[], ids: string[]): number {
  return mesa.reduce((m, j, i) => (ids.includes(j.id) ? m | (1 << i) : m), 0)
}

export function ganadoresDe(e: EstadoDudo): number[] {
  const mejor = Math.max(0, ...e.vivos)
  return mejor > 0 ? e.vivos.map((v, i) => (v === mejor ? i : -1)).filter((i) => i >= 0) : []
}

export function terminado(e: EstadoDudo, rondasMax: number): boolean {
  return Boolean(e.dejado) || e.vivos.filter((v) => v > 0).length <= 1 || e.log.length >= rondasMax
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
// Código partido (6/12)
// ---------------------------------------------------------------------------

export type ConfigCodigo = {
  game_id: 'codigo_partido'
  equipo: string
  rondas: number
  intentos: number
  largo: number
  vista_ms: number
  clave: string
  /** Por ronda, la huella del trozo de cada uno de los DEMÁS (teclee quien teclee, su móvil comprueba). */
  huellas: Record<string, Record<string, { sal: string; h: string }>>
  solo: boolean
  grupo: Miembro[]
  premio_estrellas: number
  tiempo_fijo_s?: number
}

/** El trozo de código de un jugador en la ronda `r` (igual que `grupo.fragmento`). */
export function fragmentoDe(clave: string, r: number, largo: number): number[] {
  return Array.from({ length: largo }, (_, k) => parseInt(h(`${clave}:c:${r}:${k}`).slice(0, 8), 16) % 10)
}

/** Quién teclea en la ronda `r` (el último presente; la fila gira), o null si quedan menos de dos. */
export function teclistaDe(grupo: Miembro[], r: number, ausentes: string[]): string | null {
  const pres = presentes(
    ordenDeRonda(
      grupo.map((m) => m.id),
      r
    ),
    ausentes
  )
  return pres.length >= 2 ? pres[pres.length - 1] : null
}

/** Los que dictan su trozo en la ronda `r`, en el orden en que se teclean. */
export function dictanEn(grupo: Miembro[], r: number, ausentes: string[]): string[] {
  const pres = presentes(
    ordenDeRonda(
      grupo.map((m) => m.id),
      r
    ),
    ausentes
  )
  return pres.length >= 2 ? pres.slice(0, -1) : []
}

export function trozoCorrecto(config: ConfigCodigo, r: number, miembro: string, tecleado: number[]): boolean {
  const hu = config.huellas[String(r)]?.[miembro]
  return Boolean(hu) && huellaDe(hu.sal, tecleado) === hu.h
}

/** [ronda, papel («t» teclea, «f» dicta, «-»), tecleado («123.456»), intentos, ms (de ronda o mirando), entero (1/0),
 * quién faltaba en esa ronda (máscara)]. */
export type FilaCodigo = [number, string, string, number, number, number, number]

export type EstadoCodigo = {
  filas: FilaCodigo[]
  ausentes: string[]
  ronda: number
  /** Lo que lleva mirado su trozo en esta ronda (tope `vista_ms`). */
  vistoMs: number
  intentos: number
  tecleado: Record<string, string>
  inicioMs: number
  rondaInicioMs: number
  empezado: boolean
  terminado: boolean
}

export function codigoVacio(): EstadoCodigo {
  return {
    filas: [],
    ausentes: [],
    ronda: 0,
    vistoMs: 0,
    intentos: 0,
    tecleado: {},
    inicioMs: 0,
    rondaInicioMs: 0,
    empezado: false,
    terminado: false,
  }
}

export function evidenciaCodigo(e: EstadoCodigo, ahora: number) {
  return { grupo: { aus: e.ausentes, ms: e.empezado ? Math.max(0, ahora - e.inicioMs) : 0, c: e.filas } }
}

// ---------------------------------------------------------------------------
// Rumbo compartido (6/12)
// ---------------------------------------------------------------------------

export type Tramo = { rumbo: number; metros: number }

export type ConfigRumbo = {
  game_id: 'rumbo_compartido'
  equipo: string
  clave: string
  solo: boolean
  grupo: Miembro[]
  /** Uno por jugador, en el orden del grupo. Vacío si el organizador no puso el sitio escondido. */
  tramos: Tramo[]
  sin_destino: boolean
  destino_lat: number | null
  destino_lon: number | null
  radio_m: number
  premio_estrellas: number
  tiempo_fijo_s?: number
}

/** Metros entre dos puntos (la misma cuenta plana que el servidor: a estas distancias sobra). */
export function distanciaM(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const lat0 = (((a.lat + b.lat) / 2) * Math.PI) / 180
  return Math.hypot((b.lon - a.lon) * 111320 * Math.cos(lat0), (b.lat - a.lat) * 110540)
}

/** ¿Ha llegado? Dentro del radio, perdonando la precisión del GPS hasta 25 m. */
export function haLlegado(config: ConfigRumbo, pos: { lat: number; lon: number } | null, precision: number | null): boolean {
  if (!pos || config.destino_lat == null || config.destino_lon == null) return false
  const d = distanciaM(pos, { lat: config.destino_lat, lon: config.destino_lon })
  return d <= config.radio_m + Math.min(Math.max(precision ?? 10, 0), 25)
}

export function nombreDelRumbo(grados: number): string {
  const puntos = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']
  return puntos[Math.round((((grados % 360) + 360) % 360) / 45) % 8]
}

export type EstadoRumbo = { ausentes: string[]; llego: boolean; inicioMs: number; empezado: boolean; terminado: boolean }

export function rumboVacio(): EstadoRumbo {
  return { ausentes: [], llego: false, inicioMs: 0, empezado: false, terminado: false }
}

export function evidenciaRumbo(e: EstadoRumbo, ahora: number) {
  return { grupo: { aus: e.ausentes, ms: e.empezado ? Math.max(0, ahora - e.inicioMs) : 0, llego: e.llego ? 1 : 0 } }
}

// ---------------------------------------------------------------------------
// Cadena de códigos (6/12)
// ---------------------------------------------------------------------------

export type ConfigRelevo = {
  game_id: 'relevo_encadenado'
  equipo: string
  clave: string
  solo: boolean
  grupo: Miembro[]
  tramos: number
  /** Por tramo, la huella del código de cada jugador (en el orden del grupo). */
  huellas: Record<string, { sal: string; h: string }[]>
  reto_config: Record<string, unknown>
  premio_estrellas: number
  tiempo_fijo_s?: number
}

/** El código de 4 cifras que gana quien corre el tramo `t` (igual que `grupo.codigo_tramo`). */
export function codigoDeTramo(clave: string, t: number): number[] {
  return Array.from({ length: 4 }, (_, k) => parseInt(h(`${clave}:t:${t}:${k}`).slice(0, 8), 16) % 10)
}

/** ¿De qué tramo es este código? (el de cualquiera del grupo: no depende de quién falte en cada móvil). -1 si de ninguno. */
export function tramoDelCodigo(config: ConfigRelevo, codigo: number[]): number {
  for (let t = 0; t < config.tramos; t += 1) {
    if ((config.huellas[String(t)] || []).some((hu) => huellaDe(hu.sal, codigo) === hu.h)) return t
  }
  return -1
}

/** Quién corre el tramo `t`: los presentes por turno (con 2, cada uno corre dos). */
export function corredorDe(grupo: Miembro[], t: number, ausentes: string[]): string | null {
  const pres = presentes(
    grupo.map((m) => m.id),
    ausentes
  )
  return pres.length ? pres[t % pres.length] : null
}

export type EstadoRelevo = {
  ausentes: string[]
  /** El siguiente tramo que conoce este móvil (el primero, o el que sigue al último código tecleado o ganado). */
  tramo: number
  corridos: [number, number][]
  tecleados: [number, string][]
  /** Tramo en juego en este móvil (-1 si ninguno) y desde cuándo. */
  enTramo: number
  tramoDesde: number
  inicioMs: number
  empezado: boolean
  fin: boolean
}

export function relevoVacio(): EstadoRelevo {
  return { ausentes: [], tramo: 0, corridos: [], tecleados: [], enTramo: -1, tramoDesde: 0, inicioMs: 0, empezado: false, fin: false }
}

export function evidenciaRelevo(e: EstadoRelevo, ahora: number) {
  return {
    grupo: {
      aus: e.ausentes,
      ms: e.empezado ? Math.max(0, ahora - e.inicioMs) : 0,
      t: e.corridos,
      k: e.tecleados,
      fin: e.fin ? 1 : 0,
    },
  }
}

/** Quien se queda solo (o sin el resto del grupo) sigue la ruta sin estrellas: lo que sube al servidor. */
export function evidenciaSinJugar(ausentes: string[]) {
  return { grupo: { aus: ausentes, ms: 0 } }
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
