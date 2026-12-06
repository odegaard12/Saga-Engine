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
