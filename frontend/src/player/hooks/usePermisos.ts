import { useEffect, useRef, useState } from 'react'
import { puedePedirOtroPermiso } from './permisosDeEntrada'
import { avisarPeticionDePermisoPropia } from '../utils/permissionPromptGuard'
import { reprogramarParte } from '../offline/parteDePreparacion'

/**
 * Los permisos que la ruta necesita: cámara y movimiento.
 *
 * Salido de `PlayerApp.tsx` como tercera tajada.
 *
 * ⚠️ **Cada uno por su lado, y esto ya costó una tarde.** Iban juntos: se pedían
 * los dos de golpe y sólo se daban por buenos si los dos salían bien. Conceder
 * el movimiento no quitaba la fila porque la cámara había fallado, y encima
 * saltaba un aviso arriba diciendo que faltaba la cámara cuando lo que acababas
 * de conceder era el movimiento. Separados, cada uno se pide con su botón y se
 * apaga en cuanto está.
 *
 * El de movimiento sólo existe en iOS. En Android y en escritorio no hay nada
 * que pedir, así que se da por concedido y se avisa al mapa para que enganche la
 * brújula; si no, en Android la brújula no arrancaba nunca porque esperaba un
 * permiso que ese sistema no pide.
 */

export type EstadoPermiso = 'idle' | 'pidiendo' | 'ok' | 'error'

/** El mapa engancha la brújula al oír esto. */
const AVISO_MOVIMIENTO = 'saga:motion-granted'

/** ¿Los sensores de movimiento ya emiten (en iOS sólo lo hacen con el permiso dado)? Espera `ms` al primer evento. */
function hayEventosDeMovimiento(ms = 1200): Promise<boolean> {
  return new Promise((resolver) => {
    const fin = (v: boolean) => {
      window.clearTimeout(id)
      window.removeEventListener('deviceorientation', alEmitir)
      window.removeEventListener('devicemotion', alEmitir)
      resolver(v)
    }
    const alEmitir = () => fin(true)
    const id = window.setTimeout(() => fin(false), ms)
    window.addEventListener('deviceorientation', alEmitir)
    window.addEventListener('devicemotion', alEmitir)
  })
}

function iosPideMovimiento(): boolean {
  const Orientacion = window.DeviceOrientationEvent as
    | { requestPermission?: unknown }
    | undefined

  return typeof Orientacion?.requestPermission === 'function'
}

/**
 * Lo que el jugador ya concedió se recuerda en el móvil.
 *
 * En iPhone no hay forma de preguntar si la cámara está concedida sin
 * pedirla, y el permiso de movimiento exige un toque en cada sesión: la
 * tarjeta de "antes de salir" salía SIEMPRE, con todo concedido, y el
 * jugador tenía que volver a pulsar "Permitir" cada vez que abría la app.
 * Con la memoria, lo concedido una vez se da por concedido; si el sistema
 * lo retiró, el uso real (hacer la foto, la brújula) lo volverá a pedir.
 */
const CLAVE_CAMARA = 'saga:permiso:camara'
const CLAVE_MOVIMIENTO = 'saga:permiso:movimiento'
const CLAVE_MICROFONO = 'saga:permiso:microfono'

/**
 * 28/12 (el dueño: «¿por qué los permisos se piden siempre?»): la cámara y el micrófono dados se recuerdan en el móvil, no sólo
 * mientras la app está abierta. Si el sistema los retiró, `permissions.query` dice «denied» y se olvidan (ver `comprobar`), y si
 * aun así falta, se pide al usarlos. El de movimiento es distinto: iOS lo olvida al cerrar la app, así que vale por sesión; lo
 * que se guarda en el móvil es que ya se dio otra vez, para decir por qué vuelve a salir.
 */
const almacen = (clave: string) => (clave === CLAVE_MOVIMIENTO ? window.sessionStorage : window.localStorage)

function recordado(clave: string, donde?: Storage): boolean {
  try {
    return (donde ?? almacen(clave)).getItem(clave) === 'ok'
  } catch {
    return false
  }
}

function olvidar(clave: string) {
  try {
    almacen(clave).removeItem(clave)
  } catch {
    // Sin almacenamiento: no había nada que olvidar.
  }
}

function recordar(clave: string) {
  try {
    almacen(clave).setItem(clave, 'ok')
    if (clave === CLAVE_MOVIMIENTO) window.localStorage.setItem(clave, 'ok')
  } catch {
    // Sin almacenamiento (modo privado): se pedirá otra vez, sin más.
  }
  reprogramarParte() // 30/11: el parte de preparación lleva los permisos
}

/**
 * `faltaLaUbicacion`: la lleva `useGpsDelJugador`. Entra en `pendientes`, que es lo que mira el velo de la carga.
 */
