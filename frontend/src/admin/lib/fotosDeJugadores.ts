import { useSyncExternalStore } from 'react'
import { httpErrorFrom } from './adminApi'

/**
 * 7/12: la foto de perfil de un jugador en el panel. El organizador la cambia o la quita desde su ficha (campo y editor)
 * por `POST /api/admin/jugador/foto`; el servidor devuelve la URL nueva (`/api/admin/foto/<id>?v=huella`) y aquí se
 * guarda para que la lista, el mapa y la ficha la pinten ya, sin recargar todo el panel. La vista general la traerá
 * igual en el siguiente sondeo. Una ficha sin guardar con foto nueva (data URL) manda sobre esto.
 */
const cambios = new Map<string, string>()
const oyentes = new Set<() => void>()
let version = 0

function avisar(): void {
  version += 1
  oyentes.forEach((o) => o())
}

/** Pone (o, con '', quita) la foto vigente de un jugador. */
export function recordarFoto(id: string, url: string): void {
  cambios.set(id, url)
  avisar()
}

/** La foto a pintar: la cambiada aquí si la hay, si no la del perfil. Una foto nueva sin guardar (`data:`) no se pisa. */
export function fotoVigente(id: string, deLaFicha: unknown): string {
  const base = String(deLaFicha ?? '')
  if (base.startsWith('data:')) return base
  return cambios.has(id) ? (cambios.get(id) as string) : base
}

export function useFotosCambiadas(): number {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o)
      return () => oyentes.delete(o)
    },
    () => version
  )
}

type Respuesta = { status: string; avatar_url?: string; tiene_foto?: boolean }

/** Cambia la foto (data URL) o la quita (''). Lanza con el texto del servidor si no se pudo. */
export async function ponerFotoDeJugador(profileId: string, foto: string): Promise<string> {
  const res = await fetch('/api/admin/jugador/foto', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile_id: profileId, foto }),
  })
  if (!res.ok) throw await httpErrorFrom(res)
  const r = (await res.json()) as Respuesta
  const url = r.tiene_foto ? String(r.avatar_url || '') : ''
  recordarFoto(profileId, url)
  return url
}

/** La foto de ahora como data URL, para poder devolverla con «Deshacer». '' si no tiene (o no se pudo leer). */
export async function leerFotoActual(url: string): Promise<string> {
  if (!url) return ''
  if (url.startsWith('data:')) return url
  try {
    const res = await fetch(url, { credentials: 'same-origin' })
    if (!res.ok) return ''
    const blob = await res.blob()
    return await new Promise<string>((ok, mal) => {
      const l = new FileReader()
      l.onload = () => ok(String(l.result || ''))
      l.onerror = () => mal(l.error)
      l.readAsDataURL(blob)
    })
  } catch {
    return ''
  }
}
