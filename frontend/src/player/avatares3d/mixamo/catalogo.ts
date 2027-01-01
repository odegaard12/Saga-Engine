import type { ParteDeAvatar, AvatarConfig } from '../../avatares/avatarConfig'
import type { Personaje } from '../../avatares/personajes'

/**
 * El catálogo de los avatares 3D (personajes de Mixamo): lo que NO depende del
 * navegador ni de three.js, para poder comprobarlo en Node y compararlo con el
 * servidor (`backend/app/runtime/personajes.py`).
 *
 * Un aspecto se guarda DENTRO de `parts` del avatar de siempre:
 *
 *   { character: 'peregrino', parts: { mx: 'Ch01', top: 0, pants: 10, hair: 4,
 *                                      cabeza: 'boina', manoD: 'bordon' } }
 *
 * `character` sigue siendo uno de los diez de la lista antigua: lo exige el servidor
 * y mantiene válido el formato para cualquier cosa que sólo conozca el nombre. Los
 * jugadores de la versión 2D (sólo `character`) pasan a su personaje 3D con
 * `MX_DE_LEGACY`. En el mapa, lejos o sin modelo, se ve el retrato redondo. La unicidad
 * compara el hash de la forma canónica ENTERA, así que dos jugadores pueden
 * llevar el mismo personaje si cambian un color o un complemento.
 */

export const MX_IDS = [
  'Ch01',
  'Ch02',
  'Ch08',
  'Ch21',
  'Ch22',
  'Ch23',
  'Ch26',
  'Ch28',
  'Ch31',
  'Ch37',
] as const
export type MxId = (typeof MX_IDS)[number]

export const MX_NOMBRES: Record<MxId, string> = {
  Ch01: 'Xoán',
  Ch02: 'Antía',
  Ch08: 'Brais',
  Ch21: 'Uxía',
  Ch22: 'Iria',
  Ch23: 'Martiño',
  Ch26: 'Carme',
  Ch28: 'Breixo',
  Ch31: 'Pelayo',
  Ch37: 'Noa',
}

/**
 * El valor de `character` que se guarda con cada personaje 3D. Lo exige el servidor (y los
 * jugadores antiguos de la versión 2D sólo tienen esto): ver `personajes.ts`.
 */
export const MX_LEGACY: Record<MxId, Personaje> = {
  Ch01: 'peregrino',
  Ch02: 'marinheira',
  Ch08: 'gaiteiro',
  Ch21: 'bruxa',
  Ch22: 'exploradora',
  Ch23: 'explorador',
  Ch26: 'vikinga',
  Ch28: 'explorador',
  Ch31: 'vikingo',
  Ch37: 'peregrino',
}

/**
 * Quien eligió un personaje en la versión 2D (sólo tiene `character`, sin `parts`) pasa a este
 * personaje 3D. Es inyectiva: dos jugadores antiguos distintos siguen siendo distintos.
 */
export const MX_DE_LEGACY: Record<Personaje, MxId> = {
  explorador: 'Ch23',
  exploradora: 'Ch22',
  vikingo: 'Ch31',
  vikinga: 'Ch26',
  peregrino: 'Ch01',
  bruxa: 'Ch21',
  marinheira: 'Ch02',
  gaiteiro: 'Ch08',
  can: 'Ch28',
  raposo: 'Ch37',
}

export type ColorDeRopa = {
  es: string
  gl: string
  /** Color base (`#rrggbb`). */
  tint: string
  /** Cuánto manda el tinte sobre la textura original (0..1). */
  amt: number
  plaid?: { a: string; b: string; c: string; s: number }
}

const C = (es: string, gl: string, tint: string, amt = 0.92): ColorDeRopa => ({ es, gl, tint, amt })

export const COLORES_DE_ROPA: readonly ColorDeRopa[] = [
  C('Azul Galicia', 'Azul Galicia', '#0d5fb3'),
  C('Blanco lino', 'Branco liño', '#ece7da', 0.95),
  C('Verde pino', 'Verde piñeiro', '#3f6b3c'),
  C('Rojo teja', 'Vermello tella', '#a8402b'),
  C('Mostaza', 'Mostaza', '#c79a2b'),
  C('Granate', 'Granate', '#6d1f2c'),
  C('Gris pizarra', 'Gris lousa', '#5b6670'),
  C('Marrón tierra', 'Marrón terra', '#6f4b2e'),
  C('Arena', 'Area', '#c8b48a'),
  C('Amarillo chubasquero', 'Amarelo chuvasqueiro', '#f2c200', 0.95),
  C('Azul marino', 'Azul mariño', '#1e2a4a'),
  C('Negro', 'Negro', '#1c1c1f'),
  C('Naranja', 'Laranxa', '#d8742a'),
  C('Rosa palo', 'Rosa pálido', '#d79a9a'),
  {
    ...C('Tartán verde', 'Tartán verde', '#2f5d3a', 0.96),
    plaid: { a: '#12331d', b: '#c9b25a', c: '#f2eedd', s: 6 },
  },
  {
    ...C('Tartán rojo', 'Tartán vermello', '#a01f27', 0.96),
    plaid: { a: '#4a0c12', b: '#e0c070', c: '#ffffff', s: 6 },
  },
  {
    ...C('Tartán Galicia', 'Tartán Galicia', '#0d5fb3', 0.96),
    plaid: { a: '#06306a', b: '#f2f2f2', c: '#9ec4ee', s: 6 },
  },
  // 30/11 (tienda nueva): más colores para combinar con los estilos. Sólo al final: lo guardado es el índice.
  C('Azul cielo', 'Azul ceo', '#5e9fd8'),  // no-tema: color de la tela
  C('Turquesa', 'Turquesa', '#1f9a96'),  // no-tema: color de la tela
  C('Lavanda', 'Lavanda', '#8f7cc2'),  // no-tema: color de la tela
  C('Verde menta', 'Verde menta', '#7fc3a0', 0.94),  // no-tema: color de la tela
  // 27/12 (personajes nuevos): la prenda tal como viene, sin teñir (como el calzado «Original»).
  C('Original', 'Orixinal', '#8a8178', 0),  // no-tema: color de la muestra
]
/** El índice de «Original» en la ropa y en el pelo. */
export const ROPA_ORIGINAL = 21
export const PELO_ORIGINAL = 8

