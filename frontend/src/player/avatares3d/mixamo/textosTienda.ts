/**
 * Los textos de la tienda de ropa y del menú de gestos, en español y en gallego
 * (el inglés cae en español: la aplicación del jugador sólo tiene esos dos).
 */
export type IdiomaTienda = 'es' | 'gl'

export const TEXTOS_TIENDA = {
  es: {
    /** Para elegir la pista del servidor en su idioma (`pistaDe`). */
    idioma: 'es' as IdiomaTienda,
    titulo: 'Tienda de ropa',
    tituloPrimera: 'Elige tu personaje',
    ayudaPrimera:
      'Así te verán tú y tu equipo en el mapa. Cámbialo cuando quieras en «Tienda de ropa».',
    cerrar: 'Cerrar',
    listo: 'Listo',
    guardando: 'Guardando…',
    cancelar: 'Cancelar',
    pestanas: { pj: 'Personaje', ropa: 'Ropa', con: 'Conjuntos', obj: 'Accesorios', ges: 'Gestos' },
    personaje: 'Personaje',
    colorCamiseta: 'Color de camiseta / chaqueta',
    colorPantalon: 'Color de pantalón',
    colorCalzado: 'Calzado',
    camiseta: 'Camiseta',
    pantalon: 'Pantalón',
    pelo: 'Pelo',
    conjuntos: 'Conjuntos',
    conjuntosAyuda: 'Un toque y listo: cambian la ropa y los objetos, no el personaje.',
    complementos: 'Complementos',
    equipado: 'Puesto',
    puestoQuitar: 'Puesto · toca para quitar',
    quitado: (n: string) => `Quitado: ${n}`,
    equipadoNada: 'nada',
    manos: 'Manos',
    chipManos: 'Manos',
    izq: 'izq.',
    dcha: 'dcha.',
    manoDchaOcupada: 'Mano dcha. ocupada',
    manoIzqOcupada: 'Mano izq. ocupada',
    manosOcupadas: 'Manos ocupadas',
    sustituye: 'Quita:',
    gestos: 'Gestos',
    gestosAyuda: 'Toca uno para verlo. En el mapa, toca a tu personaje para hacerlo.',
    cargando: 'Preparando el vestuario…',
    sinTresD: 'Tu móvil no puede mostrar el personaje en 3D; puedes elegir igualmente.',
    sinModelo: 'No se pudo bajar el personaje. Revisa la cobertura e inténtalo otra vez.',
    reintentar: 'Reintentar',
    ocupado:
      'Otro jugador ya lleva exactamente este aspecto. Cambia un color o un complemento para ser único.',
    ocupadoTrasGuardar:
      'Justo ahora otro jugador se ha quedado con ese aspecto. Cambia algo y vuelve a probar.',
    sinCobertura: 'Sin cobertura: se guarda en el móvil y se sube cuando vuelva.',
    enUso: (n: number) => (n === 1 ? 'Lo lleva 1 jugador' : `Lo llevan ${n} jugadores`),
    enUsoAyuda:
      '👥 y un número: cuántos jugadores ya llevan ese personaje. Puedes elegirlo igual: lo que no se repite es el aspecto entero.',
    // Vestuario desbloqueable
    bloqueado: 'Bloqueado',
    nuevo: 'Nuevo',
    pruebaBloqueado: 'Puedes probarlo, pero aún no es tuyo.',
    quitaParaGuardar: (piezas: string) =>
      `Para guardar, quita lo que aún no has ganado: ${piezas}.`,
    bloqueadoTrasGuardar:
      'Algo de lo que llevas aún no está desbloqueado. Quítalo y vuelve a probar.',
    progreso: (a: number, m: number) => `${a} de ${m}`,
    conjuntoCompleto: '✓ Completo',
    conjuntoFalta: (n: number, sinPrecio: boolean) =>
      n > 0
        ? `🔒 Te falta: ${n} ★${sinPrecio ? ' y algo que se gana' : ''}`
        : '🔒 Te falta algo que se gana',
    // Estrellas
    estrellas: (n: number) => (n === 1 ? '1 estrella' : `${n} estrellas`),
    estrellasAyuda: 'Ganas estrellas por cada nodo que superas. Gástalas en lo que esté bloqueado.',
    comprar: 'Comprar',
    comprando: 'Comprando…',
    faltan: (n: number) => (n === 1 ? 'Te falta 1 estrella' : `Te faltan ${n} estrellas`),
    compraSinRed: 'Para comprar necesitas cobertura.',
    compraNoDisponible: 'Esta pieza ya no se puede comprar.',
    compraReintentar: 'No se pudo completar la compra ahora. Inténtalo de nuevo en un momento.',
    comprada: (nombre: string, quedan?: number) =>
      `Ya es tuya: ${nombre}` + (typeof quedan === 'number' ? ` · te quedan ${quedan} ★` : ''),
    // 2/11: lo fijo de arriba (cómo van las estrellas) y el aviso del saldo a cero.
    estrellasFija: 'Ganas ★ al superar cada nodo. Gástalas en lo bloqueado 🔒',
    sinEstrellas: 'Aún no tienes estrellas: supera nodos',
    llevasConPrecio: 'Lo que llevas y aún no es tuyo',
    // 30/11: tienda nueva (estilos, dos tonos, procedencia, estrellas sin red y camino de premios)
    estilo: 'Estilo',
    color: 'Color',
    suela: 'Suela',
    suelaIgual: 'Igual',
    puesta: 'Puesta',
    probando: 'Probando',
    confirmadas: (n: number) => (n === 1 ? '1 confirmada' : `${n} confirmadas`),
    sinConfirmar: (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)} sin confirmar`,
    marcaSinConfirmar: 'Sin confirmar',
    verEstrellas: 'Ver tus estrellas',
    tusEstrellas: 'Tus estrellas',
    seConfirmanConRed: 'se confirman al volver la red',
    camino: 'Camino de premios de la ruta',
    caminoSiguiente: (nombre: string, faltan: number) =>
      `Próximo: ${nombre} · te ${faltan === 1 ? 'falta 1 estrella ganada' : `faltan ${faltan} estrellas ganadas`}`,
    caminoCompleto: 'Camino completo: ¡lo tienes todo!',
    caminoAyuda: 'Cuentan las estrellas GANADAS: gastarlas no te hace retroceder.',
    comoSeGanan: 'Cómo se ganan',
    ganaNodo: 'Superar un nodo',
    tambienSinRed: 'también sin red',
    ganaRegalo: 'Regalo de la organización',
    cuandoToque: 'cuando toque',
    ganaGrupo: 'Juego de grupo',
    muyPronto: 'muy pronto',
    avisoSinRed:
      'Sin red también puedes comprar: queda «sin confirmar» y, si el servidor no la acepta, te devuelve las estrellas.',
    verTienda: 'Ver la tienda',
    compradaSinConfirmar: (nombre: string) => `Ya es tuya: ${nombre} · sin confirmar hasta que vuelva la red`,
    devueltas: (nombres: string, n: number) =>
      `No se confirmó: ${nombres}. Te devolvemos ${n === 1 ? '1 estrella' : `${n} estrellas`}.`,
    comprarPor: (n: number) => `Comprar por ${n === 1 ? '1 estrella' : `${n} estrellas`}`,
    teQuedarian: (nombre: string, precio: number, quedan: number) =>
      `${nombre}: ${precio} ★ · te quedarían ${quedan}`,
    procedencia: 'Procedencia',
    procedencias: { tienda: 'Tienda', ruta: 'De la ruta', grupo: 'De grupo', secreto: 'Secreto' },
    secreto: '¿?',
    secretoPista: 'Búscalo en la ruta',
    pack: (n: number, antes: number) => `Pack: ★ ${n} (antes ${antes})`,
  },
  gl: {
    idioma: 'gl' as IdiomaTienda,
    titulo: 'Tenda de roupa',
    tituloPrimera: 'Escolle o teu personaxe',
    ayudaPrimera:
      'Así te verán ti e o teu equipo no mapa. Cámbiao cando queiras en «Tenda de roupa».',
    cerrar: 'Pechar',
    listo: 'Listo',
    guardando: 'Gardando…',
    cancelar: 'Cancelar',
    pestanas: {
      pj: 'Personaxe',
      ropa: 'Roupa',
      con: 'Conxuntos',
      obj: 'Accesorios',
      ges: 'Acenos',
    },
    personaje: 'Personaxe',
    colorCamiseta: 'Cor da camiseta / chaqueta',
    colorPantalon: 'Cor do pantalón',
    colorCalzado: 'Calzado',
    camiseta: 'Camiseta',
    pantalon: 'Pantalón',
    pelo: 'Pelo',
    conjuntos: 'Conxuntos',
    conjuntosAyuda: 'Un toque e listo: cambian a roupa e os obxectos, non o personaxe.',
    complementos: 'Complementos',
    equipado: 'Posto',
    puestoQuitar: 'Posto · toca para quitar',
    quitado: (n: string) => `Quitado: ${n}`,
    equipadoNada: 'nada',
    manos: 'Mans',
    chipManos: 'Mans',
    izq: 'esq.',
    dcha: 'dta.',
    manoDchaOcupada: 'Man dta. ocupada',
    manoIzqOcupada: 'Man esq. ocupada',
    manosOcupadas: 'Mans ocupadas',
    sustituye: 'Quita:',
    gestos: 'Acenos',
    gestosAyuda: 'Toca un para velo. No mapa, toca o teu personaxe para facelo.',
    cargando: 'Preparando o vestiario…',
    sinTresD: 'O teu móbil non pode amosar o personaxe en 3D; podes escoller igualmente.',
    sinModelo: 'Non se puido baixar o personaxe. Revisa a cobertura e téntao outra vez.',
    reintentar: 'Tentar de novo',
    ocupado:
      'Outro xogador xa leva exactamente este aspecto. Cambia unha cor ou un complemento para seres único.',
    ocupadoTrasGuardar:
      'Xusto agora outro xogador quedou con ese aspecto. Cambia algo e proba de novo.',
    sinCobertura: 'Sen cobertura: gárdase no móbil e sobe cando volva.',
    enUso: (n: number) => (n === 1 ? 'Úsao 1 xogador' : `Úsano ${n} xogadores`),
    enUsoAyuda:
      '👥 e un número: cantos xogadores xa levan ese personaxe. Podes escollelo igual: o que non se repite é o aspecto enteiro.',
    // Vestiario desbloqueable
    bloqueado: 'Bloqueado',
    nuevo: 'Novo',
    pruebaBloqueado: 'Podes probalo, pero aínda non é teu.',
    quitaParaGuardar: (piezas: string) => `Para gardar, quita o que aínda non gañaches: ${piezas}.`,
    bloqueadoTrasGuardar: 'Algo do que levas aínda non está desbloqueado. Quítao e volve probar.',
    progreso: (a: number, m: number) => `${a} de ${m}`,
    conjuntoCompleto: '✓ Completo',
    conjuntoFalta: (n: number, sinPrecio: boolean) =>
      n > 0
        ? `🔒 Fáltache: ${n} ★${sinPrecio ? ' e algo que se gaña' : ''}`
        : '🔒 Fáltache algo que se gaña',
    estrellas: (n: number) => (n === 1 ? '1 estrela' : `${n} estrelas`),
    estrellasAyuda: 'Gañas estrelas por cada nodo que superas. Gástaas no que estea bloqueado.',
    comprar: 'Mercar',
    comprando: 'Mercando…',
    faltan: (n: number) => (n === 1 ? 'Fáltache 1 estrela' : `Fáltanche ${n} estrelas`),
    compraSinRed: 'Para mercar precisas cobertura.',
    compraNoDisponible: 'Esta peza xa non se pode mercar.',
    compraReintentar: 'Non se puido completar a compra agora. Téntao de novo nun momento.',
    comprada: (nombre: string, quedan?: number) =>
      `Xa é túa: ${nombre}` + (typeof quedan === 'number' ? ` · quédanche ${quedan} ★` : ''),
    estrellasFija: 'Gañas ★ ao superar cada nodo. Gástaas no bloqueado 🔒',
    sinEstrellas: 'Aínda non tes estrelas: supera nodos',
    llevasConPrecio: 'O que levas e aínda non é teu',
    estilo: 'Estilo',
    color: 'Cor',
    suela: 'Sola',
    suelaIgual: 'Igual',
    puesta: 'Posta',
    probando: 'Probando',
    confirmadas: (n: number) => (n === 1 ? '1 confirmada' : `${n} confirmadas`),
    sinConfirmar: (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)} sen confirmar`,
    marcaSinConfirmar: 'Sen confirmar',
    verEstrellas: 'Ver as túas estrelas',
    tusEstrellas: 'As túas estrelas',
    seConfirmanConRed: 'confírmanse ao volver a rede',
    camino: 'Camiño de premios da ruta',
    caminoSiguiente: (nombre: string, faltan: number) =>
      `Seguinte: ${nombre} · ${faltan === 1 ? 'fáltache 1 estrela gañada' : `fáltanche ${faltan} estrelas gañadas`}`,
    caminoCompleto: 'Camiño completo: tes todo!',
    caminoAyuda: 'Contan as estrelas GAÑADAS: gastalas non te fai retroceder.',
    comoSeGanan: 'Como se gañan',
    ganaNodo: 'Superar un nodo',
    tambienSinRed: 'tamén sen rede',
    ganaRegalo: 'Agasallo da organización',
    cuandoToque: 'cando toque',
    ganaGrupo: 'Xogo de grupo',
    muyPronto: 'moi pronto',
    avisoSinRed:
      'Sen rede tamén podes mercar: queda «sen confirmar» e, se o servidor non a acepta, devólveche as estrelas.',
    verTienda: 'Ver a tenda',
    compradaSinConfirmar: (nombre: string) => `Xa é túa: ${nombre} · sen confirmar ata que volva a rede`,
    devueltas: (nombres: string, n: number) =>
      `Non se confirmou: ${nombres}. Devolvémosche ${n === 1 ? '1 estrela' : `${n} estrelas`}.`,
    comprarPor: (n: number) => `Mercar por ${n === 1 ? '1 estrela' : `${n} estrelas`}`,
    teQuedarian: (nombre: string, precio: number, quedan: number) =>
      `${nombre}: ${precio} ★ · quedaríanche ${quedan}`,
    procedencia: 'Procedencia',
    procedencias: { tienda: 'Tenda', ruta: 'Da ruta', grupo: 'De grupo', secreto: 'Segredo' },
    secreto: '¿?',
    secretoPista: 'Búscao na ruta',
    pack: (n: number, antes: number) => `Pack: ★ ${n} (antes ${antes})`,
  },
} as const

