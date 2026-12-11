/**
 * Vistas del personaje con la escena REAL de la tienda (sin la interfaz), desde el ángulo que se pida:
 * `?mx=Ch01&espalda=mochila&nivel=0.6&frente=3.34` (frente: 0,2 = de cara, 0,2+π = de espaldas, 0,2±π/2 = de lado).
 * Pone `window.__listo = true` cuando ya se ve.
 */
import { crearEscenaDeTienda } from '@frontend/player/avatares3d/mixamo/escenaTienda'
import { ASPECTO_BASE, type Aspecto, type MxId } from '@frontend/player/avatares3d/mixamo/catalogo'

const q = new URLSearchParams(location.search)
const items: Record<string, string> = {}
for (const [k, v] of q.entries())
  if (['cabeza', 'cara', 'cuello', 'espalda', 'cintura', 'manoD', 'manoI'].includes(k)) items[k] = v
const aspecto = {
  mx: (q.get('mx') || 'Ch01') as MxId,
  ...ASPECTO_BASE,
  top: Number(q.get('top') ?? ASPECTO_BASE.top),
  hair: Number(q.get('pelo') ?? ASPECTO_BASE.hair),
  items,
} as unknown as Aspecto
const escena = crearEscenaDeTienda(document.getElementById('raiz')!, { permitirRed: true, peana: false })
void escena.mostrar(aspecto).then(() => {
  escena.aplicar(aspecto)
  escena.enfocar(Number(q.get('nivel') ?? 0.6), Number(q.get('frente') ?? 0.2), true)
  window.setTimeout(() => {
    ;(window as unknown as { __listo: boolean }).__listo = true
  }, 2500)
})
