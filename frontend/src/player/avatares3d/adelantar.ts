/**
 * 29/12: al reabrir la app, el mapa y los personajes se empiezan a leer con la pantalla de carga puesta. Antes se empezaba con el mapa ya a la
 * vista, y los compañeros tardaban entre 3 y 4 s más en salir.
 *
 * Sólo los que estaban en el mapa hace poco y con esta misma versión: están en el móvil (no se pide nada a la red) y quien abre la app días antes
 * de la ruta no carga con ellos. Va en el arranque: sin three, sin MapLibre y sin React.
 */
const CLAVE = 'saga:personajes-del-mapa'
const VERSION = typeof __SAGA_VERSION__ === 'string' ? __SAGA_VERSION__ : ''
const VALE_MS = 12 * 3600_000

/** Los personajes que hay ahora en el mapa, el tuyo el primero. */
export function recordarPersonajes(ids: string[]): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ version: VERSION, en: Date.now(), ids: [...new Set(ids)] }))
  } catch {
    // Sin almacenamiento: se leen al salir el mapa, como siempre.
  }
}

export async function adelantarElMapa(
  mapa = (): Promise<unknown> => Promise.all([import('../components/MapSurfaceGL'), import('./mixamo/capaAvatares')]),
  cola = () => import('./mixamo/colaDePersonajes')
): Promise<void> {
  try {
    const { version, en, ids } = JSON.parse(localStorage.getItem(CLAVE) || '{}')
    if (version !== VERSION || !Array.isArray(ids) || !(Math.abs(Date.now() - en) < VALE_MS)) return
    const [{ adelantarPersonajes }] = await Promise.all([cola(), mapa()])
    await adelantarPersonajes(ids)
  } catch {
    // El mapa lo pedirá a su hora.
  }
}