/**
 * Cómo se SIRVEN los colores de ropa en la tienda (2/11): agrupados en neutros, azules, verdes, cálidos y tartanes.
 * Sólo es el orden en pantalla: lo que se guarda en el aspecto sigue siendo el índice de `COLORES_DE_ROPA`, que no se
 * puede reordenar sin cambiar la ropa de todos los jugadores.
 */
export const ORDEN_DE_COLORES_DE_ROPA: readonly number[] = [
  21, // tal como viene
  1, 8, 6, 11, // neutros: blanco, arena, gris, negro
  0, 17, 10, 18, // azules: Galicia, cielo, marino, turquesa
  2, 20, // verdes: pino, menta
  19, // lavanda
  9, 4, 12, 3, 5, 13, 7, // cálidos: amarillo, mostaza, naranja, rojo, granate, rosa, marrón
  14, 15, 16, // tartanes
]

/**
 * 19/10/2026: el calzado es el del propio modelo, teñido (los zapatos hechos por código quedaban «hinchados» y no se
 * ajustaban; los del modelo siempre encajan). El 0 es «como viene».
 */
export const COLORES_DE_CALZADO: readonly ColorDeRopa[] = [
  C('Original', 'Orixinal', '#8a8178', 0),
  C('Negro', 'Negro', '#1c1c1f'),
  C('Blanco', 'Branco', '#ece7da', 0.95),
  C('Marrón cuero', 'Marrón coiro', '#5a3a22'),
  C('Gris', 'Gris', '#6b7078'),
  C('Azul marino', 'Azul mariño', '#1e2a4a'),
  C('Rojo teja', 'Vermello tella', '#a8402b'),
  C('Verde pino', 'Verde piñeiro', '#3f6b3c'),
  C('Mostaza', 'Mostaza', '#c79a2b'),
]

export const COLORES_DE_PELO: readonly ColorDeRopa[] = [
  C('Negro', 'Negro', '#1b1714'),
  C('Castaño oscuro', 'Castaño escuro', '#3a2418'),
  C('Castaño', 'Castaño', '#6a4528'),
  C('Rubio', 'Loiro', '#c79a4a', 0.9),
  C('Pelirrojo', 'Roxo', '#a8431f'),
  C('Canoso', 'Canoso', '#8f8f92', 0.9),
  C('Blanco', 'Branco', '#d8d6d0', 0.9),
  C('Azul fantasía', 'Azul fantasía', '#2a5aa8', 0.9),
  C('Original', 'Orixinal', '#8a8178', 0),  // no-tema: color de la muestra
]
/**
 * 28/12: con «Original», el pelo que lleva quien no puede ir con el de su textura. El de Carme es un recogido casi del color
 * de la piel: de espaldas en el mapa parecía una cara sin rasgos. Castaño dorado; el rubio sigue en la paleta.
 */
const PELO_DE_SERIE: Partial<Record<MxId, ColorDeRopa>> = { Ch26: C('Original', 'Orixinal', '#7d5230', 0.9) } // no-tema: pelo

export const colorDePelo = (a: { mx: MxId; hair: number }): ColorDeRopa =>
  (COLORES_DE_PELO[a.hair]?.amt === 0 && PELO_DE_SERIE[a.mx]) || COLORES_DE_PELO[a.hair]

/** En pantalla, el pelo «Original» primero (lo guardado es el índice, que no se reordena). */
export const ORDEN_DE_COLORES_DE_PELO: readonly number[] = [8, 0, 1, 2, 3, 4, 5, 6, 7]

/**
 * 30/11/2026 (tienda nueva, aprobada por el organizador): ESTILOS de la camiseta, dibujados por sombreado sobre la
 * propia prenda de cada personaje (sin mallas nuevas: ver `PATRON` en motor/look.ts). El color de la prenda sigue
 * siendo el de `top`; el estilo pone encima su segundo color (`color2`). «Chubasquero» es la camiseta como
 * impermeable (tela lisa de plástico y cremallera); con el sueste, el traje de agua.
 *
 * Lo que se guarda es el ÍNDICE (`est` en `parts`; 0 = lisa): sólo se añade al final, nunca se reordena. Espejo de
 * NOMBRES_ESTILO en backend/app/runtime/desbloqueables_catalogo.py (clave `estilo:N`).
 */
export type Patron =
  | 'lisa'
  | 'rayas'
  | 'finas'
  | 'cuadros'
  | 'lenador'
  | 'franja'
  | 'degradado'
  | 'ola'
  | 'camuflaje'
  | 'escudo'
  | 'numero'
  | 'chubasquero'
