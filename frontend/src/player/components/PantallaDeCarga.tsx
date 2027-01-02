import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../../i18n/useI18n'
import {
  PARTES,
  algunaFallo,
  avanceDeComprobar,
  avanceDelMapa,
  CURVA_DEL_MAPA,
  avanceDesdeElSuelo,
  mapaEnPreparacion,
  pasoConAvance,
  reescalar,
  TOPE_ANTES_DEL_MAPA,
  TOPE_MS_POR_PASO,
  VELOCIDAD_AL_CERRAR,
  tramoDelMapaMs,
  faseDeCarga,
  minutosQueQuedan,
  parteEnCurso,
  partesSinCompletar,
  porcentajeDeLaBarra,
  porcentajeVisible,
  todoListo,
  type EstadoDeCarga,
  type FaseDeCarga,
  type ParteId,
} from '../offline/motorDeCarga'
import { creditosDelMapa } from './creditosMapa'
import { aperturaApuntada } from '../offline/parteDePreparacion'
import { conDatosMoviles } from '../offline/redEstado'
import { useResumenDeDescarga } from './ResumenDeDescarga'
import { useWakeLock } from '../hooks/useWakeLock'
import { ANIMACION_DE_ENTRADA_DE_PANTALLA, consumirEntradaSuave } from '../ui/entradaDePantalla'
import { getPlayerNameFromLocation } from '../../shared/playerRoute'
import { ESTILO_DE_ENLACE, OpcionesDeEntrada } from './OpcionesDeEntrada'
import { PrevisionDePartida } from './TiempoDelJuego'
import {
  CabeceraDeBienvenida,
  BOTON_DEL_HUECO,
  CAJA_SOBRE_LA_FOTO,
  COLUMNA_DE_BIENVENIDA,
  FONDO_DE_BIENVENIDA,
  SOBRE_LA_FOTO,
  TEXTO_DEL_HUECO,
  TITULO_DEL_HUECO,
  datosDeBienvenida,
  fotoDelJugador,
} from './Bienvenida'

/**
 * La pantalla de carga que lo baja TODO: App, Misión y Mapa, en UNA barra.
 *
 * Sale al abrir la aplicación con cobertura SOLO si algo falta o ha cambiado, y
 * en «Prepararse» (encima del juego, con los permisos debajo). No se entra hasta
 * tenerlo todo; pasado un momento aparece «Entrar igualmente», con una línea
 * corta de lo que faltará sin cobertura.
 *
 * El organizador la quería sin textos de sobra: una barra y, debajo, qué se está
 * preparando dicho en palabras («Bajando el mapa de la ruta…», «Casi listo…»).
 * El tiempo sólo si la espera es larga, y amable («unos 3 minutos»). Los
 * errores sí se dicen, siempre.
 *
 * Al terminar, la MISMA pantalla sigue debajo de los permisos (`continuar`, ver
 * el velo de PlayerApp): la barra llega al 100 % desde donde iba y la tarjeta
 * de permisos sube en el sitio de la previsión, sin cambiar de pantalla.
 *
 * 21/11 (C1, elegida por el organizador): es la Bienvenida sin sus botones —la foto del login, la marca, tu cara y «Hola, …»
 * en el mismo sitio (CabeceraDeBienvenida)— con la barra y su línea debajo y la tarjeta (tiempo o permisos) abajo.
 */

/** Cuánto se espera antes de ofrecer «Entrar igualmente». */
export const RETRASO_ENTRAR_IGUALMENTE_MS = 6000
/** Cuánto tiene que durar el «quedan 3 minutos o más»: al empezar, la cuenta aún no es de fiar. */
const PARA_LARGO_MS = 10_000

const TEXTOS = {
  es: {
    hola: 'Hola',
    tituloEntrada: 'Preparando tu partida',
    tituloActualizando: 'Actualizando lo que ha cambiado',
    tituloPreparacion: 'Prepararse antes de salir',
    tituloFallo: 'No se ha podido completar',
    tituloListo: 'Todo listo',
    faseMapa: 'Preparando el mapa…',
    entrando: 'Entrando…',
    fases: { app: 'Aplicación', mision: 'Misión', mapa: 'Mapa' } as Record<ParteId, string>,
    que: {
      comprobando: 'Comprobando lo que ya tienes…',
      app: 'Preparando la app y los personajes…',
      mision: 'Guardando los retos de la misión…',
      mapa: 'Bajando el mapa de la ruta…',
      // 11/12: lo mismo que «Preparando el mapa…» (la fase final): un solo mensaje del 90 % al 100 %, sin «Casi listo» en medio.
      casi: 'Preparando el mapa…',
      listo: 'Todo preparado',
    } as Record<FaseDeCarga, string>,
    quedan: (min: number) =>
      min >= 60
        ? 'Queda más de una hora'
        : min <= 1
          ? 'Queda alrededor de un minuto'
          : `Quedan unos ${min} minutos`,
    lenta: 'La descarga va lenta: puedes dejarla puesta con wifi.',
    fallo: 'No se pudo completar',
    // 09/12: la barra nunca se queda parada sin decir por qué.
    reintentando: (lista: string, n: number, de: number) => `Sin avance en ${lista}: reintentando (${n} de ${de})…`,
    esperando: (parte: string) => `Esperando datos de ${parte}…`.replace('de el ', 'del '),
    sinEspacio: 'Sin espacio en el móvil',
    entrarIgualmente: 'Entrar igualmente',
    entrarYa: 'Entrar ya',
    yaPuedes: 'Ya puedes entrar',
    vaLenta: 'La descarga va lenta',
    creditos: '© Créditos del mapa',
    datosMoviles: 'Con datos móviles esta descarga gasta unos 170 MB.',
    sinRedDescargando: 'Sin cobertura ahora: la descarga sigue sola cuando vuelva.',
    sinRedGuardado: 'Sin cobertura: preparando el mapa que ya tienes guardado.',
    rutaGuardada: 'Tu ruta ya está guardada. Lo de alrededor sólo se verá con cobertura.',
    reintentar: 'Reintentar',
    partes: { app: 'la app', mision: 'la misión', mapa: 'el mapa' } as Record<ParteId, string>,
    y: 'y',
    sigueDondeIba: 'Sigue donde lo dejaste.',
    faltaraPeroSigue: (lista: string) => `Lo que falta se baja solo. Hasta que acabe, sin cobertura no tendrás ${lista}.`,
    faltara: (lista: string) => `Sin cobertura no tendrás ${lista}.`,
    sinCobertura:
      'Sin cobertura: no se puede descargar nada ahora. Conéctate a internet y vuelve a intentarlo.',
  },
  gl: {
    hola: 'Ola',
    tituloEntrada: 'Preparando a túa partida',
    tituloActualizando: 'Actualizando o que cambiou',
    tituloPreparacion: 'Prepararse antes de saír',
    tituloFallo: 'Non se puido completar',
    tituloListo: 'Todo listo',
    faseMapa: 'Preparando o mapa…',
    entrando: 'Entrando…',
    fases: { app: 'Aplicación', mision: 'Misión', mapa: 'Mapa' } as Record<ParteId, string>,
    que: {
      comprobando: 'Comprobando o que xa tes…',
      app: 'Preparando a app e os personaxes…',
      mision: 'Gardando os retos da misión…',
      mapa: 'Baixando o mapa da ruta…',
      casi: 'Preparando o mapa…',
      listo: 'Todo preparado',
    } as Record<FaseDeCarga, string>,
    quedan: (min: number) =>
      min >= 60
        ? 'Queda máis dunha hora'
        : min <= 1
          ? 'Queda arredor dun minuto'
          : `Quedan uns ${min} minutos`,
    lenta: 'A descarga vai lenta: podes deixala posta con wifi.',
    fallo: 'Non se puido completar',
    reintentando: (lista: string, n: number, de: number) => `Sen avance en ${lista}: tentando de novo (${n} de ${de})…`,
    esperando: (parte: string) => `Agardando datos de ${parte}…`.replace('de o ', 'do ').replace('de a ', 'da '),
    sinEspacio: 'Sen espazo no móbil',
    entrarIgualmente: 'Entrar igualmente',
    entrarYa: 'Entrar xa',
    yaPuedes: 'Xa podes entrar',
    vaLenta: 'A descarga vai lenta',
    creditos: '© Créditos do mapa',
    datosMoviles: 'Con datos móbiles esta descarga gasta uns 170 MB.',
    sinRedDescargando: 'Sen cobertura agora: a descarga segue soa cando volva.',
    sinRedGuardado: 'Sen cobertura: preparando o mapa que xa tes gardado.',
    rutaGuardada: 'A túa ruta xa está gardada. O de arredor só se verá con cobertura.',
    reintentar: 'Tentar de novo',
    partes: { app: 'a app', mision: 'a misión', mapa: 'o mapa' } as Record<ParteId, string>,
    y: 'e',
    sigueDondeIba: 'Segue onde o deixaches.',
    faltaraPeroSigue: (lista: string) => `O que falta báixase só. Ata que remate, sen cobertura non terás ${lista}.`,
    faltara: (lista: string) => `Sen cobertura non terás ${lista}.`,
    sinCobertura:
      'Sen cobertura: non se pode descargar nada agora. Conéctate a internet e téntao de novo.',
  },
}

