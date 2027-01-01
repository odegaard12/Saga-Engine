/**
 * 30/11: las cuentas del panel «¿Listo para salir?», sin React ni red (se prueban en tests/js/listos_panel.cjs).
 *
 * El servidor contesta por diferencias (ver backend/app/runtime/listos.py): `fusionar` las junta en la tabla que el panel
 * guarda, y `estadoDeFila` decide cómo se enseña cada jugador SIN MENTIR:
 * - «Último contacto» (hora del servidor): verde < 5 min, ámbar 5-60 min, gris «sin noticias desde HH:MM».
 * - «Medido» (hora del móvil, corregida): lo que contó el móvil a esa hora. Si es viejo o el móvil lleva más de una hora
 *   sin decir nada, sus cifras salen en gris: un 100 % de ayer nunca sale en verde.
 * - «¿?» si el móvil nunca ha conectado: ni un 0 % ni un «listo».
 * - Ámbar si la misión cambió después del parte; la versión de la app vieja, en rojo.
 */

import { porcentajeDePartes } from '../../player/offline/motorDeCarga'

export type ParteDatos = {
  v?: string
  mr?: string
  a?: number | null
  m?: number | null
  t?: number | null
  z?: number | null
  mc?: number | null
  pj?: number | null
  ab?: string | null
  s?: number | null
  pu?: number | null
  pc?: number | null
  pm?: number | null
  ps?: number | null
}

export type RespuestaListos = {
  s: number
  h?: string
  jug?: [string, string][]
  mr?: string
  mc?: number
  v?: string
  f?: { i: number; t?: number; d?: ParteDatos; vi?: number }[]
  c?: [number, number][]
  /** 03/12: la entrada y la salida (`<k>|<salida>`, ver AccionesDeMision.tsx), sólo si cambió. */
  pk?: string
  /** 01/01: qué falta en los equipos para los juegos de grupo (ausente = nada). */
  ge?: string[]
}

export type FilaListos = {
  id: string
  nombre: string
  /** Hora del servidor (ms) del último dato que llegó de ese móvil. */
  contactoMs: number | null
  /** Hora (del móvil, corregida) en que se midió el parte. */
  medidoMs: number | null
  parte: ParteDatos | null
  /** «Lo he visto en su móvil» (hora del organizador). */
  vistoMs: number | null
}

export type TablaListos = {
  /** Hora del servidor de la última respuesta (ms): va como `since` en la siguiente. */
  s: number
  h: string
  /** Misión de ahora (recortada), desde cuándo (s, 0 = no cambió) y versión de la app del servidor. */
  mr: string
  mc: number
  v: string
  filas: FilaListos[]
  /** 03/12: la entrada y la salida, como la dio el servidor (`<k>|<salida>`). */
  pk?: string
  ge?: string[]
}

export const VERDE_MS = 5 * 60_000
export const GRIS_MS = 60 * 60_000
/** Un parte más viejo que esto ya no dice cómo está el móvil ahora (Safari puede borrar lo descargado). */
export const VIEJO_MS = 6 * 60 * 60_000

export function tablaVacia(): TablaListos {
  return { s: 0, h: '', mr: '', mc: 0, v: '', filas: [] }
}

export function peticionDe(t: TablaListos): { since: number; h: string; mr: string; pk?: string } {
  return { since: t.s, h: t.h, mr: t.mr, ...(t.pk ? { pk: t.pk } : {}) }
}

/** Junta una respuesta por diferencias con lo que ya había. No muta `t`. */
export function fusionar(t: TablaListos, r: RespuestaListos): TablaListos {
  let filas = t.filas
  if (Array.isArray(r.jug)) {
    const antes = new Map(t.filas.map((f) => [f.id, f]))
    filas = r.jug.map(([id, nombre]) => ({
      ...(antes.get(id) ?? { contactoMs: null, medidoMs: null, parte: null, vistoMs: null }),
      id,
      nombre,
    }))
  } else {
    filas = filas.map((f) => ({ ...f }))
  }
  for (const f of r.f ?? []) {
    const fila = filas[f.i]
    if (!fila) continue
    if (typeof f.t === 'number') fila.medidoMs = f.t
    if (f.d) fila.parte = f.d
    if (typeof f.vi === 'number') fila.vistoMs = f.vi
  }
  for (const [i, hace] of r.c ?? []) {
    const fila = filas[i]
    if (fila) fila.contactoMs = Math.max(fila.contactoMs ?? 0, r.s - hace * 1000)
  }
  return {
    s: r.s,
    h: r.h ?? t.h,
    mr: r.mr ?? t.mr,
    mc: typeof r.mc === 'number' ? r.mc : t.mc,
    v: r.v ?? t.v,
    filas,
    ...(r.pk !== undefined || t.pk !== undefined ? { pk: r.pk ?? t.pk } : {}),
    ...(r.ge?.length ? { ge: r.ge } : {}),
  }
}

export type Contacto = 'verde' | 'ambar' | 'gris' | 'nunca'

