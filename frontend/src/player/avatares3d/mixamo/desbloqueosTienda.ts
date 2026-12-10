import type { DesbloqueosDelJugador } from '../../../types/player'
import { olvidarUnaALaVez, unaALaVez } from '../../offline/unaALaVez'
import { monedero, puedeComprar, resolverCompras, type CompraDevuelta, type CompraPendiente } from './monedero'
import {
  COLORES_DE_CALZADO,
  COLORES_DE_PELO,
  COLORES_DE_ROPA,
  COMPLEMENTOS,
  ESTILOS_DE_ROPA,
  GESTOS,
  GESTOS_RETIRADOS,
  MX_NOMBRES,
  type Aspecto,
  type Complemento,
  type Conjunto,
  type MxId,
  aplicarConjunto,
} from './catalogo'

/**
 * El vestuario desbloqueable visto desde el móvil (contrato en backend/app/runtime/desbloqueos.py).
 *
 * Cada pieza de la tienda tiene una CLAVE: `mx:ChXX`, `ropa:N` (camiseta y pantalón comparten paleta), `hair:N`,
 * `item:<id>` y `gesto:<clip>`. El servidor dice cuáles están bloqueadas para ESTE jugador, cuáles ya ganó
 * (`mios`), cuáles son nuevas y sin ver (`nuevos`), la pista de cada una («Se consigue: …») y el progreso de cada
 * regla. Con `activos = false` todo es libre: ni un candado.
 *
 * Sin cobertura se usa la última copia (en el móvil). Lógica pura salvo `pedirDesbloqueos` y `marcarVisto`.
 */

export type Desbloqueos = DesbloqueosDelJugador

export const claveMx = (mx: string) => `mx:${mx}`
export const claveRopa = (i: number) => `ropa:${i}`
export const claveHair = (i: number) => `hair:${i}`
/** El calzado 0 es «como viene»: no es una pieza y nunca tiene clave (ni se bloquea). */
export const claveCalzado = (i: number) => `calzado:${i}`
export const claveItem = (c: string) => `item:${c}`
/** El estilo 0 (lisa) es la camiseta de siempre: no es una pieza y nunca tiene clave. */
export const claveEstilo = (i: number) => `estilo:${i}`
export const claveGesto = (clip: string) => `gesto:${clip}`

const lista = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []

/** La clave de hoy: un gesto quitado (r16) pasa a su sustituto (una copia vieja del móvil aún puede traerlo). */
export function claveVigente(clave: string): string {
  if (!clave.startsWith('gesto:')) return clave
  const viejo = clave.slice(6)
  return GESTOS_RETIRADOS[viejo] ? claveGesto(GESTOS_RETIRADOS[viejo]) : clave
}
const ganadas = (v: unknown) => [...new Set(lista(v).map(claveVigente))]
/** Libres y bloqueados: lo quitado no cuenta (bloquear su sustituto dejaría sin un gesto que era libre). */
const vigentes = (v: unknown) =>
  lista(v).filter((k) => !(k.startsWith('gesto:') && k.slice(6) in GESTOS_RETIRADOS))

/** Lo que llega del servidor (o de la copia) en limpio; null si no tiene forma de desbloqueos. */
export function normalizarDesbloqueos(crudo: unknown): Desbloqueos | null {
  if (!crudo || typeof crudo !== 'object') return null
  const d = crudo as Partial<Desbloqueos>
  if (typeof d.activos !== 'boolean') return null
  return {
    status: 'ok',
    activos: d.activos,
    revision: Number(d.revision) || 0,
    libres: vigentes(d.libres),
    bloqueados: vigentes(d.bloqueados),
    mios: ganadas(d.mios),
    nuevos: ganadas(d.nuevos),
    reglas: Array.isArray(d.reglas)
      ? d.reglas.filter((r) => r && typeof r === 'object' && Array.isArray(r.da))
      : [],
    progreso: d.progreso && typeof d.progreso === 'object' ? d.progreso : {},
    pistas: d.pistas && typeof d.pistas === 'object' ? d.pistas : {},
    pistas_gl: d.pistas_gl && typeof d.pistas_gl === 'object' ? d.pistas_gl : {},
    avisos: Array.isArray(d.avisos)
      ? d.avisos.filter((a) => a && typeof a === 'object' && typeof a.texto === 'string')
      : [],
    estrellas: normalizarEstrellas(d.estrellas),
    compras: normalizarCompras(d.compras),
    fuentes: normalizarCompras(d.fuentes),
  }
}

