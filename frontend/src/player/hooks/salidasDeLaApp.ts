import { fueDentroDeUnaPeticionDePermisoPropia } from '../utils/permissionPromptGuard'

/**
 * Núcleo del anti-trampas de «salir de la app en medio de un reto».
 *
 * Sin React ni DOM al cargarse: se puede ejecutar en Node
 * (`tests/js/logica_jugador.cjs`) y razonar sobre él entero. `useAntiTrampas`
 * (la salida a la app) y `useRegenerarAoOcultar` (el patrón que se rehace)
 * comparten estas reglas, que es lo importante: si cada uno decidiera por su
 * cuenta qué es «irse», el móvil que se apaga solo castigaría por un lado y no
 * por el otro.
 *
 * Qué cuenta como una salida, y qué no:
 *
 *  1. **Que el jugador tocara la pantalla hace poco, SALVO con la pantalla retenida.** Un móvil que se
 *     autobloquea a los 30 s sin que nadie lo toque deja la página oculta igual
 *     que el selector de apps, pero no es hacer trampa: el jugador estaba
 *     mirando, o inclinando el móvil en el laberinto, o pensando. Lo que sí
 *     hace falta para irse a propósito (deslizar hacia arriba, el botón de
 *     multitarea, cambiar de app) es tocar el móvil. Si la última interacción
 *     con la página es más vieja que `VENTANA_INTERACCION_MS`, la salida no
 *     cuenta.
 *
 *     26/10 (antitrampas V2): la hoja del reto pide el Wake Lock mientras está abierta (y sólo ella: andando por el
 *     mapa la pantalla se apaga sola, para ahorrar batería). Con la pantalla RETENIDA no puede haber autobloqueo,
 *     así que cualquier salida durante el reto es intencionada y cuenta SIN exigir un toque reciente; antes quien se
 *     quedaba 10 s sin tocar y luego se iba no contaba (y pensar un puzle lleva más de 10 s). Apagar la pantalla con
 *     el botón en mitad de un reto SÍ cuenta como salida (reinicia el reto y +30 s): desde una web no se distingue de
 *     cambiar de app, y es aceptable porque un reto dura entre medio minuto y dos y el reloj corre igual.
 *     Sin Wake Lock (navegador sin soporte, petición rechazada, o el iPhone instalado, donde iOS 16.4-18.3 acepta la
 *     petición y apaga la pantalla igual) vale la regla antigua: el toque de los últimos `VENTANA_INTERACCION_MS`.
 *     Hueco que sigue ahí: la captura con los botones del móvil no saca de la app y no se puede detectar.
 *
 *  2. **Que no sea la propia app pidiendo un permiso** (cámara, movimiento,
 *     micrófono, GPS): ver `permissionPromptGuard.ts`.
 *
 *  3. **Que haya un reto en pantalla.** En la pantalla de reglas, en la de
 *     «has ganado» o en la de «has fallado» no hay nada que memorizar fuera.
 *
 *  4. **Que dure al menos `SALIDA_MINIMA_MS`.** Bajar la persiana de
 *     notificaciones, un vistazo a la hora o una llamada corta no penalizan.
 *
 *  14/11 (decisión del organizador): el umbral pasa de 1,5 a 6 s, y la PRIMERA salida de un nodo no se manda al servidor
 *  como sospecha (sigue costando +30 s y rehaciendo el reto); la sospecha sale desde la segunda (ver
 *  `InteractionSheet.tsx`). Buscar una respuesta fuera lleva más de 6 s; una llamada que salta o un aviso a
 *  pantalla completa, no tanto, y no son trampa. Una salida larga o repetida sigue castigando igual.
 */

/** Lo que cuesta cada salida, en milisegundos. */
export const PENALIZACION_POR_SALIDA_MS = 30_000

/**
 * Salidas de un mismo nodo que NO se mandan al servidor como sospecha de trampa (14/11, decisión del organizador): la primera
 * cuesta lo mismo (+30 s y reto nuevo) pero puede ser una llamada o un aviso; desde la segunda, sí.
 */
export const SALIDAS_SIN_SOSPECHA = 1

/** ¿La salida número `indice` (0 = la primera de este nodo) se manda al servidor como sospecha? */
export function debeReportarSospecha(indice: number): boolean {
  return indice >= SALIDAS_SIN_SOSPECHA
}

/**
 * Salidas más cortas que esto no cuentan.
 *
 * Bajar la persiana de notificaciones, que el móvil apague la pantalla un
 * segundo, un cambio de aplicación fallido, una llamada que salta y se
 * rechaza o un aviso a pantalla completa dejan la página oculta unos
 * segundos. Buscar una respuesta fuera lleva más. También es el filtro que
 * absorbe una notificación que aparece y desaparece sola sin que el jugador
 * llegue a tocarla: en la mayoría de móviles ni siquiera dispara `blur`,
 * pero si lo hace, dura menos que esto.
 *
 * Mismo umbral para iOS: deslizar el Centro de Control o la bandeja de
 * notificaciones desde el borde superior quita el foco a la página
 * (`blur` SIN `hidden`, motivo `selector_apps`) igual que la vista de
 * tareas de Android, pero un vistazo típico dura mucho menos de 6 s. No se
 * manda al servidor como sospecha NI como nota: por debajo de este umbral se
 * descarta entera, a propósito, para no generar ruido por cada vistazo a la
 * hora.
 *
 * 14/11: de 1,5 a 6 s (decisión del organizador). `useRegenerarAoOcultar` usa el mismo valor para decidir si rehace el patrón.
 */