/** El número de cada patrón en el sombreador (`uPlO`: 0 nada, 1 tartán por UV, 2.. los de aquí; ver PATRON en look.ts). */
export const PATRON_EN_SOMBREADOR: Record<Patron, number> = {
  lisa: 0,
  rayas: 2,
  finas: 3,
  cuadros: 4,
  lenador: 5,
  franja: 6,
  degradado: 7,
  ola: 8,
  camuflaje: 9,
  escudo: 10,
  numero: 11,
  chubasquero: 12,
}
export type EstiloDeRopa = { es: string; gl: string; patron: Patron; color2: string }
const E = (es: string, gl: string, patron: Patron, color2 = '#f3efe4'): EstiloDeRopa => ({  // no-tema: color de la tela
  es,
  gl,
  patron,
  color2,
})
export const ESTILOS_DE_ROPA: readonly EstiloDeRopa[] = [
  E('Lisa', 'Lisa', 'lisa'),
  E('Marinera', 'Mariñeira', 'finas'),
  E('Rayas blancas', 'Raias brancas', 'rayas'),
  E('Rayas negras', 'Raias negras', 'rayas', '#1c1c1f'),  // no-tema: color de la tela
  E('Rayas rojas', 'Raias vermellas', 'rayas', '#b3322a'),  // no-tema: color de la tela
  E('Rayas amarillas', 'Raias amarelas', 'rayas', '#f2c200'),  // no-tema: color de la tela
  E('Rayas azules', 'Raias azuis', 'rayas', '#1e2a4a'),  // no-tema: color de la tela
  E('Vichy', 'Vichy', 'cuadros'),
  E('Leñador', 'Leñador', 'lenador', '#1c1c1f'),  // no-tema: color de la tela
  E('Cuadros verdes', 'Cadros verdes', 'cuadros', '#2f5d3a'),  // no-tema: color de la tela
  E('Cuadros marino', 'Cadros mariños', 'cuadros', '#1e2a4a'),  // no-tema: color de la tela
  E('Chubasquero', 'Chuvasqueiro', 'chubasquero'),
  E('Franja', 'Franxa', 'franja'),
  E('Degradado', 'Degradado', 'degradado', '#e0892f'),  // no-tema: color de la tela
  E('Ola da ría', 'Onda da ría', 'ola'),
  E('Monte', 'Monte', 'camuflaje', '#3a4a2a'),  // no-tema: color de la tela
  E('Vikinga', 'Viquinga', 'escudo', '#d9a521'),  // no-tema: color de la tela
  E('Equipo 7', 'Equipo 7', 'numero'),
]
/**
 * Los estilos que NO se ofrecen en un personaje porque no aguantan en su ropa (revisados con captura uno a uno, 28/12).
 * Uno guardado así se pinta liso (ver `estiloQueSePinta`), nunca roto.
 */
export const ESTILOS_QUE_NO_VALEN: Readonly<Partial<Record<MxId, readonly Patron[]>>> = {
  // 28/12, personajes nuevos: Xoán (chaleco) y Breixo (cazadora) llevan la prenda abierta, y lo que va en el centro del
  // pecho cae en la camiseta de debajo; a Brais la sudadera le parte el escudo y el número.
  Ch01: ['franja', 'escudo', 'numero'],
  Ch08: ['escudo', 'numero'],
  Ch28: ['franja', 'escudo', 'numero'],
}
/**
 * Complementos que no se ofrecen en un personaje (revisados con captura): la cinta de deporte no cabe en el pelo afro de Brais,
 * que la atraviesa. Uno guardado así simplemente no se pinta.
 */
export const COMPLEMENTOS_QUE_NO_VALEN: Readonly<Partial<Record<MxId, readonly Complemento[]>>> = {
  Ch08: ['cinta'],
}
export function complementoValePara(mx: MxId, c: Complemento): boolean {
  return !(COMPLEMENTOS_QUE_NO_VALEN[mx] ?? []).includes(c)
}

/** ¿Se ofrece el estilo `i` en este personaje? */
export function estiloValePara(mx: MxId, i: number): boolean {
  const e = ESTILOS_DE_ROPA[i]
  return Boolean(e) && (i === 0 || !(ESTILOS_QUE_NO_VALEN[mx] ?? []).includes(e.patron))
}
/** El estilo que de verdad se pinta (0 si el guardado no vale en este personaje). */
export function estiloQueSePinta(a: { mx: MxId; est?: number }): number {
  const i = a.est ?? 0
  return estiloValePara(a.mx, i) ? i : 0
}

export type Hueco = 'cabeza' | 'cara' | 'cuello' | 'espalda' | 'cintura' | 'manoD' | 'manoI' | 'dos'
export type Complemento =
  | 'casco'
  | 'boina'
  | 'sombrero'
  | 'monteira'
  | 'pano'
  | 'sueste'
  | 'gorra'
  | 'mochila'
  | 'mochilaP'
  | 'coroza'
  | 'faixa'
  | 'cabaza'
  | 'bordon'
  | 'paraguas'
  | 'cesta'
  | 'gaita'
  | 'mochila_vikinga'
  | 'hacha'
  | 'maza'
  | 'sacho'
  | 'gorro_lana'
  | 'cinta'
  | 'mochila_dia'
  | 'rinonera'
  | 'baston'
  | 'linterna'
  | 'gafas_sol'
  | 'gafas_monte'
  | 'buff'
  | 'capa_agua'
  | 'cantimplora'
  | 'panuelo_cuello'
  | 'farol'
  | 'vieira'
export type Mano = 'L' | 'R'

/**
 * Complementos retirados mientras se arreglan (19/10/2026, el organizador: «lo que esté mal se quita hasta que se corrija»):
 * la tienda no los enseña y el motor no los pinta, pero siguen siendo válidos para que nadie pierda su aspecto guardado.
 */
export const EN_REVISION: ReadonlySet<Complemento> = new Set<Complemento>([
  'gorra',
  'gorro_lana',
  // 20/10: gafas y buff no encajaban bien en la cara y el cuello (el organizador: «quítalas»); vuelven cuando se rehagan.
  'gafas_sol',
  'gafas_monte',
  'buff',
  // 22/11: nuevos, sin dar por buenos todavía (capturas con defectos): ocultos hasta rehacerlos.
  'capa_agua',
  'cantimplora',
  'panuelo_cuello',
  'farol',
  'vieira',
])

/** Qué clase de objeto es (estable: no cambia aunque cambie el nombre o el orden de la tienda). */
export type CategoriaDeComplemento = 'tocado' | 'cara' | 'cuello' | 'espalda' | 'cintura' | 'mano'
/** De dónde viene (estable): gallego, de ruta/peregrino, vikingo. */
export type TemaDeComplemento = 'galego' | 'ruta' | 'viquingo'

