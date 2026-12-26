/**
 * El reloj que comparten los nodos y las pegatinas QR (26/12).
 *
 * Dentro de una misma carga de la app el tiempo se mide con `performance.now()`, que no salta (revisión 19/10): la
 * hora del sistema sí, y la corrección automática al recuperar cobertura, en mitad de un nodo, sumaba o restaba ese
 * salto. El instante guardado (hora del sistema) sólo se usa para seguir tras una recarga.
 */
const anclas = new Map<string, number>()

function monotono(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

/**
 * Lo contado hasta que se salió de la app, guardado: cerrarla, atrasar la hora y volver a abrirla recortaba el tiempo
 * del nodo. Tras recargar nunca se baja de ahí.
 */
const CLAVE_CONTADO = 'saga:reloj-contado'

function leerContado(): Record<string, number> {
  try {
    const crudo = JSON.parse(window.localStorage.getItem(CLAVE_CONTADO) || '{}') as unknown
    return crudo && typeof crudo === 'object' ? (crudo as Record<string, number>) : {}
  } catch {
    return {}
  }
}

function guardarContado(contado: Record<string, number>): void {
  try {
    if (Object.keys(contado).length) window.localStorage.setItem(CLAVE_CONTADO, JSON.stringify(contado))
    else window.localStorage.removeItem(CLAVE_CONTADO)
  } catch {
    // Sin almacenamiento, como antes: manda la hora del sistema.
  }
}

/**
 * Pero el reloj interno se PARA mientras el móvil duerme (Android con la pantalla apagada): sin esto, bloquear la
 * pantalla congelaba el reloj del nodo, que es justo la trampa que este fichero evita. Al volver a la app se suma lo
 * que pasó fuera según la hora del sistema (sólo si es más, y con tope: un cambio de hora no regala ni quita horas).
 */
const TOPE_FUERA_MS = 12 * 60 * 60 * 1000
let fueraDesde: { pared: number; interno: number } | null = null
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      fueraDesde = { pared: Date.now(), interno: monotono() }
      if (anclas.size) {
        const contado = leerContado()
        for (const [k, ancla] of anclas) contado[k] = Math.round(monotono() - ancla)
        guardarContado(contado)
      }
      return
    }
    if (!fueraDesde) return
    const dormido = Math.min(TOPE_FUERA_MS, Date.now() - fueraDesde.pared) - (monotono() - fueraDesde.interno)
    fueraDesde = null
    if (dormido <= 0) return
    for (const [k, ancla] of anclas) anclas.set(k, ancla - dormido)
  })
}

/** Empieza a contar `k` desde ahora mismo. */
export function anclarAhora(k: string): void {
  olvidarAnclas((otra) => otra === k)
  anclas.set(k, monotono())
}

/** Milisegundos de `k`, abierto en `inicio` (hora del sistema, sólo cuenta en la primera lectura tras recargar). */
export function transcurrido(k: string, inicio: number): number {
  let ancla = anclas.get(k)
  if (ancla === undefined) {
    ancla = monotono() - Math.max(0, Date.now() - inicio, Number(leerContado()[k]) || 0)
    anclas.set(k, ancla)
  }
  return Math.max(0, monotono() - ancla)
}

export function olvidarAnclas(cuales: (k: string) => boolean): void {
  for (const k of [...anclas.keys()]) if (cuales(k)) anclas.delete(k)
  if (typeof window === 'undefined') return
  const contado = leerContado()
  const quedan = Object.fromEntries(Object.entries(contado).filter(([k]) => !cuales(k)))
  if (Object.keys(quedan).length !== Object.keys(contado).length) guardarContado(quedan)
}