export const SALIDA_MINIMA_MS = 6_000
/** Una recarga de la página que vuelve en menos de esto no cuenta como salida (ver `salidaPendienteQueCuenta`). */
export const RECARGA_RAPIDA_MS = 25_000

/** Si esta página se abrió recargándola (no entrando de nuevo en la app), el instante en que empezó a cargar; si no, null. */
export function inicioDeLaRecarga(): number | null {
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    return nav?.type === 'reload' ? performance.timeOrigin : null
  } catch {
    return null
  }
}

/**
 * Cuánto tiempo, hacia atrás, vale «el jugador tocó la pantalla hace poco».
 *
 * Por debajo del autobloqueo más corto que traen los móviles (15 s en
 * Android, 30 s en iOS): si el móvil se apaga solo, la última pulsación es más
 * vieja que esto y la salida no cuenta.
 */
export const VENTANA_INTERACCION_MS = 10_000

/** Por qué se clasificó cada salida. */
export type MotivoSalida = 'salio_app' | 'selector_apps'

export type EventoSalida = {
  motivo: MotivoSalida
  at: number
}

export type Reloj = () => number

/* ------------------------------------------------------------------ */
/* Interacción reciente                                                 */
/* ------------------------------------------------------------------ */

export type RegistroDeInteraccion = {
  marcar: () => void
  ultima: () => number
  reciente: (ventanaMs?: number) => boolean
}

export function crearRegistroDeInteraccion(ahora: Reloj = Date.now): RegistroDeInteraccion {
  let ultima = ahora()

  return {
    marcar() {
      ultima = ahora()
    },
    ultima() {
      return ultima
    },
    reciente(ventanaMs = VENTANA_INTERACCION_MS) {
      return ahora() - ultima < ventanaMs
    },
  }
}

/**
 * Lo que cuenta como «tocar el móvil».
 *
 * A propósito NO están `deviceorientation` ni `devicemotion`: inclinar el móvil
 * en el laberinto no evita el autobloqueo, así que no puede servir de prueba de
 * que el jugador estaba ahí en el sentido que interesa aquí. Sí se cuenta el
 * arrastre (`touchmove`), para que una pieza que se arrastra despacio no deje
 * la última pulsación diez segundos atrás.
 */
const EVENTOS_DE_INTERACCION = [
  'pointerdown',
  'pointerup',
  'touchstart',
  'touchmove',
  'touchend',
  'keydown',
  'click',
] as const

type ObjetivoDeEventos = {
  addEventListener(tipo: string, oyente: () => void, opciones?: unknown): void
  removeEventListener(tipo: string, oyente: () => void, opciones?: unknown): void
}

/** Un único registro para toda la app: lo escriben los eventos, lo leen los hooks. */
const registroGlobal = crearRegistroDeInteraccion()
let usosDeLaVigilancia = 0
let dejarDeEscuchar: (() => void) | null = null

/**
 * Empieza a anotar cuándo toca el jugador la pantalla. Devuelve la función que
 * lo suelta: se cuenta cuántos lo piden, y los oyentes se quitan con el último.
 *
 * La primera vez marca una interacción «ahora»: quien empieza a vigilar lo hace
 * porque el jugador acaba de pulsar algo (Iniciar, abrir el nodo).
 */
export function vigilarInteraccion(
  objetivo: ObjetivoDeEventos = window as unknown as ObjetivoDeEventos
): () => void {
  if (usosDeLaVigilancia === 0) {
    registroGlobal.marcar()
    const anotar = () => registroGlobal.marcar()
    for (const tipo of EVENTOS_DE_INTERACCION) {
      objetivo.addEventListener(tipo, anotar, { capture: true, passive: true })
    }
    dejarDeEscuchar = () => {
      for (const tipo of EVENTOS_DE_INTERACCION) {
        objetivo.removeEventListener(tipo, anotar, { capture: true })
      }
    }
  }

  usosDeLaVigilancia += 1
  let soltado = false

  return () => {
    if (soltado) return
    soltado = true
    usosDeLaVigilancia -= 1
    if (usosDeLaVigilancia <= 0) {
      usosDeLaVigilancia = 0
      dejarDeEscuchar?.()
      dejarDeEscuchar = null
    }
  }
}

export function hayInteraccionReciente(ventanaMs?: number): boolean {
  return registroGlobal.reciente(ventanaMs)
}

let pantallaRetenida: () => boolean = () => false

