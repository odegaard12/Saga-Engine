import { ahorroActivo } from '../../components/conmutadoresMapa'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { getLocale } from '../../../i18n'
import { claveDeAvatar } from '../../avatares/avatarConfig'
import {
  aplicarConjunto,
  COLORES_DE_PELO,
  COLORES_DE_CALZADO,
  COLORES_DE_ROPA,
  ORDEN_DE_COLORES_DE_PELO,
  ORDEN_DE_COLORES_DE_ROPA,
  EN_REVISION,
  COMPLEMENTOS,
  complementoValePara,
  conComplemento,
  configDeAspecto,
  CONJUNTOS,
  DE_ESPALDAS,
  DE_FRENTE,
  ESTILOS_DE_ROPA,
  estiloValePara,
  GESTOS,
  HUECOS,
  MX_IDS,
  MX_NOMBRES,
  mismoAspecto,
  sinComplemento,
  sustituidosPor,
  type Aspecto,
  type ColorDeRopa,
  type EstiloDeRopa,
  type Complemento,
  type Conjunto,
  type Hueco,
  type MxId,
} from './catalogo'
import { useCubreElMapa } from '../../hooks/useCubreElMapa'
import { useAtrasCierra } from '../../hooks/useAtrasCierra'
import { useAreaVisible } from './areaVisible'
import { IconoDeGesto, MARCA_MS } from './MenuDeGestos'
import { urlDeCara } from './rutas'
import {
  IconoCamiseta,
  IconoCandado,
  IconoCandadoAbierto,
  IconoCheck,
  IconoMano,
  IconoMochila,
  IconoPercha,
  IconoPersona,
  IconoReloj,
} from '../../components/PlayerIcons'
import {
  bloqueadasDeAspecto,
  claveGesto,
  claveCalzado,
  claveEstilo,
  claveHair,
  claveItem,
  comoLaTienes,
  claveRopa,
  estaBloqueada,
  faltaDeConjunto,
  nombreDeClave,
  packDe,
  pistaDe,
  precioDe,
  progresoDe,
  type Desbloqueos,
  type ResultadoDeCompra,
} from './desbloqueosTienda'
import { idiomaDeTienda, TEXTOS_TIENDA, type IdiomaTienda } from './textosTienda'
import {
  caminoDePremios,
  procedenciaDe,
  siguientePremio,
  type CompraDevuelta,
  type CompraPendiente,
  type Monedero,
} from './monedero'
import './tienda.css'
import type { EscenaDeTienda } from './escenaTienda'

/**
 * La tienda de ropa: elegir personaje, colores, pelo, conjuntos, complementos y
 * probar gestos, viendo el resultado en 3D. Sólo presenta y sostiene el aspecto
 * que se está probando; lo que se guarda y cómo lo decide `GestorDePersonaje`.
 *
 * Es una capa fija propia en el `body` (dentro del mapa quedaba por debajo de la
 * barra de iconos). `pleno`: antes de la pantalla de carga, a pantalla completa y
 * sin cancelar. Se carga el escenario 3D con una importación diferida: el
 * jugador que no abre la tienda no paga ni un byte de three.js de la tienda.
 */

type Pestana = 'pj' | 'ropa' | 'con' | 'obj' | 'ges'
const PESTANAS: { id: Pestana; Icono: (p: { size?: number }) => ReactNode }[] = [
  { id: 'pj', Icono: IconoPersona },
  { id: 'ropa', Icono: IconoCamiseta },
  { id: 'obj', Icono: IconoMochila },
  { id: 'con', Icono: IconoPercha },
  { id: 'ges', Icono: IconoMano },
]

/** 10/12: la ayuda de la primera vez (una sola, descartable, sin ventana): qué hacen los iconos de la izquierda. */
const CLAVE_AYUDA = 'saga_tienda_ayuda_1'
const ayudaVista = (): boolean => {
  try {
    return window.localStorage.getItem(CLAVE_AYUDA) === '1'
  } catch {
    return true // sin almacenamiento no se puede recordar: mejor no repetirla en cada apertura
  }
}
const marcarAyudaVista = () => {
  try {
    window.localStorage.setItem(CLAVE_AYUDA, '1')
  } catch {
    // sin almacenamiento
  }
}

/** Sin animaciones de adorno: «reducir movimiento» del sistema o modo ahorro (clase `saga-ahorro` en html). */
const sinMovimiento = (): boolean =>
  typeof window === 'undefined' ||
  Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) ||
  document.documentElement.classList.contains('saga-ahorro')

/** Rebote suave (CSS, `data-rebota`: React no toca ese atributo) de lo que se acaba de elegir. */
function rebotar(el: HTMLElement | null) {
  if (!el || sinMovimiento()) return
  el.removeAttribute('data-rebota')
  void el.offsetWidth
  el.setAttribute('data-rebota', '1')
  window.setTimeout(() => el.removeAttribute('data-rebota'), 260)
}

/**
 * Compra (10/12): «−N ★» sube un poco desde el saldo y se funde (0,9 s, un solo uso, sin bloquear toques). Sustituye
 * a la ráfaga de estrellas: una cifra que explica qué pasó con el saldo en vez de adorno.
 */
