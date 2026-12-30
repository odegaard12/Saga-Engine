/**
 * 15/12 (el dueño: «la transición entre el icono "13" y los jugadores sueltos no es fluida, se reubican mal»): al abrirse un grupo cada
 * jugador SALE del icono hacia su sitio, y al formarse uno cada jugador VA hacia el icono, en `DURACION_SALIDA_GRUPO_MS` con la curva
 * suave de la entrada de los nodos (a la vez que el fundido de 600 ms de `fundidoDeJugadores`). Sólo mueve el dibujo: su sitio real y el
 * de la fuente no cambian. Módulo puro (sin mapa ni reloj propio) para probarlo en Node.
 */
import { curvaDeEntrada } from './entradaDeNodos'

export const DURACION_SALIDA_GRUPO_MS = 500
/**
 * 29/12 (el dueño: «tardan 10-15 segundos y aparecen todos de golpe»): lo que se queda en el icono quien llega a él, contando el vuelo: lo que tarda en
 * apagarse (600 ms; un cuerpo va por fotogramas y con el móvil lento es más). Después su sitio vuelve a ser EL SUYO. Antes se quedaba para siempre donde se
 * formó el grupo: al ampliar, los cuerpos contaban como fuera de la pantalla y ni se cargaban ni se montaban.
 */
const EN_EL_ICONO_MS = 2000

type Punto = { lat: number; lon: number }
type Elemento = { tipo: 'jugador' | 'grupo'; clave: string; lat: number; lon: number; jugadores: readonly unknown[] }

export function crearSalidasDeGrupo(claveDe: (jugador: unknown) => string) {
  /** Del icono a su sitio: desde dónde. */
  const salen = new Map<string, { desde: Punto; t0: number }>()
  /** De su sitio al icono: hacia dónde. */
  const van = new Map<string, { hasta: Punto; t0: number }>()
  const miembros = (els: readonly Elemento[]) => {
    const m = new Map<string, Elemento>()
    for (const el of els) if (el.tipo === 'grupo') for (const j of el.jugadores) m.set(claveDe(j), el)
    return m
  }
  const mezcla = (a: Punto, b: Punto, k: number): Punto => ({ lat: a.lat + (b.lat - a.lat) * k, lon: a.lon + (b.lon - a.lon) * k })
  return {
    /** Se rehízo el plan (`antes` → `ahora`). `dondeSeVe`: dónde se dibuja ahora un elemento (el icono de un grupo). */
    cambiar(antes: readonly Elemento[], ahora: readonly Elemento[], dondeSeVe: (clave: string) => Punto | null, t: number, reducido: boolean): void {
      if (reducido) {
        salen.clear()
        van.clear()
        return
      }
      const enGrupoAntes = miembros(antes)
      const enGrupoAhora = miembros(ahora)
      for (const el of ahora) {
        const g = el.tipo === 'jugador' ? enGrupoAntes.get(el.clave) : undefined
        if (g) {
          salen.set(el.clave, { desde: dondeSeVe(g.clave) ?? { lat: g.lat, lon: g.lon }, t0: t })
          van.delete(el.clave)
        }
      }
      for (const el of antes) {
        const g = el.tipo === 'jugador' ? enGrupoAhora.get(el.clave) : undefined
        if (g) {
          van.set(el.clave, { hasta: { lat: g.lat, lon: g.lon }, t0: t })
          salen.delete(el.clave)
        }
      }
    },
    /** Dónde se dibuja `clave` (que en su sitio iría en `propio`) en el instante `t`. */
    posicion(clave: string, propio: Punto, t: number): Punto {
      const s = salen.get(clave)
      if (s) {
        if (t - s.t0 >= DURACION_SALIDA_GRUPO_MS) salen.delete(clave)
        else return mezcla(s.desde, propio, curvaDeEntrada((t - s.t0) / DURACION_SALIDA_GRUPO_MS))
      }
      const v = van.get(clave)
      if (v) {
        if (t - v.t0 < DURACION_SALIDA_GRUPO_MS) return mezcla(propio, v.hasta, curvaDeEntrada((t - v.t0) / DURACION_SALIDA_GRUPO_MS))
        if (t - v.t0 < EN_EL_ICONO_MS) return v.hasta
        van.delete(clave)
      }
      return propio
    },
    /** ¿Alguien saliendo o yendo? (el bucle de dibujo sigue). */
    activo(t: number): boolean {
      for (const s of salen.values()) if (t - s.t0 < DURACION_SALIDA_GRUPO_MS) return true
      for (const v of van.values()) if (t - v.t0 < DURACION_SALIDA_GRUPO_MS) return true
      return false
    },
    /** Olvida a quien ya no está en el mapa. */
    podar(vivas: ReadonlySet<string>): void {
      for (const c of [...salen.keys()]) if (!vivas.has(c)) salen.delete(c)
      for (const c of [...van.keys()]) if (!vivas.has(c)) van.delete(c)
    },
  }
}
