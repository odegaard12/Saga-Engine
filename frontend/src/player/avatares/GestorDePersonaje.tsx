import { Suspense, useCallback, useEffect, useState } from 'react'
import { lazySeguro } from '../../shared/lazySeguro'
import { PantallaDeCarga } from '../components/PantallaDeCarga'
import { cargaInicial } from '../offline/motorDeCarga'
import { fetchEstadoPersonaje } from '../../shared/api'
import { getLocale } from '../../i18n'
import { clavesOcupadas, leerEstadoDePersonaje } from './avatarConfig'
import { avatarLocal, guardarPersonaje } from './elegirPersonaje'
import { comprarSinRed, leerCompras } from '../avatares3d/mixamo/desbloqueosTienda'
import { useEstrellas } from '../avatares3d/mixamo/useEstrellas'
import { subir } from '../offline/cola'
import {
  aspectoPorDefecto,
  configDeAspecto,
  partsAAspecto,
  type Aspecto,
  type Conjunto,
} from '../avatares3d/mixamo/catalogo'
import { idiomaDeTienda, TEXTOS_TIENDA } from '../avatares3d/mixamo/textosTienda'
import {
  bloqueadasDeAspecto,
  EVENTO_DESBLOQUEOS,
  leerCopia,
  marcarVisto,
  pedirDesbloqueos,
  type Desbloqueos,
} from '../avatares3d/mixamo/desbloqueosTienda'
import type { Personaje } from './personajes'

/** ¿El fallo es por no tener red? (y no por un servidor lento o que contesta con error). */
export function esFaltaDeRed(error: unknown, enLinea: boolean | undefined = typeof navigator === 'undefined' ? undefined : navigator.onLine): boolean {
  return enLinea === false || error instanceof TypeError
}

const TiendaDeRopa = lazySeguro(() => import('../avatares3d/mixamo/TiendaDeRopa'))

/** Aviso a toda la app (el mapa redibuja tu muñeco) cuando eliges uno. El detalle es la configuración entera. */
export const EVENTO_PERSONAJE_ELEGIDO = 'saga:personaje-elegido'
/** Quien quiera abrir la tienda de ropa (el botón redondo, Herramientas) lo pide con esto. */
export const EVENTO_ELEGIR_PERSONAJE = 'saga:elegir-personaje'
/** Tocarte en el mapa con tu avatar 3D a la vista: el menú de gestos. */
export const EVENTO_MENU_DE_GESTOS = 'saga:menu-de-gestos'
/** Hacer un gesto (detalle: el nombre del clip `ge__*`). */
export const EVENTO_GESTO = 'saga:gesto'
/** La hoja del menú de gestos se abrió (detalle `{ alto }` en px) o se cerró (`alto: 0`): el mapa deja sitio. */
export const EVENTO_HOJA_DE_GESTOS = 'saga:hoja-de-gestos'

/**
 * Quien decide qué se guarda al elegir aspecto: pregunta al servidor qué está
 * ocupado, enseña la tienda de ropa, guarda al pulsar «Listo» y, si en medio otro
 * jugador se adelantó (409), lo avisa, refresca lo ocupado y deja elegir otro.
 * La unicidad es por la configuración ENTERA (personaje, colores, complementos).
 *
 * `primera`: antes de la pantalla de carga, a pantalla completa y sin cancelar
 * (si no hay cobertura se puede elegir igual y se sube luego).
 * `cambiar`: desde el botón de la camiseta, Herramientas o el menú de tu avatar;
 * se puede cancelar.
 */
