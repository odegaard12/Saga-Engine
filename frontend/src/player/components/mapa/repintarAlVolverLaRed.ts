/**
 * 29/11 (poca cobertura: «después terminó de cargar, pero se veían errores y no quedaba bien»). MapLibre no vuelve a
 * pedir una tesela que falló: queda el hueco (o la del zoom de abajo, borrosa) hasta recargar la página. Y la que el
 * service worker dio sencilla o vacía con la red lenta (ver `teselaPrimeroGuardada` en sw.js) se quedaba así toda la
 * sesión. Ahora las fuentes de teselas se vuelven a pedir:
 *  - tras un fallo de tesela, a los 8 s, y si sigue fallando a los 16, 32… (hasta 2 min);
 *  - al volver la red (`online`) y cuando el service worker avisa de que la red ya va bien (`saga-teselas-recuperadas`).
 * Lo guardado sale al instante de la caché y lo que faltaba o era de menos calidad llega nuevo. Mientras llega, MapLibre
 * sigue pintando lo que había (las recarga como «caducadas», sin quitar la imagen): no hay parpadeo ni recarga de página.
 */
import type * as maplibregl from 'maplibre-gl'

export const AVISO_TESELAS_RECUPERADAS = 'saga-teselas-recuperadas'
const PRIMERA_ESPERA_MS = 8000
const ESPERA_MAXIMA_MS = 120000

type FuenteConTeselas = { type?: string; tiles?: string[]; setTiles?: (tiles: string[]) => unknown }
type MapaConFuentes = Pick<maplibregl.Map, 'getStyle' | 'getSource'>

function fuentesDeTeselas(mapa: MapaConFuentes): FuenteConTeselas[] {
  return Object.keys(mapa.getStyle()?.sources ?? {})
    .map((id) => mapa.getSource(id) as FuenteConTeselas | undefined)
    .filter((f): f is FuenteConTeselas =>
      Boolean(f && (f.type === 'raster' || f.type === 'raster-dem') && f.tiles && f.setTiles)
    )
}

/** Vuelve a pedir las teselas de todas las fuentes de imagen y relieve del mapa. */
export function repintarTeselas(mapa: MapaConFuentes): number {
  const fuentes = fuentesDeTeselas(mapa)
  for (const f of fuentes) f.setTiles?.([...(f.tiles ?? [])])
  return fuentes.length
}

type Mapa = MapaConFuentes & Pick<maplibregl.Map, 'on' | 'off'>

/** Escucha fallos de teselas, la vuelta de la red y el aviso del service worker mientras viva el mapa. */
export function repintarAlVolverLaRed(
  mapa: Mapa,
  entorno: { ventana?: Window; sw?: ServiceWorkerContainer } = {}
): () => void {
  const ventana = entorno.ventana ?? (typeof window !== 'undefined' ? window : undefined)
  const sw = entorno.sw ?? (typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined)
  let reloj: ReturnType<typeof setTimeout> | undefined
  let espera = PRIMERA_ESPERA_MS
  const repintar = () => {
    try {
      repintarTeselas(mapa)
    } catch {
      // Estilo cambiando o mapa desmontándose: el siguiente fallo lo volverá a programar.
    }
  }
  const ahoraYDesdeCero = () => {
    if (reloj) clearTimeout(reloj)
    reloj = undefined
    espera = PRIMERA_ESPERA_MS
    repintar()
  }
  const alFallar = (evento: { sourceId?: string; tile?: unknown }) => {
    if (!evento.tile || reloj) return
    reloj = setTimeout(() => {
      reloj = undefined
      espera = Math.min(espera * 2, ESPERA_MAXIMA_MS)
      repintar()
    }, espera)
  }
  const alAviso = (evento: MessageEvent) => {
    if (evento.data?.tipo === AVISO_TESELAS_RECUPERADAS) ahoraYDesdeCero()
  }
  mapa.on('error', alFallar as never)
  ventana?.addEventListener('online', ahoraYDesdeCero)
  sw?.addEventListener('message', alAviso)
  return () => {
    if (reloj) clearTimeout(reloj)
    mapa.off('error', alFallar as never)
    ventana?.removeEventListener('online', ahoraYDesdeCero)
    sw?.removeEventListener('message', alAviso)
  }
}
