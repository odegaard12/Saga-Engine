import { lazy, useEffect, useState, type ComponentType, type CSSProperties } from 'react'
import { getLocale } from '../i18n'

/**
 * 04/12 (arranque): los tres textos del aviso, aquí. Importar textosDePantallas (47 KB, 9 KB comprimido) para ellos
 * lo metía en el camino de arranque de la app (App.tsx → lazySeguro): ahora baja con el resto de la partida. Iguales a
 * `ui.errorLocal` de textosDePantallas.ts (una prueba lo comprueba: tests/test_arranque_04_12.py).
 */
const TEXTOS_PIEZA_PERDIDA = {
  es: {
    piezaPerdidaTitulo: 'No se pudo cargar esta parte',
    piezaPerdidaCuerpo: 'Tu partida está a salvo. Recarga la app para volver a intentarlo.',
    recargar: 'Recargar',
  },
  gl: {
    piezaPerdidaTitulo: 'Non se puido cargar esta parte',
    piezaPerdidaCuerpo: 'A túa partida está a salvo. Recarga a app para volver intentalo.',
    recargar: 'Recargar',
  },
}

/**
 * `React.lazy`, pero que no tumba la partida si la pieza no se puede bajar.
 *
 * Revisión 19/10 (prueba con navegador real): quien entra con «Entrar igualmente» antes de que se guarden todas las
 * piezas de la app y luego se queda sin cobertura, al necesitar una de ellas (la clasificación, una hoja, un
 * minijuego) veía «SAGA Engine no pudo cargarse correctamente»: el fallo de la importación subía hasta el
 * ErrorBoundary de arriba y se llevaba la app entera. Ahora en su lugar no se pinta nada (en un minijuego, la hoja
 * sigue ofreciendo el código de respaldo) y se reintenta sola al volver la red y a los 3 s.
 *
 * 14/11 (auditoría de antifallos): sin salida, un mapa o una hoja que no bajaba se quedaba en blanco para siempre
 * (Chrome y Safari recuerdan el fallo de un `import()` hasta recargar la página, así que reintentar el mismo no sirve).
 * Tras `MAX_FALLOS` intentos seguidos que fallan se deja de insistir y se enseña «No se pudo cargar esta
 * parte» con un botón para recargar. Al volver la red se sigue intentando una vez (no es un bucle: un evento por vuelta).
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- igual que `React.lazy`: vale para cualquier componente */

/**
 * 29/12: una hoja de estilos que no llega no deja sin juego.
 *
 * Si falla la hoja, Vite tumba el `import()` entero y no vuelve a pedirla nunca: el juego se quedaba 30 s en blanco y
 * después salía sin estilos. Aquí se sigue con la pieza y se repite SÓLO la hoja, hasta que entra.
 */
const ESPERAS_DE_HOJA_MS = [300, 2_000, 5_000, 15_000, 30_000]

function ponerHoja(href: string, intento = 0) {
  const hoja = document.createElement('link')
  hoja.rel = 'stylesheet'
  hoja.href = href
  hoja.onerror = () => {
    hoja.remove()
    const espera = ESPERAS_DE_HOJA_MS[Math.min(intento, ESPERAS_DE_HOJA_MS.length - 1)]
    window.setTimeout(() => ponerHoja(href, intento + 1), espera)
  }
  document.head.appendChild(hoja)
}

/** Devuelve la hoja que se ha perdido, o '' si lo que falló es otra cosa (un `.js`: ese fallo sube como siempre). */
export function rescatarHoja(evento: Event): string {
  const mensaje = String((evento as Event & { payload?: Error }).payload?.message || '')
  const href = /Unable to preload CSS for (\S+)/.exec(mensaje)?.[1] || ''
  if (href) {
    evento.preventDefault()
    ponerHoja(href)
  }
  return href
}

if (typeof window !== 'undefined') window.addEventListener?.('vite:preloadError', rescatarHoja)

type Cargador<T extends ComponentType<any>> = () => Promise<{ default: T }>

export function lazySeguro<T extends ComponentType<any>>(cargar: Cargador<T>) {
  return lazy<T>(async () => {
    try {
      return await cargar()
    } catch {
      return { default: piezaQueReintenta(cargar) as unknown as T }
    }
  })
}

/** Con el primer fallo (el que crea la pieza pendiente) y un reintento fallido ya son dos: se deja de insistir. */
export const MAX_FALLOS = 2

const avisoPerdida: CSSProperties = {
  display: 'grid',
  gap: 8,
  padding: '12px 14px',
  margin: 12,
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid var(--theme-hairline)',
  background: 'var(--theme-card)',
  color: 'var(--theme-text)',
  fontSize: 14,
}

function AvisoDePiezaPerdida() {
  const t = getLocale() === 'gl' ? TEXTOS_PIEZA_PERDIDA.gl : TEXTOS_PIEZA_PERDIDA.es
  return (
    <div role="alert" style={avisoPerdida}>
      <strong>{t.piezaPerdidaTitulo}</strong>
      <span>{t.piezaPerdidaCuerpo}</span>
      {/* Recarga directa: es un toque del jugador y su partida está guardada en el móvil. `recargarCuandoSeaSeguro` esperaría
          a que se cierre la hoja, justo la que no se puede mostrar. */}
      <button
        type="button"
        onClick={() => window.location.reload()}
        style={{
          justifySelf: 'start',
          minHeight: 44,
          padding: '8px 16px',
          borderRadius: 999,
          border: '1px solid var(--theme-hairline)',
          background: 'transparent',
          color: 'inherit',
          font: 'inherit',
          cursor: 'pointer',
        }}
      >
        {t.recargar}
      </button>
    </div>
  )
}

const sinSenal = () => typeof navigator !== 'undefined' && navigator.onLine === false

function piezaQueReintenta(cargar: Cargador<ComponentType<any>>): ComponentType<any> {
  let cargada: ComponentType<any> | null = null

  return function PiezaPendiente(props: any) {
    const [Pieza, setPieza] = useState<ComponentType<any> | null>(() => cargada)
    // El primer fallo ya ocurrió (por eso existe esta pieza). 24/12: sin ninguna señal, el aviso YA: no se intentaba nada, los
    // fallos no sumaban y el hueco se quedaba vacío para siempre. Al volver la red se sigue intentando solo.
    const [fallos, setFallos] = useState(() => (sinSenal() ? MAX_FALLOS : 1))

    useEffect(() => {
      if (Pieza) return undefined
      let viva = true
      const intentar = () => {
        if (sinSenal()) {
          setFallos(MAX_FALLOS)
          return
        }
        cargar()
          .then((m) => {
            cargada = m.default
            if (viva) setPieza(() => m.default)
          })
          .catch(() => {
            if (viva) setFallos((n) => n + 1)
          })
      }
      window.addEventListener('online', intentar)
      // Solo mientras queden intentos: después, el aviso con su botón y nada de bucle. 29/12: a los 3 s, no a los 30: hasta
      // entonces no se ve nada, y quien abre un nodo no espera medio minuto delante de una hoja vacía.
      const reloj = fallos < MAX_FALLOS ? window.setInterval(intentar, 3_000) : undefined
      return () => {
        viva = false
        window.removeEventListener('online', intentar)
        if (reloj !== undefined) window.clearInterval(reloj)
      }
    }, [Pieza, fallos])

    if (Pieza) return <Pieza {...props} />
    return fallos >= MAX_FALLOS ? <AvisoDePiezaPerdida /> : null
  }
}