export const HUECOS: readonly {
  clave: Hueco
  es: string
  gl: string
  items: readonly Complemento[]
}[] = [
  {
    clave: 'cabeza',
    es: 'Cabeza',
    gl: 'Cabeza',
    // 19/10: primero lo de ruta de hoy; lo tradicional y lo vikingo detrás («hay ropa que son estereotipos»).
    items: [
      'gorra',
      'gorro_lana',
      'cinta',
      'sombrero',
      'sueste',
      'boina',
      'pano',
      'monteira',
      'casco',
    ],
  },
  { clave: 'cara', es: 'Gafas', gl: 'Lentes', items: ['gafas_sol', 'gafas_monte'] },
  { clave: 'cuello', es: 'Cuello', gl: 'Pescozo', items: ['capa_agua', 'panuelo_cuello', 'vieira', 'buff'] },
  {
    clave: 'espalda',
    es: 'Espalda',
    gl: 'Costas',
    items: ['mochila_dia', 'mochila', 'mochilaP', 'mochila_vikinga', 'coroza'],
  },
  { clave: 'cintura', es: 'Cintura', gl: 'Cintura', items: ['rinonera', 'cantimplora', 'cabaza', 'faixa'] },
  {
    clave: 'manoD',
    es: 'Mano derecha',
    gl: 'Man dereita',
    items: ['baston', 'linterna', 'farol', 'paraguas', 'bordon', 'sacho', 'hacha', 'maza'],
  },
  { clave: 'manoI', es: 'Mano izquierda', gl: 'Man esquerda', items: ['cesta'] },
  { clave: 'dos', es: 'Ambas manos', gl: 'Ambas mans', items: ['gaita'] },
]

export type FichaDeComplemento = {
  /** Identificador estable (no cambia aunque cambie el nombre que se enseña). */
  id: Complemento
  categoria: CategoriaDeComplemento
  tema: TemaDeComplemento
  hueco: Hueco
  ocupa: readonly Mano[]
  es: string
  gl: string
}

const F = (
  id: Complemento,
  categoria: CategoriaDeComplemento,
  tema: TemaDeComplemento,
  hueco: Hueco,
  ocupa: readonly Mano[],
  es: string,
  gl: string
): FichaDeComplemento => ({ id, categoria, tema, hueco, ocupa, es, gl })

export const COMPLEMENTOS: Record<Complemento, FichaDeComplemento> = {
  casco: F('casco', 'tocado', 'viquingo', 'cabeza', [], 'Casco vikingo', 'Casco viquingo'),
  boina: F('boina', 'tocado', 'galego', 'cabeza', [], 'Boina', 'Boina'),
  sombrero: F(
    'sombrero',
    'tocado',
    'ruta',
    'cabeza',
    [],
    'Sombrero de peregrino',
    'Sombreiro de peregrino'
  ),
  monteira: F('monteira', 'tocado', 'galego', 'cabeza', [], 'Monteira', 'Monteira'),
  pano: F('pano', 'tocado', 'galego', 'cabeza', [], 'Pañuelo de cabeza', 'Pano da cabeza'),
  sueste: F(
    'sueste',
    'tocado',
    'galego',
    'cabeza',
    [],
    'Sueste de marinero',
    'Sueste de mariñeiro'
  ),
  gorra: F('gorra', 'tocado', 'ruta', 'cabeza', [], 'Gorra de ruta', 'Gorra de ruta'),
  mochila: F('mochila', 'espalda', 'ruta', 'espalda', [], 'Mochila', 'Mochila'),
  mochilaP: F(
    'mochilaP',
    'espalda',
    'ruta',
    'espalda',
    [],
    'Mochila de peregrino',
    'Mochila de peregrino'
  ),
  coroza: F('coroza', 'espalda', 'galego', 'espalda', [], 'Coroza de junco', 'Coroza de xunco'),
  faixa: F('faixa', 'cintura', 'galego', 'cintura', [], 'Faja', 'Faixa'),
  cabaza: F(
    'cabaza',
    'cintura',
    'ruta',
    'cintura',
    [],
    'Calabaza de peregrino',
    'Cabaza de peregrino'
  ),
  bordon: F('bordon', 'mano', 'ruta', 'manoD', ['R'], 'Bordón de peregrino', 'Caxato de peregrino'),
  paraguas: F('paraguas', 'mano', 'galego', 'manoD', ['R'], 'Paraguas', 'Paraugas'),
  cesta: F(
    'cesta',
    'mano',
    'galego',
    'manoI',
    ['L'],
    'Cesta con grelos y setas',
    'Cesta con grelos e cogomelos'
  ),
  gaita: F('gaita', 'mano', 'galego', 'dos', ['R', 'L'], 'Gaita gallega', 'Gaita galega'),
  mochila_vikinga: F(
    'mochila_vikinga',
    'espalda',
    'viquingo',
    'espalda',
    [],
    'Escudo vikingo',
    'Escudo viquingo'
  ),
  hacha: F('hacha', 'mano', 'viquingo', 'manoD', ['R'], 'Hacha vikinga', 'Machada viquinga'),
  maza: F('maza', 'mano', 'viquingo', 'manoD', ['R'], 'Maza de madera', 'Maza de madeira'),
  sacho: F('sacho', 'mano', 'galego', 'manoD', ['R'], 'Sacho', 'Sacho'),
  gorro_lana: F('gorro_lana', 'tocado', 'ruta', 'cabeza', [], 'Gorro de lana', 'Gorro de la'),
  cinta: F('cinta', 'tocado', 'ruta', 'cabeza', [], 'Cinta de deporte', 'Cinta de deporte'),
  mochila_dia: F(
    'mochila_dia',
    'espalda',
    'ruta',
    'espalda',
    [],
    'Mochila de día',
    'Mochila de día'
  ),
  rinonera: F('rinonera', 'cintura', 'ruta', 'cintura', [], 'Riñonera', 'Riñoneira'),
  baston: F('baston', 'mano', 'ruta', 'manoD', ['R'], 'Bastón de trekking', 'Bastón de trekking'),
  linterna: F('linterna', 'mano', 'ruta', 'manoD', ['R'], 'Linterna', 'Lanterna'),
  gafas_sol: F('gafas_sol', 'cara', 'ruta', 'cara', [], 'Gafas de sol', 'Lentes de sol'),
  gafas_monte: F(
    'gafas_monte',
    'cara',
    'ruta',
    'cara',
    [],
    'Gafas de montaña',
    'Lentes de montaña'
  ),
  buff: F('buff', 'cuello', 'ruta', 'cuello', [], 'Buff de cuello', 'Buff de pescozo'),
  // 22/11: capa de agua, pañuelo y vieira comparten el hueco «cuello» (se excluyen entre sí); cantimplora al cinto; farol en la mano.
  capa_agua: F('capa_agua', 'cuello', 'galego', 'cuello', [], 'Capa de agua', 'Capa de auga'),
  cantimplora: F('cantimplora', 'cintura', 'ruta', 'cintura', [], 'Cantimplora', 'Cantimplora'),
  panuelo_cuello: F(
    'panuelo_cuello',
    'cuello',
    'ruta',
    'cuello',
    [],
    'Pañuelo de cuello',
    'Pano de pescozo'
  ),
  farol: F('farol', 'mano', 'ruta', 'manoD', ['R'], 'Farol de mano', 'Farol de man'),
  vieira: F('vieira', 'cuello', 'ruta', 'cuello', [], 'Vieira', 'Vieira'),
}

