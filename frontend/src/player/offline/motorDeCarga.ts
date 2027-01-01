/**
 * El motor de la pantalla de carga: comprueba TRES partes y baja lo que falte.
 *
 * Las partes son la aplicación (App), la misión del jugador (Misión) y el mapa
 * (Mapa). Cada una sabe comprobar si lo que hay en el móvil vale y bajar lo que
 * no; este motor sólo las coordina y va contando el progreso de cada una. No
 * sabe nada de red, ni de React, ni del almacén: por eso se puede probar entero
 * con partes falsas.
 *
 * La regla del organizador, que manda aquí: «la pantalla de carga era la idea
 * siempre: bajar todo offline en ella, no de fondo mientras se jugaba».
 */

export type ParteId = 'app' | 'mision' | 'mapa'

export const PARTES: readonly ParteId[] = ['app', 'mision', 'mapa']

export type EstadoDeParte =
  | 'comprobando' // mirando qué hay
  | 'al_dia' // no hay nada que bajar
  | 'pendiente' // hay que bajar algo (todavía no ha empezado)
  | 'descargando'
  | 'listo' // se ha bajado y está comprobado
  | 'error' // se intentó y no quedó entero

export type MotivoDeParte =
  | 'primera_vez'
  | 'version_nueva'
  | 'mision_cambiada'
  | 'ruta_cambiada'
  | 'incompleto'

export interface ProgresoDeParte {
  id: ParteId
  estado: EstadoDeParte
  motivo: MotivoDeParte | null
  /** Cuánto lleva y de cuánto. `total: 0` = trabajando, sin saber cuánto queda. */
  hecho: number
  total: number
  detalle: string
  /** Bytes bajados en esta descarga (para enseñar los MB). */
  bytes?: number
  /** Tiempo que queda al ritmo de ahora; `null`/ausente si aún no se sabe. */
  restanteMs?: number | null
  error?: string
  /** El navegador dijo que no cabía más. */
  sinEspacio?: boolean
  /** Mapa: lo imprescindible (corredor y nodos) ya está guardado; se puede entrar sin esperar al resto. */
  esencialListo?: boolean
  /** 04/12: bytes por segundo de ahora (por lo recibido, también dentro de un lote). */
  velocidadBps?: number
  /** 04/12: la descarga va tan lenta que merece un aviso («puedes dejarla puesta con wifi»). */
  lenta?: boolean
  /** 09/12: se abandonó por no avanzar (ver `PARON_DE_PARTE_MS`); sale como `error` y se reintenta sola. */
  atascada?: boolean
  /** 09/12: reintento automático en curso (ronda `ronda` de `de`): la pantalla dice que reintenta, no que falló. */
  reintento?: { ronda: number; de: number }
}

export type EstadoDeCarga = Record<ParteId, ProgresoDeParte>

export function parteVacia(id: ParteId): ProgresoDeParte {
  return { id, estado: 'comprobando', motivo: null, hecho: 0, total: 0, detalle: '' }
}

export function cargaInicial(): EstadoDeCarga {
  return { app: parteVacia('app'), mision: parteVacia('mision'), mapa: parteVacia('mapa') }
}

/** ¿Hay algo que bajar? Es lo que decide si se enseña la pantalla de carga. */
export function hayQueBajar(estado: EstadoDeCarga): boolean {
  return PARTES.some((id) => estado[id].estado === 'pendiente')
}

/** Todas las partes están al día o recién bajadas y comprobadas. */
export function todoListo(estado: EstadoDeCarga): boolean {
  return PARTES.every((id) => estado[id].estado === 'al_dia' || estado[id].estado === 'listo')
}

/**
 * 10/12: nada que bajar en esta apertura (todo ya estaba guardado y al día). Entonces la carga son sólo la comprobación y
 * preparar el mapa: la barra NO salta de 0 al 97 sin explicación, empieza en 0 y sube con el mapa (ver `porcentajeDeLaBarra`).
 */
export function cargaAlDia(): EstadoDeCarga {
  return {
    app: { ...parteVacia('app'), estado: 'al_dia' },
    mision: { ...parteVacia('mision'), estado: 'al_dia' },
    mapa: { ...parteVacia('mapa'), estado: 'al_dia' },
  }
}

export function sinDescarga(estado: EstadoDeCarga): boolean {
  return PARTES.every((id) => estado[id].estado === 'al_dia')
}

/** Alguna parte se intentó y no quedó entera. */
export function algunaFallo(estado: EstadoDeCarga): boolean {
  return PARTES.some((id) => estado[id].estado === 'error')
}

/** Las partes que fallaron vuelven a estar pendientes: es lo que hace «Reintentar». */
export function reabrirFallidas(estado: EstadoDeCarga, reintento?: { ronda: number; de: number }): EstadoDeCarga {
  const salida: EstadoDeCarga = {
    app: { ...estado.app },
    mision: { ...estado.mision },
    mapa: { ...estado.mapa },
  }
  for (const id of PARTES) {
    if (salida[id].estado === 'error') {
      salida[id] = {
        ...salida[id],
        estado: 'pendiente',
        error: undefined,
        sinEspacio: undefined,
        atascada: undefined,
        reintento,
      }
    }
  }
  return salida
}

