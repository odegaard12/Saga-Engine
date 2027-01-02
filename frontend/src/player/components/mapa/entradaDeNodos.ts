/**
 * 10/12 (el organizador: «los nodos en 3D aparecen bruscamente al ampliar; en 2D tardan y se ven raros»): cuando los nodos cambian
 * de forma (el grupo de lejos se abre en sus postes al cruzar z13, o la moneda 2D pasa a poste 3D y al revés) salen con un fundido
 * en vez de saltar de golpe.
 * 11/12 (el organizador: «la animación al aparecer los nodos entre 2D y 3D, más lenta»): ~600 ms con una curva suave (entra y se
 * asienta, sin arranque seco), y el cambio 2D <-> 3D es un CRUCE: lo que se va (la moneda, o el poste) se desvanece mientras entra
 * lo otro, así nunca hay un instante sin nodos.
 *
 * Son dos estados globales del estilo, 0-1: `entradaNodos` multiplica la opacidad de las capas que quedan encendidas
 * (`conEntradaDeNodos`) y `salidaNodos` la de las que se apagan durante el cruce (`conSalidaDeNodos`; en reposo vale 0, así que
 * ahí no hacen falta). Cambiarlos es una propiedad de pintura (sin rehacer teselas ni símbolos, salvo que la misma propiedad lea también datos de cada punto: entonces rehace la fuente) y el mapa lo aplica en su siguiente
 * fotograma. Sólo opacidad: el tamaño por zoom ya es continuo (TAMANO_NODOS) y animarlo rehacería los símbolos en cada fotograma.
 * Con «menos movimiento» o el modo ahorro (`html.saga-ahorro`) no hay fundido: sale directo, como antes.
 */
import type * as maplibregl from 'maplibre-gl'

export const ESTADO_ENTRADA_NODOS = 'entradaNodos'
export const ESTADO_SALIDA_NODOS = 'salidaNodos'
/** La entrada de lo que va pintado en el suelo (ver `ENTRADA_SIN_CRUCE`). */
export const ESTADO_ENTRADA_SUELO = 'entradaSuelo'
export const DURACION_ENTRADA_NODOS_MS = 600
/** Lo que tarda en irse lo que había antes de cambiar qué nodos se ven (`cambiarConFundido`). */
export const SALIDA_PREVIA_MS = 220

/** 1 salvo mientras dura el fundido; sin el estado (estilo a medio montar) también 1. */
export const ENTRADA_NODOS = ['coalesce', ['global-state', ESTADO_ENTRADA_NODOS], 1] as unknown as maplibregl.ExpressionSpecification

/** La opacidad de una capa de nodos (número o expresión) por el fundido de entrada. */
export const conEntradaDeNodos = (valor: number | maplibregl.ExpressionSpecification): maplibregl.ExpressionSpecification =>
  ['*', ENTRADA_NODOS, valor] as unknown as maplibregl.ExpressionSpecification

/** 0 en reposo; durante un cruce 2D <-> 3D, lo que queda por irse (1 - la entrada) de lo que se apaga. */
export const SALIDA_NODOS = ['coalesce', ['global-state', ESTADO_SALIDA_NODOS], 0] as unknown as maplibregl.ExpressionSpecification

/** La opacidad de una capa de nodos que SE APAGA en un cruce (número o expresión) por lo que queda de ella. */
export const conSalidaDeNodos = (valor: number | maplibregl.ExpressionSpecification): maplibregl.ExpressionSpecification =>
  ['*', SALIDA_NODOS, valor] as unknown as maplibregl.ExpressionSpecification

/**
 * 16/12: la entrada para lo que NO cambia en un cruce 2D <-> 3D (el radio de entrada del suelo, que está en los dos modos): `entrada + salida`
 * vale siempre 1 durante el cruce (k + (1 - k)) y `entrada` sola en un fundido normal. Con `ENTRADA_NODOS` a secas, el radio se hundía a 0 y volvía a subir
 * en cada cruce (un parpadeo); sin nada, salía de golpe mientras los nodos hacían su fundido.
 * 02/01: con su propio estado (`entradaDelSuelo`), que en un cruce no cambia. Leyendo los otros dos daba lo mismo, pero cada fotograma del paso
 * a 3D rehacía las teselas del radio y repintaba todo el suelo.
 */
export const ENTRADA_SIN_CRUCE = ['coalesce', ['global-state', ESTADO_ENTRADA_SUELO], 1] as unknown as maplibregl.ExpressionSpecification
/** `entrada + salida`, sin los restos de coma flotante (en un cruce tiene que ser 1 exacto: el mapa sólo trabaja si cambia). */
export const entradaDelSuelo = (k: number, salida: number): number => Math.min(1, Math.round((k + salida) * 1e4) / 1e4)
export const conEntradaSinCruce = (valor: number | maplibregl.ExpressionSpecification): maplibregl.ExpressionSpecification =>
  ['*', ENTRADA_SIN_CRUCE, valor] as unknown as maplibregl.ExpressionSpecification