/**
 * Los complementos que se agarran con la mano (llevan clips de agarre horneados en Blender, `hold-<Ch>.glb`). Sacho,
 * hacha y maza se hacen por código y usan el agarre horneado más parecido (bordón o paraguas: `MANO_PROCEDURAL` en
 * el motor, acc.js).
 */
export const SE_AGARRAN: readonly Complemento[] = [
  'bordon',
  'paraguas',
  'cesta',
  'gaita',
  'sacho',
  'hacha',
  'maza',
  'baston',
  'linterna',
  'farol',
]

/**
 * Los gestos de la hoja de tocarte y de la tienda: clips `ge__*` del archivo de animaciones. r16: sólo los que se
 * notan a la distancia del mapa (los brazos, o la cabeza exagerada en el motor: `AMPLIFICAR` de motor.js).
 */
export const GESTOS: readonly { clip: string; es: string; gl: string }[] = [
  { clip: 'ge__salute', es: 'Saludar', gl: 'Saudar' },
  { clip: 'ge__clapping', es: 'Aplaudir', gl: 'Aplaudir' },
  { clip: 'ge__happy_hand_gesture', es: '¡Bien!', gl: 'Ben!' },
  { clip: 'ge__dismissing_gesture', es: 'Por ahí', gl: 'Por aí' },
  { clip: 'ge__being_cocky', es: 'Encoger los hombros', gl: 'Encoller os ombros' },
  { clip: 'ge__head_nod_yes', es: 'Asentir', gl: 'Asentir' },
  { clip: 'ge__shaking_head_no', es: 'Negar', gl: 'Negar' },
  // 24/12: sin animación descargada (`RATOS` de motor.js).
  { clip: 'ge__otear', es: 'Otear', gl: 'Outear' },
  { clip: 'ge__reloj', es: 'Mirar la hora', gl: 'Mirar a hora' },
  { clip: 'ge__pensar', es: 'Pensar', gl: 'Pensar' },
  // 26/12
  { clip: 'ge__festejo', es: '¡Arriba!', gl: 'Arriba!' },
  { clip: 'ge__ven', es: '¡Venid!', gl: 'Vide!' },
  { clip: 'ge__reverencia', es: 'Reverencia', gl: 'Reverencia' },
]

/** Lo que hace cada uno por su cuenta al pararse: cada vez uno distinto, y dos jugadores no empiezan por el mismo. */
/** 01/01: contar algo a quien se tiene al lado. Lo hacen solos: no está en la tienda ni en el menú de gestos. */
export const GESTO_DE_HABLAR = 'ge__hablar'
export const GESTOS_AL_PARARSE = ['ge__otear', 'ge__reloj', 'ge__pensar'] as const

/**
 * 28/12: y según lo que tenga al lado (`aQueAtiende`). Hablando con un compañero, él contesta con `GESTOS_DE_RESPUESTA`.
 * 30/12: con alguien delante, sólo gestos pegados al cuerpo: `ge__dismissing_gesture` saca la mano a 0,67 m y se la metía dentro.
 */
export const GESTOS_CON: Readonly<Record<'companero' | 'nodo' | 'foto', readonly string[]>> = {
  companero: [GESTO_DE_HABLAR, 'ge__being_cocky', GESTO_DE_HABLAR, 'ge__pensar'],
  nodo: ['ge__pensar', 'ge__otear'],
  foto: ['ge__pensar'],
}
export const GESTOS_DE_RESPUESTA = ['ge__head_nod_yes', 'ge__shaking_head_no', 'ge__head_nod_yes'] as const

/**
 * Gestos QUITADOS (r16: tan sutiles que de lejos no se distinguían de estar quieto) y el que los sustituye. Espejo de
 * GESTOS_RETIRADOS en backend/app/runtime/desbloqueables_catalogo.py (allí se pasa lo ya ganado al sustituto).
 */
export const GESTOS_RETIRADOS: Readonly<Record<string, string>> = {
  ge__acknowledging: 'ge__head_nod_yes',
  ge__look_away_gesture: 'ge__dismissing_gesture',
  ge__relieved_sigh: 'ge__being_cocky',
  ge__thoughtful_head_shake: 'ge__shaking_head_no',
  ge__weight_shift: 'ge__being_cocky',
}

/** El gesto que se hace con un clip pedido: el mismo si sigue en el menú, su sustituto si se quitó, o null. */
export function gestoVigente(clip: unknown): string | null {
  if (typeof clip !== 'string') return null
  const c = GESTOS_RETIRADOS[clip] ?? clip
  return GESTOS.some((g) => g.clip === c) || GESTOS_DE_FESTEJO.includes(c) || c === GESTO_DE_HABLAR ? c : null
}