/** Las partes que NO están listas (para avisar de qué falta al entrar igualmente). */
export function partesSinCompletar(estado: EstadoDeCarga): ParteId[] {
  return PARTES.filter((id) => estado[id].estado !== 'al_dia' && estado[id].estado !== 'listo')
}

export interface ResultadoDeComprobacion {
  /** Hay algo que bajar. */
  pendiente: boolean
  motivo: MotivoDeParte | null
  detalle: string
  hecho?: number
  total?: number
}

export interface ResultadoDeDescarga {
  ok: boolean
  error?: string
  sinEspacio?: boolean
  detalle?: string
}

export interface AvanceDeParte {
  hecho: number
  total: number
  detalle: string
  bytes?: number
  esencialListo?: boolean
  velocidadBps?: number
  /** Si la parte sabe cuánto queda a su velocidad real, lo dice (`null` = aún no sabe); si no, se estima por lo hecho. */
  restanteMs?: number | null
  lenta?: boolean
}

export interface ParteDeCarga {
  id: ParteId
  comprobar(): Promise<ResultadoDeComprobacion>
  /** `abandonada`: el vigilante la dio por atascada y ya no cuenta; lo que siga bajando se tiene que cortar. */
  descargar(alAvanzar: (avance: AvanceDeParte) => void, abandonada: () => boolean): Promise<ResultadoDeDescarga>
}

/**
 * 13/11 (auditoría offline): el mensaje de una excepción es técnico y en inglés («Load failed», «HTTP 502»,
 * «signal is aborted»), y la pantalla de carga lo pintaba tal cual. Ahora sólo queda en la consola; la pantalla dice
 * «No se pudo completar» (o su traducción) cuando una parte falla sin un motivo propio.
 */
function mensajeDeError(error: unknown): string {
  console.warn('[carga]', error)
  return ''
}

/**
 * La comprobación única: las tres partes a la vez, sin bajar nada.
 *
 * Una comprobación que se rompe NO da la parte por buena: si no se puede saber
 * si lo guardado vale, se cuenta como pendiente y se intenta bajar. Lo que no se
 * puede es dejar entrar a alguien con algo sin verificar y llamarlo «al día».
 */
export async function comprobarPartes(
  partes: ParteDeCarga[],
  alCambiar?: (estado: EstadoDeCarga) => void
): Promise<EstadoDeCarga> {
  const estado = cargaInicial()

  await Promise.all(
    partes.map(async (parte) => {
      try {
        const resultado = await parte.comprobar()
        estado[parte.id] = {
          ...estado[parte.id],
          estado: resultado.pendiente ? 'pendiente' : 'al_dia',
          motivo: resultado.pendiente ? resultado.motivo : null,
          hecho: resultado.hecho ?? 0,
          total: resultado.total ?? 0,
          detalle: resultado.detalle,
        }
      } catch (error) {
        estado[parte.id] = {
          ...estado[parte.id],
          estado: 'pendiente',
          motivo: 'incompleto',
          detalle: mensajeDeError(error),
        }
      }
      alCambiar?.({ ...estado })
    })
  )

  return estado
}

export interface OpcionesDeDescarga {
  /** Devuelve `true` cuando hay que dejarlo (el jugador entra igualmente, cambia de jugador). */
  cancelado?: () => boolean
  alCambiar?: (estado: EstadoDeCarga) => void
  /** Cada cuánto mirar `cancelado` mientras se espera a una descarga. */
  cadaMs?: number
  /** 09/12: una parte sin avanzar este tiempo se da por atascada y deja de bloquear (por defecto `PARON_DE_PARTE_MS`). */
  paronMs?: number
  /** 09/12: hora (ms) del último byte llegado de la red: recibir datos no es estar atascado. */
  vida?: () => number
  /** 09/12: ahora mismo no se puede bajar nada (sin red, app oculta): ese tiempo no cuenta como atasco. */
  enPausa?: () => boolean
}

/**
 * 09/12 (la barra parada al 95 % en el iPhone): una parte que no avanza NADA (ni su cuenta ni un byte de la red) durante
 * este tiempo se da por atascada. `descargarPartes` esperaba sin fin a una petición que se quedaba colgada y la única
 * salida era el botón manual. Más que cualquier espera normal (los lotes y los archivos grandes avisan cada trozo).
 */
export const PARON_DE_PARTE_MS = 30_000

/** 09/12: esperas (crecientes) entre los reintentos automáticos de lo que falló, antes de decidir si se entra sola. */
export const ESPERAS_DE_REINTENTO_MS: readonly number[] = [1000, 4000, 12000]

