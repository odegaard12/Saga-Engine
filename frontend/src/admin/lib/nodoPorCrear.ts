import type { TipoDeNodoNuevo } from '../components/NodePhysicalTypePanel'

/**
 * La ventanita de «crear nodo aquí» del mapa (05/12). Antes, al pulsar en el mapa salía «¿Crear nodo aquí?» y al
 * aceptar el nodo YA existía y se abría el selector de tipo, sin forma de cerrarlo. Ahora el tipo se elige en la misma
 * ventanita y no se crea nada hasta «Crear»: cerrarla (X, Escape, pulsar fuera o «Descartar») no deja rastro.
 */
export type NodoPorCrear = {
  lat: number
  lon: number
  clientX: number
  clientY: number
  tipo: TipoDeNodoNuevo | null
}

/** Los mismos cuatro tipos (y textos) que el selector de tipo de nodo, en corto. */
export const TIPOS_DE_NODO_NUEVO: Array<{ id: TipoDeNodoNuevo; icono: string; titulo: string }> = [
  { id: 'llegada', icono: 'llegar_y_escanear', titulo: 'Llegada / Pista' },
  { id: 'minijuego', icono: 'juegos', titulo: 'Minijuego o desafío' },
  { id: 'coleccionable', icono: 'desafio', titulo: 'Coleccionable (GPS)' },
  { id: 'qr', icono: 'plantillas', titulo: 'Tarjeta QR física' },
]

/** «Crear»: el único sitio que crea. Sin tipo elegido no hace nada. Devuelve si creó. */
export function confirmarNodoPorCrear(
  pendiente: NodoPorCrear | null,
  crear: (lat: number, lon: number, tipo: TipoDeNodoNuevo) => void
): boolean {
  if (!pendiente || !pendiente.tipo) return false
  crear(pendiente.lat, pendiente.lon, pendiente.tipo)
  return true
}
