/**
 * 7/12: de 160 a 384 px y JPEG 0,9 (~25-40 KB). A 160 px el retrato del mapa (38 px lógicos, 116 físicos a 3x) y el de la
 * clasificación se veían borrosos en pantallas de alta densidad. Sigue siendo un cuadrado recortado desde el centro.
 */
const AVATAR_CANVAS_SIZE = 384

export function fileToAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('El archivo debe ser una imagen.'))
      return
    }

    const reader = new FileReader()

    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'))
    reader.onload = () => {
      const image = new Image()

      image.onerror = () => reject(new Error('No se pudo procesar la imagen.'))
      image.onload = () => {
        const canvas = document.createElement('canvas')
        canvas.width = AVATAR_CANVAS_SIZE
        canvas.height = AVATAR_CANVAS_SIZE

        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Canvas no disponible.'))
          return
        }

        ctx.fillStyle = '#0f172a' // no-tema: fondo horneado en el JPEG del avatar
        ctx.fillRect(0, 0, AVATAR_CANVAS_SIZE, AVATAR_CANVAS_SIZE)

        const scale = Math.max(AVATAR_CANVAS_SIZE / image.width, AVATAR_CANVAS_SIZE / image.height)
        const width = image.width * scale
        const height = image.height * scale
        const x = (AVATAR_CANVAS_SIZE - width) / 2
        const y = (AVATAR_CANVAS_SIZE - height) / 2

        // Una foto de móvil de 4000 px a 384 de un salto sale con dientes de sierra sin esto.
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(image, x, y, width, height)
        resolve(canvas.toDataURL('image/jpeg', 0.9))
      }

      image.src = String(reader.result || '')
    }

    reader.readAsDataURL(file)
  })
}
