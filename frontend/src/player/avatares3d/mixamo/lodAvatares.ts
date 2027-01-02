/**
 * Cuántos avatares 3D se pintan, cuáles y con cuánto detalle. Lógica pura (sin
 * three.js, sin mapa, sin reloj propio) para poder probarla en Node.
 *
 * El presupuesto sale de lo que cuesta un avatar: ~45 000 triángulos con piel
 * (esqueleto de 65 huesos) y texturas de 512; los objetos de mano llevan sus clips de
 * agarre horneados, así que no cuestan más que el cuerpo. Un móvil de hace tres
 * o cuatro años no aguanta una docena a 30 por segundo, y con 14 jugadores
 * juntos la cuenta se dispara. Por eso:
 *
 *  - Hay un TOPE de cuerpos COMPLETOS por nivel de calidad; el resto sigue siendo 3D de verdad pero barato (pose a menos ritmo,
 *    congelada si está quieto, malla de pocos triángulos): NUNCA una imagen plana (`SIEMPRE_EN_TRES_D`).
 *  - Siempre cuenta primero el tuyo (y no gasta plaza del tope), y luego los más cercanos al centro de la
 *    pantalla (los que se ven grandes y a los que se mira).
 *  - Si el móvil no llega al ritmo, la calidad BAJA sola; si luego va holgado un buen rato, vuelve a subir un escalón.
 */

export type Calidad = 'baja' | 'media' | 'alta'
export const CALIDADES: readonly Calidad[] = ['baja', 'media', 'alta']

/** Por debajo de este zoom manda el retrato redondo (y la agrupación en manchas). */
export const ZOOM_MINIMO_AVATARES = 17
/** El zoom al que se abre el mapa y al que se vuelve a ti: por encima del paso a personas, para que un pellizco mínimo no las junte en su número. */
export const ZOOM_DE_JUEGO = 17.5
/**
 * El zoom desde el que hay cuerpos con la vista 3D; por debajo, un número por cada montón de gente. 02/01: el mismo que el de los retratos sueltos, así
 * 2D y 3D enseñan a la misma gente en los mismos sitios. Cada uno tiene UN sitio en el suelo a cualquier zoom (`ponerSeparacion`): por debajo de éste, los
 * cuerpos (que menguan como los nodos) ya no cabrían en él.
 */
export const ZOOM_MINIMO_CUERPOS = ZOOM_MINIMO_AVATARES
/** Con el mapa casi cenital un cuerpo de pie sólo enseñaría la coronilla: retrato. */
export const INCLINACION_MINIMA_GRADOS = 20

export const TOPE_DE_AVATARES: Record<Calidad, number> = { baja: 3, media: 6, alta: 10 }
/** Cada cuántos fotogramas se anima el que NO es de los primeros del orden. */
export const CADA_N_FOTOGRAMAS_LEJANOS: Record<Calidad, number> = { baja: 3, media: 2, alta: 1 }
/**
 * 02/01 (el dueño: «se mueven raro para hablar y se quedan quietos, no es fluido»): cuando ya no se mueve nadie, el reposo va frenando hasta pararse, y desde
 * ahí no se pinta nada. Antes eran 5 s a 4 fotogramas por segundo (y los demás, uno de cada tres: 1,3 poses por segundo) y un corte en seco a media respiración.
 */
export const SE_ASIENTAN_MS = 1500
export function ritmoDeReposo(quietosMs: number): number {
  const t = Math.min(1, Math.max(0, quietosMs / SE_ASIENTAN_MS))
  return 1 - t * t * (3 - 2 * t)
}
/** Milisegundos entre fotogramas que se pide al mapa mientras hay avatares. */
export const MS_ENTRE_FOTOGRAMAS: Record<Calidad, number> = { baja: 50, media: 40, alta: 33 }
/**
 * 05/12: lo máximo que se le pasa al motor de un cuerpo de una vez. Era 0,1 s: con calidad baja un cuerpo lejano se
 * avanza uno de cada 3 fotogramas de 50 ms (0,15 s acumulados) y perdía un tercio del tiempo; su paso iba a 2/3 del
 * ritmo mientras el GPS lo movía a ritmo entero (el pie patinaba hacia delante) y el reposo respiraba a cámara lenta.
 * Tope = el peor caso (3 fotogramas de 100 ms, lo más que da nodosTresD por fotograma); sigue cortando el salto de
 * volver de una pestaña oculta.
 */
export const DT_MAXIMO_DEL_MOTOR_S = 0.3

export type EntornoDelMovil = {
  memoriaGB?: number | null
  nucleos?: number | null
  /** devicePixelRatio. */
  densidad?: number | null
  /** Ancho de pantalla en píxeles CSS. */
  ancho?: number | null
  /** Lado largo de la pantalla en píxeles CSS (`screen`), para separar un iPhone con muesca de uno viejo. */
  ladoLargo?: number | null
  /** Safari de iPhone/iPad (o cualquier navegador de iOS: todos son WebKit). */
  ios?: boolean
}

/**
 * iPhone con muesca o isla (X de 2017 en adelante, chip A11 o mejor): densidad 3 y lado largo de 812 px o más.
 * Los Plus viejos (6/7/8 Plus, también densidad 3) tienen 736 y se quedan fuera.
 */
const LADO_LARGO_IPHONE_MODERNO = 812

/**
 * La calidad de partida según lo que dice el móvil. Los datos son aproximados
 * (Safari no da la memoria, Chrome la redondea hacia abajo), así que es sólo el
 * punto de partida: el medidor de fotogramas manda después.
 */
export function calidadInicial(e: EntornoDelMovil): Calidad {
  const mem = typeof e.memoriaGB === 'number' && e.memoriaGB > 0 ? e.memoriaGB : null
  const nuc = typeof e.nucleos === 'number' && e.nucleos > 0 ? e.nucleos : null
  // Safari en iOS no da la memoria y da pocos núcleos: con la regla general TODO iPhone era «baja» (sin casas,
  // tres cuerpos 3D). Un iPhone moderno aguanta «media»; si no llega, el medidor de fotogramas la baja.
  if (e.ios && mem === null && (e.densidad ?? 0) >= 3 && (e.ladoLargo ?? 0) >= LADO_LARGO_IPHONE_MODERNO) {
    return 'media'
  }
  if ((mem !== null && mem <= 3) || (nuc !== null && nuc <= 4)) return 'baja'
  if ((mem !== null && mem <= 4) || (nuc !== null && nuc <= 6)) return 'media'
  if (mem === null && nuc === null) return 'media'
  return 'alta'
}

/** Lo que el navegador dice del móvil, para `calidadInicial` (avatares y mapa usan lo mismo). */
export function entornoDelMovil(): EntornoDelMovil {
  const nav = navigator as Navigator & { deviceMemory?: number }
  const ua = nav.userAgent || ''
  return {
    memoriaGB: nav.deviceMemory ?? null,
    nucleos: nav.hardwareConcurrency ?? null,
    densidad: window.devicePixelRatio ?? 1,
    ancho: window.innerWidth,
    ladoLargo: Math.max(window.screen?.width ?? 0, window.screen?.height ?? 0) || null,
    // El iPad con iPadOS se presenta como Mac: se le reconoce por la pantalla táctil.
    ios: /iPhone|iPad|iPod/.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1),
  }
}

export function calidadMasBaja(c: Calidad): Calidad {
  return c === 'alta' ? 'media' : 'baja'
}

/**
 * 24/11 (el organizador: «si pongo en 2D, el personaje se va esperando hasta que se pone en vista 2D»): con `vista` (la que eligió
 * el jugador: botón 2D/3D o soltar un gesto de inclinar), manda la vista y no la inclinación de la cámara, que tarda
 * ~0,6 s en llegar: el cambio empieza al pulsar. Sin `vista`, el umbral de siempre (`INCLINACION_MINIMA_GRADOS`, el mismo
 * con el que soltar un gesto pasa de 3D a 2D).
 */
