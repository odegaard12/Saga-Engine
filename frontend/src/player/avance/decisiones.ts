import type { PlayerGamePayload, PlayerStage } from '../../types/player'
import { configDelNodo } from '../configDelNodo'
import { getLocale, type Locale } from '../../i18n'
import { textosDePantallasDe } from '../components/textosDePantallas'

const avisos = (locale: Locale) => textosDePantallasDe(locale).avance

/**
 * Las decisiones de "¿cuenta este nodo?", sin nada alrededor.
 *
 * Vivían dentro de `handleSubmitCode`, 341 líneas en mitad de `PlayerApp.tsx`,
 * mezcladas con los avisos, el reloj, la mochila y dos ciclos de red. Es la
 * función que decide si un jugador avanza o se queda parado en el monte, y no
 * tenía una sola prueba porque no había por dónde cogerla.
 *
 * Aquí sólo hay cuentas y textos: ni red, ni React, ni almacén. Lo que decide
 * a quién se le da por bueno un nodo, separado de lo que lo ejecuta.
 */

function comoObjeto(valor: unknown): Record<string, unknown> {
  return valor && typeof valor === 'object' && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {}
}

/**
 * Lo que suma al marcador superar un nodo.
 *
 * Se pinta en el móvil antes de preguntarle nada al servidor. El servidor ya lo
 * tiene anotado cuando contesta, pero volver a preguntárselo es un viaje más y
 * sin cobertura no vuelve: lo que no puede salir en pantalla es 00:00.
 *
 * Nunca resta. Un tiempo negativo —un reloj que se fue hacia atrás al cambiar
 * la hora del móvil, una penalización mal puesta— bajaría el total del jugador.
 */
export function tiempoQueSuma(timeSpentMs?: number, penaltyMs?: number): number {
  return Math.max(0, Math.round(timeSpentMs || 0)) + Math.max(0, Math.round(penaltyMs || 0))
}

/** El total que ya llevaba el jugador, tal y como lo dejó el servidor. */
export function totalPrevio(payload: PlayerGamePayload | null | undefined): number {
  return Number(
    (payload?.live_status as { total_time_ms?: unknown } | undefined)?.total_time_ms || 0
  )
}

export type ObjetoDelNodo = {
  itemId: string
  label: string
  icon: string
  quantity: number
  /** «Mensaje al recoger» ('' si no hay). */
  message: string
}

/**
 * Qué entrega un nodo coleccionable, y cuántas unidades.
 *
 * Algunos dan más de una (las dos gemas del amuleto). El tope de 99 no es
 * decoración: la cantidad sale del editor y un dedo de más escribiendo pone
 * 1 000 gemas en la mochila de alguien.
 *
 * Ojo con de dónde se lee: aquí se mira el nodo y su `config`, que es lo que
 * hacía `handleSubmitCode`. Lo correcto sería `configDelNodo`, que da prioridad
 * a `minigame.config` — cambiarlo es un arreglo aparte, con su medida sobre la
 * misión real, no un efecto secundario de mover código de sitio.
 */
export function objetoDelNodo(stage: PlayerStage): ObjetoDelNodo {
  const raw = stage as unknown as Record<string, unknown>
  const config = comoObjeto(raw.config)

  const rawQuantity = raw.physical_item_quantity ?? config.physical_item_quantity ?? 1

  return {
    itemId: String(raw.physical_item_id || `item_${stage.id}`),
    label: String(raw.physical_item_label || stage.title || 'Objeto Coleccionable'),
    icon: String(raw.physical_icon || config.physical_icon || raw.icon || '⭐'),
    quantity: Math.max(1, Math.min(99, Number(rawQuantity) || 1)),
    // «Mensaje al recoger» del panel. El servidor sólo lo manda si lo escribió el organizador.
    message: String(raw.content || '').trim(),
  }
}

export type PremioDelNodo = {
  itemId: string
  label: string
  quantity: number
  /** Lo que escribió el organizador para el momento de recibirlo ('' si nada). */
  message: string
  /** Clave de la entrega: la misma que usa el servidor (`reward:<nodo>`). */
  grantId: string
}

