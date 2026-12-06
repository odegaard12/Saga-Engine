/**
 * El chip de cobertura (D1, 26/10/2026): qué decirle al jugador sobre su conexión, sin pedir nada a la red.
 * Sólo lee lo que el móvil ya sabe: si hay cobertura (redEstado) y cuántos avances de nodo esperan en la cola local.
 * Función pura: es lo que prueba tests/js/estado_de_cobertura.cjs.
 */
export type EstadoDeCobertura = {
  /** `ajuste_panel` no sale de aquí: lo pone el chip unos segundos tras un cambio del organizador (24/11). */
  tipo:
    | 'sin_red'
    | 'esperando'
    | 'sincronizando'
    | 'acceso_caducado'
    | 'perfil_inexistente'
    | 'ajuste_panel'
    /** 06/12: lo pone el chip unos segundos al vaciarse la cola tras una caída (ver `trasLaCaida`). */
    | 'todo_subido'
  n: number
}

export function estadoDeCobertura(
  sinRed: boolean,
  pendientes: number,
  accesoCaducado = false,
  perfilNoExiste = false
): EstadoDeCobertura | null {
  const n = Math.max(0, Math.floor(Number(pendientes) || 0))
  if (sinRed) return n > 0 ? { tipo: 'esperando', n } : { tipo: 'sin_red', n: 0 }
  // 14/11: el servidor ya no conoce a este jugador: entrar de nuevo no lo arregla, hay que avisar a la organización.
  if (perfilNoExiste) return { tipo: 'perfil_inexistente', n }
  // 13/11: con red pero el servidor rechazando el acceso, la cola no sube nunca: no es «Sincronizando…».
  if (accesoCaducado) return { tipo: 'acceso_caducado', n }
  return n > 0 ? { tipo: 'sincronizando', n } : null
}

/**
 * 06/12: ¿toca decir «Todo subido»? Sólo si hubo avances esperando sin red (`esperando`) y ahora ya no queda nada
 * (`null`). Devuelve también si sigue habiendo algo esperando, para la siguiente lectura. Una vez por caída: tras
 * decirlo se olvida; un nodo que sube con red normal (sin pasar por `esperando`) no lo dice.
 */
export function trasLaCaida(
  habiaEsperando: boolean,
  nuevo: EstadoDeCobertura | null
): { esperando: boolean; todoSubido: boolean } {
  if (nuevo?.tipo === 'esperando') return { esperando: true, todoSubido: false }
  if (nuevo === null) return { esperando: false, todoSubido: habiaEsperando }
  return { esperando: habiaEsperando, todoSubido: false }
}

export type TextosDeCobertura = {
  /** Sin interfaz de red (modo avión, sin barras). */
  sinRed: string
  /**
   * 06/12: con interfaz pero sin respuesta (el servidor inalcanzable o una barra que no sirve). No se sabe cuál de las
   * dos: el mensaje es el mismo y tranquilo, se sigue jugando.
   */
  sinServidor: string
  esperando: (n: number) => string
  sincronizando: (n: number) => string
  accesoCaducado: string
  perfilInexistente: string
  ajustePanel: string
  todoSubido: string
}

export const TEXTOS_DE_COBERTURA: Record<'es' | 'gl', TextosDeCobertura> = {
  es: {
    sinRed: 'Sin cobertura · sigue jugando, se guarda todo',
    sinServidor: 'Sin servidor · sigue jugando, se guarda todo',
    esperando: (n) => `${n} ${n === 1 ? 'avance guardado' : 'avances guardados'} · suben solos al volver`,
    sincronizando: (n) => `Sincronizando… ${n}`,
    accesoCaducado: 'Tu acceso ha caducado · entra de nuevo desde la portada',
    perfilInexistente: 'Tu perfil ya no existe · avisa a la organización',
    ajustePanel: 'El organizador ha ajustado tu partida',
    todoSubido: 'Todo subido · ya cuenta',
  },
  gl: {
    sinRed: 'Sen cobertura · segue xogando, gárdase todo',
    sinServidor: 'Sen servidor · segue xogando, gárdase todo',
    esperando: (n) => `${n} ${n === 1 ? 'avance gardado' : 'avances gardados'} · soben sós ao volver`,
    sincronizando: (n) => `Sincronizando… ${n}`,
    accesoCaducado: 'O teu acceso caducou · entra de novo desde a portada',
    perfilInexistente: 'O teu perfil xa non existe · avisa á organización',
    ajustePanel: 'O organizador axustou a túa partida',
    todoSubido: 'Todo subido · xa conta',
  },
}
