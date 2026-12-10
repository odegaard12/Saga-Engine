/**
 * El carril de avisos del mapa (30/11, el organizador: «se pisan y quedan mal integrados»).
 *
 * Antes cada aviso se colocaba solo, con su `top` y su `z-index`: el chip de cobertura (114 px, a la derecha) se montaba
 * sobre «Faltan personajes» (112 px, centrado), la caja de «sin espacio» (200 px) tapaba la brújula y la de nodos no
 * aceptados (64 px) asomaba por debajo de la barra de misión. Ahora todos van a UN carril bajo la barra (CarrilDeAvisos.tsx):
 * una columna con separación fija, a la izquierda de la brújula, donde nadie comparte sitio con nadie.
 *
 * Aquí sólo la decisión, pura (sin React) para probarla en Node: qué avisos se ven y en qué orden.
 *  - Por prioridad: lo que pide una acción arriba; el estado de la red y los personajes, abajo.
 *  - Uno por grupo: los que dicen lo mismo («sin cobertura» del chip, la caja de lo guardado y el de personajes sin red)
 *    no salen juntos; se ve el de más prioridad y los demás esperan a que se vaya.
 *  - Como mucho `MAX_EN_CARRIL` a la vez; los demás esperan su turno (no se pierden: salen cuando se va uno).
 */

export type AvisoDelCarril = {
  id: string
  prioridad: number
  /** Avisos que dicen lo mismo comparten grupo: de cada grupo sólo se ve uno. */
  grupo?: string
}

/** Menor = más arriba y antes. */
export const PRIORIDAD_EN_CARRIL = {
  sinEspacio: 10,
  nodosNoAceptados: 20,
  fotosFallidas: 30,
  carteles: 40,
  tiempo: 50,
  desbloqueos: 55,
  loGuardado: 60,
  cobertura: 70,
  personajes: 80,
} as const

/** «Sin cobertura» lo dicen tres avisos; con uno basta. */
export const GRUPO_SIN_RED = 'sin-red'

export const MAX_EN_CARRIL = 3

/**
 * Hueco que el carril deja a su derecha en el móvil: la brújula (20 px del borde + 48 de ancho mínimo) y 8 de aire.
 * Lo comprueba tests/test_carril_de_avisos.py contra BrujulaMini.tsx.
 */
export const RESERVA_DERECHA_MOVIL = 76
export const RESERVA_DERECHA_ESCRITORIO = 72
/** Separación entre avisos del carril. */
export const SEPARACION_CARRIL = 6

/** Los ids que se ven, de arriba abajo. */
export function repartirCarril(avisos: readonly AvisoDelCarril[], max: number = MAX_EN_CARRIL): string[] {
  const ordenados = [...avisos].sort((a, b) => a.prioridad - b.prioridad || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const grupos = new Set<string>()
  const visibles: string[] = []
  for (const aviso of ordenados) {
    if (visibles.length >= Math.max(0, max)) break
    if (aviso.grupo) {
      if (grupos.has(aviso.grupo)) continue
      grupos.add(aviso.grupo)
    }
    visibles.push(aviso.id)
  }
  return visibles
}
