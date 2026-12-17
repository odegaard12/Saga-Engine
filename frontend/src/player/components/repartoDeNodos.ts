import { metrosPorPixel, tamanoDeNodoPx, ZOOM_SEPARAR } from './jugadoresEnMapa'

type Punto = { lat: number; lon: number }
/** `tamano`: el diámetro de su moneda respecto a la normal (la del nodo en juego es mayor, la de un pendiente menor). */
export type NodoParaRepartir = Punto & {
  clave: string
  tamano?: number
  /** 16/12: no se mueve nunca de su coordenada (el nodo en juego: su moneda y su radio van juntos); los demás se apartan de él. */
  inmovil?: boolean
}
/**
 * 7/11 (el organizador: «los nodos agrupados, que se abran en arco alrededor del punto, sin solapar otros nodos, bien
 * distribuidos… si los distribuyes lejos de la zona puede confundir»). Cada nodo, en pantalla, a su tamaño de moneda:
 * los que están en el MISMO sitio (menos de 1/5 de moneda) salen en corona compacta alrededor de él; después, cada par
 * que se tapa se separa a partes iguales, poco a poco, sin pasar de ~1 moneda de su sitio real (o del radio de su
 * corona, si estaban apilados). Así se abren en arco donde hace falta y el recorrido conserva su forma.
 *
 * Devuelve, por nodo, el punto del suelo donde se dibuja (el real si no hace falta moverlo).
 *
 * 28/11: `fijos` son estorbos que NO se mueven (tu retrato en la vista de la ruta entera): las monedas se apartan de
 * ellos con el mismo tope. No salen en el resultado.
 */
export function repartirNodos(
  nodosAMover: readonly NodoParaRepartir[],
  zoom: number,
  inclinacion = 0,
  rumbo = 0,
  lejos: boolean = zoom < ZOOM_SEPARAR,
  fijos: readonly NodoParaRepartir[] = []
): Map<string, Punto> {
  const salida = new Map<string, Punto>()
  // 16/11: lejos (a vista de región) nunca se mueve un nodo de su coordenada: apartar es mover en píxeles y a z8 un
  // píxel son 225 m (la regresión de 6.7.0). Sin entrada en el mapa, quien llama usa el punto real.
  if (!nodosAMover.length || lejos) return salida
  const cuantos = nodosAMover.length
  const nodos = [...nodosAMover, ...fijos]
  const esFijo = (i: number) => i >= cuantos || nodos[i].inmovil === true
  const lat0 = nodos[0].lat
  const lon0 = nodos[0].lon
  const mpp = metrosPorPixel(zoom, lat0)
  const aplastado = Math.max(
    0.35,
    Math.cos((Math.min(80, Math.max(0, inclinacion)) * Math.PI) / 180)
  )
  const b = (rumbo * Math.PI) / 180
  const mLon = 111320 * Math.cos((lat0 * Math.PI) / 180)
  const real = nodos.map((p) => {
    const e = (p.lon - lon0) * mLon
    const n = (p.lat - lat0) * 111320
    return {
      x: (e * Math.cos(b) - n * Math.sin(b)) / mpp,
      y: ((e * Math.sin(b) + n * Math.cos(b)) / mpp) * aplastado,
    }
  })
  const D = tamanoDeNodoPx(zoom).ancho
  // Diámetro de cada moneda en pantalla, y la distancia mínima entre dos: la media de los dos, con un 5 % de holgura.
  const lado = nodos.map((p) => D * (p.tamano ?? 1))
  const sep = (a: number, c: number) => 0.95 * ((lado[a] + lado[c]) / 2)
  const sitio = real.map((q) => ({ ...q }))
  const tope = lado.slice()
  const usados = new Set<number>()
  real.forEach((q, a) => {
    if (usados.has(a) || esFijo(a)) return
    const pila = real
      .map((_, c) => c)
      .filter(
        (c) =>
          !usados.has(c) &&
          !esFijo(c) &&
          Math.hypot(real[c].x - q.x, real[c].y - q.y) < Math.min(lado[a], lado[c]) * 0.2
      )
    if (pila.length < 2) return
    const medio = pila.reduce((s, c) => s + lado[c], 0) / pila.length
    const r = (0.95 * medio) / (2 * Math.sin(Math.PI / pila.length))
    pila.forEach((c, i) => {
      usados.add(c)
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / pila.length
      sitio[c] = { x: q.x + Math.cos(ang) * r, y: q.y + Math.sin(ang) * r }
      tope[c] = Math.max(lado[c], r * 1.1)
    })
  })
  for (let vuelta = 0; vuelta < 120; vuelta += 1) {
    let movido = false
    for (let a = 0; a < sitio.length; a += 1) {
      for (let c = a + 1; c < sitio.length; c += 1) {
        const dx = sitio[c].x - sitio[a].x
        const dy = sitio[c].y - sitio[a].y
        const d = Math.hypot(dx, dy)
        const minimo = sep(a, c)
        if (d >= minimo || (esFijo(a) && esFijo(c))) continue
        // Dos en el mismo píxel: se separan en horizontal (por orden, para que sea estable).
        const ux = d > 0.01 ? dx / d : 1
        const uy = d > 0.01 ? dy / d : 0
        const empuje = ((minimo - d) / 2) * 0.6 + 0.01
        // Contra un fijo, la moneda se lleva todo el empuje.
        const ea = esFijo(a) ? 0 : esFijo(c) ? 2 * empuje : empuje
        const ec = esFijo(c) ? 0 : esFijo(a) ? 2 * empuje : empuje
        sitio[a].x -= ux * ea
        sitio[a].y -= uy * ea
        sitio[c].x += ux * ec
        sitio[c].y += uy * ec
        movido = true
      }
    }
    sitio.forEach((q, i) => {
      const ex = q.x - real[i].x
      const ey = q.y - real[i].y
      const e = Math.hypot(ex, ey)
      if (e > tope[i]) {
        q.x = real[i].x + (ex / e) * tope[i]
        q.y = real[i].y + (ey / e) * tope[i]
      }
    })
    if (!movido) break
  }
  nodosAMover.forEach((p, i) => {
    const dx = sitio[i].x - real[i].x
    const dy = sitio[i].y - real[i].y
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
      salida.set(p.clave, { lat: p.lat, lon: p.lon })
      return
    }
    // De la pantalla al suelo (el giro al revés y lo vertical sin aplastar).
    const sx = dx * mpp
    const sy = (dy * mpp) / aplastado
    const este = sx * Math.cos(b) + sy * Math.sin(b)
    const norte = -sx * Math.sin(b) + sy * Math.cos(b)
    salida.set(p.clave, { lat: p.lat + norte / 111320, lon: p.lon + este / mLon })
  })
  return salida
}