function normalizarCompras(crudo: unknown): Record<string, string> {
  const salida: Record<string, string> = {}
  if (crudo && typeof crudo === 'object')
    for (const [k, v] of Object.entries(crudo as Record<string, unknown>)) if (typeof v === 'string') salida[k] = v
  return salida
}

function normalizarEstrellas(crudo: unknown): Desbloqueos['estrellas'] {
  if (!crudo || typeof crudo !== 'object') return undefined
  const e = crudo as Record<string, unknown>
  const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0))
  const precios: Record<string, number> = {}
  if (e.precios && typeof e.precios === 'object')
    for (const [k, v] of Object.entries(e.precios as Record<string, unknown>))
      if (n(v) > 0) precios[claveVigente(k)] = n(v)
  return {
    saldo: n(e.saldo),
    ganadas: n(e.ganadas),
    extra: Math.round(Number(e.extra) || 0),
    gastadas: n(e.gastadas),
    por_nodo: n(e.por_nodo),
    precios,
  }
}

/**
 * CÓMO consiguió ESTE jugador una pieza que ya es suya (10/12): «Comprada», «Ganada en «nodo»», «Regalo» o, si no
 * consta (lo libre desde el principio), «De serie». Sin desbloqueos activos o si la pieza no es suya: ''.
 * Una regla secreta no dice el nodo (no se spoilea el siguiente cofre).
 */
export function comoLaTienes(d: Desbloqueos | null | undefined, clave: string, idioma: 'es' | 'gl' = 'es'): string {
  if (!d?.activos || estaBloqueada(d, clave)) return ''
  const gl = idioma === 'gl'
  const fuente = d.fuentes?.[clave] ?? ''
  if (fuente === 'compra') return gl ? 'Comprada' : 'Comprada'
  if (fuente === 'admin') return gl ? 'Agasallo' : 'Regalo'
  if (fuente.startsWith('regla:')) {
    const regla = d.reglas.find((r) => r.id === fuente.slice(6))
    const nodo = regla?.cuando?.tipo === 'nodo' ? /«(.+)»/.exec(String(regla.texto ?? ''))?.[1] : ''
    if (nodo) return gl ? `Gañada en «${nodo}»` : `Ganada en «${nodo}»`
    return gl ? 'Gañada' : 'Ganada'
  }
  return gl ? 'De serie' : 'De serie'
}

/** Cuánto cuesta comprar una pieza bloqueada (0 = no se compra, sólo se gana o se regala). */
export function precioDe(d: Desbloqueos | null | undefined, clave: string): number {
  return d?.estrellas?.precios?.[clave] ?? 0
}

/** ¿Está bloqueada para este jugador? Los personajes no se bloquean nunca, y sin desbloqueos activos, nada. */
export function estaBloqueada(d: Desbloqueos | null | undefined, clave: string): boolean {
  if (!d || !d.activos || clave.startsWith('mx:')) return false
  if (d.mios.includes(clave)) return false
  return d.bloqueados.includes(clave)
}

/** Las claves que lleva un aspecto: personaje, camiseta, pantalón, pelo, calzado teñido y complementos. */
export function clavesDeAspecto(a: Aspecto): string[] {
  const salida = [claveMx(a.mx), claveRopa(a.top), claveRopa(a.pants), claveHair(a.hair)]
  if (a.shoes > 0) salida.push(claveCalzado(a.shoes))
  if ((a.sole ?? 0) > 0) salida.push(claveCalzado(a.sole ?? 0))
  if ((a.est ?? 0) > 0) salida.push(claveEstilo(a.est ?? 0))
  for (const c of Object.values(a.items)) if (c) salida.push(claveItem(c))
  return [...new Set(salida)]
}

