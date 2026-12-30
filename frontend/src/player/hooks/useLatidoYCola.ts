import { useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'

import { EVENTO_SUBIR_COLA, esperarCambios, sendHeartbeat } from '../../shared/api'
import type { PlayerGamePayload, PublicConfig, TeamProfileLiveStatus } from '../../types/player'
import { quietoParaLatido } from '../avatares/movilQuieto'
import { rumboParaLatido } from '../avatares/rumboPropio'
import { anotarMuestraGps, registrarProveedorDePosicion } from '../avance/evidencia'
import type { UiNotice } from '../components/ToastNotice'
import { reponerRecibos, saveLocalProgressSnapshot, saveMissionPack } from '../offline/missionPack'
import { avancesYaContados, contarPendientes } from '../offline/cola'
import { crearEscuchaDeCambios, debeAvisar, EVENTO_AJUSTE_DEL_PANEL, huellaVisible } from '../offline/cambiosDelPanel'
import { loadInventorySnapshot } from '../offline/inventory'
import { pedirPartidaCompleta } from '../offline/missionSync'
import { refrescarConfigDeLaMision } from '../offline/configDeMision'
import { aplicarResetDelServidor } from '../offline/reseteoDelServidor'
import { adelantarReintentosDeFotos, flushOfflineEvents } from '../offline/localFirst'
import { cacheTeamProfiles, envejecerPresencia, getCachedTeamProfiles } from '../offline/teamPresence'
import { conIsSelf, esPorDiferencias, fusionarEquipo, resumenDeAvancesDelEquipo, type EstadoDelEquipo } from '../offline/equipoPorDiferencias'
import { apuntarPosicionSinRed, volcarRastro } from '../offline/rastroSinRed'
import { conexionAhorradora, consumirRedRecuperada, sinCoberturaAhora } from '../offline/redEstado'
import { debeSaltarLatido } from '../offline/saltoDeLatido'
import { crearVigilanteDeQuietud, intervaloDeLatido, metros } from './latidoAdaptativo'
import { hayQueBajarAlServidor, olvidarBajarAlServidor } from '../offline/bajarAlServidor'
import { ahorroActivo, EVENTO_AHORRO } from '../components/conmutadoresMapa'
import { trasLatidoBueno } from '../registro/bitacora'
import { NOTICES, mantenerNivel, vibrate, type LoadState } from '../playerAppBase'

type Punto = { lat: number; lon: number }

/**
 * El latido, el refresco de la partida y la subida de la cola.
 *
 * Salido de `PlayerApp.tsx` (auditoría 23/10) tal cual, sin cambiar lo que
 * hace: vivía en mitad del componente, entre la carga y el GPS, y era lo más
 * delicado de leer — qué sube con la pantalla apagada, cuándo toca el refresco
 * pesado y qué se manda (o no) de dónde está el jugador.
 *
 * Lo que necesita del componente llega por argumentos: los refs que comparte
 * con el resto (la partida en pantalla, la configuración, si ya terminó la
 * carga), los setters y la posición de ahora. Las dependencias de los efectos
 * son las MISMAS que tenían allí; lo demás son refs y setters estables.
 */
// 23/11: `EVENTO_SUBIR_COLA` vive en shared/api (lo lanza también la clave de misión); se reexporta desde aquí.
export { EVENTO_SUBIR_COLA }

export function useLatidoYCola({
  user,
  status,
  interactionOpen,
  submitting,
  initialLoadDoneRef,
  payloadRef,
  configRef,
  setState,
  setMapRefreshToken,
  repasarFotosPendentes,
  localDebugPosition,
  browserGpsFresh,
  browserGpsPosition,
  browserGpsAccuracy,
  setUiNotice,
  N,
  setTeamProfiles,
  setClasificacionCerrada,
  alBajarOtraMision,
}: {
  user: string
  status: LoadState['status']
  interactionOpen: boolean
  submitting: boolean
  initialLoadDoneRef: MutableRefObject<boolean>
  payloadRef: MutableRefObject<PlayerGamePayload | null>
  configRef: MutableRefObject<PublicConfig | null>
  setState: Dispatch<SetStateAction<LoadState>>
  setMapRefreshToken: Dispatch<SetStateAction<number>>
  repasarFotosPendentes: (user: string) => Promise<unknown>
  localDebugPosition: Punto | null
  browserGpsFresh: boolean
  browserGpsPosition: Punto | null
  browserGpsAccuracy: number | null
  setUiNotice: Dispatch<SetStateAction<UiNotice>>
  N: (typeof NOTICES)[keyof typeof NOTICES]
  setTeamProfiles: (profiles: TeamProfileLiveStatus[]) => void
  /** 4/12: lo que dice cada latido del cierre de la clasificación (sin el campo, abierta). */
  setClasificacionCerrada?: (cerrada: boolean) => void
  /** 30/12: entraron nodos nuevos sin pasar por la pantalla de carga: falta lo demás de esa ruta (el mapa, los caminos). */
  alBajarOtraMision: () => void
}) {
  /**
   * Coordina el refresco pesado (`pedirPartida`, ~214 KB) con el latido
   * ligero de cada 30 s.
   *
   * Antes los dos vivían en intervalos de 30 s independientes: el refresco
   * pesado se pedía siempre, tocase lo que tocase, mientras que el latido ya
   * traía consigo `live_status.level`/`.finished` (ver /api/heartbeat) sin que
   * nadie lo aprovechara. Con muchos jugadores a la vez eso es la mayor parte
   * del ancho de banda que satura el servidor, no la CPU.
   *
   * Ahora el latido, que es barato, avisa aquí si el nivel del servidor
   * cambió; el refresco pesado solo se dispara cuando hace falta de verdad
   * (avanzó un nodo, terminó la misión) o como red de seguridad cada
   * `HEAVY_REFRESH_MIN_INTERVAL_MS` por si algo se edita desde admin sin que
   * cambie el nivel (mensajes, objetos entregados a mano).
   */
  const subiendoRef = useRef(false)
  // 24/11: el refresco de la partida, para que el latido lo pida al momento cuando el organizador cambia algo.
  const refrescarRef = useRef<(() => Promise<PlayerGamePayload | undefined>) | null>(null)
  const heavyRefreshDueRef = useRef(false)
  const lastHeavyRefreshAtRef = useRef(0)

  const prevTeamStatusRef = useRef<Record<string, string>>({})
  // Lo último que dijo el servidor de la tabla de equipo, para pedirle sólo lo que cambie (25/10).
  const equipoRef = useRef<EstadoDelEquipo | null>(null)

  /**
   * Volvió la red y todavía no se ha avisado de que la cola subió (revisión 19/10). En un ref: el efecto de abajo se
   * rehace al abrir y cerrar retos, y un `let` dentro se perdía.
   */
  const avisarRedOkRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    let running = false
    // 13/11: la cola tiene su propio candado, aparte del refresco pesado: si éste se cuelga (una foto, una barra de
    // cobertura), `running` no se suelta y antes con él se paraba también la subida de los avances.
    let subiendoCola = false

    /**
     * Primero los nodos completados, y de uno en uno.
     *
     * Estas dos colas iban lanzadas a la vez contra el mismo endpoint. El servidor aplica los avances en el orden en
     * que le llegan, asi que dos peticiones simultaneas se pisaban: el nivel que salia dependia de cual contestase
     * antes. La de IndexedDB es la que lleva los nodos superados, asi que va primera y se espera a que termine.
     */
    async function subirColaYAvisar() {
      // Una sola subida a la vez (el ciclo, «online» y EVENTO_SUBIR_COLA pueden coincidir).
      if (subiendoRef.current) return
      subiendoRef.current = true
      try {
        await subirColaYAvisarUnaVez()
      } finally {
        subiendoRef.current = false
      }
    }

    async function subirColaYAvisarUnaVez() {
      try {
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          // flushOfflineEvents ya sube la cola primero (subir, de cola.ts); llamarla también aquí
          // eran dos lecturas completas de la cola cada 30 s (auditoría 25/10).
          await flushOfflineEvents(user).catch(() => undefined)

          /**
           * La cola ya subió tras volver la red: ahora le toca al resto (revisión 19/10).
           *
           * Antes la caja negra, el aviso de desbloqueos y este ciclo escuchaban 'online' cada uno por su lado y
           * salían todos a la vez por la primera barra que aparecía: los avances del jugador competían con
           * diagnósticos. Ahora sólo este ciclo escucha 'online'; los demás esperan a 'saga:red-ok'.
           */
          // También si una petición llegó tras un fallo de red: iOS a menudo no dispara 'online' al volver la cobertura.
          if (consumirRedRecuperada()) avisarRedOkRef.current = true
          if (avisarRedOkRef.current && (await contarPendientes(user).catch(() => 1)) === 0) {
            avisarRedOkRef.current = false
            window.dispatchEvent(new CustomEvent('saga:red-ok', { detail: { user } }))
          }
        }
      } catch {
        // Un fallo al subir no debe tumbar el ciclo.
      }
    }

    async function refreshMissionFromServer(options: { force?: boolean } = {}): Promise<PlayerGamePayload | undefined> {
      // No pisar la carga inicial (descarga de teselas) con un 'ready'.
      if (!initialLoadDoneRef.current) return
      // Mientras se envía un avance no se sube la cola a la vez (se pisarían). La hoja abierta SÍ deja subirla.
      if (submitting) return

      /**
       * Con la pantalla apagada la cola SI sube; lo que no se hace es el
       * refresco pesado.
       *
       * Antes este `return` cortaba las dos cosas a la vez, y medido el
       * 2026-08-17 eso significaba que un movil en el bolsillo no subia nada:
       * ocho segundos con red perfecta y servidor sano, el servidor en 0 y el
       * movil en 1. Solo se reconciliaba al volver a mirar la pantalla. Quien
       * acaba la ruta y guarda el movil podia dejar su tiempo sin registrar
       * todo el dia.
       *
       * Pero no son dos cosas del mismo precio: vaciar la cola es un POST
       * diminuto -y con la cola vacia, ni eso-, mientras que `pedirPartida` son
       * 214 KB. Lo caro se salta; lo barato, no.
       *
       * OJO CON LO QUE ESTO NO ARREGLA: si el navegador CONGELA la pagina -app
       * en segundo plano un rato largo en Android- aqui no corre nada, ni esto
       * ni ninguna otra cosa. Para ese caso hace falta Background Sync de
       * verdad, con service worker. Esto cubre la pantalla apagada con la
       * pagina viva, que es el caso corriente al guardarse el movil un momento.
       */
      const oculto = typeof document !== 'undefined' && document.visibilityState !== 'visible'

      // Si ya hay una subida en curso, ésta se salta entera (la siguiente vuelta, o 'saga:red-ok', sigue donde toque).
      if (subiendoCola) return
      subiendoCola = true
      try {
        await subirColaYAvisar()
      } finally {
        subiendoCola = false
      }

      // 13/11: con una hoja abierta (un reto en curso) la cola sube —en iPhone no hay Background Sync y esperaba a
      // cerrarla—, pero el refresco pesado de 214 KB no.
      if (oculto || interactionOpen) return
      if (running) return
      running = true

      try {
        // Hasta aqui llega el movil guardado en el bolsillo. Lo de abajo es
        // para cuando hay alguien mirando.

        /**
         * Repasar tambien las fotos que estaban esperando.
         *
         * Este ciclo no las miraba, asi que una foto guardada sin cobertura se
         * quedaba pintada como pendiente DESPUES de haber subido, junto a la
         * de verdad: la misma foto contada dos veces -"fotos de campo 1/2"-, y
         * ahi se quedaba porque nada volvia a mirarlo.
         *
         * El aviso al subir ya lo arregla al momento; esto es la red por si
         * ese aviso se pierde.
         */
        void repasarFotosPendentes(user)

        // 16/10: era 90 s «por si acaso» (~200 KB cada vez: unos 8 MB por hora y móvil). El latido ya avisa
        // de un nivel o una misión distintos (heavyRefreshDueRef), así que esto queda de red de seguridad.
        const HEAVY_REFRESH_MIN_INTERVAL_MS = (conexionAhorradora() ? 20 : 10) * 60_000
        const ahora = Date.now()
        // 13/11: tras un rechazo «no abriste el nodo» el móvil va adelantado: el próximo refresco debe bajar al nivel
        // del servidor (la marca la pone la cola al sincronizar; ver offline/bajarAlServidor.ts).
        const bajarTrasRechazo =
          hayQueBajarAlServidor(user) && (await contarPendientes(user).catch(() => 1)) === 0
        const tocaRefrescoPesado =
          options.force ||
          heavyRefreshDueRef.current ||
          bajarTrasRechazo ||
          ahora - lastHeavyRefreshAtRef.current >= HEAVY_REFRESH_MIN_INTERVAL_MS
        if (!tocaRefrescoPesado) return
        // 25/10: sin cobertura sólo se gastaría batería en una petición que va a fallar; queda pendiente (la marca no se
        // borra) y sale en el primer ciclo con red.
        if (!options.force && sinCoberturaAhora()) return
        heavyRefreshDueRef.current = false
        lastHeavyRefreshAtRef.current = ahora

        const partida = await pedirPartidaCompleta(user, { enPartida: true })
        const nextPayload = partida.payload

        // Un reseteo desde administración es la única vez que el servidor puede
        // mandar un nivel más bajo y tener razón. Se obedece por completo: el
        // nivel, la cola de nodos sin subir y la mochila (contrato 4: bajar de
        // nivel o vaciar la mochila también lo suben).
        const huboReset = await aplicarResetDelServidor(user, nextPayload)

        /**
         * En plena partida el nivel no baja salvo por un reseteo.
         *
         * Este ciclo corre cada 30 s, al volver a la app y al recuperar la red:
         * justo los momentos en los que llega una respuesta vieja o a medias.
         * La reconciliación hacia abajo se hace al arrancar la aplicación, que
         * es cuando una respuesta no puede venir atrasada.
         */
        // Y con la cola vacía, tras un rechazo «no abriste el nodo», el servidor también tiene razón al ir por detrás.
        const bajarAlServidor = !huboReset && bajarTrasRechazo
        const permitirBajar = huboReset || bajarAlServidor

        // La configuración de la misión no cambia mientras se camina, así que
        // no se vuelve a pedir en cada refresco (vale cinco minutos). Si no
        // llega, se sigue con la que había: la de respaldo no pisa a la buena.
        const nextConfig = await refrescarConfigDeLaMision(configRef.current, user)

        const reconciliado = mantenerNivel(payloadRef.current, nextPayload, permitirBajar)
        if (bajarAlServidor) olvidarBajarAlServidor(user)

        // Se guarda lo reconciliado, no lo que dijo el servidor: si no, el
        // paquete offline perdia los nodos hechos sin cobertura y al arrancar
        // la app mandaba a repetirlos.
        // Partida ligera (cambió el nº de nodos en plena ruta): sólo el estado; los nodos guardados se quedan.
        await (partida.soloEstado
          ? saveLocalProgressSnapshot(reconciliado)
          : saveMissionPack({
              user: reconciliado.user || user,
              config: nextConfig,
              payload: reconciliado,
              mission_revision: partida.revision,
            })
        ).catch(() => undefined)

        if (!cancelled) {
          if (partida.bajoElPaquete) alBajarOtraMision()
          setState({ status: 'ready', payload: reconciliado, config: nextConfig })
          setMapRefreshToken((value) => value + 1)
        }
        return reconciliado
      } catch {
        // Keep the currently loaded mission while offline.
      } finally {
        running = false
      }
    }

    const refresh = () => {
      void refreshMissionFromServer()
    }
    refrescarRef.current = () => {
      heavyRefreshDueRef.current = true
      return refreshMissionFromServer()
    }

    // Al volver la red: la cola sube enseguida, pero la partida completa sólo si toca (el latido avisa si cambió algo).
    // Antes eran DOS refrescos pesados forzados por cada `online`, y con cobertura que va y viene saltan muchos.
    // Revisión 19/10: un solo intento, tras 0-3 s al azar (los quince móviles del grupo recuperan la red a la vez al
    // salir del mismo valle, y además algunos anuncian 'online' antes de que la red sirva). Si aún no va, lo
    // recoge el ciclo de 30 s, y 'saga:red-ok' sale cuando la cola quede subida de verdad.
    const refreshAfterReconnect = () => {
      avisarRedOkRef.current = true
      // 22/11: la cola (un POST pequeño; sin nada, ni eso) sube ya, sin esperar a la espera tras fallo ni al azar.
      if (initialLoadDoneRef.current && !submitting) {
        // 10/12: las fotos con cita lejana por el mal rato de cobertura se adelantan: la red ha vuelto.
        void adelantarReintentosDeFotos(user)
          .catch(() => 0)
          .then(() => subirColaYAvisar())
      }
      window.setTimeout(() => void refreshMissionFromServer(), Math.random() * 3000)
    }

    const subirYa = () => void subirColaYAvisar()
    window.addEventListener(EVENTO_SUBIR_COLA, subirYa)
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refreshAfterReconnect)
    document.addEventListener('visibilitychange', refresh)

    const intervalId = window.setInterval(refresh, 30000)

    return () => {
      cancelled = true
      window.removeEventListener(EVENTO_SUBIR_COLA, subirYa)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refreshAfterReconnect)
      // En `document`, igual que se añadió: con `window` no se quitaba nunca y se acumulaba un oyente más en cada
      // apertura o cierre de reto (auditoría 23/10).
      document.removeEventListener('visibilitychange', refresh)
      window.clearInterval(intervalId)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- mismas dependencias que en PlayerApp (refs y setters estables)
  }, [user, interactionOpen, submitting])

  /**
   * Pinta la tabla de equipo. La trae el latido, no una petición aparte.
   *
   * Aquí había un ciclo propio pidiendo /api/team cada 5 segundos, en paralelo
   * al latido que ya iba cada 5 segundos: «aquí estoy yo» y «dónde están los
   * demás» son la misma conversación. Medido sobre la misión real: 1 440
   * peticiones por hora y por móvil, tres cuartas partes de todo lo que le
   * llegaba al servidor. Ahora el latido devuelve las dos cosas.
   */
  const aplicarEquipo = (recibidos: TeamProfileLiveStatus[], desdeLoGuardado = false) => {
    // La copia guardada NO se vuelve a guardar: re-guardarla en cada latido
    // fallido le ponía la hora de ahora y nunca caducaba (auditoría T1).
    if (!desdeLoGuardado) cacheTeamProfiles(user, recibidos)
    const profiles = envejecerPresencia(recibidos)
    // 24/11: un latido sin cambios trae los MISMOS perfiles (equipoPorDiferencias conserva los objetos): sin estado
    // nuevo no se repinta la partida entera (ni la clasificación) cada 30 s para pintar lo mismo.
    const ultimo = ultimoEquipoRef.current
    if (ultimo && ultimo.length === profiles.length && profiles.every((p, i) => p === ultimo[i])) return
    ultimoEquipoRef.current = profiles

    const prevStatuses = prevTeamStatusRef.current
    const cambios: string[] = []
    profiles.forEach((p) => {
      const oldStatus = prevStatuses[p.user]
      if (oldStatus && oldStatus !== p.status && p.status && !p.is_self) {
        cambios.push(`${p.display_name || p.user} » ${p.status}`)
      }
      prevStatuses[p.user] = p.status || ''
    })
    // 06/12: un aviso y una vibración por latido, no uno por compañero (al volver la red llegan todos juntos).
    if (cambios.length) {
      setUiNotice({
        id: Date.now() + Math.random(),
        title: N.progresoDeEquipo,
        message: resumenDeAvancesDelEquipo(cambios),
        tone: 'success',
      })
      vibrate([10, 30, 10])
    }

    setTeamProfiles(profiles)
  }

  const ultimoEquipoRef = useRef<TeamProfileLiveStatus[] | null>(null)
  const aplicarEquipoRef = useRef(aplicarEquipo)
  aplicarEquipoRef.current = aplicarEquipo

  // Última posición conocida para el latido, sin recrear el temporizador.
  const heartbeatPositionRef = useRef<{ lat: number; lon: number } | null>(null)
  const heartbeatSourceRef = useRef<string>('player')
  // Precisión del fix, en metros. Sólo tiene sentido con GPS real: el modo
  // de depuración pone la posición a mano, no hay "ruido" que medir.
  const gpsAccRef = useRef<number | undefined>(undefined)
  heartbeatPositionRef.current = localDebugPosition || (browserGpsFresh ? browserGpsPosition : null)
  // 'manual' marca explícitamente que esta posición se puso a mano (modo
  // prueba/debug), NUNCA GPS real: el servidor la excluye de la
  // comprobación de velocidad y la anota como nota neutra, no sospecha (ver
  // backend/app/runtime/anti_cheat.py, MANUAL_POSITION_SOURCE).
  heartbeatSourceRef.current = localDebugPosition
    ? 'manual'
    : browserGpsPosition
      ? 'browser_gps'
      : 'player'
  gpsAccRef.current =
    !localDebugPosition && browserGpsFresh ? (browserGpsAccuracy ?? undefined) : undefined

  // La evidencia de cada nodo lleva las últimas posiciones (ver
  // avance/evidencia.ts): se le dice cómo leer la de ahora mismo.
  useEffect(() => {
    registrarProveedorDePosicion(() => {
      const posicion = heartbeatPositionRef.current
      if (!posicion) return null
      return {
        lat: posicion.lat,
        lon: posicion.lon,
        acc: gpsAccRef.current,
        src: heartbeatSourceRef.current === 'manual' ? 'manual' : 'real',
      }
    })
    return () => registrarProveedorDePosicion(null)
  }, [])

  useEffect(() => {
    if (status !== 'ready') return

    let intervalId: number | null = null

    // 15/11: con 30 % de pérdida la regla de saltar latidos tras UN fallo (ventana de 45 s) hacía llegar uno de cada dos:
    // frescura media de 51 s a 70 s para ahorrar 0,8 KB/min. Ahora sólo se salta tras DOS fallos seguidos, y entonces se
    // reintenta como mucho una vez por minuto (con la barra muerta, la radio sigue sin despertarse cada 30 s).
    let fallosSeguidos = 0
    let ultimoIntento = 0
    let latidosSinInterfaz = 0
    let intervaloS = conexionAhorradora() || ahorroActivo(window.localStorage) ? 60 : 30
    let ultimaDiferencia = ''

    // 24/11: lo que el organizador cambia desde el panel llega en segundos (ver offline/cambiosDelPanel.ts).
    let ultimoLatidoBueno = 0
    let yoSegunElServidor: Record<string, unknown> | undefined
    let ultimoAviso = 0
    const huellaAhora = (partida: PlayerGamePayload | null | undefined) =>
      huellaVisible({
        nivel: partida?.level,
        terminada: partida?.finished,
        tiempoMs: yoSegunElServidor?.total_time_ms,
        mochila: loadInventorySnapshot(user).items,
      })
    async function sincronizarConElPanel(origen: 'escucha' | 'latido') {
      const antes = huellaAhora(payloadRef.current)
      // Si llegó por la escucha, un latido trae el tiempo nuevo y la tabla (respetando el suelo de 2 s del servidor).
      const latido = async () => {
        const falta = 2500 - (Date.now() - ultimoLatidoBueno)
        if (falta > 0) await new Promise((r) => window.setTimeout(r, falta))
        await publishHeartbeat()
      }
      const [, partida] = await Promise.all([
        origen === 'escucha' ? latido() : undefined,
        refrescarRef.current?.().catch(() => undefined),
      ])
      if (cancelado) return
      const ahora = Date.now()
      if (debeAvisar(antes, huellaAhora(partida ?? payloadRef.current), ultimoAviso, ahora)) {
        ultimoAviso = ahora
        window.dispatchEvent(new CustomEvent(EVENTO_AJUSTE_DEL_PANEL))
      }
    }
    const escucha = crearEscuchaDeCambios({
      esperar: (desde, signal) => esperarCambios(user, desde, signal),
      alCambiar: (_rev, origen) => void sincronizarConElPanel(origen),
      puedeEscuchar: () =>
        document.visibilityState === 'visible' && (typeof navigator === 'undefined' || navigator.onLine !== false),
    })

    async function publishHeartbeat() {
      /**
       * Con la pantalla apagada no se late.
       *
       * En una ruta de tres horas el móvil pasa la mayor parte del tiempo en el
       * bolsillo. El navegador ya frena los temporizadores de fondo, pero no
       * siempre ni en todos: decirlo aquí quita peticiones que no sirven para
       * nada, porque nadie está mirando el mapa. Al volver a la pantalla se
       * manda una enseguida.
       */
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return
      }

      // 25/10 (auditoría, batería): sin cobertura se intentan pocos latidos; los otros sólo apuntan la posición en el
      // móvil (sube en bloque al volver la red). Con el navegador seguro de que no hay interfaz (modo avión) se intenta
      // uno de cada cuatro; con red que falla, desde el segundo fallo seguido un intento por minuto (ver arriba).
      const ahora = Date.now()
      const sinInterfaz = typeof navigator !== 'undefined' && navigator.onLine === false
      latidosSinInterfaz = sinInterfaz ? latidosSinInterfaz + 1 : 0
      if (debeSaltarLatido({ sinInterfaz, latidosSinInterfaz, fallosSeguidos, ahora, ultimoIntento })) {
        if (!payloadRef.current?.finished) apuntarPosicionSinRed(user, anotarMuestraGps(false))
        return
      }
      ultimoIntento = ahora

      try {
        /**
         * Con la mision terminada NO se manda donde esta la gente.
         *
         * Medido sobre la mision real: de 14 posiciones guardadas, 9 estaban a
         * mas de 3 km de la ruta -hasta 70 km-, y una de hacia poco mas de un
         * dia, con la ruta jugada una semana antes. No eran posiciones de
         * juego: eran casas y trabajos, de gente que abrio la aplicacion para
         * mirar la clasificacion.
         *
         * El latido sigue yendo, porque es lo que trae la tabla del grupo. Lo
         * que deja de ir son las coordenadas. Contra los datos de personas lo
         * que protege de verdad no es el permiso firmado, sino no tener lo que
         * no hace falta.
         */
        const misionRematada = Boolean(payloadRef.current?.finished)
        const effectivePosition = misionRematada ? null : heartbeatPositionRef.current

        // Una muestra por latido, llegue o no: es el rastro que va en la
        // evidencia de los nodos y el que se sube si no hay cobertura.
        if (!misionRematada) anotarMuestraGps(true)

        const respuesta = await sendHeartbeat({
          user,
          ...(effectivePosition
            ? {
                lat: effectivePosition.lat,
                lon: effectivePosition.lon,
                accuracy: gpsAccRef.current,
                heading: rumboParaLatido(performance.now()),
                quieto: quietoParaLatido(performance.now()),
                gps_status: 'ok',
              }
            : {
                gps_status: 'unavailable',
              }),
          source: heartbeatSourceRef.current,
          intervalo_s: intervaloS,
          // Que traiga de vuelta dónde va el resto del grupo, sólo lo que cambió desde lo último que recibí.
          equipo: true,
          // 06/12: lo que ya contó el chip (sin leer IndexedDB en cada latido); sin cuenta aún, no viaja.
          por_subir: avancesYaContados(user),
          equipo_epoca: equipoRef.current?.epoca ?? '',
          equipo_rev: equipoRef.current?.rev ?? 0,
          // 24/11: y de cada perfil que cambió, sólo los campos que cambiaron.
          equipo_campos: true,
        })

        fallosSeguidos = 0
        setClasificacionCerrada?.(Boolean(respuesta?.clasificacion_cerrada))
        const equipo = respuesta?.team
        if (esPorDiferencias(equipo)) {
          const nuevo = fusionarEquipo(equipoRef.current, equipo)
          // Si no cuadra se olvida la copia: el siguiente latido pide la tabla completa.
          equipoRef.current = nuevo
          if (nuevo) aplicarEquipoRef.current(conIsSelf(nuevo.perfiles, equipo.user || user))
        } else if (Array.isArray(equipo?.profiles)) {
          equipoRef.current = null
          aplicarEquipoRef.current(equipo.profiles)
        }

        // Volvió la red: lo apuntado sin cobertura pasa a la cola de eventos.
        void volcarRastro(user)
        // La radio ya está despierta: la caja negra sube ahora si le toca, no por su cuenta (revisión 19/10).
        trasLatidoBueno()
        ultimoLatidoBueno = Date.now()
        // Antes de apuntar el estado nuevo: si la revisión cambió, la «huella de antes» es la de este latido previo.
        escucha.trasLatido(respuesta?.rev)
        yoSegunElServidor = respuesta?.live_status

        // El latido ya trae el nivel real del servidor (ver /api/heartbeat,
        // live_status.level): si no coincide con lo que se está pintando, o
        // si la misión acaba de terminar, el refresco pesado de 214 KB pasa
        // a ser urgente en vez de esperar a la red de seguridad de 90 s.
        const liveStatus = respuesta?.live_status
        const nivelServidor = Number(liveStatus?.level)
        const remataServidor = Boolean(liveStatus?.finished)
        const nivelPintado = Number(payloadRef.current?.level || 0)
        const remataPintado = Boolean(payloadRef.current?.finished)
        // 25/10 (auditoría): sólo si el servidor va POR DELANTE o si la diferencia cambió. Con el móvil por delante
        // para siempre (un avance de la cola rechazado), cada latido pedía la partida entera: cada 30 s en vez de 10 min.
        const diferencia = Number.isFinite(nivelServidor)
          ? `${nivelServidor - nivelPintado}/${remataServidor}/${remataPintado}`
          : ''
        if (
          Number.isFinite(nivelServidor) &&
          (nivelServidor > nivelPintado ||
            (remataServidor && !remataPintado) ||
            ((nivelServidor !== nivelPintado || remataServidor !== remataPintado) &&
              diferencia !== ultimaDiferencia))
        ) {
          heavyRefreshDueRef.current = true
        }
        ultimaDiferencia = diferencia
        // 24/11: el servidor va por DETRÁS de lo que este móvil ya vio aceptado (restauración desde una copia de
        // antes). Sin otro nodo que mandar —el que acabó justo antes del salto— nada más lo arreglaría: se reponen los
        // recibos y la cola sube ya. Cada recibo una vez; sin recibos que reponer, nada.
        if (Number.isFinite(nivelServidor) && nivelServidor < nivelPintado) {
          void reponerRecibos(user, nivelServidor)
            .then((repuestos) => {
              if (repuestos) window.dispatchEvent(new CustomEvent(EVENTO_SUBIR_COLA))
            })
            .catch(() => undefined)
        }
        // Y si la misión cambió en el panel (nodos, fotos, mapa): la huella llega en el mismo latido.
        const revisionServidor = respuesta?.mission_revision
        if (revisionServidor && revisionServidor !== payloadRef.current?.mission_revision) {
          heavyRefreshDueRef.current = true
        }
      } catch {
        fallosSeguidos += 1
        // Sin cobertura el latido no llega, pero la posición no se pierde: se
        // guarda y se sube en bloque, con su hora, al volver la red.
        if (!payloadRef.current?.finished) apuntarPosicionSinRed(user, anotarMuestraGps(false))

        // Sin cobertura se pinta el último equipo conocido en vez de vaciar la
        // pantalla: los compañeros siguen donde estaban, que es más útil que
        // un mapa en blanco.
        const guardado = getCachedTeamProfiles(user)
        if (guardado.profiles.length) aplicarEquipoRef.current(guardado.profiles, true)
      }
    }

    publishHeartbeat()
    // Con poca cobertura o el ahorro de datos del móvil puesto, la mitad de latidos (16/10).
    // 05/11: también con el modo ahorro de batería. 60 s ya es lo de poca cobertura: el servidor da «en vivo» hasta 180 s.
    // 11/11: el intervalo se rehace cuando cambia el modo ahorro (botón de Herramientas o batería por debajo del
    // 20 %); antes se decidía una vez, al montar, y no cambiaba hasta recargar.
    // 22/11: y tras cada latido, con `intervaloDeLatido`: parado y lejos del nodo que toca, 60-90 s (menos veces la radio).
    const quietud = crearVigilanteDeQuietud()
    const intervaloAhoraS = (ahorro: boolean) => {
      const pos = heartbeatPositionRef.current
      const nodo = payloadRef.current?.stages?.[Number(payloadRef.current?.level || 0)]
      const cerca = pos && nodo && Number.isFinite(nodo.lat) && Number.isFinite(nodo.lon) ? metros(pos, nodo) : null
      const quietoMs = quietud.ver(payloadRef.current?.finished ? null : pos, Date.now())
      return intervaloDeLatido({ ahorro, sinCobertura: sinCoberturaAhora(), quietoMs, distanciaNodoM: cerca }) / 1000
    }
    // 23/11: un latido en vuelo al desmontar volvía a `programarLatido` en su `.finally` y dejaba un setInterval huérfano.
    let cancelado = false
    const programarLatido = () => {
      if (cancelado) return
      const nuevoS = intervaloAhoraS(conexionAhorradora() || ahorroActivo(window.localStorage))
      if (intervalId !== null && nuevoS === intervaloS) return
      if (intervalId !== null) window.clearInterval(intervalId)
      intervaloS = nuevoS
      intervalId = window.setInterval(latirYReprogramar, intervaloS * 1000)
    }
    const latirYReprogramar = () => void publishHeartbeat().finally(programarLatido)
    programarLatido()
    window.addEventListener(EVENTO_AHORRO, programarLatido)

    // Volver a la aplicación tiene que refrescar el mapa del grupo al momento,
    // no esperar al siguiente ciclo.
    // Al guardar el móvil, el rastro sin red que esperaba en memoria pasa a la cola guardada: si el sistema congela o
    // mata la pestaña en el bolsillo, se perdían hasta 4 muestras (revisión 19/10).
    const alVolver = () => {
      if (document.visibilityState === 'visible') void publishHeartbeat()
      else {
        // La escucha sólo con la app a la vista (iOS la congelaría igual); al volver, la rearma el latido.
        escucha.parar()
        void volcarRastro(user)
      }
    }
    const alSalir = () => void volcarRastro(user)
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('pagehide', alSalir)

    return () => {
      cancelado = true
      escucha.cerrar()
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('pagehide', alSalir)
      window.removeEventListener(EVENTO_AHORRO, programarLatido)
      if (intervalId !== null) {
        window.clearInterval(intervalId)
      }
    }
    // OJO con las dependencias: antes entraban aquí la posición y el estado del
    // GPS, así que el efecto se recreaba con CADA lectura del GPS y cada
    // recreación disparaba un latido inmediato. Resultado medido: ~1 petición
    // por segundo y el 60% devolviendo 429 del propio limitador. La posición se
    // lee ahora de un ref, así que el temporizador de 5 s no se reinicia nunca.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- mismas dependencias que en PlayerApp (refs y setters estables)
  }, [user, status])
}
