/**
 * 30/11 (decisión del organizador): la marca de «juego de grupo» de los nodos. El nodo es el de siempre (cubo en 3D,
 * estación en 2D) y lleva una chapita con tres siluetas de personas: se ve de lejos y no tapa el símbolo del tipo.
 * La pintan `dibujarMoneda` (2D) y la chapa del cubo (3D); sin dependencias, para no cerrar ningún ciclo de imports.
 */

export const FONDO_GRUPO = '#1e293b' // no-tema: fondo de la chapita de grupo, horneado en la imagen del nodo
export const FONDO_GRUPO_HECHO = '#6b7280' // no-tema: chapita de grupo de un nodo ya hecho
const BLANCO = '#ffffff' // no-tema: siluetas y borde, horneados en la imagen del nodo

/** Tres personas (la del centro delante y más grande) dentro de un círculo de radio `r` centrado en (cx, cy). */
export function pintarSiluetas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color = BLANCO
): void {
  const persona = (x: number, y: number, s: number) => {
    ctx.beginPath()
    ctx.arc(x, y - s * 0.55, s * 0.32, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(x, y + s * 0.38, s * 0.55, s * 0.45, 0, Math.PI, 0)
    ctx.fill()
  }
  ctx.save()
  ctx.fillStyle = color
  ctx.strokeStyle = FONDO_GRUPO
  persona(cx - r * 0.42, cy + r * 0.02, r * 0.5)
  persona(cx + r * 0.42, cy + r * 0.02, r * 0.5)
  // La del centro, con un perfil del fondo para que se separe de las de detrás.
  ctx.lineWidth = r * 0.12
  ctx.beginPath()
  ctx.arc(cx, cy - r * 0.62 * 0.55 + r * 0.06, r * 0.62 * 0.32 + r * 0.05, 0, Math.PI * 2)
  ctx.fillStyle = ctx.strokeStyle
  ctx.fill()
  ctx.fillStyle = color
  persona(cx, cy + r * 0.12, r * 0.62)
  ctx.restore()
}

/** La chapita entera (borde blanco, fondo oscuro y siluetas), para la estación 2D. */
export function pintarChapitaDeGrupo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  apagado: boolean
): void {
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = BLANCO
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x, y, r * 0.82, 0, Math.PI * 2)
  ctx.fillStyle = apagado ? FONDO_GRUPO_HECHO : FONDO_GRUPO
  ctx.fill()
  ctx.restore()
  pintarSiluetas(ctx, x, y + r * 0.04, r * 0.72)
}
