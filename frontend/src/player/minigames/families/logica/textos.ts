import type { Locale } from '../../../../i18n'
import type { Dicho, Regla } from './motor'

/** Textos de los juegos de lógica (30/10) en es/gl/en. Viven aquí y no en core/textos.ts: son de estos tres juegos. */
type T = {
  empezar: string
  reintentar: string
  ronda: (i: number, n: number) => string
  enviando: string
  resuelto: string
  penalizacion: (s: number) => string
  fallos: (n: number) => string
  interrogatorio: {
    titulo: string
    intro: string
    /** 5/11: un caso resuelto, corto, en las reglas. */
    ejemplo: string
    caso: (i: number, n: number) => string
    regla: Record<Regla, string>
    pregunta: string
    dicho: (d: Dicho, nombres: string[], quien: number) => string
    mal: (s: number) => string
    /** Fallo en un caso escrito por el organizador: no hay caso nuevo, se repite. */
    malPropio: (s: number) => string
    bien: string
    /** Primero se señala y luego se acusa (un toque suelto no cuesta tiempo). */
    acusar: (nombre: string) => string
    culpable: string
    señala: string
  }
  mastermind: {
    titulo: string
    /** La frase y, detrás, los pasos (`core/Pasos.tsx`). */
    intro: (largo: number, intentos: number, repetir: boolean) => string[]
    probar: string
    borrar: string
    quedan: (n: number) => string
    exactas: string
    casi: string
    agotado: (s: number) => string
    simbolo: (i: number) => string
    /** 5/11: lo que dio el último intento, bien a la vista. */
    resultado: (exactas: number, casi: number) => string
  }
  balanza: {
    titulo: string
    intro: (bolas: number, pesadas: number) => string[]
    izquierda: string
    derecha: string
    pesar: string
    quedan: (n: number) => string
    señalar: string
    cancelar: string
    eligeBola: string
    resultado: (r: -1 | 0 | 1) => string
    ayuda: string
    mal: (s: number) => string
    bola: (i: number) => string
  }
}

const SIMBOLOS_ES = [
  'círculo',
  'triángulo',
  'cuadrado',
  'rombo',
  'estrella',
  'cruz',
  'corazón',
  'luna',
]
const SIMBOLOS_GL = [
  'círculo',
  'triángulo',
  'cadrado',
  'rombo',
  'estrela',
  'cruz',
  'corazón',
  'lúa',
]
const SIMBOLOS_EN = ['circle', 'triangle', 'square', 'diamond', 'star', 'cross', 'heart', 'moon']

const es: T = {
  empezar: 'Empezar',
  reintentar: 'Reintentar',
  ronda: (i, n) => `Ronda ${i}/${n}`,
  enviando: 'Avanzando…',
  resuelto: '¡Resuelto!',
  penalizacion: (s) => `+${s} s`,
  fallos: (n) => (n === 1 ? '1 fallo' : `${n} fallos`),
  interrogatorio: {
    titulo: 'Interrogatorio',
    intro:
      'Han robado la llave. Los sospechosos hablan, pero no todos dicen la verdad. Razona quién la tiene.',
    ejemplo:
      'Ejemplo: «Sólo uno dice la verdad». Ana: «La tengo yo». Bea: «Ana no la tiene». Una de las dos miente seguro; si Ana dijera la verdad, Bea también: imposible. Así que Ana miente y la tiene Bea.',
    caso: (i, n) => `Caso ${i}/${n}`,
    regla: { una_verdad: 'Sólo uno dice la verdad.', una_mentira: 'Sólo uno miente.' },
    pregunta: '¿Quién tiene la llave?',
    dicho: (d, nombres, quien) => {
      const yo = d.sobre === quien
      if (d.tipo === 'tiene')
        return yo ? '«La llave la tengo yo.»' : `«La llave la tiene ${nombres[d.sobre]}.»`
      if (d.tipo === 'no_tiene')
        return yo ? '«Yo no la tengo.»' : `«${nombres[d.sobre]} no la tiene.»`
      if (d.tipo === 'miente') return `«${nombres[d.sobre]} miente.»`
      return `«${nombres[d.sobre]} dice la verdad.»`
    },
    mal: (s) => `No era. +${s} s y caso nuevo.`,
    malPropio: (s) => `No era. +${s} s. Vuelve a pensarlo.`,
    bien: '¡Exacto!',
    culpable: 'Culpable',
    acusar: (n) => `Acusar a ${n}`,
    señala: 'Señala a quien la tiene',
  },
  mastermind: {
    titulo: 'Mastermind',
    resultado: (e, c) => (e + c === 0 ? 'Ninguno está en el código: descártalos.' : `● ${e} bien colocado${e === 1 ? '' : 's'} · ○ ${c} en otro sitio`),
    intro: (largo, intentos, repetir) => [
      'El cofre se abre con un código de símbolos. Adivínalo.',
      `Toca ${largo} símbolos y pulsa «Probar».${repetir ? ' Pueden repetirse.' : ''}`,
      '● bien colocado. ○ está, pero en otro sitio.',
      `Corrige y prueba otra vez: tienes ${intentos} intentos.`,
    ],
    probar: 'Probar',
    borrar: 'Borrar',
    quedan: (n) => (n === 1 ? 'Queda 1 intento' : `Quedan ${n} intentos`),
    exactas: 'bien colocados',
    casi: 'en otro sitio',
    agotado: (s) => `Sin intentos. +${s} s y código nuevo.`,
    simbolo: (i) => SIMBOLOS_ES[i],
  },
  balanza: {
    titulo: 'Balanza',
    intro: (bolas, pesadas) => [
      `De estas ${bolas} bolas, una pesa más. Encuéntrala.`,
      'Toca una bola: va a la izquierda. Otro toque, a la derecha; otro, fuera.',
      `Pulsa «Pesar» y mira qué lado baja. Tienes ${pesadas} pesadas.`,
      'Señala la que pesa más.',
    ],
    izquierda: 'Izquierda',
    derecha: 'Derecha',
    pesar: 'Pesar',
    quedan: (n) => (n === 1 ? 'Queda 1 pesada' : `Quedan ${n} pesadas`),
    señalar: 'Señalar la pesada',
    cancelar: 'Seguir pesando',
    eligeBola: 'Toca la bola que pesa más',
    resultado: (r) =>
      r === 0 ? 'Equilibrio' : r < 0 ? 'Pesa más la izquierda' : 'Pesa más la derecha',
    ayuda: 'Pon bolas en los dos platos',
    mal: (s) => `No era. +${s} s y empiezas de nuevo.`,
    bola: (i) => `Bola ${i + 1}`,
  },
}

