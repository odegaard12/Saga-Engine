/**
 * 10/12 (el organizador: «no se distingue el tipo de nodo»): una chapita discreta en la esquina de arriba a la izquierda de cada
 * estación 2D (la de grupo va arriba a la derecha y la ✓ de hecho abajo a la derecha) con el icono de línea del tipo
 * (checkpoint, QR, minijuego, coleccionable): los trazos son los de PlayerIcons (`TRAZOS_DEL_TIPO_DE_NODO`), sin emojis. Fondo
 * del color del tipo, para que también se lea en las estaciones grises de los hechos.
 */
import { TRAZOS_DEL_TIPO_DE_NODO } from '../PlayerIcons'
import { COLOR_TIPO } from '../bolaRenderizada'
import type { TipoDeNodo } from '../nodosTresD'

/** Medidas (px a tamaño 1) de la chapita y su sitio respecto al centro (× radio de la ficha). */
export const MARCA_DE_TIPO = { radio: 4.7, borde: 1, desfase: 0.74 } as const

/** Dibuja la marca de `tipo` en la esquina de arriba a la izquierda de una ficha de radio `r` centrada en (c, c). */
export function pintarMarcaDeTipo(ctx: CanvasRenderingContext2D, c: number, r: number, tipo: TipoDeNodo): void {
  const { radio, borde, desfase } = MARCA_DE_TIPO
  const x = c - r * desfase
  const y = c - r * desfase
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, radio + borde, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff' // no-tema: borde de la marca de tipo, horneado en la imagen del nodo
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x, y, radio, 0, Math.PI * 2)
  ctx.fillStyle = COLOR_TIPO[tipo] // no-tema: color del tipo, horneado en la imagen del nodo
  ctx.fill()
  // El icono (cuadrícula de 24) dentro del círculo, a la medida de su diámetro útil.
  const lado = radio * 1.45
  ctx.translate(x - lado / 2, y - lado / 2)
  ctx.scale(lado / 24, lado / 24)
  ctx.strokeStyle = '#ffffff' // no-tema: trazo de la marca de tipo, horneado en la imagen del nodo
  ctx.lineWidth = 2.4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const d of TRAZOS_DEL_TIPO_DE_NODO[tipo]) ctx.stroke(new Path2D(d))
  ctx.restore()
}