/**
 * Los gestos con los que se festeja un nodo completado (sin sentarse, saltar ni bailar). Sin el saludo desde el
 * 24/10: es el de llegar al nodo, y saludar dos veces en el mismo nodo (al entrar y al completarlo) se repetía.
 */
export const GESTOS_DE_FESTEJO: readonly string[] = [
  // 04/12: brazos arriba con dos tirones y los puños cerrados (hecho en Blender). 01/01: el primero, es el que se lee de lejos.
  'ge__festejo',
  'ge__clapping',
  'ge__happy_hand_gesture',
]

/** 24/10 (personajes «Con peso»): el gesto al ENTRAR en el radio del nodo y el de quien tocas en el mapa. */
export const GESTO_DE_LLEGADA = 'ge__salute'
export const GESTO_AL_TOCARLO = 'ge__happy_hand_gesture'

/**
 * El saludo al entrar en el radio de un nodo: una sola vez por nodo (salir y volver a entrar no lo repite).
 * Apunta el nodo en `saludados` y devuelve el clip vigente, o `null` si no toca.
 */
export function saludoDeLlegada(saludados: Set<string>, nodo: string | null, dentro: boolean): string | null {
  if (!nodo || !dentro || saludados.has(nodo)) return null
  saludados.add(nodo)
  return gestoVigente(GESTO_DE_LLEGADA)
}

export type Aspecto = {
  mx: MxId
  top: number
  pants: number
  hair: number
  /** Color del calzado del modelo (COLORES_DE_CALZADO; 0 = como viene). */
  shoes: number
  /** 30/11: estilo de la camiseta (ESTILOS_DE_ROPA; 0 o sin poner = lisa). */
  est?: number
  /** 30/11: color de la suela, calzado en dos tonos (COLORES_DE_CALZADO; 0 o sin poner = como el resto). */
  sole?: number
  items: Partial<Record<Hueco, Complemento>>
}

/** 27/12: de serie, cada personaje con su propia ropa y su pelo (antes, todos de azul y pelirrojos). */
export const ASPECTO_BASE = { top: 21, pants: 21, hair: 8, shoes: 0 } as const

export function esMxId(v: unknown): v is MxId {
  return typeof v === 'string' && (MX_IDS as readonly string[]).includes(v)
}

const entero = (v: unknown, n: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n

/** Manos que ocupan estos complementos. */
export function manosOcupadas(items: Partial<Record<Hueco, Complemento>>): Set<Mano> {
  const s = new Set<Mano>()
  for (const c of Object.values(items)) if (c) for (const m of COMPLEMENTOS[c].ocupa) s.add(m)
  return s
}

/** Por qué NO se puede poner `c` además de lo que ya hay (o null si cabe): una mano ocupada por otro hueco. */
export function bloqueadoPor(
  c: Complemento,
  items: Partial<Record<Hueco, Complemento>>
): Mano[] | null {
  const hueco = COMPLEMENTOS[c].hueco
  const otros: Partial<Record<Hueco, Complemento>> = { ...items }
  delete otros[hueco]
  const ocupadas = manosOcupadas(otros)
  const choque = COMPLEMENTOS[c].ocupa.filter((m) => ocupadas.has(m))
  return choque.length ? [...choque] : null
}

/**
 * Lo que habría que quitar para poner `c`: lo que ocupa su hueco y lo que ocupa alguna de sus manos desde otro
 * hueco (dos objetos nunca van en la misma mano).
 */
export function sustituidosPor(
  c: Complemento,
  items: Partial<Record<Hueco, Complemento>>
): Complemento[] {
  const salida: Complemento[] = []
  for (const [h, otro] of Object.entries(items) as [Hueco, Complemento | undefined][]) {
    if (!otro || otro === c) continue
    const mismaMano = COMPLEMENTOS[otro].ocupa.some((m) => COMPLEMENTOS[c].ocupa.includes(m))
    if (h === COMPLEMENTOS[c].hueco || mismaMano) salida.push(otro)
  }
  return salida
}

/**
 * Pone un complemento. Si su hueco o alguna de sus manos están ocupados, lo de antes se QUITA (la gaita
 * sustituye al bordón y a la cesta; el paraguas, al bordón): nunca quedan dos objetos en la misma mano.
 */
export function conComplemento(
  items: Partial<Record<Hueco, Complemento>>,
  c: Complemento
): Partial<Record<Hueco, Complemento>> {
  const salida = { ...items }
  for (const otro of sustituidosPor(c, items)) delete salida[COMPLEMENTOS[otro].hueco]
  salida[COMPLEMENTOS[c].hueco] = c
  return salida
}

/**
 * Deja un juego de complementos sin dos objetos en la misma mano (configuraciones viejas guardadas con el
 * choque): se quedan los de una mano y se va el de las dos. Es lo mismo que hace el servidor al leerlas.
 */
export function sanearManos(
  items: Partial<Record<Hueco, Complemento>>
): Partial<Record<Hueco, Complemento>> {
  const salida = { ...items }
  if (salida.dos && (salida.manoD || salida.manoI)) delete salida.dos
  return salida
}

export function sinComplemento(
  items: Partial<Record<Hueco, Complemento>>,
  c: Complemento
): Partial<Record<Hueco, Complemento>> {
  const salida = { ...items }
  if (salida[COMPLEMENTOS[c].hueco] === c) delete salida[COMPLEMENTOS[c].hueco]
  return salida
}

/** Aspecto -> `parts` del avatar (sólo valores corta cadena o entero, como pide el servidor). */
export function aspectoAParts(a: Aspecto): Record<string, ParteDeAvatar> {
  const parts: Record<string, ParteDeAvatar> = {
    mx: a.mx,
    top: a.top,
    pants: a.pants,
    hair: a.hair,
  }
  // Sólo si se tiñen: así lo guardado antes (sin `shoes`) sigue siendo exactamente igual.
  if (a.shoes) parts.shoes = a.shoes
  if (a.est) parts.est = a.est
  if (a.sole) parts.sole = a.sole
  for (const h of HUECOS) {
    const c = a.items[h.clave]
    if (c) parts[h.clave] = c
  }
  return parts
}

export function configDeAspecto(a: Aspecto): AvatarConfig {
  return { character: MX_LEGACY[a.mx], parts: aspectoAParts(a) }
}

/** `parts` -> aspecto, o null si no es de un avatar 3D (o está mal formado). */
export function partsAAspecto(parts: unknown): Aspecto | null {
  if (!parts || typeof parts !== 'object') return null
  const p = parts as Record<string, unknown>
  if (!esMxId(p.mx)) return null
  const top = p.top === undefined ? ASPECTO_BASE.top : p.top
  const pants = p.pants === undefined ? ASPECTO_BASE.pants : p.pants
  const hair = p.hair === undefined ? ASPECTO_BASE.hair : p.hair
  const shoes = p.shoes === undefined ? ASPECTO_BASE.shoes : p.shoes
  const est = p.est === undefined ? 0 : p.est
  const sole = p.sole === undefined ? 0 : p.sole
  if (
    !entero(top, COLORES_DE_ROPA.length) ||
    !entero(pants, COLORES_DE_ROPA.length) ||
    !entero(hair, COLORES_DE_PELO.length) ||
    !entero(shoes, COLORES_DE_CALZADO.length) ||
    !entero(est, ESTILOS_DE_ROPA.length) ||
    !entero(sole, COLORES_DE_CALZADO.length)
  )
    return null
  const items: Partial<Record<Hueco, Complemento>> = {}
  for (const h of HUECOS) {
    const v = p[h.clave]
    if (v === undefined) continue
    if (typeof v !== 'string' || !(h.items as readonly string[]).includes(v)) return null
    items[h.clave] = v as Complemento
  }
  return {
    mx: p.mx,
    top,
    pants,
    hair,
    shoes,
    ...(est ? { est } : null),
    ...(sole ? { sole } : null),
    items: sanearManos(items),
  }
}

/** FNV-1a de los bytes UTF-8 (la misma cuenta que `personajePorDefecto`). */
function fnv(texto: string): number {
  let h = 0x811c9dc5
  for (const simbolo of texto) {
    const c = simbolo.codePointAt(0) as number
    const bytes =
      c < 0x80
        ? [c]
        : c < 0x800
          ? [0xc0 | (c >> 6), 0x80 | (c & 0x3f)]
          : c < 0x10000
            ? [0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)]
            : [
                0xf0 | (c >> 18),
                0x80 | ((c >> 12) & 0x3f),
                0x80 | ((c >> 6) & 0x3f),
                0x80 | (c & 0x3f),
              ]
    for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0
  }
  return h
}