export function formaQuePermiteTresD(zoom: number, inclinacionGrados: number, vista?: boolean): boolean {
  return zoom >= ZOOM_MINIMO_CUERPOS && (vista ?? inclinacionGrados >= INCLINACION_MINIMA_GRADOS)
}

/**
 * 24/11: lo que dura el fundido cuerpo ↔ retrato al cambiar de vista (o de zoom lejano a cercano).
 * 13/12 (Óscar: «cuando desamplío se fusionan y de golpe se ponen en 2D»): 600 ms, como la entrada de los nodos (`DURACION_ENTRADA_NODOS_MS`),
 * con la misma curva suave (`curvaDeMezcla`): el cuerpo que cede su sitio a otro se funde con su retrato sin que se vea el cambio.
 */
export const FUNDIDO_VISTA_MS = 600
/** Smootherstep (la de `curvaDeEntrada` de los nodos): lo que se ve del cuerpo (y, por lo que falta, del retrato) a una mezcla lineal en el tiempo. */
export function curvaDeMezcla(x: number): number {
  const t = Math.min(1, Math.max(0, x))
  return t * t * t * (t * (t * 6 - 15) + 10)
}
/**
 * Cuánto se ve el cuerpo (1) frente al retrato (0) tras avanzar `msDesde` ms desde `desde` hacia `objetivo`: en línea
 * recta, `FUNDIDO_VISTA_MS` de punta a punta (la capa lo avanza fotograma a fotograma, como mucho 40 ms cada uno); con
 * «reducir movimiento», de golpe. El cuerpo encoge hacia sus pies mientras su retrato aparece en el mismo punto.
 */
export function pasoDeMezcla(desde: number, objetivo: number, msDesde: number, reducido = false): number {
  if (reducido || !(msDesde >= 0)) return objetivo
  const paso = msDesde / FUNDIDO_VISTA_MS
  return objetivo > desde ? Math.min(objetivo, desde + paso) : Math.max(objetivo, desde - paso)
}

export type CandidatoLod = {
  clave: string
  esYo: boolean
  /** Distancia (en la unidad que sea, pero la misma para todos) al centro de la pantalla. */
  distancia: number
  /** El modelo de su personaje ya está en memoria o se puede cargar. */
  disponible: boolean
  /** Ya se pinta en 3D: desempata a su favor (histéresis) para que no parpadee al cruzarse dos distancias. */
  yaEnTresD?: boolean
  /** Anda ahora mismo (o lo hizo hace nada): pasa por delante de quien está quieto a igual distancia. */
  seMueve?: boolean
}

export type Seleccion = {
  /** Los que se pintan en 3D (TODOS los disponibles con `SIEMPRE_EN_TRES_D`), en orden de prioridad. */
  tresD: string[]
  /** Los de `tresD` que NO entran en el tope de cuerpos completos: siguen siendo 3D de verdad, con tratamiento barato. */
  baratos: string[]
  /** Sólo sin `SIEMPRE_EN_TRES_D` (modo antiguo): los que se quedaban fuera y se pintaban con una imagen fija. */
  porTope: string[]
}

/**
 * 23/11 (el organizador: «personajes planos NUNCA»): a un zoom donde se ven personajes TODOS son un cuerpo 3D de verdad, nunca una imagen
 * fija. El tope de la calidad pasa a ser el de cuerpos COMPLETOS (animación a ritmo pleno, malla entera); el resto sigue en 3D
 * con tratamiento barato (ver `tratoDelCuerpo`). Una sola constante para poder comparar con el reparto antiguo.
 */
export const SIEMPRE_EN_TRES_D = true

/** Cuánto cuenta a favor estar ya en 3D: su distancia se multiplica por esto (0,8 = 20 % de ventaja). */
export const VENTAJA_DE_QUIEN_YA_ES_TRES_D = 0.8
/** Quien anda se ve más que quien está quieto: cuenta como si estuviera a esta fracción de la distancia. */
export const VENTAJA_DE_QUIEN_SE_MUEVE = 0.6

/**
 * Quién va en 3D y quién con cuerpo completo. Tú SIEMPRE (si tu modelo está disponible) y TU PLAZA NO CUENTA para el tope.
 * Después, por menor distancia al centro de la pantalla (quien anda, con ventaja; quien ya era completo, con otra: sin
 * parpadeos), hasta el tope de cuerpos completos de la calidad; los demás son `baratos`.
 * Los que no tienen el modelo disponible no ocupan plaza: siguen con su retrato redondo hasta que se cargue.
 */
export function elegirEnTresD(
  candidatos: readonly CandidatoLod[],
  calidad: Calidad,
  tope: number = TOPE_DE_AVATARES[calidad],
  siempre: boolean = SIEMPRE_EN_TRES_D
): Seleccion {
  const peso = (c: CandidatoLod) =>
    c.distancia * (c.yaEnTresD ? VENTAJA_DE_QUIEN_YA_ES_TRES_D : 1) * (c.seMueve ? VENTAJA_DE_QUIEN_SE_MUEVE : 1)
  const quedan = candidatos.filter((c) => c.disponible)
  const yo = quedan.filter((c) => c.esYo)
  const otros = quedan
    .filter((c) => !c.esYo)
    .sort((a, b) => peso(a) - peso(b) || (a.clave < b.clave ? -1 : 1))
  const completos = otros.slice(0, tope)
  const resto = otros.slice(tope).map((c) => c.clave)
  return {
    tresD: [...yo, ...completos, ...(siempre ? otros.slice(tope) : [])].map((c) => c.clave),
    baratos: siempre ? resto : [],
    porTope: siempre ? [] : resto,
  }
}

/** 24/11: el aro del cuerpo 3D (radio de fuera 0,52 de 1,75 m en el tuyo) en altos del cuerpo: ~0,6. */
export const ARO_EN_ALTOS = (2 * 0.52) / 1.75

/**
 * 13/12: lo ancho que se ve un cuerpo en pantalla (px CSS): su aro, que es lo que dos cuerpos no deben pisarse. Sólo zoom (el mismo
 * alto en pantalla que usa la capa).
 */
export function huellaDeCuerpoPx(zoom: number, latitud = 42.6): number {
  return ARO_EN_ALTOS * alturaEnPantallaPx(zoom, latitud)
}

/**
 * 14/12 (prueba en iPhone con otra jugadora a 1-3 m: «si pongo 3D, el suyo sigue en 2D: bug crítico»): en una vista TODOS van del mismo
 * modo que tú. Antes cada uno decidía solo (su modelo cargado o no; desde el 13/12 además cedía el cuerpo si pisaba a otro), y a tu
 * lado quedaba un retrato junto a tu cuerpo. Ahora el modo es UNO: cuerpos si la vista los permite y hay algún modelo; nadie cede
 * (para no pisarse se separan en el suelo o se agrupan con su número, ver `separacionYoM` y `planDeJugadores`).
 *  - Al ENTRAR en cuerpos, si falta algún modelo que se está leyendo se espera (todos en retrato, ninguno a medias) hasta
 *    `ESPERA_MAXIMA_DE_MODELOS_MS`; ya con cuerpos, quien llega después no hace esperar a nadie.
 *  - Quien no tiene su modelo (no está en el móvil o falló) lleva un cuerpo con el modelo de repuesto (el tuyo si lo hay) y SU ropa y
 *    colores. 29/12: a quien sólo se le está leyendo NO: salía con tu cara y a los segundos cambiaba. No se ve, y entra creciendo con el suyo.
 */
