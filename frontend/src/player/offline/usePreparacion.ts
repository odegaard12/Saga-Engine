import { useCallback, useEffect, useRef, useState } from 'react'
import type { PlayerGamePayload } from '../../types/player'
import { avisarPeticionDePermisoPropia } from '../utils/permissionPromptGuard'
import {
  estaInstalada,
  estadoDelAlmacenamiento,
  evaluarEspacio,
  pedirAlmacenamientoPersistente,
  type EstadoDelAlmacenamiento,
  type NivelDeEspacio,
  type ResultadoDePersistir,
} from './almacenamiento'
import { cargarTodo, ESPERAS_DE_FONDO_MS, type ResultadoDeCarga } from './cargaCompleta'
import { cargaInicial, faseDeCarga, porcentajeGeneral, type EstadoDeCarga } from './motorDeCarga'
import { esperarAQueSePuedaBajar, esperarOReanudar } from './peticiones'
import { conDatosMoviles } from './redEstado'
import { bytesDeTeselasViejas } from './mapTileCache'

/**
 * «Prepararse antes de salir»: la misma comprobación y descarga que la pantalla
 * de carga, más lo que sólo se puede hacer con el jugador delante — el micrófono,
 * el espacio persistente y la guía de «Añadir a pantalla de inicio».
 *
 * Días antes de la salida cada jugador entra en casa, con wifi, y deja el móvil
 * listo: la aplicación, la misión y el mapa bajados y COMPROBADOS, los permisos
 * concedidos y los datos protegidos para que el navegador no los borre.
 */

export type EstadoDePermisoExtra = 'idle' | 'pidiendo' | 'ok' | 'error'

export type FaseDePreparacion = 'idle' | 'corriendo' | 'listo' | 'fallo' | 'sin_cobertura'

export interface EstadoDeEspacio extends EstadoDelAlmacenamiento {
  fase: 'idle' | 'pidiendo' | 'hecho'
  /** Qué respondió el navegador al pedir que no borre los datos. */
  resultado: ResultadoDePersistir | null
  nivel: NivelDeEspacio
}

const ESPACIO_INICIAL: EstadoDeEspacio = {
  fase: 'idle',
  resultado: null,
  nivel: 'desconocido',
  persistente: null,
  usoBytes: null,
  cuotaBytes: null,
  libreBytes: null,
}

/**
 * Lo que dice la lista final sobre el espacio.
 *
 * ✓ si los datos están protegidos (o el navegador no sabe protegerlos pero hay
 * sitio de sobra); ⚠ si el navegador puede borrarlos o va justo de espacio.
 */
export function espacioParaLaLista(
  espacio: EstadoDeEspacio,
  sinEspacioAlBajar: boolean
): 'ok' | 'aviso' | 'pendiente' {
  if (sinEspacioAlBajar) return 'aviso'
  if (espacio.fase !== 'hecho') return 'pendiente'
  if (espacio.nivel === 'justo') return 'aviso'
  if (espacio.persistente === true) return 'ok'
  if (espacio.resultado === 'no_soportado') return espacio.nivel === 'ok' ? 'ok' : 'pendiente'
  return 'aviso'
}

/**
 * Las rondas de `seguirSola`: cada una espera a poder bajar (con red y la app a la vista) y, si no acabó todo, la siguiente
 * espera más. Quien la llama la cancela al tenerlo todo.
 */
export async function seguirBajando(a: {
  siempre: boolean
  cancelado: () => boolean
  ronda: () => Promise<void>
  esperasMs?: readonly number[]
  arranqueMs?: number
}): Promise<void> {
  const esperas = a.esperasMs ?? ESPERAS_DE_FONDO_MS
  // Lo que se esté parando (la descarga que se dejó, la de fondo que cede el sitio) tiene un momento para soltar la red.
  await esperarOReanudar(a.arranqueMs ?? 3000, a.cancelado, 500)
  for (let n = 0; a.siempre || n < esperas.length; n++) {
    await esperarAQueSePuedaBajar(a.cancelado)
    // Con datos móviles no se gasta sin preguntar (sólo lo dice Android): la espera tiene su botón.
    while (!a.cancelado() && conDatosMoviles()) await esperarOReanudar(10_000, a.cancelado, 1000)
    if (a.cancelado()) return
    await a.ronda()
    await esperarOReanudar(esperas[Math.min(n, esperas.length - 1)], a.cancelado, 1000)
  }
}