export function usePermisos(faltaLaUbicacion = false) {
  // 14/12: lo que ya se sabe sin esperar (lo recordado, si el navegador pide el movimiento) desde el primer render: con eso la
  // pantalla de carga reserva la tarjeta desde el primer fotograma (`probables`) y la cuenta rara vez cambia después.
  const [camara, setCamara] = useState<EstadoPermiso>(() => (recordado(CLAVE_CAMARA) ? 'ok' : 'idle'))
  const [movimiento, setMovimiento] = useState<EstadoPermiso>(() => (iosPideMovimiento() ? 'idle' : 'ok'))
  /**
   * El micrófono, para los nodos de audio (`AudioChallengeRuntime`). Se pide en
   * la preparación, con su botón, y no al abrir el nodo en el monte: el aviso
   * del sistema en pleno reto quitaba el foco a la página y el anti-trampas
   * podía leerlo como una salida. Quien pinta la tarjeta decide si lo enseña
   * (sólo si la ruta tiene un nodo de audio).
   */
  const [microfono, setMicrofono] = useState<EstadoPermiso>('idle')
  const [movimientoDeAntes] = useState(() => recordado(CLAVE_MOVIMIENTO, window.localStorage))

  /**
   * "No que ponga cuatro y despues ponga dos."
   *
   * `camara` y `movimiento` arrancan en `idle` -que cuenta como pendiente- y
   * el chequeo de si YA estaban concedidos es asincrono: la primera pintura
   * los contaba a los dos como pendientes, y un instante despues -a veces un
   * solo fotograma, a veces unos milisegundos- se corregian a "ok" si ya
   * estaban dados. Eso es exactamente el parpadeo "4 permisos, luego 2".
   *
   * `comprobado` se queda en falso hasta que la comprobacion ha terminado.
   * Quien pinta la tarjeta espera a esto para su primer render, asi que
   * cuando aparece ya sabe la cuenta de verdad y no hay nada que corregir
   * despues.
   */
  const [comprobado, setComprobado] = useState(false)

  /** El jugador cerró la tarjeta de preparación: no vuelve a salir sola. */
  const [prepCerrada, setPrepCerrada] = useState(false)

  /** 08/12: un solo aviso del sistema a la vez (ver `puedePedirOtroPermiso`). */
  const enCursoRef = useRef(false)

  async function pedirCamara() {
    if (!puedePedirOtroPermiso(enCursoRef.current)) return
    enCursoRef.current = true
    setCamara('pidiendo')
    avisarPeticionDePermisoPropia()

    try {
      const stream = await navigator.mediaDevices?.getUserMedia({
        video: { facingMode: 'environment' },
      })

      if (!stream) throw new Error('sin cámara')

      // Sólo se quería el permiso: la cámara se suelta en el acto. Dejarla
      // abierta gasta batería y deja el piloto encendido, que asusta.
      stream.getTracks().forEach((track) => track.stop())
      setCamara('ok')
      recordar(CLAVE_CAMARA)
    } catch {
      olvidar(CLAVE_CAMARA)
      setCamara('error')
    } finally {
      enCursoRef.current = false
    }
  }

  async function pedirMicrofono() {
    if (!puedePedirOtroPermiso(enCursoRef.current)) return
    enCursoRef.current = true
    setMicrofono('pidiendo')
    avisarPeticionDePermisoPropia()

    try {
      const stream = await navigator.mediaDevices?.getUserMedia({ audio: true })

      if (!stream) throw new Error('sin micrófono')

      // Sólo se quería el permiso: el micrófono se suelta en el acto, que si no
      // queda el indicador del sistema encendido todo el rato.
      stream.getTracks().forEach((track) => track.stop())
      setMicrofono('ok')
      recordar(CLAVE_MICROFONO)
    } catch {
      olvidar(CLAVE_MICROFONO)
      setMicrofono('error')
    } finally {
      enCursoRef.current = false
    }
  }

  async function pedirMovimiento() {
    if (!puedePedirOtroPermiso(enCursoRef.current)) return
    setMovimiento('pidiendo')

    const Orientacion = window.DeviceOrientationEvent as
      | (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> })
      | undefined

    // Android y escritorio: no hay permiso que pedir, va directo.
    if (!Orientacion || typeof Orientacion.requestPermission !== 'function') {
      setMovimiento('ok')
      window.dispatchEvent(new CustomEvent(AVISO_MOVIMIENTO))
      return
    }

    avisarPeticionDePermisoPropia()
    enCursoRef.current = true

    try {
      const concedido = (await Orientacion.requestPermission()) === 'granted'
      setMovimiento(concedido ? 'ok' : 'error')
      if (concedido) {
        recordar(CLAVE_MOVIMIENTO)
        window.dispatchEvent(new CustomEvent(AVISO_MOVIMIENTO))
      }
    } catch {
      setMovimiento('error')
    } finally {
      enCursoRef.current = false
    }
  }

  // Si ya estaban concedidos de antes, no se molesta al jugador.
  useEffect(() => {
    let cancelado = false

    async function comprobar() {
      // Donde no hace falta permiso de movimiento se da por hecho y se engancha.
      if (!iosPideMovimiento() && !cancelado) {
        setMovimiento('ok')
        window.dispatchEvent(new CustomEvent(AVISO_MOVIMIENTO))
      } else if (recordado(CLAVE_MOVIMIENTO) && !cancelado) {
        /**
         * iPhone con el movimiento recordado de esta sesión. 12/12 («al final vuelve a pedir un permiso que ya había
         * dado»): antes se daba por bueno y la petición real se colaba en el PRIMER toque tras la carga; si iOS ya no
         * lo tenía concedido (cada apertura de la app lo olvida), salía el aviso del sistema suelto al final. Ahora se
         * mira si los sensores ya emiten (iOS no emite nada sin permiso): si emiten, está dado y no se pide nada; si no,
         * la fila sale pendiente y se pide UNA vez, desde su botón, con el resto de permisos al empezar la carga.
         */
        if (await hayEventosDeMovimiento()) {
          if (!cancelado) {
            setMovimiento('ok')
            window.dispatchEvent(new CustomEvent(AVISO_MOVIMIENTO))
          }
        } else {
          olvidar(CLAVE_MOVIMIENTO)
        }
      }

      // Cámara recordada: no se molesta. Si el sistema la retiró, la foto
      // la volverá a pedir en su momento.
      if (recordado(CLAVE_CAMARA) && !cancelado) setCamara('ok')
      if (recordado(CLAVE_MICROFONO) && !cancelado) setMicrofono('ok')

      if (typeof navigator === 'undefined' || !navigator.permissions?.query) return

      try {
        const estado = await navigator.permissions.query({ name: 'camera' as PermissionName })
        if (cancelado) return
        if (estado.state === 'granted') {
          setCamara('ok')
        } else if (estado.state === 'denied' || !recordado(CLAVE_CAMARA)) {
          // 20/11: sólo «denegada» borra la memoria. En el iPhone el permiso es por sesión y `query` dice «prompt»
          // aunque se diese: se olvidaba y la tarjeta volvía a pedir la cámara en CADA entrada. Con «prompt» y
          // recordada, se queda dada: si iOS vuelve a preguntar, lo hará al usarla, desde el toque del jugador.
          if (estado.state === 'denied') olvidar(CLAVE_CAMARA)
          setCamara('idle')
        }
      } catch {
        // Navegador sin Permissions API para la cámara: se queda pendiente y
        // se pedirá con el botón. No es un error.
      }

      try {
        const estado = await navigator.permissions.query({ name: 'microphone' as PermissionName })
        if (cancelado) return
        if (estado.state === 'granted') {
          setMicrofono('ok')
        } else if (estado.state === 'denied' || !recordado(CLAVE_MICROFONO)) {
          if (estado.state === 'denied') olvidar(CLAVE_MICROFONO)
          setMicrofono('idle')
        }
      } catch {
        // Igual que con la cámara: sin Permissions API se pide con el botón.
      }
    }

    comprobar().finally(() => {
      if (!cancelado) setComprobado(true)
    })

    return () => {
      cancelado = true
    }
  }, [])

  /**
   * ¿Queda algo que pedir antes de salir al monte?
   *
   * Se calcula AQUI y no dentro del render del juego porque quien lo
   * necesita es el velo de la pantalla de carga, que se decide mucho antes
   * de que exista `payload`. Mientras esto sea cierto, la carga NO se funde:
   * los permisos se piden encima de ella, y lo que aparece al fundirse ya es
   * el mapa hecho. Antes se pedian despues, y se veia el mapa en blanco por
   * detras de la tarjeta.
   */
  /**
   * Con `!comprobado` delante: mientras la comprobacion asincrona de
   * camara/movimiento no ha terminado, esto se cuenta como "no pendiente" a
   * proposito -no como "ya concedido"-. Es lo que hace que la tarjeta no
   * llegue a pintarse con la cuenta vieja: para cuando `comprobado` pasa a
   * true, `camara`/`movimiento` YA tienen su valor de verdad,
   * asi que el primer render que se ve es el definitivo, sin correccion
   * despues.
   */
  const probables = !prepCerrada && (faltaLaUbicacion || movimiento !== 'ok' || camara !== 'ok')
  const pendientes = comprobado && probables

  return {
    camara,
    movimiento,
    microfono,
    movimientoDeAntes,
    comprobado,
    prepCerrada,
    pendientes,
    /** 14/12: lo que `pendientes` será, según lo sabido antes de comprobar (para no esperar a la comprobación para reservar la tarjeta). */
    probables,
    setPrepCerrada,
    pedirCamara,
    pedirMovimiento,
    pedirMicrofono,
  }
}
