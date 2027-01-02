import { advancePlayer, EVENTO_SUBIR_COLA } from '../../shared/api'
import type { PlayerGamePayload, PlayerStage } from '../../types/player'
import { cerrarNodo } from '../nodeClock'
import { entregarUnaVez, markInventoryItemUsed } from '../offline/inventory'
import { flushOfflineEvents, syncInventoryToServer } from '../offline/localFirst'
import { advanceLocalProgress, guardarRecibo, pasarAlSiguiente, reponerRecibos } from '../offline/missionPack'
import { contarAvancesPendentes, subir } from '../offline/cola'
import { sinCoberturaAhora, sinRedAhora } from '../offline/redEstado'
import { salidaLocalDada } from '../offline/salidaLocal'
import { getCachedPublicConfig } from '../../shared/offlinePublicConfig'
import { esErrorDeCuota } from '../offline/almacenamiento'
import { construirEvidencia, olvidarEvidencia } from './evidencia'
import { queueManualCode } from '../offline/physicalEvents'
import { countOwnedItems, readStageItemRequirement } from '../rewards/stageItemRequirement'
import { haptics, sounds } from '../utils/haptics'
import {
  avisoDeAvanceSinServidor,
  avisoDePremio,
  claveDeColeccionable,
  conTotalSumado,
  culparDelFallo,
  objetoDelNodo,
  objetoDePegatina,
  premioDelNodo,
  rechazoDelServidor,
  rechazoLocal,
  tiempoQueSuma,
  totalPrevio,
} from './decisiones'
import { anotar, ponerNodo } from '../registro/bitacora'
import { getLocale } from '../../i18n'
import { textosDePantallasDe } from '../components/textosDePantallas'

const avisos = () => textosDePantallasDe(getLocale()).avance

/**
 * Dar un nodo por superado. La operación más delicada del juego.
 *
 * Puede llegar desde cuatro sitios —un minijuego que se gana, un QR leído, el
 * código de rescate escrito a mano, y un punto de control que se completa
 * solo—, y tiene que acabar bien con servidor, sin servidor, y con un servidor
 * que contesta mal, que no son lo mismo.
 *
 * Todo lo que toca React se pasa en `entorno`: así esto se lee entero de una
 * vez, y `PlayerApp` sólo pone los cables.
 */

/** Lo que esta operación necesita del componente, y nada más. */
export interface EntornoDeAvance {
  payload: PlayerGamePayload
  currentStage: PlayerStage | null
  /** El nodo entrega un objeto al tocarlo en el mapa, sin reto. */
  esColeccionable: boolean
  /** La misma clave que usa la hoja de interacción: `stage.id`. */
  claveDelNodo: string
  /**
   * Candado de reentrada.
   *
   * Un `ref`, no estado: React actualiza el estado de forma asíncrona y no
   * frena dos llamadas dentro del mismo tick. Con 'OK' —que lo acepta
   * cualquier nodo— eso completaba varios nodos seguidos.
   */
  candado: { current: boolean }
  setSubmitting(valor: boolean): void
  setSubmitError(mensaje: string | null): void
  /** Cerrar la hoja del reto: el nodo ya está hecho. */
  cerrarHoja(): void
  /** Pintar ya la partida con el nodo hecho y el tiempo sumado, sin esperar a la del servidor. */
  ponerPartidaSinServidor(payload: PlayerGamePayload): void
  refrescarPartida(): Promise<PlayerGamePayload>
  aviso(mensaje: string, tono: 'info' | 'warn' | 'success'): void
  /** 29/12: el mensaje del organizador al recibir un objeto, en su ventana, cuando se cierre la hoja. */
  mostrarObjeto(objeto: { label: string; message: string }): void
  pantalla(estado: 'node' | 'finish'): void
}