export type EstadoDeModelo = 'listo' | 'cargando' | 'fallo'
export type ModeloEnLaVista = { clave: string; esYo: boolean; mx: string; estado: EstadoDeModelo }
export const ESPERA_MAXIMA_DE_MODELOS_MS = 1500
/**
 * 25/12 (iPhone: «pasa de verse +2 a medio segundo por la imagen 2D de los jugadores y de repente 3D»): con el número del grupo a la vista se espera a que estén
 * montados TODOS: antes se daban por enseñados con uno solo y los demás asomaban en retrato.
 * 29/12 (el dueño: «10-15 segundos y aparecen todos de golpe»): de 10 s a 2,5. Los cuerpos se montan antes de ampliar (`CUERPOS_MONTADOS`) y, si alguno no
 * llega, ya no asoma en retrato: entra solo en cuanto está.
 */
export const ESPERA_CON_GRUPO_MS = 2500
const esperaMaximaMs = (conGrupo?: boolean) => (conGrupo ? ESPERA_CON_GRUPO_MS : ESPERA_MAXIMA_DE_MODELOS_MS)
export function modelosDeLaVista(o: {
  permitido: boolean
  jugadores: readonly ModeloEnLaVista[]
  /** ms desde que la vista empezó a pedir cuerpos (0 al empezar). */
  esperaMs: number
  /** La vista ya enseña cuerpos: quien llega no hace esperar. */
  yaConCuerpos: boolean
  /** El mapa enseña el número del grupo mientras se espera (ver `ESPERA_CON_GRUPO_MS`). */
  conGrupo?: boolean
}): { construir: boolean; esperando: boolean; repuesto: Map<string, string> } {
  const repuesto = new Map<string, string>()
  const listos = o.jugadores.filter((j) => j.estado === 'listo')
  if (!o.permitido || !listos.length) return { construir: false, esperando: false, repuesto }
  const esperando = !o.yaConCuerpos && o.esperaMs < esperaMaximaMs(o.conGrupo) && o.jugadores.some((j) => j.estado === 'cargando')
  if (!esperando) {
    const mx = (listos.find((j) => j.esYo) ?? [...listos].sort((a, b) => (a.clave < b.clave ? -1 : 1))[0]).mx
    for (const j of o.jugadores) if (j.estado === 'fallo') repuesto.set(j.clave, mx)
  }
  return { construir: true, esperando, repuesto }
}

/**
 * 14/12: los cuerpos se ENSEÑAN todos a la vez: con los modelos decididos (`modelosDeLaVista`) y cada cuerpo montado y compilado
 * (se montan de uno en uno mientras siguen los retratos). Con la vista ya en cuerpos, o pasada la espera, sin esperar más.
 */
export function ensenarCuerpos(o: { construir: boolean; esperando: boolean; yaConCuerpos: boolean; montados: boolean; esperaMs: number; conGrupo?: boolean }): boolean {
  return o.construir && !o.esperando && (o.yaConCuerpos || o.montados || o.esperaMs >= esperaMaximaMs(o.conGrupo))
}

/**
 * 12/12: en qué orden se piden los modelos que faltan. La cola de carga es de UNO en UNO (un GLB cuesta varios cientos de ms en un
 * móvil) y antes entraba en el orden de la lista de jugadores: con diez personajes distintos, el compañero que tenías en el
 * centro esperaba detrás de los de los bordes. Ahora, el tuyo primero y los demás por cercanía al centro de la pantalla.
 */
export function ordenDeCarga(pendientes: readonly { mx: string; distancia: number; esYo: boolean }[]): string[] {
  const mejor = new Map<string, number>()
  for (const p of pendientes) {
    const d = p.esYo ? -1 : Number.isNaN(p.distancia) ? Number.POSITIVE_INFINITY : p.distancia
    const antes = mejor.get(p.mx)
    if (antes === undefined || d < antes) mejor.set(p.mx, d)
  }
  return [...mejor].sort((a, b) => a[1] - b[1]).map(([mx]) => mx)
}

/**
 * Cómo se trata a un cuerpo 3D según su plaza. Siempre malla real; lo que baja, en este orden: ritmo de la pose, pose congelada
 * (quieto), malla de pocos triángulos.
 *  - `cada`: cada cuántos fotogramas se avanza su mixer (null = congelado: no se avanza mientras siga quieto y sin gesto).
 *  - `malla`: 'completa' (la del mapa) o 'baja' (la quinta parte).
 */
export type TratoDelCuerpo = { cada: number | null; malla: 'completa' | 'baja' }
export function tratoDelCuerpo(o: {
  esYo: boolean
  barato: boolean
  parado: boolean
  rango: number
  calidad: Calidad
}): TratoDelCuerpo {
  if (o.esYo) return { cada: 1, malla: 'completa' }
  const lejanos = CADA_N_FOTOGRAMAS_LEJANOS[o.calidad]
  if (!o.barato) return { cada: o.parado ? Math.max(2, lejanos) : o.rango < 3 ? 1 : lejanos, malla: 'completa' }
  // 02/01: parado entre otros que se mueven, respira (a 10 poses por segundo): congelado era una estatua. Con la calidad baja, sí.
  return { cada: o.parado ? (o.calidad === 'baja' ? null : 3) : Math.max(2, lejanos), malla: 'baja' }
}

/**
 * 22/11: medido con 15 jugadores (CPU ×4): el hilo principal se pasaba el 91 % del tiempo en tareas largas y el mapa iba
 * a ~5 fps. Si en una ventana más de la mitad del tiempo fueron tareas largas, un cuerpo completo menos (pasa a barato, SIGUE en 3D); tras dos ventanas seguidas por debajo de un cuarto, uno más, hasta el tope de la calidad. Pura: el tiempo
 * y las tareas largas (PerformanceObserver 'longtask', Chrome/Android; Safari no las da y allí manda el gobernador) entran
 * de fuera.
 */
export const VENTANA_TAREAS_LARGAS_MS = 5000
export const PARTE_LARGAS_RECORTA = 0.5
export const PARTE_LARGAS_DEVUELVE = 0.25
export class TopePorTareasLargas {
  private recorte = 0
  private ocupadoMs = 0
  private desde = Number.NaN
  private buenas = 0
  anotar(duracionMs: number): void {
    this.ocupadoMs += duracionMs
  }
  /** El tope de cuerpos animados (sin contar el propio) para `base`, el de la calidad; nunca menos de uno. */
  tope(base: number, ahoraMs: number): number {
    if (!Number.isFinite(this.desde)) this.desde = ahoraMs
    else if (ahoraMs - this.desde >= VENTANA_TAREAS_LARGAS_MS) {
      const parte = this.ocupadoMs / (ahoraMs - this.desde)
      if (parte > PARTE_LARGAS_RECORTA) {
        this.recorte += 1
        this.buenas = 0
      } else if (parte < PARTE_LARGAS_DEVUELVE && this.recorte > 0 && ++this.buenas >= 2) {
        this.recorte -= 1
        this.buenas = 0
      }
      this.ocupadoMs = 0
      this.desde = ahoraMs
    }
    this.recorte = Math.min(this.recorte, Math.max(0, base - 1))
    return Math.max(1, base - this.recorte)
  }
}

export type MuestraDePosicion = { t: number; x: number; y: number }

/**
 * Quien se mueve menos que esto en la ventana (metros netos) está parado: ruido del GPS. Para
 * ECHAR A ANDAR hace falta más (`RUIDO_PARADO_M`); una vez andando basta con `RUIDO_SIGUE_M`:
 * sin esa histéresis, un teléfono quieto que baila 2-3 m con el ruido del GPS echaba a andar
 * y paraba cada pocos segundos.
 * 24/11: 1,2 m en la ventana = echa a andar desde ~0,5 m/s (antes 2,2 = 0,9 m/s: quien iba a 0,6 m/s patinaba quieto). El ruido
 * ya no llega aquí: el tuyo lo para la banda muerta de FiltroGps y el de los compañeros la de la fuente (12 m).
 */
export const RUIDO_PARADO_M = 1.2
export const RUIDO_SIGUE_M = 0.8
export const VENTANA_VELOCIDAD_MS = 2500
/** Si en este último tramo no avanzó ni ~0,1 m/s ya ha parado: el muñeco no anda en el sitio. */
export const TRAMO_DE_PARADA_MS = 700
export const AVANCE_MINIMO_PARADA_M = 0.08

