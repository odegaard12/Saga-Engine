import { useCallback, useLayoutEffect, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  RESERVA_DERECHA_ESCRITORIO,
  RESERVA_DERECHA_MOVIL,
  SEPARACION_CARRIL,
  repartirCarril,
  type AvisoDelCarril,
} from './logicaCarrilDeAvisos'

/**
 * El carril de avisos sobre el mapa (ver logicaCarrilDeAvisos.ts). `CarrilDeAvisos` es la columna, bajo la barra de misión y
 * a la izquierda de la brújula; cada aviso se mete con `<EnCarril>` y sale en su turno, apilado con separación fija.
 * Sin carril montado (otra pantalla) los avisos no se pintan: nunca sueltos encima de otra cosa. Sin `document`
 * (el pintado en servidor de las pruebas) se pintan en su sitio, como hacían antes los portales.
 */

const avisos = new Map<string, AvisoDelCarril>()
const oyentes = new Set<() => void>()
let destino: HTMLElement | null = null
let visibles: string[] = []
let foto = ''

function recalcular() {
  visibles = repartirCarril([...avisos.values()])
  const nueva = `${destino ? 1 : 0}|${visibles.join(',')}`
  if (nueva === foto) return
  foto = nueva
  oyentes.forEach((oyente) => oyente())
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente)
  return () => {
    oyentes.delete(oyente)
  }
}

const leerFoto = () => foto

export function CarrilDeAvisos({ mobile }: { mobile: boolean }) {
  const montar = useCallback((el: HTMLDivElement | null) => {
    destino = el
    recalcular()
  }, [])
  return <div ref={montar} data-carril-avisos="" style={estiloCarril(mobile)} />
}

export function EnCarril({ id, prioridad, grupo, children }: AvisoDelCarril & { children: ReactNode }) {
  useSyncExternalStore(suscribir, leerFoto, leerFoto)
  useLayoutEffect(() => {
    avisos.set(id, { id, prioridad, grupo })
    recalcular()
    return () => {
      avisos.delete(id)
      recalcular()
    }
  }, [id, prioridad, grupo])
  if (typeof document === 'undefined') return <>{children}</>
  const orden = visibles.indexOf(id)
  if (!destino || orden < 0) return null
  return createPortal(
    <div data-en-carril={id} style={{ ...hueco, order: orden }}>
      {children}
    </div>,
    destino
  )
}

function estiloCarril(mobile: boolean): CSSProperties {
  return {
    position: 'fixed',
    // A la altura de la brújula (bajo el chip del tiempo, o donde él si no lo hay: `--saga-brujula-ajuste`,
    // mobile-themes.css) y bajo el reloj de la pegatina si cuelga de la barra.
    top: 'calc(max(env(safe-area-inset-top) + 114px, var(--saga-reloj-qr-bajo, 0px) + 44px) + var(--saga-brujula-ajuste, 0px))',
    left: mobile ? 20 : 16,
    right: mobile ? RESERVA_DERECHA_MOVIL : RESERVA_DERECHA_ESCRITORIO,
    zIndex: 1150, // bajo la barra de arriba (1200) y bajo todo lo que se abre (hojas, cámara, carga)
    display: 'flex',
    flexDirection: 'column',
    gap: SEPARACION_CARRIL,
    pointerEvents: 'none', // el hueco libre deja tocar el mapa; quien tiene botones los activa
  }
}

const hueco: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: SEPARACION_CARRIL,
  minWidth: 0,
}
