/**
 * 06/12: avances que un móvil tiene sin subir (lo dice en cada latido, ver `por_subir` en /api/heartbeat). Tras una
 * caída del servidor el latido y la cola se ponen al día por separado: el panel lo enseña para no cerrar la
 * clasificación con alguien a medio subir. Sin React ni red (se prueba en tests/js/caidas_06_12.cjs).
 */

export function textoPorSubir(n: unknown): string {
  const k = Math.floor(Number(n) || 0)
  if (k <= 0) return ''
  return k === 1 ? '1 avance por subir' : `${k} avances por subir`
}

/** La línea de aviso antes de cerrar la clasificación; vacía si nadie tiene nada pendiente. */
export function avisoPorSubirAlCerrar(lista: readonly { nombre: string; n: number }[] | undefined): string {
  const con = (lista ?? []).filter((x) => Number(x?.n) > 0)
  if (!con.length) return ''
  const nombres = con.map((x) => `${x.nombre} (${x.n})`).join(', ')
  return `Con avances sin subir en el móvil: ${nombres}. Si cierras ahora, ${con.length === 1 ? 'queda' : 'quedan'} como no ${con.length === 1 ? 'terminado' : 'terminados'} hasta que suban. Mejor esperar a que tengan cobertura.`
}