/**
 * Velocidad (m/s) a partir del DESPLAZAMIENTO NETO en los últimos segundos, no de
 * la velocidad instantánea. Los muñecos se deslizan a ritmo constante entre dos fixes (ver
 * `Deslizador`), así que es suave; la ventana sigue ahí para que el ruido del GPS (que baila
 * unos metros sin avanzar en neto) no eche a andar a nadie. `enMarcha` (¿andaba ya?) baja el
 * listón para seguir andando. Y cuando el último tramo ya no avanza, es 0 al instante en
 * vez de seguir «andando en el sitio» lo que quede de ventana.
 */
export function velocidadPorVentana(
  muestras: readonly MuestraDePosicion[],
  ahora: number,
  ventanaMs = VENTANA_VELOCIDAD_MS,
  enMarcha = false
): number {
  if (muestras.length < 2) return 0
  const ultima = muestras[muestras.length - 1]
  let primera = ultima
  for (let i = muestras.length - 1; i >= 0; i -= 1) {
    if (ahora - muestras[i].t > ventanaMs) break
    primera = muestras[i]
  }
  const dt = (ultima.t - primera.t) / 1000
  if (dt < 0.3) return 0
  const neto = Math.hypot(ultima.x - primera.x, ultima.y - primera.y)
  if (neto < (enMarcha ? RUIDO_SIGUE_M : RUIDO_PARADO_M)) return 0
  // ¿Sigue avanzando ahora mismo?
  let reciente = ultima
  for (let i = muestras.length - 1; i >= 0; i -= 1) {
    if (ultima.t - muestras[i].t > TRAMO_DE_PARADA_MS) break
    reciente = muestras[i]
  }
  if (ultima.t - reciente.t > 0.3 * TRAMO_DE_PARADA_MS) {
    const avance = Math.hypot(ultima.x - reciente.x, ultima.y - reciente.y)
    if (avance < AVANCE_MINIMO_PARADA_M) return 0
  }
  return Math.min(7, neto / dt)
}

/**
 * 20/11: lo que el cuerpo necesita saber de su marcha, SÓLO de sus posiciones geográficas (metros Mercator, y crece al sur):
 * jamás de la cámara. `rumbo` en grados (0 = norte, horario) o null si no se mueve.
 */
export function estadoDeMarcha(
  muestras: readonly MuestraDePosicion[],
  ahora: number,
  enMarcha = false
): { velocidadMps: number; rumbo: number | null; andando: boolean } {
  const v = velocidadPorVentana(muestras, ahora, undefined, enMarcha)
  if (!(v > 0.05)) return { velocidadMps: 0, rumbo: null, andando: false }
  let primera = muestras[muestras.length - 1]
  const ultima = primera
  for (let i = muestras.length - 1; i >= 0; i -= 1) {
    if (ahora - muestras[i].t > VENTANA_VELOCIDAD_MS) break
    primera = muestras[i]
  }
  const grados = (Math.atan2(ultima.x - primera.x, -(ultima.y - primera.y)) * 180) / Math.PI
  return { velocidadMps: v, rumbo: (grados + 360) % 360, andando: true }
}

/**
 * 24/11 (el organizador: «que se muevan con sentido: si alguien se mueve 5 o 10 m, que no se ponga a correr»): qué clip pone el cuerpo,
 * por su velocidad REAL (la de su punto, `velocidadPorVentana`, que ya trae la histéresis quieto/andar: echa a andar desde
 * ~0,5 m/s y para por debajo de ~0,3). Correr sólo a >= `CORRER_DESDE_MPS` sostenidos `CORRER_SOSTENIDO_MS` (un tramo corto que
 * se pone al día a 3,2 m/s es andar deprisa), y deja de correr por debajo de `DEJAR_DE_CORRER_MPS` (sin parpadeo). Con
 * «reducir movimiento», nunca corre. Sin crear nada: el estado vive en la entrada del cuerpo.
 */
export type Marcha = 'quieto' | 'andar' | 'correr'
export type MarchaDelCuerpo = { marcha: Marcha; rapidaDesde: number; vistaEn?: number }
/**
 * 27/11: un hueco así entre dos llamadas (app en segundo plano, pantalla apagada, cuerpo fuera del tope) corta la carrera: lo
 * de antes del hueco no cuenta como «sostenido». Sin esto, quien iba deprisa 3 s y volvía a la app 10 min después corría al
 * instante, y quien corría seguía corriendo al volver andando a 2,1 m/s. Se dibuja cada 66-250 ms (`INTERVALO_DIBUJO_MAX_MS`).
 */
export const HUECO_QUE_CORTA_LA_CARRERA_MS = 1500
export const CORRER_DESDE_MPS = 2.5
export const DEJAR_DE_CORRER_MPS = 2
export const CORRER_SOSTENIDO_MS = 6000
/** El paso que se le da al motor andando: por debajo de donde empieza a mezclar el correr (`AJUSTES.correr[0]` = 1,8). */
export const PASO_MAX_ANDANDO = 1.7
/** Y corriendo: el clip de correr casi entero (92 %) a su ritmo natural (`ZANCADA.run` = 3,1). */
export const PASO_CORRIENDO = 3.2

export function elegirMarcha(s: MarchaDelCuerpo, v: number, ahora: number, reducido = false): Marcha {
  if (typeof s.vistaEn === 'number' && ahora - s.vistaEn > HUECO_QUE_CORTA_LA_CARRERA_MS) {
    s.rapidaDesde = Number.NaN
    if (s.marcha === 'correr') s.marcha = 'andar'
  }
  s.vistaEn = ahora
  if (!(v > 0.05)) {
    s.rapidaDesde = Number.NaN
    s.marcha = 'quieto'
    return s.marcha
  }
  if (v >= CORRER_DESDE_MPS) {
    if (!(s.rapidaDesde <= ahora)) s.rapidaDesde = ahora
  } else if (!(s.marcha === 'correr' && v >= DEJAR_DE_CORRER_MPS)) s.rapidaDesde = Number.NaN
  const corre = !reducido && (s.marcha === 'correr' ? v >= DEJAR_DE_CORRER_MPS : ahora - s.rapidaDesde >= CORRER_SOSTENIDO_MS)
  s.marcha = corre ? 'correr' : 'andar'
  return s.marcha
}

/** La velocidad del paso para el motor según la marcha: 0 quieto; andando, nunca en la mezcla de correr; corriendo, el clip de correr. */
export function pasoDeMarcha(marcha: Marcha, v: number, escalaVisual: number): number {
  if (marcha === 'quieto') return 0
  const p = velocidadDePaso(v, escalaVisual)
  return marcha === 'correr' ? Math.max(p, PASO_CORRIENDO) : Math.min(p, PASO_MAX_ANDANDO)
}

/** Hasta cuánto (rad) se gira el cartel respecto a la cámara: más, y de canto no se vería. */
export const GIRO_MAXIMO_DEL_CARTEL = (60 * Math.PI) / 180

/**
 * 20/11: el CARTEL plano (fuera del tope de cuerpos 3D) tiene el rumbo del MUNDO de su jugador, no «mira a la cámara»: su giro
 * respecto a la cámara es (rumbo del mundo − bearing), limitado a ±60° para que no se vea de canto; si mira de espaldas a la
 * cámara se voltea (espejo) en vez de enseñar el frente. `rumboGrados` null = sin dato: norte (como los cuerpos).
 * Devuelve el `rotation.y` del cartel dentro de su `holder` (mismo marco que el cuerpo: h = π − rumbo) y si va en espejo.
 */
