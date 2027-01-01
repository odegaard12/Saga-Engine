// Reglas de Caza-Señales sin React (11/11, auditoría): se prueban en tests/js/auditoria_11_11.cjs.

/**
 * Como `readNumber`, pero el 0 VALE (11/11, auditoría): el servidor y el editor admiten «sin señales falsas»
 * (`echo_ratio: 0`) y «sin penalización» (`echo_penalty_s: 0`), y el móvil los cambiaba por 0,28 y 2 s.
 */
export function readNumberOCero(config: unknown, key: string, fallback: number): number {
  const raw = (config as Record<string, unknown>)?.[key]
  if (raw === null || raw === undefined || raw === '') return fallback
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

/**
 * Nuevo fin de la partida tras una salida de la app (14/11): el radar corre con el reloj de pared, así que una salida
 * CORTA (una llamada rechazada, un aviso; menos de `minimaMs`, que no cuenta como salida ni reinicia el reto) se comía
 * el tiempo de la partida. Se devuelve el tiempo fuera al final. Una salida larga no se compensa: esa sí cuenta, cobra
 * +30 s y rehace el reto entero.
 */
export function finTrasSalida(finMs: number, desdeMs: number, hastaMs: number, minimaMs: number): number {
  const fuera = hastaMs - desdeMs
  return fuera > 0 && fuera < minimaMs ? finMs + fuera : finMs
}

/**
 * Dónde nace una señal (% del radar, con margen del 12 % al borde), sin pisar a las que hay ni a las que se acaban de apagar.
 * 01/01: era un punto cualquiera: una falsa podía salir encima de una buena y tocarla era un fallo que no lo era.
 */
export const SEPARACION_PCT = 26
export function sitioLibre(otras: readonly { x: number; y: number }[], azar: () => number): { x: number; y: number } {
  let mejor = { x: 50, y: 50 }
  let lejos = -1
  for (let i = 0; i < 80 && lejos < SEPARACION_PCT; i++) {
    const p = { x: 12 + azar() * 76, y: 12 + azar() * 76 }
    const d = Math.min(...otras.map((o) => Math.hypot(o.x - p.x, o.y - p.y)), SEPARACION_PCT)
    if (d > lejos) {
      lejos = d
      mejor = p
    }
  }
  return mejor
}

/** Cuánto se perdona un toque que cae donde una señal REAL acaba de apagarse (ms). */
export const GRACIA_SENAL_APAGADA_MS = 250

/**
 * ¿El toque en (x, y) -en % del radar- cae sobre una señal real apagada hace menos de la gracia? `radioPct` = radio
 * de la chispa en % del radar. 11/11: el intervalo de 100 ms retiraba la señal y el dedo, que ya iba, caía en el
 * radar vacío: contaba como fallo (y sumaba la penalización) por tocar una señal buena un instante tarde.
 */
export function tocaSenalRecienApagada(
  apagadas: readonly { x: number; y: number; t: number }[],
  x: number,
  y: number,
  ahora: number,
  radioPct: number
): boolean {
  return apagadas.some((a) => ahora - a.t <= GRACIA_SENAL_APAGADA_MS && Math.hypot(a.x - x, a.y - y) <= radioPct)
}