/** 30/11: las piezas de un conjunto (sin personaje ni pelo): lo que se compra con un pack. */
export function clavesDeConjunto(c: Conjunto): string[] {
  const salida = [claveRopa(c.top), claveRopa(c.pants)]
  if (c.est) salida.push(claveEstilo(c.est))
  if (c.shoes) salida.push(claveCalzado(c.shoes))
  if (c.sole) salida.push(claveCalzado(c.sole))
  for (const i of c.items) salida.push(claveItem(i))
  return [...new Set(salida)]
}

/** El precio de un pack: lo que cuestan sus piezas, un 25 % menos (redondeado a favor del jugador). Igual en el servidor. */
export function precioDePack(precios: readonly number[]): number {
  const suma = precios.reduce((s, p) => s + p, 0)
  return suma - Math.floor(suma / 4)
}

/**
 * Lo que costaría el pack de un conjunto a este jugador: sólo lo que aún no tiene. `null` si no es un pack, los
 * desbloqueos están apagados o alguna pieza que falta no se compra (se gana jugando). `precio: 0` = ya lo tiene todo.
 */
export function packDe(
  d: Desbloqueos | null | undefined,
  c: Conjunto
): { claves: string[]; precio: number; sinDescuento: number } | null {
  if (!c.pack || !d?.activos) return null
  const claves = clavesDeConjunto(c).filter((k) => estaBloqueada(d, k))
  const precios = claves.map((k) => precioDe(d, k))
  if (precios.some((p) => p <= 0)) return null
  return { claves, precio: claves.length ? precioDePack(precios) : 0, sinDescuento: precios.reduce((s, p) => s + p, 0) }
}

/**
 * Lo que le falta a este jugador para llevar un conjunto entero, con lo que ya tiene desbloqueado: cuántas piezas
 * están bloqueadas, cuántas estrellas cuestan (las que tienen precio) y si alguna no se compra (sólo se gana).
 * `null` si los desbloqueos están apagados (todo es libre y no hay nada que avisar).
 */
export function faltaDeConjunto(
  a: Aspecto,
  c: Conjunto,
  d: Desbloqueos | null | undefined
): { piezas: number; estrellas: number; sinPrecio: boolean } | null {
  if (!d?.activos) return null
  const faltan = clavesDeAspecto(aplicarConjunto(a, c)).filter((k) => estaBloqueada(d, k))
  const precios = faltan.map((k) => precioDe(d, k))
  return {
    piezas: faltan.length,
    estrellas: precios.reduce((s, p) => s + p, 0),
    sinPrecio: precios.some((p) => p <= 0),
  }
}

/** Lo que lleva puesto y aún no ha ganado: no se puede guardar así. */
export function bloqueadasDeAspecto(a: Aspecto, d: Desbloqueos | null | undefined): string[] {
  return clavesDeAspecto(a).filter((k) => estaBloqueada(d, k))
}

/**
 * «Se consigue: …» de una pieza (vacío si no hay pista), en el idioma de la tienda.
 *
 * El servidor manda `pistas` en castellano y `pistas_gl` en galego (la tienda en
 * galego enseñaba «Se consigue… · o 2 estrellas»). Una copia vieja del móvil no
 * trae `pistas_gl`: entonces, mejor en castellano que sin pista.
 */
export function pistaDe(
  d: Desbloqueos | null | undefined,
  clave: string,
  idioma: 'es' | 'gl' = 'es'
): string {
  const gl = idioma === 'gl' ? (d?.pistas_gl?.[clave] ?? '').trim() : ''
  return gl || (d?.pistas?.[clave] ?? '').trim()
}

/** Cuánto le falta: la regla que la da con más avance (0..1), o null si no hay progreso que contar. */
export function progresoDe(
  d: Desbloqueos | null | undefined,
  clave: string
): { actual: number; meta: number; fraccion: number } | null {
  if (!d) return null
  let mejor: { actual: number; meta: number; fraccion: number } | null = null
  for (const r of d.reglas) {
    if (!r.da.includes(clave)) continue
    const p = d.progreso[r.id]
    if (!p || !(Number(p.meta) > 0)) continue
    const actual = Math.max(0, Number(p.actual) || 0)
    const meta = Number(p.meta)
    const fraccion = Math.min(1, actual / meta)
    if (!mejor || fraccion > mejor.fraccion)
      mejor = { actual: Math.min(actual, meta), meta, fraccion }
  }
  return mejor
}