export type EstadoFila = {
  contacto: Contacto
  /** Minutos desde el último contacto (null si nunca). */
  haceMin: number | null
  /** Sus cifras ya no dicen cómo está ahora: en gris. */
  cifrasGrises: boolean
  /** La misión cambió después de su parte. */
  misionCambiada: boolean
  versionVieja: boolean
  /** La menor de app, misión y mapa (null = no se sabe). */
  descarga: number | null
  /** Lo que hay que hacer con ese móvil, en una frase cada cosa. */
  problemas: string[]
  vistoAMano: boolean
  clase: 'listo' | 'sin_noticias' | 'problema'
}

export function estadoDeFila(f: FilaListos, ahoraMs: number, t: Pick<TablaListos, 'mr' | 'v'> & { mc?: number }): EstadoFila {
  const haceMs = f.contactoMs === null ? null : Math.max(0, ahoraMs - f.contactoMs)
  const contacto: Contacto =
    haceMs === null ? (f.parte ? 'gris' : 'nunca') : haceMs < VERDE_MS ? 'verde' : haceMs < GRIS_MS ? 'ambar' : 'gris'
  const p = f.parte
  // 07/12: la misma cuenta que la barra de carga del móvil (antes el mínimo: 31 % en el panel con 95 % en la pantalla).
  const descarga = p ? porcentajeDePartes({ app: p.a, mision: p.m, mapa: p.t }) : null
  const parteViejo = f.medidoMs === null || ahoraMs - f.medidoMs > VIEJO_MS
  const cifrasGrises = Boolean(p) && (parteViejo || contacto === 'gris')
  const misionCambiada = Boolean(p && t.mr && p.mr && p.mr !== t.mr)
  const versionVieja = Boolean(p && t.v && p.v && p.v !== t.v)
  // 4/12: «Lo he visto en su móvil» vale hasta que el móvil manda un parte MÁS NUEVO: si después cambió la misión o la
  // versión, o se le cayó la descarga, manda lo que dice ahora (antes lo tapaba 6 horas). 29/12: tampoco vale si la misión
  // cambió DESPUÉS de mirarlo: lo que se vio en ese móvil era la de antes.
  const vistoAMano =
    f.vistoMs !== null &&
    ahoraMs - f.vistoMs < VIEJO_MS &&
    (f.medidoMs === null || f.medidoMs <= f.vistoMs) &&
    f.vistoMs >= (t.mc ?? 0) * 1000

  const problemas: string[] = []
  if (contacto === 'nunca') problemas.push('preparar el móvil ahora, con red.')
  else if (!p) problemas.push('abrir la app con datos (aún no ha mandado su parte).')
  else {
    if (versionVieja) problemas.push('abrir la app con datos (versión vieja).')
    else if (misionCambiada) problemas.push('abrir la app con datos (la misión cambió).')
    if (descarga !== null && descarga < 100) problemas.push(`terminar la descarga con wifi (${descarga} %).`)
    if (p.s === 0) problemas.push('volver a entrar con su PIN (sesión caducada).')
    const negados = [p.pu === 0 && 'ubicación', p.pc === 0 && 'cámara', p.pm === 0 && 'movimiento'].filter(Boolean)
    if (negados.length) problemas.push(`dar permiso de ${negados.join(', ')}.`)
    if (cifrasGrises && descarga === 100 && !problemas.length)
      problemas.push(
        contacto === 'gris'
          ? 'confirmar «Todo descargado» en su pantalla.'
          : 'volver a comprobar: abrir «Prepararse» con red (su parte es de hace horas).'
      )
  }
  const sinNoticias = contacto === 'gris' || contacto === 'nunca'
  const clase = vistoAMano
    ? 'listo'
    : sinNoticias
      ? 'sin_noticias'
      : problemas.length || cifrasGrises
        ? 'problema'
        : 'listo'
  return {
    contacto,
    haceMin: haceMs === null ? null : Math.floor(haceMs / 60_000),
    cifrasGrises,
    misionCambiada,
    versionVieja,
    descarga,
    problemas: vistoAMano ? [] : problemas,
    vistoAMano,
    clase,
  }
}

export function resumen(estados: EstadoFila[]): { listos: number; sinNoticias: number; problemas: number } {
  return {
    listos: estados.filter((e) => e.clase === 'listo').length,
    sinNoticias: estados.filter((e) => e.clase === 'sin_noticias').length,
    problemas: estados.filter((e) => e.clase === 'problema').length,
  }
}

const dos = (n: number) => String(n).padStart(2, '0')

/** «09:41», «ayer 22:14» o «28/11 22:14», en la hora de este dispositivo. */
export function horaCorta(ms: number, ahoraMs: number): string {
  const d = new Date(ms)
  const hoy = new Date(ahoraMs)
  const hm = `${dos(d.getHours())}:${dos(d.getMinutes())}`
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const dias = Math.round((dia(hoy) - dia(d)) / 86_400_000)
  return dias === 0 ? hm : dias === 1 ? `ayer ${hm}` : `${dos(d.getDate())}/${dos(d.getMonth() + 1)} ${hm}`
}