/** Clave de la entrega de un coleccionable: una por nodo y jugador. */
export function claveDeColeccionable(stage: PlayerStage): string {
  return `collect:${String(stage.id ?? '')}`
}

/**
 * El objeto de regalo de un minijuego, o null.
 *
 * El editor deja poner un premio a cualquier minijuego y la comprobación de la
 * ruta lo da por entregado, pero no lo entregaba nadie: un nodo posterior que
 * lo pidiera dejaba la ruta imposible. Lo normal es que llegue ya armado en
 * `stage.reward` (el servidor lo lee del nodo crudo); si no, se lee de la
 * config. Un coleccionable no tiene premio aparte: su objeto es el que ya
 * entrega al recogerlo, y contarlo otra vez le daría dos.
 */
export function premioDelNodo(stage: PlayerStage | null | undefined): PremioDelNodo | null {
  if (!stage) return null
  const raw = stage as unknown as Record<string, unknown>
  const config = configDelNodo(stage)
  const armado = comoObjeto(raw.reward)

  const itemId = String(armado.item_id || config.reward_item_id || '').trim()
  if (!itemId) return null

  const fisico = String(raw.physical_item_id || config.physical_item_id || '').trim()
  const juego = String(config.game_id || '').toLowerCase()
  const clase = String(raw.physical_node_kind || raw.physical_item_kind || '').toLowerCase()
  if (
    raw.is_map_collectible === true ||
    config.is_map_collectible === true ||
    juego === 'qr_collectible' ||
    (fisico && fisico === itemId) ||
    (clase === 'collectible' && fisico)
  ) {
    return null
  }

  const cantidad = Number(armado.quantity ?? config.reward_item_quantity ?? 1)
  return {
    itemId,
    label: String(armado.label || config.reward_item_label || itemId),
    quantity: Math.max(1, Math.min(99, Math.round(Number.isFinite(cantidad) ? cantidad : 1) || 1)),
    // Con el premio armado manda el servidor: ya ha quitado el texto que ponía la app sola («¡Has recibido un objeto!»).
    message: String((armado.item_id ? armado.message : config.reward_message) || '').trim(),
    grantId: `reward:${String(stage.id ?? '')}`,
  }
}

/**
 * El objeto de una pegatina (coleccionable, pista o extra) al superar su nodo: el del NODO (`physical_item_id`).
 *
 * 25/11 (ensayo general): el escáner metía en la mochila un objeto con el id sacado del TEXTO leído. El editor imprime
 * un código corto al azar (shared/qrPayload.ts), no `SAGA1:ITEM:<id>`, así que la «Llave» acababa en la mochila como
 * `k7q2...` y el nodo-puerta que pedía `llave` decía «Falta un objeto» para siempre: los ocho jugadores del ensayo se
 * quedaron atascados ahí. Con el código de respaldo ni siquiera entraba nada. Ahora el objeto es el del nodo, entre
 * igual por cámara, por respaldo o sin red, y una sola vez (`grantId` por nodo).
 */
export function objetoDePegatina(stage: PlayerStage | null | undefined): PremioDelNodo | null {
  if (!stage) return null
  const raw = stage as unknown as Record<string, unknown>
  const config = comoObjeto(raw.config)
  const fisico = comoObjeto(raw.physical_qr)
  const clase = String(raw.physical_node_kind || raw.physical_item_kind || fisico.kind || '').toLowerCase()
  if (!['collectible', 'clue', 'bonus'].includes(clase)) return null
  // Sólo pegatinas: un coleccionable de mapa ya entrega su objeto al pulsar «Recoger» (objetoDelNodo).
  if (raw.is_map_collectible === true || config.is_map_collectible === true) return null
  if (!(raw.qr_payload || raw.qr_hashes || raw.physical_qr || config.qr_payload)) return null
  const itemId = String(raw.physical_item_id || config.physical_item_id || fisico.item_id || '').trim()
  if (!itemId) return null
  const cantidad = Number(raw.physical_item_quantity ?? config.physical_item_quantity ?? 1)
  return {
    itemId,
    label: String(raw.physical_item_label || fisico.label || stage.title || itemId),
    quantity: Math.max(1, Math.min(99, Math.round(Number.isFinite(cantidad) ? cantidad : 1) || 1)),
    message: '',
    grantId: `qr-nodo:${String(stage.id ?? '')}`,
  }
}