/** Nombre de una pieza en el idioma de la tienda. */
export function nombreDeClave(clave: string, idioma: 'es' | 'gl'): string {
  const [tipo, valor = ''] = clave.split(':', 2)
  const n = Number(valor)
  if (tipo === 'mx') return MX_NOMBRES[valor as MxId] ?? valor
  if (tipo === 'ropa' && COLORES_DE_ROPA[n])
    return idioma === 'gl' ? COLORES_DE_ROPA[n].gl : COLORES_DE_ROPA[n].es
  if (tipo === 'hair' && COLORES_DE_PELO[n]) {
    const c = COLORES_DE_PELO[n]
    return idioma === 'gl' ? `Pelo ${c.gl.toLowerCase()}` : `Pelo ${c.es.toLowerCase()}`
  }
  if (tipo === 'calzado' && COLORES_DE_CALZADO[n]) {
    const c = COLORES_DE_CALZADO[n]
    return idioma === 'gl' ? `Calzado ${c.gl.toLowerCase()}` : `Calzado ${c.es.toLowerCase()}`
  }
  if (tipo === 'estilo' && ESTILOS_DE_ROPA[n]) {
    const e = ESTILOS_DE_ROPA[n]
    return idioma === 'gl' ? `Camiseta ${e.gl.toLowerCase()}` : `Camiseta ${e.es.toLowerCase()}`
  }
  if (tipo === 'item' && valor in COMPLEMENTOS) {
    const c = COMPLEMENTOS[valor as Complemento]
    return idioma === 'gl' ? c.gl : c.es
  }
  if (tipo === 'gesto') {
    const g = GESTOS.find((x) => x.clip === (GESTOS_RETIRADOS[valor] ?? valor))
    return g ? (idioma === 'gl' ? g.gl : g.es) : valor
  }
  return valor || clave
}

// ---------------------------------------------------------------- copia en el móvil y red

const claveCopia = (usuario: string) => `saga:desbloqueos:${usuario}`
/** La última que se supo en esta sesión (el menú de gestos la lee sin saber de quién es la partida). */
let ultima: Desbloqueos | null = null

export function ultimaConocida(): Desbloqueos | null {
  return ultima
}

export function leerCopia(usuario: string): Desbloqueos | null {
  try {
    const d = normalizarDesbloqueos(
      JSON.parse(window.localStorage.getItem(claveCopia(usuario)) || 'null')
    )
    if (d) ultima = d
    return d
  } catch {
    return null
  }
}

export function guardarCopia(usuario: string, d: Desbloqueos): void {
  ultima = d
  try {
    window.localStorage.setItem(claveCopia(usuario), JSON.stringify(d))
  } catch {
    // Sin almacenamiento: vale la de memoria.
  }
}

/** Avisa a quien muestre candados (tienda, menú de gestos, aviso del mapa) de que hay datos nuevos. */
export const EVENTO_DESBLOQUEOS = 'saga:desbloqueos'

// ---------------------------------------------------------------- compras con estrellas sin red (30/11)

const claveCompras = (usuario: string) => `saga:compras:${usuario}`
const claveDevueltas = (usuario: string) => `saga:compras-devueltas:${usuario}`
/** Avisa a quien enseñe el saldo (tienda, botón del mapa) de que cambió algo de lo comprado sin confirmar. */
export const EVENTO_COMPRAS = 'saga:compras'

function leerLista<T>(clave: string): T[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(clave) || '[]')
    return Array.isArray(v) ? (v as T[]) : []
  } catch {
    return []
  }
}
function guardarLista<T>(clave: string, lista: T[]): void {
  try {
    if (lista.length) window.localStorage.setItem(clave, JSON.stringify(lista.slice(-40)))
    else window.localStorage.removeItem(clave)
  } catch {
    // Sin almacenamiento: la compra sigue en la cola y el servidor la confirma igual.
  }
}

