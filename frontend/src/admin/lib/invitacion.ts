/**
 * 04/12: enlace de invitación para los jugadores (`https://…/#clave=XXXX`). Antes se componía a mano.
 *
 * - La clave va DETRÁS de `#`: el fragmento no sale del móvil, así que no llega al servidor ni a sus registros (ni a
 *   los de Cloudflare). Codificada con `encodeURIComponent`: una clave con `&`, `#`, `+` o espacios llega entera.
 * - Se genera en el propio móvil del organizador, sin pedir nada al servidor: funciona con poca cobertura.
 * - Lo lee la pantalla de la clave con `codigoDeEnlace` (shared/pegarCodigo.ts): aquí se usa ESA función para
 *   comprobar que lo que se manda es lo que el jugador verá escrito, no una copia de su lógica.
 * - El servidor sólo guarda el hash de la clave: el panel recuerda la que se guardó desde este dispositivo junto a una
 *   huella del servidor (`mission_pass_huella`, cambia con la clave). Si la clave cambia en otro sitio, la huella ya no
 *   coincide y el panel avisa de que el enlace viejo no vale.
 */
import { codigoDeEnlace } from '../../shared/pegarCodigo'

/** El enlace para esta clave. Sin clave, la dirección de entrada a secas. */
export function enlaceDeInvitacion(origen: string, clave: string): string {
  const base = origen.replace(/\/+$/, '') + '/'
  const limpia = clave.trim()
  return limpia ? `${base}#clave=${encodeURIComponent(limpia)}` : base
}

/** La clave que verá escrita el jugador al abrir `enlace` (la misma función que usa su pantalla). */
export function claveQueLlega(enlace: string): string {
  const i = enlace.indexOf('#')
  return codigoDeEnlace(i >= 0 ? enlace.slice(i) : '', '')
}

/**
 * ¿La clave llega entera por el enlace? La pantalla del jugador limpia lo pegado (comillas o paréntesis en los bordes,
 * «clave: …», espacios repetidos): una clave así llegaría cambiada y el enlace no serviría.
 */
export function viajaBien(clave: string, enlace: string): boolean {
  return Boolean(clave.trim()) && claveQueLlega(enlace) === clave.trim()
}

/** El mensaje listo para mandar: breve, con el enlace, la clave por si acaso y qué hacer. */
export function textoDeInvitacion(enlace: string, clave: string, nombre = ''): string {
  const titulo = nombre.trim() ? `Invitación a «${nombre.trim()}».` : 'Invitación a la misión.'
  const lineas = [
    titulo,
    `Abre este enlace con el navegador del móvil (o con la app, si ya la tienes): ${enlace}`,
  ]
  if (clave.trim()) lineas.push(`Clave, por si la pide: ${clave.trim()}`)
  lineas.push(
    'Ábrelo unos días antes con buena cobertura o wifi y deja que se descargue entero: el día de la ruta funciona sin red.',
    // 24/12: Safari borra a los 7 días lo de una web sin instalar, y la app del icono guarda lo suyo aparte.
    'En iPhone: en Safari, Compartir › Añadir a pantalla de inicio, y descárgalo desde el icono.'
  )
  return lineas.join('\n')
}

// --------------------------------------------------------------------------------------------- la clave recordada

const CLAVE_LOCAL = 'saga:admin:invitacion'
/** Lo último que dijo el servidor de la puerta (activa, huella, nombre): sirve sin red y en «¿Listo para salir?». */
const PUERTA_LOCAL = 'saga:admin:puerta'
/** Aviso a los bloques abiertos de que cambió la puerta o la clave recordada. */
export const EVENTO_INVITACION = 'saga:invitacion'

export type PuertaConocida = { activa: boolean; huella: string; nombre: string }

export type ClaveRecordada = { clave: string; huella: string; comprobada: boolean }
export type EstadoDeLaClave =
  | { estado: 'sin-clave' }
  | { estado: 'desconocida' }
  | { estado: 'vale'; clave: string; comprobada: boolean }
  | { estado: 'cambiada'; clave: string }

type Almacen = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const almacen = (): Almacen | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Tras guardar la clave (comprobada: el servidor la aceptó) o al escribirla a mano en el bloque (sin comprobar). */
export function recordarClave(
  clave: string,
  huella: string,
  comprobada: boolean,
  a: Almacen | null = almacen()
): void {
  const limpia = clave.trim()
  if (!a || !limpia || !huella) return
  try {
    a.setItem(CLAVE_LOCAL, JSON.stringify({ clave: limpia, huella, comprobada }))
  } catch {
    // Sin sitio o sin permiso: el enlace se puede seguir generando escribiendo la clave.
  }
  avisar()
}

function avisar(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENTO_INVITACION))
}

/** AdminApp lo anota cada vez que lee la configuración del servidor. */
export function anotarPuerta(puerta: PuertaConocida, a: Almacen | null = almacen()): void {
  const texto = JSON.stringify(puerta)
  try {
    if (!a || a.getItem(PUERTA_LOCAL) === texto) return
    a.setItem(PUERTA_LOCAL, texto)
  } catch {
    return
  }
  avisar()
}

/** Instantánea estable para `useSyncExternalStore`: el texto guardado tal cual (puerta + clave recordada). */
export function instantaneaDeInvitacion(a: Almacen | null = almacen()): string {
  try {
    return `${a?.getItem(PUERTA_LOCAL) ?? ''}|${a?.getItem(CLAVE_LOCAL) ?? ''}`
  } catch {
    return '|'
  }
}

export function leerPuerta(a: Almacen | null = almacen()): PuertaConocida | null {
  try {
    const p = JSON.parse(a?.getItem(PUERTA_LOCAL) || 'null') as Partial<PuertaConocida> | null
    return p
      ? {
          activa: Boolean(p.activa),
          huella: String(p.huella || ''),
          nombre: String(p.nombre || ''),
        }
      : null
  } catch {
    return null
  }
}

export function olvidarClave(a: Almacen | null = almacen()): void {
  try {
    a?.removeItem(CLAVE_LOCAL)
  } catch {
    // nada
  }
  avisar()
}

/** Qué se sabe de la clave de AHORA: `activa` y `huella` vienen del servidor (la última que se leyó, aunque sea sin red). */
export function estadoDeLaClave(
  activa: boolean,
  huella: string,
  a: Almacen | null = almacen()
): EstadoDeLaClave {
  if (!activa) return { estado: 'sin-clave' }
  let r: Partial<ClaveRecordada> | null = null
  try {
    r = JSON.parse(a?.getItem(CLAVE_LOCAL) || 'null') as Partial<ClaveRecordada> | null
  } catch {
    r = null
  }
  if (!r || typeof r.clave !== 'string' || !r.clave || typeof r.huella !== 'string')
    return { estado: 'desconocida' }
  // Un servidor viejo sin huella: no se puede saber si cambió; se da por buena sin comprobar.
  if (!huella) return { estado: 'vale', clave: r.clave, comprobada: false }
  return r.huella === huella
    ? { estado: 'vale', clave: r.clave, comprobada: Boolean(r.comprobada) }
    : { estado: 'cambiada', clave: r.clave }
}
