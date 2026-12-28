/**
 * Vistas del personaje con la escena REAL de la tienda (sin la interfaz), desde el ángulo que se pida:
 * `?mx=Ch01&espalda=mochila&nivel=0.6&frente=3.34` (frente: 0,2 = de cara, 0,2+π = de espaldas, 0,2±π/2 = de lado).
 * Pone `window.__listo = true` cuando ya se ve.
 */
import { crearEscenaDeTienda } from '@frontend/player/avatares3d/mixamo/escenaTienda'
import { instalarDepuracion } from '@frontend/player/avatares3d/mixamo/depuracion'
import { ASPECTO_BASE, type Aspecto, type MxId } from '@frontend/player/avatares3d/mixamo/catalogo'

// `__sagaAvataresDev.foto(aspecto, { gesto, segundos, cara, expresion… })`: una foto suelta de lo que se pida.
instalarDepuracion()
const q = new URLSearchParams(location.search)
// La lámina (`?hoja=`, ver vista.html) copia el lienzo: hace falta que el dibujo no se borre tras pintarse.
const contexto = HTMLCanvasElement.prototype.getContext
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, tipo: string, o?: object) {
  return (contexto as (t: string, o?: object) => unknown).call(this, tipo, tipo.startsWith('webgl') ? { ...o, preserveDrawingBuffer: true } : o)
} as typeof contexto
;(window as unknown as { __foto: () => HTMLCanvasElement }).__foto = () => document.querySelector('canvas')!
const items: Record<string, string> = {}
for (const [k, v] of q.entries())
  if (['cabeza', 'cara', 'cuello', 'espalda', 'cintura', 'manoD', 'manoI'].includes(k)) items[k] = v
const aspecto = {
  mx: (q.get('mx') || 'Ch01') as MxId,
  ...ASPECTO_BASE,
  top: Number(q.get('top') ?? ASPECTO_BASE.top),
  hair: Number(q.get('pelo') ?? ASPECTO_BASE.hair),
  est: Number(q.get('est') ?? 0),
  items,
} as unknown as Aspecto
const escena = crearEscenaDeTienda(document.getElementById('raiz')!, { permitirRed: true, peana: false })
void escena.mostrar(aspecto).then(() => {
  escena.aplicar(aspecto)
  escena.enfocar(Number(q.get('nivel') ?? 0.6), Number(q.get('frente') ?? 0.2), true)
  // `?gesto=ge__otear&en=2000`: la foto, a los 2 s de empezar ese gesto.
  const gesto = q.get('gesto')
  if (gesto) window.setTimeout(() => escena.gesto(gesto), 1000)
  window.setTimeout(() => {
    ;(window as unknown as { __listo: boolean }).__listo = true
  }, gesto ? 1000 + Number(q.get('en') ?? 1800) : 2500)
})
