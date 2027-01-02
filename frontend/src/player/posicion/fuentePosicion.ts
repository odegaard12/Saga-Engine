/**
 * 23/11: UNA sola fuente de verdad de dónde está cada jugador en el mapa (el organizador: «que se queden donde están, mueva la
 * cámara lo que mueva»). Módulo puro (sin DOM, sin mapa, sin cámara): la cámara sólo PROYECTA lo que sale de aquí.
 *
 *   real(id)    UNA cadena por id: fix → banda muerta (compañeros: max(precisión, 12 m)) → deslizamiento entre fixes.
 *   dibujo(id)  = real + apartado, en METROS y sólo con geografía (posiciones reales + postes de los nodos).
 *
 * El apartado existe SÓLO para quien está pegado al poste de un nodo (disco de `R_DISCO_M` en el suelo, igual desde
 * cualquier cámara): se le lleva al borde del disco, como mucho `TOPE_APARTADO_M` de su sitio; lo que no cabe, al
 * abanico. TÚ nunca te apartas (`apartado(yo) = 0`): tu cuerpo es un obstáculo fijo que los demás esquivan. Cada uno
 * elige hueco por el hash de su id (no por el orden de llegada ni por quién más esté), y si el objetivo cambia el
 * apartado se anima de forma continua (`TAU_APARTADO_MS`): nadie se teletransporta.
 *
 * Retrato, cuerpo 3D, imagen fija, abanico, aro y pulso leen `dibujo` y no suman nada.
 *
 * 24/11 (el organizador: «el de otro jugador está pegadísimo al mío»): y entre PERSONAS, en cualquier sitio. El cuerpo y el retrato se
 * dibujan mucho más grandes que una persona (a z17,5 el retrato mide ~24 m de suelo), así que dos a 1,6 m se pisaban.
 * `separacionM` (la pone el mapa: el diámetro de la huella que se VE a este zoom, `separacionEntreJugadoresM`) es la
 * distancia mínima entre dos dibujos; quien está más cerca se separa lo mínimo (relajación por pares en metros del
 * MUNDO, en orden de id, con dirección por hash si coinciden): ni rumbo, ni inclinación, ni orden de llegada. Tú no
 * te mueves (los demás te hacen sitio), quien no se pisa con nadie queda en su sitio exacto, y nadie se aleja de
 * donde estaría más de `TOPE_GENTE_POR_SEPARACION` veces la separación (tope proporcional a la huella).
 *
 * 24/11 (el organizador: «que los retratos esquiven la moneda del nodo, pero debes hacerlo bien»): en 2D la moneda de cada nodo
 * es un obstáculo más, del tamaño con que se VE (`monedas`: su radio en pantalla más el del retrato y un margen, en metros
 * a este zoom, como la separación) y en la MISMA relajación que las personas: quien la pisa sale lo mínimo, hacia fuera
 * desde donde está (o por su hash si está encima), y quien le haga sitio también. Tú no te mueves. En 3D no cuenta (el
 * cuerpo está de pie junto al poste): cada uno lleva `pesoMoneda` (1 con su retrato y las monedas a la vista, 0 con su
 * cuerpo 3D o con postes) y su objetivo es el de 3D más ese peso por lo que añade la moneda, así que el fundido de vista y
 * el suavizado (`TAU_APARTADO_MS`) lo llevan y lo traen sin saltos.
 *
 * 25/11 (el organizador: «¿y en 3D?»): en 3D el disco de `R_DISCO_M` quedaba dentro de la peana que se VE (el nodo se dibuja a tamaño
 * de pantalla: a z17,5 la peana mide ~15 m de radio y el cuerpo ~30 m de alto), así que los demás se plantaban encima de la
 * peana y delante del poste. `peanaM` (la pone el mapa: el radio de la peana a este zoom más el aro del cuerpo) es el disco
 * de cada poste en la separación, como la moneda en 2D: sólo zoom y latitud, ni rumbo ni inclinación. Tú no te mueves.
 */
import { alCamino, masAdelante, porLaCurva } from '../avatares/rutaAndada'
import { Anclas, Deslizador, distanciaM, PRECISION_SUPUESTA_M, SuavizadoPropio, type DeslizadorOpciones, type Pista } from '../avatares/movimientoSuave'

export type Punto = { lat: number; lon: number }
/** 24/11: el poste de un nodo y su moneda de la vista 2D: radio del dibujo (px a tamaño 1) y lo mínimo que se toca (px). */
export type Poste = Punto & { dibujo?: Punto; monedaPx?: number; toquePx?: number; entrada?: Punto & { m: number } }
/**
 * 25/11 (el organizador: «el halo del nodo es la zona desde la que se entra; quien está dentro debe verse dentro»): el halo del nodo en
 * juego (`Poste.entrada`: su punto real y su radio de entrada en m). `radioM` = el radio con que se DIBUJA el halo a este zoom
 * (el real, o más si la peana o la moneda no dejarían sitio: `radioDelHaloM`), `dentroM` = dónde empieza el anillo (peana en
 * 3D, moneda en 2D) y `huellaM` = el radio de un dibujo (aro del cuerpo o retrato) con su margen.
 */
export type HaloDelNodo = {
  radioM: (radioReal: number) => number
  dentroM: (p: Poste) => number
  huellaM: number
  huellaYoM?: number
  /**
   * 27/11 (el organizador: «si el halo para jugar es el rosa, ¿por qué los pones en el amarillo? deberían repartirse por el rosa»): lo
   * que del dibujo no puede salirse del halo ni pisar la peana. En 2D, el retrato entero (`huellaM`); en 3D, sólo los pies
   * (el aro de separación entre dos cuerpos es mucho mayor que lo que pisa el suelo): así ocupan todo el rosa.
   */
  bordeM?: number
}
type ZonaDelHalo = Metros & { centro: Punto; min: number; max: number; huella: number; huellaYo: number }

/** 22/12: sin `Math.hypot`, varias veces más lento que la raíz: se llama cientos de miles de veces por reparto. */
function largoDe(x: number, y: number): number {
  return Math.sqrt(x * x + y * y)
}

/**
 * 25/11: a qué distancia del centro del halo se dibuja quien está REALMENTE a `d` m (radio real `r`, halo dibujado `h`, anillo
 * desde `a`, huella `f`). Dentro (d ≤ r): en el anillo, de `a` a `h − f`, en proporción. Fuera: más allá de `h + f`, y cada vez
 * menos empujado según se aleja (d + Δ·e^(−(d−r)/Δ), Δ = h + f − r: nunca adelanta a quien está más lejos).
 */
export function distanciaEnElHalo(d: number, r: number, h: number, a: number, f: number): number {
  if (d <= r) return a + (Math.max(a, h - f) - a) * (r > 0 ? d / r : 0)
  const delta = h + f - r
  return delta > 0 ? d + delta * Math.exp(-(d - r) / delta) : d
}

function zonaDelHalo(p: Punto, clave: string, postes: readonly Poste[], halo: HaloDelNodo, rumbo: number | null): ZonaDelHalo | null {
  for (const poste of postes) {
    const c = poste.entrada
    if (!c || !(c.m > 0)) continue
    const r = c.m
    const h = Math.max(r, halo.radioM(r))
    const a = Math.max(R_DISCO_M, halo.dentroM(poste))
    const f = halo.bordeM ?? halo.huellaM
    const e = (p.lon - c.lon) * mLon(c.lat)
    const n = (p.lat - c.lat) * M_LAT
    const d = largoDe(e, n)
    const dentro = d <= r
    const g = distanciaEnElHalo(d, r, h, a, f)
    if (!dentro && g - d < 0.01) return null
    // Hacia fuera desde donde está; encima del centro, hacia donde venía (tú) o por su hash.
    const ang =
      d >= TU_CERCA_DEL_POSTE_M
        ? Math.atan2(n, e)
        : rumbo !== null && Number.isFinite(rumbo)
          ? Math.PI / 2 - ((rumbo + 180) * Math.PI) / 180
          : (hashDeId(clave) % 3600) * (Math.PI / 1800)
    return { este: Math.cos(ang) * g - e, norte: Math.sin(ang) * g - n, centro: c, min: dentro ? a : h + f, max: dentro ? Math.max(a, h - f) : Infinity, huella: halo.huellaM, huellaYo: halo.huellaYoM ?? halo.huellaM }
  }
  return null
}
/**
 * 24/11: las monedas en el suelo a este zoom (las pone el mapa con la separación): metros por píxel (con el fundido de
 * lejos), el tamaño de los nodos (`icon-size`) y el radio del retrato más el margen (px). `mpp` 0 = sin monedas.
 */
export type MedidaDeMonedas = { mpp: number; escala: number; retratoPx: number }

/** 24/11: lo más cerca (m) del poste que puede quedar el centro de un retrato sin tapar su moneda; 0 si no tiene. */
export function radioDeMonedaM(p: Poste, m: MedidaDeMonedas): number {
  if (!p.monedaPx || !(m.mpp > 0)) return 0
  return (Math.max(p.monedaPx * m.escala, p.toquePx ?? 0) + m.retratoPx) * m.mpp
}
export type Metros = { este: number; norte: number }

/** Radio del disco de suelo alrededor del poste de un nodo donde nadie (salvo tú) se queda. */
export const R_DISCO_M = 5
/** Lo más lejos de su sitio real que se dibuja alguien apartado. */
export const TOPE_APARTADO_M = 8
/** Separación mínima entre dos cuerpos apartados (o de uno con el tuyo). */
export const SEPARACION_M = 1.6
/**
 * 24/11: lo más que se aleja alguien al hacer sitio a los demás, en separaciones (2 = dos huellas): con tú en medio y
 * seis alrededor caben en el primer anillo (1 separación); el séptimo y siguientes, en el segundo (~1,7).
 */
export const TOPE_GENTE_POR_SEPARACION = 2
/**
 * 11/12 (Óscar en el iPhone: «las fotos giran alrededor del personaje; si amplío o desamplío, se mueven»): la separación entre dos
 * personas que se pisan es de METROS DEL SUELO fijos, la misma a cualquier zoom, giro e inclinación (medida en píxeles, a z13 pedía
 * ~70 m y las fotos se desplazaban al ampliar). Con zoom lejano las fotos grandes se pisan: se prefiere eso a que se muevan.
 * 15/12 (el dueño: «se reubican al ampliar»): 1,5 m, entre los demás y contigo, en 2D y 3D: lo justo para que dos cuerpos no se metan
 * uno en otro; que se pisen un poco en pantalla vale (gente junta), y lejos los que se tapan van en un grupo con su número.
 */
export const SEPARACION_FIJA_M = 1.5
/**
 * 27/11 (el organizador: «con mucha gente en el nodo, que se encojan y quepan todos, con animación»): a partir de este número de
 * jugadores dentro del halo (sin contarte), los demás se dibujan más pequeños, poco a poco hasta `ESCALA_MINIMA_GENTE` con
 * `GENTE_PARA_LA_MINIMA` o más. Tú siempre a tamaño completo.
 */
export const GENTE_SIN_ENCOGER = 7
export const GENTE_PARA_LA_MINIMA = 15
// 27/11 (el organizador, al ver la hoja 9: «el antes me valía; los quiero igual de tamaño»): nadie encoge. Si no caben en el halo, la burbuja.
export const ESCALA_MINIMA_GENTE = 1
/** 02/01: con cuerpos, lo justo para que no se note quién encoge: a 0,5, con cuatro personas junto al nodo parecían niños al lado de ti. */
export const ESCALA_MINIMA_GENTE_3D = 0.8
/** Y los sitios que la cuenta ideal del anillo guarda de más en 3D (cuerpos grandes, la peana y tu aro): sin ellos quedaba gente en la burbuja. */
export const MARGEN_CUERPOS_EN_HALO = 3
/** Lo que tarda el cambio de tamaño en llegar al 63 % (unos 0,9 s al 95 %); con movimiento reducido, al instante. */
export const TAU_ESCALA_MS = 300

/** 27/11: el tamaño de los demás dentro del halo con `n` jugadores dentro (sin ti): 1 hasta 7, y baja suave hasta la mínima. */
export function escalaPorGente(n: number): number {
  if (n <= GENTE_SIN_ENCOGER) return 1
  const t = Math.min(1, (n - GENTE_SIN_ENCOGER) / (GENTE_PARA_LA_MINIMA - GENTE_SIN_ENCOGER))
  const suave = t * t * (3 - 2 * t)
  return 1 - (1 - ESCALA_MINIMA_GENTE) * suave
}

/** Pasadas de la relajación entre personas (con 15 jugadores, ~15·14/2·40 = 4200 pares por cálculo: nada). */
const PASADAS_GENTE = 40
/** 24/11: lo que se da por bueno (m): sin esto, el redondeo seguía empujando milímetros las 40 pasadas (3 ms por dibujo con 15). */
const HOLGURA_M = 0.001
/** Constante de tiempo con la que el apartado alcanza su objetivo (~0,6 s para el 90 %). */
export const TAU_APARTADO_MS = 260
/** Lo que dura el fundido de quien salta más de `saltoM` (teleport de verdad: se funde, no se pinta de golpe). */
export const FUNDIDO_SALTO_MS = 500
/** Banda muerta mínima de un compañero (su precisión, si es mayor): quieto con ruido de GPS, no se mueve. */
export const BANDA_MUERTA_M = 12
/** 02/01: a cuánto del trazado se dibuja a alguien sobre él, según la precisión de su GPS (ver `alCamino`). */
export const AL_CAMINO_M: readonly [number, number] = [5, 12]
/**
 * 30/12 (iPhone: «andaba por el mapa, paraba en un sitio y seguía»): un compañero quieto dentro de casa andaba hasta un tercio del tiempo: el error del GPS deriva
 * despacio, y en cuanto salía una vez de la banda cada deriva hacia el mismo lado contaba como otro paso. Para que cuente, tiene que ir a ritmo de paseo.
 */
const PASEO_MS = 0.4
/**
 * 30/12: quien dice que está quieto se queda donde está, salvo que su GPS se vaya a más de esto. Los primeros fixes quieto aún cuentan: al llegar andando, el
 * último antes de pararse queda decenas de metros atrás.
 */
const TOPE_QUIETO_M = 80
const FIXES_AL_PARARSE = 2

/**
 * Cómo desliza un compañero: al ritmo de SU latido (hasta 90 s), sin pasar de un trote; sólo un salto grande es teleport.
 * 24/11 (el organizador: «si alguien se mueve 5 o 10 m, que no se ponga a correr»): quien llevaba más de 95 s quieto (o acababa de
 * aparecer) no tenía ritmo y usaba el de un GPS (1,3 s): cruzaba sus 12-40 m de banda muerta a 3,2 m/s. Ahora, sin ritmo visto,
 * el de un latido (30 s); nunca más lento que un paso lento (0,6 m/s: anda, no patina quieto); y teleport (fundido) sólo si
 * salta más de 150 m y a pie no se llega en lo que pasó desde su fix anterior (o lleva más de 95 s sin señal).
 */
/** 02/01: a quien anda a este paso (m/s) se le adelanta (`porDelante`). */
const ADELANTA_MS = [0.3, 2.2] as const
export const OPCIONES_COMPANERO: DeslizadorOpciones = {
  maxMs: 95000,
  pausaRitmoMs: 95000,
  saltoM: 150,
  // El último intervalo manda casi entero: el deslizamiento dura lo que tardó el latido anterior (no una media que se queda corta).
  pesoRitmo: 0.85,
  ritmoInicialMs: 30000,
  velocidadMinima: 0.6,
  // 24/11: sin señal un rato (zona mala, todos a la vez): se pone al día deslizándose, no con un fundido.
  alcanceTrasPausa: true,
}

const M_LAT = 111320
const mLon = (lat: number) => M_LAT * Math.cos((lat * Math.PI) / 180)

