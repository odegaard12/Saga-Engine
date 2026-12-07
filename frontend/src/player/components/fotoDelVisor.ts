import type { FieldProof } from '../../types/player'

/** Cuánto tiene que quedarse una foto en pantalla para bajar la grande (06/12, datos por acción). */
export const ESPERA_DE_LA_GRANDE_MS = 700

/**
 * La miniatura (200 px, que el mapa ya tiene guardada) mientras la foto «pasa»; la grande (150-700 KB, hasta 3 MB) cuando
 * se queda, o si no hay miniatura, o si ya está en el móvil (`data:`, una pendiente de subir).
 */
export function urlDeLaFoto(proof: Pick<FieldProof, 'image_url' | 'thumbnail_url'>, seQueda: boolean): string {
  const grande = proof.image_url || ''
  if (!proof.thumbnail_url || seQueda || grande.startsWith('data:')) return grande || proof.thumbnail_url || ''
  return proof.thumbnail_url
}

/**
 * La última foto de campo (`todas` = pendientes y luego las del servidor, la más nueva primero) y su miniatura para la
 * barra de la cámara. Una pendiente sin miniatura no se usa: su `data:` es la foto entera (hasta 9 MB) para un cuadro de 56 px.
 */
export function ultimaFotoParaLaCamara(todas: FieldProof[]): { foto: FieldProof; miniatura: string } | null {
  const foto = todas[0]
  if (!foto) return null
  const miniatura = foto.thumbnail_url || (foto.image_url && !foto.image_url.startsWith('data:') ? foto.image_url : '')
  return miniatura ? { foto, miniatura } : null
}