/** Lo que se enseña al recibir el premio. */
export function avisoDePremio(premio: PremioDelNodo, locale: Locale = getLocale()): string {
  return premio.message || avisos(locale).premio(premio.label)
}

export type CulpaDelFallo = {
  estado?: number
  /** El servidor ha contestado, y ha contestado mal. */
  culpaDelServidor: boolean
  /** El pase del jugador ya no vale. */
  paseCaducado: boolean
}

/**
 * Un fallo del servidor NO es lo mismo que quedarse sin cobertura.
 *
 * Todo caía junto —un 500, un pase caducado, o el monte sin antena— y el
 * jugador leía siempre "sin conexión". Así se escondió un error de backend
 * durante una partida entera: en el móvil todo iba bien y en el servidor no
 * existía. Un fallo invisible cuesta la ruta.
 *
 * Sin número de estado no se acusa a nadie: un `fetch` que no llega no trae
 * respuesta, y eso sí es el monte.
 */
export function culparDelFallo(error: unknown): CulpaDelFallo {
  const estado = (error as { status?: number } | null)?.status
  const numero = typeof estado === 'number' ? estado : undefined

  return {
    estado: numero,
    culpaDelServidor: numero !== undefined && numero >= 500,
    paseCaducado: numero === 401 || numero === 403,
  }
}

export type Rechazo = {
  /** Debajo de la casilla, se queda hasta el siguiente intento. */
  error: string
  /** El aviso flotante, que pasa. */
  aviso: string
}

/**
 * El servidor ha dicho que no. Falta un objeto, la misión aún no ha empezado, o
 * el código no es el suyo.
 *
 * `mission_not_started_yet` se pintaba como «Código incorrecto para este nodo»:
 * el jugador, con el código bueno y el minijuego ganado, se ponía a probar
 * otros. Lo que pasa es que no es la hora, y hay que decirlo así.
 */
export function rechazoDelServidor(reason?: string, locale: Locale = getLocale()): Rechazo {
  const tx = avisos(locale)
  if (reason === 'mission_not_started_yet') {
    return { ...tx.noEmpezada }
  }

  // Sólo con «exigir proximidad en servidor» encendido: el GPS real del móvil
  // dice que está lejos. Ni el modo prueba ni el rescate sin GPS llegan aquí.
  if (reason === 'too_far_from_node') {
    return { ...tx.lejos }
  }

  // 11/11: el servidor no vio que el jugador abriese el nodo ni que llegase a él (ver main.aviso_sin_entrada).
  if (reason === 'invalid_completion_code:not_opened') {
    return { ...tx.noAbierto }
  }

  return reason === 'missing_required_item' ? { ...tx.faltaObjeto } : { ...tx.codigoMal }
}

export type RechazoLocal = Rechazo & {
  /**
   * No hay nodo activo donde aplicar el código: se apunta para el organizador,
   * pero no avanza a nadie.
   */
  apuntarCodigo: boolean
}

/**
 * El móvil ha dicho que no, sin servidor delante.
 *
 * El caso de `missing_stage` es el delicado. Se llega cuando el avance falló y
 * la comprobación local dice que no hay nodo activo: el código se apunta para
 * que quede constancia, pero NO avanza a nadie, porque no se sabe cuál sería.
 *
 * El mensaje decía "se sincronizará cuando vuelva la red", que es mentira y de
 * las caras: el jugador se queda tranquilo esperando algo que no va a pasar en
 * vez de volver a intentarlo.
 */
