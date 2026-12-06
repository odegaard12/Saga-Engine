import { useEffect, useState } from 'react'
import { avancesYaContados, contarAvancesPendentes } from '../offline/cola'
import { sinRedAhora } from '../offline/redEstado'
import { cadaMientrasVisible } from '../../shared/cadaMientrasVisible'

/**
 * ¿Hay red, y cuántos avances esperan a subir? Para la Guía (estado «sin red»).
 *
 * «Sin red» es `sinRedAhora` (lo que dijeron las últimas peticiones, no sólo el icono). Los pendientes, la
 * misma cuenta que «Avanzado: guardar y sincronizar» (MissionPackPanel), y sólo se leen SIN red: con red suben solos
 * en segundos y la Guía no tiene nada que decir de ellos.
 */
export function useSinRed(user: string): { enLinea: boolean; pendientes: number } {
  // 05/12: desde el primer pintado, con la última cuenta conocida (ver `avancesYaContados`).
  const [estado, setEstado] = useState(() =>
    sinRedAhora() ? { enLinea: false, pendientes: avancesYaContados(user) ?? 0 } : { enLinea: true, pendientes: 0 }
  )

  useEffect(() => {
    let vivo = true
    const mirar = async () => {
      if (!sinRedAhora()) {
        if (vivo)
          setEstado((p) => (p.enLinea && p.pendientes === 0 ? p : { enLinea: true, pendientes: 0 }))
        return
      }
      // 13/11 (auditoría de batería): sólo la cola. `getOfflineMissionSummary` leía el paquete ENTERO de la misión
      // (200-500 KB con fotos) cada 5 s, justo sin cobertura, para usar un solo número: los eventos pendientes.
      // 14/11: sólo los avances de NODO, como el chip de cobertura («1 avance esperando» frente a «3 avances esperan»:
      // esta cuenta incluía también aperturas y posiciones, que suben cuando les toca y no son noticia).
      // La cola vieja de localStorage ya no se cuenta aparte: `contarAvancesPendentes` (cola.ts) la muda antes.
      const pendientes = await contarAvancesPendentes(user).catch(() => 0)
      if (vivo)
        setEstado((p) =>
          !p.enLinea && p.pendientes === pendientes ? p : { enLinea: false, pendientes }
        )
    }
    const alCambiar = () => void mirar()
    void mirar()
    const parar = cadaMientrasVisible(alCambiar, 5000)
    window.addEventListener('online', alCambiar)
    window.addEventListener('offline', alCambiar)
    return () => {
      vivo = false
      parar()
      window.removeEventListener('online', alCambiar)
      window.removeEventListener('offline', alCambiar)
    }
  }, [user])

  return estado
}
