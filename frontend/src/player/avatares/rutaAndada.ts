/**
 * Lo andado del tramo en juego, para pintarlo distinto de lo que queda.
 *
 * El trazado que llega al nodo actual se parte en el punto del camino más
 * cercano a ti: hacia atrás, lo que ya has recorrido (se pinta como lo
 * hecho); hacia delante, lo que queda (azul, con flechas y pulso).
 *
 * Lógica pura, sin mapa: se ejecuta en Node en las pruebas.
 */

export type Punto = { lat: number; lon: number }

const RAD = Math.PI / 180
const R = 6371000

/** Más lejos del camino que esto, no se te cuenta como «yendo por él». */
export const DISTANCIA_MAXIMA_AL_CAMINO_M = 60

type Plano = { x: number; y: number }

function aPlano(p: Punto, origen: Punto): Plano {
  return {
    x: (p.lon - origen.lon) * RAD * Math.cos(origen.lat * RAD) * R,
    y: (p.lat - origen.lat) * RAD * R,
  }
}

export type Proyeccion = {
  /** Metros del punto al camino (el tramo más cercano). */
  distanciaM: number
  /** Metros recorridos por el camino hasta el punto proyectado. */
  progresoM: number
  /** Largo total del trazado. */
  largoM: number
  /** El segmento en que cae: entre los puntos `segmento - 1` y `segmento`. */
  segmento: number
}

export function proyectarEnTrazado(track: Punto[], yo: Punto): Proyeccion | null {
  if (track.length < 2) return null
  const origen = track[0]
  const p = aPlano(yo, origen)
  let acumulado = 0
  let mejor: Proyeccion | null = null
  let mejorDistancia = Infinity
  for (let i = 1; i < track.length; i += 1) {
    const a = aPlano(track[i - 1], origen)
    const b = aPlano(track[i], origen)
    const dx = b.x - a.x
    const dy = b.y - a.y
    const largo = Math.hypot(dx, dy)
    const t = largo > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (largo * largo))) : 0
    const d = Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
    if (d < mejorDistancia) {
      mejorDistancia = d
      mejor = { distanciaM: d, progresoM: acumulado + largo * t, largoM: 0, segmento: i }
    }
    acumulado += largo
  }
  if (mejor) mejor.largoM = acumulado
  return mejor
}

/**
 * 02/01: dónde se DIBUJA a quien anda por el camino. El GPS falla unos metros y el muñeco iba haciendo eses al lado de la línea: a menos
 * de `radioM` del trazado (lo que se fía de su GPS) va sobre él; de ahí a tres veces eso se despega poco a poco, sin salto, y más
 * lejos va donde dice su GPS, que es que se ha salido. Sólo el dibujo: abrir nodos y las distancias siguen con el GPS.
 */
export function alCamino(tramos: readonly (readonly Punto[])[], p: Punto, radioM: number): Punto {
  const kx = RAD * Math.cos(p.lat * RAD) * R
  const ky = RAD * R
  let d2 = (3 * radioM) ** 2
  let hacia: Plano | null = null
  for (const tramo of tramos) {
    for (let i = 1; i < tramo.length; i += 1) {
      const ax = (tramo[i - 1].lon - p.lon) * kx
      const ay = (tramo[i - 1].lat - p.lat) * ky
      const dx = (tramo[i].lon - tramo[i - 1].lon) * kx
      const dy = (tramo[i].lat - tramo[i - 1].lat) * ky
      const l2 = dx * dx + dy * dy
      const u = l2 > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l2)) : 0
      const x = ax + dx * u
      const y = ay + dy * u
      if (x * x + y * y < d2) {
        d2 = x * x + y * y
        hacia = { x, y }
      }
    }
  }
  if (!hacia) return p
  const d = Math.sqrt(d2)
  const peso = d <= radioM ? 1 : 1 - (1.5 * (d - radioM)) / d
  return { lat: p.lat + (hacia.y * peso) / ky, lon: p.lon + (hacia.x * peso) / kx }
}

/** Hasta cuánto más largo puede ser ir por el camino que en recta: más, es la otra pata de una horquilla y se va en recta. */
const RODEO_MAXIMO = 1.6
/**
 * 02/01: los puntos del trazado entre dos que están sobre él, para ir por la curva. De un compañero llega un punto cada 30 s (~40 m): en
 * recta cortaba las curvas por encima del agua o de las casas. null = en recta (alguno no va por el camino, o no hay curva en medio).
 */
