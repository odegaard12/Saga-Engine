import type { TipoDeNodoNuevo } from './tipoDeNodo'

/**
 * La ventanita «¿Qué va aquí?» (28/12): el tipo de un nodo se elige una sola vez y en un solo sitio, también al añadirlo
 * desde la barra o al cambiarle el tipo a uno que ya está. Tocar un tipo ES crear; cerrarla («Cancelar», Escape o pulsar
 * fuera) no deja rastro. Sin `lat`/`lon`, el nodo nace en el centro de la ruta.
 */
export type NodoPorCrear = {
  lat?: number
  lon?: number
  clientX: number
  clientY: number
}

export const TIPOS_DE_NODO_NUEVO: Array<{ id: TipoDeNodoNuevo; icono: string; titulo: string; nota: string }> = [
  { id: 'llegada', icono: 'llegar_y_escanear', titulo: 'Llegada o pista', nota: 'Llegar y leer' },
  { id: 'minijuego', icono: 'juegos', titulo: 'Juego', nota: 'Se elige cuál después' },
  { id: 'coleccionable', icono: 'desafio', titulo: 'Coleccionable', nota: 'Se recoge al pasar cerca' },
  { id: 'qr', icono: 'plantillas', titulo: 'Tarjeta QR', nota: 'Hay que escanear un papel' },
]

/** El único sitio que crea. Sin ventanita abierta no hace nada. Devuelve si creó. */
export function confirmarNodoPorCrear(
  pendiente: NodoPorCrear | null,
  tipo: TipoDeNodoNuevo,
  crear: (lat: number | undefined, lon: number | undefined, tipo: TipoDeNodoNuevo) => void
): boolean {
  if (!pendiente) return false
  crear(pendiente.lat, pendiente.lon, tipo)
  return true
}