export function orientacionDelCartel(rumboGrados: number | null, rumboMapaRad: number): { rotY: number; espejo: boolean } {
  const h = rumboGrados === null || !Number.isFinite(rumboGrados) ? RUMBO_DE_REPOSO : Math.PI - (rumboGrados * Math.PI) / 180
  const alCamara = -rumboMapaRad
  let rel = h - alCamara
  while (rel > Math.PI) rel -= 2 * Math.PI
  while (rel <= -Math.PI) rel += 2 * Math.PI
  let espejo = false
  if (Math.abs(rel) > Math.PI / 2) {
    espejo = true
    rel = rel > 0 ? Math.PI - rel : -Math.PI - rel
  }
  rel = Math.max(-GIRO_MAXIMO_DEL_CARTEL, Math.min(GIRO_MAXIMO_DEL_CARTEL, rel))
  return { rotY: alCamara + rel, espejo }
}

/** Hacia dónde mira (rad del motor) quien no tiene NINGÚN rumbo conocido: al norte, fijo en el mundo (rumbo 0 = π en el motor). */
export const RUMBO_DE_REPOSO = Math.PI

/** 24/11: el giro del motor (rad) de un rumbo del MUNDO en grados; sin rumbo, el de reposo. Ni cámara ni calidad entre las entradas. */
export function giroDelMotor(rumboGrados: number | null): number {
  return rumboGrados === null || !Number.isFinite(rumboGrados) ? RUMBO_DE_REPOSO : Math.PI - (rumboGrados * Math.PI) / 180
}

/**
 * La velocidad con la que se ANIMA el paso, no la real. El muñeco se dibuja varias veces más
 * grande que una persona (`escalaVisual` = su tamaño en el mapa / 1,75 m): a velocidad real
 * sus pies recorrerían un paso entero mientras el mapa lo mueve unos píxeles (patinaje, o
 * «moonwalk»). Cuanto más grande se dibuja, más despacio se mueve el ciclo del paso; con
 * `escalaVisual` 1 (el tamaño de verdad) es la velocidad real, así que ahí no hay
 * patinaje. Un suelo mantiene el paso legible (no se queda en cámara lenta ni en el sitio).
 */
export function velocidadDePaso(v: number, escalaVisual: number): number {
  if (!(v > 0.05)) return 0
  const k = Math.max(1, Number.isFinite(escalaVisual) ? escalaVisual : 1)
  // 27/11 (noche): y no más deprisa de lo que cubre el suelo con la zancada mínima (de cerca, el pie apoyado casi no patina).
  return Math.max(Math.min(v, VELOCIDAD_MIN_PASO), Math.min(v / k ** 0.5, v / k / AMPLITUD_MINIMA))
}
/**
 * 27/11 (animación más natural): el ciclo del paso no puede ir tan despacio como el suelo que pisa el muñeco dibujado (sería
 * cámara lenta), así que los pies patinaban hacia delante. En vez de sólo acelerar el ciclo, también se ACORTA la zancada
 * (se mezcla el andar con el reposo): la parte del paso que se ve es la que cubre el suelo de verdad, sin bajar de
 * `AMPLITUD_MINIMA` (que siga leyéndose que anda). `u` = velocidad del suelo en el tamaño del muñeco (v / escala).
 * 27/11 (noche, el organizador con las tiras: «con 0,35 y 0,5 apenas abren las piernas: arrastra los pies»): mezclar con el reposo
 * cierra las piernas a la vista; ahora la zancada casi entera (0,8) y, para que el pie no patine más, el ciclo más lento
 * (`VELOCIDAD_MIN_PASO` 0,45 y el suelo del motor 0,28): de lejos se lee que anda.
 */
export const AMPLITUD_MINIMA = 0.8
export function amplitudDelPaso(v: number, escalaVisual: number, paso: number): number {
  if (!(v > 0.05) || !(paso > 0.05)) return 1
  const u = v / Math.max(1, Number.isFinite(escalaVisual) ? escalaVisual : 1)
  return Math.min(1, Math.max(AMPLITUD_MINIMA, u / paso))
}
/** Cuánto patina el pie apoyado (m/s del muñeco) con un ciclo `paso`, zancada `amplitud` y suelo `u`. */
export function patinajeDelPie(u: number, paso: number, amplitud: number): number {
  return Math.abs(amplitud * paso - u)
}

/**
 * 27/11: quieto, cambios de rumbo menores que esto (brújula o GPS con ruido) no giran el cuerpo: sin esto pivotaba solo,
 * sin mover los pies, a cada lectura. Andando, sigue al rumbo sin margen.
 */
export const MARGEN_DE_GIRO_QUIETO = (12 * Math.PI) / 180
export function rumboConMargen(nuevo: number, actual: number, andando: boolean): number {
  if (andando || !Number.isFinite(actual)) return nuevo
  const d = Math.atan2(Math.sin(nuevo - actual), Math.cos(nuevo - actual))
  return Math.abs(d) < MARGEN_DE_GIRO_QUIETO ? actual : nuevo
}

/** 27/11: en qué punto del reposo empieza cada cuerpo (0-1, estable por jugador): sin esto respiraban todos a la vez. */
export function desfaseDeReposo(clave: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < clave.length; i += 1) h = Math.imul(h ^ clave.charCodeAt(i), 0x01000193) >>> 0
  return (h % 1000) / 1000
}

/**
 * 24/12, los ratos muertos: al pararse tras andar de verdad, cada uno hace algo suyo (`GESTOS_AL_PARARSE`), y no todos a la vez. El primero
 * cabe en los 5 s que el mapa sigue despierto tras la parada; los de después, sólo si ya lo está por otra cosa (`despierto`: se mueve el
 * mapa o anda alguien): nunca lo despiertan ni lo tienen encendido. A un compañero se le esperan 5 s más: entre dos posiciones suyas
 * también se para. Devuelve el número del rato que toca ahora, o null.
 */
export type RatosDelCuerpo = { andaDesde: number; en: number; vez: number; alPararse: boolean }
export const ANDAR_ANTES_DEL_RATO_MS = 6000
export const ENTRE_RATOS_MS = 35000
export function ratoAlPararse(
  s: RatosDelCuerpo,
  o: { clave: string; esYo: boolean; andando: boolean; despierto: boolean; ahora: number }
): number | null {
  if (o.andando) {
    if (!(s.andaDesde <= o.ahora)) s.andaDesde = o.ahora
    return null
  }
  const azar = desfaseDeReposo(o.clave + s.vez)
  const siguiente = o.ahora + ENTRE_RATOS_MS * (1 + azar)
  if (s.andaDesde <= o.ahora) {
    s.alPararse = o.ahora - s.andaDesde >= ANDAR_ANTES_DEL_RATO_MS
    s.en = s.alPararse ? o.ahora + 1200 + azar * 2600 + (o.esYo ? 0 : 5000) : siguiente
    s.andaDesde = Number.NaN
  } else if (s.en === 0) s.en = siguiente
  if (o.ahora < s.en || !(s.alPararse || o.despierto)) return null
  s.alPararse = false
  s.en = siguiente
  s.vez += 1
  return Math.floor(desfaseDeReposo(o.clave) * 1000) + s.vez
}

/** Un gesto pendiente: cuál, cuándo, con quién habla y el que le toca después. */
export type Turno = { clip: string; en: number; con?: string; luego?: Turno }
/** Lo que tarda el otro en contestar, y cada cuánto cambia quién habla (lo que dura el gesto de contar algo y un respiro). */
export const CONTESTA_MS = 1300
export const TURNO_MS = 4100
/** Lo que dura una charla entera, con el último gesto: lo que siguen mirándose (y escuchando los de al lado). */
export const CHARLA_MS = 2 * TURNO_MS + CONTESTA_MS + 3000
/**
 * Lo que hacen dos que se paran juntos: `a` hace su gesto y `b` contesta. Si `charla`: habla `b`, asiente `a`, y `a` remata encogiéndose de hombros.
 * 02/01 (el dueño: «se vuelven raro para hablar y se quedan quietos»): un ida y vuelta eran 7 s y se quedaban clavados mirándose; ahora, 12.
 */