/** Las compras hechas en este móvil que el servidor aún no ha confirmado ni devuelto. */
export function leerCompras(usuario: string): CompraPendiente[] {
  return leerLista<CompraPendiente>(claveCompras(usuario)).filter(
    (c) => c && typeof c.id === 'string' && typeof c.clave === 'string' && Number(c.precio) > 0
  )
}
/** Las devueltas que aún no se han enseñado. */
export function leerDevueltas(usuario: string): CompraDevuelta[] {
  return leerLista<CompraDevuelta>(claveDevueltas(usuario)).filter((x) => x && x.compra)
}
export function olvidarDevueltas(usuario: string): void {
  guardarLista(claveDevueltas(usuario), [])
}

/** Avances (nodos) que aún no han subido: cada uno da `por_nodo` estrellas sin confirmar. */
export async function avancesSinSubir(usuario: string): Promise<number> {
  try {
    const { contarAvancesPendentes } = await import('../../offline/cola')
    return await contarAvancesPendentes(usuario)
  } catch {
    return 0
  }
}

async function idsEnCola(usuario: string): Promise<Set<string> | undefined> {
  try {
    const { getQueuedOfflineEvents } = await import('../../offline/missionPack')
    return new Set((await getQueuedOfflineEvents(usuario)).map((e) => e.id))
  } catch {
    return undefined
  }
}

/**
 * Confirma o devuelve las compras guardadas con lo que sabe el servidor (ver `resolverCompras`). Lo comprado ya lo ha
 * visto quien lo compró: no llega como «nuevo» (si no, el mapa anunciaba «¡Desbloqueado!» lo que se acababa de pagar,
 * como ya se evitó el 27/11 en la compra con red). Devuelve el estado que hay que guardar.
 */
function conciliarCompras(usuario: string, d: Desbloqueos, enCola?: Set<string>): Desbloqueos {
  const lista = leerCompras(usuario)
  if (!lista.length) return d
  const r = resolverCompras(d, lista, enCola)
  if (!r.confirmadas.length && !r.devueltas.length) return d
  guardarLista(claveCompras(usuario), r.vivas)
  if (r.devueltas.length) guardarLista(claveDevueltas(usuario), [...leerDevueltas(usuario), ...r.devueltas])
  window.dispatchEvent(new CustomEvent(EVENTO_COMPRAS))
  const compradas = new Set(r.confirmadas.flatMap((c) => c.claves ?? [c.clave]))
  const vistas = d.nuevos.filter((k) => compradas.has(k))
  if (!vistas.length) return d
  void marcarVisto(usuario, { claves: vistas })
  return { ...d, nuevos: d.nuevos.filter((k) => !compradas.has(k)) }
}

/** Lo de ahora del servidor (y se guarda la copia); sin red o con error, la copia. */
export function pedirDesbloqueos(usuario: string, timeoutMs = 4000, forzar = false): Promise<Desbloqueos | null> {
  if (!usuario) return Promise.resolve(null)
  // 06/12 (datos por acción): abrir y cerrar la tienda, cambiar de pestaña o el aviso del mapa pedían lo mismo una y otra
  // vez. Una sola a la vez y sin repetir en 8 s; con `forzar` (tras una compra o un 409) siempre pregunta.
  const clave = `desbloqueos:${usuario}`
  if (forzar) olvidarUnaALaVez(clave)
  return unaALaVez(clave, () => pedirDesbloqueosDeVerdad(usuario, timeoutMs), 8000)
}