/** Hash FNV-1a de 32 bits: estable entre sesiones y móviles (la ranura de cada id no depende del orden de llegada). */
export function hashDeId(id: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

export type ApartadoDe = { este: number; norte: number; abanico: { id: string; lat: number; lon: number } | null }

/**
 * 11/12 (Óscar: «con el mapa inclinado a 65° se pisan las fotos»): la cámara, sólo para MEDIR la separación entre personas en
 * PANTALLA (no en metros): inclinación (rad, 0 = cenital) y rumbo (rad, hacia donde está «arriba»). Inclinado, un metro hacia
 * donde mira la cámara se ve cos(inclinación) veces más corto que uno de lado, y dos retratos a la separación en metros se
 * tapaban. La pone el mapa cuantizada (5° y 15°) para que girar un poco no mueva a nadie; sin ella, todo en metros como antes.
 */
/** `distanciaM` (opcional): de la cámara al centro de la pantalla, en metros del suelo; con ella se mide también la perspectiva. */
export type VistaDeCamara = { inclinacion: number; rumbo: number; distanciaM?: number }
/** Lo más que se acorta un metro de fondo (inclinación máxima 72°): acota cuánto se ensancha la separación. */
const COS_INCLINACION_MIN = 0.3

/**
 * Función pura: cuánto se aparta cada compañero de su sitio real (metros) y quién va al abanico. Sólo mira posiciones
 * reales y postes: ni cámara, ni zoom, ni orden de llegada. `yo` es obstáculo fijo (nunca se aparta).
 */
export function apartadosDelMundo(entrada: {
  yo: Punto | null
  otros: readonly { id: string; real: Punto }[]
  postes: readonly Poste[]
  /** 24/11: distancia mínima entre dos personas dibujadas (m); 0 = sólo los postes. */
  separacionM?: number
  /**
   * 14/12 (iPhone: «mi retrato pisa al de ella, a ~40 px»): lo mínimo (m) a que queda cualquier otro de TI: lo que mide un retrato o el aro de tu
   * cuerpo a este zoom (la separación fija de 6 m, a z19 o menos, es menos que un retrato). Sólo cuenta contigo; entre los demás sigue `separacionM`.
   */
  separacionYoM?: number
  /** 24/11: con monedas (vista 2D), nadie tapa la de ningún poste. */
  monedas?: MedidaDeMonedas
  /** 25/11: radio (m) de la peana 3D de cada poste más el aro de un cuerpo; 0 = sólo `R_DISCO_M`. */
  peanaM?: number
  /** 25/11: el halo del nodo en juego: quien está dentro, dentro del anillo; quien está fuera, fuera. */
  halo?: HaloDelNodo
  /** 11/12: la inclinación y el rumbo con que se ve (la separación entre personas se mide en pantalla); sin ella, en metros. */
  vista?: VistaDeCamara
  /** 14/12: la cámara de AHORA (inclinación y rumbo) con que se mide, EN PANTALLA, sólo la separación contigo (separacionYoM). */
  vistaYo?: VistaDeCamara
  /** 14/12 (noche): la cámara de ahora con que se miden, EN PANTALLA, las separaciones entre los demás (sólo eso: ni halo ni postes). */
  vistaPar?: VistaDeCamara
}): Map<string, ApartadoDe> {
  const salida = new Map<string, ApartadoDe>()
  const { yo, otros, postes } = entrada
  const porPoste = new Map<number, { id: string; e: number; n: number }[]>()
  const zonas = new Map<string, ZonaDelHalo>()
  for (const o of otros) {
    salida.set(o.id, { este: 0, norte: 0, abanico: null })
    const z = entrada.halo ? zonaDelHalo(o.real, o.id, postes, entrada.halo, null) : null
    if (z) {
      salida.set(o.id, { este: z.este, norte: z.norte, abanico: null })
      zonas.set(o.id, z)
      continue
    }
    let mejor = -1
    let dMejor = R_DISCO_M
    let ve = 0
    let vn = 0
    postes.forEach((p, i) => {
      const e = (o.real.lon - p.lon) * mLon(p.lat)
      const n = (o.real.lat - p.lat) * M_LAT
      const d = largoDe(e, n)
      if (d < dMejor) {
        dMejor = d
        mejor = i
        ve = e
        vn = n
      }
    })
    if (mejor >= 0) porPoste.set(mejor, [...(porPoste.get(mejor) ?? []), { id: o.id, e: ve, n: vn }])
  }
  // 27/11 (noche, el organizador con la hoja 10: «abajo vacío; en las peanas de los nodos 4 y 5»): los de dentro, repartidos por TODO
  // el halo (`repartirPorElHalo`), con las peanas o monedas de todos los nodos, tú y la burbuja como obstáculos. Quien no
  // cabe, a la burbuja «+N» (se abre al tocarla o al acercar el mapa). Ya colocados, la separación no los mueve.
  const fijos: { e: number; n: number; r: number; centro: Punto }[] = []
  const colocados = new Set<string>()
  const dentro = [...zonas.entries()].filter(([, z]) => Number.isFinite(z.max))
  if (dentro.length) {
    const z0 = dentro[0][1]
    const c = z0.centro
    const kLon = mLon(c.lat)
    const id = `abanico-halo-${c.lat.toFixed(6)}-${c.lon.toFixed(6)}`
    const enC = (p: Punto) => ({ e: (p.lon - c.lon) * kLon, n: (p.lat - c.lat) * M_LAT })
    const reales = new Map(otros.map((o) => [o.id, o.real]))
    const mon = entrada.monedas && entrada.monedas.mpp > 0 ? entrada.monedas : null
    const obstaculos: Disco[] = postes.map((p) => ({ ...enC(p), r: Math.max(R_DISCO_M, entrada.peanaM ?? 0, mon ? radioDeMonedaM(p, mon) : 0) }))
    // 11/12: tú, un disco EN PANTALLA (con la cámara inclinada, uno que va hacia delante se ve más cerca de lo que está).
    if (yo) obstaculos.push({ ...enC(yo), r: (z0.huella + z0.huellaYo + HOLGURA_M) * (entrada.vista ? FACTOR_PAR_EN_PANTALLA : 1), pantalla: !!entrada.vista })
    const gente = dentro.map(([k]) => {
      const q = enC(reales.get(k) as Punto)
      const s = salida.get(k) as ApartadoDe
      return { id: k, e: q.e + s.este, n: q.n + s.norte, d: largoDe(q.e, q.n) }
    })
    repartirPorElHalo(
      gente,
      z0,
      obstaculos,
      (k, e, n) => {
        const q = enC(reales.get(k) as Punto)
        const fila = salida.get(k) as ApartadoDe
        fila.este = e - q.e
        fila.norte = n - q.n
        colocados.add(k)
      },
      (ids, e, n) => {
        for (const k of ids) {
          ;(salida.get(k) as ApartadoDe).abanico = { id, lat: c.lat + n / M_LAT, lon: c.lon + e / kLon }
          zonas.delete(k)
        }
        fijos.push({ e, n, r: z0.huella + z0.huellaYo, centro: c })
      },
      entrada.vista
    )
  }
  for (const [i, lista] of porPoste) {
    const poste = postes[i]
    const tuyo = yo ? { e: (yo.lon - poste.lon) * mLon(poste.lat), n: (yo.lat - poste.lat) * M_LAT } : null
    const colocados: { e: number; n: number }[] = tuyo ? [tuyo] : []
    // Por id: quién se coloca antes sólo importa entre los que comparten poste (y sólo si chocan).
    lista.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    const idAbanico = `abanico-poste-${poste.lat.toFixed(6)}-${poste.lon.toFixed(6)}`
    const aH = (hashDeId(idAbanico) % 360) * (Math.PI / 180)
    const sitioAbanico = {
      lat: poste.lat + (Math.sin(aH) * R_DISCO_M) / M_LAT,
      lon: poste.lon + (Math.cos(aH) * R_DISCO_M) / mLon(poste.lat),
    }
    for (const q of lista) {
      const libre = (c: { e: number; n: number }) =>
        largoDe(c.e - q.e, c.n - q.n) <= TOPE_APARTADO_M && colocados.every((o) => largoDe(o.e - c.e, o.n - c.n) >= SEPARACION_M)
      const candidatos: { e: number; n: number }[] = []
      // 1) Hacia fuera desde donde está (lo mínimo que se mueve); sin dirección (encima del poste), por su hash.
      const a0 = largoDe(q.e, q.n) >= 1 ? Math.atan2(q.n, q.e) : (hashDeId(q.id) % 3600) * (Math.PI / 1800)
      candidatos.push({ e: Math.cos(a0) * R_DISCO_M, n: Math.sin(a0) * R_DISCO_M })
      // 2) Su ranura por hash en anillos cada vez más anchos (hasta el tope); si choca, la contigua.
      const h = hashDeId(q.id)
      for (const rho of [R_DISCO_M, R_DISCO_M + 1.5, TOPE_APARTADO_M - 0.5]) {
        const k = Math.max(6, Math.floor((2 * Math.PI * rho) / SEPARACION_M))
        const base = h % k
        for (let j = 0; j < k; j += 1) {
          const idx = (base + (j % 2 ? -(j + 1) / 2 : j / 2) + 2 * k) % k
          candidatos.push({ e: Math.cos((2 * Math.PI * idx) / k) * rho, n: Math.sin((2 * Math.PI * idx) / k) * rho })
        }
      }
      const c = candidatos.find(libre)
      const fila = salida.get(q.id) as ApartadoDe
      if (!c) {
        fila.abanico = { id: idAbanico, ...sitioAbanico }
        continue
      }
      colocados.push(c)
      fila.este = c.e - q.e
      fila.norte = c.n - q.n
    }
  }
  const sep = entrada.separacionM ?? 0
  if ((sep > 0 || zonas.size) && otros.length) separarPersonas(yo, otros, postes, sep, salida, zonas, fijos, colocados, entrada.vista ?? entrada.vistaPar, entrada.separacionYoM || sep, entrada.vistaYo)
  if (dentro.length) llevarALaBurbuja(otros, salida, zonas, fijos, yo)
  return salida
}

/**
 * 27/11 (noche): reparte a los de dentro del halo por TODO el disco, del borde de la peana (o la moneda) al del rosa. Cada uno
 * parte de su rumbo real; cuanta más gente dentro, más se acerca a un reparto uniforme: su radio, del real al de su puesto por
 * distancia en un anillo de igual área, y la separación buscada, de dos huellas a la de una malla hexagonal que llena el sitio
 * libre (`GENTE_PARA_LLENAR` o más: el disco entero). Relajación por pares en orden de id con los obstáculos fijos (peanas o
 * monedas de todos los nodos, tú, la burbuja); al final, dos huellas como mínimo. Si alguien aún pisa algo, a la burbuja «+N»:
 * se pone en el sitio libre más cercano a él y se lleva también al más cercano (una burbuja de uno no ahorra sitio).
 */
export const GENTE_PARA_LLENAR = 5
/**
 * 11/12: con la cámara inclinada, dos fotos del halo piden esta fracción de la separación del anillo EN PANTALLA (no en metros):
 * dos huellas del suelo son un óvalo en pantalla y, a 65°, las que iban una tras otra hacia la cámara se pisaban (medido en el
 * arnés a z17 con 9 compañeros: 5 parejas con menos de 0,85 de foto entre sí; ahora 0). El anillo es estrecho, así que quien no
 * cabe así va a la burbuja «+N» (lo de siempre cuando no hay sitio). 0,85 = el umbral con que el banco cuenta una foto pisada.
 */
const FACTOR_PAR_EN_PANTALLA = 0.85
/** Pasadas del reparto: suave (separación de la malla), dura (dos huellas) y tras mandar a alguien a la burbuja. */
const PASADAS_HALO = { suave: 30, dura: 50, tras: 20 }
function repartirPorElHalo(
  gente: readonly { id: string; e: number; n: number; d: number }[],
  z: { min: number; max: number; huella: number; huellaYo: number },
  obstaculos: readonly Disco[],
  poner: (id: string, e: number, n: number) => void,
  aBurbuja: (ids: readonly string[], e: number, n: number) => void,
  vista?: VistaDeCamara
): void {
  // 11/12 (fotos solapadas dentro del halo con 65° de inclinación): la distancia entre dos se mide EN PANTALLA (el rumbo gira el
  // suelo y la inclinación acorta lo que va hacia delante en cos); el anillo y las peanas siguen en metros del suelo, que es como se
  // dibuja el halo. Sin vista, todo en metros como antes.
  const cI = vista ? Math.max(COS_INCLINACION_MIN, Math.cos(vista.inclinacion)) : 1
  const sR = vista ? Math.sin(vista.rumbo) : 0
  const cR = vista ? Math.cos(vista.rumbo) : 1
  const enPantalla = (e: number, n: number) => (vista ? largoDe(e * cR - n * sR, (e * sR + n * cR) * cI) : largoDe(e, n))
  const deDisco = (e: number, n: number, o: Disco) => (o.pantalla ? enPantalla(e - o.e, n - o.n) : largoDe(e - o.e, n - o.n))
  const lo = z.min
  const hi = Math.max(z.min, z.max)
  const par = (2 * z.huella + 2 * HOLGURA_M) * (vista ? FACTOR_PAR_EN_PANTALLA : 1)
  const estrecho = hi - lo < par
  const anguloHash = (clave: string) => (hashDeId(clave) % 3600) * (Math.PI / 1800)
  type Sitio = { id: string; e: number; n: number }
  // Muestras del anillo de igual área (12 anillos de 36): el sitio libre y dónde cabe la burbuja.
  const muestras: { e: number; n: number }[] = []
  for (let i = 0; i < 12; i += 1) {
    const r = Math.sqrt(lo * lo + ((i + 0.5) / 12) * (hi * hi - lo * lo))
    for (let j = 0; j < 36; j += 1) muestras.push({ e: Math.cos(((j + (i % 2) / 2) * Math.PI) / 18) * r, n: Math.sin(((j + (i % 2) / 2) * Math.PI) / 18) * r })
  }
  const libreDe = (p: { e: number; n: number }, lista: readonly Disco[]) => {
    for (const o of lista) if (deDisco(p.e, p.n, o) < o.r - HOLGURA_M) return false
    return true
  }
  // Relajación por pares (en orden de id) a `dist` (con `k` < 1, suave), obstáculos duros y el anillo que proyecta.
  const relajar = (p: Sitio[], obst: readonly Disco[], dist: number, k: number, pasadas: number) => {
    const n = p.length
    for (let pasada = 0; pasada < pasadas; pasada += 1) {
      let algo = false
      for (let i = 0; i < n; i += 1) {
        const a = p[i]
        for (let j = i + 1; j < n; j += 1) {
          const b = p[j]
          let ue = b.e - a.e
          let un = b.n - a.n
          const tope = vista ? dist / cI : dist
          if (ue >= tope || ue <= -tope || un >= tope || un <= -tope) continue
          const dg = Math.sqrt(ue * ue + un * un)
          const d = vista ? enPantalla(ue, un) : dg
          if (d >= dist - HOLGURA_M) continue
          algo = true
          if (dg < 1e-6) {
            const ang = anguloHash(`${a.id}|${b.id}`)
            ue = Math.cos(ang)
            un = Math.sin(ang)
          } else {
            ue /= dg
            un /= dg
          }
          // En un anillo más estrecho que dos huellas no hay sitio hacia dentro o fuera: se apartan a lo largo de él (si no,
          // el anillo los devolvía y se quedaban pisándose).
          if (estrecho) {
            const re = (a.e + b.e) / 2
            const rn = (a.n + b.n) / 2
            const rr = Math.sqrt(re * re + rn * rn)
            if (rr > 1e-6) {
              const proy = (ue * -rn + un * re) / rr
              const signo = Math.abs(proy) > 1e-3 ? Math.sign(proy) : hashDeId(`${a.id}|${b.id}`) % 2 ? 1 : -1
              ue = (-rn / rr) * signo
              un = (re / rr) * signo
            }
          }
          // En pantalla, lo que falta se recorre en el suelo en la dirección elegida: `enPantalla(u)` píxeles por metro en ella.
          const m = (((dist - d) / 2) * k) / (vista ? enPantalla(ue, un) : 1)
          a.e -= ue * m
          a.n -= un * m
          b.e += ue * m
          b.n += un * m
        }
        for (const o of obst) {
          const de = a.e - o.e
          const dn = a.n - o.n
          const alcance = o.pantalla && vista ? o.r / cI : o.r
          if (de >= alcance || de <= -alcance || dn >= alcance || dn <= -alcance) continue
          const d = Math.sqrt(de * de + dn * dn)
          if (o.pantalla && vista) {
            if (enPantalla(de, dn) >= o.r - HOLGURA_M) continue
            algo = true
            const ang = d < 1e-6 ? anguloHash(a.id) : Math.atan2(dn, de)
            const k = o.r / enPantalla(Math.cos(ang), Math.sin(ang))
            a.e = o.e + Math.cos(ang) * k
            a.n = o.n + Math.sin(ang) * k
            continue
          }
          if (d >= o.r - HOLGURA_M) continue
          algo = true
          // En el anillo estrecho, a lo largo de él: el ángulo justo para quedar a `o.r` del obstáculo en su mismo radio.
          const ra = Math.min(hi, Math.max(lo, Math.sqrt(a.e * a.e + a.n * a.n)))
          const ro = Math.sqrt(o.e * o.e + o.n * o.n)
          const cos = estrecho && ra > 1e-6 && ro > 1e-6 ? (ra * ra + ro * ro - o.r * o.r) / (2 * ra * ro) : 2
          if (cos > -1 && cos < 1) {
            const ao = Math.atan2(o.n, o.e)
            const rel = Math.atan2(Math.sin(Math.atan2(a.n, a.e) - ao), Math.cos(Math.atan2(a.n, a.e) - ao))
            const t = ao + (Math.abs(rel) > 1e-6 ? Math.sign(rel) : hashDeId(a.id) % 2 ? 1 : -1) * (Math.acos(cos) + 1e-4)
            a.e = Math.cos(t) * ra
            a.n = Math.sin(t) * ra
            continue
          }
          const ang = d < 1e-6 ? anguloHash(a.id) : Math.atan2(dn, de)
          a.e = o.e + Math.cos(ang) * o.r
          a.n = o.n + Math.sin(ang) * o.r
        }
        // El anillo sólo proyecta (no cuenta como «algo se movió»: si no, no acababa nunca).
        const d = Math.sqrt(a.e * a.e + a.n * a.n)
        const t = Math.min(hi, Math.max(lo, d))
        if (Math.abs(t - d) >= HOLGURA_M) {
          const ang = d < 1e-6 ? anguloHash(a.id) : Math.atan2(a.n, a.e)
          a.e = Math.cos(ang) * t
          a.n = Math.sin(ang) * t
        }
      }
      if (!algo) break
    }
  }
  // Quien más pisa algo (o se sale del anillo), si alguien: -1 = todos bien.
  const pisa = (p: readonly Sitio[], obst: readonly Disco[], i: number) => {
    const a = p[i]
    const r = Math.sqrt(a.e * a.e + a.n * a.n)
    let v = Math.max(lo - r, r - hi)
    for (let j = 0; j < p.length; j += 1) if (j !== i) v = Math.max(v, par - enPantalla(a.e - p[j].e, a.n - p[j].n))
    for (const o of obst) v = Math.max(v, o.r - deDisco(a.e, a.n, o))
    return v
  }
  // Quienes pisan algo, de quien más a quien menos (a igual, el de id mayor primero).
  const pisones = (p: readonly Sitio[], obst: readonly Disco[]) =>
    p
      .map((q, i) => ({ q, v: pisa(p, obst, i) }))
      .filter((x) => x.v > 0.05)
      .sort((x, y) => y.v - x.v || (x.q.id < y.q.id ? 1 : -1))
      .map((x) => x.q)
  const lista = [...gente].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const n = lista.length
  // Semillas: su rumbo real y, con más gente, el radio de su puesto por distancia en un anillo de igual área.
  const area = (Math.PI * (hi * hi - lo * lo) * muestras.filter((p) => libreDe(p, obstaculos)).length) / muestras.length
  const malla = Math.sqrt((2 * area) / (Math.sqrt(3) * Math.max(1, n)))
  const w = Math.min(1, Math.max(0, (n - 1) / (GENTE_PARA_LLENAR - 1)))
  const D = Math.max(par, par + w * (0.85 * malla - par))
  const puesto = new Map([...lista].sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1)).map((g, i) => [g.id, (i + 0.5) / n]))
  let p: Sitio[] = lista.map((g) => {
    const d0 = largoDe(g.e, g.n)
    const a = d0 > 1e-6 ? Math.atan2(g.n, g.e) : anguloHash(g.id)
    const rLin = Math.min(hi, Math.max(lo, d0))
    const r = rLin + w * (Math.sqrt(lo * lo + (puesto.get(g.id) as number) * (hi * hi - lo * lo)) - rLin)
    return { id: g.id, e: Math.cos(a) * r, n: Math.sin(a) * r }
  })
  if (D > par) relajar(p, obstaculos, D, 0.5, PASADAS_HALO.suave)
  let obst = obstaculos
  let burbuja: Disco | null = null
  const enBurbuja: string[] = []
  // La burbuja, en el sitio libre más cercano a `q`, y con `q` dentro el más cercano a ella (o, si ni con la mitad de sitio más
  // del que deja una colocación voraz cabrían todos, ya de una vez los más cercanos que sobran: muchas menos vueltas).
  const abrirBurbuja = (q: Sitio, fuera: Set<string>) => {
    let mejor = { d: Infinity, e: q.e, n: q.n }
    for (const s of muestras) {
      const d = largoDe(s.e - q.e, s.n - q.n)
      if (d < mejor.d && libreDe(s, obstaculos)) mejor = { d, ...s }
    }
    const b = { e: mejor.e, n: mejor.n, r: z.huella + z.huellaYo + HOLGURA_M }
    burbuja = b
    obst = [...obstaculos, b]
    const puestos: { e: number; n: number }[] = []
    for (const s of muestras) if (libreDe(s, obst) && puestos.every((x) => (x.e - s.e) ** 2 + (x.n - s.n) ** 2 >= par * par)) puestos.push(s)
    const caben = Math.ceil(puestos.length * 1.5) + 1
    const cerca = p.filter((x) => x !== q).sort((x, y) => largoDe(x.e - b.e, x.n - b.n) - largoDe(y.e - b.e, y.n - b.n))
    for (const x of cerca.slice(0, Math.max(1, p.length - caben - 1))) fuera.add(x.id)
  }
  const sacar = (fuera: Set<string>) => {
    enBurbuja.push(...fuera)
    p = p.filter((x) => !fuera.has(x.id))
  }
  // Si ya de entrada no caben ni de lejos (cuenta voraz), la burbuja antes de relajar (relajar lo imposible es lo que cuesta).
  {
    const puestos: { e: number; n: number }[] = []
    for (const s of muestras) if (libreDe(s, obstaculos) && puestos.every((x) => (x.e - s.e) ** 2 + (x.n - s.n) ** 2 >= par * par)) puestos.push(s)
    const malos = pisones(p, obstaculos)
    if (malos.length && n > Math.ceil(puestos.length * 1.5) + 1) {
      const fuera = new Set([malos[0].id])
      abrirBurbuja(malos[0], fuera)
      sacar(fuera)
    }
  }
  // Dos huellas y un poco más primero (converge mucho antes), y luego las justas.
  relajar(p, obst, par * 1.15, 1, PASADAS_HALO.dura)
  relajar(p, obst, par, 1, PASADAS_HALO.dura)
  // Quien aún pisa algo, a la burbuja (de uno en uno, y los demás se recolocan desde donde estaban).
  for (let malos = pisones(p, obst); malos.length && p.length; malos = pisones(p, obst)) {
    const fuera = new Set([malos[0].id])
    if (!burbuja) abrirBurbuja(malos[0], fuera)
    sacar(fuera)
    relajar(p, obst, par * 1.15, 1, PASADAS_HALO.tras)
    relajar(p, obst, par, 1, PASADAS_HALO.tras)
  }
  for (const q of p) poner(q.id, q.e, q.n)
  const b = burbuja as Disco | null
  if (b && enBurbuja.length) aBurbuja(enBurbuja, b.e, b.n)
}

