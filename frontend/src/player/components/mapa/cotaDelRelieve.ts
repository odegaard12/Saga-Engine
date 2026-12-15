import type * as maplibregl from 'maplibre-gl'

/** 16/12: lo que tiene que repetirse un 0 con el punto a la vista para creérselo (lo que tarda en llegar su tesela de relieve). */
export const CERO_VALE_MS = 1500

/**
 * 16/12: la cota del relieve en un punto, o null si aún no se sabe. MapLibre 6.10 `queryTerrainElevation` devuelve 0 (no null) cuando
 * la tesela de relieve de ese punto no está cargada: un cartel o un cuerpo lejano se quedaba a 0 m (bajo tierra o en el aire) para
 * siempre. Un 0 sólo vale si el punto está en la vista (`vista`: ahí el relieve se carga) y se repite `CERO_VALE_MS` (el nivel del
 * mar existe). `quien.ceroDesde` guarda desde cuándo sale 0.
 */
export function cotaDelRelieve(
  mapa: Pick<maplibregl.Map, 'queryTerrainElevation'>,
  lon: number,
  lat: number,
  quien: { ceroDesde?: number },
  ahora: number,
  vista: Pick<maplibregl.LngLatBounds, 'contains'> | null
): number | null {
  const el = mapa.queryTerrainElevation({ lng: lon, lat })
  if (typeof el !== 'number' || !Number.isFinite(el)) return null
  if (el !== 0) {
    quien.ceroDesde = undefined
    return el
  }
  if (!vista || !vista.contains({ lng: lon, lat })) {
    quien.ceroDesde = undefined
    return null
  }
  quien.ceroDesde ??= ahora
  return ahora - quien.ceroDesde >= CERO_VALE_MS ? 0 : null
}