async function pedirDesbloqueosDeVerdad(usuario: string, timeoutMs: number): Promise<Desbloqueos | null> {
  // Lo que está en la cola ANTES de preguntar: lo que ya no esté y el servidor no conozca se perdió (se devuelve).
  const enCola = leerCompras(usuario).length ? await idsEnCola(usuario) : undefined
  const corte = new AbortController()
  const reloj = window.setTimeout(() => corte.abort(), timeoutMs)
  try {
    const res = await fetch(`/api/desbloqueos/${encodeURIComponent(usuario)}`, {
      headers: { Accept: 'application/json' },
      signal: corte.signal,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const crudo = normalizarDesbloqueos(await res.json())
    if (!crudo) throw new Error('sin forma')
    // Antes de guardar la copia: marcarVisto la reescribe sobre la última conocida.
    ultima = crudo
    const d = conciliarCompras(usuario, crudo, enCola)
    guardarCopia(usuario, d)
    window.dispatchEvent(new CustomEvent(EVENTO_DESBLOQUEOS, { detail: d }))
    return d
  } catch {
    return leerCopia(usuario)
  } finally {
    window.clearTimeout(reloj)
  }
}

export type ResultadoDeCompra = { ok: boolean; detalle: string; estado: Desbloqueos | null }

/**
 * Compra con estrellas, con red o sin ella (30/11): la compra se apunta en el móvil y va a la cola de eventos con un
 * id estable; la pieza es tuya «sin confirmar» desde ya. Al subir, el servidor la valida (su saldo, su precio, sin
 * compras dobles) y `pedirDesbloqueos` la confirma o devuelve las estrellas. Nunca deja gastar más de lo disponible.
 * `detalle`: `pendiente` (apuntada), `ya_la_tienes`, `faltan_estrellas`, `no_se_compra` o `transitorio`.
 */
/**
 * Compras en vuelo (10/12): entre mirar «¿ya está apuntada?» y apuntarla hay un `await` (los avances sin subir). Dos
 * toques casi a la vez pasaban los dos la comprobación y se apuntaban DOS compras de la misma pieza: el saldo se veía
 * restado dos veces hasta que el servidor rechazaba la segunda («ya la tienes») y devolvía las estrellas.
 */
const comprasEnVuelo = new Set<string>()

export async function comprarSinRed(
  usuario: string,
  clave: string,
  /** 30/11: un pack (conjunto con descuento): todas sus piezas que faltan por un solo precio. */
  conjunto?: Conjunto
): Promise<ResultadoDeCompra> {
  // Por jugador y no por pieza: dos piezas distintas a la vez también podían gastar más estrellas de las que hay.
  if (comprasEnVuelo.has(usuario)) return { ok: false, detalle: 'transitorio', estado: ultima ?? leerCopia(usuario) }
  comprasEnVuelo.add(usuario)
  try {
    return await comprarSinRedUna(usuario, clave, conjunto)
  } finally {
    comprasEnVuelo.delete(usuario)
  }
}

async function comprarSinRedUna(usuario: string, clave: string, conjunto?: Conjunto): Promise<ResultadoDeCompra> {
  const d = ultima ?? leerCopia(usuario)
  const pack = conjunto ? packDe(d, conjunto) : null
  const precio = conjunto ? (pack?.precio ?? 0) : precioDe(d, clave)
  if (!d?.activos || precio <= 0) return { ok: false, detalle: 'no_se_compra', estado: d }
  const vivas = resolverCompras(d, leerCompras(usuario)).vivas
  const claves = pack ? pack.claves : [clave]
  const yaApuntadas = new Set(vivas.flatMap((c) => c.claves ?? [c.clave]))
  if (claves.every((k) => d.mios.includes(k) || yaApuntadas.has(k)))
    return { ok: true, detalle: 'ya_la_tienes', estado: d }
  if (claves.some((k) => yaApuntadas.has(k))) return { ok: false, detalle: 'transitorio', estado: d }
  if (!puedeComprar(monedero(d, vivas, await avancesSinSubir(usuario)), precio))
    return { ok: false, detalle: 'faltan_estrellas', estado: d }
  const compra: CompraPendiente = {
    id: `${usuario}:estrellas_compra:${clave}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
    clave,
    precio,
    ms: Date.now(),
    ...(pack ? { claves } : null),
  }
  guardarLista(claveCompras(usuario), [...leerCompras(usuario), compra])
  try {
    const { encolar, subir } = await import('../../offline/cola')
    const payload = conjunto ? { pack: conjunto.pack as string, precio } : { clave, precio }
    await encolar({ user: usuario, type: 'estrellas_compra', payload, id: compra.id, source: 'tienda' })
    // Con red sube ya (y se confirma en un momento); sin red, cuando vuelva, con el resto de la cola.
    void subir(usuario)
      .then(() => pedirDesbloqueos(usuario, 4000, true))
      .catch(() => undefined)
  } catch {
    guardarLista(
      claveCompras(usuario),
      leerCompras(usuario).filter((c) => c.id !== compra.id)
    )
    return { ok: false, detalle: 'transitorio', estado: d }
  }
  window.dispatchEvent(new CustomEvent(EVENTO_COMPRAS))
  return { ok: true, detalle: 'pendiente', estado: d }
}

/**
 * La compra directa de antes (sólo con red, sin cola). Se queda para quien la llame todavía; la tienda usa
 * `comprarSinRed`.
 */
export async function comprarPieza(usuario: string, clave: string): Promise<ResultadoDeCompra> {
  const corte = new AbortController()
  const reloj = window.setTimeout(() => corte.abort(), 8000)
  try {
    const res = await fetch('/api/desbloqueos/comprar', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ user: usuario, clave }),
      signal: corte.signal,
    })
    const cuerpo = (await res.json().catch(() => null)) as {
      status?: string
      detail?: string
      comprada?: boolean
      estado?: unknown
    } | null
    const crudo = normalizarDesbloqueos(cuerpo?.estado)
    const comprada = (res.ok && cuerpo?.status === 'ok' && cuerpo.comprada !== false) || cuerpo?.detail === 'ya_la_tienes'
    // 27/11: lo que acabas de comprar ya lo has visto. Llegaba como «nuevo» y, al cerrar la tienda, el mapa anunciaba
    // «¡Desbloqueado!» la pieza que acababas de pagar (la tienda ya dijo «Ya es tuya»).
    const estado = crudo && comprada ? { ...crudo, nuevos: crudo.nuevos.filter((k) => k !== clave) } : crudo
    if (estado) {
      guardarCopia(usuario, estado)
      window.dispatchEvent(new CustomEvent(EVENTO_DESBLOQUEOS, { detail: estado }))
    }
    if (comprada && crudo?.nuevos.includes(clave)) void marcarVisto(usuario, { claves: [clave] })
    // `comprada: false` = el servidor no cobró ni dio nada (antes se daba por buena y decía «Ya es tuya»).
    if (res.ok && cuerpo?.status === 'ok') {
      return cuerpo.comprada === false ? { ok: false, detalle: 'no_concedida', estado } : { ok: true, detalle: '', estado }
    }
    // 13/11: «ya la tienes» es que el POST anterior llegó y se cobró pero su respuesta se perdió: la pieza ya es suya.
    if (cuerpo?.detail === 'ya_la_tienes') return { ok: true, detalle: 'ya_la_tienes', estado }
    // 401/403/429/5xx no dicen que la pieza no se pueda comprar: es de ahora, se reintenta.
    if (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500) {
      return { ok: false, detalle: 'transitorio', estado }
    }
    return { ok: false, detalle: cuerpo?.detail || `http_${res.status}`, estado }
  } catch {
    // Cortó por tiempo o sin red: el servidor pudo cobrar y perderse la respuesta. Antes de decir «sin cobertura» se
    // mira el estado (con corte propio); si la pieza ya consta como suya, la compra salió bien.
    const actual = await pedirDesbloqueos(usuario, 3000, true).catch(() => null)
    if (actual?.mios?.includes(clave)) return { ok: true, detalle: 'ya_la_tienes', estado: actual }
    return { ok: false, detalle: 'sin_red', estado: null }
  } finally {
    window.clearTimeout(reloj)
  }
}

/** Marca vistas piezas nuevas o avisos. Sin red se pierde (se volverá a enseñar, que es lo seguro). */
export async function marcarVisto(
  usuario: string,
  que: { claves?: string[]; avisos?: number[] }
): Promise<void> {
  // La copia deja de tenerlos ya: no se repite el aviso mientras llega la respuesta.
  const d = ultima
  if (d) {
    const vistas = new Set(que.claves ?? [])
    const avisos = new Set(que.avisos ?? [])
    guardarCopia(usuario, {
      ...d,
      nuevos: que.claves ? d.nuevos.filter((k) => !vistas.has(k)) : d.nuevos,
      avisos: que.avisos ? d.avisos.filter((a) => !avisos.has(a.id)) : d.avisos,
    })
  }
  try {
    await fetch('/api/desbloqueos/visto', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ user: usuario, ...que }),
    })
  } catch {
    // Sin red: se volverá a enseñar la próxima vez.
  }
}