/**
 * 27/11: lo que garantiza que dentro del halo nadie se pisa: si tras repartirlos dos de dentro aún se tocan (o uno toca la
 * burbuja), el de id mayor pasa a la burbuja «+N» (que se crea en el anillo, junto a ellos, si no había).
 */
function llevarALaBurbuja(
  otros: readonly { id: string; real: Punto }[],
  salida: Map<string, ApartadoDe>,
  zonas: Map<string, ZonaDelHalo>,
  fijos: { e: number; n: number; r: number; centro: Punto }[],
  yo: Punto | null
): void {
  const enAnillo = [...zonas.entries()].filter(([, z]) => Number.isFinite(z.max))
  if (enAnillo.length < 2 && !fijos.length) return
  const z0 = (enAnillo[0] ?? [])[1]
  if (!z0) return
  const c = z0.centro
  const kLon = mLon(c.lat)
  const f = z0.huella
  const reales = new Map(otros.map((o) => [o.id, o.real]))
  const sitio = (id: string) => {
    const p = reales.get(id) as Punto
    const s = salida.get(id) as ApartadoDe
    return { e: (p.lon - c.lon) * kLon + s.este, n: (p.lat - c.lat) * M_LAT + s.norte }
  }
  const id = `abanico-halo-${c.lat.toFixed(6)}-${c.lon.toFixed(6)}`
  let burbuja = fijos[0] ?? null
  const tuyo = yo ? { e: (yo.lon - c.lon) * kLon, n: (yo.lat - c.lat) * M_LAT, r: f + z0.huellaYo } : null
  const ids = enAnillo.map(([k]) => k).sort()
  for (let vuelta = 0; vuelta < ids.length; vuelta += 1) {
    const libres = ids.filter((k) => !salida.get(k)?.abanico).map((k) => ({ k, ...sitio(k) }))
    let mover: string | null = null
    let donde: { e: number; n: number } | null = null
    for (let i = 0; i < libres.length && !mover; i += 1) {
      if (burbuja && largoDe(libres[i].e - burbuja.e, libres[i].n - burbuja.n) < burbuja.r - 0.05) mover = libres[i].k
      if (!mover && tuyo && largoDe(libres[i].e - tuyo.e, libres[i].n - tuyo.n) < tuyo.r - 0.05) {
        mover = libres[i].k
        donde = { e: libres[i].e, n: libres[i].n }
      }
      for (let j = i + 1; j < libres.length && !mover; j += 1)
        if (largoDe(libres[i].e - libres[j].e, libres[i].n - libres[j].n) < 2 * f - 0.05) {
          mover = libres[j].k
          donde = { e: (libres[i].e + libres[j].e) / 2, n: (libres[i].n + libres[j].n) / 2 }
        }
    }
    if (!mover) return
    if (!burbuja) {
      const d = donde as { e: number; n: number }
      const a = Math.atan2(d.n, d.e)
      const r = (z0.min + z0.max) / 2
      burbuja = { e: Math.cos(a) * r, n: Math.sin(a) * r, r: f + z0.huellaYo, centro: c }
      fijos.push(burbuja)
    }
    const b = burbuja
    ;(salida.get(mover) as ApartadoDe).abanico = { id, lat: c.lat + b.n / M_LAT, lon: c.lon + b.e / kLon }
    zonas.delete(mover)
  }
}

/**
 * 24/11: que nadie pise a nadie (ver la cabecera). Parte de donde los dejaron los postes y suma a `salida` lo mínimo
 * para que dos dibujos queden a `sep` o más: por pares (mitad cada uno; contigo, todo el otro), en orden de id y con
 * dirección por hash si coinciden. Nadie entra en el disco de un poste ni pasa del tope (`TOPE_GENTE_POR_SEPARACION`).
 */
