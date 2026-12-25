import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { fetchFieldProofs } from '../../shared/api'
import type { FieldProof } from '../../types/player'
import {
  bajarCalidadCompleta,
  cacheFieldProofs,
  getCachedFieldProofs,
  olvidarFotosPersonales,
  olvidarFotosRetiradas,
} from '../offline/fieldProofCache'
import { idsDeFotosPendentes, listarFotosPendentes } from '../offline/localFirst'
import { sinCoberturaAhora } from '../offline/redEstado'
import { usePlayerStore } from '../store/usePlayerStore'

/**
 * Las fotos de campo: las que están en el servidor y las que van de camino.
 *
 * Salido de `PlayerApp.tsx`, que hacía a la vez el GPS, la sincronización, la
 * cámara, la interfaz y el arranque de los minijuegos en 2 700 líneas. En un
 * fichero así no se ve dónde acaban los hooks, y eso ya costó una caída en
 * producción: un `useRef` colocado después de un `return` temprano tiró la
 * aplicación entera con el error 310 de React.
 *
 * Aquí dentro hay dos listas y no una, y ése es el detalle que importa:
 *
 * - Las del **servidor**, que son las que han subido.
 * - Las **pendientes**, guardadas en el móvil mientras no hay cobertura.
 *
 * Se pintan las dos juntas. Sin las pendientes, el jugador hace una foto en el
 * monte, no la ve por ningún lado y da por hecho que ha fallado. Y en cuanto
 * una sube hay que quitarla de la lista de pendientes en el acto, o se queda
 * contada dos veces —«fotos de campo 1/2», la misma foto repetida.
 */