const gl: T = {
  ...es,
  empezar: 'Comezar',
  reintentar: 'Tentar de novo',
  ronda: (i, n) => `Rolda ${i}/${n}`,
  enviando: 'Avanzando…',
  resuelto: 'Resolto!',
  fallos: (n) => (n === 1 ? '1 fallo' : `${n} fallos`),
  interrogatorio: {
    ...es.interrogatorio,
    intro:
      'Roubaron a chave. Os sospeitosos falan, pero non todos din a verdade. Razoa quen a ten.',
    ejemplo:
      'Exemplo: «Só un di a verdade». Ana: «Téñoa eu». Bea: «Ana non a ten». Se Ana dixese a verdade, Bea tamén: imposible. Así que Ana mente e tena Bea.',
    caso: (i, n) => `Caso ${i}/${n}`,
    regla: { una_verdad: 'Só un di a verdade.', una_mentira: 'Só un mente.' },
    pregunta: 'Quen ten a chave?',
    dicho: (d, nombres, quien) => {
      const yo = d.sobre === quien
      if (d.tipo === 'tiene')
        return yo ? '«A chave téñoa eu.»' : `«A chave tena ${nombres[d.sobre]}.»`
      if (d.tipo === 'no_tiene') return yo ? '«Eu non a teño.»' : `«${nombres[d.sobre]} non a ten.»`
      if (d.tipo === 'miente') return `«${nombres[d.sobre]} mente.»`
      return `«${nombres[d.sobre]} di a verdade.»`
    },
    mal: (s) => `Non era. +${s} s e caso novo.`,
    malPropio: (s) => `Non era. +${s} s. Volve pensalo.`,
    bien: 'Exacto!',
    culpable: 'Culpable',
    acusar: (n) => `Acusar a ${n}`,
    señala: 'Sinala a quen a ten',
  },
  mastermind: {
    ...es.mastermind,
    resultado: (e, c) => (e + c === 0 ? 'Ningún está no código: descártaos.' : `● ${e} ben colocado${e === 1 ? '' : 's'} · ○ ${c} noutro sitio`),
    intro: (largo, intentos, repetir) => [
      'O cofre ábrese cun código de símbolos. Adivíñao.',
      `Toca ${largo} símbolos e preme «Probar».${repetir ? ' Poden repetirse.' : ''}`,
      '● ben colocado. ○ está, pero noutro sitio.',
      `Corrixe e proba outra vez: tes ${intentos} intentos.`,
    ],
    probar: 'Probar',
    borrar: 'Borrar',
    quedan: (n) => (n === 1 ? 'Queda 1 intento' : `Quedan ${n} intentos`),
    exactas: 'ben colocados',
    casi: 'noutro sitio',
    agotado: (s) => `Sen intentos. +${s} s e código novo.`,
    simbolo: (i) => SIMBOLOS_GL[i],
  },
  balanza: {
    ...es.balanza,
    intro: (bolas, pesadas) => [
      `Destas ${bolas} bólas, unha pesa máis. Atópaa.`,
      'Toca unha bóla: vai á esquerda. Outro toque, á dereita; outro, fóra.',
      `Preme «Pesar» e mira que lado baixa. Tes ${pesadas} pesadas.`,
      'Sinala a que pesa máis.',
    ],
    izquierda: 'Esquerda',
    derecha: 'Dereita',
    pesar: 'Pesar',
    quedan: (n) => (n === 1 ? 'Queda 1 pesada' : `Quedan ${n} pesadas`),
    señalar: 'Sinalar a pesada',
    cancelar: 'Seguir pesando',
    eligeBola: 'Toca a bóla que pesa máis',
    resultado: (r) =>
      r === 0 ? 'Equilibrio' : r < 0 ? 'Pesa máis a esquerda' : 'Pesa máis a dereita',
    ayuda: 'Pon bólas nos dous pratos',
    mal: (s) => `Non era. +${s} s e comezas de novo.`,
    bola: (i) => `Bóla ${i + 1}`,
  },
}

const TEXTOS: Record<Locale, T> = { es, gl }

export function textosDeLogica(locale: string | null | undefined): T {
  return TEXTOS[(locale as Locale) in TEXTOS ? (locale as Locale) : 'es']
}