/**
 * 09/12: ¿se puede entrar al juego aunque algo siga sin bajar? Lo imprescindible para el primer nodo es la misión
 * guardada y la ruta del mapa (`esencialListo`: corredor y nodos); de la aplicación, casi todo lo obligatorio (`esencialListo`: falta ≤ 10 %, sin contar avatares). Sin espacio en el móvil
 * no: eso no se arregla solo y hay que decírselo a quien juega.
 * ponytail: umbral del 10 % de la app (en pwaShell); una lista de «lo del primer nodo» si el servidor llega a publicarla.
 */
export function puedeEntrarSola(estado: EstadoDeCarga): boolean {
  if (PARTES.some((id) => estado[id].sinEspacio)) return false
  const hecha = (id: ParteId) => estado[id].estado === 'al_dia' || estado[id].estado === 'listo'
  if (!hecha('mision')) return false
  if (!hecha('mapa') && !estado.mapa.esencialListo) return false
  return hecha('app') || Boolean(estado.app.esencialListo)
}

/**
 * Baja lo pendiente, parte por parte, y va contando el progreso de cada una.
 *
 * La aplicación y la misión van a la vez (son pequeñas); el mapa espera a que
 * termine la misión, porque si la ruta ha cambiado necesita los nodos nuevos
 * para saber qué teselas pedir. Sólo se baja lo que estaba pendiente: una parte
 * al día no se toca.
 *
 * Si `cancelado` se activa, se devuelve el estado tal y como esté sin esperar a
 * que terminen las descargas en vuelo: el jugador que pulsa «Entrar igualmente»
 * no puede quedarse esperando a un lote de teselas.
 */
export async function descargarPartes(
  partes: ParteDeCarga[],
  inicial: EstadoDeCarga,
  opciones: OpcionesDeDescarga = {}
): Promise<EstadoDeCarga> {
  const estado: EstadoDeCarga = {
    app: { ...inicial.app },
    mision: { ...inicial.mision },
    mapa: { ...inicial.mapa },
  }
  const cancelado = opciones.cancelado ?? (() => false)
  const avisar = () => opciones.alCambiar?.({ app: { ...estado.app }, mision: { ...estado.mision }, mapa: { ...estado.mapa } })
  const porId = new Map(partes.map((parte) => [parte.id, parte] as const))

  const bajar = async (id: ParteId): Promise<void> => {
    const parte = porId.get(id)
    if (!parte || estado[id].estado !== 'pendiente') return

    // Los números de la comprobación (lo que ya había) se mantienen: la barra
    // no vuelve a cero al empezar, sigue desde donde estaba.
    estado[id] = { ...estado[id], estado: 'descargando' }
    avisar()

    // Desde dónde se mide el ritmo: se reinicia al cambiar de fase (otro total).
    let inicio = { ms: Date.now(), hecho: estado[id].hecho, total: estado[id].total }
    // 09/12: el vigilante de atasco. `ultimoAvance` se mueve cuando cambia lo hecho, los bytes o el detalle.
    const paronMs = opciones.paronMs ?? PARON_DE_PARTE_MS
    let ultimoAvance = Date.now()
    let ultimaHuella = ''
    let abandonada = false
    let vigilante: ReturnType<typeof setInterval> | undefined

    try {
      const trabajo = parte.descargar((avance) => {
        if (abandonada) return
        const ahora = Date.now()
        const huella = `${avance.hecho}|${avance.total}|${avance.bytes ?? ''}|${avance.detalle}`
        if (huella !== ultimaHuella) {
          ultimaHuella = huella
          ultimoAvance = ahora
        }
        // 23/11: la parte no retrocede. Una fase sin número (`total: 0`) deja lo que había; un total que crece (las
        // caras del grupo tras la app) sigue desde la misma proporción, no desde una menor.
        const antes = estado[id].total > 0 ? estado[id].hecho / estado[id].total : 0
        const total = avance.total > 0 ? avance.total : estado[id].total
        const hecho =
          avance.total <= 0 ? estado[id].hecho : Math.max(avance.hecho, Math.min(avance.total, antes * avance.total))
        if (total !== inicio.total) inicio = { ms: ahora, hecho, total }
        estado[id] = {
          ...estado[id],
          estado: 'descargando',
          hecho,
          total,
          detalle: avance.detalle,
          bytes: avance.bytes ?? estado[id].bytes,
          // Una vez listo lo esencial, se queda listo aunque el aviso siguiente no lo repita.
          esencialListo: Boolean(avance.esencialListo || estado[id].esencialListo),
          restanteMs:
            avance.restanteMs !== undefined
              ? avance.restanteMs
              : tiempoRestanteMs({
                  inicioMs: inicio.ms,
                  hechoAlEmpezar: inicio.hecho,
                  ahoraMs: ahora,
                  hecho,
                  total,
                }),
          velocidadBps: avance.velocidadBps,
          lenta: avance.lenta === true,
        }
        avisar()
      }, () => abandonada)
      // Si se abandona, lo que llegue después de esta parte no cuenta (ni lanza sin que nadie lo recoja).
      trabajo.catch(() => undefined)
      const atasco = new Promise<null>((resolver) => {
        vigilante = setInterval(
          () => {
            if (opciones.enPausa?.()) {
              ultimoAvance = Date.now()
              return
            }
            const vivo = Math.max(ultimoAvance, opciones.vida?.() ?? 0)
            if (Date.now() - vivo >= paronMs) resolver(null)
          },
          Math.max(20, Math.min(1000, Math.floor(paronMs / 4)))
        )
      })
      const resultado = await Promise.race([trabajo, atasco])

      if (resultado === null) {
        abandonada = true
        estado[id] = {
          ...estado[id],
          estado: 'error',
          error: '',
          atascada: true,
          reintento: undefined,
          restanteMs: null,
          velocidadBps: undefined,
          lenta: false,
        }
        avisar()
        return
      }

      estado[id] = resultado.ok
        ? {
            ...estado[id],
            estado: 'listo',
            hecho: Math.max(estado[id].total, estado[id].hecho),
            total: estado[id].total,
            detalle: resultado.detalle ?? estado[id].detalle,
            error: undefined,
            sinEspacio: undefined,
            restanteMs: null,
            velocidadBps: undefined,
            lenta: false,
            atascada: undefined,
            reintento: undefined,
          }
        : {
            ...estado[id],
            reintento: undefined,
            estado: 'error',
            error: resultado.error || 'No se pudo completar',
            sinEspacio: resultado.sinEspacio || undefined,
            restanteMs: null,
            detalle: resultado.detalle ?? estado[id].detalle,
          }
    } catch (error) {
      estado[id] = { ...estado[id], estado: 'error', error: mensajeDeError(error), reintento: undefined }
    } finally {
      if (vigilante) clearInterval(vigilante)
    }
    avisar()
  }

  const trabajo = (async () => {
    await Promise.all([bajar('app'), (async () => { await bajar('mision'); await bajar('mapa') })()])
  })()

  // Espera al trabajo, o a que se cancele, lo que llegue antes.
  await Promise.race([
    trabajo,
    new Promise<void>((resolver) => {
      const cada = opciones.cadaMs ?? 150
      const id = setInterval(() => {
        if (cancelado()) {
          clearInterval(id)
          resolver()
        }
      }, cada)
      void trabajo.finally(() => {
        clearInterval(id)
        resolver()
      })
    }),
  ])

  return estado
}

