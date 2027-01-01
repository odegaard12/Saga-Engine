import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'

import type { PlayerGamePayload } from '../../types/player'
import { cargarTodo } from '../offline/cargaCompleta'
import { partesSinCompletar } from '../offline/motorDeCarga'
import { conDatosMoviles } from '../offline/redEstado'
import { esperarEntradaTerminada } from '../offline/recargaSegura'
import type { EstadoDeLoGuardado } from '../offline/revisiones'
import { aplicarTema } from '../../shared/tema'
import { NOTICES, type LoadState, type NoticeTone } from '../playerAppBase'
import { reportarError } from '../../shared/reportarErrores'
import { getLocale } from '../../i18n'
import { textosDePantallasDe } from '../components/textosDePantallas'

/**
 * La carga de la misión al entrar.
 *
 * Salido de `PlayerApp.tsx` (auditoría 23/10) tal cual: es el efecto que pone
 * la pantalla de carga, baja lo que falte y deja la partida en `ready` (o en
 * `error` si no hay con qué entrar). La partida sigue siendo el `useState` de
 * PlayerApp: aquí sólo llega su setter.
 */
export function useCargaDeMision({
  user,
  setState,
  setConfigRecibidaEn,
  setAvisoGuardado,
  setOfflineListo,
  initialLoadDoneRef,
  entrarIgualmenteRef,
  relevoDeFondoRef,
  reintentosDeCargaRef,
  payloadRef,
  NRef,
  showNotice,
}: {
  user: string
  setState: Dispatch<SetStateAction<LoadState>>
  setConfigRecibidaEn: Dispatch<SetStateAction<number | null>>
  setAvisoGuardado: Dispatch<SetStateAction<EstadoDeLoGuardado | null>>
  setOfflineListo: Dispatch<SetStateAction<boolean | null>>
  initialLoadDoneRef: MutableRefObject<boolean>
  entrarIgualmenteRef: MutableRefObject<boolean>
  /** 28/12: esperando la salida, lo que falta lo baja la espera (con su barra) y la descarga de fondo se retira. */
  relevoDeFondoRef: MutableRefObject<boolean>
  reintentosDeCargaRef: MutableRefObject<number>
  payloadRef: MutableRefObject<PlayerGamePayload | null>
  NRef: MutableRefObject<(typeof NOTICES)[keyof typeof NOTICES]>
  showNotice: (message: string, tone: NoticeTone) => void
}) {
  /**
   * La entrada: UNA comprobación de lo que tiene el móvil frente a lo último
   * publicado, parte por parte — app, misión y mapa —, y sólo se baja lo que
   * falta o ha cambiado.
   *
   * Con cobertura y algo que bajar sale la pantalla de carga, con una barra por
   * parte, y no se entra hasta tenerlo todo (o hasta pulsar «Entrar igualmente»,
   * que avisa de que no está listo para jugar sin cobertura). Si nada cambió se
   * entra en un par de segundos, sin pantalla. Sin cobertura se entra directo con
   * lo guardado, diciendo si está incompleto o viejo.
   *
   * Todo lo que se baja, se baja AQUÍ. Ya no queda nada bajando de fondo mientras
   * se juega: ni el mapa, ni la app, ni las fotos de campo.
   */
  useEffect(() => {
    let cancelled = false
    entrarIgualmenteRef.current = false
    relevoDeFondoRef.current = false

    async function run() {
      try {
        /**
         * Sin numeros falsos.
         *
         * Aqui se mandaba un progreso de 0 sobre 100, asi que la pantalla
         * enseñaba un 0% clavado mientras en realidad iba trabajando: parecia
         * colgada, sobre todo la primera vez, que es justo la que mas tarda.
         * Sin progreso la barra va en modo indeterminado, que si dice la
         * verdad: esto avanza, pero todavia no se cuanto queda.
         */
        setState({
          status: 'loading',
          mapProgress: { done: 0, total: 0, detail: textosDePantallasDe(getLocale()).ui.carga.conectando },
        })

        const resultado = await cargarTodo(user, {
          modo: 'entrada',
          playerUrl: `/player/${encodeURIComponent(user)}`,
          alCambiar: (estado, detalle) => {
            if (cancelled) return
            setState({
              status: 'loading',
              mapProgress: { done: 0, total: 0, detail: detalle || textosDePantallasDe(getLocale()).ui.carga.preparando },
              carga: estado ?? undefined,
            })
          },
          alConocerConfig: (configConocida) => {
            // El tema, en cuanto se sabe cuál es: lo que viene después puede
            // tardar minutos la primera vez y no puede pasarse con el equivocado.
            if (!cancelled) aplicarTema(configConocida.player_theme)
          },
          cancelado: () => cancelled || relevoDeFondoRef.current,
          entrarIgualmente: () => entrarIgualmenteRef.current,
          reintentos: () => reintentosDeCargaRef.current,
          payloadEnPantalla: () => payloadRef.current,
        })

        if (cancelled || !resultado.payload || !resultado.config) return

        // El tema, en cuanto se sabe cuál es (la misión pudo cambiarlo).
        aplicarTema(resultado.config.player_theme)

        setConfigRecibidaEn(resultado.configRecibidaEn)
        setAvisoGuardado(
          resultado.loGuardado && !resultado.loGuardado.todoEnOrden ? resultado.loGuardado : null
        )
        setOfflineListo(
          resultado.cobertura
            ? resultado.faltan.length === 0
            : Boolean(resultado.loGuardado?.todoEnOrden)
        )
        // 30/12: abrió sin cobertura con la descarga a medias: lo que falta sigue bajando en cuanto vuelva la red.
        if (!resultado.cobertura && !resultado.loGuardado?.todoEnOrden) relevoDeFondoRef.current = true

        initialLoadDoneRef.current = true
        setState({ status: 'ready', payload: resultado.payload, config: resultado.config })

        // 31/12 (cargas): el mapa guardado se cuenta entero ya jugando. Si falta algo, se baja de fondo, como cuando el organizador cambia la ruta.
        if (resultado.repasarMapa) {
          const { repasarMapa } = resultado
          void esperarEntradaTerminada(60_000)
            .then(() => new Promise((resolver) => setTimeout(resolver, 5000)))
            .then(() => cancelled || repasarMapa())
            .then((entero) => {
              if (cancelled || entero) return
              relevoDeFondoRef.current = true
              setOfflineListo(false)
            })
            .catch(() => undefined)
        }

        // 09/12: entró sola porque una parte no acababa; lo que falte sigue bajando de fondo. Un aviso al entrar y otro al
        // terminar (una vez cada uno): ni se repiten ni salen si la pantalla ya no es la de este jugador.
        if (resultado.entroSola) {
          const textos = NRef.current
          showNotice(
            textos.entraYSigue(resultado.faltan.map((id) => textos.partesDeLaCarga[id]).join(', ')),
            'info'
          )
          void resultado.seguir?.then((estado) => {
            if (cancelled || partesSinCompletar(estado).length > 0) return
            setOfflineListo(true)
            showNotice(NRef.current.descargaCompleta, 'success')
          })
        }

        if (resultado.entroIgualmente) {
          const textos = NRef.current
          showNotice(
            // 30/12: sin espacio tampoco sigue sola: no se promete.
            (conDatosMoviles() || resultado.faltan.some((id) => resultado.partes?.[id].sinEspacio) ? textos.entraSinTerminar : textos.entraYSigue)(
              resultado.faltan.map((id) => textos.partesDeLaCarga[id]).join(', ')
            ),
            'warn'
          )
        }
      } catch (error) {
        // Sin cobertura y sin nada guardado no hay con qué entrar.
        const message = error instanceof Error ? error.message : 'Unknown load error'
        // El texto técnico va al registro de errores; al jugador se le enseña un mensaje humano.
        reportarError({ tipo: 'otro', mensaje: `carga de la misión: ${message}` })

        if (!cancelled) {
          initialLoadDoneRef.current = true
          // 14/11: el servidor dijo 403 «unknown player»: el jugador ya no existe, no es un problema de cobertura.
          const perfilNoExiste = (error as { detail?: string } | null)?.detail === 'unknown player'
          // 05/12: un 5xx es el servidor, no la cobertura (el aviso de siempre mandaba a buscar cobertura con 4G llena).
          const estado = (error as { status?: unknown } | null)?.status
          const servidorCaido = typeof estado === 'number' && estado >= 500
          setState({
            status: 'error',
            message,
            ...(perfilNoExiste ? { perfilNoExiste: true } : {}),
            ...(servidorCaido ? { servidorCaido: true } : {}),
          })
        }
      }
    }

    run()

    return () => {
      cancelled = true
    }
  // Mismas dependencias que en PlayerApp: lo demás son refs y setters estables.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])
}