/** «el mapa», «la misión y el mapa», «la app, la misión y el mapa». */
function enumerar(cosas: string[], y: string): string {
  return cosas.length < 2
    ? cosas.join('')
    : `${cosas.slice(0, -1).join(', ')} ${y} ${cosas[cosas.length - 1]}`
}

/** Qué se está bajando, con las mismas palabras que aquí (lo usa la espera de antes de la salida). */
export function textoDeLaDescarga(partes: EstadoDeCarga | null, locale: string): string {
  const que = (locale === 'gl' ? TEXTOS.gl : TEXTOS.es).que
  return partes ? que[faseDeCarga(partes)] : que.comprobando
}

interface Props {
  partes: EstadoDeCarga
  /** `entrada`: pantalla completa antes del juego. `preparacion`: sobre el juego. */
  modo: 'entrada' | 'preparacion'
  /** «Entrar igualmente»: sólo en la entrada. */
  onEntrarIgualmente?: () => void
  /** Volver a intentar lo que falló. */
  onReintentar?: () => void
  /** No hay red ahora mismo (sólo «Prepararse»). */
  sinCobertura?: boolean
  /** Lo que va debajo de la barra: la previsión y, en «Prepararse», los permisos. */
  children?: ReactNode
  /**
   * La carga ya terminó y la pantalla sigue, con los permisos debajo (el velo de
   * PlayerApp). Sin fundido de entrada: es la misma pantalla que había.
   */
  continuar?: boolean
  /**
   * 31/10: la carga acabó pero el mapa aún no ha pintado su primera vista (hasta 12 s). Antes se quedaba en
   * «Todo listo · 100 %» sin moverse y parecía colgada: ahora es una fase propia con la barra indeterminada.
   */
  preparandoMapa?: boolean
  /** 23/11: con `continuar`, el mapa ya está pintado (la barra llega al 100). Sin darlo: `!preparandoMapa`. */
  mapaListo?: boolean
  /** 7/11: de quién comprobar lo descargado al terminar (null = aún no). Se pinta en la línea de la barra. */
  resumenDe?: string | null
  /** 7/11: la tarjeta de permisos va debajo: en pantallas bajas la cara se quita para que quepa. */
  conPermisos?: boolean
  /** 07/12: se pulsó «Entrar ya» y la descarga se está parando: se dice al momento (antes no pasaba nada visible). */
  entrando?: boolean
}

/**
 * Lo último que enseñó la barra. La pantalla que sigue tras la carga es otro
 * montaje (otra rama de PlayerApp): sin esto nacería ya al 100 % y la barra
 * saltaría; con esto arranca donde iba y se ve llegar al final.
 */
let ultimoPctMostrado = 0
/**
 * 16/12 (el dueño: «94, 98, 90, 90…»: baja al cambiar de pantalla de carga): lo enseñado por CUALQUIER pantalla de carga de la entrada (la de bajar, la de
 * comprobar, el velo del mapa) es el suelo de la siguiente que se monte, no sólo si es la de `continuar`: una pantalla nueva no puede enseñar menos que la anterior.
 * Vale mientras la cifra se mueva (`SUELO_VALE_MS`); al llegar al 100 se olvida.
 */
let ultimoPctEn = 0
function pisoDeLaEntrada(): number {
  return ultimoPctMostrado > 0 && ultimoPctMostrado < 100 && Date.now() - ultimoPctEn < 30_000 ? ultimoPctMostrado : 0
}
/**
 * 27/11: y tras recargar la página a mitad de la descarga (en esta pestaña), para que la barra siga desde ahí en vez de
 * volver atrás. Se borra al llegar al 100.
 */
const CLAVE_SUELO = 'saga:carga:pct'
/**
 * 12/12 («al abrir la app la barra arranca ya en 97»): el suelo sólo vale para una recarga de ESTA carga, no para la
 * apertura siguiente (en el iPhone la sesión sobrevive a cerrar la app): pasado este rato se olvida y la barra sale de 0.
 */
const SUELO_VALE_MS = 30_000
function sueloGuardado(): number {
  try {
    const [pct, cuando] = (window.sessionStorage.getItem(CLAVE_SUELO) ?? '').split(':').map(Number)
    return pct > 0 && pct < 100 && Date.now() - cuando < SUELO_VALE_MS ? pct : 0
  } catch {
    return 0
  }
}
function guardarSuelo(pct: number) {
  try {
    if (pct >= 100) window.sessionStorage.removeItem(CLAVE_SUELO)
    else window.sessionStorage.setItem(CLAVE_SUELO, `${pct}:${Date.now()}`)
  } catch {
    // sin almacenamiento (modo privado): sólo vale dentro de esta carga
  }
}
/**
 * 28/12 (el dueño: «si la cierran a medias, ¿se queda lo guardado?»): sí, pero la barra volvía a salir de 0 y parecía que no. Hasta
 * dónde llegó la descarga que se cortó, para decirlo mientras la barra lo recorre otra vez.
 */