/* ------------------------------------------------------------------ *
 * Textos de progreso que no dependen de la red
 * ------------------------------------------------------------------ */

/** Porcentaje 0-100 de una parte, o `null` si no se sabe cuánto queda. */
export function porcentajeDeParte(parte: ProgresoDeParte): number | null {
  if (parte.estado === 'al_dia' || parte.estado === 'listo') return 100
  // 23/11: una parte sin terminar nunca dice 100 (el mapa llegaba al 100 con las teselas y seguía con caminos y casas).
  if (parte.total > 0) return Math.max(0, Math.min(99, Math.round((parte.hecho / parte.total) * 100)))
  return null
}

/**
 * Lo que pesa cada parte en la barra única, en proporción a lo que BAJA. 23/11: medido en una primera carga (Slow 4G,
 * ruta de prueba): app ~10 MB (paquetes 1,2 + personajes 8,5), misión <1 MB, mapa ~40 MB. Eran 1/1/3: con la app y
 * la misión hechas la barra iba ya por el 40 % y el mapa, el 80 % de la espera, cabía en lo que quedaba.
 * ponytail: proporción fija; por bytes reales si el servidor llega a decir de antemano cuánto ocupa cada parte.
 */
const PESO_DE_PARTE: Record<ParteId, number> = { app: 4, mision: 1, mapa: 15 }

/**
 * Un solo porcentaje para toda la carga, el de la barra única de la pantalla.
 * 27/11 (organizador): lo que ya está guardado en el móvil CUENTA como hecho. Antes no contaba («no estira la barra») y, al
 * recargar a mitad de la descarga, la app y la misión ya al día salían de la cuenta: la barra bajaba del 30 al 16 %.
 * `null` mientras se comprueba (aún no se sabe qué hay que bajar). 100 sólo con todo terminado.
 */
export function porcentajeGeneral(estado: EstadoDeCarga): number | null {
  if (PARTES.some((id) => estado[id].estado === 'comprobando')) return null
  return porcentajeDePartes({
    app: porcentajeDeParte(estado.app) ?? 0,
    mision: porcentajeDeParte(estado.mision) ?? 0,
    mapa: porcentajeDeParte(estado.mapa) ?? 0,
  })
}

/**
 * 07/12: LA regla del porcentaje de descarga, una sola para la pantalla de carga del móvil y el panel de campo (antes el
 * panel enseñaba el MÍNIMO de las tres partes —31 %— cuando el móvil decía 95 %). Pesos de `PESO_DE_PARTE`; una parte sin
 * cifra (`null`) no cuenta; 100 sólo con todas las conocidas al 100.
 */