export interface CodigoEnviado {
  code: string
  timeSpentMs?: number
  penaltyMs?: number
  /** Escrito a mano en una casilla de respaldo. */
  aMano?: boolean
  /** 29/11: la victoria sale al ganar y la hoja sigue con el resultado del juego hasta «Continuar». */
  mantenerHoja?: boolean
}

/** Cuánto se espera a que el envío anterior suelte el candado. */
const ESPERA_MAXIMA_MS = 4000
const REINTENTO_MS = 120

/** Lo que tarda el servidor en dejar anotado el tiempo del nodo. */
const SEGUNDO_REPASO_MS = 1500

/** El aviso del premio sale después del de «nodo superado», no encima. */
const AVISO_DE_PREMIO_MS = 1800

/**
 * El objeto de un nodo del mapa. 30/12: también cuando el nodo se supera con su código de respaldo (GPS que no llega): el jugador
 * pasaba al siguiente sin el objeto, y el nodo que lo pedía no se abría.
 */
function entregarColeccionable(entorno: EntornoDeAvance, stage: PlayerStage): void {
  const objeto = objetoDelNodo(stage)

  // Una vez por nodo: si el avance se reintenta (se quedó colgado, el
  // jugador vuelve a pulsar) no entra otra gema en la mochila ni otra
  // recogida en la cola. Va a la cola ANTES que el avance del nodo, así que
  // el servidor la tiene cuando valide el nodo que la pide.
  const { entregado } = entregarUnaVez({
    user: entorno.payload.user,
    item_id: objeto.itemId,
    label: objeto.label,
    message: objeto.message,
    quantity: objeto.quantity,
    source: 'manual',
    node_id: String(stage.id),
    grant_id: claveDeColeccionable(stage),
    metadata: {
      physical_icon: objeto.icon,
      node_title: stage.title || '',
      node_id: String(stage.id),
    },
  })

  if (entregado && objeto.message) {
    entorno.mostrarObjeto({ label: objeto.label, message: objeto.message })
  } else if (entregado) {
    sounds.collect()
    haptics.collect()
    entorno.aviso(avisos().recogido(objeto.label), 'success')
  }
}

/**
 * El objeto de regalo del minijuego, al quedar el nodo superado (con o sin
 * servidor). Una sola vez por nodo: el servidor también lo entrega al aceptar
 * el avance y los dos llevan la misma clave, así que cuenta una vez.
 */
function entregarPremio(entorno: EntornoDeAvance, stage: PlayerStage | null): void {
  const pegatina = objetoDePegatina(stage)
  if (pegatina && stage) {
    try {
      entregarUnaVez({
        user: entorno.payload.user,
        item_id: pegatina.itemId,
        label: pegatina.label,
        quantity: pegatina.quantity,
        source: 'qr',
        physical_id: pegatina.itemId,
        node_id: String(stage.id ?? ''),
        grant_id: pegatina.grantId,
        metadata: { node_id: String(stage.id ?? ''), node_title: stage.title || '', qr_entry: true },
      })
    } catch {
      /* sin almacenamiento: queda el «+1 nodo» del organizador */
    }
  }
  if (entorno.esColeccionable && stage) {
    try {
      entregarColeccionable(entorno, stage)
    } catch {
      /* sin almacenamiento: queda el «+1 nodo» del organizador */
    }
  }
  const premio = premioDelNodo(stage)
  if (!premio || !stage) return

  try {
    const { entregado } = entregarUnaVez({
      user: entorno.payload.user,
      item_id: premio.itemId,
      label: premio.label,
      message: premio.message,
      quantity: premio.quantity,
      source: 'manual',
      node_id: String(stage.id ?? ''),
      grant_id: premio.grantId,
      metadata: { node_id: String(stage.id ?? ''), node_title: stage.title || '', reward: true },
    })
    if (!entregado) return
  } catch {
    return
  }

  // 29/12: iba en la línea de abajo, 5 s y encima de «Nodo superado». Lo que cuenta la historia (o una cifra que hace
  // falta más adelante) se lee con calma y queda en la mochila.
  if (premio.message) {
    entorno.mostrarObjeto({ label: premio.label, message: premio.message })
    return
  }

  window.setTimeout(() => {
    sounds.collect()
    haptics.collect()
    entorno.aviso(avisoDePremio(premio), 'success')
  }, AVISO_DE_PREMIO_MS)
}