const CLAVE_A_MEDIAS = 'saga:carga:a-medias'
function apuntarAMedias(pct: number | null) {
  try {
    if (pct === null) window.localStorage.removeItem(CLAVE_A_MEDIAS)
    else window.localStorage.setItem(CLAVE_A_MEDIAS, String(pct))
  } catch {
    // sin almacenamiento: no se dice, y ya está
  }
}
function loQueHabia(): number {
  try {
    return Number(window.localStorage.getItem(CLAVE_A_MEDIAS)) || 0
  } catch {
    return 0
  }
}
/** 27/11: sin moverse la cifra este rato, la barra late despacio (que no parezca colgada; la cifra no baja). */
const PARADA_MS = 6000
/**
 * 14/12 tarde: «Entrar igualmente» pide la cifra quieta MÁS tiempo que el latido: con 6 s salía al 94 % mientras se montaba el
 * mapa (el hilo ocupado) y la carga acababa 1 s después: un botón que aparece y se va (medido en despliegue_carga.py).
 */
const ATASCO_MS = 15000
/** Y lo que decía «Entrar…» si estaba a la vista (null: no estaba): tras la carga se apaga diciendo lo mismo. */
let ultimoEntrar: { boton: string; nota: string } | null = null

/**
 * Un texto que cambia sin hueco: el nuevo sustituye al anterior en el acto y se aviva desde medio apagado
 * (RELEVO_SIN_HUECO). Nunca hay un instante vacío ni dos textos encima (con el hilo ocupado montando el mapa, un cruce
 * se quedaba a medias y se leía el amasijo). Al montarse no anima: si la pantalla se vuelve a montar (el velo), el
 * texto ya estaba ahí.
 */
function Relevo({ texto }: { texto: string }) {
  const [primero] = useState(texto)
  return (
    <span key={texto} style={{ animation: texto === primero ? undefined : RELEVO_SIN_HUECO }}>
      {texto}
    </span>
  )
}