export function porcentajeDePartes(p: Record<ParteId, number | null | undefined>): number | null {
  let peso = 0
  let hecho = 0
  let todas = true
  for (const id of PARTES) {
    const v = p[id]
    if (typeof v !== 'number') continue
    peso += PESO_DE_PARTE[id]
    hecho += PESO_DE_PARTE[id] * v
    if (v < 100) todas = false
  }
  if (peso === 0) return null
  const pct = Math.round(hecho / peso)
  return todas ? pct : Math.min(99, pct)
}

/**
 * 27/11: lo que enseña la barra: nunca menos de lo ya enseñado (`maximo`), tampoco mientras se comprueba (sin cifra
 * nueva se queda donde iba en vez de volver a la barra sin número). Sin nada enseñado aún, `null` (barra sin número).
 */
export function porcentajeVisible(calculado: number | null, maximo: number): number | null {
  if (calculado === null) return maximo > 0 ? maximo : null
  return Math.max(maximo, calculado)
}

/**
 * 23/11: en la entrada, hasta aquí llega lo bajado; el resto de la barra es preparar el mapa (ver abajo). 15/12: 97 -> 90:
 * montar el mapa no informa de nada y con 2 puntos (97 -> 99 en 16 s) la cifra se quedaba quieta 13-35 s en 97 (medido en
 * despliegue_carga.py); con 9 puntos avanza uno cada ~2 s.
 */
export const TOPE_ANTES_DEL_MAPA = 90

/**
 * 23/11 (el organizador: «empieza, luego empieza desde el 100 % con el mapa, llega al 100 y sigue cargando»): el número de la
 * barra de la pantalla. En la entrada, tras bajarlo todo aún se prepara el mapa (la pantalla sigue encima, antes con la
 * barra llena y sin cifra): lo bajado llega hasta TOPE_ANTES_DEL_MAPA y el último tramo es ese; el 100, sólo con todo
 * bajado Y el mapa pintado (`mapaHecho`). En «Prepararse» el juego ya está: llega al 100 al bajarlo todo.
 */
export function porcentajeDeLaBarra(
  estado: EstadoDeCarga,
  args: { entrada: boolean; mapaHecho: boolean }
): number | null {
  const general = porcentajeGeneral(estado)
  if (general === null) return null
  if (args.mapaHecho && todoListo(estado)) return 100
  // 10/12: sin nada que bajar, el tramo «bajado» no existe: se empieza en 0 (antes: 97 de golpe, y luego parado).
  if (args.entrada && !args.mapaHecho && sinDescarga(estado)) return 0
  const tope = args.entrada && !args.mapaHecho ? TOPE_ANTES_DEL_MAPA : 100
  return Math.min(tope, Math.round((general * tope) / 100))
}

/** 11/12: hasta aquí sube sola la barra mientras se COMPRUEBA lo guardado (aún no se sabe qué hay que bajar). */
export const TOPE_DE_COMPROBAR = 10

/**
 * 11/12 («barra al 0, luego salta al 94»): comprobar lo guardado no tiene cifra propia y la barra iba sin número (la raya que
 * se desliza) hasta saltar de golpe al 92 al saberse que casi todo ya estaba. Ahora sale ya en 0 y sube despacio hacia
 * `TOPE_DE_COMPROBAR` (nunca lo alcanza: es un tiempo, no una medida); lo real, cuando llega, sigue desde ahí.
 */
export function avanceDeComprobar(transcurridoMs: number): number {
  return Math.round(TOPE_DE_COMPROBAR * (1 - Math.exp(-Math.max(0, transcurridoMs) / 4000)))
}

/** 07/12: lo que tarda, como mucho, en pintarse el mapa tras bajarlo (el tope de PlayerApp). La barra llega a 99 en ese tiempo. */
export const TOPE_DEL_MAPA_MS = 16000

/** 01/01: la misma curva para la barra (CSS) y la cifra: esta Bézier es justo `t * (2 - t)`. Frena al final en vez de clavarse en 99. */
export const CURVA_DEL_MAPA = 'cubic-bezier(.3333,.6667,.6667,1)'

/**
 * 07/12 («se quedó en 95 con Casi listo»): preparando el mapa tras la carga, la barra avanza sola desde donde iba hasta
 * 99 en `TOPE_DEL_MAPA_MS` (nunca por debajo de `base`, nunca 100: el 100 es el mapa pintado). Es un tiempo, no una medida,
 * pero el tiempo es lo único que de verdad acota esta espera.
 */
export function avanceDelMapa(base: number, transcurridoMs: number, tramoMs = TOPE_DEL_MAPA_MS): number {
  const t = Math.max(0, Math.min(1, transcurridoMs / tramoMs))
  return Math.max(base, Math.min(99, Math.round(base + (99 - base) * t * (2 - t))))
}

/**
 * 31/12: lo que se le da a ese tramo. Con todo guardado el mapa tarda bastante menos de 16 s y la pantalla se iba con la cifra por el 70: vale lo que
 * tardó la última vez en ESTE móvil (`apuntarApertura`: «comprobado/mapa/dentro» en segundos) y más de la mitad otra vez (a lo de siempre la barra va por el 86 %); sin apunte, 11 s. Tras una descarga
 * (`base` alta) queda poco tramo y vale el tope de siempre.
 */
