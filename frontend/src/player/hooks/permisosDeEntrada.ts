/**
 * Las reglas de los permisos en la entrada, sin React ni navegador (para probarlas con casos sintéticos).
 *
 * 08/12 (iPhone de Óscar, 6.12.35-38): la barra de carga se quedaba fija al 100 % y «los permisos se pedían, desaparecían y
 * volvían a pedirse». Causas, medidas en un navegador de verdad (sim/playwright-bench/harness/entrada):
 *  1. El velo de la carga NO se retiraba mientras faltara un permiso (ubicación sin contestar o denegada, cámara,
 *     movimiento): con uno solo sin dar, la pantalla quedaba parada al 100 % hasta pulsar «Seguir sin eso».
 *  2. La ubicación se volvía a pedir SOLA (al volver a la app, cada 90 s, tras un error) aunque el permiso estuviera sin
 *     contestar o denegado: en iOS cada `getCurrentPosition` así es otro aviso del sistema, sin tocar nada.
 *  3. La portada pedía la ubicación al pulsar tu nombre (aviso del sistema sobre la portada) y la carga la volvía a pedir.
 *  4. La tarjeta salía en la carga, desaparecía al retirarse el velo y volvía a salir dentro del juego con lo que faltase.
 *  5. Dos filas de la tarjeta se podían pulsar a la vez: dos avisos del sistema encolados.
 */

/** Lo que se sabe del permiso de ubicación (la Permissions API: granted / prompt / denied). */
export type PermisoGps = 'desconocido' | 'concedido' | 'pendiente' | 'denegado'

export function estadoDelPermisoGps(estado: string | null | undefined): PermisoGps {
  if (estado === 'granted') return 'concedido'
  if (estado === 'denied') return 'denegado'
  if (estado === 'prompt') return 'pendiente'
  return 'desconocido'
}

/**
 * ¿Se puede pedir la posición SIN que el jugador haya tocado nada (volver a la app, ciclo de 90 s, reintento)?
 * Sólo si el permiso no está sin contestar ni denegado: ahí cada petición sería otro aviso del sistema. Un toque del
 * jugador (`silent` = false) siempre puede pedirla.
 */
export function puedePedirLaPosicion(permiso: PermisoGps, silenciosa: boolean): boolean {
  return !silenciosa || (permiso !== 'pendiente' && permiso !== 'denegado')
}

/** Lo máximo que el velo espera al primer fix del GPS con el mapa pintado (sólo si el permiso está dado). */
export const TOPE_ESPERA_GPS_MS = 8000
/** Con fix o sin GPS que esperar, lo que tarda la cámara en acabar de encuadrar. */
export const ESPERA_ENCUADRE_MS = 1200

/**
 * ¿Ya se puede dar por bueno el encuadre de la cámara? Sólo se espera al GPS si está buscando CON permiso: sin él
 * (sin contestar o denegado) no va a llegar ningún fix y esperarlo eran 8 s de barra parada.
 */
export function gpsAlDiaTrasMs(ms: number, buscando: boolean, permiso: PermisoGps): boolean {
  if (ms >= TOPE_ESPERA_GPS_MS) return true
  return ms >= ESPERA_ENCUADRE_MS && !(buscando && permiso === 'concedido')
}

/**
 * 13/12 (iPhone: «entra de golpe saltándose los permisos»): ¿queda algo POR PEDIR en la tarjeta de la carga? Lo sin contestar:
 * cámara o movimiento sin pedir (o con el aviso del sistema abierto) y la ubicación en «prompt». Lo ya concedido o denegado
 * (`ok`, `error`, `concedido`, `denegado`) no cuenta: respetar la respuesta del jugador, no insistir.
 */
export function quedanPermisosPorPedir(e: {
  camara: string
  movimiento: string
  gps: PermisoGps
}): boolean {
  const sinContestar = (estado: string) => estado === 'idle' || estado === 'pidiendo'
  return sinContestar(e.camara) || sinContestar(e.movimiento) || e.gps === 'pendiente'
}

/**
 * ¿Puede empezar a retirarse el velo de la carga? Sólo el mapa pintado y el encuadre (cada uno con su tope) y, desde el
 * 13/12, que la tarjeta de permisos que está a la vista (`tarjetaRetiene`: salió en la carga, sigue sin cerrar y queda algo
 * por pedir) se resuelva o se cierre con «Seguir sin eso». El 08/12 el velo esperaba a CUALQUIER permiso, también al ya
 * denegado, y se quedaba parado en el 100 %; ahora sólo espera a lo que el jugador aún no ha contestado, y siempre con la
 * tarjeta y su salida a la vista (nunca retiene sin tarjeta).
 */
export function veloPuedeRetirarse(e: {
  ready: boolean
  eleccionBloquea: boolean
  mapaListo: boolean
  gpsAlDia: boolean
  tarjetaRetiene?: boolean
}): boolean {
  if (e.eleccionBloquea) return false
  if (e.ready && e.tarjetaRetiene) return false
  return !e.ready || (e.mapaListo && e.gpsAlDia)
}

/**
 * La tarjeta «Antes de salir» DENTRO del juego (la que sale tras el velo). Una sola vez: si el jugador ya contestó algo
 * en la pantalla de carga no vuelve (era «dio uno, desaparecieron y volvieron a pedirse»); lo que se quedó sin dar se pide
 * al usarlo (el escáner pide la cámara, la brújula el movimiento) o desde Herramientas. Si no tocó nada (carga corta, o
 * entrada sin pantalla de carga), sale aquí una vez.
 */
export function tarjetaEnElJuego(e: {
  velo: boolean
  prologo: boolean
  prepCerrada: boolean
  finished: boolean
  pendientes: boolean
  yaPreguntado: boolean
  /** 12/12: un reto, la cámara de campo o un envío abiertos (tras recargar a mitad de un minijuego): la tarjeta no los tapa. */
  retoAbierto?: boolean
}): boolean {
  return !e.velo && !e.prologo && !e.prepCerrada && !e.finished && e.pendientes && !e.yaPreguntado && !e.retoAbierto
}

/**
 * Un solo aviso del sistema a la vez: mientras uno espera respuesta, el resto de filas no se pueden pulsar (en iOS
 * dos `requestPermission`/`getUserMedia` seguidos se encolan y el segundo pierde el toque que lo permitía).
 */
export function puedePedirOtroPermiso(enCurso: boolean): boolean {
  return !enCurso
}