/** `useWakeLock` dice cómo saber si la pantalla estaba retenida de verdad (este módulo no importa nada de React). */
export function usarPantallaRetenida(f: () => boolean): void {
  pantallaRetenida = f
}

/** ¿Esta salida cuenta? Con la pantalla retenida siempre; si no, sólo si el jugador tocó hace poco. */
export function salidaCuenta(ventanaMs?: number): boolean {
  return pantallaRetenida() || hayInteraccionReciente(ventanaMs)
}

/**
 * ¿Esta pérdida de visibilidad es un jugador que se va, y no el móvil que se
 * apaga o la app pidiendo un permiso? La regla compartida por
 * `useAntiTrampas` y `useRegenerarAoOcultar`.
 */
export function esSalidaDeliberada(
  permisoPropio: () => boolean = fueDentroDeUnaPeticionDePermisoPropia,
  interaccionReciente: () => boolean = () => salidaCuenta()
): boolean {
  return !permisoPropio() && interaccionReciente()
}

/* ------------------------------------------------------------------ */
/* Máquina de estados de una salida                                     */
/* ------------------------------------------------------------------ */

export type DependenciasDelVigilante = {
  ahora: Reloj
  /** La app está pidiendo un permiso ahora mismo (ver permissionPromptGuard). */
  permisoPropio: () => boolean
  /** El jugador tocó la pantalla dentro de `VENTANA_INTERACCION_MS`. */
  interaccionReciente: () => boolean
  /** No hay reto en pantalla: reglas, «ganaste» o «fallaste». No se cuenta. */
  sinReto: () => boolean
}

export type VigilanteDeSalidas = {
  /** La página deja de verse (`hidden`, `pagehide`) o pierde el foco (`blur`). */
  empezar: (motivo: MotivoSalida) => void
  /** La página vuelve. Devuelve la salida si hay que contarla. */
  terminar: () => EventoSalida | null
  /** Tira la salida en curso, sin contarla. */
  descartar: () => void
  enCurso: () => boolean
  /** La salida en curso si va a contar (para guardarla por si la app se cierra del todo antes de volver). */
  pendiente: () => SalidaPendiente | null
}

export type SalidaPendiente = { desde: number; motivo: MotivoSalida }

/**
 * 6/12 (el organizador): cerrar la app del todo en mitad de un reto no volvía a abrir la hoja con la salida: sin
 * `visibilitychange` de vuelta no había nada que contar y salía gratis. La salida en curso se guarda al irse; al volver
 * a abrir el reto de ese nodo se cobra si duró `SALIDA_MINIMA_MS` o más, como cualquier otra.
 */
export function salidaPendienteQueCuenta(
  p: SalidaPendiente | null | undefined,
  ahora: number,
  /** Si la página se abrió con una recarga (refrescar, actualizar la versión), cuándo empezó a cargar. */
  inicioDeLaRecarga: number | null = null
): EventoSalida | null {
  if (!p || !Number.isFinite(p.desde) || ahora - p.desde < SALIDA_MINIMA_MS) return null
  // 10/12: recargar la página dispara `pagehide` como irse, y con un móvil lento el arranque pasa de 6 s: se cobraba
  // +30 s y se reiniciaba el reto por recargar. Una recarga que vuelve enseguida no es salir a buscar la respuesta.
  // Se mide hasta que la página empezó a cargar, no hasta ahora: el jugador puede tardar en volver a abrir el reto.
  if (inicioDeLaRecarga !== null && inicioDeLaRecarga - p.desde < RECARGA_RAPIDA_MS) return null
  return { motivo: p.motivo === 'selector_apps' ? 'selector_apps' : 'salio_app', at: ahora }
}

export function crearVigilanteDeSalidas(dep: DependenciasDelVigilante): VigilanteDeSalidas {
  let enCurso: { desde: number; motivo: MotivoSalida; cuenta: boolean } | null = null

  return {
    /**
     * Si ya hay una salida en curso, la primera señal manda: `visibilitychange`
     * y `blur` pueden disparar los dos para la misma salida, sobre todo en iOS.
     *
     * Todo se decide AL SALIR y no al volver: al volver, la última pulsación ya
     * no es la de antes de irse.
     */
    empezar(motivo) {
      if (enCurso) return
      if (dep.permisoPropio()) return
      if (dep.sinReto()) return
      enCurso = { desde: dep.ahora(), motivo, cuenta: dep.interaccionReciente() }
    },

    terminar() {
      const estado = enCurso
      enCurso = null
      if (!estado || !estado.cuenta) return null

      const ahora = dep.ahora()
      if (ahora - estado.desde < SALIDA_MINIMA_MS) return null

      return { motivo: estado.motivo, at: ahora }
    },

    descartar() {
      enCurso = null
    },

    enCurso() {
      return enCurso !== null
    },

    pendiente() {
      return enCurso && enCurso.cuenta ? { desde: enCurso.desde, motivo: enCurso.motivo } : null
    },
  }
}
