/**
 * Calidad de las fotos de campo: números y decisiones sin DOM, para poder
 * probarlas en Node (tests/js/logica_jugador.cjs).
 *
 * Antes: fotograma de vídeo de ~1080p, reducido a 1600 px y JPEG al 0,9, y una
 * miniatura de 360 px en el mapa. Los jugadores se quejaban de que "se ven mal".
 * Ahora: se pide la cámara trasera a 4K, se hace una foto de verdad
 * (`ImageCapture.takePhoto`) cuando el navegador la ofrece, y se guarda a la
 * resolución del sensor (ver abajo). Reencodificar en un canvas quita el EXIF
 * (ubicación, modelo del móvil): eso NO se toca.
 *
 * Revisión 19/10: 1600 px al 0,75 (a 2048/0,85 la foto pesaba 1-2 MB y con 2G no subía entera). 26/10: se vuelve a
 * 2048/0,85 para la original y se sube antes una ligera de 1280 px (ver más abajo).
 */

/**
 * 7/12: la ORIGINAL (la que se guarda en el móvil, acaba en el servidor y es la que se descarga) conserva la resolución
 * del sensor: antes se reescalaba a 2048 px al 0,85 (3 Mpx de los 12 que da el móvil, 1-2 MB). Ahora hasta 4608 px de
 * lado y 15,5 Mpx, al 0,92. Los 15,5 Mpx no son capricho: el servidor decodifica como mucho 16 Mpx por foto (memoria de
 * una Raspberry, ver MAX_PIXELES_DE_FOTO en field_proofs.py) y un canvas de iOS Safari no pasa de 16,7 Mpx. Una foto
 * de 12 Mpx (4032 x 3024) pasa entera. La ligera (1280 px) sigue subiendo primero; la original, sola y con buena red.
 */
/** Lado mayor de la foto original (px). */
export const LADO_FOTO_PX = 4608
/** Píxeles totales máximos de la original: por debajo del tope del servidor (16 Mpx) y del canvas de iOS (16,7 Mpx). */
export const MAX_PIXELES_FOTO = 15_500_000
/** Calidad JPEG de partida de la original. */
export const CALIDAD_FOTO = 0.92
/**
 * La ligera: lo que sube en el momento con mala cobertura (~150-250 KB) y lo que se ve en el mapa y el álbum hasta que
 * sube la original. 10/12 («pierde un poquito de calidad»): 0,7 → 0,76. Medido en Chromium con una foto de 12 Mpx de
 * detalle fino: 214 KB → 245 KB (+14 %, sigue dentro de los 250 KB de arriba); a 0,8 eran 262 KB.
 */
export const LADO_LIGERA_PX = 1280
export const CALIDAD_LIGERA = 0.76
/** Peso máximo de la foto codificada (bytes): por debajo del tope del servidor (12 MB, que en base64 son 16). */
export const TOPE_FOTO_BYTES = 9_000_000
/** Calidades a las que se baja, por orden, si la foto se pasa del tope (una escena de hierba y hojas a 12 Mpx). */
export const CALIDADES_DE_RESERVA = [0.88, 0.84, 0.78]

/** Lo que se le pide a la cámara: trasera, lo más grande que dé (hasta 4K). */
export function restriccionesDeCamara(facingMode: 'environment' | 'user'): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      facingMode: { ideal: facingMode },
      width: { ideal: 3840 },
      height: { ideal: 2160 },
      frameRate: { ideal: 30 },
    },
  }
}

/** Tamaño de salida: el mayor lado a `lado` y `MAX_PIXELES_FOTO` en total como mucho, sin ampliar nunca. */
export function dimensionesDeFoto(
  ancho: number,
  alto: number,
  lado: number = LADO_FOTO_PX
): { ancho: number; alto: number } {
  const escala = Math.min(1, lado / Math.max(ancho, alto), Math.sqrt(MAX_PIXELES_FOTO / Math.max(1, ancho * alto)))
  return {
    // Hacia abajo (floor) cuando se reduce: redondeando, 8000 x 6000 daba 15,502 Mpx, por encima del tope.
    ancho: Math.max(1, escala < 1 ? Math.floor(ancho * escala) : ancho),
    alto: Math.max(1, escala < 1 ? Math.floor(alto * escala) : alto),
  }
}