export function tramoDelMapaMs(base: number, apunte: string | null | undefined): number {
  if (base >= 60) return TOPE_DEL_MAPA_MS
  const [comprobado, mapa] = (apunte ?? '').split('/').map(Number)
  const ultimo = (mapa - comprobado) * 1000
  return ultimo > 0 ? Math.min(TOPE_DEL_MAPA_MS, Math.max(3000, ultimo * 1.6)) : 11_000
}

/**
 * 07/12: ¿se está preparando el mapa bajo la pantalla de carga? Tras la carga (`continuar`: el juego ya está `ready` y el
 * velo espera al primer pintado) siempre, haya terminado todo o se haya entrado con «Entrar ya» a medias: antes, con algo
 * sin bajar, la pantalla decía «Casi listo…» quieta en 95 hasta el tope de 16 s.
 */
export function mapaEnPreparacion(a: { continuar: boolean; preparandoMapa: boolean; fallo: boolean }): boolean {
  return a.continuar && a.preparandoMapa && !a.fallo
}

/** 07/12: lo más deprisa que sube la cifra enseñada (puntos por segundo): un salto de 85 a 95 se ve subir, no aparece. */
export const VELOCIDAD_DE_LA_BARRA = 12

/**
 * 13/12 («75 → 97 en 0,1 s»): con el hilo ocupado montando el mapa el aviso de 100 ms llegaba a los 8 s y `pasoSuave` sumaba
 * 8 s de avance de golpe. Un paso nunca cuenta más de esto: si el hilo se para, la cifra se para; no salta al volver.
 */
export const TOPE_MS_POR_PASO = 200

/** La cifra enseñada, un paso más cerca de la real (nunca la pasa ni baja de ella si ya era mayor). */
export function pasoSuave(mostrada: number | null, real: number, ms: number, velocidad = VELOCIDAD_DE_LA_BARRA): number {
  if (mostrada === null || real <= mostrada) return real
  return Math.min(real, mostrada + (velocidad * ms) / 1000)
}

/**
 * 15/12 («va muy lenta hasta un porcentaje y luego sube de golpe»): el mapa se baja por tandas y entre una y otra la cifra
 * real se quedaba quieta 6-7 s (medido en despliegue_carga.py). Bajando, la enseñada sigue sola a `RITMO_ENTRE_TANDAS`
 * puntos por segundo hasta `ADELANTO_ENTRE_TANDAS` por delante de la real (si de verdad se para, se para ahí y late).
 * 8 (no 2): en frío un archivo grande tenía lo real quieto ~10 s y la cifra, a 2 por delante, se paraba en 37 % (banco, 932 px).
 * 0,2 (no 0,3): en frío lenta (~0,2 puntos/s reales) a 0,3 llegaba al tope de 8 a los ~80 s y desde ahí iba a saltos de lo
 * real, quieta 6-12 s. 0,2 es lo justo para cambiar de cifra cada 5 s.
 * ponytail: ritmo fijo; con cargas de más de ~8 min (menos de 0,17 puntos/s) vuelven las mesetas: entonces, por la velocidad
 * medida de las últimas tandas.
 */
export const RITMO_ENTRE_TANDAS = 0.2
export const ADELANTO_ENTRE_TANDAS = 8
/** 15/12: lo que tarda, como mucho, la cifra en alcanzar a lo real cuando va muy por detrás (y nunca más de 12/s si está cerca). */
export const ALCANZAR_MS = 700
/**
 * 15/12: ni alcanzando sube más que esto en un paso (100 ms), 35 puntos/s: más deprisa, el relleno (su transición de 0,4 s)
 * se quedaba 20-25 puntos por detrás de la cifra, y tras el hilo parado se leía 15 -> 32 de golpe.
 */
export const PASO_MAXIMO = 3.5

/** `pasoSuave` y, con `bajando`, el avance entre tandas (nunca baja de lo ya enseñado ni llega a `tope`). */
export function pasoConAvance(mostrada: number | null, real: number, ms: number, bajando: boolean, velocidad = VELOCIDAD_DE_LA_BARRA, tope = TOPE_ANTES_DEL_MAPA): number {
  if (mostrada === null) return real
  // Lo adelantado no se devuelve al acabar la tanda: la cifra nunca baja.
  // 15/12 (2.ª apertura, todo guardado: lo real en 97 a los 2 s y la cifra subiendo a 12/s, por 21 al montarse el mapa, que
  // para el hilo: luego 70 -> 100 de golpe): lejos de lo real, la cifra lo alcanza en `ALCANZAR_MS` (lo ya hecho, hecho está).
  if (real > mostrada) {
    const v = Math.max(velocidad, ((real - mostrada) * 1000) / ALCANZAR_MS)
    return Math.max(mostrada, Math.min(mostrada + PASO_MAXIMO, pasoSuave(mostrada, real, ms, v)))
  }
  if (!bajando) return Math.max(mostrada, pasoSuave(mostrada, real, ms, velocidad))
  const limite = Math.min(real + ADELANTO_ENTRE_TANDAS, tope - 0.01)
  return Math.max(mostrada, Math.min(limite, mostrada + (RITMO_ENTRE_TANDAS * ms) / 1000))
}