export function GestorDePersonaje({
  usuario,
  modo,
  alTerminar,
}: {
  usuario: string
  modo: 'primera' | 'cambiar'
  /** Ya no se usa (el color de la hoja sale del tema); sigue aquí para no romper quien lo pasa. */
  color?: string
  /** Ya no se usa: el aspecto de partida sale de lo guardado. */
  actual?: Personaje | null
  alTerminar: (elegido: Personaje | null) => void
}) {
  const locale = getLocale()
  const t = TEXTOS_TIENDA[idiomaDeTienda(locale)]
  const [ocupadas, setOcupadas] = useState<Set<string>>(new Set())
  const [enUso, setEnUso] = useState<Record<string, number>>({})
  // El aspecto de partida es el de este móvil (o el de por defecto): la tienda sale ya, sin esperar al servidor.
  const [inicial] = useState<Aspecto>(
    () => partsAAspecto(avatarLocal(usuario)?.parts) ?? aspectoPorDefecto(usuario)
  )
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [sinCobertura, setSinCobertura] = useState(false)
  // El vestuario desbloqueable: la copia del móvil al instante y lo del servidor en cuanto llegue.
  const [desbloqueos, setDesbloqueos] = useState<Desbloqueos | null>(() => leerCopia(usuario))
  useEffect(() => {
    let vivo = true
    void pedirDesbloqueos(usuario).then((d) => vivo && d && setDesbloqueos(d))
    const alLlegar = (ev: Event) => {
      const d = (ev as CustomEvent<Desbloqueos>).detail
      if (d) setDesbloqueos(d)
    }
    window.addEventListener(EVENTO_DESBLOQUEOS, alLlegar)
    // 27/11: con la tienda abierta, lo que regala el organizador (o se gana) se ve sin cerrarla: antes seguía con su
    // candado hasta la siguiente apertura (el aviso del mapa sólo pregunta cada 5 min).
    const mirar = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) void pedirDesbloqueos(usuario)
    }
    const reloj = window.setInterval(mirar, 30_000)
    document.addEventListener('visibilitychange', mirar)
    return () => {
      vivo = false
      window.clearInterval(reloj)
      document.removeEventListener('visibilitychange', mirar)
      window.removeEventListener(EVENTO_DESBLOQUEOS, alLlegar)
    }
  }, [usuario])
  /** Al salir de la tienda, lo nuevo que se ha visto deja de ser «nuevo». */
  const verNuevos = useCallback(() => {
    if (desbloqueos?.activos && desbloqueos.nuevos.length)
      void marcarVisto(usuario, { claves: desbloqueos.nuevos })
  }, [desbloqueos, usuario])
  // 30/10: Atrás de Android cierra la tienda (como su ×). 4/11: lo lleva la propia tienda (TiendaDeRopa), con su salida.

  // 30/11: confirmadas y sin confirmar; lo comprado sin red ya cuenta como tuyo mientras sube.
  const estrellas = useEstrellas(usuario, desbloqueos)
  /** Compra con estrellas una pieza bloqueada, con o sin red (va a la cola y el servidor la confirma). */
  const comprar = useCallback(
    (clave: string, conjunto?: Conjunto) => comprarSinRed(usuario, clave, conjunto),
    [usuario]
  )

  const refrescar = useCallback(async () => {
    try {
      const estado = leerEstadoDePersonaje(await fetchEstadoPersonaje(usuario))
      if (!estado) return
      setOcupadas(clavesOcupadas(estado.taken))
      setEnUso(estado.enUso)
    } catch (error) {
      // Sin respuesta: se puede elegir igual y el servidor dirá la última palabra.
      // 4/11: «Sin cobertura» sólo si de verdad no hay red (el navegador lo sabe, o la petición ni salió: TypeError).
      // Un servidor lento (el corte de 2,5 s) o un error HTTP no es falta de cobertura: no se avisa de nada.
      if (esFaltaDeRed(error)) setSinCobertura(true)
    }
  }, [usuario])

  useEffect(() => {
    void refrescar()
  }, [refrescar])

  const confirmar = useCallback(
    async (aspecto: Aspecto) => {
      if (guardando) return
      setGuardando(true)
      setMensaje(null)
      const config = configDeAspecto(aspecto)
      // Lo comprado sin confirmar sube antes que el aspecto que lo lleva (si no, el servidor diría «bloqueado»).
      if (leerCompras(usuario).length) await subir(usuario).catch(() => undefined)
      const resultado = await guardarPersonaje(usuario, config)
      setGuardando(false)
      if (resultado === 'ocupado') {
        // 409: o lo tiene otro, o algo aún no está desbloqueado (la copia del móvil iba atrasada).
        const d = await pedirDesbloqueos(usuario, 4000, true)
        if (d) setDesbloqueos(d)
        setMensaje(
          bloqueadasDeAspecto(aspecto, d).length ? t.bloqueadoTrasGuardar : t.ocupadoTrasGuardar
        )
        await refrescar()
        return
      }
      if (resultado === 'pendiente') setSinCobertura(true)
      window.dispatchEvent(new CustomEvent(EVENTO_PERSONAJE_ELEGIDO, { detail: config }))
      verNuevos()
      alTerminar(config.character)
    },
    [guardando, usuario, refrescar, alTerminar, t, verNuevos]
  )

  return (
    // 20/11: mientras baja el código de la tienda 3D se veía una pantalla azul vacía ~3 s tras pulsar tu nombre:
    // ahora sigue la pantalla de carga de SAGA hasta que sale «Elige tu personaje».
    // 21/11: sólo la primera vez. Desde el mapa la pantalla de carga se colaba un fotograma entre el mapa y la tienda
    // (medido: un destello de «Preparando tu partida»); el paquete ya está bajado y la tienda entra con su fundido.
    <Suspense fallback={modo === 'primera' ? <PantallaDeCarga partes={cargaInicial()} modo="entrada" /> : null}>
      <TiendaDeRopa
        pleno={modo === 'primera'}
        aspectoInicial={inicial}
        ocupadas={ocupadas}
        enUso={enUso}
        guardando={guardando}
        mensaje={mensaje}
        sinCobertura={sinCobertura}
        desbloqueos={estrellas.estado}
        estrellas={estrellas}
        alComprar={comprar}
        alConfirmar={(a) => void confirmar(a)}
        alCancelar={
          modo === 'cambiar'
            ? () => {
                verNuevos()
                alTerminar(null)
              }
            : undefined
        }
      />
    </Suspense>
  )
}

export default GestorDePersonaje