export function usePreparacion(args: {
  user: string
  playerUrl: string
  payloadEnPantalla: () => PlayerGamePayload | null
  /** Con la partida ya puesta al día, para que la aplicación la use. `sola`: no la pidió nadie (ver `seguirSola`). */
  alTerminar: (resultado: ResultadoDeCarga, sola: boolean) => void
  /**
   * 28/12 (el dueño: «lo pendiente, ¿por qué no se va bajando solo?»): tras «Entrar igualmente», o abriéndola sin cobertura, lo que
   * faltaba no se volvía a pedir hasta cerrar y abrir la app. `siempre` (esperando la salida): rondas con esperas crecientes
   * hasta tenerlo todo. `un_rato` (ya jugando): las mismas rondas que lo que sigue de fondo tras entrar sola, y se para.
   */
  seguirSola?: 'siempre' | 'un_rato' | null
}) {
  const [abierta, setAbierta] = useState(false)
  const [fase, setFase] = useState<FaseDePreparacion>('idle')
  const [partes, setPartes] = useState<EstadoDeCarga | null>(null)
  const [microfono, setMicrofono] = useState<EstadoDePermisoExtra>('idle')
  const [espacio, setEspacio] = useState<EstadoDeEspacio>(ESPACIO_INICIAL)
  const [instalada] = useState(() => estaInstalada())
  const [sinEspacioAlBajar, setSinEspacioAlBajar] = useState(false)

  const corriendoRef = useRef(false)
  const canceladoRef = useRef(false)
  /** 24/12: se reabrió con la comprobación anterior aún en marcha (ya cancelada): al acabar ésa, empieza otra. */
  const reabiertaRef = useRef(false)
  const argsRef = useRef(args)
  argsRef.current = args

  useEffect(() => {
    return () => {
      canceladoRef.current = true
    }
  }, [])

  const medirEspacio = useCallback(async (pedirPersistencia: boolean) => {
    setEspacio((actual) => ({ ...actual, fase: 'pidiendo' }))
    const resultado = pedirPersistencia ? await pedirAlmacenamientoPersistente() : null
    // 28/11: con lo que liberará borrar las teselas viejas (tras una descarga completa ya no queda ninguna).
    const [estado, liberables] = await Promise.all([estadoDelAlmacenamiento(), bytesDeTeselasViejas()])
    setEspacio((actual) => ({
      ...actual,
      ...estado,
      fase: 'hecho',
      resultado: resultado ?? actual.resultado,
      nivel: evaluarEspacio(estado, liberables),
    }))
  }, [])

  const ejecutar = useCallback(async (sola = false) => {
    if (corriendoRef.current) return
    corriendoRef.current = true
    canceladoRef.current = false

    setFase('corriendo')
    setPartes(cargaInicial())
    setSinEspacioAlBajar(false)

    // Se pide desde el toque que abrió esto: es el momento en que el navegador
    // más se fía. No espera a la descarga.
    void medirEspacio(true)
    let visto = ''

    try {
      const actual = argsRef.current
      const resultado = await cargarTodo(actual.user, {
        modo: 'preparacion',
        playerUrl: actual.playerUrl,
        alCambiar: (estado) => {
          if (!estado || canceladoRef.current) return
          // De fondo, sólo cuando cambia lo que se ve (la cifra o lo que se baja): cada aviso repinta la app entera.
          const ahora = `${porcentajeGeneral(estado)}|${faseDeCarga(estado)}`
          if (sola && ahora === visto) return
          visto = ahora
          setPartes(estado)
        },
        cancelado: () => canceladoRef.current,
        entrarIgualmente: () => false,
        payloadEnPantalla: actual.payloadEnPantalla,
      })

      if (canceladoRef.current) return

      if (!resultado.cobertura) {
        setFase('sin_cobertura')
        return
      }

      setPartes(resultado.partes)
      setSinEspacioAlBajar(
        Boolean(
          resultado.partes &&
            (resultado.partes.app.sinEspacio ||
              resultado.partes.mision.sinEspacio ||
              resultado.partes.mapa.sinEspacio)
        )
      )
      // El de ahora, no el de cuando empezó: mientras bajaba pudo llegar la hora de salida.
      argsRef.current.alTerminar(resultado, sola)
      setFase(resultado.faltan.length > 0 ? 'fallo' : 'listo')

      // Con lo bajado, cuánto ocupa y cuánto queda.
      await medirEspacio(false)
    } catch {
      if (!canceladoRef.current) setFase('fallo')
    } finally {
      corriendoRef.current = false
      if (reabiertaRef.current) {
        reabiertaRef.current = false
        void ejecutar()
      }
    }
  }, [medirEspacio])

  const seguirSola = sinEspacioAlBajar ? null : args.seguirSola ?? null
  useEffect(() => {
    if (!seguirSola) return undefined
    let vivo = true
    void seguirBajando({ siempre: seguirSola === 'siempre', cancelado: () => !vivo, ronda: () => ejecutar(true) })
    return () => {
      vivo = false
    }
  }, [seguirSola, ejecutar])

  const abrir = useCallback(() => {
    setAbierta(true)
    reabiertaRef.current = corriendoRef.current && canceladoRef.current
    void ejecutar()
    // Si el micrófono ya estaba concedido no hace falta volver a pedirlo.
    void (async () => {
      try {
        const estado = await navigator.permissions?.query({ name: 'microphone' as PermissionName })
        if (estado?.state === 'granted') setMicrofono('ok')
      } catch {
        // Sin Permissions API para el micrófono: se pedirá con el botón.
      }
    })()
  }, [ejecutar])

  const cerrar = useCallback(() => {
    canceladoRef.current = true
    reabiertaRef.current = false
    setAbierta(false)
    setFase('idle')
  }, [])

  const pedirMicrofono = useCallback(async () => {
    setMicrofono('pidiendo')
    // Sin esto, el aviso del sistema quita el foco a la pestaña y el anti-trampas
    // lo cuenta como una salida (+30 s).
    avisarPeticionDePermisoPropia()

    try {
      const flujo = await navigator.mediaDevices?.getUserMedia({ audio: true })
      if (!flujo) throw new Error('sin micrófono')
      // Sólo se quería el permiso: se suelta en el acto.
      flujo.getTracks().forEach((pista) => pista.stop())
      setMicrofono('ok')
    } catch {
      setMicrofono('error')
    }
  }, [])

  const pedirEspacio = useCallback(() => medirEspacio(true), [medirEspacio])

  return {
    abierta,
    fase,
    partes,
    microfono,
    espacio,
    instalada,
    sinEspacioAlBajar,
    abrir,
    cerrar,
    reintentar: useCallback(() => void ejecutar(), [ejecutar]),
    pedirMicrofono,
    pedirEspacio,
  }
}