export function turnosDeCharla(a: string, b: string, clip: string, respuesta: string, en: number, charla: boolean): [Turno, Turno] {
  const deA: Turno = { clip, en }
  const deB: Turno = { clip: respuesta, en: en + CONTESTA_MS, con: a }
  if (charla) {
    const remate: Turno = { clip: 'ge__being_cocky', en: en + 2 * TURNO_MS, con: b }
    deA.luego = { clip: 'ge__head_nod_yes', en: en + TURNO_MS + CONTESTA_MS, con: b, luego: remate }
    deB.luego = { clip, en: en + TURNO_MS, con: a, luego: { clip: 'ge__head_nod_yes', en: remate.en + CONTESTA_MS, con: a } }
  }
  return [deA, deB]
}
/**
 * 02/01: nadie mira fijo a quien tiene delante. Lo que se aparta la vista (rad) de aquello que se mira: un vaivén pequeño y, cada 5 s, un momento hacia otro lado.
 * `fase` (0-1) por persona, para que no lo hagan a la vez.
 */
export function vistaViva(ms: number, fase: number): number {
  const t = ms / 1000 + fase * 31
  const c = (t % 5) / 5
  return 0.05 * Math.sin(t * 1.1) + (c < 0.2 ? 0.34 * Math.sin((c / 0.2) * Math.PI) * (fase < 0.5 ? 1 : -1) : 0)
}

/** Lo que alguien puede tener al lado en el mapa: otro jugador parado, un nodo o una foto. `x`/`y` en unidades de Mercator. */
export type SitioCercano = { tipo: 'companero' | 'nodo' | 'foto'; clave: string; x: number; y: number }
/** Hasta dónde se fija en algo, en altos de su propio cuerpo DIBUJADO: se mide lo que se ve, no los metros del terreno. */
export const ALCANCE_DE_LA_MIRADA = { companero: 4, nodo: 5, foto: 4 } as const

/**
 * 28/12 (el dueño: «actividades, integración con otros elementos»): a qué atiende quien está parado cuando le toca hacer algo suyo
 * (`ratoAlPararse`). Primero, el compañero parado más cercano (se hablan); si no, el nodo o la foto que tenga al lado (lo mira).
 * Con `rumbo`: hacia dónde queda en el MUNDO (grados). Encima mismo no hay hacia dónde mirar: no cuenta.
 */
export function aQueAtiende(
  yo: { x: number; y: number; alto: number },
  sitios: Iterable<SitioCercano>
): (SitioCercano & { rumbo: number }) | null {
  let mejor: SitioCercano | null = null
  let menor = Number.POSITIVE_INFINITY
  for (const s of sitios) {
    const d = Math.hypot(s.x - yo.x, s.y - yo.y) / yo.alto
    if (!(d > 0.3 && d <= ALCANCE_DE_LA_MIRADA[s.tipo])) continue
    // Un compañero gana a cualquier cosa.
    const peso = s.tipo === 'companero' ? d - 100 : d
    if (peso < menor) {
      menor = peso
      mejor = s
    }
  }
  // La Y de Mercator crece hacia el sur.
  return mejor && { ...mejor, rumbo: ((Math.atan2(mejor.x - yo.x, yo.y - mejor.y) * 180) / Math.PI + 360) % 360 }
}

/**
 * Lo más lento que se anima el paso de quien anda. 5.48: con los muñecos más grandes, 0,9 hacía que los pies
 * fueran 3-7 veces más deprisa que el suelo; con 0,6 (y el motor decidiendo andar/quieto por la velocidad REAL,
 * no por la del paso) el paso es más pausado y patina la mitad. 27/11 (noche): 0,45, con la zancada mínima de 0,8.
 */
export const VELOCIDAD_MIN_PASO = 0.45

/** Añade una muestra (cada ≥100 ms) y tira las que ya no caben en la ventana. */
export function anadirMuestra(
  muestras: MuestraDePosicion[],
  m: MuestraDePosicion,
  ventanaMs = VENTANA_VELOCIDAD_MS
): void {
  const ult = muestras[muestras.length - 1]
  if (ult && m.t - ult.t < 100) return
  muestras.push(m)
  while (muestras.length > 2 && m.t - muestras[0].t > ventanaMs * 2) muestras.shift()
}

/** Cuánto dura que un avatar recién aparecido crezca hasta su tamaño (ms) y desde qué fracción arranca. */
export const ENTRADA_MS = 220
export const ENTRADA_DESDE = 0.72
/** Fracción del tamaño final a los `msDesdeQueAparece` ms: sube con suavidad de 0,72 a 1. */
export function factorDeEntrada(msDesdeQueAparece: number): number {
  if (!(msDesdeQueAparece > 0)) return ENTRADA_DESDE
  const t = Math.min(1, msDesdeQueAparece / ENTRADA_MS)
  return ENTRADA_DESDE + (1 - ENTRADA_DESDE) * t * t * (3 - 2 * t)
}

/** Lo que tarda en irse un avatar cuyo jugador deja de estar (se encoge en vez de desaparecer de golpe). */
export const SALIDA_MS = 200
/** Fracción del tamaño a los `ms` de empezar a irse: de 1 a 0 con suavidad. */
export function factorDeSalida(ms: number): number {
  if (!(ms > 0)) return 1
  const t = Math.min(1, ms / SALIDA_MS)
  return 1 - t * t * (3 - 2 * t)
}

/** Un avatar a la vista: dónde apoya los pies y dónde tiene la coronilla en pantalla (px CSS). */
export type SitioEnPantalla = { clave: string; esYo: boolean; x: number; pies: number; cabeza: number }

/** Lo mínimo que mide la zona tocable de un avatar (px): un dedo no acierta a menos. */
export const TOCABLE_MIN_ANCHO_PX = 44
export const TOCABLE_MIN_ALTO_PX = 52

/**
 * A quién se toca en (x, y): el cuerpo entero con un margen hasta los mínimos de un dedo. Si caen varios,
 * tú primero y, entre los demás, el que apoya más abajo en pantalla (el más cercano a la cámara, el que tapa).
 */
export function elegirTocado(sitios: readonly SitioEnPantalla[], x: number, y: number): string | null {
  // 30/12: primero, el cuerpo que está justo bajo el dedo; el margen sólo cuenta si no hay ninguno (en un corro, el de quien está delante le robaba el toque al que se señalaba).
  const justo = elegirTocadoConPies(sitios, x, y)
  if (justo) return justo.clave
  return elegir(sitios, (s) => {
    const alto = Math.max(TOCABLE_MIN_ALTO_PX, s.pies - s.cabeza)
    const ancho = Math.max(TOCABLE_MIN_ANCHO_PX, 0.5 * (s.pies - s.cabeza))
    return Math.abs(x - s.x) <= ancho / 2 && y <= s.pies + 10 && y >= s.pies - alto
  })?.clave ?? null
}

/**
 * El cuerpo que SE VE en (x, y), sin el margen del dedo (la cabeza, más estrecha), con dónde apoya los pies: para comparar con un cartel (`cuerpoTapaAlCartel`).
 * 30/12: con el margen, tocar la foto junto a la cabeza de quien está delante abría su ficha y no la foto.
 */
export function elegirTocadoConPies(sitios: readonly SitioEnPantalla[], x: number, y: number): { clave: string; pies: number } | null {
  return elegir(sitios, (s) => {
    const alto = s.pies - s.cabeza
    return y <= s.pies && y >= s.cabeza && Math.abs(x - s.x) <= alto * (y < s.cabeza + 0.2 * alto ? 0.12 : 0.2)
  })
}