/** ¿Esta opacidad (la que devuelve `getPaintProperty`) es la de una capa que se está yendo en un cruce? */
export const opacidadSaliendo = (opacidad: unknown): boolean => JSON.stringify(opacidad ?? null).includes(ESTADO_SALIDA_NODOS)

/** ¿Esta opacidad (la que devuelve `getPaintProperty`) es la de una capa apagada? 0, o 0 con el fundido de entrada. */
export const opacidadApagada = (opacidad: unknown): boolean => opacidad === 0 || JSON.stringify(opacidad) === JSON.stringify(conEntradaDeNodos(0))

/** Quíntica suave (smootherstep): arranca y se asienta sin parón, ni al principio ni al final (0 → 0, 1 → 1). */
export function curvaDeEntrada(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * x * (x * (x * 6 - 15) + 10)
}

export type DependenciasDeLaEntrada = {
  /** `k`: lo que ha entrado (0-1); `salida`: lo que queda de lo que se apaga (1 - k en un cruce, siempre 0 si no). */
  poner: (k: number, salida: number) => void
  /** Al acabar el fundido (las capas que se apagaban pasan a «apagadas» de verdad). */
  alAcabar?: () => void
  ahora: () => number
  pedirFotograma: (f: () => void) => unknown
  reducido: () => boolean
  ahorro: () => boolean
}

export function crearEntradaDeNodos(deps: DependenciasDeLaEntrada) {
  let inicio = 0
  let corriendo = false
  let cruce = false
  /** Lo último que se puso (0-1), para que la salida parta de ahí. */
  let kActual = 1
  /** Cada arranque invalida los pasos que ya estaban pedidos (un solo bucle vivo). */
  let generacion = 0
  let saliendo = false
  let aplicarPendiente: (() => void) | null = null
  const poner = (k: number, salida: number) => {
    kActual = k
    deps.poner(k, salida)
  }
  const paso = (mia: number) => {
    if (mia !== generacion) return
    const t = (deps.ahora() - inicio) / DURACION_ENTRADA_NODOS_MS
    const k = t >= 1 ? 1 : curvaDeEntrada(t)
    poner(k, cruce ? 1 - k : 0)
    if (t >= 1) {
      corriendo = false
      cruce = false
      deps.alAcabar?.()
    } else deps.pedirFotograma(() => paso(mia))
  }
  // 16/12 (el dueño: «los números de nodo se dividen y luego los nodos aparecen de golpe»): cuando cambia QUÉ nodos hay (los grupos de lejos se parten o se
  // juntan, el grupo se abre en postes), lo que había se desvanece (`SALIDA_PREVIA_MS`), se cambian los datos con todo apagado y lo nuevo sale como siempre
  // (`DURACION_ENTRADA_NODOS_MS`): nunca un salto, ni un instante con los dos a la vez.
  const pasoDeSalida = (desde: number, k0: number, mia: number) => {
    if (mia !== generacion) return
    const t = (deps.ahora() - desde) / SALIDA_PREVIA_MS
    if (t < 1) {
      poner(k0 * (1 - curvaDeEntrada(t)), 0)
      deps.pedirFotograma(() => pasoDeSalida(desde, k0, mia))
      return
    }
    saliendo = false
    const aplicar = aplicarPendiente
    aplicarPendiente = null
    poner(0, 0)
    aplicar?.()
    generacion += 1
    inicio = deps.ahora()
    cruce = false
    corriendo = true
    const nueva = generacion
    deps.pedirFotograma(() => paso(nueva))
  }
  return {
    /** Cambia los nodos con fundido de salida y de entrada: `aplicar` se llama con todo apagado. Una llamada nueva en plena salida sólo cambia lo que se aplica. */
    cambiarConFundido(aplicar: () => void): void {
      if (deps.reducido() || deps.ahorro()) {
        aplicar()
        return
      }
      aplicarPendiente = aplicar
      if (saliendo) return
      saliendo = true
      generacion += 1
      pasoDeSalida(deps.ahora(), kActual, generacion)
    },
    /**
     * Empieza (o reempieza) el fundido: los nodos nuevos salen de 0 a 1. Con `conCruce` (2D <-> 3D), lo que se apaga baja de 1 a 0 a
     * la vez. Devuelve si hay fundido (con «menos movimiento» o ahorro no: entonces nada se cruza, sale directo).
     */
    arrancar(conCruce = false): boolean {
      if (deps.reducido() || deps.ahorro()) return false
      if (saliendo && !conCruce) return true // la salida previa ya lo traerá de 0 a 1
      if (saliendo) {
        // un cruce 2D <-> 3D en plena salida: se aplica ya lo pendiente y sigue el cruce
        saliendo = false
        generacion += 1
        corriendo = false
        const aplicar = aplicarPendiente
        aplicarPendiente = null
        aplicar?.()
      }
      inicio = deps.ahora()
      cruce = cruce || conCruce
      poner(0, cruce ? 1 : 0)
      if (!corriendo) {
        corriendo = true
        generacion += 1
        const mia = generacion
        deps.pedirFotograma(() => paso(mia))
      }
      return cruce
    },
  }
}
