/**
 * 27/12: el Modo de bajo consumo del iPhone. Safari no da la batería (`navigator.getBattery` no existe), pero con ese modo
 * puesto WebKit limita `requestAnimationFrame` a 30 por segundo clavados (bugs.webkit.org 215745: es a propósito). Se mide
 * ese ritmo con la app a la vista: unos 40 fotogramas. Cuenta si la mayoría salen a 33 ms y ninguno más deprisa. Hacen falta
 * dos medidas seguidas iguales para cambiar de estado.
 */
const FOTOGRAMAS = 40
const REPETIR_MS = 20_000
const CADA_MS = 4 * 60_000

/** `true` = 30 clavados (bajo consumo), `false` = va más deprisa, `null` = no se puede saber (tirones). */
export function ritmoDeBajoConsumo(intervalosMs: readonly number[]): boolean | null {
  if (intervalosMs.length < 20) return null
  const parte = (cumple: (ms: number) => boolean) => intervalosMs.filter(cumple).length / intervalosMs.length
  const rapidos = parte((ms) => ms < 25)
  // Con el tope puesto no sale NINGUNO por debajo de 33 ms; un móvil sin tope, por cargado que vaya, cuela alguno.
  if (rapidos <= 0.03 && parte((ms) => ms >= 30 && ms <= 37) >= 0.5) return true
  return rapidos >= 0.6 ? false : null
}

/** Mide de vez en cuando y avisa con cada estado confirmado. Devuelve cómo pararlo. */
export function vigilarBajoConsumo(alSaber: (bajo: boolean) => void): () => void {
  let reloj = 0
  let cuadro = 0
  let anterior: boolean | null = null
  const programar = (ms: number) => {
    window.clearTimeout(reloj)
    reloj = window.setTimeout(medir, ms)
  }
  const cancelar = () => {
    window.clearTimeout(reloj)
    cancelAnimationFrame(cuadro)
  }
  function medir() {
    cancelAnimationFrame(cuadro)
    const intervalos: number[] = []
    let antes = 0
    const paso = (t: number) => {
      if (antes) intervalos.push(t - antes)
      antes = t
      if (intervalos.length < FOTOGRAMAS) {
        cuadro = requestAnimationFrame(paso)
        return
      }
      const ahora = ritmoDeBajoConsumo(intervalos)
      const confirmado = ahora !== null && ahora === anterior
      if (confirmado) alSaber(ahora)
      anterior = ahora
      programar(confirmado ? CADA_MS : REPETIR_MS)
    }
    cuadro = requestAnimationFrame(paso)
  }
  const alCambiarLaVista = () => {
    cancelar()
    anterior = null
    if (document.visibilityState === 'visible') programar(3000)
  }
  document.addEventListener('visibilitychange', alCambiarLaVista)
  programar(10_000)
  return () => {
    cancelar()
    document.removeEventListener('visibilitychange', alCambiarLaVista)
  }
}
