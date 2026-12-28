import * as THREE from 'three'

/**
 * 27/12: los personajes nuevos traen texturas de 1024 (cabeza y ropa) para verse bien en la tienda. En el mapa un cuerpo mide
 * unos 60-300 px y puede haber diez distintos: con las grandes serían ~200 MB de tarjeta gráfica, y un iPhone cierra la
 * página bastante antes. Aquí se hace UNA copia pequeña de cada textura, que comparten todos los avatares del mapa; las
 * grandes sólo suben a la gráfica en la tienda y en la ficha, con un personaje cada vez.
 */
export const LADO_EN_EL_MAPA = { map: 512, normalMap: 256, roughnessMap: 256 } as const
type Hueco = keyof typeof LADO_EN_EL_MAPA
const HUECOS = Object.keys(LADO_EN_EL_MAPA) as Hueco[]

const reducidas = new WeakMap<THREE.Texture, THREE.Texture>()

/** `leer`: se van a pedir sus píxeles. En memoria normal: en la gráfica, `getImageData` espera a que acabe todo (28/12: 200 ms parado por personaje). */
function lienzo(img: CanvasImageSource, lado: number, leer = false, fondo?: string): CanvasRenderingContext2D | null {
  const c = document.createElement('canvas')
  c.width = c.height = lado
  const g = c.getContext('2d', leer ? { willReadFrequently: true } : undefined)
  if (!g) return null
  g.imageSmoothingQuality = 'high'
  if (fondo) {
    g.fillStyle = fondo
    g.fillRect(0, 0, lado, lado)
  }
  g.drawImage(img, 0, 0, lado, lado)
  return g
}

/**
 * El pelo (con transparencia): el lienzo multiplica el color por su alfa y, al deshacerlo, lo transparente se queda negro y le
 * sale un borde oscuro a cada mechón. Se pinta el color sobre el tono medio del propio pelo y el alfa se copia aparte.
 */
function conAlfa(img: CanvasImageSource, lado: number): THREE.Texture | null {
  const alfa = lienzo(img, lado, true)?.getImageData(0, 0, lado, lado).data
  if (!alfa) return null
  const suma = [0, 0, 0, 0]
  for (let i = 0; i < alfa.length; i += 64) {
    const a = alfa[i + 3] / 255
    for (let k = 0; k < 3; k += 1) suma[k] += alfa[i + k] * a
    suma[3] += a
  }
  const [r, g, b] = suma.map((x) => Math.round(x / Math.max(1e-3, suma[3])))
  const color = lienzo(img, lado, true, `rgb(${r},${g},${b})`)?.getImageData(0, 0, lado, lado).data
  if (!color) return null
  for (let i = 3; i < color.length; i += 4) color[i] = alfa[i]
  return new THREE.DataTexture(new Uint8Array(color.buffer), lado, lado)
}

/** La copia pequeña de una textura (o ella misma si ya lo es o no se puede). */
function reducir(t: THREE.Texture, lado: number, transparente: boolean): THREE.Texture {
  const ya = reducidas.get(t)
  if (ya) return ya
  const img = t.image as (CanvasImageSource & { width?: number }) | undefined
  if (!img?.width || img.width <= lado || typeof document === 'undefined') return t
  let n: THREE.Texture | null
  if (transparente) n = conAlfa(img, lado)
  else {
    const g = lienzo(img, lado)
    n = g && new THREE.CanvasTexture(g.canvas)
  }
  if (!n) return t
  n.flipY = t.flipY
  n.wrapS = t.wrapS
  n.wrapT = t.wrapT
  n.channel = t.channel
  n.colorSpace = t.colorSpace
  n.anisotropy = t.anisotropy
  n.generateMipmaps = true
  n.minFilter = THREE.LinearMipmapLinearFilter
  n.magFilter = THREE.LinearFilter
  n.needsUpdate = true
  reducidas.set(t, n)
  reducidas.set(n, n)
  return n
}

/** Pone a este material las texturas pequeñas. */
export function texturasDeMapa(material: THREE.Material): void {
  const m = material as THREE.MeshStandardMaterial
  for (const hueco of HUECOS) {
    const t = m[hueco]
    if (t) m[hueco] = reducir(t, LADO_EN_EL_MAPA[hueco], hueco === 'map' && m.alphaTest > 0)
  }
}
