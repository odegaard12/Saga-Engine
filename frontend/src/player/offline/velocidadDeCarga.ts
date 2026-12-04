/**
 * 04/12 (incidente 6.12.23): la barra de la pantalla de carga «se quedaba parada» 25 % muchísimo rato: con la caché de
 * Cloudflare fría cada lote (~2,3 MB) bajaba del origen en ~16 s y el porcentaje sólo avanzaba al cerrar un lote. Aquí,
 * lo que hace falta para decir la verdad: la velocidad ACTUAL (por bytes recibidos, también dentro de cada lote), el
 * tiempo que queda a ese ritmo y cuándo es tan baja que merece un aviso. Puro: sin red ni DOM, se prueba entero.
 */

/** Ventana con la que se mide la velocidad «de ahora». */
export const VENTANA_DE_VELOCIDAD_MS = 8000
/** Por debajo de esto (~1,2 Mbit/s) la descarga entera tarda más de lo razonable. */
export const VELOCIDAD_LENTA_BPS = 150_000
/** Cuánto tiene que durar la lentitud, y cuánto tiene que quedar, para avisar (no por un bache). */
export const LENTA_DESDE_MS = 15000
export const LENTA_SI_QUEDA_MS = 5 * 60 * 1000

export interface MedidorDeVelocidad {
  /** Apunta los bytes recibidos EN TOTAL hasta `ahoraMs`. */
  registrar(bytesTotales: number, ahoraMs: number): void
  /** Bytes por segundo en la ventana, o `null` si aún no hay con qué (menos de 2 s de muestras). */
  bps(ahoraMs: number): number | null
}

export function crearMedidorDeVelocidad(ventanaMs = VENTANA_DE_VELOCIDAD_MS): MedidorDeVelocidad {
  const muestras: Array<[number, number]> = [] // [ms, bytes totales]
  return {
    registrar(bytesTotales, ahoraMs) {
      muestras.push([ahoraMs, bytesTotales])
      while (muestras.length > 2 && ahoraMs - muestras[1][0] >= ventanaMs) muestras.shift()
    },
    bps(ahoraMs) {
      if (muestras.length < 2) return null
      const [t0, b0] = muestras[0]
      const [t1, b1] = muestras[muestras.length - 1]
      if (ahoraMs - t0 > 4 * ventanaMs) return 0 // no llega nada desde hace rato
      if (t1 - t0 < 2000) return null
      return Math.max(0, ((b1 - b0) * 1000) / (t1 - t0))
    },
  }
}

/** Cuánto queda a la velocidad de ahora; `null` si no se sabe (sin velocidad o parada). */
export function restanteSegunVelocidad(bytesQueFaltan: number, bps: number | null): number | null {
  if (bps === null || bps < 1000 || bytesQueFaltan <= 0) return null
  return (bytesQueFaltan * 1000) / bps
}

/** El aviso de «va lenta»: lentitud sostenida y mucho por bajar todavía. */
export function crearDetectorDeLentitud() {
  let desde: number | null = null
  return (bps: number | null, restanteMs: number | null, ahoraMs: number): boolean => {
    const lenta = bps !== null && bps < VELOCIDAD_LENTA_BPS && (restanteMs === null || restanteMs > LENTA_SI_QUEDA_MS)
    if (!lenta) {
      desde = null
      return false
    }
    if (desde === null) desde = ahoraMs
    return ahoraMs - desde >= LENTA_DESDE_MS
  }
}

/**
 * Cuántos lotes a la vez, a tientas: de 2 a 6, subiendo de uno en uno cada `CADA_MS` si lo último ayudó (el caudal creció
 * un 15 %) y volviendo atrás —sin volver a probar en un minuto— si no. Con el origen lento (la subida de casa) más lotes
 * no suben el caudal y se queda donde estaba; con Cloudflare caliente y buena red, sube.
 */
export const LOTES_MINIMO = 2
export const LOTES_MAXIMO = 6
export const SONDEO_CADA_MS = 15000
export const SIN_SONDEAR_TRAS_VOLVER_MS = 60000

export function crearControlDeLotes(inicial = 4) {
  let nivel = inicial
  let ultimaMedida = 0
  let anterior: { nivel: number; bps: number } | null = null
  let sinSondearHasta = 0
  return {
    nivel: () => nivel,
    /** Para quien baja el nivel por su cuenta (una parada con red): que el sondeo no lo suba de golpe. */
    bajar(a: number, ahoraMs: number) {
      nivel = Math.max(LOTES_MINIMO, Math.min(nivel, a))
      anterior = null
      sinSondearHasta = ahoraMs + SIN_SONDEAR_TRAS_VOLVER_MS
    },
    /** Se llama a menudo con la velocidad de ahora; devuelve el nivel que toca. */
    tick(bps: number | null, ahoraMs: number): number {
      if (ultimaMedida === 0) ultimaMedida = ahoraMs
      if (bps === null || ahoraMs - ultimaMedida < SONDEO_CADA_MS) return nivel
      ultimaMedida = ahoraMs
      if (anterior) {
        const ayudo = bps >= anterior.bps * 1.15
        if (!ayudo) {
          nivel = anterior.nivel
          sinSondearHasta = ahoraMs + SIN_SONDEAR_TRAS_VOLVER_MS
        }
        anterior = null
        return nivel
      }
      if (nivel < LOTES_MAXIMO && ahoraMs >= sinSondearHasta && bps > 0) {
        anterior = { nivel, bps }
        nivel += 1
      }
      return nivel
    },
  }
}