/**
 * 10/12: resolución que se pide a `takePhoto` (ImageCapture): la MAYOR que anuncia el sensor (`getPhotoCapabilities`),
 * recortada a los topes de la original (lado y megapíxeles). Sin pedirla, Chrome en Android suele dar una foto bastante
 * menor que la del sensor. Sin capacidades (o sin datos) devuelve null y se usa el disparo normal.
 */
export function ajustesDeFotoCompleta(
  caps: { imageWidth?: { max?: number }; imageHeight?: { max?: number } } | null | undefined
): { imageWidth: number; imageHeight: number } | null {
  const ancho = caps?.imageWidth?.max
  const alto = caps?.imageHeight?.max
  if (!ancho || !alto || !(ancho > 0) || !(alto > 0)) return null
  const d = dimensionesDeFoto(ancho, alto)
  return { imageWidth: d.ancho, imageHeight: d.alto }
}

/**
 * 10/12: el punto (0-1) del fotograma donde se tocó el visor, para enfocar ahí. El visor muestra el vídeo con
 * `object-fit: cover` (recorta lo que sobra), así que el toque se lleva del cuadro visible al fotograma entero.
 */
export function puntoDeEnfoque(
  x: number,
  y: number,
  cajaAncho: number,
  cajaAlto: number,
  videoAncho: number,
  videoAlto: number
): { x: number; y: number } {
  const escala = Math.max(cajaAncho / videoAncho, cajaAlto / videoAlto)
  const ancho = videoAncho * escala
  const alto = videoAlto * escala
  const limite = (v: number) => Math.min(1, Math.max(0, v))
  return { x: limite((x - (cajaAncho - ancho) / 2) / ancho), y: limite((y - (cajaAlto - alto) / 2) / alto) }
}

/** Bytes que pesa un `data:` URL en base64. */
export function bytesDeDataUrl(dataUrl: string): number {
  const coma = dataUrl.indexOf(',')
  const base64 = coma >= 0 ? dataUrl.slice(coma + 1) : dataUrl
  const relleno = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  return Math.floor((base64.length * 3) / 4) - relleno
}

/**
 * Codifica con la calidad de partida y, si se pasa del tope, baja la calidad y
 * por último el tamaño. Siempre devuelve algo: la última prueba, aunque pese.
 */
export function codificarConTope(
  ancho: number,
  alto: number,
  codificar: (ancho: number, alto: number, calidad: number) => string,
  tope: number = TOPE_FOTO_BYTES
): { dataUrl: string; ancho: number; alto: number; calidad: number } {
  let dim = dimensionesDeFoto(ancho, alto)
  let resultado = { dataUrl: '', ancho: dim.ancho, alto: dim.alto, calidad: CALIDAD_FOTO }
  for (const calidad of [CALIDAD_FOTO, ...CALIDADES_DE_RESERVA]) {
    resultado = { dataUrl: codificar(dim.ancho, dim.alto, calidad), ancho: dim.ancho, alto: dim.alto, calidad }
    if (bytesDeDataUrl(resultado.dataUrl) <= tope) return resultado
  }
  // Aún grande: se encoge un 25 % y se vuelve a intentar dos veces.
  for (let i = 0; i < 2; i += 1) {
    dim = dimensionesDeFoto(dim.ancho, dim.alto, Math.round(Math.max(dim.ancho, dim.alto) * 0.75))
    resultado = { dataUrl: codificar(dim.ancho, dim.alto, 0.6), ancho: dim.ancho, alto: dim.alto, calidad: 0.6 }
    if (bytesDeDataUrl(resultado.dataUrl) <= tope) return resultado
  }
  return resultado
}