function separarPersonas(
  yo: Punto | null,
  otros: readonly { id: string; real: Punto }[],
  postes: readonly Poste[],
  sep: number,
  salida: Map<string, ApartadoDe>,
  zonas: ReadonlyMap<string, ZonaDelHalo> = new Map(),
  fijos: readonly { e: number; n: number; r: number; centro: Punto }[] = [],
  colocados: ReadonlySet<string> = new Set(),
  vista?: VistaDeCamara,
  sepYo: number = sep,
  vistaYo?: VistaDeCamara
): void {
  // El origen de los metros: tú, o el de id menor (no el primero que llegó: cambiaría los decimales con el orden).
  const ref = yo ?? otros.reduce((a, b) => (b.id < a.id ? b : a)).real
  const kLon = mLon(ref.lat)
  const enM = (p: Punto) => ({ e: (p.lon - ref.lon) * kLon, n: (p.lat - ref.lat) * M_LAT })
  const gente = otros
    .filter((o) => !salida.get(o.id)?.abanico)
    .map((o) => {
      const a = salida.get(o.id) as ApartadoDe
      const q = enM(o.real)
      const z = zonas.get(o.id)
      const zona = z ? { ...enM(z.centro), min: z.min, max: z.max, huella: z.huella, huellaYo: z.huellaYo } : null
      return { id: o.id, fila: a, e0: q.e + a.este, n0: q.n + a.norte, e: q.e + a.este, n: q.n + a.norte, zona, fijo: colocados.has(o.id) }
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const tuyo = yo ? enM(yo) : null
  // El disco de cada poste: `R_DISCO_M` metros del suelo, siempre (11/12: ni la moneda ni la peana, que miden lo que el zoom
  // quiera, apartan ya la foto: se movía al ampliar). Ordenados por sitio (no por cómo llegaron).
  const discos = postes
    .map((p) => ({ ...enM(p), r: R_DISCO_M }))
    .sort((a, b) => a.n - b.n || a.e - b.e || a.r - b.r)
  const anguloHash = (clave: string) => (hashDeId(clave) % 3600) * (Math.PI / 1800)
  // 11/12: lo que mide en PANTALLA un desplazamiento (e, n) del suelo: el rumbo lo gira (arriba = hacia el rumbo) y la
  // inclinación acorta lo que va hacia delante en cos(inclinación). Sin vista, la longitud en metros (cI = 1, sin giro).
  const cI = vista ? Math.max(COS_INCLINACION_MIN, Math.cos(vista.inclinacion)) : 1
  const sR = vista ? Math.sin(vista.rumbo) : 0
  const cR = vista ? Math.cos(vista.rumbo) : 1
  const enPantalla = (e: number, n: number) => largoDe(e * cR - n * sR, (e * sR + n * cR) * cI)
  // 14/12 (noche): y la perspectiva (con `distanciaM`): lo que está más al fondo que tú se ve más pequeño, lo de delante, más grande.
  // Cuánto aumenta la pantalla en el punto medio de dos (desde ti, que estás en el centro de la pantalla).
  const sI = vista && vista.distanciaM ? Math.sin(vista.inclinacion) / vista.distanciaM : 0
  const oE = tuyo ? tuyo.e : 0
  const oN = tuyo ? tuyo.n : 0
  const aumento = (e: number, n: number) => (sI ? 1 / Math.max(0.2, 1 + ((e - oE) * sR + (n - oN) * cR) * sI) : 1)
  // 27/11: la burbuja «+N» del halo, como un obstáculo fijo (en los metros de aquí).
  const burbujas = fijos.map((f) => { const c = enM(f.centro); return { e: c.e + f.e, n: c.n + f.n, r: f.r } })
  // Lleva a `g` a `dMin` de un punto que no se mueve (tú, un poste). ¿Hizo falta? (Sin crear nada: va en cada pasada.)
  const salir = (g: { id: string; e: number; n: number }, f: { e: number; n: number }, dMin: number) => {
    const de = g.e - f.e
    const dn = g.n - f.n
    if (de >= dMin || de <= -dMin || dn >= dMin || dn <= -dMin) return false
    const d = largoDe(de, dn)
    if (d >= dMin - HOLGURA_M) return false
    if (d < 1e-6) {
      const a = anguloHash(g.id)
      g.e = f.e + Math.cos(a) * dMin
      g.n = f.n + Math.sin(a) * dMin
    } else {
      g.e = f.e + (de / d) * dMin
      g.n = f.n + (dn / d) * dMin
    }
    return true
  }
  // 11/12: como `salir`, pero `dMin` se mide en pantalla (sólo contra TI: la foto de los demás, un retrato que se queda de pie).
  const salirEnPantalla = (g: { id: string; e: number; n: number }, f: { e: number; n: number }, dMin: number) => {
    const de = g.e - f.e
    const dn = g.n - f.n
    if (enPantalla(de, dn) >= dMin - HOLGURA_M) return false
    const d = largoDe(de, dn)
    const a = d < 1e-6 ? anguloHash(g.id) : Math.atan2(dn, de)
    const k = dMin / enPantalla(Math.cos(a), Math.sin(a))
    g.e = f.e + Math.cos(a) * k
    g.n = f.n + Math.sin(a) * k
    return true
  }
  // 14/12: contigo, en pantalla con la cámara de ahora (`apartarDeTi`): justo al lado de ti, ni más cerca ni más lejos.
  const salirDeTi = (g: { id: string; e: number; n: number }, f: { e: number; n: number }, dMin: number, v: VistaDeCamara) => {
    const m = apartarDeTi(g.e - f.e, g.n - f.n, dMin, g.id, v)
    if (m.este === 0 && m.norte === 0) return false
    g.e += m.este
    g.n += m.norte
    return true
  }
  // 25/11: el halo manda sobre la separación: quien está dentro no sale del anillo (ni pisa la peana) y quien está fuera no
  // entra, aunque con mucha gente se queden más juntos de lo que pide `sep`.
  const limitar = (g: { id: string; e: number; n: number; zona: { e: number; n: number; min: number; max: number } | null }) => {
    const z = g.zona
    if (!z) return false
    const de = g.e - z.e
    const dn = g.n - z.n
    const d = largoDe(de, dn)
    const t = Math.min(z.max, Math.max(z.min, d))
    if (Math.abs(t - d) < HOLGURA_M) return false
    const a = d < 1e-6 ? anguloHash(g.id) : Math.atan2(dn, de)
    g.e = z.e + Math.cos(a) * t
    g.n = z.n + Math.sin(a) * t
    return true
  }
  // 27/11 (noche): los de dentro del halo ya están repartidos (`repartirPorElHalo`): no se mueven, los demás les hacen sitio.
  const pasadas = zonas.size ? PASADAS_GENTE * 3 : PASADAS_GENTE
  for (let pasada = 0; pasada < pasadas; pasada += 1) {
    let algo = false
    for (let i = 0; i < gente.length; i += 1) {
      const a = gente[i]
      for (let j = i + 1; j < gente.length; j += 1) {
        const b = gente[j]
        if (a.fijo && b.fijo) continue
        let ue = b.e - a.e
        let un = b.n - a.n
        // 11/12: en metros del suelo, `s` es lo más que hace falta (de cara a la cámara); en pantalla, `s` de verdad.
        const q = aumento((a.e + b.e) / 2, (a.n + b.n) / 2)
        const s = vista ? sep / cI / q : sep
        if (ue >= s || ue <= -s || un >= s || un <= -s) continue
        const d = largoDe(ue, un)
        // Lo que hay que separarse EN EL SUELO para quedar a `sep` en pantalla, yendo en la dirección en que ya están.
        let falta: number
        if (d < 1e-6) {
          const ang = anguloHash(`${a.id}|${b.id}`)
          ue = Math.cos(ang)
          un = Math.sin(ang)
          falta = vista ? sep / (enPantalla(ue, un) * q) : sep
        } else {
          falta = vista ? sep / ((enPantalla(ue, un) * q) / d) - d : sep - d
          if (vista ? enPantalla(ue, un) * q >= sep - HOLGURA_M : d >= sep - HOLGURA_M) continue
          ue /= d
          un /= d
        }
        algo = true
        // Con uno ya colocado en el halo, el otro se aparta todo.
        const ma = b.fijo ? falta : a.fijo ? 0 : falta / 2
        const mb = falta - ma
        a.e -= ue * ma
        a.n -= un * ma
        b.e += ue * mb
        b.n += un * mb
      }
      if (a.fijo) continue
      if (tuyo && (vistaYo ? salirDeTi(a, tuyo, sepYo, vistaYo) : vista ? salirEnPantalla(a, tuyo, sepYo) : salir(a, tuyo, sepYo))) algo = true
      for (const f of burbujas) if (salir(a, f, f.r)) algo = true
      for (const p of discos) if (salir(a, p, p.r)) algo = true
      // (El anillo sólo proyecta: no cuenta como «algo se movió», o la relajación no acababa nunca.)
      limitar(a)
    }
    if (!algo) break
  }
  const cYo = vistaYo ? Math.max(COS_INCLINACION_MIN, Math.cos(vistaYo.inclinacion)) : 1
  // 14/12 (noche): en un corro de N, el de en medio tiene que salir unas raíz de N huellas: el tope crece con el corro.
  const tope = (vista ? Math.max(sep, sepYo) / cI : Math.max(sep, sepYo / cYo)) * Math.max(TOPE_GENTE_POR_SEPARACION, Math.sqrt(gente.length + 1))
  for (const g of gente) {
    const de = g.e - g.e0
    const dn = g.n - g.n0
    const d = largoDe(de, dn)
    const k = d > tope ? tope / d : 1
    g.e = g.e0 + de * k
    g.n = g.n0 + dn * k
  }
  for (const g of gente) {
    limitar(g)
    g.fila.este += g.e - g.e0
    g.fila.norte += g.n - g.n0
  }
}

/**
 * 14/12 (con 10-15 jugadores a pocos metros de ti): el icono de un GRUPO (los que no caben, con su número) también queda a `sepM` de TI
 * como poco, medido en pantalla con `vista` (como `salirEnPantalla`): antes se dibujaba en el centroide de sus miembros, encima de ti.
 * Devuelve el apartado (m) desde el punto real del grupo.
 */
export function grupoFueraDeTi(g: Punto, yo: Punto, sepM: number, id: string, vista?: VistaDeCamara): Metros {
  return apartarDeTi((g.lon - yo.lon) * mLon(yo.lat), (g.lat - yo.lat) * M_LAT, sepM, id, vista)
}

/**
 * 14/12: lo que hay que mover (m del suelo) algo que está a (de, dn) m de ti para que quede a `sepM` EN PANTALLA con la cámara `vista`
 * (el rumbo gira, la inclinación acorta lo de fondo en cos y, con `distanciaM`, la perspectiva encoge lo de fondo y agranda lo de
 * delante), en la dirección en que ya está: ni un metro más. Ya a `sepM` o más, nada.
 * ponytail: la perspectiva se mide desde el centro de la pantalla como si tú estuvieras en él (el mapa te sigue); descentrado, un pelo.
 */
export function apartarDeTi(de: number, dn: number, sepM: number, id: string, vista?: VistaDeCamara): Metros {
  if (!(sepM > 0)) return { este: 0, norte: 0 }
  const cI = vista ? Math.max(COS_INCLINACION_MIN, Math.cos(vista.inclinacion)) : 1
  const sI = vista && vista.distanciaM ? Math.sin(vista.inclinacion) / vista.distanciaM : 0
  const sR = vista ? Math.sin(vista.rumbo) : 0
  const cR = vista ? Math.cos(vista.rumbo) : 1
  const enPantalla = (e: number, n: number) => {
    const fondo = e * sR + n * cR
    return largoDe(e * cR - n * sR, fondo * cI) / Math.max(0.2, 1 + fondo * sI)
  }
  if (enPantalla(de, dn) >= sepM - HOLGURA_M) return { este: 0, norte: 0 }
  const a = largoDe(de, dn) < 1e-6 ? (hashDeId(id) % 3600) * (Math.PI / 1800) : Math.atan2(dn, de)
  // Con perspectiva no es lineal: unas vueltas de punto fijo (converge en 3-4: el encogimiento es de unos %).
  let k = sepM
  for (let i = 0; i < 6; i += 1) k *= sepM / enPantalla(Math.cos(a) * k, Math.sin(a) * k)
  return { este: Math.cos(a) * k - de, norte: Math.sin(a) * k - dn }
}

type Disco = { e: number; n: number; r: number; pantalla?: boolean }
const fueraDeDiscos = (lista: readonly Disco[], e: number, n: number) => lista.every((p) => largoDe(e - p.e, n - p.n) >= p.r - HOLGURA_M)

/**
 * 24/11: el punto más cercano a `g` fuera de TODOS los discos (la moneda manda): o hacia fuera de uno desde donde está, o donde
 * se cortan dos. A menos de `cerca` m del centro de uno, hacia `anguloCerca` (rad, desde el este): no hay «hacia fuera».
 */
function salidaDeDiscos(g: { e: number; n: number }, lista: readonly Disco[], cerca: number, anguloCerca: number) {
  let mejor = Infinity
  let sitio: { e: number; n: number } | null = null
  const probar = (e: number, n: number) => {
    const d = largoDe(e - g.e, n - g.n)
    if (d < mejor && fueraDeDiscos(lista, e, n)) {
      mejor = d
      sitio = { e, n }
    }
  }
  for (const p of lista) {
    const d = largoDe(g.e - p.e, g.n - p.n)
    const a = d < cerca ? anguloCerca : Math.atan2(g.n - p.n, g.e - p.e)
    probar(p.e + Math.cos(a) * (p.r + HOLGURA_M), p.n + Math.sin(a) * (p.r + HOLGURA_M))
  }
  for (let i = 0; i < lista.length; i += 1)
    for (let j = i + 1; j < lista.length; j += 1) {
      const p = lista[i]
      const q = lista[j]
      const d = largoDe(q.e - p.e, q.n - p.n)
      if (d < 1e-6 || d >= p.r + q.r || d <= Math.abs(p.r - q.r)) continue
      const x = (d * d + p.r * p.r - q.r * q.r) / (2 * d)
      const h = Math.sqrt(Math.max(0, p.r * p.r - x * x)) + HOLGURA_M
      const ue = (q.e - p.e) / d
      const un = (q.n - p.n) / d
      probar(p.e + ue * x - un * h, p.n + un * x + ue * h)
      probar(p.e + ue * x + un * h, p.n + un * x - ue * h)
    }
  return { sitio: sitio as { e: number; n: number } | null, d: mejor }
}

/** 19/12: como `salidaDeDiscos`, con la dirección «hacia fuera» de cada disco dada por `dir` (continua; tú, con hacia dónde venías). */
function salidaConDireccion(g: { e: number; n: number }, lista: readonly Disco[], dir: (p: Disco) => [number, number]): { e: number; n: number } | null {
  let mejor = Infinity
  let sitio: { e: number; n: number } | null = null
  const probar = (e: number, n: number) => {
    const d = largoDe(e - g.e, n - g.n)
    if (d < mejor && fueraDeDiscos(lista, e, n)) {
      mejor = d
      sitio = { e, n }
    }
  }
  for (const p of lista) {
    const [ux, uy] = dir(p)
    // por el rayo desde donde está, en la dirección `dir`, hasta el borde (en radial es el punto del borde; torcido, un desplazamiento sin deformar al corro)
    const ex = g.e - p.e
    const en = g.n - p.n
    const b = ex * ux + en * uy
    const disc = b * b - (ex * ex + en * en - (p.r + HOLGURA_M) * (p.r + HOLGURA_M))
    if (disc < 0 || ex * ex + en * en >= p.r * p.r) continue
    const lam = Math.max(0, -b + Math.sqrt(disc))
    probar(g.e + ux * lam, g.n + uy * lam)
  }
  for (let i = 0; i < lista.length; i += 1)
    for (let j = i + 1; j < lista.length; j += 1) {
      const p = lista[i]
      const q = lista[j]
      const d = largoDe(q.e - p.e, q.n - p.n)
      if (d < 1e-6 || d >= p.r + q.r || d <= Math.abs(p.r - q.r)) continue
      const x = (d * d + p.r * p.r - q.r * q.r) / (2 * d)
      const h = Math.sqrt(Math.max(0, p.r * p.r - x * x)) + HOLGURA_M
      const ue = (q.e - p.e) / d
      const un = (q.n - p.n) / d
      probar(p.e + ue * x - un * h, p.n + un * x + ue * h)
      probar(p.e + ue * x + un * h, p.n + un * x - ue * h)
    }
  return sitio
}

/** 24/11: a menos de esto (m) del poste, tu retrato no tiene «hacia fuera»: sale hacia donde venías (o por tu hash). */
export const TU_CERCA_DEL_POSTE_M = 1

/**
 * 24/11 (el organizador: «no debo estar encima de la moneda, ni translúcido: al lado, como los demás»): lo mínimo que se aparta TU
 * RETRATO (sólo 2D) para no pisar ninguna moneda, en metros desde tu sitio real. Sólo las monedas te mueven (nunca la gente).
 * Hacia fuera desde donde estás; encima del poste (< `TU_CERCA_DEL_POSTE_M`), hacia donde venías (`rumbo` + 180°) o, sin rumbo,
 * por tu hash. Tu cuerpo 3D y tu posición no cambian.
 */
export function apartadoPropioDeMonedas(yo: Punto, postes: readonly Poste[], monedas: MedidaDeMonedas, rumbo: number | null): Metros {
  return apartadoPropio(yo, postes, (p) => radioDeMonedaM(p, monedas), rumbo)
}

/**
 * 25/11 (el organizador: «nadie sobre la peana, tampoco yo»): lo mínimo que se aparta TU CUERPO 3D para no pisar la peana de ningún
 * poste (`peanaM`: su radio a este zoom más tu aro), con la misma regla que tu retrato en la moneda. Tu posición, tu GPS, la
 * cercanía al nodo y la cámara no cambian: sólo dónde se dibuja el cuerpo.
 */
export function apartadoPropioDePeanas(yo: Punto, postes: readonly Poste[], peanaM: number, rumbo: number | null): Metros {
  return apartadoPropio(yo, postes, () => peanaM, rumbo)
}

function apartadoPropio(yo: Punto, postes: readonly Poste[], radioDe: (p: Poste) => number, rumbo: number | null): Metros {
  const kLon = mLon(yo.lat)
  const discos: Disco[] = []
  for (const p of postes) {
    const r = radioDe(p)
    if (r > 0) discos.push({ e: (p.lon - yo.lon) * kLon, n: (p.lat - yo.lat) * M_LAT, r })
  }
  if (!discos.length || fueraDeDiscos(discos, 0, 0)) return { este: 0, norte: 0 }
  discos.sort((a, b) => a.n - b.n || a.e - b.e || a.r - b.r)
  // Hacia donde venías: el rumbo es hacia dónde vas (0 = norte, horario); su opuesto, en radianes desde el este.
  const a = rumbo !== null && Number.isFinite(rumbo) ? Math.PI / 2 - ((rumbo + 180) * Math.PI) / 180 : (hashDeId('yo') % 3600) * (Math.PI / 1800)
  const s = salidaDeDiscos({ e: 0, n: 0 }, discos, TU_CERCA_DEL_POSTE_M, a).sitio
  return s ? { este: s.e, norte: s.n } : { este: 0, norte: 0 }
}

type Cadena = {
  tipo: 'yo' | 'jugador' | 'grupo'
  d: Deslizador
  ap: Metros
  objetivo: ApartadoDe
  rumboMovil: number | null
  /** Su último fix distinto y cuándo llegó (ver `PASEO_MS`). */
  visto?: { fix: Punto; en: number }
  /** Fixes distintos seguidos con su móvil quieto. */
  quietos?: number
  /** 02/01: su último punto en el camino, cuándo llegó y hasta dónde se le lleva (`porDelante`). */
  va?: { p: Punto; en: number; a: Punto }
  /** 02/01: la última vez que se deslizaba (`seguirReparto`). */
  andaEn?: number
  /** 24/11: su último rumbo conocido (grados, marco del MUNDO). Quien no se mueve lo conserva: ni la cámara ni la calidad lo tocan. */
  rumbo: number | null
  nuevo: boolean
  /** 24/11: tú, dónde se dibuja tu muñeco sobre lo que da FiltroGps (quieto de verdad, sin tirones; ver `SuavizadoPropio`). */
  suave?: SuavizadoPropio
}

export type PuestoDeJugador = {
  id: string
  real: Punto
  dibujo: Punto
  rumbo: number | null
  andando: boolean
  apartado: Metros
  abanico: { id: string; lat: number; lon: number } | null
}

/** 15/12: un punto fijo del mapa (la foto de campo): nadie se dibuja a menos de `radioM` + media separación de él. */
/**
 * `disco`: la peana de un nodo (16/12): un disco sólido de radio `radioM` (m del suelo) para los demás y para ti. 19/12: la peana es un obstáculo del PROPIO reparto,
 * no un retoque posterior: quien la pisa sale por el punto más cercano fuera de todas (en radial desde su centro) y quien queda delante en cada eje se aparta lo justo
 * (cierre en dominó), así el orden norte-sur y este-oeste real se conserva; al compactar vuelven a su sitio real (en línea recta) y el corro junto a ti se queda junto a ti.
 */
export type ObstaculoFijo = { lat: number; lon: number; radioM: number; disco?: boolean; /** 23/12: a ti no te aparta (la foto de tu sitio en 2D: va por encima de tu retrato). */ salvoYo?: boolean; /** 19/12: lo que los pies de un cuerpo (sin encoger, y con un margen para el suavizado que llega tarde al hacer zoom) se apartan del borde de la peana, como mínimo (m) */ piesM?: number }
/** 16/12: lo que de la separación (por la escala de cada uno) se aparta un cuerpo del borde de una peana: sus pies con holgura (~1,4 pies). */
export const HOLGURA_PIES_PEANA = 0.35

/** 15/12 (noche): lo más que encoge un corro (cuerpos y retratos), y la clave con que va tu escala. */
export const ESCALA_MINIMA_GRUPO = 0.5
export const CLAVE_ESCALA_YO = '\u0000yo'
/** Lo que baja la escala de un corro que no cabe en cada intento, y desde cuántos (tú incluido) puede encoger. */
const PASO_ESCALA_GRUPO = 0.05
const GENTE_PARA_ENCOGER = 4
/** Tope de vueltas por reparto: sin foto basta una (ningún hueco se cierra al abrir otro); con la foto, unas pocas. */
export const PASADAS_FRANJAS = 50
/** Vueltas de compactado tras abrir las franjas (cada una acerca a todos a su sitio real sin romper nada). */
const VUELTAS_COMPACTAR = 30
/** Dónde debe caber un corro: radio (m del suelo a ese zoom, z19,5) y su separación respecto a la de referencia (sep(z19,5) / sepRef). */
/** 15/12 (revisión): la escala de los corros se rehace como mucho cada tanto (ms); y lo que llega antes, del mismo fotograma. */
const ESCALAS_CADA_MS = 300
const MISMO_FOTOGRAMA_MS = 4
/** `minima`: lo más que encoge este corro (por defecto `ESCALA_MINIMA_GRUPO`); 17/12: los cuerpos 3D (x1,3) no bajan de 0,65. */
export type CabeElCorro = { radioM: number; t: number; minima?: number }

type Franjas = {
  m: number
  n: number
  YO: number
  ids: string[]
  R: number[][]
  obs: { p: number[]; r: number; disco: boolean; pies: number; salvoYo: boolean }[]
  /** quien entra (está en un corro o junto a la foto con la separación de referencia), los pares por distancia real y su eje real */
  act0: boolean[]
  pares: [number, number, number][]
  /** la dirección real de cada par (|este|, |norte| de su vector unitario): en cada eje deben quedar a la separación por ese peso */
  peso: number[][][]
  corros: number[][]
  /** 19/12: hacia dónde venías (rad desde el este) para salir de una peana si estás encima de su centro */
  venias?: number | null
}

const distXY = (a: readonly number[], b: readonly number[]) => largoDe(a[0] - b[0], a[1] - b[1])

/** Lo que no cambia con el zoom: posiciones reales (con desempate), quién entra, el orden de los pares y los corros. */
function prepararFranjas(yo: Punto | null, gente: readonly { id: string; real: Punto }[], sepRefM: number, obstaculos: readonly ObstaculoFijo[], aRef: number): Franjas | null {
  const ref = yo ?? gente[0]?.real
  if (!ref || !(sepRefM > 0)) return null
  const kLon = mLon(ref.lat)
  const n = gente.length
  const YO = yo ? n : -1
  const ids = gente.map((g) => g.id)
  if (yo) ids.push(CLAVE_ESCALA_YO)
  const m = ids.length
  // [este, norte]; desempate de los que están en el mismo punto: una fracción de nanómetro por id (cualquier orden vale entre empatados)
  const R = ids.map((id, i) => {
    const h = hashDeId(id)
    const q = i === YO ? [0, 0] : [(gente[i].real.lon - ref.lon) * kLon, (gente[i].real.lat - ref.lat) * M_LAT]
    return [q[0] + ((h % 997) * m + i) * 1e-12, q[1] + ((Math.floor(h / 997) % 997) * m + i) * 1e-12]
  })
  const obs = obstaculos.map((o) => ({ p: [(o.lon - ref.lon) * kLon, (o.lat - ref.lat) * M_LAT], r: o.radioM, disco: !!o.disco, pies: o.piesM ?? 0, salvoYo: !!o.salvoYo }))
  const padre = R.map((_, i) => i)
  const raiz = (i: number): number => (padre[i] === i ? i : (padre[i] = raiz(padre[i])))
  const pares: [number, number, number][] = []
  const peso = R.map(() => R.map(() => [0, 0]))
  for (let a = 0; a < m; a += 1)
    for (let b = a + 1; b < m; b += 1) {
      if (distXY(R[a], R[b]) < sepRefM) padre[raiz(a)] = raiz(b)
      const d = Math.max(1e-12, distXY(R[a], R[b]))
      peso[a][b] = peso[b][a] = [Math.abs(R[a][0] - R[b][0]) / d, Math.abs(R[a][1] - R[b][1]) / d]
      pares.push([a, b, 0], [a, b, 1])
    }
  pares.sort((x, y) => distXY(R[x[0]], R[x[1]]) - distXY(R[y[0]], R[y[1]]) || x[0] - y[0] || x[1] - y[1])
  const grupos = new Map<number, number[]>()
  for (let i = 0; i < m; i += 1) grupos.set(raiz(i), [...(grupos.get(raiz(i)) ?? []), i])
  const corros = [...grupos.values()]
  // y quien está junto a la foto (su radio pasado a referencia con `aRef`)
  const act0 = R.map((_, i) => (grupos.get(raiz(i))?.length ?? 0) > 1 || (i !== YO && obs.some((o) => distXY(R[i], o.p) < o.r * aRef + sepRefM)))
  return { m, n, YO, ids, R, obs, act0, pares, peso, corros }
}

/**
 * 22/12: el reparto junto a obstáculos: vueltas (las que tiran al sitio real, las que ordenan y el resto, sólo separar: así acaba separado y sin saltos al
 * hacer zoom; con 60 en total se quedaba a medias en 4 de cada 10), tirón al sitio y al rumbo reales por vuelta, y lo que cedes tú frente a otro.
 */
const CERCANO = { tira: 50, ordena: 160, vueltas: 200, sitio: 0.04, rumbo: 0.2, tuMasa: 1e-6 }
/** 30/12: camino del reparto nuevo: cuerpos de ancho por segundo, hasta cuándo se esquivan (ms) y cada cuánto se rehace andando (ms). */
const RITMO_AL_LLEGAR = 1.5
const CAMINO_SOLIDO_MS = 2500
const META_CADA_MS = 100
/** 22/12: hasta aquí (m reales) de un obstáculo cuentas tú para decidir por dónde salen los demás; se apaga al doble. */
const TU_CUENTAS_HASTA_M = 12
/**
 * Desde dónde se mira la dirección real de cada uno: a menos de `[0]` m de ti (amigos a tu lado), desde tu cuerpo DIBUJADO, que va con ellos; a más de
 * `[1]` m, desde tu sitio real en el mapa; en medio, a partes. Sólo lo primero torcía el mapa; sólo lo segundo ponía detrás a quien tienes al lado.
 */
const CONTIGO_M = [4, 10]

/** Lo más cerca de lo que hay en `X` (un eje) que respeta el orden `ord` (regresión isótona; `masa`, lo que cede cada uno). */
function enOrden(ord: readonly number[], X: Float64Array, masa: Float64Array): void {
  const m = ord.length
  let mal = false
  for (let q = 1; q < m && !mal; q += 1) mal = X[ord[q - 1]] > X[ord[q]]
  if (!mal) return
  const v: number[] = []
  const w: number[] = []
  const n: number[] = []
  for (const i of ord) {
    let vb = X[i]
    let wb = 1 / masa[i]
    let nb = 1
    while (v.length && v[v.length - 1] > vb) {
      const va = v.pop() as number
      const wa = w.pop() as number
      vb = (va * wa + vb * wb) / (wa + wb)
      wb += wa
      nb += n.pop() as number
    }
    v.push(vb)
    w.push(wb)
    n.push(nb)
  }
  let q = 0
  for (let b = 0; b < v.length; b += 1) for (let r = 0; r < n[b]; r += 1) X[ord[q++]] = v[b]
}

/**
 * 22/12 (el dueño: «lo más crítico es el posicionamiento de los jugadores y los nodos en el mapa»): con una foto o un nodo al lado, el reparto en dominó
 * dejaba tu cuerpo a 12-30 m de tu sitio y a los demás arrastrados con él, todos a un lado. Desde ese reparto se relaja: cada
 * uno vuelve hacia su sitio real y hacia su dirección real (ver `CONTIGO_M`; con menos peso si está a menos de 5 m: eso es el error del GPS), sin pisarse
 * (empujes a medias entre los dos, sin favorecer ningún lado), en orden y fuera de los obstáculos. Sólo mundo y zoom, nada de la cámara.
 */
function repartoCercano(
  f: Franjas,
  sepM: number,
  S: readonly number[],
  obs: readonly { p: number[] }[],
  radioDe: (o: number, i: number) => number,
  ord: readonly (readonly number[])[],
  desde: readonly number[][],
): number[][] {
  const { m, YO, R } = f
  const masa = Float64Array.from(R, (_, i) => (i === YO ? CERCANO.tuMasa : 1))
  const X = Float64Array.from(desde, (q) => q[0])
  const Y = Float64Array.from(desde, (q) => q[1])
  // la dirección real desde ti y su peso
  const ux = new Float64Array(m)
  const uy = new Float64Array(m)
  const peso = new Float64Array(m)
  const contigo = new Float64Array(m)
  if (YO >= 0)
    for (let i = 0; i < m; i += 1) {
      const rd = distXY(R[i], R[YO])
      if (i === YO || rd < 1e-6) continue
      ux[i] = (R[i][0] - R[YO][0]) / rd
      uy[i] = (R[i][1] - R[YO][1]) / rd
      peso[i] = CERCANO.rumbo * Math.min(1, rd / 5)
      contigo[i] = Math.max(0, Math.min(1, (CONTIGO_M[1] - rd) / (CONTIGO_M[1] - CONTIGO_M[0])))
    }
  const radios = obs.map((_, q) => Float64Array.from(R, (_x, i) => radioDe(q, i)))
  const Ex = new Float64Array(m)
  const Ey = new Float64Array(m)
  const toca = new Float64Array(m)
  for (let v = 0; v < CERCANO.vueltas; v += 1) {
    if (v < CERCANO.tira) {
      const vuelve = CERCANO.sitio * (1 - v / CERCANO.tira)
      for (let i = 0; i < m; i += 1) {
        X[i] += (R[i][0] - X[i]) * vuelve
        Y[i] += (R[i][1] - Y[i]) * vuelve
        if (!peso[i]) continue
        const x0 = R[YO][0] + (X[YO] - R[YO][0]) * contigo[i]
        const y0 = R[YO][1] + (Y[YO] - R[YO][1]) * contigo[i]
        const largo = Math.max(0, (X[i] - x0) * ux[i] + (Y[i] - y0) * uy[i])
        X[i] += (x0 + ux[i] * largo - X[i]) * peso[i]
        Y[i] += (y0 + uy[i] * largo - Y[i]) * peso[i]
      }
    }
    Ex.fill(0)
    Ey.fill(0)
    toca.fill(0)
    let peor = 0
    for (let a = 0; a < m; a += 1)
      for (let b = a + 1; b < m; b += 1) {
        const sp = (sepM * (S[a] + S[b])) / 2
        let dx = X[a] - X[b]
        let dy = Y[a] - Y[b]
        const d2 = dx * dx + dy * dy
        if (d2 >= sp * sp) continue
        const d = Math.sqrt(d2)
        let n = d
        if (d < 1e-9) {
          dx = R[a][0] - R[b][0]
          dy = R[a][1] - R[b][1]
          n = Math.max(1e-12, largoDe(dx, dy))
        }
        const e = (sp - d) / n
        const parteA = masa[a] / (masa[a] + masa[b])
        if (sp - d > peor) peor = sp - d
        Ex[a] += dx * e * parteA
        Ey[a] += dy * e * parteA
        Ex[b] -= dx * e * (1 - parteA)
        Ey[b] -= dy * e * (1 - parteA)
        toca[a] += 1
        toca[b] += 1
      }
    // ya nadie pisa a nadie (y ya no se tira de nadie): lo que quede, milímetros
    if (v >= CERCANO.tira && peor < 1e-4 * sepM) break
    for (let i = 0; i < m; i += 1) {
      const c = Math.max(1, toca[i] * 0.6)
      X[i] += Ex[i] / c
      Y[i] += Ey[i] / c
    }
    if (v < CERCANO.ordena) {
      enOrden(ord[0], X, masa)
      enOrden(ord[1], Y, masa)
    }
    for (let q = 0; q < obs.length; q += 1) {
      const [ox, oy] = obs[q].p
      const rs = radios[q]
      for (let i = 0; i < m; i += 1) {
        const dx = X[i] - ox
        const dy = Y[i] - oy
        const d2 = dx * dx + dy * dy
        if (d2 >= rs[i] * rs[i]) continue
        const d = Math.sqrt(d2)
        X[i] = d > 1e-9 ? ox + (dx / d) * rs[i] : ox + rs[i]
        Y[i] = d > 1e-9 ? oy + (dy / d) * rs[i] : oy
      }
    }
  }
  return R.map((_, i) => [X[i], Y[i]])
}

/**
 * Abre las franjas a la separación `sepM` (la de ahora) con la escala `S` de cada uno. Cada paso es continuo y monótono en su eje y
 * nunca cierra un hueco: los pares, en orden fijo de distancia real, quedan resueltos en una vuelta; la foto, en unas pocas.
 */
function resolverFranjas(f: Franjas, sepM: number, S: readonly number[], todos: Franjas['obs']): number[][] {
  const { m, n, YO, R } = f
  const act = [...f.act0]
  // 15/12 (revisión): sólo las fotos a las que alguien puede llegar (lo más que se abre un corro: cada par una vez, más las fotos)
  const alcance = 2 * m * sepM * Math.max(1, ...S) + todos.reduce((s, o) => s + 2 * o.r, 0)
  const obs = todos.filter((o) => R.some((q) => distXY(q, o.p) < o.r + alcance))
  // el radio que no pisa nadie: la peana + lo que se apartan los pies (el mayor entre el de su escala y el de los pies del cuerpo entero, `piesM`)
  const rtDe = (o: { r: number; pies: number; salvoYo: boolean }, i: number) => o.salvoYo && i === YO ? -1 : o.r + Math.max(sepM * S[i] * HOLGURA_PIES_PEANA, o.pies)
  // las peanas y fotos vistas por cada uno (no cambian durante el reparto)
  const porCada = R.map((_, i) => obs.filter((q) => q.disco).map((q) => ({ e: q.p[0], n: q.p[1], r: rtDe(q, i) })).filter((q) => q.r > 0))
  const discosDe = (a: number) => porCada[a]
  let D = R.map((q) => [...q])
  // abre en el eje k con g monótona de la coordenada de ahora (sólo los que entran); tú quieto, y sin ti, el empuje a medias
  const abrir = (k: number, g: (c: number) => number, medio: number) => {
    const g0 = YO >= 0 && act[YO] ? g(D[YO][k]) : medio
    for (let i = 0; i < m; i += 1) if (act[i]) D[i][k] += g(D[i][k]) - g0
  }
  // orden real fijo en cada eje (R ya trae el desempate): el cierre deja a cada par a su separación (sólo si los dos entran; si no, sólo el orden)
  const ord = [0, 1].map((k) => R.map((_, i) => i).sort((x, y) => R[x][k] - R[y][k] || x - y))
  const pos = [0, 1].map((k) => { const p = new Array<number>(m); ord[k].forEach((i, ii) => (p[i] = ii)); return p })
  /** `a` se movió en el eje `k` hacia `dir` (+1/-1): los que quedan delante se apartan lo justo (dominó), nadie más. */
  const cierre = (k: number, a: number, dir: number) => {
    const hace = (i: number, j: number) => (act[i] && act[j] ? ((sepM * (S[i] + S[j])) / 2) * f.peso[i][j][k] : 0)
    if (dir > 0) {
      for (let ii = pos[k][a]; ii < m; ii += 1) {
        const i = ord[k][ii]
        for (let jj = ii + 1; jj < m; jj += 1) {
          const j = ord[k][jj]
          const q = D[i][k] + hace(i, j)
          if (D[j][k] < q) D[j][k] = q
        }
      }
    } else {
      for (let ii = pos[k][a]; ii >= 0; ii -= 1) {
        const i = ord[k][ii]
        for (let jj = ii - 1; jj >= 0; jj -= 1) {
          const j = ord[k][jj]
          const q = D[i][k] - hace(i, j)
          if (D[j][k] > q) D[j][k] = q
        }
      }
    }
  }
  /**
   * 19/12: hacia dónde sale `a` de la peana `q`: en radial desde su centro; tú, con hacia dónde venías si estás casi encima.
   */
  const direccionDeSalida = (a: number, q: Disco): [number, number] => {
    const propia = (i: number, X: readonly number[]): [number, number] => {
      const ex = X[0] - q.e
      const ey = X[1] - q.n
      const d = largoDe(ex, ey)
      const rx = R[i][0] - q.e
      const ry = R[i][1] - q.n
      const dr = largoDe(rx, ry)
      // 22/12: los demás, desde el punto medio entre tu sitio y el centro: quien está entre tú y la foto pero más cerca de ella sale por el otro lado
      // (sigue en su dirección real), no hacia ti empujándote. Sólo metros reales: no cambia con el zoom.
      if (i !== YO && YO >= 0) {
        const w = 0.5 * Math.max(0, Math.min(1, 2 - largoDe(R[YO][0] - q.e, R[YO][1] - q.n) / TU_CUENTAS_HASTA_M))
        const mx = rx - (R[YO][0] - q.e) * w
        const my = ry - (R[YO][1] - q.n) * w
        const mn = largoDe(mx, my)
        if (mn > 1e-6) return [mx / mn, my / mn]
      }
      let u: [number, number] = d > 1e-6 ? [ex / d, ey / d] : dr > 1e-6 ? [rx / dr, ry / dr] : [Math.cos((hashDeId(f.ids[i]) % 3600) * (Math.PI / 1800)), Math.sin((hashDeId(f.ids[i]) % 3600) * (Math.PI / 1800))]
      if (i === YO && f.venias !== null && f.venias !== undefined) {
        const w = Math.min(1, dr / TU_CERCA_DEL_POSTE_M)
        const v = f.venias
        const vx = (dr > 1e-9 ? (rx / dr) * w : 0) + Math.cos(v) * (1 - w)
        const vy = (dr > 1e-9 ? (ry / dr) * w : 0) + Math.sin(v) * (1 - w)
        const vn = largoDe(vx, vy)
        if (vn > 1e-9) u = [vx / vn, vy / vn]
      }
      return u
    }
    return propia(a, D[a])
  }
  // 30/12: tú, donde te deja la peana estando solo: la gente que pasa a tu lado no te mueve
  const fueraYo = YO < 0 || fueraDeDiscos(discosDe(YO), R[YO][0], R[YO][1]) ? null : salidaConDireccion({ e: R[YO][0], n: R[YO][1] }, discosDe(YO), (q) => direccionDeSalida(YO, q))
  const tuSitio = YO < 0 ? null : fueraYo ? [fueraYo.e, fueraYo.n] : [...R[YO]]
  const enTuSitio = (): void => {
    if (tuSitio) D[YO] = [...tuSitio]
  }
  for (let ronda = 0; ronda <= m; ronda += 1) {
    D = R.map((q) => [...q])
    for (let vuelta = 0; vuelta < PASADAS_FRANJAS; vuelta += 1) {
      let movido = false
      // la foto no se mueve: quien la pisa sale por su eje real dominante respecto a ella, hacia fuera de ti (si hace falta, al otro
      // lado de la foto) o, sin ti, hacia fuera de ella; con él, todos los de más allá
      for (let a = 0; a < m; a += 1) {
        for (const o of obs) {
          if (o.disco) {
            {
              // peanas (19/12): el punto más cercano fuera de TODAS (radial desde cada una; donde se cortan dos), no una tras otra (rebotaban)
              const lista = discosDe(a)
              if (fueraDeDiscos(lista, D[a][0], D[a][1])) continue
              const dir = (q: Disco) => direccionDeSalida(a, q)
              const antes = [D[a][0], D[a][1]]
              const s0 = salidaConDireccion({ e: D[a][0], n: D[a][1] }, lista, dir)
              if (s0) D[a] = [s0.e, s0.n]
              act[a] = true
              for (const k of [0, 1]) if (D[a][k] !== antes[k]) cierre(k, a, Math.sign(D[a][k] - antes[k]))
              movido = true
              continue
            }
          }
          const hace = o.r + (sepM * S[a]) / 2
          const k = Math.abs(R[a][0] - o.p[0]) >= Math.abs(R[a][1] - o.p[1]) ? 0 : 1
          const w = hace
          const dir = YO >= 0 && act[YO] ? Math.sign(R[a][k] - R[YO][k]) || 1 : Math.sign(R[a][k] - o.p[k]) || 1
          const dk = D[a][k] - o.p[k]
          // 15/12 (revisión): sólo quien la pisa de verdad (dentro de su huella en los dos ejes); una foto a cientos de metros no aparta a nadie
          if (!(Math.abs(dk) < w && Math.abs(D[a][1 - k] - o.p[1 - k]) < w)) continue
          const d = dir * dk >= 0 ? w - Math.abs(dk) : Math.abs(dk) + w
          if (!(d > 1e-9)) continue
          const c0 = D[a][k]
          abrir(k, (c) => (dir > 0 ? (c >= c0 ? d : 0) : c <= c0 ? -d : 0), 0)
          movido = true
        }
      }
      // 19/12: primero las peanas y luego la separación entre ellos (si no, abrirse en línea sacaba a algunos de la peana por otro lado y torcía el corro)
      for (const [a, b, k] of f.pares) {
        if (!act[a] || !act[b]) continue
        // 15/12: en cada eje, la separación por el peso de su dirección real: quedan a la separación justa EN su dirección real, así el
        // corro conserva su forma (con sólo el eje dominante, un vecino en diagonal se torcía hasta ~29°). Sin la pendiente infinita
        // del círculo al tocarse (19 px en un paso de zoom de 0,002 con 15 juntos).
        const hace = ((sepM * (S[a] + S[b])) / 2) * f.peso[a][b][k]
        const [lo, hi] = D[a][k] <= D[b][k] ? [a, b] : [b, a]
        const cl = D[lo][k]
        const ch = D[hi][k]
        const delta = hace - (ch - cl)
        if (!(delta > 1e-9)) continue
        abrir(k, (c) => (c <= cl ? 0 : c >= ch ? delta : (delta * (c - cl)) / Math.max(1e-12, ch - cl)), delta / 2)
        movido = true
      }
      if (!movido) break
    }
    // 16/12: «encima» = a menos de la separación de verdad, no sólo cerca en un eje (quien estaba a 40 m al norte arrastraba a todo el corro). 02/01: la
    // distancia entera; por ejes y según su dirección real, un corro que se abría hasta 2 m de alguien suelto no lo veía y quedaban uno dentro del otro.
    // quien no entraba y ahora queda encima de alguien que se movió o le cruza el orden, entra (y se reparte de nuevo)
    let mas = false
    for (let q = 0; q < m; q += 1)
      for (let a = 0; a < m && !act[q]; a += 1)
        if (act[a] && (distXY(D[a], R[q]) < (sepM * (S[a] + S[q])) / 2 - 1e-9 || [0, 1].some((k) => Math.sign(D[a][k] - R[q][k]) !== Math.sign(R[a][k] - R[q][k])))) act[q] = mas = true
    if (!mas) break
  }
  // y se compacta: eje a eje, cada uno vuelve hacia su sitio real todo lo que dejan el orden (con todos), la separación de cada par
  // en su dirección real y la foto. Sigue monótono y sin nadie encima de nadie, y cada paso es continuo y sin pendientes infinitas.
  // 16/12 (el dueño: «en fila o hablando, su posición real»): recorrer siempre de 0 a m-1 arrastraba al corro hacia un lado (una fila de 5 se
  // abría 2x: la primera se quedaba en su sitio y las demás salían por un solo lado, con un salto al cruzar cierta separación). Sin fotos ni
  // peanas (restricciones lineales: la media de dos repartos válidos es válida) se compacta en los dos sentidos y se promedia: simétrico.
  // 19/12: a dónde vuelve cada uno al compactar: a su sitio real y, quien está cerca de ti y ya se apartó, a su sitio real MÁS lo que te apartaste tú
  // (el corro junto a ti se queda junto a ti, sin torcerse: peso 0 a 2 separaciones; y 0 si apenas se movió, para ser continuo).
  const objetivo = R.map((q) => [...q])
  const fijarObjetivo = (): void => {
    if (YO < 0 || !obs.some((o) => o.disco)) return
    const T = [D[YO][0] - R[YO][0], D[YO][1] - R[YO][1]]
    for (let i = 0; i < m; i += 1) {
      if (i === YO) continue
      const t = Math.max(0, 1 - distXY(R[i], R[YO]) / (2 * sepM))
      let w = t * t * (3 - 2 * t) * Math.min(1, distXY(D[i], R[i]) / (0.25 * sepM))
      // y sólo con quien está de TU lado de cada peana (al otro lado del nodo no te sigue): el peso baja a 0 con el coseno entre ambos vistos desde su centro
      for (const o of obs)
        if (o.disco) {
          const ax = R[i][0] - o.p[0]
          const ay = R[i][1] - o.p[1]
          const bx = R[YO][0] - o.p[0]
          const by = R[YO][1] - o.p[1]
          const na = largoDe(ax, ay)
          const nb = largoDe(bx, by)
          if (na < 1e-6 || nb < 1e-6) continue
          const c = (ax * bx + ay * by) / (na * nb)
          w *= Math.max(0, Math.min(1, (c - 0.2) / 0.6))
        }
      objetivo[i] = [R[i][0] + w * T[0], R[i][1] + w * T[1]]
    }
  }
  const compactar = (D: number[][], descendente: boolean): void => {
  for (let vuelta = 0, cambio = 1; vuelta < VUELTAS_COMPACTAR && cambio > 1e-6; vuelta += 1) {
    cambio = 0
    for (const k of [0, 1])
      for (let q = 0; q < m; q += 1) {
        const i = descendente ? m - 1 - q : q
        if (!act[i] || i === YO) continue
        let lo = -Infinity
        let hi = Infinity
        for (let j = 0; j < m; j += 1) {
          if (j === i) continue
          let c = Math.min(Math.abs(R[i][k] - R[j][k]), 0.01)
          c = Math.max(c, ((sepM * (S[i] + S[j])) / 2) * f.peso[i][j][k])
          if (R[j][k] < R[i][k]) lo = Math.max(lo, D[j][k] + c)
          else hi = Math.min(hi, D[j][k] - c)
        }
        if (i < n)
          for (const o of obs) {
            if (o.disco) continue
            // 15/12 (revisión): la foto sólo frena en este eje a quien la tiene enfrente (en el otro eje, dentro de su huella): quien pasa
            // al lado vuelve a su sitio; quien la tiene enfrente no la cruza (y en el otro eje, igual: nadie entra en ella)
            const w = o.r + (sepM * S[i]) / 2
            if (!(Math.abs(D[i][1 - k] - o.p[1 - k]) < w)) continue
            if (D[i][k] >= o.p[k]) lo = Math.max(lo, o.p[k] + w)
            else hi = Math.min(hi, o.p[k] - w)
          }
        if (lo > hi) continue
        let x = Math.min(hi, Math.max(lo, objetivo[i][k]))
        // las peanas: si volver a su sitio lo mete en una, se queda lo más cerca que se pueda sin pisarla
        if (i < n && obs.some((o) => o.disco)) {
          const mete = (v: number) => obs.some((o) => o.disco && largoDe((k === 0 ? v : D[i][0]) - o.p[0], (k === 1 ? v : D[i][1]) - o.p[1]) < rtDe(o, i) - 1e-9)
          if (mete(x)) {
            let a = D[i][k]
            let b = x
            for (let q = 0; q < 14; q += 1) {
              const c = (a + b) / 2
              if (mete(c)) b = c
              else a = c
            }
            x = a
          }
        }
        cambio = Math.max(cambio, Math.abs(x - D[i][k]))
        D[i][k] = x
      }
  }
  }
  fijarObjetivo()
  if (obs.length === 0) {
    const D2 = D.map((q) => [...q])
    compactar(D, false)
    compactar(D2, true)
    return D.map((q, i) => [(q[0] + D2[i][0]) / 2, (q[1] + D2[i][1]) / 2])
  }
  compactar(D, false)
  {
    // 19/12: y en diagonal (el eje a eje no encuentra hueco entre las peanas): cada uno vuelve en línea recta hacia su sitio real todo lo que dejan el orden
    // real (en los dos ejes), la separación (en metros, no por ejes) y las peanas.
    const bueno = (i: number, x: number, y: number) => {
      for (let j = 0; j < m; j += 1) {
        if (j === i) continue
        const sp = (sepM * (S[i] + S[j])) / 2
        const dj = largoDe(x - D[j][0], y - D[j][1])
        if (dj < sp - 1e-9 && dj < largoDe(D[i][0] - D[j][0], D[i][1] - D[j][1]) - 1e-12) return false
        for (let k = 0; k < 2; k += 1) {
          const sg = R[i][k] > R[j][k] ? 1 : -1
          if (sg * ((k ? y : x) - D[j][k]) < -1e-9 && sg * (D[i][k] - D[j][k]) >= -1e-9) return false
        }
      }
      for (const o of obs) if (o.disco && largoDe(x - o.p[0], y - o.p[1]) < rtDe(o, i) - 1e-9) return false
      return true
    }
    for (let vuelta = 0; vuelta < 12; vuelta += 1) {
      let mov = 0
      for (let i = 0; i < m; i += 1) {
        if (i === YO || !act[i]) continue
        const dx = objetivo[i][0] - D[i][0]
        const dy = objetivo[i][1] - D[i][1]
        if (largoDe(dx, dy) < 1e-4) continue
        let ok = 0
        let mal = -1
        for (let t = 1; t <= 16; t += 1) {
          if (bueno(i, D[i][0] + (dx * t) / 16, D[i][1] + (dy * t) / 16)) ok = t / 16
          else {
            mal = t / 16
            break
          }
        }
        if (mal > 0) for (let q = 0; q < 6; q += 1) {
          const c = (ok + mal) / 2
          if (bueno(i, D[i][0] + dx * c, D[i][1] + dy * c)) ok = c
          else mal = c
        }
        if (ok > 0) {
          mov = Math.max(mov, ok * largoDe(dx, dy))
          D[i] = [D[i][0] + dx * ok, D[i][1] + dy * ok]
        }
      }
      if (mov < 1e-4) break
    }
  }
  /** Lo que falte tras el reparto: `true` si nadie pisa a nadie ni un obstáculo. */
  const rematar = (): boolean => {
    // 19/12: la peana es sólida pase lo que pase: quien aún la pisa (varias peanas o un corro apretado) sale por el punto más cercano fuera de todas
    const lista = discosDe
    const salir = (a: number, conDomino: boolean): boolean => {
      const l = lista(a)
      if (!l.length || fueraDeDiscos(l, D[a][0], D[a][1])) return false
      const sal = salidaConDireccion({ e: D[a][0], n: D[a][1] }, l, (q) => direccionDeSalida(a, q))
      if (!sal) return false
      const antes = [D[a][0], D[a][1]]
      D[a] = [sal.e, sal.n]
      if (conDomino) for (const k of [0, 1]) if (D[a][k] !== antes[k]) cierre(k, a, Math.sign(D[a][k] - antes[k]))
      return true
    }
    for (let pasada = 0; pasada < 6; pasada += 1) {
      let hubo = false
      for (let a = 0; a < m; a += 1) if (salir(a, true)) hubo = true
      enTuSitio()
      if (!hubo) break
    }
    // si aun así no cabe (varias peanas juntas y un corro apretado: no hay sitio para todos sin pisarse o pisar una peana), la peana y no pisarse mandan sobre el
    // orden: se separan por la línea que los une y salen de la peana, vuelta a vuelta (el orden real se pierde sólo en estas escenas)
    const pisa = (holgura = 1e-6): boolean => {
      for (let a = 0; a < m; a += 1) if (!fueraDeDiscos(lista(a), D[a][0], D[a][1])) return true
      for (let a = 0; a < m; a += 1) for (let b = a + 1; b < m; b += 1) if (distXY(D[a], D[b]) < (sepM * (S[a] + S[b])) / 2 - holgura) return true
      return false
    }
    for (let vuelta = 0; vuelta < 40 && pisa(); vuelta += 1) {
      for (let a = 0; a < m; a += 1)
        for (let b = a + 1; b < m; b += 1) {
          const sp = (sepM * (S[a] + S[b])) / 2
          const d = distXY(D[a], D[b])
          if (d >= sp - 1e-6) continue
          const [ux, uy] = d > 1e-6 ? [(D[a][0] - D[b][0]) / d, (D[a][1] - D[b][1]) / d] : [R[a][0] - R[b][0] || 1, R[a][1] - R[b][1]]
          const nn = largoDe(ux, uy) || 1
          const mueve = (sp - d) / 2 + 1e-6
          D[a] = [D[a][0] + (ux / nn) * mueve, D[a][1] + (uy / nn) * mueve]
          D[b] = [D[b][0] - (ux / nn) * mueve, D[b][1] - (uy / nn) * mueve]
        }
      for (let a = 0; a < m; a += 1) salir(a, false)
      enTuSitio()
    }
    for (let a = 0; a < m; a += 1) salir(a, false)
    // 22/12: dos que salen siempre a la misma esquina entre dos peanas: quien pisa a otro sale al hueco libre más cercano, con los demás también como discos
    for (let a = 0; a < m && pisa(0.01 * sepM); a += 1) {
      if (a === YO) continue
      const todosFijos = [...lista(a), ...D.flatMap((q, b) => (b === a ? [] : [{ e: q[0], n: q[1], r: (sepM * (S[a] + S[b])) / 2 }]))]
      if (fueraDeDiscos(todosFijos, D[a][0], D[a][1])) continue
      const hueco = salidaDeDiscos({ e: D[a][0], n: D[a][1] }, todosFijos, 1e-6, Math.atan2(R[a][1] - D[a][1], R[a][0] - D[a][0])).sitio
      if (hueco) D[a] = [hueco.e, hueco.n]
    }
    return !pisa(0.01 * sepM)
  }
  // 22/12: el reparto cercano; donde no quepa (varias peanas juntas: dos en la misma esquina), el de siempre
  if (obs.every((o) => o.disco)) {
    const deSiempre = D.map((q) => [...q])
    // el dominó también te movía a ti: vuelves a tu sitio y el corro contigo (si no, alguien quedaba al otro lado de ti)
    if (tuSitio) {
      const dx = tuSitio[0] - D[YO][0]
      const dy = tuSitio[1] - D[YO][1]
      D = D.map((q) => [q[0] + dx, q[1] + dy])
    }
    D = repartoCercano(f, sepM, S, obs, (o, i) => rtDe(obs[o], i), ord, D)
    if (rematar()) return D
    D = deSiempre
  }
  rematar()
  return D
}

/**
 * 15/12 (noche, el dueño: «los 15 a la vista, casi a tamaño normal»): la escala de cada corro de 4 o más (tú incluido): la mayor (de
 * 0,05 en 0,05, hasta `ESCALA_MINIMA_GRUPO`) con que, repartido a la separación de `cabe` (z19,5), cabe en `cabe.radioM` desde tu
 * sitio si estás en él o desde su centro. No cambia con el zoom. Las fotos, en la geometría de `cabe` (sitio y radio a z19,5). Tú, en
 * `CLAVE_ESCALA_YO`; quien no encoge, no está.
 */
export function escalasDeCorros(
  yo: Punto | null,
  gente: readonly { id: string; real: Punto }[],
  sepRefM: number,
  cabe: CabeElCorro,
  obstaculos: readonly ObstaculoFijo[] = [],
): Map<string, number> {
  const salida = new Map<string, number>()
  const minima = cabe.minima ?? ESCALA_MINIMA_GRUPO
  const f = prepararFranjas(yo, gente, sepRefM, obstaculos, 1 / cabe.t)
  if (!f) return salida
  const sep = sepRefM * cabe.t
  const S = f.R.map(() => 1)
  // lo que ocupa un corro desde tu sitio (si estás en él) o desde su centro
  const extension = (c: readonly number[], X: readonly (readonly number[])[]) => {
    const P = c.map((i) => X[i])
    const centro = c.includes(f.YO) ? X[f.YO] : [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length]
    return Math.max(...P.map((p) => distXY(p, centro)))
  }
  for (let intento = 0; intento <= (1 - minima) / PASO_ESCALA_GRUPO; intento += 1) {
    const D = resolverFranjas(f, sep, S, f.obs)
    let cambia = false
    for (const c of f.corros) {
      if (c.length < GENTE_PARA_ENCOGER || S[c[0]] <= minima + 1e-9) continue
      // 15/12 (revisión): encoger sólo quita lo que el reparto AÑADE a su extensión real (nadie queda más cerca que su sitio real): un
      // corro encadenado y estirado en el que nadie se pisa no encoge; sólo si lo añadido lo saca de `cabe.radioM` (5 % de holgura)
      const real = extension(c, f.R)
      if (extension(c, D) <= Math.max(cabe.radioM, real + 0.05 * cabe.radioM)) continue
      for (const i of c) S[i] = Math.max(minima, Math.round((S[i] - PASO_ESCALA_GRUPO) * 100) / 100)
      cambia = true
    }
    if (!cambia) break
  }
  for (let i = 0; i < f.m; i += 1) if (S[i] !== 1) salida.set(f.ids[i], S[i])
  return salida
}

/**
 * 15/12 (noche, el dueño: «si uno está más al norte / más adelante que yo, tiene que verse más adelante» y «los 15 a la vista»):
 * separación por FRANJAS. El orden por ejes sólo pide que el dibujo sea MONÓTONO por separado en el este y en el norte. Se empieza en
 * las posiciones reales y, para cada par que se pise (más cerca que la separación a su escala), se toma su eje dominante real y se abre
 * la franja: los que están en ese eje a un lado del par (todos, no sólo el par) se apartan del otro lado lo que falta, los de en medio
 * en proporción. Cada paso es monótono en su eje: el orden se conserva exacto y sólo se abre donde hace falta (corro compacto, no un
 * inflado de todo el grupo). Tú no te mueves: el empuje se reparte de modo que tu coordenada queda quieta. Empates (misma coordenada
 * real): un orden fijo por id. Entran los que forman corro con la separación de referencia `sepRefM` (la mayor, la de z16: no cambia
 * con el zoom) y, si al abrir alguien queda encima de otro o le cruza el orden, ése también; quien está lejos no se mueve.
 * La foto (obstáculo fijo) no se mueve nunca: quien la pisa sale por su eje dominante respecto a ella, hacia fuera de ti (si está entre
 * tú y ella, al otro lado de la foto) o, sin ti, hacia fuera de ella. Con la foto no se conserva el orden (sí entre jugadores).
 * Se reparte a la separación de AHORA (`sepM`), con quién entra, el orden de los pares y los ejes fijados con la de referencia: cada
 * paso es continuo, así que el dibujo es continuo con el zoom. Devuelve el apartado de cada uno (m de ahora).
 * ponytail: O(vueltas·n²·n), de sobra con 15; con cientos, una rejilla.
 */
export function separarPorFranjas(
  yo: Punto | null,
  gente: readonly { id: string; real: Punto }[],
  sepM: number,
  obstaculos: readonly ObstaculoFijo[] = [],
  opciones: { sepRefM?: number; escalas?: ReadonlyMap<string, number>; rumboYo?: number | null } = {},
): Map<string, Metros> {
  const salida = new Map<string, Metros>()
  const sepRef = Math.max(sepM, opciones.sepRefM ?? sepM)
  const f = prepararFranjas(yo, gente, sepRef, obstaculos, sepRef / sepM)
  if (!f || !(sepM > 0)) return salida
  const rYo = opciones.rumboYo
  f.venias = rYo !== null && rYo !== undefined && Number.isFinite(rYo) ? Math.PI / 2 - ((rYo + 180) * Math.PI) / 180 : null
  const D = resolverFranjas(f, sepM, f.ids.map((id) => opciones.escalas?.get(id) ?? 1), f.obs)
  for (let i = 0; i < f.n; i += 1) {
    salida.set(gente[i].id, { este: D[i][0] - f.R[i][0], norte: D[i][1] - f.R[i][1] })
  }
  // 16/12: y tú, bajo CLAVE_ESCALA_YO: dónde se dibuja tu cuerpo respecto a tu sitio REAL (nada si no pisas ninguna peana). Tú quieto en el reparto:
  // los demás se abren alrededor de ese sitio, no del real (que está dentro de la peana).
  if (f.YO >= 0) salida.set(CLAVE_ESCALA_YO, { este: D[f.YO][0], norte: D[f.YO][1] })
  return salida
}

/**
 * 30/12 (tú parado junto a un nodo y otros que se van andando: en 10 cm el reparto podía cambiar tres cuerpos de ancho, y todos salían despedidos): el
 * sitio de cada uno lo sigue decidiendo `separarPorFranjas`; aquí, cómo se llega: `paso` metros como mucho, rodeando las peanas y a los demás.
 * Muta `x` (metros). `true` si ya están todos en su `meta`.
 */
export function acercarReparto(
  x: number[][],
  meta: readonly (readonly number[])[],
  paso: number,
  sepDe: (a: number, b: number) => number,
  discosDe: (i: number) => readonly Disco[],
  yo: number,
  solidos = true,
): boolean {
  let llegado = true
  for (let i = 0; i < x.length; i += 1) {
    const dx = meta[i][0] - x[i][0]
    const dy = meta[i][1] - x[i][1]
    const d = largoDe(dx, dy)
    const k = d > paso ? paso / d : 1
    if (k < 1) llegado = false
    x[i][0] += dx * k
    x[i][1] += dy * k
  }
  if (llegado) return true
  for (let v = 0; v < 4; v += 1) {
    if (solidos)
      for (let a = 0; a < x.length; a += 1)
        for (let b = a + 1; b < x.length; b += 1) {
          const sp = 0.9 * sepDe(a, b)
          const dx = x[a][0] - x[b][0]
          const dy = x[a][1] - x[b][1]
          const d = largoDe(dx, dy)
          if (d >= sp || d < 1e-9) continue
          const e = (sp - d) / d
          const parteA = a === yo ? 0 : b === yo ? 1 : 0.5
          x[a][0] += dx * e * parteA
          x[a][1] += dy * e * parteA
          x[b][0] -= dx * e * (1 - parteA)
          x[b][1] -= dy * e * (1 - parteA)
        }
    for (let i = 0; i < x.length; i += 1)
      for (const q of discosDe(i)) {
        const d = largoDe(x[i][0] - q.e, x[i][1] - q.n)
        if (d >= q.r || d < 1e-9) continue
        x[i][0] = q.e + ((x[i][0] - q.e) / d) * q.r
        x[i][1] = q.n + ((x[i][1] - q.n) / d) * q.r
      }
  }
  return false
}

/**
 * 02/01 (el dueño: «si andamos todos juntos»): con gente andando, `separarPorFranjas` decide de cero diez veces por segundo y bastaba que dos se cruzaran un metro para que
 * cambiase de sitio medio grupo: 8 brincos por minuto y persona, a 24 m/s. Aquí el reparto SIGUE del que había: cada uno conserva su hueco, tira hacia su sitio real y sólo
 * se aparta de quien le pisa. Si dos quedan al revés que de verdad, se rodean andando. null (manda el ideal) si no hay de dónde seguir, si no caben o si quedan bastante más lejos.
 */
export function seguirReparto(
  previo: ReadonlyMap<string, Metros>,
  ideal: ReadonlyMap<string, Metros>,
  yo: Punto | null,
  gente: readonly { id: string; real: Punto }[],
  sep: number,
  escalas: ReadonlyMap<string, number>,
  obstaculos: readonly ObstaculoFijo[],
  andan: (id: string) => boolean = () => true
): Map<string, Metros> | null {
  const o = yo ?? gente[0]?.real
  if (!o || !gente.some((g) => previo.has(g.id))) return null
  const quien = [...gente, ...(yo && ideal.has(CLAVE_ESCALA_YO) ? [{ id: CLAVE_ESCALA_YO, real: yo }] : [])]
  const iYo = quien.findIndex((g) => g.id === CLAVE_ESCALA_YO)
  const R = quien.map((g) => [(g.real.lon - o.lon) * mLon(o.lat), (g.real.lat - o.lat) * M_LAT])
  const S = quien.map((g) => escalas.get(g.id) ?? 1)
  const A = quien.map((g) => andan(g.id))
  // de lo que se pisan dos, la parte de `a`: tú nunca te apartas, y quien anda rodea a quien está parado
  const parteDe = (a: number, b: number) => (a === iYo ? 0 : b === iYo ? 1 : A[a] === A[b] ? 0.5 : A[a] ? QUIEN_ANDA_RODEA : 1 - QUIEN_ANDA_RODEA)
  const x: number[][] = []
  for (let i = 0; i < quien.length; i += 1) {
    // quien acaba de llegar entra por su sitio y los demás le hacen hueco desde donde están
    const a = (i === iYo ? undefined : previo.get(quien[i].id)) ?? ideal.get(quien[i].id)
    if (!a) return null
    // quien está parado no se mueve por su cuenta: sólo si le pisan
    const k = i === iYo || !A[i] ? 1 : 1 - TIRA_A_SU_SITIO
    x.push([R[i][0] + a.este * k, R[i][1] + a.norte * k])
  }
  const sepDe = (a: number, b: number) => (sep * (S[a] + S[b])) / 2
  const discos = quien.map((_, i) =>
    obstaculos
      .filter((q) => q.disco && !(q.salvoYo && i === iYo))
      .map((q) => ({ e: (q.lon - o.lon) * mLon(o.lat), n: (q.lat - o.lat) * M_LAT, r: q.radioM + Math.max(sep * S[i] * HOLGURA_PIES_PEANA, q.piesM ?? 0) }))
  )
  // los que están al revés que en la realidad giran uno alrededor del otro hacia su orden
  for (let a = 0; a < x.length; a += 1)
    for (let b = a + 1; b < x.length; b += 1) {
      const real = [R[a][0] - R[b][0], R[a][1] - R[b][1]]
      const visto = [x[a][0] - x[b][0], x[a][1] - x[b][1]]
      if (![0, 1].some((k) => Math.abs(real[k]) > ORDEN_DE_VERDAD * sep && real[k] * visto[k] < 0 && Math.abs(visto[k]) > 1)) continue
      const va = Math.atan2(visto[1], visto[0])
      const falta = Math.atan2(real[1], real[0]) - va
      const g = va + Math.max(-GIRO_POR_VUELTA, Math.min(GIRO_POR_VUELTA, Math.atan2(Math.sin(falta), Math.cos(falta))))
      const d = Math.max(largoDe(visto[0], visto[1]), sepDe(a, b))
      const parteA = parteDe(a, b)
      const mx = d * Math.cos(g) - visto[0]
      const my = d * Math.sin(g) - visto[1]
      x[a][0] += mx * parteA
      x[a][1] += my * parteA
      x[b][0] -= mx * (1 - parteA)
      x[b][1] -= my * (1 - parteA)
    }
  for (let v = 0; v < 30; v += 1) {
    for (let a = 0; a < x.length; a += 1)
      for (let b = a + 1; b < x.length; b += 1) {
        const dx = x[a][0] - x[b][0]
        const dy = x[a][1] - x[b][1]
        const d = largoDe(dx, dy)
        const sp = sepDe(a, b)
        if (d >= sp || d < 1e-9) continue
        const e = (sp - d) / d
        const parteA = parteDe(a, b)
        x[a][0] += dx * e * parteA
        x[a][1] += dy * e * parteA
        x[b][0] -= dx * e * (1 - parteA)
        x[b][1] -= dy * e * (1 - parteA)
      }
    for (let i = 0; i < x.length; i += 1)
      for (const q of discos[i]) {
        const d = largoDe(x[i][0] - q.e, x[i][1] - q.n)
        if (i === iYo || d >= q.r || d < 1e-9) continue
        x[i][0] = q.e + ((x[i][0] - q.e) / d) * q.r
        x[i][1] = q.n + ((x[i][1] - q.n) / d) * q.r
      }
  }
  let suma = 0
  let sumaIdeal = 0
  for (let a = 0; a < x.length; a += 1) {
    const m = ideal.get(quien[a].id) as Metros | undefined
    suma += largoDe(x[a][0] - R[a][0], x[a][1] - R[a][1])
    sumaIdeal += m ? largoDe(m.este, m.norte) : 0
    if (a !== iYo && discos[a].some((q) => largoDe(x[a][0] - q.e, x[a][1] - q.n) < q.r - 0.3)) return null
    for (let b = a + 1; b < x.length; b += 1) if (largoDe(x[a][0] - x[b][0], x[a][1] - x[b][1]) < SE_PISAN * sepDe(a, b)) return null
  }
  if (suma > LEJOS_DEL_IDEAL * sumaIdeal + 0.5 * sep) return null
  return new Map(quien.map((g, i) => [g.id, i === iYo ? (ideal.get(g.id) as Metros) : { este: x[i][0] - R[i][0], norte: x[i][1] - R[i][1] }]))
}
const casiIgual = (a: Metros | undefined, b: Metros) => !!a && largoDe(a.este - b.este, a.norte - b.norte) <= 0.05
/** Cuánto tira cada uno hacia su sitio real en cada vuelta (`META_CADA_MS`), a partir de cuántos cuerpos de distancia real el orden es de verdad, y cuánto más lejos que el ideal se consiente. */
const TIRA_A_SU_SITIO = 0.03
const ORDEN_DE_VERDAD = 0.6
/** Lo que se giran por vuelta (rad) dos que se rodean (media vuelta, 3 s), y lo juntos que pueden quedar un momento mientras se abren. */
const GIRO_POR_VUELTA = 0.1
const SE_ASIENTAN_MS = 4000
const QUIEN_ANDA_RODEA = 0.8
const SE_PISAN = 0.8
const LEJOS_DEL_IDEAL = 1.7

/** El punto desplazado `m` metros (este, norte). */
export function desplazar(p: Punto, m: Metros): Punto {
  if (!m.este && !m.norte) return { lat: p.lat, lon: p.lon }
  return { lat: p.lat + m.norte / M_LAT, lon: p.lon + m.este / mLon(p.lat) }
}

/**
 * El estado de la fuente: una cadena por id. El mapa llama a `fijar` cuando llega un fix, a `calcular` una vez por
 * dibujo y lee `dibujo`/`real`/`rumbo`. Las pruebas usan `posicionesDelMundo`.
 */
type HaloMedido = { radioM: (radioReal: number) => number; huellaTresM: number; huellaDosM: number; aroM?: number; retratoM?: number; podioM?: number; piesM?: number }
export class FuentePosicion {
  private readonly cadenas = new Map<string, Cadena>()
  private readonly anclas = new Anclas()
  private calculadoEn = -1e12
  postes: readonly Poste[] = []
  /** 02/01: el trazado de la ruta; quien va por él se dibuja encima (`alCamino`). Vacío = donde diga su GPS. */
  camino: readonly (readonly Punto[])[] = []
  private readonly curva = (a: Punto, b: Punto) => (this.camino.length ? porLaCurva(this.camino, a, b) : null)
  porElCamino(p: Punto, precisionM?: number | null): Punto {
    const r = precisionM || PRECISION_SUPUESTA_M
    // Con 2 m o menos es el modo prueba: donde se toca.
    return this.camino.length && r > 2 ? alCamino(this.camino, p, Math.min(AL_CAMINO_M[1], Math.max(AL_CAMINO_M[0], r))) : p
  }
  /**
   * 24/11 (moneda 2D): las monedas a este zoom (las pone el mapa con `separacionM`) y cuánto cuentan para cada id (0-1:
   * 1 con su retrato y las monedas a la vista, 0 con su cuerpo 3D o con postes). Sin peso, como en 3D.
   */
  monedas: MedidaDeMonedas = { mpp: 0, escala: 0, retratoPx: 0 }
  pesoMoneda: ((id: string) => number) | null = null
  /** 25/11: cuánto se ve tu CUERPO 3D (0-1, el fundido de vista): con él, tu cuerpo sale de la peana (`apartadoPropioDePeanas`). */
  pesoCuerpo: ((id: string) => number) | null = null
  /**
   * 25/11: el halo del nodo en juego a este zoom (lo pone el mapa con la separación): el radio con que se dibuja y la huella de
   * un cuerpo 3D y de un retrato 2D (m). Sin él, como antes.
   */
  halo: HaloMedido | null = null
  /**
   * 11/12 (Óscar: «la foto, clavada a su coordenada»): las medidas (peana, monedas, halo) a un zoom de REFERENCIA con que se reparte a
   * los DEMÁS dentro y alrededor del halo: metros del suelo fijos, sin zoom, giro ni inclinación. Tu cuerpo sigue con las del zoom
   * de ahora (`halo`, `peanaM`, `monedas`). Sin ellas, las del zoom de ahora como antes.
   */
  fijo: { peanaM: number; monedas: MedidaDeMonedas; halo: HaloMedido } | null = null
  /** 27/11: el tamaño de los demás dentro del halo (0,7-1), animado; y con movimiento reducido, sin animar. */
  escalaGente = 1
  private objetivoEscalaGente = 1
  reducido = false
  private memoTres: { firma: string; mundo: Map<string, ApartadoDe> | null } = { firma: '', mundo: null }
  private memoDos: { firma: string; mundo: Map<string, ApartadoDe> | null } = { firma: '', mundo: null }
  private readonly escalas = new Map<string, number>()
  private dentroDelHalo = new Set<string>()

  /** 27/11: a qué tamaño se dibuja este jugador (1, o menos si está dentro del halo con mucha gente). Tú, siempre 1. */
  escala(id: string): number {
    return this.escalas.get(id) ?? 1
  }
  /**
   * 24/11: distancia mínima entre dos personas dibujadas (m), la de la huella que se ve a este zoom. La pone el mapa
   * antes de cada `calcular`; la misma en 2D y en 3D (cambiar de vista no mueve a nadie). 0 = sólo los postes.
   */
  separacionM = 0
  /** 16/12: el apartado salta a su objetivo sin suavizar (el mapa lo pone con el zoom por debajo del de los cuerpos). */
  ajusteInmediato = false
  /** 15/12 (noche): los demás, por franjas (`separarPorFranjas`, a `separacionM`); lo pone el mapa. */
  inflar = false
  /** 15/12 (noche): dónde debe caber un corro (a z19,5); lo pone el mapa con la pantalla. null = no encoge. */
  cabe: CabeElCorro | null = null
  /** El último reparto por franjas (con el zoom de ahora) y la firma de la última escala de corros (sin zoom). */
  private memoFranjas: { firma: string; mundo: Map<string, Metros>; ideal?: Map<string, Metros> } = { firma: '', mundo: new Map() }
  private memoEscalas = ''
  private tEscalas = -Infinity
  private escalasPendientes = false
  /** 30/12: dónde se dibuja a cada uno camino de `memoFranjas` (mismas unidades), con la separación de referencia y lo que lleva camino del mismo reparto (ms). */
  private franjasVistas: { mundo: Map<string, Metros>; meta: Map<string, Metros>; sep: number; camino: number } | null = null
  private tMeta = 0
  private metaPendiente = false
  /** 02/01: el reparto que sigue al anterior (`seguirReparto`) aún se está moviendo. */
  private asentando = false
  /** 15/12 (noche): la escala de grupo de cada uno (la del último cálculo; tú, en `CLAVE_ESCALA_YO`). */
  private sObjetivo = new Map<string, number>()
  /** A qué tamaño debe ir: el de su grupo (`sObjetivo`) y, dentro del halo con mucha gente, `escalaGente`. */
  private metaDeEscala(id: string, tipo: Cadena['tipo'] | undefined, dentro: ReadonlySet<string> = this.dentroDelHalo): number {
    if (tipo === 'yo') return this.sObjetivo.get(CLAVE_ESCALA_YO) ?? 1
    // 17/12: la menor de las dos (el halo repleto y su corro), no su producto: si no, encogerían dos veces por lo mismo
    return Math.min(dentro.has(id) ? this.escalaGente : 1, this.sObjetivo.get(id) ?? 1)
  }
  /** 15/12 (noche): puntos fijos (la foto de campo) que nadie pisa y que no se mueven (ver `separarPorFranjas`); radio a este zoom. */
  obstaculosFijos: readonly ObstaculoFijo[] = []
  /** 15/12 (revisión): los mismos, en la geometría fija de `cabe` (sitio y radio a z19,5) para la escala de los corros: no cambian con el zoom. */
  obstaculosEscala: readonly ObstaculoFijo[] = []
  /** 14/12: lo mínimo (m) a que queda cualquiera de TI (ver `apartadosDelMundo`); la pone el mapa con el zoom. */
  separacionYoM = 0
  /** 14/12: la cámara de ahora (rad), con que se mide en pantalla la separación contigo; la pone el mapa, cuantizada. */
  camaraInclinacion = 0
  camaraRumbo = 0
  /** 14/12: de la cámara al centro de la pantalla (m del suelo), para la perspectiva; 0 = sin ella. */
  camaraDistanciaM = 0
  /** 14/12 (noche): de cerca (cada uno suelto) los demás también se separan con la cámara de ahora (con cuerpos, en el suelo). */
  parConCamara = false
  /** 14/12: con tu cuerpo 3D la separación contigo es de aro a aro, en el SUELO (los aros se ven con la misma perspectiva): sin cámara. */
  separacionYoEnSuelo = false
  /** 11/12: la cámara con que se mide la separación en pantalla (ver `VistaDeCamara`); la pone el mapa, cuantizada. 0/0 = en metros. */
  vistaInclinacion = 0
  vistaRumbo = 0
  /** 25/11: el radio de la peana 3D más el aro de un cuerpo (m) a este zoom; lo pone el mapa con la separación. 0 = sólo `R_DISCO_M`. */
  peanaM = 0

  private cadena(id: string, tipo: Cadena['tipo']): Cadena {
    let c = this.cadenas.get(id)
    if (!c) {
      c = { tipo, d: new Deslizador(tipo === 'jugador' || tipo === 'grupo' ? OPCIONES_COMPANERO : undefined), ap: { este: 0, norte: 0 }, objetivo: { este: 0, norte: 0, abanico: null }, rumboMovil: null, rumbo: null, nuevo: true }
      this.cadenas.set(id, c)
    }
    return c
  }

  /** El deslizador de este id (la cámara que te sigue y el rumbo de tu flecha lo leen). */
  deslizador(id: string, tipo: Cadena['tipo'] = id === 'yo' ? 'yo' : 'jugador'): Deslizador {
    return this.cadena(id, tipo).d
  }

  /** Llega un fix. Tú ya vienes filtrado (FiltroGps); un compañero pasa por la banda muerta max(precisión, 12 m). */
  fijar(id: string, tipo: Cadena['tipo'], fix: Punto, ahora: number, opts: { precisionM?: number | null; heading?: number | null; pista?: Pista } = {}): Punto {
    const c = this.cadena(id, tipo)
    c.rumboMovil = typeof opts.heading === 'number' && Number.isFinite(opts.heading) ? opts.heading : null
    if (tipo === 'jugador') {
      const p = typeof opts.precisionM === 'number' && Number.isFinite(opts.precisionM) ? opts.precisionM : 0
      const v = c.visto
      const s = v ? Math.min(30, (ahora - v.en) / 1000) : 0
      const otro = !v || distanciaM(v.fix, fix) >= 0.05
      if (otro) c.visto = { fix: { lat: fix.lat, lon: fix.lon }, en: ahora }
      if (opts.pista !== 'quieto') c.quietos = 0
      else if (otro) c.quietos = (c.quietos ?? 0) + 1
      const a = ((c.quietos ?? 0) > FIXES_AL_PARARSE && this.anclas.parado(id, fix, TOPE_QUIETO_M)) || this.anclas.fijar(id, fix, Math.max(1.5 * p, BANDA_MUERTA_M), Math.max(1, PASEO_MS * s))
      const enCamino = this.porElCamino(a, p)
      c.d.poner(this.porDelante(c, enCamino, ahora), ahora, p || null, undefined, this.curva)
      return enCamino
    }
    if (tipo === 'yo') {
      c.suave ??= new SuavizadoPropio()
      const s = this.porElCamino(c.suave.poner(fix, ahora, opts.precisionM, opts.pista), opts.precisionM)
      c.d.poner(s, ahora, opts.precisionM, c.suave.velocidadMaxima(), this.curva)
      return s
    }
    c.d.poner(fix, ahora, opts.precisionM)
    return fix
  }

  /**
   * 02/01 (el dueño: «si andamos todos juntos a la vez, ¿cómo andan?»): de un compañero llega un punto cada 30 s y se tarda otros 30 en llevarlo hasta él: iba 20-40 m
   * por detrás de donde está, y tú, que vas al momento, andabas solo delante. A quien va por el camino se le lleva medio intervalo más allá de su punto, a su
   * paso, sin salirse de la banda muerta: así, si se para, no hay que volver atrás.
   */
  private porDelante(c: Cadena, p: Punto, ahora: number): Punto {
    const u = c.va
    if (u && distanciaM(u.p, p) < 0.05) return u.a
    const ms = u ? ahora - u.en : 0
    const v = u && ms > 0 ? (distanciaM(u.p, p) * 1000) / ms : 0
    const sigue = u && this.camino.length && v >= ADELANTA_MS[0] && v <= ADELANTA_MS[1] ? masAdelante(this.camino, u.p, p, Math.min(BANDA_MUERTA_M, (v * ms) / 2000), this.postes) : null
    c.va = { p, en: ahora, a: sigue ?? p }
    return c.va.a
  }

  existe(id: string): boolean {
    return this.cadenas.has(id)
  }

  /** Opacidad (0-1) por el fundido de un salto grande: 1 salvo los ~0,5 s siguientes a un teleport. */
  desvanecer(id: string, ahora: number): number {
    const s = this.cadenas.get(id)?.d.saltoEn
    return s == null ? 1 : Math.min(1, Math.max(0, (ahora - s) / FUNDIDO_SALTO_MS))
  }

  /**
   * 24/11: la velocidad de VERDAD con la que va (m/s), para el clip del cuerpo: tú, la de tu tramo (30/12: antes la del filtro, y los pies iban a otro ritmo que el suelo); los demás, sólo mientras se
   * ponen al día tras un corte (se deslizan más deprisa, pero andan a su paso). null = la del deslizamiento.
   */
  velocidadReal(id: string, ahora: number): number | null {
    const c = this.cadenas.get(id)
    if (!c) return null
    return c.suave ? c.d.velocidadDelTramo(ahora) : c.d.velocidadDeClip(ahora)
  }

  /** ¿Este id se está deslizando o apartando ahora mismo? */
  moviendose(id: string, ahora: number): boolean {
    const c = this.cadenas.get(id)
    return Boolean(c && (c.d.enMovimiento(ahora) || this.desvanecer(id, ahora) < 1 || largoDe(c.objetivo.este - c.ap.este, c.objetivo.norte - c.ap.norte) > 0.01 || Math.abs(this.escala(id) - this.metaDeEscala(id, c.tipo)) > 0.002))
  }

  /** Quita a quien no está en `vivas` (y a quien se fue). */
  podar(vivas: ReadonlySet<string>): void {
    for (const k of [...this.cadenas.keys()]) if (!vivas.has(k)) this.cadenas.delete(k)
    this.anclas.podar(vivas)
  }

  olvidar(id: string): void {
    this.cadenas.delete(id)
    this.anclas.podar(new Set([...this.cadenas.keys()]))
  }

  real(id: string, ahora: number): Punto | null {
    return this.cadenas.get(id)?.d.posicion(ahora) ?? null
  }

  /**
   * Hacia dónde mira (grados, 0 = norte, horario; marco del MUNDO): el rumbo de su móvil si llega, si no el de su movimiento, y
   * si ninguno está vigente (el del servidor caduca a los 20 s, el del movimiento al pararse) el ÚLTIMO conocido. Sólo cambia con
   * un dato nuevo del jugador: quien está quieto no gira al orbitar, al cambiar la calidad ni al rehacerse su cuerpo.
   */
  rumbo(id: string, ahora: number): number | null {
    const c = this.cadenas.get(id)
    if (!c) return null
    const r = c.rumboMovil ?? c.d.rumbo(ahora)
    if (r !== null) c.rumbo = r
    return c.rumbo
  }

  /** Recalcula los apartados con las posiciones reales de `ahora` y los acerca a su objetivo (animación continua). */
  calcular(ahora: number): void {
    // 15/12 (revisión): el mapa lo pide dos veces por fotograma (el dibujo y los cuerpos): una basta
    if (ahora >= this.calculadoEn && ahora - this.calculadoEn < MISMO_FOTOGRAMA_MS) return
    const dt = Math.min(1000, Math.max(0, ahora - this.calculadoEn))
    this.calculadoEn = ahora
    const otros: { id: string; real: Punto }[] = []
    let yo: Punto | null = null
    for (const [id, c] of this.cadenas) {
      const real = c.d.posicion(ahora)
      if (!real) continue
      if (c.tipo === 'yo') yo = real
      // 14/12 (noche): de uno en uno, el grupo de los que no caben también se separa de los demás y de ti como uno más.
      else if (c.tipo === 'jugador' || (this.parConCamara && c.tipo === 'grupo')) otros.push({ id, real })
    }
    // 24/11: el mismo mundo con las monedas, sólo si a alguien le cuentan (vista 2D); si no, ni se calcula.
    const peso = this.pesoMoneda
    const pesoDe = (id: string) => (peso ? Math.min(1, Math.max(0, peso(id) || 0)) : 0)
    // 24/11: tu retrato también sale de la moneda (con tu peso: 0 con tu cuerpo 3D); los demás esquivan ESE retrato.
    let tuyo: Metros = { este: 0, norte: 0 }
    let idYo: string | null = null
    for (const [id, c] of this.cadenas) if (c.tipo === 'yo') idYo = id
    const wYo = idYo !== null ? pesoDe(idYo) : 0
    // 16/12 (el dueño: «yo también en el halo y NO en la peana»): con las peanas (3D) o monedas (2D) como discos sólidos en `obstaculosFijos`, tu sitio lo da
    // el reparto por franjas (`separarPorFranjas`, bajo CLAVE_ESCALA_YO), igual que el de los demás y con los demás alrededor de él.
    const yoPorFranjas = this.inflar && this.obstaculosFijos.some((o) => o.disco)
    const halo = this.halo
    const monedas = this.monedas
    const haloTres: HaloDelNodo | undefined = halo
      ? {
          radioM: halo.radioM,
          dentroM: () => (halo.podioM !== undefined && halo.aroM !== undefined ? halo.podioM + halo.aroM : this.peanaM),
          huellaM: halo.huellaTresM,
          bordeM: halo.piesM,
        }
      : undefined
    const haloDos: HaloDelNodo | undefined = halo
      ? { radioM: halo.radioM, dentroM: (p) => Math.max(this.peanaM, radioDeMonedaM(p, monedas)), huellaM: halo.huellaDosM }
      : undefined
    // 27/11: con mucha gente dentro del halo, los demás encogen (animado) y su huella con ellos: así caben. Tú no.
    const dentroAhora = new Set<string>()
    for (const p of this.postes) {
      const c = p.entrada
      if (!c || !(c.m > 0)) continue
      for (const o of otros) if (largoDe((o.real.lon - c.lon) * mLon(c.lat), (o.real.lat - c.lat) * M_LAT) <= c.m) dentroAhora.add(o.id)
    }
    this.dentroDelHalo = dentroAhora
    const aEscala = this.reducido ? 1 : 1 - Math.exp(-dt / TAU_ESCALA_MS)
    // Con más de 7, lo que pide la gente o, si no bastara para que quepan en el anillo (lo más estrecho: la vista 2D), algo
    // menos, nunca por debajo de la mínima.
    const enTresD = idYo !== null && !!this.pesoCuerpo && (this.pesoCuerpo(idYo) || 0) > 0.5
    const minimaGente = enTresD ? ESCALA_MINIMA_GENTE_3D : ESCALA_MINIMA_GENTE
    let objetivoEscala = escalaPorGente(dentroAhora.size)
    const conHalo = this.postes.find((p) => p.entrada && p.entrada.m > 0)
    // 17/12: con medidas de referencia (`fijo`), el halo, la peana y las monedas de ellas: el tamaño no cambia con el zoom
    const haloE = this.fijo ? this.fijo.halo : halo
    const monedasE = this.fijo ? this.fijo.monedas : monedas
    const peanaE = this.fijo ? this.fijo.peanaM : this.peanaM
    if (haloE && conHalo?.entrada && (dentroAhora.size > GENTE_SIN_ENCOGER || (enTresD && dentroAhora.size > 1))) {
      const H = haloE.radioM(conHalo.entrada.m)
      const dosD = monedasE.mpp > 0 && !enTresD
      const caben = (s: number) => {
        const f = (dosD ? haloE.huellaDosM - (1 - s) * (haloE.retratoM ?? 0) : haloE.huellaTresM - (1 - s) * (haloE.aroM ?? 0)) + HOLGURA_M
        const moneda = dosD ? radioDeMonedaM(conHalo, { ...monedasE, retratoPx: monedasE.retratoPx - ((1 - s) * (haloE.retratoM ?? 0)) / monedasE.mpp }) : 0
        const a = Math.max(peanaE - (1 - s) * (haloE.aroM ?? 0), moneda)
        const r = Math.max(a, H - f)
        return Math.floor((2 * Math.PI) / (2 * Math.asin(Math.min(1, f / r))) + 1e-9) - 2
      }
      while (objetivoEscala > minimaGente + 1e-6 && caben(objetivoEscala) < dentroAhora.size + (enTresD ? MARGEN_CUERPOS_EN_HALO : 0)) objetivoEscala = Math.max(minimaGente, objetivoEscala - 0.02)
    }
    this.objetivoEscalaGente = objetivoEscala
    this.escalaGente += (objetivoEscala - this.escalaGente) * aEscala
    if (Math.abs(objetivoEscala - this.escalaGente) < 0.002) this.escalaGente = objetivoEscala
    for (const [id, c] of this.cadenas) {
      const meta = this.metaDeEscala(id, c.tipo, dentroAhora)
      // 15/12 (revisión): quien no tiene escala está a 1 (y anima también al encoger); sólo quien acaba de llegar empieza en la suya
      const ahoraE = this.escalas.get(id) ?? (c.nuevo ? meta : 1)
      const e = Math.abs(meta - ahoraE) < 0.002 ? meta : ahoraE + (meta - ahoraE) * aEscala
      if (e === 1) this.escalas.delete(id)
      else this.escalas.set(id, e)
    }
    for (const id of [...this.escalas.keys()]) if (!this.cadenas.has(id)) this.escalas.delete(id)
    const menos = 1 - this.escalaGente
    // Los demás se reparten con las medidas de referencia (`fijo`) si las hay.
    const hF = this.fijo ? this.fijo.halo : halo
    const pF = this.fijo ? this.fijo.peanaM : this.peanaM
    const mF = this.fijo ? this.fijo.monedas : monedas
    const aroM = (hF?.aroM ?? 0) * menos
    const retratoM = (hF?.retratoM ?? 0) * menos
    const peanaGente = pF - aroM
    const monedasGente: MedidaDeMonedas = menos > 0 && mF.mpp > 0 ? { ...mF, retratoPx: mF.retratoPx - retratoM / mF.mpp } : mF
    // 27/11: en 3D, del borde de la peana al borde del rosa (sólo los pies cuentan para no salirse del rosa). 27/11 (noche,
    // hoja 10: cuerpos pegados a las peanas de los nodos 3, 4 y 5): de la peana, un aro entero (el cuerpo fuera de ella).
    const piesM = hF?.piesM
    const podioAro = hF?.podioM !== undefined && hF.aroM !== undefined ? hF.podioM + hF.aroM - aroM : peanaGente
    const haloTresGente: HaloDelNodo | undefined = hF
      ? { radioM: hF.radioM, dentroM: () => podioAro, huellaM: hF.huellaTresM - aroM, huellaYoM: hF.huellaTresM, bordeM: piesM }
      : undefined
    const haloDosGente: HaloDelNodo | undefined = hF
      ? { radioM: hF.radioM, dentroM: (p) => Math.max(peanaGente, radioDeMonedaM(p, monedasGente)), huellaM: hF.huellaDosM - retratoM, huellaYoM: hF.huellaDosM }
      : undefined
    if (yo && idYo !== null && !yoPorFranjas && wYo > 0 && this.monedas.mpp > 0) {
      // 16/12: tu retrato, justo fuera de la moneda (la peana plana es sólida también para ti), no repartido por el anillo del halo como los demás
      const t = apartadoPropioDeMonedas(yo, this.postes, this.monedas, this.rumbo(idYo, ahora))
      tuyo = { este: t.este * wYo, norte: t.norte * wYo }
    }
    // 25/11: y tu cuerpo 3D sale de la peana (con lo que se vea tu cuerpo); los demás esquivan ESE cuerpo.
    let tuyoTres: Metros = { este: 0, norte: 0 }
    const wCuerpo = idYo !== null && this.pesoCuerpo ? Math.min(1, Math.max(0, this.pesoCuerpo(idYo) || 0)) : 0
    if (yo && idYo !== null && !yoPorFranjas && wCuerpo > 0 && this.peanaM > R_DISCO_M) {
      const t = (haloTres && zonaDelHalo(yo, idYo, this.postes, haloTres, this.rumbo(idYo, ahora))) || apartadoPropioDePeanas(yo, this.postes, this.peanaM, this.rumbo(idYo, ahora))
      tuyoTres = { este: t.este * wCuerpo, norte: t.norte * wCuerpo }
      tuyo = { este: tuyo.este + tuyoTres.este, norte: tuyo.norte + tuyoTres.norte }
    }
    // Con medidas de referencia, los demás cuentan contigo donde estás de verdad (tu cuerpo se aparta según el zoom; ellos, no).
    const yoTres = yo ? (this.fijo ? yo : desplazar(yo, tuyoTres)) : null
    // 27/11: con mucha gente en el halo el reparto cuesta: si nada cambió desde el último dibujo (nadie se movió, ni el zoom),
    // el mismo resultado.
    // 11/12: la separación en pantalla sólo cuenta con la cámara inclinada (cenital = metros, igual que siempre).
    const vista: VistaDeCamara | undefined = this.vistaInclinacion > 0.01 ? { inclinacion: this.vistaInclinacion, rumbo: this.vistaRumbo } : undefined
    // 14/12: la separación CONTIGO sí se mide con la cámara de ahora (en cenital, el rumbo no cambia nada).
    const vistaYo: VistaDeCamara | undefined = this.camaraInclinacion > 0.01 ? { inclinacion: this.camaraInclinacion, rumbo: this.camaraRumbo, distanciaM: this.camaraDistanciaM } : undefined
    const vistaGente = this.separacionYoEnSuelo ? undefined : vistaYo
    const firma = (p: Punto | null, extra: string) =>
      `${p ? p.lat.toFixed(6) + ',' + p.lon.toFixed(6) : '-'}|${otros.map((o) => o.id + ':' + o.real.lat.toFixed(6) + ',' + o.real.lon.toFixed(6)).join(';')}|${this.separacionM.toFixed(3)}|${this.separacionYoM.toFixed(2)}|${vista ? vista.inclinacion.toFixed(3) + ',' + vista.rumbo.toFixed(3) : ''}|${vistaGente ? vistaGente.inclinacion.toFixed(3) + ',' + vistaGente.rumbo.toFixed(3) + ',' + Math.round(vistaGente.distanciaM ?? 0) : ''}|${this.parConCamara ? 1 : 0}|${this.postes.length}|${extra}`
    const haloFirma = (h: HaloDelNodo | undefined) => (h ? `${h.huellaM.toFixed(3)},${(h.bordeM ?? 0).toFixed(3)},${this.postes.map((p) => (p.entrada ? h.radioM(p.entrada.m).toFixed(2) + '/' + h.dentroM(p).toFixed(2) : '')).join(',')}` : '')
    const pTres = Math.min(peanaGente, podioAro)
    const fTres = firma(yoTres, `${pTres.toFixed(3)}|${haloFirma(haloTresGente)}`)
    // 15/12 (revisión): con las franjas (y sin grupos que separar con la cámara) su reparto sustituye al de todos: ni se calcula
    const objetivos =
      (this.postes.length || this.separacionM > 0) && !(this.inflar && !this.parConCamara)
        ? fTres === this.memoTres.firma && this.memoTres.mundo
          ? this.memoTres.mundo
          : (this.memoTres = { firma: fTres, mundo: apartadosDelMundo({ yo: yoTres, otros, postes: this.postes, separacionM: this.separacionM, separacionYoM: this.separacionYoM, peanaM: pTres, halo: haloTresGente, vista, vistaYo: vistaGente, vistaPar: this.parConCamara ? vistaGente : undefined }) }).mundo
        : null
    // Con medidas de referencia el reparto es UNO (el de 3D): el de las monedas de 2D cambiaría el sitio de cada foto según la vista.
    const conMonedas = !this.fijo && objetivos && this.monedas.mpp > 0 && otros.some((o) => pesoDe(o.id) > 0)
    const yoDos = yo ? (this.fijo ? yo : desplazar(yo, tuyo)) : null
    const fDos = conMonedas ? firma(yoDos, `${peanaGente.toFixed(3)}|${monedasGente.mpp.toFixed(5)},${monedasGente.escala.toFixed(4)},${monedasGente.retratoPx.toFixed(3)}|${haloFirma(haloDosGente)}`) : ''
    const dos = conMonedas
      ? fDos === this.memoDos.firma && this.memoDos.mundo
        ? this.memoDos.mundo
        : (this.memoDos = { firma: fDos, mundo: apartadosDelMundo({ yo: yoDos, otros, postes: this.postes, separacionM: this.separacionM, separacionYoM: this.separacionYoM, monedas: monedasGente, peanaM: peanaGente, halo: haloDosGente, vista, vistaYo: vistaGente, vistaPar: this.parConCamara ? vistaGente : undefined }) }).mundo
      : null
    const alfa = 1 - Math.exp(-dt / TAU_APARTADO_MS)
    let yoVisto = yo ? desplazar(yo, tuyo) : null
    // 15/12 (noche): los demás, por franjas (`separarPorFranjas`), con la escala de cada
    // corro (`escalasDeCorros`). Cada cálculo se rehace sólo si cambia algo de lo suyo. 02/01: entran también quienes ahora están dentro del número de un
    // grupo: con un solo reparto para todos los zooms, al abrirse salen ya en su sitio (antes salían de su punto y se deslizaban 40 m).
    let cuerpos: Map<string, Metros> | null = null
    this.escalasPendientes = false
    if (this.inflar) {
      const gente = otros.filter((g) => this.cadenas.get(g.id)?.tipo === 'jugador')
      const sitios = (d: number) => `${yo ? yo.lat.toFixed(d) + ',' + yo.lon.toFixed(d) : '-'}|${gente.map((o) => o.id + ':' + o.real.lat.toFixed(d) + ',' + o.real.lon.toFixed(d)).join(';')}|${this.separacionM.toFixed(3)}`
      // 15/12 (revisión): la escala de cada corro, con sitios a ~1 m, las fotos en la geometría fija de `cabe` (`obstaculosEscala`) y como
      // mucho cada `ESCALAS_CADA_MS`: no cambia al hacer zoom ni se rehace en cada fotograma con gente andando
      const fE = `${sitios(5)}|${this.obstaculosEscala.map((o) => o.lat.toFixed(5) + ',' + o.lon.toFixed(5) + ',' + o.radioM.toFixed(1)).join(';')}|${this.cabe ? this.cabe.radioM.toFixed(2) + ',' + this.cabe.t.toFixed(4) : ''}`
      this.escalasPendientes = fE !== this.memoEscalas
      if (this.escalasPendientes && ahora - this.tEscalas >= ESCALAS_CADA_MS) {
        this.memoEscalas = fE
        this.tEscalas = ahora
        this.escalasPendientes = false
        this.sObjetivo = this.cabe ? escalasDeCorros(yo, gente, this.separacionM, this.cabe, this.obstaculosEscala) : new Map()
      }
      // tu rumbo sólo cuenta (y cambia la firma) si estás a menos de `TU_CERCA_DEL_POSTE_M` del centro de una peana: encima, sales hacia donde venías
      const rumboYo = yoPorFranjas && yo && this.obstaculosFijos.some((o) => o.disco && distanciaM(yo, o) < TU_CERCA_DEL_POSTE_M) && idYo !== null ? this.rumbo(idYo, ahora) : null
      const fF = `${sitios(6)}|${rumboYo === null ? '' : Math.round(rumboYo / 5)}|${this.memoEscalas}|${this.obstaculosFijos.map((o) => o.lat.toFixed(6) + ',' + o.lon.toFixed(6) + ',' + o.radioM.toFixed(3)).join(';')}`
      if ((fF !== this.memoFranjas.firma || this.asentando) && (!this.franjasVistas || ahora - this.tMeta >= META_CADA_MS || gente.some((g) => !this.memoFranjas.mundo.has(g.id)))) {
        const ideal = separarPorFranjas(yo, gente, this.separacionM, this.obstaculosFijos, { escalas: this.sObjetivo, rumboYo })
        for (const c of this.cadenas.values()) if (c.d.enMovimiento(ahora)) c.andaEn = ahora
        const anda = (id: string) => ahora - (this.cadenas.get(id)?.andaEn ?? -1e12) < SE_ASIENTAN_MS
        // nadie ha cambiado de sitio respecto a los demás (otra vista, otra peana lejos): todos donde estaban
        const previo = this.memoFranjas.ideal
        if (!this.asentando && previo && this.franjasVistas && previo.size === ideal.size && [...ideal].every(([id, m]) => casiIgual(previo.get(id), m)))
          this.memoFranjas = { firma: fF, mundo: this.memoFranjas.mundo, ideal }
        else {
          const sigue = this.franjasVistas && !this.reducido ? seguirReparto(this.memoFranjas.mundo, ideal, yo, gente, this.separacionM, this.sObjetivo, this.obstaculosFijos, anda) : null
          // sigue hasta que nadie se mueva: si no, dos se quedaban a medio rodearse
          const antes = this.memoFranjas.mundo
          this.asentando = !!sigue && [...sigue].some(([id, m]) => !casiIgual(antes.get(id), m))
          this.memoFranjas = { firma: fF, mundo: sigue ?? ideal, ideal }
        }
        this.tMeta = ahora
      }
      this.metaPendiente = fF !== this.memoFranjas.firma || this.asentando
      cuerpos = this.llegarAndando(yo, gente, dt)
      // 16/12: tu cuerpo, fuera de la peana. La cámara y tu GPS siguen en tu sitio real (`real`/`dibujo`).
      const y = yoPorFranjas ? cuerpos.get(CLAVE_ESCALA_YO) : undefined
      if (y) {
        tuyo = { este: tuyo.este + y.este, norte: tuyo.norte + y.norte }
        yoVisto = yo ? desplazar(yo, tuyo) : null
      }
    }
    for (const [id, c] of this.cadenas) {
      let o =
        c.tipo === 'yo'
          ? { ...tuyo, abanico: null }
          : c.tipo === 'grupo'
            ? { este: 0, norte: 0, abanico: null } // 02/01: el icono de un grupo, clavado donde está su gente (`planLejano`)
            : (objetivos?.get(id) ?? { este: 0, norte: 0, abanico: null })
      const sc = cuerpos?.get(id)
      if (sc) o = { este: sc.este, norte: sc.norte, abanico: o.abanico }
      const q = c.tipo === 'yo' ? undefined : dos?.get(id)
      const w = q ? pesoDe(id) : 0
      // 27/11: la burbuja del halo es la de la vista que más se ve (en 2D caben menos que en 3D).
      if (q && w > 0) o = { este: o.este + (q.este - o.este) * w, norte: o.norte + (q.norte - o.norte) * w, abanico: w >= 0.5 && q.abanico?.id.startsWith('abanico-halo') ? q.abanico : o.abanico?.id.startsWith('abanico-halo') && w >= 0.5 ? null : o.abanico }
      // 15/12 (banco, 13 junto al nodo: una fila de retratos arriba): con las franjas todos tienen sitio; nadie va al abanico (el del
      // poste o el del halo se lo llevaba del corro y lo enseñaba en una tira aparte)
      if (sc && o.abanico) o = { ...o, abanico: null }
      c.objetivo = o
      if (c.nuevo) {
        c.ap = { este: o.este, norte: o.norte }
        c.nuevo = false
      } else {
        c.ap = { este: c.ap.este + (o.este - c.ap.este) * alfa, norte: c.ap.norte + (o.norte - c.ap.norte) * alfa }
        if (largoDe(o.este - c.ap.este, o.norte - c.ap.norte) < 0.01) c.ap = { este: o.este, norte: o.norte }
      }
      // 16/12: bajo el zoom de los cuerpos nadie se ve (grupo): el reparto ya está en su sitio cuando salen, sin cruzar la peana al deslizarse
      if (this.ajusteInmediato) c.ap = { este: o.este, norte: o.norte }
    }
  }

  /** 30/12: un fotograma más hacia el reparto (`acercarReparto`); recién entrado, con retratos o con «reducir movimiento», directo. */
  private llegarAndando(yo: Punto | null, gente: readonly { id: string; real: Punto }[], dt: number): Map<string, Metros> {
    const meta = this.memoFranjas.mundo
    const vistas = this.franjasVistas
    if (!vistas || vistas.sep !== this.separacionM || this.reducido || this.ajusteInmediato || !meta.size) {
      this.franjasVistas = { mundo: meta, meta, sep: this.separacionM, camino: 0 }
      return meta
    }
    if (vistas.mundo === meta) return meta
    const o = yo ?? gente[0].real
    const quien = [...gente, ...(yo && meta.has(CLAVE_ESCALA_YO) ? [{ id: CLAVE_ESCALA_YO, real: yo }] : [])].filter((g) => meta.has(g.id))
    const R = quien.map((g) => [(g.real.lon - o.lon) * mLon(o.lat), (g.real.lat - o.lat) * M_LAT])
    const en = (mundo: ReadonlyMap<string, Metros>, i: number) => {
      const a = mundo.get(quien[i].id) ?? (meta.get(quien[i].id) as Metros)
      return [R[i][0] + a.este, R[i][1] + a.norte]
    }
    const sep = this.separacionM
    const S = quien.map((g) => this.sObjetivo.get(g.id) ?? 1)
    const iYo = quien.findIndex((g) => g.id === CLAVE_ESCALA_YO)
    const discos = quien.map((_, i) =>
      this.obstaculosFijos
        .filter((q) => q.disco && !(q.salvoYo && i === iYo))
        .map((q) => ({ e: (q.lon - o.lon) * mLon(o.lat), n: (q.lat - o.lat) * M_LAT, r: q.radioM + Math.max(sep * S[i] * HOLGURA_PIES_PEANA, q.piesM ?? 0) }))
    )
    const x = quien.map((_, i) => en(vistas.mundo, i))
    // si dos se estorban y no llegan, al rato dejan de esquivarse (nadie se queda a medio camino); con gente andando el reparto cambia y cuenta de nuevo
    const camino = vistas.meta === meta ? vistas.camino : 0
    const paso = (sep * RITMO_AL_LLEGAR * Math.min(dt, 100)) / 1000
    const llegado = acercarReparto(x, quien.map((_, i) => en(meta, i)), paso, (a, b) => (sep * (S[a] + S[b])) / 2, (i) => discos[i], iYo, camino < CAMINO_SOLIDO_MS)
    const mundo = llegado ? meta : new Map(quien.map((g, i) => [g.id, { este: x[i][0] - R[i][0], norte: x[i][1] - R[i][1] }]))
    this.franjasVistas = { mundo, meta, sep: this.separacionM, camino: llegado ? 0 : camino + Math.max(1, dt) }
    return mundo
  }

  /** ¿Algún apartado sigue animándose o algún compañero deslizándose? (el bucle de dibujo sigue). */
  animando(ahora: number): boolean {
    for (const c of this.cadenas.values()) {
      if (c.d.enMovimiento(ahora)) return true
      if (largoDe(c.objetivo.este - c.ap.este, c.objetivo.norte - c.ap.norte) > 0.01) return true
    }
    if (this.escalasPendientes || this.metaPendiente || (this.franjasVistas?.camino ?? 0) > 0) return true
    for (const [id, e] of this.escalas) if (Math.abs(e - this.metaDeEscala(id, this.cadenas.get(id)?.tipo)) > 0.002) return true
    for (const [id, c] of this.cadenas) if (!this.escalas.has(id) && Math.abs(1 - this.metaDeEscala(id, c.tipo)) > 0.002) return true
    return Math.abs(this.escalaGente - this.objetivoEscalaGente) > 0.002
  }

  /** Apartado en metros (0 para ti; un grupo, sólo lo que lo aparta de ti: `grupoFueraDeTi`). */
  apartado(id: string): Metros {
    const c = this.cadenas.get(id)
    if (!c || c.tipo === 'yo') return { este: 0, norte: 0 }
    return c.ap
  }

  /**
   * 24/11: dónde va TU RETRATO: tu real + lo que te aparta la moneda en 2D (suavizado como los demás, y con tu peso de moneda:
   * nada con tu cuerpo 3D). Tu cuerpo, tu aro 3D y la cámara siguen en `dibujo` (tu real).
   */
  retratoPropio(id: string, ahora: number): Punto | null {
    const c = this.cadenas.get(id)
    const real = this.real(id, ahora)
    return real && c ? desplazar(real, c.ap) : real
  }

  /** Dónde se dibuja (retrato, cuerpo, imagen fija, aro, pulso): real + apartado. Tú, siempre tu real filtrado. */
  dibujo(id: string, ahora: number): Punto | null {
    const real = this.real(id, ahora)
    if (!real) return null
    return desplazar(real, this.apartado(id))
  }

  /** Los que están parados, donde se dibujan (la foto no planta su poste encima de nadie). */
  parados(ahora: number): Punto[] {
    const r: Punto[] = []
    for (const [id, c] of this.cadenas) {
      const p = c.tipo === 'grupo' || c.d.enMovimiento(ahora) ? null : this.dibujo(id, ahora)
      if (p) r.push(p)
    }
    return r
  }

  abanico(id: string): { id: string; lat: number; lon: number } | null {
    return this.cadenas.get(id)?.objetivo.abanico ?? null
  }

  /** Todo el mundo, para depurar y para las pruebas. */
  puestos(ahora: number): Map<string, PuestoDeJugador> {
    this.calcular(ahora)
    const salida = new Map<string, PuestoDeJugador>()
    for (const [id, c] of this.cadenas) {
      const real = c.d.posicion(ahora)
      if (!real) continue
      salida.set(id, { id, real, dibujo: this.dibujo(id, ahora) as Punto, rumbo: this.rumbo(id, ahora), andando: c.d.enMovimiento(ahora), apartado: this.apartado(id), abanico: c.objetivo.abanico })
    }
    return salida
  }
}

/**
 * `posicionesDelMundo({yo, otros, nodos, ahora})`: la API de una llamada. Con `fuente` (la del mapa) conserva las
 * cadenas entre llamadas (banda muerta y deslizamiento); sin ella, un mundo nuevo (el estado inicial: sin deslizar).
 */
export function posicionesDelMundo(
  entrada: {
    yo: { fix: Punto; precisionM?: number | null } | null
    otros: readonly { id: string; fix: Punto; heading?: number | null; precisionM?: number | null }[]
    nodos: readonly Punto[]
    ahora: number
    /** 24/11: la de `FuentePosicion.separacionM` (0 o sin dar = sólo los postes). */
    separacionM?: number
  },
  fuente: FuentePosicion = new FuentePosicion()
): Map<string, PuestoDeJugador> {
  fuente.postes = entrada.nodos
  fuente.separacionM = entrada.separacionM ?? 0
  const vivas = new Set<string>(entrada.otros.map((o) => o.id))
  if (entrada.yo) {
    vivas.add('yo')
    fuente.fijar('yo', 'yo', entrada.yo.fix, entrada.ahora, { precisionM: entrada.yo.precisionM })
  }
  for (const o of entrada.otros) fuente.fijar(o.id, 'jugador', o.fix, entrada.ahora, { heading: o.heading, precisionM: o.precisionM })
  fuente.podar(vivas)
  return fuente.puestos(entrada.ahora)
}

/** Distancia en metros entre dos puntos (para los tests y la depuración). */
export const metrosEntre = distanciaM