function celebrarCompra(raiz: HTMLElement | null, coste: number) {
  const pastilla = raiz?.querySelector<HTMLElement>('.saga-tienda-estrellas')
  if (!raiz || !pastilla || coste <= 0 || sinMovimiento() || typeof pastilla.animate !== 'function') return
  const o = pastilla.getBoundingClientRect()
  const b = raiz.getBoundingClientRect()
  const s = document.createElement('span')
  s.className = 'saga-tienda-chispa'
  s.setAttribute('aria-hidden', 'true')
  s.textContent = `\u2212${coste} \u2605`
  s.style.left = `${o.left + o.width / 2 - b.left}px`
  s.style.top = `${o.top + o.height - b.top}px`
  raiz.appendChild(s)
  const a = s.animate(
    [
      { transform: 'translate(-50%, 0)', opacity: 0 },
      { transform: 'translate(-50%, 8px)', opacity: 1, offset: 0.2 },
      { transform: 'translate(-50%, 30px)', opacity: 0 },
    ],
    { duration: 900, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' }
  )
  a.onfinish = () => s.remove()
  a.oncancel = () => s.remove()
}

/**
 * 30/11: la muestra de un estilo de camiseta con el color puesto (lo mismo que dibuja el sombreador, en CSS).
 */
function fondoDeEstilo(estilo: EstiloDeRopa, color: string): string {
  const c2 = estilo.color2
  const medio = `color-mix(in srgb, ${c2} 55%, transparent)`
  const cuadros = (px: number) =>
    `linear-gradient(90deg, ${medio} 50%, transparent 50%) 0 0 / ${px}px ${px}px, linear-gradient(0deg, ${medio} 50%, transparent 50%) 0 0 / ${px}px ${px}px, ${color}`
  const fondo =
    estilo.patron === 'rayas'
      ? `repeating-linear-gradient(180deg, ${color} 0 5px, ${c2} 5px 10px)`
      : estilo.patron === 'finas'
        ? `repeating-linear-gradient(180deg, ${color} 0 3px, ${c2} 3px 5px)`
        : estilo.patron === 'cuadros'
          ? cuadros(8)
          : estilo.patron === 'lenador'
            ? cuadros(14)
            : estilo.patron === 'chubasquero'
              ? `radial-gradient(circle at 30% 25%, rgba(255,255,255,.55), transparent 45%), linear-gradient(90deg, transparent 47%, #1a1a1a 47% 53%, transparent 53%), ${color}`  // no-tema: dibujo de la muestra
              : estilo.patron === 'franja'
                ? `linear-gradient(90deg, ${color} 42%, ${c2} 42% 58%, ${color} 58%)`
                : estilo.patron === 'degradado'
                  ? `linear-gradient(180deg, ${color} 20%, ${c2})`
                  : estilo.patron === 'ola'
                    ? `radial-gradient(ellipse 6px 3px at 50% 100%, transparent 70%, ${c2} 72% 95%, transparent 97%) 0 0 / 12px 9px, ${color}`
                    : estilo.patron === 'camuflaje'
                      ? `radial-gradient(circle at 25% 30%, ${c2} 18%, transparent 19%), radial-gradient(circle at 70% 65%, ${c2} 20%, transparent 21%), radial-gradient(circle at 60% 20%, rgba(0,0,0,.35) 14%, transparent 15%), ${color}`  // no-tema: dibujo de la muestra
                      : estilo.patron === 'escudo'
                        ? `radial-gradient(circle at 50% 55%, #b3322a 24%, ${c2} 25% 32%, transparent 33%), ${color}`  // no-tema: dibujo de la muestra
                        : color
  return fondo
}

function MuestraEstilo({ estilo, color }: { estilo: EstiloDeRopa; color: string }) {
  const fondo = fondoDeEstilo(estilo, color)
  return (
    <span className="saga-tienda-muestra-estilo" style={{ background: fondo }} aria-hidden="true">
      {estilo.patron === 'numero' ? '7' : null}
    </span>
  )
}

/** Lo comprado sin red que el servidor aún no ha confirmado (claves): lo marca `Marca`. */
const SinConfirmar = createContext<ReadonlySet<string>>(new Set())

function Muestra({ color }: { color: ColorDeRopa }) {
  const fondo = color.plaid
    ? `repeating-linear-gradient(45deg,${color.plaid.a} 0 4px,${color.tint} 4px 8px,${color.plaid.b} 8px 9px,${color.tint} 9px 14px)`
    : color.tint
  return (
    <span className="saga-tienda-muestra-color" style={{ background: fondo }} aria-hidden="true" />
  )
}

/**
 * 10/12 (variante A del 2D sin GPU): un muñeco plano con el pelo, la camiseta (con su estilo), el pantalón y los zapatos
 * en sus colores reales. Sale cuando no hay WebGL o el modelo no baja, en vez de sólo la cara y un mensaje, y se actualiza
 * al instante con cada pieza que se prueba. Sin dependencias: cajas con CSS (ver `.saga-fp-*` en tienda.css).
 */
function FiguraPlana({ aspecto }: { aspecto: Aspecto }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const firma = [aspecto.mx, aspecto.top, aspecto.pants, aspecto.hair, aspecto.shoes, aspecto.est ?? 0, aspecto.sole ?? 0].join('.')
  const anterior = useRef(firma)
  useEffect(() => {
    if (anterior.current === firma) return
    anterior.current = firma
    rebotar(ref.current)
  }, [firma])
  const camiseta = COLORES_DE_ROPA[aspecto.top].tint
  const estilo = ESTILOS_DE_ROPA[aspecto.est ?? 0]
  const dibujo = estilo.patron === 'lisa' ? undefined : { background: fondoDeEstilo(estilo, camiseta) }
  const vars = {
    '--fp-pelo': COLORES_DE_PELO[aspecto.hair].tint,
    '--fp-top': camiseta,
    '--fp-pan': COLORES_DE_ROPA[aspecto.pants].tint,
    '--fp-zapato': aspecto.shoes > 0 ? COLORES_DE_CALZADO[aspecto.shoes].tint : undefined,
    '--fp-suela': (aspecto.sole ?? 0) > 0 ? COLORES_DE_CALZADO[aspecto.sole ?? 0].tint : undefined,
  } as CSSProperties
  return (
    <div className="saga-fp" aria-hidden="true">
      <div className="saga-fp-ficha" ref={ref} data-mx={aspecto.mx} style={vars}>
        <div className="saga-fp-cuerpo">
          <i className="saga-fp-bra saga-fp-bra-i" style={dibujo} />
          <i className="saga-fp-bra saga-fp-bra-d" style={dibujo} />
          <i className="saga-fp-pan saga-fp-pan-i" />
          <i className="saga-fp-pan saga-fp-pan-d" />
          <i className="saga-fp-zap saga-fp-zap-i" />
          <i className="saga-fp-zap saga-fp-zap-d" />
          <i className="saga-fp-cue" />
          <i className="saga-fp-cam" style={dibujo} />
          <i className="saga-fp-cab" />
          <i className="saga-fp-pel" />
        </div>
      </div>
    </div>
  )
}

type TextosTienda = (typeof TEXTOS_TIENDA)[IdiomaTienda]

/** El candado de una pieza que aún no es tuya, o el punto de «nuevo» de la que acabas de ganar. */
function Marca({
  d,
  clave,
  t,
  conPrecio = false,
}: {
  d: Desbloqueos | null | undefined
  clave: string
  t: TextosTienda
  /** Muestras de color y de pelo: no tienen texto debajo, así que el precio va en la propia muestra (★N). */
  conPrecio?: boolean
}) {
  const bloqueada = estaBloqueada(d, clave)
  const sinConfirmar = useContext(SinConfirmar).has(clave)
  // Candado que se abre (~400 ms) cuando la pieza deja de estar bloqueada con la tienda abierta (la compra).
  const estabaBloqueada = useRef(bloqueada)
  const [abriendo, setAbriendo] = useState(false)
  useEffect(() => {
    const abre = estabaBloqueada.current && !bloqueada && !sinMovimiento()
    estabaBloqueada.current = bloqueada
    if (!abre) return undefined
    setAbriendo(true)
    const id = window.setTimeout(() => setAbriendo(false), 450)
    return () => window.clearTimeout(id)
  }, [bloqueada])
  if (bloqueada) {
    const precio = conPrecio ? precioDe(d, clave) : 0
    return (
      <>
        <span
          className="saga-tienda-candado"
          title={pistaDe(d, clave, t.idioma) || t.bloqueado}
          aria-label={precio > 0 ? `${t.bloqueado} · ★ ${precio}` : t.bloqueado}
        >
          <IconoCandado size={14} />
        </span>
        {precio > 0 ? (
          <span className="saga-tienda-precio-muestra" aria-hidden="true">
            ★{precio}
          </span>
        ) : null}
      </>
    )
  }
  if (abriendo)
    return (
      <span className="saga-tienda-candado saga-tienda-candado-abre" aria-hidden="true">
        <IconoCandadoAbierto size={14} />
      </span>
    )
  if (sinConfirmar)
    return (
      <span className="saga-tienda-sin-confirmar" title={t.marcaSinConfirmar} aria-label={t.marcaSinConfirmar}>
        <IconoReloj size={13} />
      </span>
    )
  if (d?.activos && d.nuevos.includes(clave))
    return <span className="saga-tienda-nuevo">{t.nuevo}</span>
  return null
}

/** «Se consigue: …» y cuánto falta (barra), de una pieza bloqueada. */
function InfoBloqueo({
  d,
  clave,
  t,
  compacta = false,
}: {
  d: Desbloqueos | null | undefined
  clave: string
  t: TextosTienda
  compacta?: boolean
}) {
  if (!estaBloqueada(d, clave)) return null
  let pista = pistaDe(d, clave, t.idioma)
  // En la tarjeta el precio ya sale como «★ N»: la pista no lo repite («Cuesta 3 estrellas» / «… · o 3 estrellas»).
  // 10/12: el precio ya lo dicen el botón y la muestra: «Cuesta N estrellas» no se repite en ningún sitio.
  if (precioDe(d, clave) > 0) {
    pista = /^(Cuesta|Custa) /i.test(pista) ? '' : compacta ? pista.replace(/ · (o|ou) \d+ estrell[ao]s?$/i, '') : pista
  }
  const p = progresoDe(d, clave)
  return (
    <span
      className={`saga-tienda-info-bloqueo${compacta ? ' saga-tienda-info-bloqueo-compacta' : ''}`}
    >
      {compacta ? null : (
        <b>
          <IconoCandado size={13} /> {t.pruebaBloqueado}
        </b>
      )}
      {pista ? <span>{pista}</span> : null}
      {p ? (
        <span
          className="saga-tienda-progreso"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={p.meta}
          aria-valuenow={p.actual}
        >
          <span style={{ width: `${Math.round(p.fraccion * 100)}%` }} />
          <small>{t.progreso(p.actual, p.meta)}</small>
        </span>
      ) : null}
    </span>
  )
}

function Cara({
  id,
  activo,
  enUso = 0,
  textoEnUso,
}: {
  id: MxId
  activo: boolean
  enUso?: number
  textoEnUso?: string
}) {
  const [fallo, setFallo] = useState(false)
  const url = urlDeCara(id)
  return (
    <span className={`saga-tienda-cara${activo ? ' saga-tienda-cara-activa' : ''}`}>
      {fallo || !url ? (
        <span className="saga-tienda-cara-inicial">{MX_NOMBRES[id].slice(0, 1)}</span>
      ) : (
        <img src={url} alt="" draggable={false} onError={() => setFallo(true)} />
      )}
      {enUso > 0 ? (
        // Sólo informativo: lo lleva alguien más (no bloquea). El número, sin nombres.
        <span className="saga-tienda-en-uso" title={textoEnUso} aria-hidden="true">
          👥{enUso > 9 ? '9+' : enUso}
        </span>
      ) : null}
    </span>
  )
}

/**
 * Una fila de colores que se desliza en horizontal (un solo renglón, con arrastre inercial): las tres
 * paletas caben a la vez sin desplazar la hoja. Al montar deja a la vista el color puesto.
 * 27/11: también la fila de caras (radios): el personaje puesto salía fuera, a la derecha, al abrir la tienda.
 */
function FilaDeColores({
  children,
  activo,
  role,
  ariaLabel,
}: {
  children: ReactNode
  activo: number | string
  role?: string
  ariaLabel?: string
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    const fila = ref.current
    const puesto = fila?.querySelector<HTMLElement>('[aria-pressed="true"], [aria-checked="true"]')
    if (!fila || !puesto) return
    const quiero = puesto.offsetLeft - (fila.clientWidth - puesto.offsetWidth) / 2
    fila.scrollLeft = Math.max(0, quiero)
    // Sólo al montar: después manda el dedo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="saga-tienda-fila saga-tienda-carrusel" ref={ref} data-activo={activo} role={role} aria-label={ariaLabel}>
      {children}
    </div>
  )
}

export function TiendaDeRopa({
  pleno,
  aspectoInicial,
  ocupadas,
  enUso = {},
  guardando,
  mensaje,
  sinCobertura,
  desbloqueos,
  estrellas,
  alComprar,
  alConfirmar,
  alCancelar,
}: {
  pleno: boolean
  aspectoInicial: Aspecto
  /** Las claves (`claveDeAvatar`) de lo que ya llevan los demás. */
  ocupadas: ReadonlySet<string>
  /** Cuántos de los demás llevan cada personaje (`{ Ch01: 2 }`): sólo informativo, no bloquea. */
  enUso?: Readonly<Record<string, number>>
  guardando: boolean
  mensaje: string | null
  sinCobertura?: boolean
  /** El vestuario desbloqueable (o la copia del móvil). Sin él, o con `activos` apagado, todo es libre. */
  desbloqueos?: Desbloqueos | null
  /** 30/11: el monedero con lo de sin red (ver useEstrellas): confirmadas, sin confirmar y lo devuelto. */
  estrellas?: {
    monedero: Monedero
    vivas: readonly CompraPendiente[]
    devueltas: readonly CompraDevuelta[]
    verDevueltas: () => void
  }
  /** Compra una pieza bloqueada con estrellas, con o sin red (ver `comprarSinRed`). Sin él, la tienda no ofrece comprar. */
  alComprar?: (clave: string, conjunto?: Conjunto) => Promise<ResultadoDeCompra>
  alConfirmar: (aspecto: Aspecto) => void
  alCancelar?: () => void
}) {
  useAreaVisible()
  useEffect(() => {
    document.documentElement.classList.add('saga-tienda-abierta')
    return () => document.documentElement.classList.remove('saga-tienda-abierta')
  }, [])
  // Revisión 19/10 de batería: la tienda tapa el mapa y éste seguía latiendo y animando debajo (dos WebGL a la vez).
  useCubreElMapa(true)
  const locale = getLocale()
  const idioma = idiomaDeTienda(locale)
  const t = TEXTOS_TIENDA[idioma]
  const [aspecto, setAspecto] = useState<Aspecto>(aspectoInicial)
  const [pestana, setPestana] = useState<Pestana>('pj')
  // 10/12: la ayuda de la primera vez: los iconos de la izquierda con su nombre a la vista hasta que se toca, se cambia de
  // sección o pasan 12 s. Una sola vez por móvil.
  const [ayuda, setAyuda] = useState(() => !pleno && !ayudaVista())
  const cerrarAyuda = useCallback(() => {
    setAyuda(false)
    marcarAyudaVista()
  }, [])
  useEffect(() => {
    if (!ayuda) return undefined
    const id = window.setTimeout(cerrarAyuda, 12000)
    return () => window.clearTimeout(id)
  }, [ayuda, cerrarAyuda])
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error' | 'sinwebgl'>('cargando')
  const [progreso, setProgreso] = useState(0)
  /** 10/12: la precarga real de los complementos (sombreadores compilados). `null` = nada en marcha / ya está todo. */
  const [calentando, setCalentando] = useState<{ hechos: number; total: number } | null>(null)
  const [miniaturas, setMiniaturas] = useState<Partial<Record<Complemento, string>>>({})
  const [gestoSonando, setGestoSonando] = useState<string | null>(null)
  const relojGestoRef = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(relojGestoRef.current), [])
  const escenarioRef = useRef<HTMLDivElement | null>(null)
  const raizRef = useRef<HTMLDivElement | null>(null)
  const hojaRef = useRef<HTMLDivElement | null>(null)
  // El lienzo 3D acaba donde empieza lo de abajo (ver escenaTienda.ts: `--tienda-escena-abajo`): el muñeco va entero
  // en el hueco libre, sin que lo tapen las cartas.
  useLayoutEffect(() => {
    const raiz = raizRef.current
    const hoja = hojaRef.current
    if (!raiz || !hoja) return undefined
    const medir = () => raiz.style.setProperty('--tienda-escena-abajo', `${Math.ceil(hoja.offsetHeight)}px`)
    medir()
    const o = new ResizeObserver(medir)
    o.observe(hoja)
    return () => o.disconnect()
  }, [])
  const escenaRef = useRef<EscenaDeTienda | null>(null)
  const aspectoRef = useRef(aspecto)
  aspectoRef.current = aspecto
  const [intento, setIntento] = useState(0)

  // El escenario 3D: se crea al abrir y se suelta al cerrar.
  useEffect(() => {
    const contenedor = escenarioRef.current
    if (!contenedor) return undefined
    let vivo = true
    let escena: EscenaDeTienda | null = null
    let modulo: typeof import('./escenaTienda') | null = null
    setEstado('cargando')
    setProgreso(0)
    void (async () => {
      try {
        const m = await import('./escenaTienda')
        modulo = m
        if (!vivo) return
        const deEstaApertura = {
          alProgreso: (c: number, total: number) => vivo && setProgreso(total > 0 ? Math.min(1, c / total) : 0),
          alPerderContexto: () => vivo && setEstado('sinwebgl'),
        }
        // 7/11: el estudio de la última vez, si sigue guardado (ver guardarEstudio); si no, uno nuevo.
        const guardado = m.tomarEstudioGuardado()
        if (guardado) guardado.reanudar(contenedor, deEstaApertura)
        escena =
          guardado ??
          m.crearEscenaDeTienda(contenedor, {
            permitirRed: true,
            // Vitrina (25/10): el lienzo es alto y estrecho; con la holgura de siempre el muñeco salía pequeño.
            // 2/11 (el organizador, versión 2 con el muñeco grande): menos holgura todavía y sin peana bajo los pies.
            margenLado: 0.34,
            peana: false,
            ...deEstaApertura,
          })
        escenaRef.current = escena
        // Herramientas de desarrollo (regenerar retratos y ajustes): sólo con ?depurar-mapa.
        if (/depurar-mapa/.test(window.location.search))
          void import('./depuracion').then((d) => d.instalarDepuracion())
        await escena.mostrar(aspectoRef.current)
        if (vivo) setEstado('listo')
      } catch (e) {
        if (!vivo) return
        const sinGl = e instanceof Error && /webgl/i.test(e.message)
        setEstado(sinGl ? 'sinwebgl' : 'error')
      }
    })()
    return () => {
      vivo = false
      escenaRef.current = null
      // Se guarda parado para la próxima apertura (en modo ahorro o con poca memoria, se suelta).
      if (escena && modulo) modulo.guardarEstudio(escena, ahorroActivo(window.localStorage))
      else escena?.destruir()
    }
  }, [intento])

  // Cada cambio de aspecto llega al escenario (si cambia el personaje, baja el modelo que falte).
  useEffect(() => {
    const escena = escenaRef.current
    if (!escena || estado !== 'listo') return
    if (escena.actual() === aspecto.mx) escena.aplicar(aspecto)
    else {
      setEstado('cargando')
      escena
        .mostrar(aspecto)
        .then(() => setEstado('listo'))
        .catch(() => setEstado('error'))
    }
  }, [aspecto, estado])

  // En «Personaje» la cámara se acerca a la cara (es lo que se elige ahí); en las demás, el cuerpo entero.
  // 20/10: en «Accesorios» la cámara va a lo que se está mirando: la cabeza de cerca, la mochila por detrás, la
  // cintura a medio cuerpo y lo de las manos de cuerpo entero, de tres cuartos.
  // 25/10 (Vitrina): cada pestaña tiene su subcategoría (las píldoras de abajo). En «Accesorios» es también el hueco
  // al que va la cámara.
  const [subs, setSubs] = useState<Record<Pestana, string>>({
    pj: 'pj',
    ropa: 'top',
    obj: 'cabeza',
    con: '',
    ges: '',
  })
  const sub = subs[pestana]
  const huecoVisto = pestana === 'obj' ? (sub as Hueco) : null
  // 20/11 (QA): el escenario se ve al estar el personaje listo, con un fundido y ya en su encuadre (no de cuerpo entero
  // con la cámara acercándose después). `visto` no vuelve atrás: cambiar de personaje no apaga el escenario.
  const [visto, setVisto] = useState(false)
  if (estado === 'listo' && !visto) setVisto(true)
  const encuadradoRef = useRef(false)
  useEffect(() => {
    const escena = escenaRef.current
    if (estado !== 'listo' || !escena) return
    const inmediato = !encuadradoRef.current
    encuadradoRef.current = true
    const enfocar = (nivel: number, frente?: number) => escena.enfocar(nivel, frente, inmediato)
    if (pestana === 'pj') return enfocar(1, DE_FRENTE)
    if (pestana !== 'obj' || !huecoVisto) return enfocar(0)
    if (huecoVisto === 'cabeza' || huecoVisto === 'cara') return enfocar(1, DE_FRENTE)
    if (huecoVisto === 'espalda') return enfocar(0.45, DE_ESPALDAS)
    if (huecoVisto === 'cintura') return enfocar(0.3, DE_FRENTE + 0.6)
    return enfocar(0, DE_FRENTE + 0.6)
  }, [pestana, estado, huecoVisto])

  // 10/12 (el organizador: «dice que está todo cargado y al pulsar tarda»): con el personaje listo se compilan de fondo
  // los sombreadores de todo lo elegible, primero lo puesto y lo que se está mirando. Hasta que acaba se ve
  // «Preparando accesorios» con la cuenta; sólo desaparece cuando es verdad.
  const huecoParaCalentar = pestana === 'obj' ? (sub as Hueco) : 'cabeza'
  useEffect(() => {
    const escena = escenaRef.current
    if (estado !== 'listo' || !escena) return undefined
    let vivo = true
    const elegibles = (h: (typeof HUECOS)[number]) =>
      h.items.filter((c) => !EN_REVISION.has(c) && complementoValePara(aspectoRef.current.mx, c))
    const puestos = Object.values(aspectoRef.current.items).filter((c): c is Complemento => !!c)
    const mirando = HUECOS.filter((h) => h.clave === huecoParaCalentar).flatMap(elegibles)
    const resto = HUECOS.flatMap(elegibles)
    void escena
      .precalentar([...puestos, ...mirando, ...resto], (hechos, total) => {
        if (vivo) setCalentando(hechos >= total ? null : { hechos, total })
      })
      .finally(() => vivo && setCalentando(null))
    return () => {
      vivo = false
    }
  }, [estado, aspecto.mx, huecoParaCalentar])

  // Retratos de los complementos: uno por fotograma, sólo al abrir la pestaña de objetos (o la de ropa: el calzado).
  useEffect(() => {
    if ((pestana !== 'obj' && pestana !== 'con') || estado !== 'listo') return undefined
    const escena = escenaRef.current
    if (!escena) return undefined
    let vivo = true
    const todos =
      pestana === 'con'
        ? [...new Set(CONJUNTOS.flatMap((c) => c.items.slice(0, 3)))]
        : HUECOS.flatMap((h) => h.items).filter((c) => !EN_REVISION.has(c))
    // 15/11: un retrato por fotograma (rAF, no setTimeout 0 encadenado, que no dejaba pintar) y el estado de React
    // se vuelca por tandas de 6: antes 40+ renders de toda la tienda seguidos bajaban a 6-18 fps ~2 s al abrir.
    let pendientes: Partial<Record<Complemento, string>> = {}
    let cuantos = 0
    let cuadro = 0
    const volcar = () => {
      if (!cuantos) return
      const lote = pendientes
      pendientes = {}
      cuantos = 0
      setMiniaturas((prev) => ({ ...prev, ...lote }))
    }
    const hacer = (i: number) => {
      if (!vivo) return
      if (i >= todos.length) return volcar()
      const item = todos[i]
      try {
        const url = escena.miniaturaDe(item)
        if (url) {
          pendientes[item] = url
          cuantos += 1
          if (cuantos >= 6) volcar()
        }
      } catch {
        // Sin retrato: la tarjeta sale con el nombre solo.
      }
      cuadro = window.requestAnimationFrame(() => hacer(i + 1))
    }
    cuadro = window.requestAnimationFrame(() => hacer(0))
    return () => {
      vivo = false
      window.cancelAnimationFrame(cuadro)
    }
  }, [pestana, estado, aspecto.mx])

  // Al cambiar de personaje los retratos de objetos se rehacen con el nuevo.
  useEffect(() => {
    setMiniaturas({})
  }, [aspecto.mx])

  const tomado = ocupadas.has(claveDeAvatar(configDeAspecto(aspecto)))
  const cambios = !mismoAspecto(aspecto, aspectoInicial)
  // Lo que lleva puesto y aún no ha ganado: se puede probar, pero «Listo» dice qué quitar.
  const sinGanar = bloqueadasDeAspecto(aspecto, desbloqueos)
  // Estrellas (20/10): lo que se lleva puesto, aún no es suyo y tiene precio se puede comprar ahí mismo.
  // 30/11: lo disponible cuenta lo ganado y lo gastado sin red (sin confirmar); nunca se gasta más.
  const confirmadas = estrellas?.monedero.confirmadas ?? desbloqueos?.estrellas?.saldo ?? 0
  const saldo = estrellas?.monedero.disponible ?? confirmadas
  const pendientesDeConfirmar = saldo - confirmadas
  const sinConfirmarClaves = new Set((estrellas?.vivas ?? []).flatMap((c) => c.claves ?? [c.clave]))
  // Cuando el servidor confirma (o devuelve) lo comprado sin red, el aviso «sin confirmar» ya no es verdad: se quita.
  const vivasAntes = useRef(sinConfirmarClaves.size)
  // 10/12: el aviso de la compra sin red no se borra al confirmarse (el jugador no llegaba a leer «Ya es tuya»): pasa a
  // la confirmación; si el servidor devolvió las estrellas, lo cuenta el otro aviso.
  const pendienteRef = useRef<{ texto: string; nombre: string } | null>(null)
  useEffect(() => {
    if (sinConfirmarClaves.size < vivasAntes.current) {
      const p = pendienteRef.current
      pendienteRef.current = null
      const devuelto = (estrellas?.devueltas?.length ?? 0) > 0
      // Solo se toca el aviso si era el de «sin confirmar»; cualquier otro (p. ej. «Ya es tuya») se queda.
      setAvisoCompra((m) => (!p || m !== p.texto ? m : devuelto ? null : t.comprada(p.nombre)))
    }
    vivasAntes.current = sinConfirmarClaves.size
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sinConfirmarClaves.size])
  const [verEstrellas, setVerEstrellas] = useState(false)
  // Lo que el servidor devolvió se enseña una vez: al cerrar la tienda deja de ser nuevo.
  const devueltas = estrellas?.devueltas ?? []
  const verDevueltas = estrellas?.verDevueltas
  useEffect(() => () => verDevueltas?.(), [verDevueltas])
  const hayEstrellas = Boolean(
    desbloqueos?.activos && Object.keys(desbloqueos.estrellas?.precios ?? {}).length > 0
  )
  // La barra de compra solo en las pestañas de piezas: en Conjuntos y Gestos no pinta nada y se comía ~85 px (el aviso de
  // «quita…» sigue ahí, en una línea, y la pieza probada sigue en el muñeco).
  const comprables = alComprar && (pestana === 'pj' || pestana === 'ropa' || pestana === 'obj') ? sinGanar.filter((k) => precioDe(desbloqueos, k) > 0) : []
  const [comprando, setComprando] = useState<string | null>(null)
  const [avisoCompra, setAvisoCompra] = useState<string | null>(null)
  const [compraOk, setCompraOk] = useState(false)
  // 27/11: el aviso de la compra («Ya es tuya…», «Para comprar necesitas cobertura») es de esa pieza: no se arrastra a
  // las otras pestañas ocupando su renglón.
  useEffect(() => setAvisoCompra(null), [pestana])
  /**
   * 4/11: cerrar se veía de golpe (la tienda desaparecía en seco). Ahora se funde (con reducir movimiento, al instante)
   * y luego se avisa. El Atrás de Android pasa por aquí también (antes lo llevaba GestorDePersonaje, sin salida).
   */
  const [saliendoTienda, setSaliendoTienda] = useState(false)
  // Quien desmonta es el final de la animación (onAnimationEnd); el temporizador, más largo, sólo por si no llega
  // (un temporizador igual a la animación la cortaba antes de acabar: ver la nota de animaciones medibles).
  const trasSalirRef = useRef<(() => void) | null>(null)
  const acabarSalida = () => {
    const f = trasSalirRef.current
    trasSalirRef.current = null
    f?.()
  }
  const salir = (despues: () => void) => {
    if (saliendoTienda) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return despues()
    trasSalirRef.current = despues
    setSaliendoTienda(true)
    window.setTimeout(acabarSalida, 700)
  }
  useAtrasCierra(!pleno && Boolean(alCancelar), () => salir(() => alCancelar?.()))
  const comprar = async (clave: string, _origen?: HTMLElement | null, conjunto?: Conjunto) => {
    if (!alComprar || comprando) return
    setComprando(clave)
    setAvisoCompra(null)
    setCompraOk(false)
    const coste = conjunto ? (packDe(desbloqueos, conjunto)?.precio ?? 0) : precioDe(desbloqueos, clave)
    const r = await alComprar(clave, conjunto)
    setComprando(null)
    if (r.ok) {
      const nombre = conjunto ? (idioma === 'gl' ? conjunto.gl : conjunto.es) : nombreDeClave(clave, idioma)
      const enLinea = typeof navigator === 'undefined' || navigator.onLine !== false
      if (r.detalle === 'pendiente' && !enLinea) {
        // Sin red de verdad: «sin confirmar» (con red, el servidor la confirma en un instante y no hace falta asustar).
        const texto = t.compradaSinConfirmar(nombre)
        pendienteRef.current = { texto, nombre }
        setAvisoCompra(texto)
      } else {
        setAvisoCompra(t.comprada(nombre, Math.max(0, saldo - coste)))
      }
      setCompraOk(true)
      // 10/12: la compra se nota sin bloquear nada: «−N ★» desde el saldo, rebote del saldo y el muñeco hace un gesto
      // corto (uno más del motor: no reinicia la pose ni el aspecto que se está viendo). Todo apagado con reducir movimiento.
      celebrarCompra(raizRef.current, coste)
      rebotar(raizRef.current?.querySelector<HTMLElement>('.saga-tienda-estrellas') ?? null)
      if (!sinMovimiento()) escenaRef.current?.gesto('ge__happy_hand_gesture')
    } else if (r.detalle === 'sin_red') {
      setAvisoCompra(t.compraSinRed)
    } else if (r.detalle === 'transitorio') {
      setAvisoCompra(t.compraReintentar)
    } else if (r.detalle === 'faltan_estrellas') {
      setAvisoCompra(t.faltan(Math.max(1, precioDe(desbloqueos, clave) - saldo)))
    } else {
      setAvisoCompra(t.compraNoDisponible)
    }
  }
  const cambiar = useCallback(
    (cambio: Partial<Aspecto>) => setAspecto((a) => ({ ...a, ...cambio })),
    []
  )

  const nombreColor = (c: ColorDeRopa) => (idioma === 'gl' ? c.gl : c.es)
  const nombreEstilo = (e: EstiloDeRopa) => (idioma === 'gl' ? e.gl : e.es)
  /**
   * Lo que se quitará al ponerlo por ocupar la misma mano desde otro hueco (la gaita y el bordón, por ejemplo).
   * Nada se bloquea: elegir un objeto para una mano ocupada SUSTITUYE al anterior (ver `conComplemento`).
   */
  const queSustituye = (c: Complemento): string => {
    if (aspecto.items[COMPLEMENTOS[c].hueco] === c) return ''
    const otros = sustituidosPor(c, aspecto.items).filter(
      (o) => COMPLEMENTOS[o].hueco !== COMPLEMENTOS[c].hueco
    )
    if (!otros.length) return ''
    return `${t.sustituye} ${otros.map((o) => (idioma === 'gl' ? COMPLEMENTOS[o].gl : COMPLEMENTOS[o].es)).join(idioma === 'gl' ? ' e ' : ' y ')}`
  }

  /** Las tarjetas de un hueco (complementos; en «Ropa», el calzado). */
  const huecoDeTarjetas = (h: (typeof HUECOS)[number]) =>
    h.items.every((c) => EN_REVISION.has(c)) ? null : (
      <div key={h.clave} className="saga-tienda-hueco" data-hueco={h.clave}>
        <div className="saga-tienda-tarjetas">
          {h.items
            .filter((c) => !EN_REVISION.has(c) && complementoValePara(aspecto.mx, c))
            .map((c) => {
              const puesto = aspecto.items[h.clave] === c
              const motivo = queSustituye(c)
              const bloqueada = estaBloqueada(desbloqueos, claveItem(c))
              const precio = bloqueada ? precioDe(desbloqueos, claveItem(c)) : 0
              // 30/11: de dónde sale (tienda, ruta, grupo o secreto). Lo secreto no se enseña hasta tenerlo.
              const procedencia = procedenciaDe(desbloqueos, claveItem(c))
              const oculto = procedencia === 'secreto' && bloqueada
              return (
                <button
                  key={c}
                  type="button"
                  data-complemento={COMPLEMENTOS[c].id}
                  data-categoria={COMPLEMENTOS[c].categoria}
                  data-procedencia={procedencia}
                  aria-pressed={puesto}
                  className={`saga-tienda-tarjeta${puesto ? ' saga-tienda-tarjeta-puesta' : ''}${estaBloqueada(desbloqueos, claveItem(c)) ? ' saga-tienda-tarjeta-bloqueada-dv' : ''}`}
                  onClick={() => {
                    setAspecto((a) => ({
                      ...a,
                      items: puesto ? sinComplemento(a.items, c) : conComplemento(a.items, c),
                    }))
                    // 10/12: al quitarlo, una frase breve (reutiliza el renglón de avisos de la tienda).
                    if (puesto) setAvisoCompra(t.quitado(idioma === 'gl' ? COMPLEMENTOS[c].gl : COMPLEMENTOS[c].es))
                  }}
                >
                  {miniaturas[c] && !oculto ? (
                    <img src={miniaturas[c]} alt="" draggable={false} />
                  ) : (
                    <span className="saga-tienda-sin-foto" aria-hidden="true">
                      {/* 10/12: sin 3D (o mientras llega el retrato) la inicial, y no un cuadro vacío que parece roto. */}
                      {oculto ? '?' : (idioma === 'gl' ? COMPLEMENTOS[c].gl : COMPLEMENTOS[c].es).charAt(0)}
                    </span>
                  )}
                  <span className="saga-tienda-tarjeta-nombre">
                    {oculto ? t.secreto : idioma === 'gl' ? COMPLEMENTOS[c].gl : COMPLEMENTOS[c].es}
                  </span>
                  {desbloqueos?.activos ? (
                    <span className="saga-tienda-procedencia">
                      {bloqueada ? t.procedencias[procedencia] : comoLaTienes(desbloqueos, claveItem(c), idioma)}
                    </span>
                  ) : null}
                  {puesto ? <span className="saga-tienda-puesto">{t.puestoQuitar}</span> : null}
                  {precio > 0 ? <span className="saga-tienda-precio">★ {precio}</span> : null}
                  {motivo ? <span className="saga-tienda-motivo">{motivo}</span> : null}
                  <Marca d={desbloqueos} clave={claveItem(c)} t={t} />
                  {oculto ? (
                    <span className="saga-tienda-info-bloqueo saga-tienda-info-bloqueo-compacta">
                      <span>{t.secretoPista}</span>
                    </span>
                  ) : (
                    <InfoBloqueo d={desbloqueos} clave={claveItem(c)} t={t} compacta />
                  )}
                </button>
              )
            })}
        </div>
      </div>
    )

  const huecosVisibles = HUECOS.filter((h) => !h.items.every((c) => EN_REVISION.has(c)))
  const pildoras: { id: string; texto: string }[] =
    pestana === 'pj'
      ? [
          { id: 'pj', texto: t.personaje },
          { id: 'pelo', texto: t.pelo },
        ]
      : pestana === 'ropa'
        ? [
            { id: 'top', texto: t.camiseta },
            { id: 'pants', texto: t.pantalon },
            { id: 'shoes', texto: t.colorCalzado },
          ]
        : pestana === 'obj'
          ? huecosVisibles.map((h) => ({
              id: h.clave,
              texto: h.clave === 'manoD' ? t.chipManos : idioma === 'gl' ? h.gl : h.es,
            }))
          : []

  const cuerpo = (() => {
    if (pestana === 'pj')
      return sub === 'pelo' ? (
        <>
          <h2>
            {t.pelo} <b>{nombreColor(COLORES_DE_PELO[aspecto.hair])}</b>
          </h2>
          <FilaDeColores activo={aspecto.hair}>
            {ORDEN_DE_COLORES_DE_PELO.map((i) => [COLORES_DE_PELO[i], i] as const).map(([c, i]) => (
              <button
                key={`h${i}`}
                type="button"
                className={`saga-tienda-color${i === aspecto.hair ? ' saga-tienda-color-activo' : ''}${estaBloqueada(desbloqueos, claveHair(i)) ? ' saga-tienda-color-bloqueado' : ''}`}
                aria-label={
                  estaBloqueada(desbloqueos, claveHair(i))
                    ? `${nombreColor(c)} (${t.bloqueado})`
                    : nombreColor(c)
                }
                aria-pressed={i === aspecto.hair}
                onClick={() => cambiar({ hair: i })}
              >
                <Muestra color={c} />
                <Marca d={desbloqueos} clave={claveHair(i)} t={t} conPrecio />
              </button>
            ))}
          </FilaDeColores>
          <InfoBloqueo d={desbloqueos} clave={claveHair(aspecto.hair)} t={t} />
        </>
      ) : (
        <>
          {/* 5/11: sólo el nombre; «Personaje» ya lo dice la pestaña (salía «Personaje Pelayo»). */}
          <h2>
            <b>{MX_NOMBRES[aspecto.mx]}</b>
          </h2>
          <FilaDeColores activo={aspecto.mx} role="radiogroup" ariaLabel={t.personaje}>
            {MX_IDS.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={id === aspecto.mx}
                aria-label={MX_NOMBRES[id]}
                className="saga-tienda-boton-cara"
                onClick={() => cambiar({ mx: id })}
              >
                <Cara
                  id={id}
                  activo={id === aspecto.mx}
                  enUso={enUso[id] ?? 0}
                  textoEnUso={t.enUso(enUso[id] ?? 0)}
                />
                <span className="saga-tienda-nombre-cara">{MX_NOMBRES[id]}</span>
                {(enUso[id] ?? 0) > 0 ? (
                  <span className="saga-tienda-solo-lector">{t.enUso(enUso[id] ?? 0)}</span>
                ) : null}
              </button>
            ))}
          </FilaDeColores>
          {Object.values(enUso).some((n) => n > 0) ? (
            <p className="saga-tienda-ayuda-linea saga-tienda-leyenda-en-uso">
              {t.enUsoAyuda}
            </p>
          ) : null}
        </>
      )
    if (pestana === 'ropa')
      return (
        <>
          {sub === 'top' ? (
            <>
            {/* 30/11: estilos (rayas, cuadros, lluvia) con el color puesto; sólo los que aguantan en este personaje. */}
            <h2>
              {t.estilo} <b>{nombreEstilo(ESTILOS_DE_ROPA[aspecto.est ?? 0])}</b>
            </h2>
            <FilaDeColores activo={aspecto.est ?? 0}>
              {ESTILOS_DE_ROPA.map((e, i) => [e, i] as const)
                .filter(([, i]) => estiloValePara(aspecto.mx, i))
                .map(([e, i]) => {
                  const clave = claveEstilo(i)
                  const puesto = (aspecto.est ?? 0) === i
                  const bloqueada = i > 0 && estaBloqueada(desbloqueos, clave)
                  const precio = bloqueada ? precioDe(desbloqueos, clave) : 0
                  const guardado = (aspectoInicial.est ?? 0) === i
                  return (
                    <button
                      key={`e${i}`}
                      type="button"
                      data-estilo={e.patron}
                      className={`saga-tienda-estilo${puesto ? ' saga-tienda-estilo-activo' : ''}${bloqueada ? ' saga-tienda-color-bloqueado' : ''}`}
                      aria-label={bloqueada ? `${nombreEstilo(e)} (${t.bloqueado})` : nombreEstilo(e)}
                      aria-pressed={puesto}
                      onClick={() => cambiar({ est: i })}
                    >
                      <MuestraEstilo estilo={e} color={COLORES_DE_ROPA[aspecto.top].tint} />
                      <span className="saga-tienda-estilo-nombre">{nombreEstilo(e)}</span>
                      <small>
                        {puesto && guardado
                          ? t.puesta
                          : puesto
                            ? t.probando
                            : precio > 0
                              ? `★ ${precio}`
                              : bloqueada
                                ? <IconoCandado size={13} />
                                : '\u00a0'}
                      </small>
                      {i > 0 && !bloqueada ? <Marca d={desbloqueos} clave={clave} t={t} /> : null}
                    </button>
                  )
                })}
            </FilaDeColores>
            {(aspecto.est ?? 0) > 0 ? <InfoBloqueo d={desbloqueos} clave={claveEstilo(aspecto.est ?? 0)} t={t} /> : null}
            <h2>
              {t.colorCamiseta} <b>{nombreColor(COLORES_DE_ROPA[aspecto.top])}</b>
            </h2>
            <FilaDeColores activo={aspecto.top}>
              {ORDEN_DE_COLORES_DE_ROPA.map((i) => [COLORES_DE_ROPA[i], i] as const).map(([c, i]) => (
                <button
                  key={`t${i}`}
                  type="button"
                  className={`saga-tienda-color${i === aspecto.top ? ' saga-tienda-color-activo' : ''}${estaBloqueada(desbloqueos, claveRopa(i)) ? ' saga-tienda-color-bloqueado' : ''}`}
                  aria-label={
                    estaBloqueada(desbloqueos, claveRopa(i))
                      ? `${nombreColor(c)} (${t.bloqueado})`
                      : nombreColor(c)
                  }
                  aria-pressed={i === aspecto.top}
                  onClick={() => cambiar({ top: i })}
                >
                  <Muestra color={c} />
                  <Marca d={desbloqueos} clave={claveRopa(i)} t={t} conPrecio />
                </button>
              ))}
            </FilaDeColores>
            <InfoBloqueo d={desbloqueos} clave={claveRopa(aspecto.top)} t={t} />
            </>
          ) : null}
          {sub === 'pants' ? (
            <>
            <h2>
              {t.colorPantalon} <b>{nombreColor(COLORES_DE_ROPA[aspecto.pants])}</b>
            </h2>
            <FilaDeColores activo={aspecto.pants}>
              {ORDEN_DE_COLORES_DE_ROPA.map((i) => [COLORES_DE_ROPA[i], i] as const).map(([c, i]) => (
                <button
                  key={`p${i}`}
                  type="button"
                  className={`saga-tienda-color${i === aspecto.pants ? ' saga-tienda-color-activo' : ''}${estaBloqueada(desbloqueos, claveRopa(i)) ? ' saga-tienda-color-bloqueado' : ''}`}
                  aria-label={
                    estaBloqueada(desbloqueos, claveRopa(i))
                      ? `${nombreColor(c)} (${t.bloqueado})`
                      : nombreColor(c)
                  }
                  aria-pressed={i === aspecto.pants}
                  onClick={() => cambiar({ pants: i })}
                >
                  <Muestra color={c} />
                  <Marca d={desbloqueos} clave={claveRopa(i)} t={t} conPrecio />
                </button>
              ))}
            </FilaDeColores>
            <InfoBloqueo d={desbloqueos} clave={claveRopa(aspecto.pants)} t={t} />
            </>
          ) : null}
          {sub === 'shoes' ? (
            <>
            {/* Orden de «Ropa»: parte de arriba, parte de abajo, calzado. El calzado es el del propio modelo, teñido
                (19/10: los zapatos hechos por código quedaban hinchados y no se ajustaban). El pelo va en «Personaje». */}
            <h2>
              {t.colorCalzado} <b>{nombreColor(COLORES_DE_CALZADO[aspecto.shoes])}</b>
            </h2>
            <FilaDeColores activo={aspecto.shoes}>
              {COLORES_DE_CALZADO.map((c, i) => (
                <button
                  key={`z${i}`}
                  type="button"
                  className={`saga-tienda-color${i === aspecto.shoes ? ' saga-tienda-color-activo' : ''}${i > 0 && estaBloqueada(desbloqueos, claveCalzado(i)) ? ' saga-tienda-color-bloqueado' : ''}`}
                  aria-label={
                    i > 0 && estaBloqueada(desbloqueos, claveCalzado(i))
                      ? `${nombreColor(c)} (${t.bloqueado})`
                      : nombreColor(c)
                  }
                  aria-pressed={i === aspecto.shoes}
                  onClick={() => cambiar({ shoes: i })}
                >
                  <Muestra color={c} />
                  {i > 0 ? <Marca d={desbloqueos} clave={claveCalzado(i)} t={t} conPrecio /> : null}
                </button>
              ))}
            </FilaDeColores>
            {aspecto.shoes > 0 ? (
              <InfoBloqueo d={desbloqueos} clave={claveCalzado(aspecto.shoes)} t={t} />
            ) : null}
            {/* 30/11: calzado en dos tonos: la suela con su propio color (0 = como el resto del zapato). */}
            <h2>
              {t.suela} <b>{(aspecto.sole ?? 0) > 0 ? nombreColor(COLORES_DE_CALZADO[aspecto.sole ?? 0]) : t.suelaIgual}</b>
            </h2>
            <FilaDeColores activo={aspecto.sole ?? 0}>
              {COLORES_DE_CALZADO.map((c, i) => (
                <button
                  key={`s${i}`}
                  type="button"
                  data-suela={i}
                  className={`saga-tienda-color${i === (aspecto.sole ?? 0) ? ' saga-tienda-color-activo' : ''}${i > 0 && estaBloqueada(desbloqueos, claveCalzado(i)) ? ' saga-tienda-color-bloqueado' : ''}`}
                  aria-label={i === 0 ? t.suelaIgual : nombreColor(c)}
                  aria-pressed={i === (aspecto.sole ?? 0)}
                  onClick={() => cambiar({ sole: i })}
                >
                  {i === 0 ? (
                    <span className="saga-tienda-muestra-color saga-tienda-muestra-igual" aria-hidden="true">
                      =
                    </span>
                  ) : (
                    <Muestra color={c} />
                  )}
                  {i > 0 ? <Marca d={desbloqueos} clave={claveCalzado(i)} t={t} conPrecio /> : null}
                </button>
              ))}
            </FilaDeColores>
            </>
          ) : null}
        </>
      )
    if (pestana === 'con')
      return (
        <>
          <h2 className="saga-tienda-solo-lector">{t.conjuntos}</h2>
          <p className="saga-tienda-ayuda-linea">{t.conjuntosAyuda}</p>
          {/* 16/10: tarjetas con lo que lleva cada conjunto (colores y objetos), y el puesto marcado. */}
          <div className="saga-tienda-conjuntos">
            {CONJUNTOS.map((c) => {
              const puesto = mismoAspecto(aplicarConjunto(aspecto, c), aspecto)
              const falta = faltaDeConjunto(aspecto, c, desbloqueos)
              const pack = packDe(desbloqueos, c)
              return (
                <button
                  key={c.es}
                  type="button"
                  aria-pressed={puesto}
                  className={`saga-tienda-conjunto${puesto ? ' saga-tienda-conjunto-puesto' : ''}`}
                  onClick={() => setAspecto((a) => aplicarConjunto(a, c))}
                >
                  <span className="saga-tienda-conjunto-nombre">
                    {idioma === 'gl' ? c.gl : c.es}
                  </span>
                  <span className="saga-tienda-conjunto-piezas" aria-hidden="true">
                    <span className="saga-tienda-conjunto-color">
                      <Muestra color={COLORES_DE_ROPA[c.top]} />
                    </span>
                    <span className="saga-tienda-conjunto-color">
                      <Muestra color={COLORES_DE_ROPA[c.pants]} />
                    </span>
                    {c.items.slice(0, 3).map((it) =>
                      miniaturas[it] ? (
                        <img key={it} src={miniaturas[it]} alt="" draggable={false} />
                      ) : (
                        <span key={it} className="saga-tienda-conjunto-sin">
                          {(idioma === 'gl' ? COMPLEMENTOS[it].gl : COMPLEMENTOS[it].es).slice(
                            0,
                            1
                          )}
                        </span>
                      )
                    )}
                  </span>
                  {pack && pack.precio > 0 ? (
                    // 30/11: pack: lo que falta del conjunto, junto y con descuento.
                    <span className="saga-tienda-conjunto-coste saga-tienda-conjunto-pack">
                      {t.pack(pack.precio, pack.sinDescuento)}
                    </span>
                  ) : falta ? (
                    <span
                      className={`saga-tienda-conjunto-coste${falta.piezas === 0 ? ' saga-tienda-conjunto-coste-ok' : ''}`}
                    >
                      {falta.piezas === 0
                        ? t.conjuntoCompleto
                        : t.conjuntoFalta(falta.estrellas, falta.sinPrecio)}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        </>
      )
    if (pestana === 'obj')
      return (
        <>
          {desbloqueos?.activos ? (
            // 30/11: de dónde sale cada complemento (la marca de color de cada carta).
            <p className="saga-tienda-leyenda" aria-label={t.procedencia}>
              {(['tienda', 'ruta', 'grupo', 'secreto'] as const).map((p) => (
                <span key={p} data-procedencia={p}>
                  {t.procedencias[p]}
                </span>
              ))}
            </p>
          ) : null}
          {huecosVisibles.filter((h) => h.clave === sub).map(huecoDeTarjetas)}
        </>
      )
    return (
      <>
        <h2 className="saga-tienda-solo-lector">{t.gestos}</h2>
        <p className="saga-tienda-ayuda-linea">{t.gestosAyuda}</p>
        {/* 16/10: tarjetas con el mismo icono que el menú de gestos del mapa; la que suena, marcada. */}
        <div className="saga-tienda-gestos">
          {GESTOS.map((g) => (
            <button
              key={g.clip}
              type="button"
              aria-pressed={gestoSonando === g.clip}
              className={`saga-tienda-gesto${gestoSonando === g.clip ? ' saga-tienda-gesto-sonando' : ''}${estaBloqueada(desbloqueos, claveGesto(g.clip)) ? ' saga-tienda-ficha-bloqueada' : ''}`}
              title={pistaDe(desbloqueos, claveGesto(g.clip), idioma) || undefined}
              onClick={() => {
                escenaRef.current?.gesto(g.clip)
                setGestoSonando(g.clip)
                window.clearTimeout(relojGestoRef.current)
                relojGestoRef.current = window.setTimeout(() => setGestoSonando(null), MARCA_MS)
              }}
            >
              <span className="saga-tienda-gesto-icono" aria-hidden="true">
                <IconoDeGesto clip={g.clip} />
              </span>
              <span>{idioma === 'gl' ? g.gl : g.es}</span>
              <Marca d={desbloqueos} clave={claveGesto(g.clip)} t={t} />
            </button>
          ))}
        </div>
      </>
    )
  })()

  // 30/11: «Tus estrellas»: confirmadas y sin confirmar, el camino de premios y cómo se ganan.
  const camino = caminoDePremios(desbloqueos, estrellas?.monedero.ganadasEnTotal ?? desbloqueos?.estrellas?.ganadas ?? 0)
  const proximo = siguientePremio(camino)
  const nombreDePaso = (claves: string[]) =>
    claves.length ? nombreDeClave(claves[0], idioma) + (claves.length > 1 ? ` +${claves.length - 1}` : '') : ''
  const panelDeEstrellas = (
    <div className="saga-tienda-estrellas-panel" role="region" aria-label={t.tusEstrellas}>
      <div className="saga-tienda-estrellas-saldo">
        <b>{t.tusEstrellas}</b>
        <span className="saga-tienda-estrellas-grande">
          <i aria-hidden="true">★</i> {saldo}
        </span>
        <span className="saga-tienda-estrellas-desglose">
          <span>{t.confirmadas(confirmadas)}</span>
          {pendientesDeConfirmar !== 0 ? (
            <small>
              {t.sinConfirmar(pendientesDeConfirmar)} · {t.seConfirmanConRed}
            </small>
          ) : null}
        </span>
      </div>
      {camino.length ? (
        <>
          <h3>{t.camino}</h3>
          <ol className="saga-tienda-camino">
            {camino.map((p) => (
              <li
                key={p.n}
                data-estado={p.confirmado ? 'tuyo' : p.alcanzado ? 'sin-confirmar' : proximo === p ? 'proximo' : 'lejos'}
              >
                <span className="saga-tienda-camino-punto">{p.n}</span>
                <span className="saga-tienda-camino-premio">{nombreDePaso(p.claves)}</span>
              </li>
            ))}
          </ol>
          <p className="saga-tienda-camino-siguiente">
            {proximo
              ? t.caminoSiguiente(
                  nombreDePaso(proximo.claves),
                  proximo.n - (estrellas?.monedero.ganadasEnTotal ?? desbloqueos?.estrellas?.ganadas ?? 0)
                )
              : t.caminoCompleto}
            <small>{t.caminoAyuda}</small>
          </p>
        </>
      ) : null}
      <h3>{t.comoSeGanan}</h3>
      <ul className="saga-tienda-como">
        <li>
          <span>{t.ganaNodo}</span>
          <small>{t.tambienSinRed}</small>
          <b>+{desbloqueos?.estrellas?.por_nodo ?? 1}</b>
        </li>
        <li>
          <span>{t.ganaGrupo}</span>
          <small>{t.muyPronto}</small>
          <b>—</b>
        </li>
        <li>
          <span>{t.ganaRegalo}</span>
          <small>{t.cuandoToque}</small>
          <b>+</b>
        </li>
      </ul>
      <h3>{t.marcasTitulo}</h3>
      <ul className="saga-tienda-marcas">
        <li>
          <span className="saga-tienda-marcas-signo">
            <IconoCandado size={15} />
          </span>
          <span>{t.marcaBloqueada}</span>
        </li>
        <li>
          <span className="saga-tienda-marcas-signo">★ 3</span>
          <span>{t.marcaPrecio}</span>
        </li>
        <li>
          <span className="saga-tienda-marcas-signo">
            <IconoReloj size={15} />
          </span>
          <span>{t.marcaPendiente}</span>
        </li>
        <li>
          <span className="saga-tienda-marcas-signo">{t.equipado}</span>
          <span>{t.marcaPuesto}</span>
        </li>
        <li>
          <span className="saga-tienda-marcas-signo">{t.nuevo}</span>
          <span>{t.marcaNuevo}</span>
        </li>
      </ul>
      <p className="saga-tienda-aviso-sin-red">{t.avisoSinRed}</p>
    </div>
  )
  // La compra de una sola pieza va en el botón grande (como en la propuesta); con varias, la lista de siempre.
  // En «Conjuntos», el conjunto puesto que es un pack se compra entero, con descuento, desde el mismo botón.
  const conjuntoPuesto =
    alComprar && pestana === 'con' ? CONJUNTOS.find((c) => mismoAspecto(aplicarConjunto(aspecto, c), aspecto)) : undefined
  const packPuesto = conjuntoPuesto ? packDe(desbloqueos, conjuntoPuesto) : null
  const unaCompra =
    packPuesto && packPuesto.precio > 0 && conjuntoPuesto
      ? `pack:${conjuntoPuesto.pack}`
      : comprables.length === 1 && sinGanar.length === 1
        ? comprables[0]
        : null
  const precioDeUna = packPuesto && unaCompra?.startsWith('pack:') ? packPuesto.precio : unaCompra ? precioDe(desbloqueos, unaCompra) : 0
  const nombreDeUna = (k: string) =>
    k.startsWith('pack:') && conjuntoPuesto ? (idioma === 'gl' ? conjuntoPuesto.gl : conjuntoPuesto.es) : nombreDeClave(k, idioma)

  return createPortal(
    <SinConfirmar.Provider value={sinConfirmarClaves}>
    <div
      ref={raizRef}
      className={`saga-tienda saga-tienda-vitrina${pleno ? ' saga-tienda-pleno' : ''}${hayEstrellas && !pleno ? ' saga-tienda-con-estrellas' : ''}${saliendoTienda ? ' saga-tienda-sale' : ''}${verEstrellas ? ' saga-tienda-viendo-estrellas' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={pleno ? t.tituloPrimera : t.titulo}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === 'saga-tienda-sale') acabarSalida()
      }}
    >
      <div className="saga-tienda-escenario" ref={escenarioRef} data-estado={estado} data-visto={visto ? '' : undefined}>
        {/* 21/11: se queda montado (transparente) al estar listo: así se funde mientras entra el personaje, en vez de
            borrarse en seco; y vuelve con fundido al cambiar de personaje. */}
        {estado === 'cargando' || estado === 'listo' ? (
          <div
            className="saga-tienda-velo"
            role="status"
            data-fuera={estado === 'listo' ? '' : undefined}
            aria-hidden={estado === 'listo' || undefined}
          >
            <div className="saga-tienda-barra" aria-hidden="true">
              <div style={{ width: `${Math.round(progreso * 100)}%` }} />
            </div>
            <span>{t.cargando}</span>
          </div>
        ) : null}
        {estado === 'listo' && calentando ? (
          <div className="saga-tienda-precarga" role="status">
            {t.precarga} {calentando.hechos}/{calentando.total}
          </div>
        ) : null}
        {estado === 'error' || estado === 'sinwebgl' ? <FiguraPlana aspecto={aspecto} /> : null}
        {estado === 'error' ? (
          <div className="saga-tienda-velo saga-tienda-velo-plano" role="alert">
            <span>{t.sinModelo}</span>
            <button
              type="button"
              className="saga-tienda-ficha"
              onClick={() => setIntento((n) => n + 1)}
            >
              {t.reintentar}
            </button>
          </div>
        ) : null}
        {estado === 'sinwebgl' ? (
          <div className="saga-tienda-velo saga-tienda-velo-plano" role="status">
            <span>{t.sinTresD}</span>
          </div>
        ) : null}
      </div>
      {/* Arriba y centrado: el saldo de estrellas (o, la primera vez, qué se está eligiendo). */}
      <div className="saga-tienda-arriba">
        {pleno ? (
          <div className="saga-tienda-cabecera">
            <b>{t.tituloPrimera}</b>
            {pestana === 'pj' ? <span>{t.ayudaPrimera}</span> : null}
          </div>
        ) : hayEstrellas ? (
          <>
            {/* 30/11: toca el saldo para ver «Tus estrellas» (confirmadas, sin confirmar y el camino de premios). */}
            <button
              type="button"
              className="saga-tienda-estrellas"
              aria-pressed={verEstrellas}
              aria-label={`${t.estrellas(saldo)} · ${t.verEstrellas}`}
              onClick={() => setVerEstrellas((v) => !v)}
            >
              <i aria-hidden="true">★</i> {t.estrellas(saldo)}
              <span className="saga-tienda-estrellas-mas" aria-hidden="true">
                ›
              </span>
            </button>
            {/* 2/11: cómo van las estrellas, a la vista y fijo (antes sólo en un `title` que el dedo no ve). */}
            {ayuda ? (
              <button
                type="button"
                className="saga-tienda-estrellas-ayuda saga-tienda-ayuda-primera saga-toque"
                onClick={cerrarAyuda}
              >
                {t.ayudaPestanas}
              </button>
            ) : (
              <span className="saga-tienda-estrellas-ayuda">
                {pendientesDeConfirmar !== 0
                  ? `${t.confirmadas(confirmadas)} · ${t.sinConfirmar(pendientesDeConfirmar)}`
                  : saldo === 0
                    ? t.sinEstrellas
                    : t.estrellasFija}
              </span>
            )}
          </>
        ) : ayuda ? (
          <button
                type="button"
                className="saga-tienda-estrellas-ayuda saga-tienda-ayuda-primera saga-toque"
                onClick={cerrarAyuda}
              >
                {t.ayudaPestanas}
              </button>
        ) : null}
      </div>
      {!pleno && alCancelar ? (
        <button type="button" className="saga-tienda-cerrar" aria-label={t.cerrar} onClick={() => salir(alCancelar)}>
          ×
        </button>
      ) : null}
      {/* Las categorías, en burbujas a la izquierda; la activa lleva su nombre al lado. */}
      <nav className={`saga-tienda-pestanas${ayuda ? ' saga-tienda-pestanas-ayuda' : ''}`} aria-label={t.titulo}>
        {PESTANAS.map((p) => {
          const activa = p.id === pestana
          return (
            <button
              key={p.id}
              type="button"
              className={`saga-tienda-pestana${activa ? ' saga-tienda-pestana-activa' : ''}`}
              aria-pressed={activa}
              aria-label={t.pestanas[p.id]}
              onClick={() => {
                setPestana(p.id)
                if (ayuda) cerrarAyuda()
              }}
            >
              <span aria-hidden="true">
                <p.Icono size={24} />
              </span>
              {activa || ayuda ? <em aria-hidden="true">{t.pestanas[p.id]}</em> : null}
            </button>
          )
        })}
      </nav>
      {/* Abajo: avisos, subcategorías en píldoras, el carrusel de cartas y «Listo». Su alto deja el hueco del muñeco. */}
      <div
        className="saga-tienda-hoja"
        ref={hojaRef}
        onClickCapture={(ev) => {
          const b = (ev.target as HTMLElement).closest?.<HTMLElement>('.saga-tienda-cuerpo button:not(:disabled), .saga-tienda-atajos button')
          if (b) rebotar(b)
        }}
      >
        {devueltas.length ? (
          <div className="saga-tienda-aviso" role="alert">
            {t.devueltas(
              devueltas.map((x) => nombreDeClave(x.compra.clave, idioma)).join(', '),
              devueltas.reduce((s, x) => s + x.compra.precio, 0)
            )}
          </div>
        ) : null}
        {verEstrellas ? panelDeEstrellas : null}
        {verEstrellas ? null : unaCompra ? null : comprables.length ? (
          <div className="saga-tienda-compra">
            <b>{t.llevasConPrecio}</b>
            {comprables.map((k) => {
              const precio = precioDe(desbloqueos, k)
              const falta = precio - saldo
              return (
                <div key={k} className="saga-tienda-compra-fila">
                  <span>
                    {nombreDeClave(k, idioma)}
                    {falta > 0 ? <small>{t.faltan(falta)}</small> : null}
                  </span>
                  <button
                    type="button"
                    disabled={Boolean(comprando) || falta > 0}
                    onClick={(ev) => void comprar(k, ev.currentTarget)}
                  >
                    {comprando === k ? t.comprando : `${t.comprar} · ★ ${precio}`}
                  </button>
                </div>
              )
            })}
          </div>
        ) : null}
        {avisoCompra ? (
          <div
            className={`saga-tienda-aviso saga-tienda-aviso-suave${compraOk ? ' saga-tienda-aviso-ok' : ''}`}
            role="status"
          >
            {compraOk ? <IconoCheck size={15} /> : null}
            <span>{avisoCompra}</span>
          </div>
        ) : null}
        {verEstrellas ? null : sinGanar.length && !unaCompra ? (
          <div className="saga-tienda-aviso" role="alert">
            {t.quitaParaGuardar(sinGanar.map((k) => nombreDeClave(k, idioma)).join(', '))}
          </div>
        ) : unaCompra ? null : tomado ? (
          <div className="saga-tienda-aviso" role="alert">
            {t.ocupado}
          </div>
        ) : mensaje ? (
          <div className="saga-tienda-aviso" role="alert">
            {mensaje}
          </div>
        ) : sinCobertura ? (
          <div className="saga-tienda-aviso saga-tienda-aviso-suave">{t.sinCobertura}</div>
        ) : null}
        {pildoras.length && !verEstrellas ? (
          // Grupo de botones con aria-pressed, no «tablist»: una lista de pestañas sin `tab` dentro no se anuncia.
          <div className="saga-tienda-atajos" role="group" aria-label={t.pestanas[pestana]}>
            {pildoras.map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={x.id === sub}
                onClick={() => setSubs((v) => ({ ...v, [pestana]: x.id }))}
              >
                {x.texto}
              </button>
            ))}
          </div>
        ) : null}
        {verEstrellas ? null : (
          <div className="saga-tienda-cuerpo saga-tienda-cambia" key={pestana}>
            {cuerpo}
          </div>
        )}
        {verEstrellas ? (
          <button type="button" className="saga-tienda-listo" onClick={() => setVerEstrellas(false)}>
            {t.verTienda}
          </button>
        ) : unaCompra ? (
          <button
            type="button"
            className="saga-tienda-listo saga-tienda-listo-compra"
            disabled={Boolean(comprando) || precioDeUna > saldo}
            onClick={(ev) =>
              void comprar(unaCompra, ev.currentTarget, unaCompra.startsWith('pack:') ? conjuntoPuesto : undefined)
            }
          >
            {comprando ? (
              t.comprando
            ) : precioDeUna > saldo ? (
              t.faltan(precioDeUna - saldo)
            ) : (
              <>
                <span>{t.comprarPor(precioDeUna)}</span>
                <small>{t.quedaran(nombreDeUna(unaCompra), saldo - precioDeUna)}</small>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            className="saga-tienda-listo"
            disabled={guardando || tomado || sinGanar.length > 0}
            onClick={() => alConfirmar(aspecto)}
          >
            {guardando ? t.guardando : !pleno && cambios ? t.guardar : t.listo}
          </button>
        )}
      </div>
    </div>
    </SinConfirmar.Provider>,
    document.body
  )
}

// El menú de gestos comparte estilos con la tienda: un solo paquete (y una sola hoja de estilo) para los dos.
export { MenuDeGestos } from './MenuDeGestos'

export default TiendaDeRopa
