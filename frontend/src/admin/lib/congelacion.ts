/**
 * 04/12: «Congelar misión». Con la misión congelada el servidor rechaza (423) las ediciones de la ruta, los nodos, las
 * historias, los juegos, los equipos y los ajustes; las acciones de partida en directo siguen. Aquí, lo que sabe el panel
 * (la última hora que dijo el servidor, guardada en el dispositivo para que se vea también sin red) y los textos.
 */
import { useSyncExternalStore } from 'react'

const CLAVE_LOCAL = 'saga:admin:congelada'
const EVENTO = 'saga:congelada'
/** Lo que hay que escribir para desbloquear (el servidor también lo comprueba). */
export const PALABRA_PARA_DESCONGELAR = 'CAMBIAR'
/** El motivo de los botones de editar desactivados. */
export const MOTIVO_CONGELADA = 'Misión congelada: para editar, desbloquéala en Ajustes o en «¿Listo para salir?» (escribe CAMBIAR).'

/** `desde` = ISO o '' (descongelada). */
export function anotarCongelacion(desde: string): void {
  try {
    if ((localStorage.getItem(CLAVE_LOCAL) ?? '') === desde) return
    if (desde) localStorage.setItem(CLAVE_LOCAL, desde)
    else localStorage.removeItem(CLAVE_LOCAL)
  } catch {
    return
  }
  window.dispatchEvent(new Event(EVENTO))
}

function leer(): string {
  try {
    return localStorage.getItem(CLAVE_LOCAL) ?? ''
  } catch {
    return ''
  }
}

function suscribir(aviso: () => void) {
  window.addEventListener(EVENTO, aviso)
  window.addEventListener('storage', aviso)
  return () => {
    window.removeEventListener(EVENTO, aviso)
    window.removeEventListener('storage', aviso)
  }
}

/** '' si se puede editar; si no, la hora (ISO) desde la que está congelada. */
export function useCongelada(): string {
  return useSyncExternalStore(suscribir, leer, () => '')
}

/** «Misión congelada · desde 18:05 del 04/12». */
export function textoCongelada(desde: string): string {
  const fecha = new Date(desde)
  if (Number.isNaN(fecha.getTime())) return 'Misión congelada'
  const dos = (n: number) => String(n).padStart(2, '0')
  return `Misión congelada · desde ${dos(fecha.getHours())}:${dos(fecha.getMinutes())} del ${dos(fecha.getDate())}/${dos(fecha.getMonth() + 1)}`
}

/** ¿Lo escrito desbloquea? Mismo criterio que el servidor (sin espacios de los lados, da igual mayúsculas). */
export function palabraValida(texto: string | null | undefined): boolean {
  return String(texto ?? '').trim().toUpperCase() === PALABRA_PARA_DESCONGELAR
}