/**
 * 28/11 (organizador, captura de la ruta entera: «¿por qué se ven unos sí y otros no?»): desde este zoom (vista de la ruta)
 * no se agrupa: cada nodo con su moneda, repartidos con el tope de `repartirNodos`. Por debajo (vista de comarca o
 * región) sí, como pila de monedas con el número (`dibujarPilaDeMonedas`).
 */
export const ZOOM_MINIMO_SIN_GRUPOS = 13
export function agruparNodosA(zoom: number): boolean {
  return zoom < ZOOM_MINIMO_SIN_GRUPOS
}

/** Diámetro (px) del icono con número de un clúster de nodos. */
export const UMBRAL_CLUSTER_NODOS_PX = 30
export type ClusterDeNodos = { clave: string; lat: number; lon: number; miembros: string[] }

/**
 * 16/11 (el organizador: «al desamplíar, los nodos en su sitio y, si se amontonan, con número»): a vista de región los nodos
 * cuyo icono se taparía (a menos de UMBRAL_CLUSTER_NODOS_PX en pantalla) forman un único clúster con su número, en el
 * centroide GEOGRÁFICO real de sus miembros; nunca se mueve un nodo. Determinista (orden por clave) y sin estado.
 * Devuelve sólo los grupos de 2 o más.
 */
export function agruparNodosLejos(
  nodos: readonly (Punto & { clave: string })[],
  zoom: number
): ClusterDeNodos[] {
  const lista = [...nodos].sort((a, b) => (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0))
  if (lista.length < 2) return []
  const lat0 = lista[0].lat
  const lon0 = lista[0].lon
  const mpp = metrosPorPixel(zoom, lat0)
  const mLon = 111320 * Math.cos((lat0 * Math.PI) / 180)
  const px = lista.map((p) => ({ x: ((p.lon - lon0) * mLon) / mpp, y: (-(p.lat - lat0) * 111320) / mpp }))
  // 16/12 (el dueño: «de repente aparece el nodo 6 solo»): ENLACE COMPLETO (todos los miembros a menos del umbral entre sí), no encadenado: un camino de nodos
  // ya no suelta el último de la cadena de uno en uno, sino que se parte por mitades; cada grupo cabe en un icono de grupo.
  const dist = (a: number, c: number) => Math.hypot(px[a].x - px[c].x, px[a].y - px[c].y)
  const cl: number[][] = lista.map((_, i) => [i])
  for (;;) {
    let mejor = UMBRAL_CLUSTER_NODOS_PX
    let ma = -1
    let mc = -1
    for (let a = 0; a < cl.length; a += 1)
      for (let c = a + 1; c < cl.length; c += 1) {
        let d = 0
        for (const i of cl[a]) for (const j of cl[c]) d = Math.max(d, dist(i, j))
        if (d < mejor) { mejor = d; ma = a; mc = c }
      }
    if (ma < 0) break
    cl[ma] = cl[ma].concat(cl[mc]).sort((x, y) => x - y)
    cl.splice(mc, 1)
  }
  const grupos = new Map<number, number[]>(cl.map((g, k) => [k, g]))
  const salida: ClusterDeNodos[] = []
  for (const g of grupos.values()) {
    if (g.length < 2) continue
    const miembros = g.map((i) => lista[i].clave)
    salida.push({
      clave: 'grupo-nodos:' + miembros.join('|'),
      lat: g.reduce((s, i) => s + lista[i].lat, 0) / g.length,
      lon: g.reduce((s, i) => s + lista[i].lon, 0) / g.length,
      miembros,
    })
  }
  return salida
}