export function useFotosDeCampo(user: string) {
  const [delServidor, setDelServidor] = useState<FieldProof[]>([])
  const [pendientes, setPendientes] = useState<FieldProof[]>([])

  // Lo que hay pintado: jugador e ids. Vacía si alguna no tenía dónde ponerse (se vuelve a mirar).
  const firmaRef = useRef('')
  const repasarPendientes = useCallback(async (quen: string, forzar = false) => {
    // 24/12: esto corre cada 30 s. Si las pendientes son las mismas, ni se leen (son la foto entera) ni se repinta.
    const ids = await idsDeFotosPendentes().catch(() => null)
    if (!ids) return
    const firma = `${quen}|${ids.join()}`
    if (!forzar && firma === firmaRef.current) return
    // Una lectura que falla (en iPhone, al volver de segundo plano) no es «no hay fotos»: se queda lo pintado y se reintenta.
    const guardadas = await listarFotosPendentes(quen).catch(() => null)
    if (!guardadas) return
    // Una foto hecha sin GPS no trae coordenadas (el servidor le pondrá la
    // última posición en vivo al subir). Mientras espera se pinta en la última
    // posición conocida; sin ninguna, no va al mapa (no hay dónde ponerla).
    const ultima = usePlayerStore.getState().gpsPosition

    const colocadas = guardadas.flatMap((f) => {
      const lat = typeof f.lat === 'number' ? f.lat : ultima?.lat
      const lon = typeof f.lon === 'number' ? f.lon : ultima?.lon
      if (typeof lat !== 'number' || typeof lon !== 'number') return []
      return [
        {
          id: f.id,
          user: quen,
          stage_id: f.stage_id,
          stage_title: f.stage_title,
          lat,
          lon,
          note: f.note,
          // El mapa pinta la miniatura (200 px), no la foto entera de 12 Mpx. 24/12: y con ella la entera no se queda
          // aquí (4-10 MB cada una, en memoria toda la ruta): el visor la lee al abrirla (`enteraDeLaPendiente`).
          image_url: f.miniatura_data_url ? '' : f.image_data_url,
          thumbnail_url: f.miniatura_data_url || undefined,
          created_at: Date.now(),
          // 'fallida': el servidor no la aceptará nunca (ver decidirTrasSubida).
          status: f.fallida ? 'fallida' : 'subindo',
        },
      ]
    })
    firmaRef.current = colocadas.length === guardadas.length ? firma : ''
    setPendientes((antes) => (antes.length || colocadas.length ? colocadas : antes))
  }, [])

  const refrescar = useCallback(async () => {
    const payload = await fetchFieldProofs(user)
    setDelServidor(Array.isArray(payload.proofs) ? payload.proofs : [])
    // Las que ya subieron se borran del almacén local, así que esto las quita
    // de pendientes sin tener que emparejarlas con nada.
    void repasarPendientes(user)
    return payload
  }, [user, repasarPendientes])

  // Quien llama necesita poder refrescar desde sitios que se declaran antes.
  const refrescarRef = useRef(refrescar)
  refrescarRef.current = refrescar

  useEffect(() => {
    let cancelado = false
    let intervalo: number | null = null

    async function cargar() {
      // Con la pantalla apagada no se piden: son fotos que nadie está mirando,
      // y en una ruta de tres horas eso son 240 peticiones por hora tiradas.
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return
      }
      // 25/10: tampoco si el último intento falló hace poco (cada petición con una barra despierta la radio para nada).
      if ((typeof navigator !== 'undefined' && navigator.onLine === false) || sinCoberturaAhora()) {
        if (!cancelado) setDelServidor(getCachedFieldProofs(user).proofs)
        return
      }

      try {
        const payload = await fetchFieldProofs(user)
        const fotos = Array.isArray(payload.proofs) ? payload.proofs : []

        // La lista se guarda (es texto y poco); las FOTOS no: bajarlas de nuevo
        // cada 15 s, todas y sin mirar cuáles estaban, era descarga de fondo en
        // plena partida. Se guardan en la pantalla de carga o «Prepararse», y las
        // nuevas que aparecen jugando las cachea el service worker al pintarlas.
        cacheFieldProofs(user, fotos)
        // Y las que ya no están (borradas o purgadas) dejan de verse sin cobertura.
        void olvidarFotosRetiradas(fotos)

        if (!cancelado) setDelServidor(fotos)
        // La calidad completa baja después, sola: con buena red y batería, una a una y las más cercanas primero.
        void bajarCalidadCompleta(fotos, { desde: usePlayerStore.getState().gpsPosition, cancelado: () => cancelado })
      } catch (error) {
        // 11/11: el servidor dice que este móvil ya no tiene acceso (401 clave de misión, 403 sesión): las fotos
        // guardadas dejan de verse. Sólo con esa respuesta en la mano; sin red se siguen viendo.
        const status = (error as { status?: number } | null)?.status
        const detalle = (error as { detail?: string } | null)?.detail
        // 13/11: un 403 sólo vale si es de sesión (o jugador desconocido): un filtro de origen o el WAF de Cloudflare
        // también dan 403 y no son «ya no tienes acceso».
        if (status === 401 || (status === 403 && (detalle === 'player session required' || detalle === 'unknown player'))) {
          void olvidarFotosPersonales()
          cacheFieldProofs(user, [])
          if (!cancelado) setDelServidor([])
          return
        }
        // Sin cobertura se pintan las últimas conocidas, no una galería vacía.
        const guardadas = getCachedFieldProofs(user)
        if (!cancelado) setDelServidor(guardadas.proofs)
      }
    }

    void cargar()
    // 19/10: era cada 15 s. Las propias se piden al subirlas (`refrescar`); esto sólo trae las de los demás, y con
    // poca cobertura cada petición despierta la radio: una por minuto basta.
    // 25/10: cada 2 min (la petición ya sale casi siempre con 304), y al volver a mirar la app se actualiza enseguida.
    intervalo = window.setInterval(cargar, 120000)
    const alVolver = () => {
      if (document.visibilityState === 'visible') void cargar()
    }
    document.addEventListener('visibilitychange', alVolver)

    return () => {
      document.removeEventListener('visibilitychange', alVolver)
      cancelado = true
      if (intervalo !== null) window.clearInterval(intervalo)
    }
  }, [user])

  /**
   * Cuando una foto guardada termina de subir, se quitan las dos listas.
   *
   * Se pintaba la copia local mientras esperaba y la del servidor cuando
   * llegaba: sin este aviso quedaban las dos a la vez.
   */
  useEffect(() => {
    function alSubir() {
      void repasarPendientes(user, true)
      void refrescarRef.current()
    }

    window.addEventListener('saga:foto-subida', alSubir)
    window.addEventListener('saga:foto-fallida', alSubir)
    return () => {
      window.removeEventListener('saga:foto-subida', alSubir)
      window.removeEventListener('saga:foto-fallida', alSubir)
    }
  }, [user, repasarPendientes])

  /**
   * Lo que se pinta: primero lo que va de camino, después lo que ya subió.
   * Con `useMemo` (auditoría 23/10): una lista nueva en cada render hacía que el
   * mapa volviera a volcar la capa de fotos con cada dato del GPS.
   */
  const todas = useMemo(() => [...pendientes, ...delServidor], [pendientes, delServidor])

  return {
    todas,
    delServidor,
    pendientes,
    setDelServidor,
    repasarPendientes,
    refrescar,
  }
}