export function PantallaDeCarga({
  partes,
  modo,
  onEntrarIgualmente,
  onReintentar,
  sinCobertura = false,
  children,
  continuar = false,
  preparandoMapa = false,
  mapaListo,
  resumenDe = null,
  conPermisos = false,
  entrando = false,
}: Props) {
  const { locale } = useI18n()
  // «Entrada» solo se funde si es la primera pantalla de carga de la sesion: si
  // viene de la neutra («Conectando…») aparece ya opaca, sin segundo fundido.
  // «Preparacion» sale sobre el juego ya visible: esa siempre entra fundiendo.
  const [fundirEntrada] = useState(() =>
    continuar ? false : modo === 'entrada' ? consumirEntradaSuave() : true
  )
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es

  // La misma foto y el mismo nombre que la bienvenida (la cara la decodifica antes de ponerla: CabeceraDeBienvenida).
  // La primera pantalla sale antes de tener la configuración (una entrada sin pasar por la portada): mientras no haya
  // foto se vuelve a mirar en cada pintado (barato: una lectura de localStorage), y se queda la primera.
  const fotoAhora = fotoDelJugador(datosDeBienvenida().cara)
  const [foto, setFoto] = useState(fotoAhora)
  if (!foto && fotoAhora) setFoto(fotoAhora)
  // Estable: con una función nueva en cada avance de la barra, quien no tiene foto pedía /api/config decenas de veces.
  const mirarFoto = useCallback(() => setFoto(fotoDelJugador(datosDeBienvenida().cara)), [])
  const nombre = datosDeBienvenida().nombre || getPlayerNameFromLocation() || ''

  // «Entrar igualmente» tarda un poco en salir: lo normal es esperar, y un botón
  // de salida al alcance desde el primer segundo invita a saltarse la descarga.
  const [esperaAcabada, setEsperaAcabada] = useState(false)
  useEffect(() => {
    if (modo !== 'entrada') return undefined
    const id = window.setTimeout(() => setEsperaAcabada(true), RETRASO_ENTRAR_IGUALMENTE_MS)
    return () => window.clearTimeout(id)
  }, [modo])

  // 5.59: el fallo sólo se dice cuando ya no queda nada en marcha (antes salía mientras el mapa seguía bajando).
  const algoEnMarcha = PARTES.some((id) =>
    ['descargando', 'comprobando', 'pendiente'].includes(partes[id].estado)
  )
  const fallo = algunaFallo(partes) && !algoEnMarcha
  const listo = todoListo(partes)
  const sinCompletar = partesSinCompletar(partes)
  const enCurso = parteEnCurso(partes)

  // La barra nunca retrocede: el mapa cambia de fase (teselas, caminos, casas) y
  // una fase sin número no puede hacer que lo ya bajado parezca perdido.
  const [maximo, setMaximo] = useState(() =>
    continuar ? ultimoPctMostrado : modo === 'entrada' ? sueloGuardado() : 0
  )
  // 23/11: una sola barra también para preparar el mapa tras la descarga (ver `porcentajeDeLaBarra`).
  const mapaHecho = continuar && (mapaListo ?? !preparandoMapa)
  const medido = porcentajeDeLaBarra(partes, { entrada: modo === 'entrada', mapaHecho })
  // 15/12: lo real que llega por debajo de lo enseñado se reparte en lo que queda (ver `reescalar`), sin meseta.
  const [ancla, setAncla] = useState<{ real: number; ensenado: number } | null>(null)
  if (medido !== null && ancla === null && medido < maximo) setAncla({ real: medido, ensenado: maximo })
  // 16/12: hacia el tope de la fase (el mismo de `porcentajeDeLaBarra`), no hacia 100.
  const topeDeLaFase = modo === 'entrada' && !mapaHecho ? TOPE_ANTES_DEL_MAPA : 100
  const calculado = medido === null || ancla === null ? medido : reescalar(medido, ancla, topeDeLaFase)
  if (calculado !== null && calculado > maximo) setMaximo(calculado)
  // 11/12: comprobar lo guardado ya no es una raya sin cifra: la barra sale en 0 y sube despacio hasta que llega lo real.
  const comprobando = modo === 'entrada' && !continuar && calculado === null
  const [inicioComprobar] = useState(() => Date.now())
  const [ahoraComprobar, setAhoraComprobar] = useState(inicioComprobar)
  useEffect(() => {
    if (!comprobando) return undefined
    const id = window.setInterval(() => setAhoraComprobar(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [comprobando])
  // 15/12: desde el suelo de una apertura anterior también sigue (antes, quieta en el suelo hasta saberse lo real).
  const [sueloAlAbrir] = useState(maximo)
  const realBase = comprobando
    ? Math.max(
        maximo,
        avanceDeComprobar(ahoraComprobar - inicioComprobar),
        avanceDesdeElSuelo(sueloAlAbrir, ahoraComprobar - inicioComprobar)
      )
    : porcentajeVisible(calculado, maximo)
  const mapaEnCurso = mapaEnPreparacion({ continuar, preparandoMapa, fallo })
  // 07/12: preparando el mapa la barra avanza hacia 99 en el tiempo que puede tardar (ver `avanceDelMapa`), sin parar en 95.
  const [tramoMapa, setTramoMapa] = useState<{ inicio: number; base: number } | null>(null)
  const [ahoraMapa, setAhoraMapa] = useState(0)
  const baseDelMapa = realBase ?? 0
  const baseRef = useRef(baseDelMapa)
  baseRef.current = baseDelMapa
  // 15/12 (banco: relleno al 93 y cifra en 58 al pintarse el mapa, y el relleno VOLVÍA a 58): con el hilo parado el relleno
  // sigue hacia 99 (compositor) y la cifra no. Al acabar el tramo, el relleno se queda donde llegó; la cifra lo alcanza deprisa.
  // Se calcula en el mismo render en que acaba el tramo (con un estado llegaba un render tarde: un fotograma volvía a la cifra).
  // El tramo puede volver a empezar (con la cifra aún por detrás): lo ya alcanzado no se pierde.
  const pctVistoRef = useRef<number | null>(null)
  const tramoDeBarraRef = useRef<{ inicio: number; desde: number } | null>(null)
  const [tramoMs] = useState(() => tramoDelMapaMs(maximo, aperturaApuntada().ab))
  const sueloDeBarraRef = useRef(0)
  if (!mapaEnCurso && tramoDeBarraRef.current) {
    const { inicio, desde } = tramoDeBarraRef.current
    sueloDeBarraRef.current = Math.max(sueloDeBarraRef.current, avanceDelMapa(desde, Date.now() - inicio, tramoMs))
    tramoDeBarraRef.current = null
  }
  const sueloDeBarra = sueloDeBarraRef.current
  useEffect(() => {
    if (!mapaEnCurso) return undefined
    const inicio = Date.now()
    tramoDeBarraRef.current = { inicio, desde: Math.max(pctVistoRef.current ?? 0, sueloDeBarraRef.current) }
    setTramoMapa({ inicio, base: baseRef.current })
    setAhoraMapa(inicio)
    const id = window.setInterval(() => setAhoraMapa(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [mapaEnCurso])
  const real =
    mapaEnCurso && tramoMapa !== null && realBase !== null && realBase < 100
      ? Math.max(realBase, avanceDelMapa(tramoMapa.base, ahoraMapa - tramoMapa.inicio, tramoMs))
      : realBase
  // Lo que avanzó la barra sola también cuenta como «ya enseñado»: si luego se pausa (permisos) no retrocede.
  if (real !== null && real > maximo && real < 100) setMaximo(real)
  // Recién montada tras la carga, el primer fotograma pinta la barra donde se
  // quedó; el siguiente la lleva a lo real con la transición de su ancho.
  const [desde, setDesde] = useState<number | null>(() => (continuar ? ultimoPctMostrado : null))
  useEffect(() => {
    if (desde === null) return undefined
    let segundo = 0
    const primero = window.requestAnimationFrame(() => {
      segundo = window.requestAnimationFrame(() => setDesde(null))
    })
    return () => {
      window.cancelAnimationFrame(primero)
      window.cancelAnimationFrame(segundo)
    }
  }, [desde])
  // 7/11: «Todo descargado ✓ · N MB» y la cuenta atrás, en la línea de la barra (no en una pastilla aparte).
  const resumen = useResumenDeDescarga(listo && !fallo ? resumenDe : null)
  const completo = listo && !fallo && !mapaEnCurso && resumen?.estado === 'completo'
  // 23/11: preparando el mapa también con número (el último tramo de la barra, ver `tope`), no llena y sin cifra.
  const pctBruto = real === null ? null : desde === null ? real : Math.min(real, desde)
  // 07/12: la cifra sube como mucho a `VELOCIDAD_DE_LA_BARRA`: el salto 85 → 95 del final de la descarga se ve subir.
  // 13/12: tras recargar a mitad de la carga (el suelo guardado) la cifra enseñada sigue desde lo que SE VIO, no salta a lo real.
  const [suave, setSuave] = useState<number | null>(() => {
    const suelo = modo === 'entrada' && !continuar ? sueloGuardado() : 0
    return pctBruto !== null && suelo > 0 ? Math.min(pctBruto, suelo) : pctBruto
  })
  const ultimoPasoRef = useRef(Date.now())
  // 10/12: con el mapa ya pintado (y la carga terminada) lo que falta hasta el 100 se recorre deprisa.
  const cerrando = continuar && !mapaEnCurso
  // 15/12: bajando de verdad (no comprobando ni preparando el mapa), entre tanda y tanda la cifra sigue sola (`pasoConAvance`).
  const bajando = !comprobando && !continuar && enCurso !== null && !listo && !fallo
  // 24/12: con la pantalla apagada el iPhone congela la página y la descarga se para. Son unos minutos, una vez.
  useWakeLock(comprobando || bajando)
  useEffect(() => {
    if (pctBruto === null) return undefined
    ultimoPasoRef.current = Date.now()
    const id = window.setInterval(() => {
      const ahora = Date.now()
      const ms = Math.min(ahora - ultimoPasoRef.current, TOPE_MS_POR_PASO)
      ultimoPasoRef.current = ahora
      // 31/12: preparando el mapa el hilo va a tirones y la cifra se quedaba en 5 con un tercio de la barra lleno (la barra la mueve el
      // compositor): dice lo que la barra enseña en ese momento.
      const barra = tramoDeBarraRef.current
      setSuave((s) =>
        barra
          ? Math.max(s ?? 0, avanceDelMapa(barra.desde, ahora - barra.inicio, tramoMs))
          : pasoConAvance(s, pctBruto, ms, bajando, cerrando ? VELOCIDAD_AL_CERRAR : undefined)
      )
    }, 100)
    return () => window.clearInterval(id)
  }, [pctBruto, cerrando, bajando, tramoMs])
  // 16/12 (el dueño: «llega al 93, 94, 95, 92, 93: ¡retrocede!»): lo que se ve NUNCA baja (máximo de lo ya enseñado), venga de donde venga lo real
  // (un recuento, un tramo del mapa que arranca más abajo, la barra recién montada).
  const pctMaxRef = useRef(continuar ? ultimoPctMostrado : modo === 'entrada' ? pisoDeLaEntrada() : 0)
  const pctCrudo = pctBruto === null ? null : suave === null ? pctBruto : Math.floor(suave)
  const pct = pctCrudo === null ? null : (pctMaxRef.current = Math.max(pctMaxRef.current, pctCrudo))
  pctVistoRef.current = pct
  useEffect(() => {
    if (real === null) return
    // 10/12: lo que se VE (`pct`, que va por detrás de `real` mientras sube suave), no lo real: el velo que sigue arranca
    // donde la barra estaba de verdad (antes saltaba de 34 a 95 al montarse).
    ultimoPctMostrado = pct ?? real
    ultimoPctEn = Date.now()
    if (modo === 'entrada') guardarSuelo(pct ?? real)
  }, [real, pct, modo])
  const [habia] = useState(() => (modo === 'entrada' && !continuar ? loQueHabia() : 0))
  useEffect(() => {
    if (modo !== 'entrada') return
    if (listo) apuntarAMedias(null)
    else if (bajando && pct !== null && pct > habia) apuntarAMedias(pct)
  }, [modo, listo, bajando, pct, habia])
  // La cifra que lleva PARADA_MS sin cambiar (bajando por tandas con poca cobertura): la barra late hasta que cambie.
  const [paradaEn, setParadaEn] = useState<number | null>(null)
  useEffect(() => {
    if (pct === null || listo || fallo) return undefined
    const id = window.setTimeout(() => setParadaEn(pct), PARADA_MS)
    return () => window.clearTimeout(id)
  }, [pct, listo, fallo])
  const parada = pct !== null && paradaEn === pct && !listo && !fallo
  const [atascoEn, setAtascoEn] = useState<number | null>(null)
  useEffect(() => {
    if (pct === null || listo || fallo) return undefined
    const id = window.setTimeout(() => setAtascoEn(pct), ATASCO_MS)
    return () => window.clearTimeout(id)
  }, [pct, listo, fallo])
  const atascoLargo = pct !== null && atascoEn === pct && !listo && !fallo
  // 11/12 («la barra se queda quieta y luego salta»): el relleno se mueve con `transform` (lo anima el compositor, sigue aunque
  // el hilo principal esté ocupado montando el mapa). Mientras se comprueba o se prepara el mapa lleva UNA transición larga y
  // lineal hacia su tope, sin depender de los avisos de 500 ms; la cifra y el relleno van a la par (el relleno nunca por delante).
  // 14/12 (captura: barra al ~8 % y la cifra «97 %» comprobando): con el suelo de la carga anterior (recargada en esta sesión)
  // la cifra arranca arriba y el relleno iba igualmente hacia el tope de comprobar (8). El tope sólo vale por DEBAJO de la cifra.
  const subiendoAlTope = comprobando && pct !== null && pct < TOPE_DE_BARRA_COMPROBANDO
  const destinoDeBarra =
    pct === null
      ? null
      : desde !== null
        ? pct
        : mapaEnCurso
          ? 99
          : subiendoAlTope
            ? TOPE_DE_BARRA_COMPROBANDO
            : Math.max(pct, sueloDeBarra)
  const transicionDeBarra =
    desde !== null
      ? 'none'
      : mapaEnCurso
        ? `transform ${tramoMs}ms ${CURVA_DEL_MAPA}, background-color .4s ease`
        : subiendoAlTope
          ? `transform ${DURACION_DE_BARRA_COMPROBANDO_MS}ms linear, background-color .4s ease`
          : relleno.transition

  // «Actualizando» cuando ya se tenía algo y ha cambiado; «Preparando» la primera vez.
  const soloCambios =
    PARTES.every((id) => partes[id].motivo !== 'primera_vez') &&
    PARTES.some((id) => partes[id].motivo !== null)

  const titulo = fallo
    ? tx.tituloFallo
    : modo === 'preparacion'
      ? listo
        ? tx.tituloListo
        : tx.tituloPreparacion
      : // 20/11 (QA): preparando el mapa, el título NO cambia (con «Preparando el mapa…» parecía una segunda carga):
        // lo dice la línea de debajo, y la barra sigue llena.
        listo && continuar && !mapaEnCurso && (completo || !resumen)
          ? tx.tituloListo
          : soloCambios
            ? tx.tituloActualizando
            : tx.tituloEntrada

  // 21/11 (C1): en la entrada, «Hola, …» como la bienvenida (el estado lo dicen la barra, su línea y la tarjeta); el
  // título, si falló, en «Prepararse» (sobre el juego) o sin saber aún quién eres.
  const cabecera = titulo

  // Qué se prepara, en palabras; el tiempo sólo si la espera es larga.
  // 10/12: bajado todo y a la espera del juego (antes de que siga el velo) ya se dice lo que viene, «Preparando el mapa…», sin
  // pasar por «Todo preparado» / «Comprobando lo descargado…» y volver: un solo mensaje para toda la fase.
  // Y hasta llegar al 100 (la barra termina deprisa con el mapa ya pintado) no se dice «Todo descargado».
  const preparando =
    mapaEnCurso ||
    (modo === 'entrada' && !continuar && listo && !fallo) ||
    (continuar && listo && !fallo && pct !== null && pct < 100)
  // La fase sigue a la cifra que se ve (con la real, «Casi listo…» salía con la barra aún en el 34 %).
  // 30/12: y tras «Entrar ya», con el mapa hecho, tampoco vuelve a decir «Bajando…»: ya se está entrando.
  const fase = entrando || (continuar && !mapaEnCurso && !listo) ? tx.entrando : preparando ? tx.faseMapa : tx.que[faseDeCarga(partes, pct)]
  // 20/11: si se corta la cobertura a mitad, se dice (antes seguía «Bajando… 56 %» y «quedan 2 minutos»).
  const [enLinea, setEnLinea] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false)
  useEffect(() => {
    const si = () => setEnLinea(true)
    const no = () => setEnLinea(false)
    window.addEventListener('online', si)
    window.addEventListener('offline', no)
    return () => {
      window.removeEventListener('online', si)
      window.removeEventListener('offline', no)
    }
  }, [])
  // 28/12: ya en el velo no se baja nada a la vista: «Quedan unos 2 minutos» se quedaba junto al 99 % del mapa.
  const minutos = enCurso && !listo && enLinea && !continuar ? minutosQueQuedan(partes[enCurso].restanteMs) : null
  const vaLenta = enCurso !== null && !listo && enLinea && !continuar && partes[enCurso].lenta === true

  // 09/12: reintento automático en curso (lo que falló o se atascó): se dice, y no sale como fallo.
  const enReintento = PARTES.filter((id) => partes[id].reintento && partes[id].estado !== 'listo' && partes[id].estado !== 'al_dia')
  const marcaDeReintento = enReintento.length ? partes[enReintento[0]].reintento : undefined

  const errores = PARTES.filter((id) => partes[id].estado === 'error').map(
    (id) =>
      `${tx.fases[id]}: ${partes[id].sinEspacio ? tx.sinEspacio : partes[id].error || tx.fallo}`
  )

  // 16/10: con poca cobertura el mapa tarda minutos, pero lo de la ruta (corredor y nodos) baja lo primero.
  // Con eso guardado se ofrece entrar YA, diciendo qué faltará; sólo si lo único a medias es el mapa.
  const rutaGuardada =
    modo === 'entrada' &&
    Boolean(partes.mapa.esencialListo) &&
    !listo &&
    !fallo &&
    sinCompletar.every((id) => id === 'mapa')
  // 14/12: «Entrar igualmente» sólo cuando la descarga está de verdad atascada (la cifra quieta, va lenta, falló o la ruta ya
  // está guardada) y, una vez ofrecido, se queda: antes salía a los 6 s de cualquier descarga y desaparecía al terminarla.
  // 30/12: y si va para largo aunque no vaya «lenta»: quien reabre a media ruta con poca red veía «Quedan unos 7 minutos» sin forma de entrar.
  const vaParaLargo = minutos !== null && minutos >= 3
  const [paraLargo, setParaLargo] = useState(false)
  useEffect(() => {
    if (!vaParaLargo) return undefined
    const id = window.setTimeout(() => setParaLargo(true), PARA_LARGO_MS)
    return () => window.clearTimeout(id)
  }, [vaParaLargo])
  const atascada = esperaAcabada && (atascoLargo || vaLenta || paraLargo)
  const [ofrecido, setOfrecido] = useState(false)
  if (!ofrecido && modo === 'entrada' && (fallo || rutaGuardada || atascada)) setOfrecido(true)
  const puedeEntrarIgualmente = modo === 'entrada' && Boolean(onEntrarIgualmente) && ofrecido
  const textoEntrar = {
    boton: rutaGuardada ? tx.entrarYa : tx.entrarIgualmente,
    nota: rutaGuardada
      ? tx.rutaGuardada
      : sinCompletar.length > 0
        ? (conDatosMoviles() || sinCompletar.some((id) => partes[id].sinEspacio) ? tx.faltara : tx.faltaraPeroSigue)(enumerar(sinCompletar.map((id) => tx.partes[id]), tx.y))
        : '',
  }
  // Si el botón estaba a la vista y deja de ofrecerse (la carga terminó antes de tiempo, o tras ella en el velo), se
  // apaga en su sitio y diciendo lo mismo (deja el hueco): quitarlo de golpe subiría todo lo de debajo, y cambiarle
  // el texto al irse se leía como otro botón.
  const [entrarAlMontar] = useState(() => (continuar ? ultimoEntrar : null))
  const [entrarVisto, setEntrarVisto] = useState<{ boton: string; nota: string } | null>(null)
  if (puedeEntrarIgualmente && (entrarVisto?.boton !== textoEntrar.boton || entrarVisto?.nota !== textoEntrar.nota))
    setEntrarVisto(textoEntrar)
  const entrarAlApagarse = entrarAlMontar ?? (!continuar && !puedeEntrarIgualmente ? entrarVisto : null)
  const hayEntrar = modo === 'entrada' && Boolean(onEntrarIgualmente) && !continuar
  const verEntrar = entrarAlApagarse ?? textoEntrar
  // Lo que el velo debe seguir apagando: el botón ofrecido o el que ya se estaba apagando aquí.
  const entrarEnPantalla = puedeEntrarIgualmente ? textoEntrar : entrarAlApagarse
  // Tras cada pintado (sin lista: es sólo apuntar una variable).
  useEffect(() => {
    if (!continuar) ultimoEntrar = entrarEnPantalla
  })

  // 01/01 («la veo muy sobrecargada de cosas»): UNA línea bajo la barra. Dice lo que se está haciendo o, si hay algo que contar
  // (sin cobertura, cuánto queda, un reintento), eso en su lugar: antes iban las dos.
  const notaDeLaBarra =
    !enLinea && (!listo || mapaEnCurso)
      ? listo
        ? tx.sinRedGuardado
        : tx.sinRedDescargando
      : marcaDeReintento && !listo
        ? tx.reintentando(enumerar(enReintento.map((id) => tx.partes[id]), tx.y), marcaDeReintento.ronda, marcaDeReintento.de)
        : bajando && pct !== null && pct < habia
          ? tx.sigueDondeIba
          : minutos !== null
            ? tx.quedan(minutos)
            : vaLenta
              ? tx.lenta
              : parada && enCurso
                ? tx.esperando(tx.partes[enCurso])
                : !listo && bajando && conDatosMoviles()
                  ? tx.datosMoviles
                  : ''

  const bloqueDeLaBarra = sinCobertura ? (
      <div style={avisoSinRed} role="alert">
        {tx.sinCobertura}
      </div>
    ) : (
      <div style={bloqueBarra}>
        <div
          style={pista}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct ?? undefined}
          aria-valuetext={[fase, pct === null ? '' : `${pct} %`].filter(Boolean).join(' · ')}
          data-saga-carga-barra
        >
          <div
            data-indeterminada={pct === null ? '' : undefined}
            style={{
              ...relleno,
              // Preparando el mapa, la barra NO vuelve a empezar: sigue donde iba (el último tramo) y late.
              width: pct === null ? '38%' : '100%',
              transform: destinoDeBarra === null ? undefined : `translateX(${destinoDeBarra - 100}%)`,
              animation: mapaEnCurso || parada || entrando
                ? LATIDO_DE_LA_BARRA
                : pct === null
                  ? 'sagaCargaDesliza 1.4s infinite ease-in-out'
                  : 'none',
              // Lleno y en verde cuando está todo comprobado en el móvil; ámbar si falló.
              background: fallo ? 'var(--s-aviso)' : completo ? 'var(--s-ok)' : 'var(--s-acento)',
              // Recién montada tras la carga: el primer fotograma, sin transición.
              transition: transicionDeBarra,
            }}
          />
        </div>
        <div style={filaFase}>
          {/* Una sola línea que se releva: el resumen sustituye a la fase sin quedarse vacía. */}
          <span
            data-saga-carga-fase
            data-saga-resumen-descarga={resumen && listo && !preparando ? resumen.estado : undefined}
          >
            <Relevo texto={notaDeLaBarra || (resumen && listo && !preparando && resumen.estado !== 'completo' ? resumen.texto : fase)} />
          </span>
          {listo && !preparando && resumen?.estado === 'incompleto' ? null : listo && !preparando && resumen?.cuentaAtras ? (
            <span style={numero} data-saga-carga-cuenta>
              {resumen.cuentaAtras}
            </span>
          ) : pct !== null ? (
            <span style={numero} data-saga-carga-pct>
              {pct} %
            </span>
          ) : null}
        </div>
      </div>
  )

  // 01/01: en la entrada, lo que se puede tocar va en UN hueco: los permisos o «Entrar ya» (o el fallo). Debajo, el tiempo y la barra.
  const verAccion = modo === 'entrada' && !conPermisos && (fallo || puedeEntrarIgualmente)
  const accion = (
    <div style={bloqueDeAccion} data-saga-carga-entrar>
      <strong style={TITULO_DEL_HUECO}>
        <Relevo texto={fallo ? tx.tituloFallo : verEntrar.boton === tx.entrarYa ? tx.yaPuedes : tx.vaLenta} />
      </strong>
      {errores.length ? (
        <div style={errorEstilo} role="alert" data-saga-carga-error>
          {errores.map((texto) => (
            <span key={texto}>{texto}</span>
          ))}
        </div>
      ) : null}
      <span style={TEXTO_DEL_HUECO} data-saga-carga-nota data-saga-carga-falta={verEntrar.nota ? '' : undefined}>
        <Relevo texto={verEntrar.nota} />
      </span>
      {fallo && onReintentar ? (
        <button type="button" className="saga-btn-primary" style={BOTON_DEL_HUECO} onClick={onReintentar}>
          {tx.reintentar}
        </button>
      ) : null}
      {hayEntrar || entrarAlApagarse ? (
        <button
          type="button"
          className={fallo ? 'saga-toque' : 'saga-btn-primary'}
          style={fallo ? { ...ESTILO_DE_ENLACE, justifySelf: 'center' } : BOTON_DEL_HUECO}
          onClick={onEntrarIgualmente}
          disabled={Boolean(entrarAlApagarse) || !puedeEntrarIgualmente}
        >
          <Relevo texto={verEntrar.boton} />
        </button>
      ) : null}
    </div>
  )

  const cuerpo = (
    <div
      data-saga-anim="pantalla-de-carga"
      data-modo={modo}
      data-continuar={continuar ? '' : undefined}
      data-con-permisos={conPermisos ? '' : undefined}
      style={{
        ...fondo,
        // En «Prepararse» va sobre el juego y sobre el velo de carga.
        zIndex: modo === 'preparacion' ? 1000001 : 999999,
        animation: fundirEntrada ? ANIMACION_DE_ENTRADA_DE_PANTALLA : undefined,
      }}
    >
      <div style={{ ...FONDO_DE_BIENVENIDA.velo, position: 'fixed' }} />
      <div style={COLUMNA_DE_BIENVENIDA}>
        <div style={centro} data-saga-carga-centro>
          {/* Al cambiar, el anterior se apaga mientras el nuevo entra: ni sustitución en seco ni hueco vacío. */}
          <CabeceraDeBienvenida nombre={nombre} foto={foto} linea={modo === 'entrada' ? null : <Relevo texto={cabecera} />} />
          {modo === 'entrada' ? (
            <OpcionesDeEntrada
              linea={nombre ? `${tx.hola}, ${nombre}` : titulo}
              usuario={getPlayerNameFromLocation() || ''}
              locale={locale}
              hayFoto={!!foto}
              cara={datosDeBienvenida().cara}
              alCambiarFoto={mirarFoto}
            />
          ) : null}

          {modo === 'preparacion' ? bloqueDeLaBarra : null}

          {modo === 'preparacion' && errores.length ? (
            <div style={errorEstilo} role="alert" data-saga-carga-error>
              {errores.map((texto) => (
                <span key={texto}>{texto}</span>
              ))}
            </div>
          ) : null}

          {modo === 'preparacion' && fallo && onReintentar ? (
            <button type="button" style={botonPrimario} onClick={onReintentar}>
              {tx.reintentar}
            </button>
          ) : null}
        </div>

        {modo === 'preparacion' ? (
          <div style={hueco} data-saga-carga-hueco>
            {children}
          </div>
        ) : (
          <>
            <div style={huecoDeEntrada} data-saga-carga-hueco>
              <div style={COLUMNA_DE_LA_CARGA}>
                <CapaDelHueco visible={!verAccion}>{children}</CapaDelHueco>
                <CapaDelHueco visible={verAccion}>{accion}</CapaDelHueco>
              </div>
              {/* 02/01: el tiempo SIEMPRE, en el mismo sitio toda la entrada: nada de lo de arriba lo tapa ni lo mueve. */}
              <PrevisionDePartida />
            </div>
            <div style={pieDeLaBarra}>{bloqueDeLaBarra}</div>
          </>
        )}

        <details style={creditos} className="saga-creditos">
          <summary style={{ ...ESTILO_DE_ENLACE, ...resumenDeCreditos }}>{tx.creditos}</summary>
          <p style={textoDeCreditos} data-saga-creditos-mapa>
            {creditosDelMapa(locale)}
          </p>
        </details>
      </div>

      <style>
        {`
          /* 14/12: la tarjeta de permisos de la carga está desde el primer fotograma: entra con la pantalla, no sube después. */
          [data-saga-sin-entrada] [data-saga-anim='prep-tarjeta'] { animation: none !important; }
          /* 15/12: previsión y tarjeta, al ancho de la barra (antes 340 y 360 px: ni alineadas con ella ni entre sí). */
          [data-saga-carga-hueco] [data-saga-tiempo='prevision'], [data-saga-carga-hueco] [data-saga-anim='prep-tarjeta'] { width: 100% !important; }
          @keyframes sagaCargaDesliza {
            0% { transform: translateX(-110%); }
            100% { transform: translateX(320%); }
          }
          @media (prefers-reduced-motion: reduce) {
            [data-saga-carga-barra] > [data-indeterminada] { animation: none !important; width: 100% !important; opacity: .55; }
          }
          /* 14/12: en pantallas bajas la cara no está NUNCA en la carga (antes se quitaba al salir la tarjeta de permisos y la
             barra subía de golpe ~130 px). 15/12: en NINGUNA (iPhone 844: con la cara, la Cámara de la tarjeta quedaba bajo el
             borde y había que deslizar); el «Hola, …» sigue. */
          [data-saga-anim='pantalla-de-carga'][data-modo='entrada'] [data-saga-logo] { display: none !important; }
          /* 2/11: en pantallas bajas (360x740), con la tarjeta de permisos debajo, la cara sobra: sin ella «Seguir sin eso» cabe. */
          @media (max-height: 760px) {
            /* 05/12: !important, porque la cara lleva «display: grid» en línea y sin él la regla no ocultaba nada. */
            [data-saga-anim='pantalla-de-carga'][data-con-permisos] [data-saga-logo] { display: none !important; }
          }
          /* 05/12: en un iPhone SE (375x667) con los cuatro permisos por dar, «Seguir sin eso» quedaba ~30 px por debajo
             del borde. El hueco reservado para «Entrar igualmente» se aprieta (su nota, una línea reservada en vez de
             dos) y lo de arriba va algo más junto: ~35 px. */
          @media (max-height: 700px) {
            [data-saga-anim='pantalla-de-carga'][data-con-permisos] [data-saga-carga-centro] { gap: 9px !important; }
            /* 14/12: y en toda la entrada, no sólo con la tarjeta: al salir los permisos la barra subía 8 px. */
            [data-saga-anim='pantalla-de-carga'][data-modo='entrada'] [data-saga-carga-centro] { gap: 9px !important; }
            [data-saga-anim='pantalla-de-carga'] [data-saga-carga-hueco] { padding-top: 6px !important; }
          }
          .saga-creditos > summary::-webkit-details-marker { display: none; }
          @keyframes sagaCargaTextoAviva {
            from { opacity: .35; }
          }
          /* Sólo opacidad: con «visibility» la animación corre en el hilo principal y, mientras el mapa se monta
             debajo, se quedaba congelada a medias (QA 20/11). */
          @keyframes sagaCargaSale {
            from { opacity: 1; }
            to { opacity: 0; }
          }
        `}
      </style>
    </div>
  )

  if (modo === 'preparacion' && typeof document !== 'undefined') {
    return createPortal(cuerpo, document.body)
  }
  return cuerpo
}

/** Los textos que cambian (título, fase) entran fundiendo, con el ritmo del sistema. */
const RELEVO_DE_TEXTO = 'sagaCapaEntra var(--saga-dur-media) var(--saga-curva-entra) both'

/** El texto que sustituye a otro en su sitio se aviva desde medio apagado (ver `Relevo`): nunca queda vacío. */
const RELEVO_SIN_HUECO = 'sagaCargaTextoAviva var(--saga-dur-media) var(--saga-curva-entra) both'

/**
 * Preparando el mapa (todo bajado), la barra llena late en vez de reiniciarse. Reutiliza el latido de los esqueletos
 * (mobile-themes.css): con «reducir movimiento» `--saga-latido-estado` lo deja quieto.
 */
const LATIDO_DE_LA_BARRA = 'sagaEsqueletoLatido 1.2s ease-in-out infinite var(--saga-latido-estado, running)'

/** Lo que vuelve en su sitio (la previsión, al dar los permisos) entra fundiendo. */
export const ENTRADA_EN_SU_SITIO = RELEVO_DE_TEXTO

/** Lo que se va al pasar a los permisos (la previsión) se apaga en su sitio. */
export const SALIDA_EN_SU_SITIO = 'sagaCargaSale var(--saga-dur-media) var(--saga-curva-sale) both'

/**
 * 21/11 (C1): el fondo de la bienvenida (la foto del login y su velo, oscuro en los tres temas). Lo que va encima
 * directamente lee en claro (SOBRE_LA_FOTO); las tarjetas de abajo, con los tokens --s-* del tema.
 */
const fondo: CSSProperties = {
  position: 'fixed',
  inset: 0,
  overflowY: 'auto',
  background: FONDO_DE_BIENVENIDA.foto.background,
  color: 'var(--s-texto)',
}

/** Lo de arriba (cabecera, barra, avisos): sobre la foto, a una altura fija y no centrado (la tarjeta cambia de alto). */
const centro: CSSProperties = {
  ...SOBRE_LA_FOTO,
  width: '100%',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 16,
}

/** La frase grande, la pequeña y el botón del hueco: la misma forma para los permisos y para «Entrar ya». */
export const bloqueDeAccion: CSSProperties = { width: '100%', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 6 }

const bloqueBarra: CSSProperties = { width: '100%', display: 'grid', gap: 8, marginTop: 6 }

const pista: CSSProperties = {
  // 7/11: 8 px y una pista que se ve: con 6 px casi transparente, «Preparando el mapa…» parecía una barra vacía.
  height: 8,
  background: 'color-mix(in srgb, var(--s-texto) 16%, transparent)',
  borderRadius: 'var(--theme-radius-pill)',
  overflow: 'hidden',
}

/** 11/12: la barra, mientras se comprueba, sube hacia 8 en 16 s (por debajo de `avanceDeComprobar`, que llega a ~10: nunca la adelanta). */
const TOPE_DE_BARRA_COMPROBANDO = 8
const DURACION_DE_BARRA_COMPROBANDO_MS = 16000

const relleno: CSSProperties = {
  height: '100%',
  borderRadius: 'var(--theme-radius-pill)',
  transition: 'transform .4s linear, background-color .4s ease',
  boxShadow: '0 0 12px color-mix(in srgb, var(--s-acento) 55%, transparent)',
}

const filaFase: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 12,
  // Dos líneas reservadas: un aviso largo no empuja la barra.
  minHeight: 34,
  fontSize: 12.5,
  lineHeight: 1.35,
  fontWeight: 700,
  color: 'var(--s-texto-2)',
}

const numero: CSSProperties = {
  fontWeight: 900,
  color: 'var(--s-texto)',
  fontVariantNumeric: 'tabular-nums',
}

/** La barra de la carga, para la espera de antes de la salida: la misma, en el mismo sitio. */
export const ESTILO_DE_LA_BARRA = { bloque: bloqueBarra, pista, relleno, fila: filaFase, numero }

const errorEstilo: CSSProperties = {
  display: 'grid',
  gap: 2,
  fontSize: 13,
  lineHeight: 1.4,
  fontWeight: 700,
  color: 'var(--s-aviso)',
}

const avisoSinRed: CSSProperties = {
  maxWidth: 300,
  padding: '12px 14px',
  borderRadius: 12,
  fontSize: 12.5,
  lineHeight: 1.45,
  fontWeight: 700,
  textAlign: 'center',
  background: 'color-mix(in srgb, var(--s-aviso) 12%, transparent)',
  border: '1px solid color-mix(in srgb, var(--s-aviso) 40%, transparent)',
  color: 'var(--s-aviso)',
}

const botonPrimario: CSSProperties = {
  minHeight: 44,
  padding: '0 22px',
  borderRadius: 12,
  border: 0,
  background: 'var(--s-acento)',
  color: 'var(--s-acento-texto)',
  fontSize: 13,
  fontWeight: 900,
  cursor: 'pointer',
}

/** Lo de la entrada va abajo, encima de la barra, y crece hacia arriba: la barra no se mueve nunca. */
const huecoDeEntrada: CSSProperties = {
  ...SOBRE_LA_FOTO,
  width: '100%',
  marginTop: 'auto',
  paddingTop: 18,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  alignItems: 'end',
  gap: 16,
}
const pieDeLaBarra: CSSProperties = { ...SOBRE_LA_FOTO, width: '100%', paddingTop: 18 }

/**
 * Una de las cosas que comparten el hueco: todas ocupan la misma celda, apoyadas abajo, y sólo se ve una. El relevo es un fundido
 * (la que se va primero, la que llega después): nada se monta ni se desmonta, así que nada salta.
 */
export function CapaDelHueco({ visible, children }: { visible: boolean; children: ReactNode }) {
  return (
    <div
      data-saga-capa={visible ? 'visible' : 'oculta'}
      style={{
        ...COLUMNA_DE_LA_CARGA,
        gridArea: '1 / 1',
        alignSelf: 'end',
        opacity: visible ? 1 : 0,
        // `inherit`, no `visible`: dentro de otra capa escondida, `visible` la volvía a hacer tocable (y legible por el lector).
        visibility: visible ? 'inherit' : 'hidden',
        transition: visible
          ? 'opacity var(--saga-dur-larga) var(--saga-curva-entra) var(--saga-dur-media)'
          : 'opacity var(--saga-dur-media) var(--saga-curva-sale), visibility 0s linear var(--saga-dur-media)',
      }}
    >
      {children}
    </div>
  )
}

/**
 * 15/12 (iPhone: «todo desplazado a la derecha, la tarjeta toca el borde»): la columna de lo que va bajo la barra. Con la
 * columna de la rejilla en `auto`, el texto de una línea de la tarjeta de permisos («Tu posición y la línea al siguiente
 * nodo», sin cortes) la ensanchaba por encima del hueco: previsión y tarjeta se centraban en una columna más ancha que la
 * pantalla y se salían por la derecha (en 375 px, 12 px fuera). `minmax(0, 1fr)`: la columna mide lo que la barra, siempre.
 * Toda rejilla entre el hueco y las tarjetas la lleva (si una no, vuelve a ensancharse).
 */
export const COLUMNA_DE_LA_CARGA: CSSProperties = {
  width: '100%',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  justifyItems: 'center',
}

const hueco: CSSProperties = {
  ...COLUMNA_DE_LA_CARGA,
  placeItems: 'center',
  // 14/12: pegado a lo de arriba (los créditos son los que bajan al fondo): previsión y tarjeta no se mueven al cambiar de alto.
  paddingTop: 10,
}

// 7/11: discretos, en el color terciario del tema. 01/01: plegados en una línea; al tocarla se abren por encima de la barra (sin moverla).
const creditos: CSSProperties = { ...SOBRE_LA_FOTO, position: 'relative', width: '100%', marginTop: 4, textAlign: 'center' }
const resumenDeCreditos: CSSProperties = {
  display: 'inline-grid',
  placeItems: 'center',
  listStyle: 'none',
  fontSize: 12,
  fontWeight: 600,
  textDecoration: 'none',
  color: 'var(--s-texto-3)',
}
const textoDeCreditos: CSSProperties = {
  position: 'absolute',
  bottom: '100%',
  left: 0,
  right: 0,
  margin: 0,
  padding: '12px 14px',
  borderRadius: 12,
  fontSize: 12,
  lineHeight: 1.45,
  ...CAJA_SOBRE_LA_FOTO,
}
