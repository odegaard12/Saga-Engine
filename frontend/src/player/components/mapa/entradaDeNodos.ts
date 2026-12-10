/**
 * 10/12 (el organizador: «los nodos en 3D aparecen bruscamente al ampliar; en 2D tardan y se ven raros»): cuando los nodos cambian
 * de forma (el grupo de lejos se abre en sus postes al cruzar z13, o la moneda 2D pasa a poste 3D y al revés) salen con un fundido
 * breve de 260 ms en vez de saltar de golpe.
 *
 * Es el estado global del estilo `entradaNodos` (0-1) que multiplica la opacidad de las capas de nodos (`conEntradaDeNodos`):
 * cambiarlo es una propiedad de pintura (sin rehacer teselas ni símbolos) y el mapa lo aplica en su siguiente fotograma. Sólo
 * opacidad: el tamaño por zoom ya es continuo (TAMANO_NODOS) y animarlo rehacería los símbolos en cada fotograma.
 * Con «menos movimiento» o el modo ahorro (`html.saga-ahorro`) no hay fundido: sale directo, como antes.
 */
import type * as maplibregl from 'maplibre-gl'

export const ESTADO_ENTRADA_NODOS = 'entradaNodos'
export const DURACION_ENTRADA_NODOS_MS = 260

/** 1 salvo mientras dura el fundido; sin el estado (estilo a medio montar) también 1. */
export const ENTRADA_NODOS = ['coalesce', ['global-state', ESTADO_ENTRADA_NODOS], 1] as unknown as maplibregl.ExpressionSpecification

/** La opacidad de una capa de nodos (número o expresión) por el fundido de entrada. */
export const conEntradaDeNodos = (valor: number | maplibregl.ExpressionSpecification): maplibregl.ExpressionSpecification =>
  ['*', ENTRADA_NODOS, valor] as unknown as maplibregl.ExpressionSpecification

/** ¿Esta opacidad (la que devuelve `getPaintProperty`) es la de una capa apagada? 0, o 0 con el fundido de entrada. */
export const opacidadApagada = (opacidad: unknown): boolean => opacidad === 0 || JSON.stringify(opacidad) === JSON.stringify(conEntradaDeNodos(0))

/** Cúbica de salida: arranca rápido y se asienta sin parón (0 → 0, 1 → 1). */
export function curvaDeEntrada(t: number): number {
  const u = 1 - Math.min(1, Math.max(0, t))
  return 1 - u * u * u
}

export type DependenciasDeLaEntrada = {
  poner: (k: number) => void
  ahora: () => number
  pedirFotograma: (f: () => void) => unknown
  reducido: () => boolean
  ahorro: () => boolean
}

export function crearEntradaDeNodos(deps: DependenciasDeLaEntrada) {
  let inicio = 0
  let corriendo = false
  const paso = () => {
    const t = (deps.ahora() - inicio) / DURACION_ENTRADA_NODOS_MS
    deps.poner(t >= 1 ? 1 : curvaDeEntrada(t))
    if (t >= 1) corriendo = false
    else deps.pedirFotograma(paso)
  }
  return {
    /** Empieza (o reempieza) el fundido: los nodos nuevos salen de 0 a 1. */
    arrancar() {
      if (deps.reducido() || deps.ahorro()) return
      inicio = deps.ahora()
      deps.poner(0)
      if (!corriendo) {
        corriendo = true
        deps.pedirFotograma(paso)
      }
    },
  }
}