function elegir(sitios: readonly SitioEnPantalla[], cae: (s: SitioEnPantalla) => boolean): { clave: string; pies: number } | null {
  let mejor: SitioEnPantalla | null = null
  for (const s of sitios) {
    if (![s.x, s.pies, s.cabeza].every(Number.isFinite) || !cae(s)) continue
    // 15/12 (noche): el de DELANTE (pies más abajo en pantalla: más cerca de la cámara) es el que se ve y el que se toca, también
    // si detrás estás tú (antes ganabas siempre tú y el toque abría tus gestos en vez de su ficha).
    if (!mejor || s.pies > mejor.pies) mejor = s
  }
  return mejor ? { clave: mejor.clave, pies: mejor.pies } : null
}

/** Px que una foto tiene que apoyar por DEBAJO de los pies de un cuerpo (más cerca de la cámara) para ganarle el toque. */
export const CARTEL_DELANTE_PX = 4
/**
 * 15/12: un toque que cae a la vez en el marco de una foto y en un cuerpo: gana el que está delante (el que apoya más abajo en pantalla), que es el que se ve ahí.
 */
export function cuerpoTapaAlCartel(piesCuerpo: number, sueloCartel: number): boolean {
  return !(sueloCartel > piesCuerpo + CARTEL_DELANTE_PX)
}

/** Estatura real del modelo, en metros. */
export const ESTATURA_REAL_M = 1.75
/** Metros por píxel CSS a zoom 0 en el ecuador (mundo de 512 px, como MapLibre). */
export const METROS_POR_PX_Z0 = 78271.517

export function metrosPorPixel(zoom: number, latitud: number): number {
  return (METROS_POR_PX_Z0 * Math.cos((latitud * Math.PI) / 180)) / 2 ** zoom
}

/** Lo más que encoge un corro de cuerpos 3D por no caber. */
export const ESCALA_MINIMA_CUERPOS = 0.8
/**
 * 02/01 (el dueño: «al ampliar se hacían más grandes y pequeños, pero moviéndose; no quedaban fijos en la ubicación»): el zoom con cuyas medidas se
 * reparte TODO lo que está en el suelo (gente, peanas, monedas, fotos). El sitio de cada uno sale de aquí y no del zoom que se mira.
 */
export const ZOOM_DEL_SUELO = 17.75
/** Alto del cuerpo en pantalla (px CSS) a ese zoom. */
export const ALTO_AVATAR_PX = 105

/**
 * Alto del avatar en PANTALLA (px CSS) a este zoom: crece y mengua EXACTAMENTE como el nodo (`factorDeTamanoDeNodo`), así la proporción entre los dos es la
 * misma siempre (21/12: «al desampliar el personaje queda muy pequeño y el nodo enorme; al ampliar, el nodo más pequeño»). Tan cerca que su tamaño REAL
 * (1,75 m) ya es mayor, ése.
 */
export function alturaEnPantallaPx(zoom: number, latitud = 42.6): number {
  return Math.max((ALTO_AVATAR_PX * factorDeTamanoDeNodo(zoom)) / factorDeTamanoDeNodo(ZOOM_DEL_SUELO), ESTATURA_REAL_M / metrosPorPixel(zoom, latitud))
}

/**
 * El `icon-size` de las chinchetas (TAMANO_NODOS, mapa/capas.ts). 02/01: exponencial de base 2, casi con el mapa (x2 por nivel): nodos y cuerpos crecen como
 * las casas y los caminos que tienen al lado (un cuerpo, de 80 px en z17 a 250 en z19,5: 35-20 m de suelo). Cuanto más parejo va con el suelo, más juntos
 * caben sin pisarse a ningún zoom: con una recta (88-215 px) quince amigos ocupaban 120 m. De lejos, fijo, con el número legible.
 * Sólo dos paradas: con más, MapLibre topa el tamaño en el de la tesela (ver `SIN_ESCALON`).
 */
export const PARADAS_TAMANO_NODO: readonly (readonly [number, number])[] = [[15.5, 1.1], [19.5, 4.87]]
export const BASE_TAMANO_NODO = 2
export function factorDeTamanoDeNodo(zoom: number): number {
  const [[z0, v0], [z1, v1]] = PARADAS_TAMANO_NODO
  const b = BASE_TAMANO_NODO
  return v0 + ((v1 - v0) * (b ** (Math.min(z1, Math.max(z0, zoom)) - z0) - 1)) / (b ** (z1 - z0) - 1)
}

/**
 * El `icon-size` de un retrato 2D (círculo de 50 px a tamaño 1) y el del icono de un grupo: las paradas de `TAMANO_JUGADOR` en el mapa, rectas entre dos.
 * 02/01: desde que se ven las personas (z17) el retrato crece con el suelo, como la moneda del nodo (36 px en z17, 54 en z18): si no, al alejar se pisaban,
 * porque ya nadie se aparta con el zoom. Tope de 70 px (15/12: «retratos ENORMES que tapan el nodo»). El grupo, grande de lejos (21/12: «ese 7 es muy pequeño»).
 * En zoom ENTERO: MapLibre se salta las paradas que caen dentro de una tesela.
 */
export const PARADAS_TAMANO_JUGADOR: readonly (readonly [number, number, number])[] = [[12, 0.64, 1.28], [17, 0.72, 1.12], [18, 1.08, 1.12], [20, 1.4, 1.4]]
const enParadas = (zoom: number, cual: 1 | 2): number => {
  const P = PARADAS_TAMANO_JUGADOR
  if (!(zoom > P[0][0])) return P[0][cual]
  const i = P.findIndex((p) => zoom <= p[0])
  return i < 0 ? P[P.length - 1][cual] : P[i - 1][cual] + ((zoom - P[i - 1][0]) / (P[i][0] - P[i - 1][0])) * (P[i][cual] - P[i - 1][cual])
}
export const tamanoJugador = (zoom: number): number => enParadas(zoom, 1)
export const tamanoDeGrupo = (zoom: number): number => enParadas(zoom, 2)
/** Lado (px CSS, sin perspectiva) del círculo de un retrato a este zoom con la `escala` de su grupo (la propiedad `escala` del punto). */
export const ladoDeRetratoPx = (zoom: number, escala = 1): number => 50 * tamanoJugador(zoom) * escala

/**
 * Tamaño del avatar en el mundo según el zoom, en metros virtuales de altura (lo que se le
 * da al grupo three.js): el alto en pantalla de `alturaEnPantallaPx` por los metros que
 * mide un píxel a esa latitud. Nunca por debajo de su tamaño real.
 */
export function alturaVirtualM(zoom: number, latitud = 42.6): number {
  return Math.max(ESTATURA_REAL_M, alturaEnPantallaPx(zoom, latitud) * metrosPorPixel(zoom, latitud))
}

/**
 * 15/12 (el dueño: «un jugador no puede estar dentro de otro; pegados sí, fundidos no»): el radio del cilindro que envuelve un cuerpo
 * (m del modelo, desde sus pies). Medido en el banco con los GLB reales, de pie y con su pose: 0,32-0,42 m (brazos y pelo incluidos);
 * 0,5 deja sitio al paso y a lo que lleva en la mano. Y el aire entre dos cuerpos, en metros del suelo.
 */
export const RADIO_CUERPO_M = 0.5
export const AIRE_ENTRE_CUERPOS_M = 0.2
/**
 * 21/12 (lámina con el sitio real y el dibujado de cada uno): con dos radios de 0,5 entre dos personas cabía casi otra y el corro salía lanzado lejos
 * de su sitio. Lo que ocupa cada uno para repartirse es lo medido de un cuerpo de pie (0,32-0,42): hombro con hombro, sin meterse uno en otro.
 */
export const MEDIO_SITIO_DE_CUERPO_M = 0.48

/** La distancia mínima (m del suelo) entre dos cuerpos a este zoom: dos medios sitios a la escala a la que se dibujan, más el aire. Continua. */
export function separacionEntreCuerposM(zoom: number, latitud = 42.6): number {
  return (2 * MEDIO_SITIO_DE_CUERPO_M * alturaVirtualM(zoom, latitud)) / ESTATURA_REAL_M + AIRE_ENTRE_CUERPOS_M
}

