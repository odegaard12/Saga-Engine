import type { AdminPerfilEnVivo } from './adminApi'
import { antiguedadDeLaSenalS, SEGUNDOS_POSICION_VIEJA } from './estadoEnVivo'
import { estadoDeFila, resumen, type TablaListos } from './listos'

/** 27/12: lo que el menú del ordenador dice de un vistazo. Cuentas puras (tests/js/resumen_del_menu.cjs). Sin dato, no se inventa. */

export type DatoDeMenu = { texto: string; ojo?: boolean }

/** Cómo está la partida, de `pk` = `<k>|<salida>` (la hora de salida que dio el servidor). */
export function estadoDePartida(pk: string | undefined, ahoraMs: number): { titulo: string; viva: boolean } | null {
  if (pk === undefined) return null
  const salida = Date.parse(pk.split('|')[1] || '')
  if (!Number.isFinite(salida)) return { titulo: 'Sin hora de salida', viva: false }
  if (salida <= ahoraMs) return { titulo: 'Partida en marcha', viva: true }
  const d = new Date(salida)
  const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  const hoy = d.toDateString() === new Date(ahoraMs).toDateString()
  return { titulo: hoy ? `Salida a las ${hora}` : `Salida el ${d.getDate()}/${d.getMonth() + 1} a las ${hora}`, viva: false }
}

/** «6 jugadores · 3 con señal»: con señal = visto hace menos de 90 s, con la hora del servidor. */
export function lineaDeJugadores(total: number, perfiles: AdminPerfilEnVivo[] | null, serverTs: number | null): string {
  const jugadores = total === 1 ? '1 jugador' : `${total} jugadores`
  if (!perfiles || !serverTs) return jugadores
  const conSenal = perfiles.filter((p) => {
    const s = antiguedadDeLaSenalS(p.last_seen, serverTs)
    return s !== null && s <= SEGUNDOS_POSICION_VIEJA
  }).length
  return `${jugadores} · ${conSenal ? `${conSenal} con señal` : 'nadie con señal'}`
}

export function datosDelMenu(o: {
  jugadores: number
  conTexto: number
  nodos: number
  avisos: number | null | undefined
  tabla: TablaListos | null
  ahoraMs: number
}): Record<string, DatoDeMenu> {
  const datos: Record<string, DatoDeMenu> = {}
  if (o.jugadores) datos.players = { texto: String(o.jugadores) }
  if (o.nodos) datos.historia = { texto: `${o.conTexto} de ${o.nodos}` }
  if (o.avisos) datos['match-log'] = { texto: o.avisos === 1 ? '1 aviso' : `${o.avisos} avisos`, ojo: true }
  const filas = o.tabla?.filas ?? []
  if (o.tabla && filas.length) {
    const { listos } = resumen(filas.map((f) => estadoDeFila(f, o.ahoraMs, o.tabla as TablaListos)))
    datos.listos = { texto: `${listos} de ${filas.length}`, ojo: listos < filas.length }
  }
  return datos
}
