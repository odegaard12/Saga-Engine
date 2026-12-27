const plano = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** ¿Están todas las palabras buscadas en alguno de los textos? Sin mirar tildes ni mayúsculas; vacío = todo. */
export function coincide(busqueda: string, ...textos: Array<string | number | null | undefined>): boolean {
  const donde = plano(textos.filter((t) => t !== null && t !== undefined).join(' '))
  return plano(busqueda)
    .split(/\s+/)
    .every((palabra) => donde.includes(palabra))
}