export type TextosTienda = (typeof TEXTOS_TIENDA)['es']

export const TEXTOS_MENU_GESTOS = {
  es: {
    titulo: 'Tu personaje',
    ayuda: 'Haz un gesto',
    subtitulo: 'Tócalo y mira a tu muñeco en el mapa: el menú sigue abierto para probar otro.',
    tienda: 'Tienda de ropa',
    cerrar: 'Cerrar',
    filaGestos: 'Gesto',
    filaMensajes: 'Mensaje (lo ve tu grupo)',
    grupos: { saludar: 'Saludar y celebrar', responder: 'Responder', expresar: 'Expresar' },
  },
  gl: {
    titulo: 'O teu personaxe',
    ayuda: 'Fai un aceno',
    subtitulo: 'Tócao e mira o teu boneco no mapa: o menú segue aberto para probar outro.',
    tienda: 'Tenda de roupa',
    cerrar: 'Pechar',
    filaGestos: 'Aceno',
    filaMensajes: 'Mensaxe (vexo o teu grupo)',
    grupos: { saludar: 'Saudar e celebrar', responder: 'Responder', expresar: 'Expresar' },
  },
} as const

export function idiomaDeTienda(locale: string): IdiomaTienda {
  return locale === 'gl' ? 'gl' : 'es'
}
