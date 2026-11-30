import type { DesbloqueosDelJugador as Desbloqueos } from '../../../types/player'

/**
 * Las estrellas sin red (30/11/2026, tienda nueva). Lógica pura: lo que se guarda y se manda está en desbloqueosTienda.ts.
 *
 * - CONFIRMADAS: el saldo que dio el servidor la última vez (la copia del móvil).
 * - SIN CONFIRMAR: lo ganado en nodos que aún no han subido (`por_nodo` por cada avance en la cola) menos lo gastado en
 *   compras que aún no ha visto el servidor.
 * - DISPONIBLE: confirmadas + sin confirmar, nunca por debajo de 0. No se puede comprar nada que cueste más.
 *
 * Cada compra va a la cola con un id estable (el mismo en cada reintento). El servidor la valida al llegar (saldo y
 * precio suyos) y su respuesta vuelve en `compras` del estado: `ok` la confirma; otra cosa la devuelve.
 */

export type CompraPendiente = {
  id: string
  clave: string
  precio: number
  ms: number
  /** Un pack (conjunto con descuento): todas las piezas que compra. */
  claves?: string[]
}
export type CompraDevuelta = { compra: CompraPendiente; motivo: string }

export type Monedero = {
  confirmadas: number
  ganadasSinConfirmar: number
  gastoSinConfirmar: number
  disponible: number
  /** Ganadas en total (para el camino de premios): las del servidor, lo regalado y lo de los nodos sin subir. */
  ganadasEnTotal: number
}

const n0 = (v: unknown) => Math.max(0, Math.round(Number(v) || 0))

/**
 * Qué ha sido de cada compra guardada: confirmada (el servidor dijo `ok`, o la pieza ya consta como suya), devuelta (el
 * servidor dijo que no, o ya no está en la cola y el servidor no la vio nunca) o aún viva.
 *
 * `enCola`: los ids que había en la cola ANTES de pedir el estado al servidor. Sin él no se da ninguna por perdida.
 */
export function resolverCompras(
  d: Desbloqueos | null | undefined,
  lista: readonly CompraPendiente[],
  enCola?: ReadonlySet<string>
): { vivas: CompraPendiente[]; confirmadas: CompraPendiente[]; devueltas: CompraDevuelta[] } {
  const salida = {
    vivas: [] as CompraPendiente[],
    confirmadas: [] as CompraPendiente[],
    devueltas: [] as CompraDevuelta[],
  }
  for (const compra of lista) {
    const dicho = d?.compras?.[compra.id]
    if (dicho === 'ok') salida.confirmadas.push(compra)
    else if (dicho) salida.devueltas.push({ compra, motivo: dicho })
    else if (d && (compra.claves ?? [compra.clave]).every((k) => d.mios.includes(k))) salida.confirmadas.push(compra)
    else if (enCola && !enCola.has(compra.id)) salida.devueltas.push({ compra, motivo: 'perdida' })
    else salida.vivas.push(compra)
  }
  return salida
}

export function monedero(
  d: Desbloqueos | null | undefined,
  vivas: readonly CompraPendiente[],
  avancesSinSubir: number
): Monedero {
  const e = d?.estrellas
  const confirmadas = n0(e?.saldo)
  const ganadasSinConfirmar = n0(avancesSinSubir) * n0(e?.por_nodo)
  const gastoSinConfirmar = vivas.reduce((s, c) => s + n0(c.precio), 0)
  return {
    confirmadas,
    ganadasSinConfirmar,
    gastoSinConfirmar,
    disponible: Math.max(0, confirmadas + ganadasSinConfirmar - gastoSinConfirmar),
    ganadasEnTotal: n0(e?.ganadas) + n0(e?.extra) + ganadasSinConfirmar,
  }
}

/** ¿Llega para esto? Nunca se gasta más de lo que se tiene (ni lo que cuesta 0, que no se compra). */
export function puedeComprar(m: Monedero, precio: number): boolean {
  return precio > 0 && precio <= m.disponible
}

/** El estado con lo comprado sin confirmar ya como tuyo (se puede llevar y guardar mientras sube). */
export function conCompras(
  d: Desbloqueos | null,
  vivas: readonly CompraPendiente[]
): Desbloqueos | null {
  if (!d || !vivas.length) return d
  return { ...d, mios: [...new Set([...d.mios, ...vivas.flatMap((c) => c.claves ?? [c.clave])])] }
}

// ---------------------------------------------------------------- camino de premios

export type PasoDelCamino = {
  n: number
  claves: string[]
  /** Ya llegaste (contando lo ganado sin subir). */
  alcanzado: boolean
  /** El servidor ya te lo dio. */
  confirmado: boolean
}

/** Los premios por estrellas GANADAS (reglas `estrellas_ganadas`), de menos a más. */
export function caminoDePremios(
  d: Desbloqueos | null | undefined,
  ganadasEnTotal: number
): PasoDelCamino[] {
  if (!d?.activos) return []
  return d.reglas
    .filter((r) => r.cuando?.tipo === 'estrellas_ganadas' && Number(r.cuando.n) > 0)
    .map((r) => ({
      n: Number(r.cuando.n),
      claves: [...r.da],
      alcanzado: ganadasEnTotal >= Number(r.cuando.n),
      confirmado: r.da.every((k) => d.mios.includes(k)),
    }))
    .sort((a, b) => a.n - b.n)
}

/** Lo próximo que se desbloquea (o null si ya está todo). */
export function siguientePremio(camino: readonly PasoDelCamino[]): PasoDelCamino | null {
  return camino.find((p) => !p.alcanzado) ?? null
}

// ---------------------------------------------------------------- procedencia de los complementos

export type Procedencia = 'tienda' | 'ruta' | 'grupo' | 'secreto'

/**
 * De dónde sale una pieza, por las reglas que la dan: de grupo (juego de grupo), secreta (cofre escondido), de la
 * ruta (cualquier otra regla que se cumple jugando) o de la tienda (libre o con estrellas).
 */
export function procedenciaDe(d: Desbloqueos | null | undefined, clave: string): Procedencia {
  if (!d?.activos) return 'tienda'
  const tipos = d.reglas
    .filter((r) => r.da.includes(clave))
    .map((r) => String(r.cuando?.tipo ?? ''))
  if (tipos.includes('juego_grupo')) return 'grupo'
  if (tipos.includes('secreto')) return 'secreto'
  if (tipos.some((t) => t && t !== 'regalo_admin')) return 'ruta'
  return 'tienda'
}