/** El rechazo del servidor en la caja negra (y aparte si fue un código mal puesto). */
function anotarRechazo(motivo: string, nodo?: string): void {
  anotar('avance_rechazado', { motivo }, nodo)
  if (motivo === 'invalid_code' || motivo === 'invalid_completion_code') anotar('codigo_mal', undefined, nodo)
}

export async function enviarCodigo(
  entorno: EntornoDeAvance,
  { code, timeSpentMs, penaltyMs, aMano, mantenerHoja }: CodigoEnviado
): Promise<boolean> {
  const { payload, currentStage, candado } = entorno
  const nodoDeLaCaja = currentStage?.id != null ? String(currentStage.id) : undefined
  // 15/11 (M4): el momento de la victoria; el servidor descuenta lo que pasa hasta que el avance le llega.
  const victoriaEn = Date.now()

  /**
   * Si está ocupado se espera un poco en vez de descartar: el envío que lo
   * tiene cogido dura décimas de segundo y descartar era perder la lectura.
   */
  if (candado.current) {
    const hasta = Date.now() + ESPERA_MAXIMA_MS
    while (candado.current && Date.now() < hasta) {
      await new Promise((resolve) => setTimeout(resolve, REINTENTO_MS))
    }
    if (candado.current) return false
  }

  candado.current = true

  try {
    entorno.setSubmitting(true)
    entorno.setSubmitError(null)

    if (entorno.esColeccionable && currentStage && code === 'OK' && !aMano) entregarColeccionable(entorno, currentStage)

    /**
     * La mochila es local: fabricar en la mesa de trabajo no llega al servidor
     * hasta la siguiente sincronización de fondo. El servidor validaba el nodo
     * con un inventario viejo, respondía "missing_required_item" y la partida
     * sólo avanzaba en el móvil: la clasificación y el panel de administración
     * se quedaban en el nodo anterior. Se empuja el inventario justo antes de
     * validar.
     */
    const requisito = readStageItemRequirement(currentStage)
    if (requisito) {
      // Primero la cola: la recogida del objeto hecha sin cobertura tiene que
      // llegar ANTES que este avance, o el servidor lo valida sin ella.
      if (!sinCoberturaAhora()) {
        await subir(payload.user).catch(() => undefined)
      }
      // Forzada: el servidor va a validar CON esta mochila, así que aquí no
      // vale el atajo de "no ha cambiado desde la última vez".
      await syncInventoryToServer(payload.user, fetch, { forzar: true }).catch(() => undefined)
    }

    /**
     * Cómo se ganó el nodo: respuestas, rondas, GPS, QR leído. Viaja con el
     * avance -por red o por la cola- para que el servidor lo vuelva a revisar.
     */
    const evidencia = construirEvidencia({
      nodo: currentStage?.id ?? '',
      code,
      aMano,
    })

    /**
     * ¿Se intenta el servidor, o se guarda directamente en el móvil?
     *
     * Sin cobertura, cada intento costaba un corte de red entero (8 s con una
     * barra, y otros 8 tras el «voy por detrás») antes de que el nodo se
     * guardara: cinco nodos seguidos eran casi un minuto de pantalla
     * congelada. Si ya se sabe que no hay red, o hay nodos hechos que el
     * servidor todavía no conoce y no se pueden subir, se va directo a lo
     * local. Lo hecho sin subir se sube solo, en orden, en cuanto haya red.
     */
    let irDirectoAlMovil = sinCoberturaAhora()

    if (!irDirectoAlMovil) {
      const pendientes = await contarAvancesPendentes(payload.user).catch(() => 0)
      if (pendientes > 0) {
        // Con nodos en cola, éste va DETRÁS de ellos: se guarda en el móvil ya y la cola sube en segundo plano
        // (revisión 19/10). Antes se esperaba aquí a subirla entera: con una barra eran hasta ~66 s de «Avanzando…»
        // con el reto ya ganado, y el servidor no podía aceptar éste antes que los de la cola de todos modos.
        void subir(payload.user).catch(() => undefined)
        irDirectoAlMovil = true
      }
    }

    if (irDirectoAlMovil) {
      throw new Error('sin cobertura: el nodo se guarda en el móvil')
    }

    const result = await advancePlayer(
      payload.user,
      code,
      timeSpentMs,
      penaltyMs,
      aMano,
      payload.level,
      // Si el servidor dice que va por detrás, se le suben los nodos que le
      // faltan y se reintenta. Los avances primero, en orden. 24/11: también los que ya aceptó y perdió en un salto
      // de la conmutación por fallo (sus recibos).
      async (detras) => {
        await reponerRecibos(payload.user, Number(detras.server_level ?? detras.level)).catch(() => 0)
        await flushOfflineEvents(payload.user).catch(() => undefined)
      },
      evidencia,
      victoriaEn
    )

    /**
     * Sigue por detrás después de subirle la cola.
     *
     * Ni ha avanzado ni va a avanzar hasta que se ponga al día, y darlo por
     * bueno es perder el nodo: eso es lo que pasaba antes, porque el servidor
     * contestaba «ok» en este caso y aquí sólo se miraba `status`. Se lanza
     * para caer abajo, guardarlo en local y no bloquear al jugador.
     */
    if (result.status === 'behind') {
      throw new Error(
        `el servidor va por el nodo ${result.server_level ?? result.level ?? '?'} y el móvil por el ${payload.level}`
      )
    }

    /**
     * El servidor no ve el objeto, pero el móvil lo tiene.
     *
     * Pasa cuando la recogida sigue en la cola sin subir (red a medias) o la
     * mochila no llegó a tiempo. Bloquear aquí es dejar al jugador plantado
     * delante del nodo con el objeto en la mano. Se guarda en local, como sin
     * cobertura: el avance va a la cola DETRÁS de la recogida y sube con la
     * mochila en la misma llamada, que es con lo que el servidor lo valida.
     */
    if (
      result.status !== 'ok' &&
      result.reason === 'missing_required_item' &&
      requisito &&
      countOwnedItems(payload.user, requisito.itemId) >= requisito.quantity
    ) {
      throw new Error('el servidor aún no ve el objeto que el móvil sí tiene')
    }

    /**
     * 04/12: el organizador dio la salida con el código (dicho en voz alta, sin cobertura) y su «Dar la salida» aún no
     * ha llegado al servidor. Bloquear aquí es dejar al jugador parado con el reto ganado: se guarda en el móvil y la
     * cola lo sube sola en cuanto el servidor esté abierto (el servidor lo reintenta, ver avance.py).
     */
    if (
      result.status !== 'ok' &&
      result.reason === 'mission_not_started_yet' &&
      salidaLocalDada(getCachedPublicConfig()?.salida_clave)
    ) {
      throw new Error('salida dada con el código: el servidor aún no la sabe')
    }

    if (result.status !== 'ok') {
      const rechazo = rechazoDelServidor(result.reason)
      entorno.setSubmitError(rechazo.error)
      entorno.aviso(rechazo.aviso, 'warn')
      anotarRechazo(String(result.reason || result.status || ''), nodoDeLaCaja)
      return false
    }

    // 24/11: el recibo, por si el servidor lo pierde (restauración desde una copia anterior): ver `reponerRecibos`.
    // Lo mismo que subiría la cola sin cobertura. También en un eco (la respuesta del primero se perdió): si lo hizo el
    // otro teléfono y se repone desde los dos, el segundo es un eco más.
    if (currentStage) {
      guardarRecibo(payload.user, {
        id: `${payload.user}:recibo:${victoriaEn}:${Math.random().toString(36).slice(2, 8)}`,
        type: 'node_completed',
        node_id: currentStage.id,
        created_at: new Date(victoriaEn).toISOString(),
        payload: {
          code,
          manual: Boolean(aMano),
          stage_title: currentStage.title,
          level_before: Number(payload.level || 0),
          level_after: Number(payload.level || 0) + 1,
          time_spent_ms: timeSpentMs,
          penalty_ms: Math.max(0, Math.round(penaltyMs || 0)),
          evidence: evidencia,
          ...(requisito?.consume
            ? { consumed_item: { item_id: requisito.itemId, quantity: requisito.quantity, label: requisito.label } }
            : null),
        },
      })
    }
    // 6.11.2 (B2): el servidor ya gastó el objeto al aceptar el avance; la mochila local también, o un segundo nodo que
    // lo exija pasaría aquí y lo rechazaría el servidor. (Sin red lo hace `advanceLocalProgress`.)
    if (requisito?.consume) markInventoryItemUsed(payload.user, requisito.itemId, requisito.quantity)
    anotar('avance_ok', { ms: Math.round(timeSpentMs || 0), pen: Math.round(penaltyMs || 0) }, nodoDeLaCaja)
    ponerNodo(null)
    // Nodo superado: su reloj ya no hace falta y no debe arrastrarse.
    cerrarNodo(payload.user, entorno.claveDelNodo)
    olvidarEvidencia(currentStage?.id ?? '')
    if (!mantenerHoja) entorno.cerrarHoja()
    entregarPremio(entorno, currentStage)

    /**
     * El marcador sube AQUÍ, antes de esperar a nadie.
     *
     * El servidor ya ha anotado el tiempo —cuando contesta al avance, ya está
     * en disco—, y volver a preguntárselo devuelve el número bueno. Pero eso es
     * un viaje más, y sin cobertura no vuelve. Se suma aquí para que el jugador
     * vea su tiempo en el momento de superar el nodo, pase lo que pase con la
     * red.
     *
     * Lo de abajo lo corrige un instante después con el total del servidor, que
     * es el que manda. Si sale un número de más durante esa décima de segundo,
     * se corrige solo; lo que no puede salir es 00:00.
     */
    const sumado = tiempoQueSuma(timeSpentMs, penaltyMs)
    const siguiente = pasarAlSiguiente(payload)
    if (siguiente) entorno.ponerPartidaSinServidor(conTotalSumado(siguiente, totalPrevio(payload), sumado))

    // El avance YA está en el servidor: si ahora falla la lectura (la red se cae justo aquí) no se puede caer al
    // `catch` de abajo, que lo guardaría otra vez como avance sin cobertura (revisión 19/10). Lo arregla el repaso.
    // Y no se espera a esa lectura para celebrar (revisión 19/10): `/api/advance` ya dice si terminó, y con una barra
    // la lectura de la partida entera tardaba lo suyo con el jugador mirando «Avanzando…». Sólo se espera si el
    // servidor no lo dijo.
    const lectura = entorno.refrescarPartida().catch(() => null)
    const terminada =
      typeof result.finished === 'boolean' ? result.finished : Boolean((await lectura)?.finished)

    /**
     * Un segundo repaso, un instante después.
     *
     * Esta primera lectura se pide en el mismo momento en que el servidor está
     * anotando el tiempo del nodo recién superado: llegaba el total de ANTES, o
     * sea 00:00 en el primer nodo, y no se corregía hasta el refresco de los
     * treinta segundos. Por eso al salir del modo de pruebas —que fuerza una
     * lectura— aparecía de golpe el 00:29 que llevaba ahí todo el rato.
     */
    window.setTimeout(() => {
      void entorno.refrescarPartida().catch(() => undefined)
    }, SEGUNDO_REPASO_MS)

    entorno.pantalla(terminada ? 'finish' : 'node')
    sounds.success()
    haptics.success()
    entorno.aviso(terminada ? avisos().misionCompletada : avisos().nodoSuperado, 'success')

    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown submit error'
    const culpa = culparDelFallo(error)
    // En la caja negra: con `estado` 5xx el servidor falló (cuenta para devolver tiempo); sin él, no había red.
    // Sólo si el servidor contestó con error: sin red ya queda «avance guardado sin red» (no es un error).
    if (culpa.estado) anotar('avance_error', { estado: Number(culpa.estado) }, nodoDeLaCaja)

    if (culpa.culpaDelServidor || culpa.paseCaducado) {
      console.error('[SAGA] el servidor rechazó el avance', { estado: culpa.estado, message })
    }

    try {
      const localResult = await advanceLocalProgress({
        payload,
        currentStage,
        code,
        timeSpentMs,
        penaltyMs,
        evidence: construirEvidencia({ nodo: currentStage?.id ?? '', code, aMano }),
        aMano,
      })

      if (localResult.ok) {
        anotar('avance_sin_red', { ms: Math.round(timeSpentMs || 0) }, nodoDeLaCaja)
        ponerNodo(null)
        // Superado sin conexión: el reloj de este nodo también se cierra.
        cerrarNodo(payload.user, entorno.claveDelNodo)
        olvidarEvidencia(currentStage?.id ?? '')
        if (!mantenerHoja) entorno.cerrarHoja()
        entregarPremio(entorno, currentStage)

        const payloadLocal = conTotalSumado(
          localResult.payload,
          // El total de antes sale de la partida que había en pantalla, no de
          // la que acaba de calcular el móvil: ésa trae el último que dio el
          // servidor y volvería a contar lo mismo.
          totalPrevio(payload),
          tiempoQueSuma(timeSpentMs, penaltyMs)
        )

        entorno.ponerPartidaSinServidor(payloadLocal)

        const finished = Boolean(payloadLocal.finished)
        const aviso = avisoDeAvanceSinServidor(culpa, finished)

        entorno.pantalla(finished ? 'finish' : 'node')
        // Superar un nodo suena y vibra igual con red que sin ella (sin cobertura —lo normal en la ruta— se quedaba mudo).
        sounds.success()
        haptics.success()
        entorno.aviso(aviso.texto, aviso.tono)

        // 10/12: guardado en el móvil porque el servidor iba LENTO (la descarga del mapa lo ocupa) o falló, no porque no
        // hubiera cobertura: la cola sube ya, sin esperar al ciclo de 30 s con «se enviará solo cuando haya cobertura».
        if (!sinRedAhora() && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENTO_SUBIR_COLA))

        return true
      }

      const rechazo = rechazoLocal(localResult.reason)

      if (rechazo.apuntarCodigo) {
        await queueManualCode({
          user: payload.user,
          node_id: currentStage?.id ? String(currentStage.id) : undefined,
          code,
          payload: {
            stage_title: currentStage?.title || '',
            reason: 'advance_sync_failed',
          },
        }).catch(() => undefined)
      }

      entorno.setSubmitError(rechazo.error)
      entorno.aviso(rechazo.aviso, 'warn')
      return false
    } catch (errorLocal) {
      // El avance no se pudo guardar en el móvil (el objeto, si lo pedía, sigue en la mochila: ver
      // advanceLocalProgress). Sin espacio, «comprueba tu conexión» mandaba a buscar cobertura por nada.
      if (esErrorDeCuota(errorLocal)) {
        entorno.setSubmitError(avisos().sinEspacioError)
        entorno.aviso(avisos().sinEspacioAviso, 'warn')
        return false
      }
      entorno.setSubmitError(message)
      entorno.aviso(avisos().errorAlEnviar, 'warn')
      return false
    }
  } finally {
    entorno.setSubmitting(false)
    candado.current = false
  }
}
