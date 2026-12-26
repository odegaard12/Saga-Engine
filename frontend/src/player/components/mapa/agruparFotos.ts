/**
 * 07/12: fotos de campo de sitios distintos que, vistas de lejos, se pisan (nodos y sitios a menos de ~100 m): de lejos
 * (zoom < 13) se pintan como UN marcador de grupo con «×N»; al acercar se abre en las pilas de siempre.
 * Función pura y sin dependencias: la usa MapSurfaceGL y la prueba tests/js/agrupar_fotos_07_12.cjs.
 */
export const ZOOM_FOTOS_SUELTAS = 13 // desde aquí, cada sitio en su pila
export const ZOOM_AL_ABRIR_GRUPO = 14 // a donde llega el zoom al tocar un grupo: a 100 m ya no se pisan
export const DISTANCIA_DE_GRUPO_M = 100

export type SitioDeFotos = { lat: number; lon: number; fotos: number }
export type GrupoDeSitios = {
  /** Índices de los sitios juntados (el primero, el de más fotos). */
  sitios: number[]
  /** Centro ponderado por fotos. */
  lat: number
  lon: number
  /** Fotos en total (el «×N»). */
  fotos: number
}

const M_POR_GRADO = 111320

function metros(a: SitioDeFotos, b: SitioDeFotos): number {
  const dLat = (a.lat - b.lat) * M_POR_GRADO
  const dLon = (a.lon - b.lon) * M_POR_GRADO * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180)
  return Math.hypot(dLat, dLon)
}

/**
 * Los grupos de 2 o más sitios a menos de `DISTANCIA_DE_GRUPO_M` de su semilla (el sitio con más fotos de los que
 * quedan). Con `zoom >= ZOOM_FOTOS_SUELTAS` no hay grupos. Los sitios sueltos no salen.
 */
export function agruparSitiosDeFotos(sitios: readonly SitioDeFotos[], zoom: number): GrupoDeSitios[] {
  if (!(zoom < ZOOM_FOTOS_SUELTAS)) return []
  const orden = sitios.map((_, i) => i).sort((a, b) => sitios[b].fotos - sitios[a].fotos || a - b)
  const usado = new Set<number>()
  const grupos: GrupoDeSitios[] = []
  for (const semilla of orden) {
    if (usado.has(semilla)) continue
    usado.add(semilla)
    const miembros = [semilla]
    for (const otro of orden) {
      if (!usado.has(otro) && metros(sitios[semilla], sitios[otro]) < DISTANCIA_DE_GRUPO_M) {
        usado.add(otro)
        miembros.push(otro)
      }
    }
    if (miembros.length < 2) continue
    const fotos = miembros.reduce((t, i) => t + sitios[i].fotos, 0)
    const peso = (campo: 'lat' | 'lon') => miembros.reduce((t, i) => t + sitios[i][campo] * sitios[i].fotos, 0) / fotos
    grupos.push({ sitios: miembros, lat: peso('lat'), lon: peso('lon'), fotos })
  }
  return grupos
}

/** 26/12 (el dueño: «las fotos cercanas se agrupan en un palo»): a menos de esto, las fotos comparten poste. */
export const FOTOS_JUNTAS_M = 35

/**
 * Un poste por sitio, igual en 2D que en 3D: las fotos a menos de `FOTOS_JUNTAS_M` de un nodo van con él (el más cercano) y las demás, con la
 * primera que se hizo cerca. El poste queda donde la MÁS ANTIGUA y no se mueve al llegar otra; `fotos` conserva el orden de entrada (la
 * primera es la portada). Metros fijos: no depende del zoom ni de la cámara.
 */
export function fotosPorPoste<F extends { lat: number; lon: number; created_at: number }>(
  fotos: readonly F[],
  nodos: readonly { lat: number; lon: number }[]
): { lat: number; lon: number; nodo: number; fotos: F[] }[] {
  const dist = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => metros({ ...a, fotos: 0 }, { ...b, fotos: 0 })
  const postes: { lat: number; lon: number; nodo: number; fotos: F[] }[] = []
  for (const foto of [...fotos].sort((a, b) => (a.created_at || 0) - (b.created_at || 0))) {
    let nodo = -1
    let mejor = FOTOS_JUNTAS_M
    nodos.forEach((n, i) => {
      const d = dist(n, foto)
      if (d < mejor) [mejor, nodo] = [d, i]
    })
    let poste = postes.find((p) => p.nodo === nodo && (nodo >= 0 || dist(p, foto) < FOTOS_JUNTAS_M))
    if (!poste) postes.push((poste = { ...(nodo >= 0 ? { lat: nodos[nodo].lat, lon: nodos[nodo].lon } : { lat: foto.lat, lon: foto.lon }), nodo, fotos: [] }))
    poste.fotos.push(foto)
  }
  const puesto = new Map(fotos.map((f, i) => [f, i]))
  for (const p of postes) p.fotos.sort((a, b) => puesto.get(a)! - puesto.get(b)!)
  return postes
}