/**
 * 15/12 (2.ª apertura tras desplegar: la cifra quieta en 41 % 14-43 s y luego subiendo): al reabrir, la cifra sale del suelo
 * guardado y, mientras se comprueba lo que hay (sin cifra real), no se movía. Ahora sigue desde el suelo a `RITMO_ENTRE_TANDAS`
 * hasta `TRAMO_DE_COMPROBAR` puntos más (sin pasar de la mitad de lo que queda): es un tiempo, no una medida.
 */
export const TRAMO_DE_COMPROBAR = 20
export function avanceDesdeElSuelo(suelo: number, transcurridoMs: number): number {
  if (suelo <= 0) return 0
  const tramo = Math.min(TRAMO_DE_COMPROBAR, (TOPE_ANTES_DEL_MAPA - suelo) / 2)
  return Math.round(suelo + Math.min(tramo, (RITMO_ENTRE_TANDAS * Math.max(0, transcurridoMs)) / 1000))
}

/**
 * 15/12: si lo real llega POR DEBAJO de lo ya enseñado (el suelo de antes, lo avanzado comprobando), la barra no se queda
 * quieta hasta que lo real la alcance: lo que queda de lo real (`desde` → 100) se reparte en lo que queda de la barra
 * (`enseñado` → `tope`, el de la fase). Proporcional al trabajo real, sin meseta y sin salto, y los dos acaban a la vez.
 */
export function reescalar(real: number, ancla: { real: number; ensenado: number }, tope = 100): number {
  if (real <= ancla.real) return ancla.ensenado
  // Lo de la fase siguiente (el 100 con el mapa pintado) pasa tal cual.
  if (real > tope || ancla.real >= tope) return Math.max(real, ancla.ensenado)
  // 16/12: hacia el tope de la FASE (en la entrada, 90: lo medido nunca pasa de ahí hasta el mapa), no hacia 100: antes, al acabar
  // la descarga la barra quedaba en 92-96 y luego meseta. Con el suelo ya en el tope o más (recarga preparando el mapa) no hay
  // tramo: se reparte la mitad de lo que queda hasta 99 y la otra mitad es para el mapa (`avanceDelMapa`).
  const fin = ancla.ensenado < tope ? tope : (ancla.ensenado + 99) / 2
  return Math.round(ancla.ensenado + ((real - ancla.real) * (fin - ancla.ensenado)) / (tope - ancla.real))
}

/** 10/12: con el mapa ya pintado la barra termina deprisa (no hay nada que esperar): de 40 a 100 en ~1,5 s, no en 5. (13/12: 60 → 40, que no parezca un salto.) */
export const VELOCIDAD_AL_CERRAR = 40

/**
 * La parte que se está bajando ahora. 23/11: si van dos a la vez (la app y el mapa), la que más espera deja por delante
 * (peso × lo que le falta): antes, la primera, y la pantalla decía «Preparando la app y los personajes…» durante los
 * siete minutos en que lo que de verdad bajaba era el mapa.
 */
export function parteEnCurso(estado: EstadoDeCarga): ParteId | null {
  let mejor: ParteId | null = null
  let falta = -1
  for (const id of PARTES) {
    if (estado[id].estado !== 'descargando') continue
    const queda = PESO_DE_PARTE[id] * (100 - (porcentajeDeParte(estado[id]) ?? 0))
    if (queda > falta) {
      mejor = id
      falta = queda
    }
  }
  return mejor
}

/**
 * Cuánto queda, al ritmo de lo que va de esta descarga. `null` mientras no hay
 * con qué estimar: los primeros segundos y el primer 3 % mienten mucho (el
 * primer lote tarda más, la red arranca) y un «quedan 40 min» que a los dos
 * segundos es «1 min» asusta más que no decir nada.
 */
export function tiempoRestanteMs(args: {
  inicioMs: number
  hechoAlEmpezar: number
  ahoraMs: number
  hecho: number
  total: number
}): number | null {
  const { inicioMs, hechoAlEmpezar, ahoraMs, hecho, total } = args
  const transcurrido = ahoraMs - inicioMs
  const avanzado = hecho - hechoAlEmpezar
  if (total <= 0 || hecho >= total) return null
  if (transcurrido < 3000 || avanzado <= 0 || avanzado / total < 0.03) return null
  return ((total - hecho) * transcurrido) / avanzado
}