export function rechazoLocal(reason?: string, locale: Locale = getLocale()): RechazoLocal {
  const tx = avisos(locale)
  if (reason === 'missing_required_item') {
    return { ...tx.faltaObjeto, apuntarCodigo: false }
  }

  if (reason === 'invalid_code') {
    return { ...tx.codigoMalSinRed, apuntarCodigo: false }
  }

  return { ...tx.sinNodoActivo, apuntarCodigo: true }
}

export type AvisoDeAvance = {
  texto: string
  tono: 'warn' | 'success'
}

/**
 * Se dice lo que ha pasado de verdad.
 *
 * El nodo queda superado igual en los tres casos —el móvil manda mientras no
 * haya servidor— pero no es lo mismo estar sin cobertura que tener un servidor
 * caído: lo primero se arregla caminando, lo segundo hay que mirarlo. Antes
 * todo decía "sin conexión".
 */
export function avisoDeAvanceSinServidor(
  culpa: CulpaDelFallo,
  finished: boolean,
  locale: Locale = getLocale()
): AvisoDeAvance {
  const tx = avisos(locale)
  if (finished) {
    // Al terminar la misión el tono no se ensucia: es su momento. Lo del
    // servidor se cuenta, pero sin alarma.
    return {
      texto: culpa.culpaDelServidor ? tx.misionConServidorCaido : tx.misionSinRed,
      tono: 'success',
    }
  }

  if (culpa.culpaDelServidor) {
    return {
      texto: tx.nodoConServidorCaido,
      tono: 'warn',
    }
  }

  // 19/10 (revisión): aquí se llega cuando el pase ya se intentó renovar y el servidor lo sigue rechazando. Antes se
  // decía «se ha renovado el pase», que era falso: el avance no subía nunca y nadie se enteraba.
  if (culpa.paseCaducado) {
    return {
      texto: tx.nodoConPaseCaducado,
      tono: 'warn',
    }
  }

  return {
    texto: tx.nodoSinRed,
    tono: 'success',
  }
}

/**
 * Sin cobertura el marcador también sube.
 *
 * El total sale de `live_status`, y el que trae la partida guardada en el móvil
 * es el último que dio el servidor: sin red no hay servidor, así que se quedaba
 * clavado. Probado en el monte en modo avión: se completaban los nodos y el
 * reloj no se movía, y al volver los datos aparecía de golpe el tiempo bueno.
 *
 * El móvil sabe perfectamente lo que acaba de tardar. Se suma aquí, y cuando
 * vuelva la cobertura el total del servidor lo corrige.
 */
export function conTotalSumado(
  payloadLocal: PlayerGamePayload,
  previo: number,
  sumado: number
): PlayerGamePayload {
  if (sumado <= 0) return payloadLocal

  return {
    ...payloadLocal,
    live_status: {
      ...(payloadLocal.live_status || {}),
      total_time_ms: previo + sumado,
    },
  }
}

/** Mientras no llega el precio del servidor (móvil con el paquete viejo): 1 min, el mínimo de ahora. */
export const RESPALDO_POR_DEFECTO_MS = 60_000

/** Lo que cuesta el código de respaldo en este nodo, en ms. */
export function penalizacionDeRespaldo(stage?: { penalizacion_respaldo_ms?: number } | null): number {
  const v = Number(stage?.penalizacion_respaldo_ms)
  return Number.isFinite(v) && v >= 1000 ? Math.min(v, 10 * 60_000) : RESPALDO_POR_DEFECTO_MS
}

/** «+1m», «+1m 30s»: lo que lleva el botón «Validar». */
export function textoDePenalizacion(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return '+' + (m ? m + 'm' : '') + (s ? (m ? ' ' : '') + s + 's' : '')
}

/** «1 min», «1 min 30 s»: para las frases («Suma 1 min 30 s a tu tiempo»). */
export function duracionLegible(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return (m ? m + ' min' : '') + (s ? (m ? ' ' : '') + s + ' s' : '')
}
