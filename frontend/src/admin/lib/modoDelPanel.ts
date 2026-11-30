/** Qué pantalla del panel está abierta: el de campo o el editor de siempre. */
export type ModoDelPanel = 'campo' | 'editor'
export const CLAVE_MODO = 'saga:admin:modo'

type Ventana = Pick<Window, 'matchMedia' | 'localStorage'>

// 30/11: el modo YA NO se guarda en el dispositivo. Antes, tocar «Más → ¿Listo para salir?» guardaba «editor» y el móvil
// arrancaba siempre en el editor de 7 botones. Ahora el móvil arranca SIEMPRE en el panel de campo; el editor es una
// visita (se vuelve a campo con «Panel de campo»). Sólo en PC (pantalla ancha con ratón) se abre el editor.
export function modoPorPantalla(w: Pick<Window, 'matchMedia'> = window): ModoDelPanel {
  try {
    return w.matchMedia('(min-width: 1024px) and (pointer: fine)').matches ? 'editor' : 'campo'
  } catch {
    return 'campo'
  }
}

/** Modo al arrancar. Borra la clave vieja para que nada quede atascado en el teléfono. */
export function leerModo(w: Ventana = window): ModoDelPanel {
  try {
    w.localStorage.removeItem(CLAVE_MODO)
  } catch {
    // sin almacenamiento: da igual
  }
  return modoPorPantalla(w)
}