export function porLaCurva(tramos: readonly (readonly Punto[])[], a: Punto, b: Punto): Punto[] | null {
  const track = tramos.flat()
  const de = proyectarEnTrazado(track, a)
  const hasta = proyectarEnTrazado(track, b)
  if (!de || !hasta || de.distanciaM > 1 || hasta.distanciaM > 1) return null
  const d = aPlano(b, a)
  if (Math.abs(hasta.progresoM - de.progresoM) > RODEO_MAXIMO * Math.hypot(d.x, d.y) + 2) return null
  const puntos =
    hasta.segmento >= de.segmento
      ? track.slice(de.segmento, hasta.segmento)
      : track.slice(hasta.segmento, de.segmento).reverse()
  return puntos.length ? puntos : null
}

/**
 * 02/01: el punto del trazado `metros` más allá de `b` para quien viene de `a` (en el sentido en que va), sin pasar de ninguna de las `paradas` (los nodos: ahí la
 * gente se para). null = no va por el camino.
 */
export function masAdelante(tramos: readonly (readonly Punto[])[], a: Punto, b: Punto, metros: number, paradas: readonly Punto[] = []): Punto | null {
  const track = tramos.flat()
  const de = proyectarEnTrazado(track, a)
  const hasta = proyectarEnTrazado(track, b)
  if (!de || !hasta || de.distanciaM > 1 || hasta.distanciaM > 1) return null
  const d = aPlano(b, a)
  const avance = hasta.progresoM - de.progresoM
  if (Math.abs(avance) < 1 || Math.abs(avance) > RODEO_MAXIMO * Math.hypot(d.x, d.y) + 2) return null
  const sentido = Math.sign(avance)
  let m = metros
  for (const q of paradas) {
    const p = proyectarEnTrazado(track, q)
    const falta = p ? (p.progresoM - hasta.progresoM) * sentido : -1
    if (p && p.distanciaM < 25 && falta >= 0) m = Math.min(m, falta)
  }
  const s = Math.min(hasta.largoM, Math.max(0, hasta.progresoM + m * sentido))
  return s <= 0 ? track[0] : (cortarTrazado(track, s).resto[0] ?? track[track.length - 1])
}

/** Parte el trazado a `progresoM` metros del principio: lo andado y lo que queda. */
export function cortarTrazado(track: Punto[], progresoM: number): { andado: Punto[]; resto: Punto[] } {
  if (track.length < 2 || progresoM <= 0) return { andado: [], resto: track }
  const origen = track[0]
  let acumulado = 0
  for (let i = 1; i < track.length; i += 1) {
    const a = aPlano(track[i - 1], origen)
    const b = aPlano(track[i], origen)
    const largo = Math.hypot(b.x - a.x, b.y - a.y)
    if (acumulado + largo >= progresoM) {
      const t = largo > 0 ? (progresoM - acumulado) / largo : 0
      const corte: Punto = {
        lat: track[i - 1].lat + (track[i].lat - track[i - 1].lat) * t,
        lon: track[i - 1].lon + (track[i].lon - track[i - 1].lon) * t,
      }
      return {
        andado: [...track.slice(0, i), corte],
        resto: [corte, ...track.slice(i)],
      }
    }
    acumulado += largo
  }
  return { andado: track, resto: [] }
}

/**
 * Cuánto del tramo se da por andado para tu posición. Nunca retrocede
 * (`minimoM` = lo andado hasta ahora): el GPS bailando no des-pinta el
 * camino. `null` si vas por fuera del camino: entonces no se corta nada nuevo.
 * Se redondea a `pasoM` para no rehacer el dibujo a cada metro.
 */
export function progresoAndado(track: Punto[], yo: Punto, minimoM = 0, pasoM = 8): number {
  const proyeccion = proyectarEnTrazado(track, yo)
  if (!proyeccion || proyeccion.distanciaM > DISTANCIA_MAXIMA_AL_CAMINO_M) return minimoM
  const redondeado = Math.floor(proyeccion.progresoM / pasoM) * pasoM
  return Math.max(minimoM, redondeado)
}

/**
 * La guía por caminos ya calculada, desde donde estás ahora (5/11).
 *
 * Mientras se recalcula (o si te has movido menos de 15 m) se pinta la ruta de antes, que empieza donde estabas al
 * pedirla: la línea iba de ti HACIA ATRÁS hasta ese principio y luego volvía, un gancho de 15-60 m. Si sigues cerca
 * de esa ruta, se corta en tu punto; si te has apartado de ella, se deja entera. `coords` va en [lon, lat] (GeoJSON).
 */
export function guiaDesdeAqui(coords: [number, number][], yo: Punto): [number, number][] {
  if (coords.length < 2) return coords
  const puntos = coords.map(([lon, lat]) => ({ lat, lon }))
  const proyeccion = proyectarEnTrazado(puntos, yo)
  if (!proyeccion || proyeccion.distanciaM > DISTANCIA_MAXIMA_AL_CAMINO_M) return coords
  return cortarTrazado(puntos, proyeccion.progresoM).resto.map((q) => [q.lon, q.lat] as [number, number])
}