/**
 * Lo que se le dice al jugador bajo la barra: qué se prepara, en palabras.
 *
 * «Mapa · ≈ 30 s» era una cuenta atrás seca y con jerga («queda feo cómo
 * queda»). Ahora la pantalla dice qué está pasando («Bajando el mapa de la
 * ruta…») y, al final, «Casi listo…»; el texto de cada clave vive en la
 * pantalla, en los tres idiomas.
 */
export type FaseDeCarga = 'comprobando' | ParteId | 'casi' | 'listo'

/** A partir de aquí la barra ya no dice qué baja, sino que falta poco. */
const CASI_LISTO_PCT = 90

export function faseDeCarga(
  estado: EstadoDeCarga,
  /** El de la barra, que nunca retrocede: si no, «Casi listo…» iba y volvía. */
  pct: number | null = porcentajeGeneral(estado)
): FaseDeCarga {
  if (todoListo(estado)) return 'listo'
  if (pct === null) return 'comprobando'
  const enCurso = parteEnCurso(estado)
  // 27/11: al recargar, la barra ya trae cifra (el suelo guardado) mientras se mira lo guardado: era «Casi listo…».
  if (!enCurso && PARTES.some((id) => estado[id].estado === 'comprobando')) return 'comprobando'
  if (pct >= CASI_LISTO_PCT || !enCurso) return 'casi'
  return enCurso
}

/**
 * La carga terminó (el juego ya está listo): lo que no falló queda listo. La
 * pantalla que sigue con los permisos lo enseña así, al 100 % y «Todo listo»,
 * aunque la última foto del progreso fuera de una fase intermedia del mapa.
 */
export function darPorTerminada(estado: EstadoDeCarga): EstadoDeCarga {
  const salida = { ...estado }
  for (const id of PARTES) {
    if (salida[id].estado !== 'error' && salida[id].estado !== 'al_dia') {
      salida[id] = { ...salida[id], estado: 'listo', restanteMs: null }
    }
  }
  return salida
}

/**
 * Los minutos que quedan, sólo si la espera es larga; `null` si no merece la
 * pena decirlo (menos de ~45 s, o aún sin estimación). Se dice «unos 3
 * minutos», nunca «≈ 40 s»: con segundos la cifra baila y parece un reloj.
 */
export function minutosQueQuedan(ms: number | null | undefined): number | null {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 45_000) return null
  const minutos = Math.max(1, Math.round(ms / 60_000))
  // 01/01: con mala cobertura la cuenta bailaba (7, 11, 21, 30, 16…): a partir de 8, de cinco en cinco.
  return minutos < 8 ? minutos : Math.round(minutos / 5) * 5
}

/* ------------------------------------------------------------------ *
 * La lista final de «Prepararse»
 * ------------------------------------------------------------------ */

export type ClaveDeLista = 'app' | 'mision' | 'mapa' | 'permisos' | 'espacio'

export interface ElementoDeLista {
  id: ClaveDeLista
  /** `true` hecho, `false` falló, `null` aún sin resolver. */
  ok: boolean | null
}

/**
 * App ✓ Misión ✓ Mapa ✓ Permisos ✓ Espacio ✓
 *
 * Es lo último que se le enseña a quien se prepara: un sí o un no por cosa, sin
 * tener que leer nada más. Sólo es todo ✓ si de verdad lo está: una parte que
 * falló es ✗ y lo que aún no se ha pedido (un permiso, el espacio) queda sin marcar.
 */
export function listaFinalDePreparacion(args: {
  partes: EstadoDeCarga | null
  permisos: { gps: boolean; camara: boolean; movimiento: boolean; microfono: boolean }
  espacio: 'ok' | 'aviso' | 'pendiente'
}): ElementoDeLista[] {
  const deParte = (id: ParteId): boolean | null => {
    const estado = args.partes?.[id].estado
    if (estado === 'al_dia' || estado === 'listo') return true
    if (estado === 'error') return false
    return null
  }

  const todosLosPermisos =
    args.permisos.gps && args.permisos.camara && args.permisos.movimiento && args.permisos.microfono

  return [
    { id: 'app', ok: deParte('app') },
    { id: 'mision', ok: deParte('mision') },
    { id: 'mapa', ok: deParte('mapa') },
    { id: 'permisos', ok: todosLosPermisos ? true : null },
    { id: 'espacio', ok: args.espacio === 'ok' ? true : args.espacio === 'aviso' ? false : null },
  ]
}

/**
 * ¿Algún nodo de la ruta escucha el micrófono? Sólo el reto de audio. Con la
 * ruta sin él, «Prepararse» lo dice a las claras («no hace falta en esta ruta»)
 * en vez de pedir un permiso que no se va a usar.
 */
export function rutaUsaMicrofono(stages: unknown): boolean {
  if (!Array.isArray(stages)) return true
  return stages.some((nodo) => {
    const n = (nodo ?? {}) as Record<string, unknown>
    return [n.type, n.family, n.game_id, n.kind].some((v) => String(v ?? '').toLowerCase().includes('audio'))
  })
}

export function listaCompleta(lista: ElementoDeLista[]): boolean {
  return lista.every((elemento) => elemento.ok === true)
}
