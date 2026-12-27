import type { TablaListos } from './listos'

/** La última tabla de «¿Listo para salir?» en este dispositivo: la comparten el panel y el menú (las dos piden sólo diferencias). */
const CLAVE = 'saga:admin:listos'

export type Guardado = { tabla: TablaListos; okMs: number }

export function leerGuardado(): Guardado | null {
  try {
    const crudo = window.localStorage.getItem(CLAVE)
    const g = crudo ? (JSON.parse(crudo) as Guardado) : null
    return g && g.tabla && Array.isArray(g.tabla.filas) ? g : null
  } catch {
    return null
  }
}

export function guardar(g: Guardado) {
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify(g))
  } catch {
    // modo privado: vale mientras esté abierta
  }
}
