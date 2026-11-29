import { ahorroActivo } from '../../components/conmutadoresMapa'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { getLocale } from '../../../i18n'
import { claveDeAvatar } from '../../avatares/avatarConfig'
import {
  aplicarConjunto,
  COLORES_DE_PELO,
  COLORES_DE_CALZADO,
  COLORES_DE_ROPA,
  ORDEN_DE_COLORES_DE_ROPA,
  EN_REVISION,
  COMPLEMENTOS,
  conComplemento,
  configDeAspecto,
  CONJUNTOS,
  DE_ESPALDAS,
  DE_FRENTE,
  GESTOS,
  HUECOS,
  MX_IDS,
  MX_NOMBRES,
  mismoAspecto,
  sinComplemento,
  sustituidosPor,
  type Aspecto,
  type ColorDeRopa,
  type Complemento,
  type Hueco,
  type MxId,
} from './catalogo'
import { useCubreElMapa } from '../../hooks/useCubreElMapa'
import { useAtrasCierra } from '../../hooks/useAtrasCierra'
import { useAreaVisible } from './areaVisible'
import { MARCA_MS, PRESENTACION_DE_GESTOS } from './MenuDeGestos'
import { urlDeCara } from './rutas'
import {
  bloqueadasDeAspecto,
  claveGesto,
  claveCalzado,
  claveHair,
  claveItem,
  claveRopa,
  estaBloqueada,
  faltaDeConjunto,
  nombreDeClave,
  pistaDe,
  precioDe,
  progresoDe,
  type Desbloqueos,
  type ResultadoDeCompra,
} from './desbloqueosTienda'
import { idiomaDeTienda, TEXTOS_TIENDA, type IdiomaTienda } from './textosTienda'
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
const PESTANAS: { id: Pestana; icono: string }[] = [
  { id: 'pj', icono: '🙂' },
  { id: 'ropa', icono: '👕' },
  { id: 'obj', icono: '🎒' },
  { id: 'con', icono: '✨' },
  { id: 'ges', icono: '👋' },
]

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

