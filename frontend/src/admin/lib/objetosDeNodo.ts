import type { AdminReactOverviewStage } from './adminApi'

/** Lo que pide y lo que da un nodo, en palabras (para la tarjeta del editor y la ficha de campo). */
export function objetosDeNodo(stage: AdminReactOverviewStage): { pide: string; pideId: string; da: string } {
  const s = stage as unknown as {
    required_item_id?: string
    required_item_label?: string
    physical_item_id?: string
    physical_item_label?: string
    config?: { reward_item_id?: string; reward_item_label?: string }
  }
  const pide = String(s.required_item_label || s.required_item_id || '').trim()
  const da = String(
    s.physical_item_label || s.physical_item_id || s.config?.reward_item_label || s.config?.reward_item_id || ''
  ).trim()
  return { pide, pideId: String(s.required_item_id || "").trim(), da }
}