/**
 * El kit LIBRE de colores (espejo de ROPA_LIBRE y PELO_LIBRE en backend/app/runtime/desbloqueables_catalogo.py):
 * lo que se puede llevar sin ganar nada. El aspecto por defecto sólo elige de aquí, así nadie arranca con algo
 * bloqueado que luego no pueda guardar.
 */
export const ROPA_LIBRE: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 13, 21]
export const PELO_LIBRE: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 8]

/**
 * El aspecto de quien aún no ha elegido: sale de su id, igual en todos los
 * móviles, para que se le vea en 3D desde el primer segundo. Nada de
 * complementos (los elige la persona).
 */
export function aspectoPorDefecto(jugadorId: unknown): Aspecto {
  const h = fnv(String(jugadorId ?? '').trim() || 'player')
  return {
    mx: MX_IDS[h % MX_IDS.length],
    // Su ropa y su pelo de verdad; la mitad, con la parte de arriba de un color libre, para que dos con el mismo
    // personaje no salgan calcados.
    top: (h >>> 4) % 2 ? ROPA_ORIGINAL : ROPA_LIBRE[(h >>> 5) % (ROPA_LIBRE.length - 1)],
    pants: ROPA_ORIGINAL,
    hair: PELO_ORIGINAL,
    shoes: 0,
    items: {},
  }
}

type ConAvatar =
  | {
      avatar?: unknown
      character?: unknown
      character_chosen?: unknown
      user?: unknown
      id?: unknown
      display_name?: unknown
    }
  | null
  | undefined

/** El aspecto de quien eligió su personaje en la versión 2D: sólo cambia la figura, el resto de serie. */
export function aspectoDeLegacy(character: unknown): Aspecto | null {
  if (typeof character !== 'string' || !(character in MX_DE_LEGACY)) return null
  return { mx: MX_DE_LEGACY[character as Personaje], ...ASPECTO_BASE, items: {} }
}

/**
 * El aspecto de una ficha: el que trae su avatar (si es 3D y válido); el de su personaje 2D
 * si lo eligió así; y si no ha elegido nada, el que le toca por su id.
 */
export function aspectoDe(ficha: ConAvatar): Aspecto {
  const avatar = ficha?.avatar as { parts?: unknown; character?: unknown } | null | undefined
  const eligio = ficha?.character_chosen === true
  return (
    partsAAspecto(avatar?.parts) ??
    (eligio ? aspectoDeLegacy(avatar?.character ?? ficha?.character) : null) ??
    aspectoPorDefecto(ficha?.user || ficha?.id || ficha?.display_name || 'player')
  )
}

/** Clave estable de un aspecto (para saber si cambió y hay que reconstruir). */
export function claveDeAspecto(a: Aspecto): string {
  return [
    a.mx,
    a.top,
    a.pants,
    a.hair,
    a.shoes,
    ...HUECOS.map((h) => a.items[h.clave] ?? ''),
    // 30/11: sólo si los hay, para que la clave de lo guardado antes no cambie (retratos ya horneados).
    ...(a.est || a.sole ? [a.est ?? 0, a.sole ?? 0] : []),
  ].join('|')
}