/** Compra: ráfaga de ~10 estrellas desde el botón (0,7 s, un solo uso). Cada ★ se quita del DOM al acabar. */
function rafagaDeEstrellas(origen: HTMLElement | null, raiz: HTMLElement | null) {
  if (!origen || !raiz || sinMovimiento() || typeof origen.animate !== 'function') return
  const o = origen.getBoundingClientRect()
  const b = raiz.getBoundingClientRect()
  const x0 = o.left + o.width / 2 - b.left
  const y0 = o.top + o.height / 2 - b.top
  const N = 10
  for (let i = 0; i < N; i++) {
    const ang = (-Math.PI * (0.1 + (0.8 * i) / (N - 1))) // abanico hacia arriba
    const d = 70 + (i % 3) * 22
    const dx = Math.cos(ang) * d
    const dy = Math.sin(ang) * d
    const s = document.createElement('span')
    s.className = 'saga-tienda-chispa'
    s.setAttribute('aria-hidden', 'true')
    s.textContent = '★'
    s.style.left = `${x0}px`
    s.style.top = `${y0}px`
    raiz.appendChild(s)
    const a = s.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.15)`, opacity: 1, offset: 0.6 },
        { transform: `translate(calc(-50% + ${dx * 1.15}px), calc(-50% + ${dy * 1.15 + 14}px)) scale(0.7)`, opacity: 0 },
      ],
      { duration: 700, easing: 'cubic-bezier(.15,.8,.3,1)', fill: 'both' }
    )
    a.onfinish = () => s.remove()
    a.oncancel = () => s.remove()
  }
}

function Muestra({ color }: { color: ColorDeRopa }) {
  const fondo = color.plaid
    ? `repeating-linear-gradient(45deg,${color.plaid.a} 0 4px,${color.tint} 4px 8px,${color.plaid.b} 8px 9px,${color.tint} 9px 14px)`
    : color.tint
  return (
    <span className="saga-tienda-muestra-color" style={{ background: fondo }} aria-hidden="true" />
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
          🔒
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
        🔓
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
  if (compacta && precioDe(d, clave) > 0) {
    pista = /^(Cuesta|Custa) /i.test(pista) ? '' : pista.replace(/ · (o|ou) \d+ estrell[ao]s?$/i, '')
  }
  const p = progresoDe(d, clave)
  return (
    <span
      className={`saga-tienda-info-bloqueo${compacta ? ' saga-tienda-info-bloqueo-compacta' : ''}`}
    >
      {compacta ? null : <b>🔒 {t.pruebaBloqueado}</b>}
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
  /** Compra una pieza bloqueada con estrellas (ver `comprarPieza`). Sin él, la tienda no ofrece comprar. */
  alComprar?: (clave: string) => Promise<ResultadoDeCompra>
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
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error' | 'sinwebgl'>('cargando')
  const [progreso, setProgreso] = useState(0)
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
  // Lo que lleva puesto y aún no ha ganado: se puede probar, pero «Listo» dice qué quitar.
  const sinGanar = bloqueadasDeAspecto(aspecto, desbloqueos)
  // Estrellas (20/10): lo que se lleva puesto, aún no es suyo y tiene precio se puede comprar ahí mismo.
  const saldo = desbloqueos?.estrellas?.saldo ?? 0
  const hayEstrellas = Boolean(
    desbloqueos?.activos && Object.keys(desbloqueos.estrellas?.precios ?? {}).length > 0
  )
  // La barra de compra solo en las pestañas de piezas: en Conjuntos y Gestos no pinta nada y se comía ~85 px (el aviso de
  // «quita…» sigue ahí, en una línea, y la pieza probada sigue en el muñeco).
  const comprables = alComprar && (pestana === 'pj' || pestana === 'ropa' || pestana === 'obj') ? sinGanar.filter((k) => precioDe(desbloqueos, k) > 0) : []
  const [comprando, setComprando] = useState<string | null>(null)
  const [avisoCompra, setAvisoCompra] = useState<string | null>(null)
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
  const comprar = async (clave: string, origen?: HTMLElement | null) => {
    if (!alComprar || comprando) return
    setComprando(clave)
    setAvisoCompra(null)
    const r = await alComprar(clave)
    setComprando(null)
    if (r.ok) {
      setAvisoCompra(t.comprada(nombreDeClave(clave, idioma), r.estado?.estrellas?.saldo))
      rafagaDeEstrellas(origen ?? null, raizRef.current)
      rebotar(raizRef.current?.querySelector<HTMLElement>('.saga-tienda-estrellas') ?? null)
    } else if (r.detalle === 'sin_red') {
      setAvisoCompra(t.compraSinRed)
    } else if (r.detalle === 'transitorio') {
      setAvisoCompra(t.compraReintentar)
    } else if (r.detalle === 'faltan_estrellas') {
      const e = r.estado ?? desbloqueos
      setAvisoCompra(t.faltan(Math.max(1, precioDe(e, clave) - (e?.estrellas?.saldo ?? 0))))
    } else {
      setAvisoCompra(t.compraNoDisponible)
    }
  }
  const cambiar = useCallback(
    (cambio: Partial<Aspecto>) => setAspecto((a) => ({ ...a, ...cambio })),
    []
  )

  const nombreColor = (c: ColorDeRopa) => (idioma === 'gl' ? c.gl : c.es)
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
            .filter((c) => !EN_REVISION.has(c))
            .map((c) => {
              const puesto = aspecto.items[h.clave] === c
              const motivo = queSustituye(c)
              const precio = estaBloqueada(desbloqueos, claveItem(c)) ? precioDe(desbloqueos, claveItem(c)) : 0
              return (
                <button
                  key={c}
                  type="button"
                  data-complemento={COMPLEMENTOS[c].id}
                  data-categoria={COMPLEMENTOS[c].categoria}
                  aria-pressed={puesto}
                  className={`saga-tienda-tarjeta${puesto ? ' saga-tienda-tarjeta-puesta' : ''}${estaBloqueada(desbloqueos, claveItem(c)) ? ' saga-tienda-tarjeta-bloqueada-dv' : ''}`}
                  onClick={() => {
                    setAspecto((a) => ({
                      ...a,
                      items: puesto ? sinComplemento(a.items, c) : conComplemento(a.items, c),
                    }))
                  }}
                >
                  {miniaturas[c] ? (
                    <img src={miniaturas[c]} alt="" draggable={false} />
                  ) : (
                    <span className="saga-tienda-sin-foto" aria-hidden="true" />
                  )}
                  <span className="saga-tienda-tarjeta-nombre">
                    {idioma === 'gl' ? COMPLEMENTOS[c].gl : COMPLEMENTOS[c].es}
                  </span>
                  {puesto ? <span className="saga-tienda-puesto">{t.equipado}</span> : null}
                  {precio > 0 ? <span className="saga-tienda-precio">★ {precio}</span> : null}
                  {motivo ? <span className="saga-tienda-motivo">{motivo}</span> : null}
                  <Marca d={desbloqueos} clave={claveItem(c)} t={t} />
                  <InfoBloqueo d={desbloqueos} clave={claveItem(c)} t={t} compacta />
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
            {COLORES_DE_PELO.map((c, i) => (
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
                  {falta ? (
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
      return <>{huecosVisibles.filter((h) => h.clave === sub).map(huecoDeTarjetas)}</>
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
                {PRESENTACION_DE_GESTOS[g.clip]?.icono ?? '✋'}
              </span>
              <span>{idioma === 'gl' ? g.gl : g.es}</span>
              <Marca d={desbloqueos} clave={claveGesto(g.clip)} t={t} />
            </button>
          ))}
        </div>
      </>
    )
  })()

  return createPortal(
    <div
      ref={raizRef}
      className={`saga-tienda saga-tienda-vitrina${pleno ? ' saga-tienda-pleno' : ''}${hayEstrellas && !pleno ? ' saga-tienda-con-estrellas' : ''}${saliendoTienda ? ' saga-tienda-sale' : ''}`}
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
        {estado === 'error' ? (
          <div className="saga-tienda-velo" role="alert">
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
          <div className="saga-tienda-velo" role="status">
            <Cara id={aspecto.mx} activo />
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
            <span className="saga-tienda-estrellas">
              <i aria-hidden="true">★</i> {t.estrellas(saldo)}
            </span>
            {/* 2/11: cómo van las estrellas, a la vista y fijo (antes sólo en un `title` que el dedo no ve). */}
            <span className="saga-tienda-estrellas-ayuda">{saldo === 0 ? t.sinEstrellas : t.estrellasFija}</span>
          </>
        ) : null}
      </div>
      {!pleno && alCancelar ? (
        <button type="button" className="saga-tienda-cerrar" aria-label={t.cerrar} onClick={() => salir(alCancelar)}>
          ×
        </button>
      ) : null}
      {/* Las categorías, en burbujas a la izquierda; la activa lleva su nombre al lado. */}
      <nav className="saga-tienda-pestanas" aria-label={t.titulo}>
        {PESTANAS.map((p) => {
          const activa = p.id === pestana
          return (
            <button
              key={p.id}
              type="button"
              className={`saga-tienda-pestana${activa ? ' saga-tienda-pestana-activa' : ''}`}
              aria-pressed={activa}
              aria-label={t.pestanas[p.id]}
              onClick={() => setPestana(p.id)}
            >
              <span aria-hidden="true">{p.icono}</span>
              {activa ? <em aria-hidden="true">{t.pestanas[p.id]}</em> : null}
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
        {comprables.length ? (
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
          <div className="saga-tienda-aviso saga-tienda-aviso-suave" role="status">
            {avisoCompra}
          </div>
        ) : null}
        {sinGanar.length ? (
          <div className="saga-tienda-aviso" role="alert">
            {t.quitaParaGuardar(sinGanar.map((k) => nombreDeClave(k, idioma)).join(', '))}
          </div>
        ) : tomado ? (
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
        {pildoras.length ? (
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
        <div className="saga-tienda-cuerpo saga-tienda-cambia" key={pestana}>
          {cuerpo}
        </div>
        <button
          type="button"
          className="saga-tienda-listo"
          disabled={guardando || tomado || sinGanar.length > 0}
          onClick={() => alConfirmar(aspecto)}
        >
          {guardando ? t.guardando : `✓ ${t.listo}`}
        </button>
      </div>
    </div>,
    document.body
  )
}

// El menú de gestos comparte estilos con la tienda: un solo paquete (y una sola hoja de estilo) para los dos.
export { MenuDeGestos } from './MenuDeGestos'

export default TiendaDeRopa
