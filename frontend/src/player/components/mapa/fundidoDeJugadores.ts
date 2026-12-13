/**
 * 13/12 (Óscar: «cuando alejo se fusionan y de golpe se ponen en 2D»): al alejar, los que se pisan pasan a un icono de grupo con su número
 * (y al acercar el grupo se abre en retratos). Antes ese cambio era de golpe; ahora lo que entra sale de 0 a 1 y lo que se va se desvanece
 * de 1 a 0 durante `DURACION_FUNDIDO_JUGADORES_MS` (los 600 ms y la curva suave de la entrada de los nodos), en el mismo sitio: es un cruce,
 * nunca hay un instante sin nadie. Módulo puro (sin mapa ni reloj propio) para probarlo en Node.
 */
import { curvaDeEntrada } from './entradaDeNodos'

export const DURACION_FUNDIDO_JUGADORES_MS = 600

export type Saliente<B> = { base: B; /** Lo que queda de él (1 → 0). */ k: number }

export function crearFundidoDeJugadores<B extends { clave: string }>() {
  let previas = new Map<string, B>()
  const entra = new Map<string, number>()
  const sale = new Map<string, { base: B; desde: number }>()
  const k = (desde: number, ahora: number) => curvaDeEntrada((ahora - desde) / DURACION_FUNDIDO_JUGADORES_MS)
  return {
    /**
     * Se rehízo el plan: `bases` son los de ahora. El primer plan (nadie antes) y «reducir movimiento» no funden. `seVeia(clave)`: los que
     * se pintaban como retrato o icono (quien iba con cuerpo 3D se encoge solo en la capa de avatares y no deja fantasma).
     */
    cambiar(bases: readonly B[], ahora: number, reducido: boolean, seVeia: (clave: string) => boolean = () => true): void {
      const hoy = new Map(bases.map((b) => [b.clave, b]))
      if (!reducido && previas.size > 0) {
        for (const c of hoy.keys()) {
          if (!previas.has(c) && !sale.has(c)) entra.set(c, ahora)
          sale.delete(c)
        }
        for (const [c, b] of previas) if (!hoy.has(c) && seVeia(c)) sale.set(c, { base: b, desde: ahora })
      } else {
        entra.clear()
        sale.clear()
      }
      previas = hoy
    },
    /** Lo que ha entrado de ese elemento (1 si no está entrando). */
    entrada(clave: string, ahora: number): number {
      const t = entra.get(clave)
      if (t === undefined) return 1
      if (ahora - t >= DURACION_FUNDIDO_JUGADORES_MS) {
        entra.delete(clave)
        return 1
      }
      return k(t, ahora)
    },
    /** Los que se están yendo (con lo que queda de ellos), y quita los que ya acabaron. */
    salientes(ahora: number): Saliente<B>[] {
      const fuera: Saliente<B>[] = []
      for (const [c, s] of [...sale]) {
        if (ahora - s.desde >= DURACION_FUNDIDO_JUGADORES_MS) sale.delete(c)
        else fuera.push({ base: s.base, k: 1 - k(s.desde, ahora) })
      }
      return fuera
    },
    /** ¿Queda algo fundiéndose? (el bucle de dibujo sigue mientras tanto). */
    activo(ahora: number): boolean {
      for (const t of entra.values()) if (ahora - t < DURACION_FUNDIDO_JUGADORES_MS) return true
      for (const s of sale.values()) if (ahora - s.desde < DURACION_FUNDIDO_JUGADORES_MS) return true
      return false
    },
  }
}