export type Conjunto = {
  es: string
  gl: string
  top: number
  pants: number
  /** Color del calzado (por defecto, como viene). */
  shoes?: number
  /** 30/11: estilo de camiseta y suela (por defecto, lisa y de un tono). */
  est?: number
  sole?: number
  /**
   * 30/11: se compra junto, con descuento (`precioDePack`). Espejo de PACKS en
   * backend/app/runtime/desbloqueables_catalogo.py: las piezas las saca `clavesDeConjunto`.
   */
  pack?: string
  items: readonly Complemento[]
}

/**
 * «Un clic y listo»: no cambian el personaje, sólo colores de la ropa y complementos. 19/10: primero los de ruta de hoy;
 * los tradicionales y el vikingo, detrás. 22/11: tampoco el PELO (cada conjunto traía su color de pelo y ponerse ropa
 * te cambiaba el pelo que habías elegido): el pelo es del personaje, no de la ropa.
 */
// 2/11: se quitaron del listado «Chubasquero y paraguas» (= «Día de lluvia» sin mochila), «Peregrina bajo la lluvia» y
// «Peregrino con cabaza» (= «Peregrino» con otro color o una calabaza). Un conjunto no se guarda con su nombre: el aspecto
// guarda colores y complementos, así que nadie pierde nada y no hace falta dejar alias.
export const CONJUNTOS: readonly Conjunto[] = [
  // 30/11: los seis primeros son PACKS (se compran juntos con un 25 % menos), revisados en los 10 personajes: cada pieza
  // en su sitio (cabeza, espalda, cintura, una mano) y nada que se pise. Los demás, como siempre.
  {
    es: 'Montaña',
    gl: 'Montaña',
    top: 2,
    pants: 6,
    shoes: 3,
    sole: 1,
    est: 15,
    pack: 'montana',
    items: ['mochila_dia', 'baston', 'rinonera'],
  },
  {
    es: 'Día de lluvia',
    gl: 'Día de choiva',
    top: 9,
    pants: 10,
    shoes: 1,
    est: 11,
    pack: 'lluvia',
    items: ['sueste', 'mochila_dia'],
  },
  {
    es: 'Ruta de noche',
    gl: 'Ruta de noite',
    top: 11,
    pants: 11,
    shoes: 1,
    sole: 2,
    est: 12,
    pack: 'noche',
    items: ['mochila_dia', 'linterna'],
  },
  {
    es: 'Vikingo',
    gl: 'Viquingo',
    top: 10,
    pants: 7,
    shoes: 3,
    est: 16,
    pack: 'vikingo',
    items: ['mochila_vikinga', 'hacha'],
  },
  {
    es: 'Mariñeiro',
    gl: 'Mariñeiro',
    top: 10,
    pants: 1,
    shoes: 2,
    est: 1,
    pack: 'mar',
    items: ['sueste', 'faixa'],
  },
  {
    es: 'Peregrino',
    gl: 'Peregrino',
    top: 8,
    pants: 7,
    shoes: 3,
    pack: 'peregrino',
    // (sin calabaza al cinto: el bordón ya lleva la suya)
    items: ['mochilaP', 'bordon', 'sombrero'],
  },
  {
    // 2/11: antes «A la carrera»: los modelos sólo tienen manga larga y pantalón largo, y el nombre prometía ropa de correr.
    es: 'Naranja y negro',
    gl: 'Laranxa e negro',
    top: 12,
    pants: 11,
    shoes: 2,
    items: ['cinta', 'rinonera'],
  },
  {
    es: 'Día de mercado',
    gl: 'Día de mercado',
    top: 0,
    pants: 1,
    items: ['cesta', 'sombrero'],
  },
  { es: 'Gaiteiro', gl: 'Gaiteiro', top: 0, pants: 10, items: ['gaita', 'boina'] },
  {
    es: 'Cogedora de setas',
    gl: 'Cogomeleira',
    top: 5,
    pants: 6,
    shoes: 3,
    items: ['cesta', 'boina'],
  },
  {
    es: 'Gaitera de tartán',
    gl: 'Gaiteira de tartán',
    top: 16,
    pants: 11,
    items: ['gaita', 'mochila'],
  },
  {
    es: 'Domingo con paraguas',
    gl: 'Domingo con paraugas',
    top: 6,
    pants: 11,
    items: ['paraguas', 'boina'],
  },
  {
    es: 'Labrego con caxato',
    gl: 'Labrego con caxato',
    top: 7,
    pants: 7,
    shoes: 3,
    est: 8,
    items: ['bordon', 'boina'],
  },
  {
    es: 'Labrega con coroza',
    gl: 'Labrega con coroza',
    top: 7,
    pants: 11,
    shoes: 3,
    items: ['coroza', 'pano', 'cesta'],
  },
  {
    es: 'Gaiteiro de monteira',
    gl: 'Gaiteiro de monteira',
    top: 1,
    pants: 11,
    items: ['monteira', 'faixa', 'gaita'],
  },
]

export function aplicarConjunto(a: Aspecto, c: Conjunto): Aspecto {
  const items: Partial<Record<Hueco, Complemento>> = {}
  for (const it of c.items) items[COMPLEMENTOS[it].hueco] = it
  // 30/11: un conjunto es la ropa entera: camiseta lisa y calzado de un solo tono.
  return { ...a, top: c.top, pants: c.pants, shoes: c.shoes ?? 0, est: c.est ?? 0, sole: c.sole ?? 0, items }
}

/** Dos aspectos iguales (misma ropa, mismo pelo, mismos complementos, mismo personaje). */
export function mismoAspecto(a: Aspecto, b: Aspecto): boolean {
  return claveDeAspecto(a) === claveDeAspecto(b)
}

/** Hacia dónde mira el personaje para verlo de frente / de espaldas (rad; la cámara del busto está a 0,2). */
export const DE_FRENTE = 0.2
export const DE_ESPALDAS = DE_FRENTE + Math.PI