/**
 * Vigila el ritmo de los fotogramas y baja la calidad si no llega.
 *
 * `muestra(dtMs, ahora, esperaMs)` se llama con el tiempo entre dos fotogramas pintados y
 * con la espera que se pidió al mapa entre uno y otro (33-80 ms según la calidad y si
 * alguien anda): lo que cuenta es el EXCESO sobre esa espera, es decir, cuánto tardó de más
 * en pintar. Con el mapa quieto el ritmo es el pedido por nosotros, y medirlo contra el
 * ritmo «ideal» bajaba la calidad sin motivo. Si en una ventana de 2,5 s el exceso medio
 * pasa del límite, devuelve la calidad inferior (una vez; luego espera a medir de nuevo).
 *
 * 7/11 (el organizador: «al mismo zoom o se ven o no se ven»): también SUBE, un escalón y sólo hasta la calidad con la que
 * arrancó (`techo`): tras `SUBIR_TRAS_MS` seguidos con un exceso medio bajo (`EXCESO_PARA_SUBIR_MS`) y nunca antes de
 * `ESPERA_TRAS_BAJAR_MS` desde la última bajada. Antes, un tirón de un segundo (cargar un modelo, un gesto del mapa)
 * dejaba el móvil en «baja» para toda la partida.
 *
 * 11/11: para que no suba y baje sin parar (un móvil que no aguanta el escalón de arriba lo reintentaba cada 40 s, con
 * su tirón), la espera tras bajar se DUPLICA con cada bajada: 30 s, 1 min, 2 min… hasta `ESPERA_MAXIMA_MS`.
 */
export const EXCESO_MAXIMO_MS = 24
export const EXCESO_PARA_SUBIR_MS = 8
export const SUBIR_TRAS_MS = 12000
export const ESPERA_TRAS_BAJAR_MS = 30000
export const ESPERA_MAXIMA_MS = 16 * 60000

export class GobernadorDeCalidad {
  private suma = 0
  private n = 0
  private desde = 0
  /** Desde cuándo va con buen ritmo (ms; -1 = no va bien) y cuándo bajó por última vez. */
  private bienDesde = -1
  private bajoEn = -Infinity
  private bajadas = 0
  /** Lo más alto a lo que vuelve a subir: la calidad con la que arrancó (o la que se fijó a mano). */
  public techo: Calidad
  constructor(
    public calidad: Calidad,
    private readonly ventanaMs = 2500,
    private readonly limiteMs = EXCESO_MAXIMO_MS
  ) {
    this.techo = calidad
  }

  muestra(dtMs: number, ahora: number, esperaMs = 0): Calidad | null {
    // Una pausa larga (pestaña oculta, hoja encima) no es lentitud.
    if (!Number.isFinite(dtMs) || dtMs > 400) {
      this.reiniciar(ahora)
      return null
    }
    if (this.n === 0) this.desde = ahora
    this.suma += Math.max(0, dtMs - esperaMs)
    this.n += 1
    if (ahora - this.desde < this.ventanaMs || this.n < 20) return null
    const media = this.suma / this.n
    const inicio = this.desde
    this.reiniciar(ahora)
    if (media > this.limiteMs && this.calidad !== 'baja') {
      this.calidad = calidadMasBaja(this.calidad)
      this.bajoEn = ahora
      this.bajadas += 1
      this.bienDesde = -1
      return this.calidad
    }
    if (media >= EXCESO_PARA_SUBIR_MS) {
      this.bienDesde = -1
      return null
    }
    if (this.bienDesde < 0) this.bienDesde = inicio
    const i = CALIDADES.indexOf(this.calidad)
    const espera = Math.min(ESPERA_MAXIMA_MS, ESPERA_TRAS_BAJAR_MS * 2 ** Math.max(0, this.bajadas - 1))
    if (i < CALIDADES.indexOf(this.techo) && ahora - this.bienDesde >= SUBIR_TRAS_MS && ahora - this.bajoEn >= espera) {
      this.calidad = CALIDADES[i + 1]
      this.bienDesde = -1
      return this.calidad
    }
    return null
  }

  private reiniciar(ahora: number) {
    this.suma = 0
    this.n = 0
    this.desde = ahora
  }
}

/**
 * 05/12 (batería): la capa three.js pintaba SIEMPRE un objetivo multimuestreado del tamaño de la pantalla entera (824×1720 ×4
 * muestras en un móvil a densidad 2), lo limpiaba, lo resolvía y lo volcaba entero sobre el mapa, aunque el único cuerpo a la
 * vista ocupara un sello de correos. Medido (CPU ×4, GPU integrada): 16 ms de GPU por fotograma con UN cuerpo. Ahora se pinta
 * sólo el rectángulo donde hay alguien: los mismos píxeles, con el mismo antialiasing, en una fracción del trabajo.
 */
export type Zona = { x0: number; y0: number; x1: number; y1: number }

/** Lo que puede ocupar un cuerpo en pantalla (px CSS) desde sus pies, su coronilla y su ancho (`pantalla` de la capa). */
export function zonaDelCuerpo(p: { x: number; pies: number; cabeza: number; ancho: number }): Zona {
  const alto = Math.max(0, p.pies - p.cabeza)
  // Brazos en alto, un gorro o un objeto por encima de la cabeza; brazos abiertos o el aro del suelo a los lados.
  const lado = Math.max(alto * 0.8, p.ancho)
  // 22/12: visto desde arriba (cabeza y pies casi en el mismo punto) hacia arriba también hace falta el ancho: salían cortados en recto.
  return { x0: p.x - lado, x1: p.x + lado, y0: Math.min(p.cabeza - alto * 0.45, p.pies - p.ancho) - 4, y1: p.pies + Math.max(alto * 0.35, p.ancho) + 4 }
}

/** El objetivo crece de 128 en 128 px: con gente andando no se rehace en cada fotograma. */
export const PASO_DEL_OBJETIVO = 128
/** Si lo que hay que pintar se acerca a la pantalla entera, la pantalla entera (como antes). */
export const FRACCION_PARA_PANTALLA_ENTERA = 0.6

/**
 * El rectángulo del objetivo (px del objetivo, origen arriba a la izquierda) para una zona en px CSS, o `null` si toca la
 * pantalla entera. `escala` = px del objetivo por px CSS; `anterior` = tamaño del objetivo de ahora, que se conserva mientras
 * quepa y no sobre más de un paso (sin rehacerlo por un paso de un cuerpo).
 */
export function recorteDelObjetivo(
  zona: Zona,
  ancho: number,
  alto: number,
  escala: number,
  anterior: { w: number; h: number } | null
): { x: number; y: number; w: number; h: number } | null {
  const x0 = Math.max(0, Math.floor(zona.x0 * escala))
  const y0 = Math.max(0, Math.floor(zona.y0 * escala))
  const x1 = Math.min(ancho, Math.ceil(zona.x1 * escala))
  const y1 = Math.min(alto, Math.ceil(zona.y1 * escala))
  if (!(x1 > x0 && y1 > y0)) return null
  const medida = (n: number, ant: number | undefined, tope: number) =>
    Math.min(tope, ant !== undefined && ant >= n && ant - n <= PASO_DEL_OBJETIVO ? ant : Math.ceil(n / PASO_DEL_OBJETIVO) * PASO_DEL_OBJETIVO)
  const w = medida(x1 - x0, anterior?.w, ancho)
  const h = medida(y1 - y0, anterior?.h, alto)
  if (w * h >= ancho * alto * FRACCION_PARA_PANTALLA_ENTERA) return null
  // Centrado en la zona y dentro de la pantalla.
  const x = Math.min(ancho - w, Math.max(0, Math.round((x0 + x1 - w) / 2)))
  const y = Math.min(alto - h, Math.max(0, Math.round((y0 + y1 - h) / 2)))
  return { x, y, w, h }
}
