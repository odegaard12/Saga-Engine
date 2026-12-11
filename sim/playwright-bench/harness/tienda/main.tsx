/**
 * ArnÃ©s de la TIENDA de ropa real (TiendaDeRopa + escenaTienda) sin backend: personaje y accesorios por la direcciÃ³n
 * (`mx=Ch01&manoD=paraguas&cabeza=sueste&espalda=mochila`).
 */
import '@frontend/mobile-themes.css' // .saga-toque (capa de 44 px) vive aquí: sin esto el banco medía el dibujo, no el toque
import { createRoot } from 'react-dom/client'
import { TiendaDeRopa } from '@frontend/player/avatares3d/mixamo/TiendaDeRopa'
import { ASPECTO_BASE, type Aspecto, type MxId } from '@frontend/player/avatares3d/mixamo/catalogo'

const q = new URLSearchParams(location.search)
const mx = (q.get('mx') || 'Ch01') as MxId
const items: Record<string, string> = {}
for (const [k, v] of q.entries())
  if (['cabeza', 'cara', 'cuello', 'espalda', 'cintura', 'manoD', 'manoI'].includes(k)) items[k] = v
const aspecto = { mx, ...ASPECTO_BASE, hair: Number(q.get('pelo') ?? ASPECTO_BASE.hair), items } as unknown as Aspecto
createRoot(document.getElementById('raiz')!).render(
  <TiendaDeRopa
    pleno={q.get('pleno') !== '0'}
    aspectoInicial={aspecto}
    ocupadas={new Set()}
    guardando={false}
    mensaje={null}
    alComprar={() => Promise.resolve({ ok: true } as never)}
    alConfirmar={() => undefined}
    alCancelar={() => undefined}
  />
)
