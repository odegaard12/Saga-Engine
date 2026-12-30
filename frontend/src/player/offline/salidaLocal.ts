/**
 * 04/12: el código de salida que dicta el organizador cuando en el punto de salida no hay cobertura.
 *
 * La configuración trae la sal y la huella (PBKDF2-SHA256, ver backend/app/runtime/codigo_de_salida.py), nunca el
 * código. Al teclearlo se comprueba aquí, sin red, y queda apuntado en el móvil: la cortina «Aún no toca» no vuelve
 * aunque se cierre la app. No es una frontera de seguridad (el móvil ya tiene la misión): el servidor sigue rechazando
 * los nodos hasta su hora o hasta que el organizador da la salida en el panel, y lo jugado espera en la cola.
 */
export type ClaveDeSalida = { s: string; h: string; i: number }

const PREFIJO = 'saga:salida-local:'

function aBytes(hex: string): Uint8Array<ArrayBuffer> {
  const limpio = hex.replace(/[^0-9a-f]/gi, '')
  const bytes = new Uint8Array(new ArrayBuffer(limpio.length / 2))
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(limpio.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

/** Sólo las cifras: «482 913», «482-913» y «482913» valen igual. */
export function limpiarCodigo(texto: string): string {
  return String(texto || '').replace(/\D/g, '')
}

export async function comprobarCodigoDeSalida(texto: string, clave: ClaveDeSalida | null | undefined): Promise<boolean> {
  const codigo = limpiarCodigo(texto)
  if (!clave || !clave.s || !clave.h || codigo.length < 4) return false
  const sutil = globalThis.crypto?.subtle
  if (!sutil) return false
  const base = await sutil.importKey('raw', new TextEncoder().encode(codigo), 'PBKDF2', false, ['deriveBits'])
  const bits = await sutil.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: aBytes(clave.s), iterations: clave.i || 150000 },
    base,
    256
  )
  const hex = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('')
  return hex === clave.h.toLowerCase()
}

/** Apunta que en este móvil ya se dio la salida con el código (para esta misión: va atado a su huella). */
export function marcarSalidaLocal(clave: ClaveDeSalida, ahoraMs = Date.now()): void {
  try {
    globalThis.localStorage?.setItem(PREFIJO + clave.h.slice(0, 16), String(ahoraMs))
  } catch {
    // Sin almacenamiento: vale mientras la app siga abierta.
  }
}

/** 29/12: lo que vale el código tecleado: el día de la ruta. Sin caducar, el móvil donde se probó antes ya no volvía a ver la cortina. */
const VALE_MS = 12 * 60 * 60_000

/** ¿Se dio la salida con el código en este móvil? */
export function salidaLocalDada(clave: ClaveDeSalida | null | undefined, ahoraMs = Date.now()): boolean {
  if (!clave || !clave.h) return false
  try {
    return Math.abs(ahoraMs - Number(globalThis.localStorage?.getItem(PREFIJO + clave.h.slice(0, 16)))) < VALE_MS
  } catch {
    return false
  }
}
