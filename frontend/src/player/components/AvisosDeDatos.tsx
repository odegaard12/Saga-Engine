import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useI18n } from '../../i18n/useI18n'
import type { PlayerStage } from '../../types/player'
import {
  descartarRechazos,
  listarRechazosDefinitivos,
  type RechazoDefinitivo,
} from '../offline/missionPack'
import type { EstadoDeLoGuardado } from '../offline/revisiones'
import { marcarBajarAlServidor } from '../offline/bajarAlServidor'
import { usePresencia, useValorCongelado } from '../ui/movimiento'
import { borrarFotoPendente, listarFotosFallidas, type OfflinePhoto } from '../offline/localFirst'
import { motivoDeRechazo } from './textosDePantallas'
import { EnCarril } from '../ui/CarrilDeAvisos'
import { GRUPO_SIN_RED, PRIORIDAD_EN_CARRIL } from '../ui/logicaCarrilDeAvisos'

/**
 * Dos avisos que antes no existían y que el jugador necesita ver:
 *
 *  - «N nodos no aceptados»: el servidor rechazó de forma definitiva un nodo que
 *    el móvil dio por bueno (el organizador cambió un código o un objeto tras la
 *    preparación). El móvil se quedaba adelantado y, al arrancar, volvía atrás
 *    sin que nadie supiera por qué.
 *  - «Sin cobertura: entras con lo guardado»: qué le pasa a lo que hay en el móvil
 *    (incompleto, viejo, faltan archivos o mapa), para no jugar creyendo que
 *    está todo.
 *
 * 30/11: van al carril de avisos (ui/logicaCarrilDeAvisos.ts), cada uno con su prioridad: antes cada caja tenía su `top`
 * (64, 72, 140, 200 px) y se pisaban con la barra, la brújula y los chips.
 */

const TEXTOS = {
  es: {
    noAceptados: (n: number) => (n === 1 ? '1 nodo no contó: repítelo' : `${n} nodos no contaron: repítelos`),
    entendido: 'Entendido',
    verLista: 'Ver cuáles',
    ocultar: 'Ocultar',
    nodo: 'Nodo',
    sinCoberturaTitulo: 'Sin cobertura: entras con lo guardado',
    // 20/12 (el dueño: «estoy con cobertura y pone sin cobertura»): con red pero sin respuesta del servidor (p. ej. el bloqueo de los partidos).
    sinServidorTitulo: 'El servidor no responde: entras con lo guardado',
    paqueteIncompleto: 'La misión guardada está incompleta (le faltan nodos o fotos).',
    paqueteViejo: (dias: number) => `La misión guardada es de hace ${dias} días.`,
    faltanArchivos: (n: number) => `Faltan partes de la app (${n}).`,
    mapaIncompleto: 'El mapa guardado no está completo para esta ruta.',
    conCobertura: 'Con cobertura se actualizará todo al abrir la aplicación.',
    fotosFallidas: (n: number) => (n === 1 ? '1 foto no se subirá' : `${n} fotos no se subirán`),
    fotoMotivo: {
      rechazada: 'el servidor no la acepta',
      demasiado_grande: 'es demasiado grande',
      cupo_lleno: 'has llegado al máximo de fotos',
    } as Record<string, string>,
    quitarDelMovil: 'Quitar',
    sinEspacioTitulo: 'Sin espacio: libera espacio en el móvil',
    sinEspacioMochila: 'No se guardó lo último que recogiste.',
    sinEspacioFoto: 'No se guardó la última foto.',
  },
  gl: {
    noAceptados: (n: number) => (n === 1 ? '1 nodo non contou: repíteo' : `${n} nodos non contaron: repíteos`),
    entendido: 'Entendido',
    verLista: 'Ver cales',
    ocultar: 'Agochar',
    nodo: 'Nodo',
    sinCoberturaTitulo: 'Sen cobertura: entras co gardado',
    sinServidorTitulo: 'O servidor non responde: entras co gardado',
    paqueteIncompleto: 'A misión gardada está incompleta (faltanlle nodos ou fotos).',
    paqueteViejo: (dias: number) => `A misión gardada é de hai ${dias} días.`,
    faltanArchivos: (n: number) => `Faltan partes da app (${n}).`,
    mapaIncompleto: 'O mapa gardado non está completo para esta ruta.',
    conCobertura: 'Con cobertura actualizarase todo ao abrir a aplicación.',
    fotosFallidas: (n: number) => (n === 1 ? '1 foto non se subirá' : `${n} fotos non se subirán`),
    fotoMotivo: {
      rechazada: 'o servidor non a acepta',
      demasiado_grande: 'é demasiado grande',
      cupo_lleno: 'chegaches ao máximo de fotos',
    } as Record<string, string>,
    quitarDelMovil: 'Quitar',
    sinEspacioTitulo: 'Sen espazo: libera espazo no móbil',
    sinEspacioMochila: 'Non se gardou o último que recolliches.',
    sinEspacioFoto: 'Non se gardou a última foto.',
  },
}

/* ------------------------------------------------------------------ *
 * Nodos no aceptados
 * ------------------------------------------------------------------ */

interface PropsDeRechazos {
  user: string
  /** Los nodos de la misión, para saber a cuál se refiere cada rechazo. */
  stages: PlayerStage[]
  /** Nivel al que va el jugador según el servidor. */
  level: number
  mobile: boolean
}

/**
 * Un rechazo sigue importando mientras su nodo esté por delante del jugador: si
 * el nivel ya lo ha pasado (el organizador lo rescató, o se rehizo bien), ya no
 * hay nada que avisar.
 */
export function rechazosVigentes(
  rechazos: RechazoDefinitivo[],
  stages: PlayerStage[],
  level: number
): RechazoDefinitivo[] {
  return rechazos.filter((rechazo) => {
    const indice = stages.findIndex((s) => String(s?.id ?? '') === rechazo.nodo)
    return indice < 0 || indice >= level
  })
}

/**
 * Los dos avisos de lo que el servidor no acepta: nodos y fotos. Van juntos
 * porque se montan en el mismo sitio de la pantalla del jugador.
 */
export function AvisoDeNodosNoAceptados(props: PropsDeRechazos) {
  return (
    <>
      <AvisoDeRechazos {...props} />
      <AvisoDeFotosFallidas user={props.user} mobile={props.mobile} />
      <AvisoDeSinEspacio mobile={props.mobile} />
    </>
  )
}

/**
 * 13/11 (auditoría offline): el móvil se queda sin espacio y la mochila o la cola de fotos no se pudo guardar. Antes
 * la mochila sólo escribía un `console.warn` y la pantalla decía «¡Recogido!»; ahora quien no puede guardar avisa con
 * 'saga:sin-espacio' (`detail.que`: 'mochila' | 'foto') y este aviso lo dice, una vez, hasta que el jugador lo cierre.
 */
export function AvisoDeSinEspacio({ mobile }: { mobile: boolean }) {
  const { locale } = useI18n()
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  const [que, setQue] = useState<string | null>(null)

  useEffect(() => {
    const alFaltar = (evento: Event) => {
      const motivo = String((evento as CustomEvent<{ que?: string }>).detail?.que || 'mochila')
      setQue((previo) => previo ?? motivo)
    }
    window.addEventListener('saga:sin-espacio', alFaltar)
    return () => window.removeEventListener('saga:sin-espacio', alFaltar)
  }, [])

  // 21/11: los avisos entran y salen con `.saga-aviso`; mientras sale, lo último que decía.
  const presencia = usePresencia(Boolean(que))
  const queVisto = useValorCongelado(que, Boolean(que))
  if (!presencia.montada) return null

  const cuerpo = (
    <div
      className="saga-aviso"
      data-estado={presencia.estado}
      data-animando={presencia.animando ? 'true' : 'false'}
      onTransitionEnd={presencia.alTerminar}
      style={caja(mobile)}
      role="alert"
      data-saga-aviso="sin-espacio"
    >
      <Compacta
        texto={tx.sinEspacioTitulo}
        detalle={queVisto === 'foto' ? tx.sinEspacioFoto : tx.sinEspacioMochila}
        cerrar={tx.entendido}
        onCerrar={() => setQue(null)}
      />
    </div>
  )

  return (
    <EnCarril id="sin-espacio" prioridad={PRIORIDAD_EN_CARRIL.sinEspacio}>
      {cuerpo}
    </EnCarril>
  )
}

/**
 * Fotos de la cola que el servidor no va a aceptar nunca (demasiado grandes,
 * no válidas, cupo lleno). Antes se reintentaban en silencio toda la ruta; ahora
 * se dejan de subir y se le dice al jugador, que puede quitarlas del móvil.
 */
export function AvisoDeFotosFallidas({ user, mobile }: { user: string; mobile: boolean }) {
  const { locale } = useI18n()
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  const [fallidas, setFallidas] = useState<OfflinePhoto[]>([])

  const leer = useCallback(async () => {
    setFallidas(await listarFotosFallidas(user).catch(() => []))
  }, [user])

  useEffect(() => {
    void leer()
    const alFallar = () => void leer()
    window.addEventListener('saga:foto-fallida', alFallar)
    return () => window.removeEventListener('saga:foto-fallida', alFallar)
  }, [leer])

  const presencia = usePresencia(fallidas.length > 0)
  const fallidasVistas = useValorCongelado(fallidas, fallidas.length > 0)
  if (!presencia.montada) return null

  const motivos = [...new Set(fallidasVistas.map((f) => tx.fotoMotivo[String(f.motivo_fallo)] || ''))].filter(Boolean)

  const cuerpo = (
    <div
      className="saga-aviso"
      data-estado={presencia.estado}
      data-animando={presencia.animando ? 'true' : 'false'}
      onTransitionEnd={presencia.alTerminar}
      style={caja(mobile)}
      role="alert"
      data-saga-aviso="fotos-fallidas"
    >
      <Compacta texto={tx.fotosFallidas(fallidasVistas.length)} detalle={motivos.join(' · ')}>
        <button
          type="button"
          className="saga-toque"
          style={botonCaja}
          onClick={() => {
            void Promise.all(fallidas.map((f) => borrarFotoPendente(f.id))).then(() => {
              window.dispatchEvent(new CustomEvent('saga:foto-subida', { detail: { user } }))
              return leer()
            })
          }}
        >
          {tx.quitarDelMovil}
        </button>
      </Compacta>
    </div>
  )

  return (
    <EnCarril id="fotos-fallidas" prioridad={PRIORIDAD_EN_CARRIL.fotosFallidas}>
      {cuerpo}
    </EnCarril>
  )
}

function AvisoDeRechazos({ user, stages, level, mobile }: PropsDeRechazos) {
  const { locale } = useI18n()
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  const [rechazos, setRechazos] = useState<RechazoDefinitivo[]>([])
  const [abierta, setAbierta] = useState(false)

  // 24/12: los que cerró el service worker con la app dormida también tienen que bajar al nivel del servidor; si no, este
  // aviso (que mira el nivel del móvil) no salía. Una vez por rechazo: la marca se gasta en cada refresco.
  const bajadosRef = useRef(new Set<string>())
  const leer = useCallback(async () => {
    const lista = await listarRechazosDefinitivos(user).catch(() => [])
    if (lista.some((rechazo) => !bajadosRef.current.has(rechazo.id))) marcarBajarAlServidor(user)
    lista.forEach((rechazo) => bajadosRef.current.add(rechazo.id))
    setRechazos(lista)
  }, [user])

  useEffect(() => {
    void leer()
    // Al terminar una sincronización que rechaza algo, y de vez en cuando por si
    // el aviso se pierde: es una lectura pequeña del almacén, no una petición.
    const alRechazar = () => void leer()
    window.addEventListener('saga:rechazos', alRechazar)
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void leer()
    }, 20000)
    return () => {
      window.removeEventListener('saga:rechazos', alRechazar)
      window.clearInterval(id)
    }
  }, [leer])

  // 21/11: entra y sale con `.saga-aviso` (al pulsar «Entendido» se borraba en seco); mientras sale, la última lista.
  const vigentes = useMemo(() => rechazosVigentes(rechazos, stages, level), [rechazos, stages, level])
  const presencia = usePresencia(vigentes.length > 0)
  const visibles = useValorCongelado(vigentes, vigentes.length > 0)
  if (!presencia.montada || visibles.length === 0) return null

  const nombreDe = (rechazo: RechazoDefinitivo) => {
    const stage = stages.find((s) => String(s?.id ?? '') === rechazo.nodo)
    return stage?.title || rechazo.titulo || `${tx.nodo} ${rechazo.nodo}`
  }

  const cuerpo = (
    <div
      className="saga-aviso"
      data-estado={presencia.estado}
      data-animando={presencia.animando ? 'true' : 'false'}
      onTransitionEnd={presencia.alTerminar}
      style={caja(mobile)}
      role="alert"
      data-saga-aviso="nodos-no-aceptados"
    >
      <Compacta
        texto={tx.noAceptados(visibles.length)}
        cerrar={tx.entendido}
        onCerrar={() => {
          void descartarRechazos(
            user,
            visibles.map((r) => r.id)
          ).then(leer)
        }}
      >
        <button type="button" className="saga-toque" style={botonCaja} onClick={() => setAbierta((valor) => !valor)}>
          {abierta ? tx.ocultar : tx.verLista}
        </button>
      </Compacta>

      {abierta ? (
        <ul style={listaCaja}>
          {visibles.map((rechazo) => (
            <li key={rechazo.id}>
              <strong>{nombreDe(rechazo)}</strong>: {motivoDeRechazo(rechazo.motivo, locale)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )

  return (
    <EnCarril id="nodos-no-aceptados" prioridad={PRIORIDAD_EN_CARRIL.nodosNoAceptados}>
      {cuerpo}
    </EnCarril>
  )
}

/* ------------------------------------------------------------------ *
 * Sin cobertura: lo guardado
 * ------------------------------------------------------------------ */

interface PropsDeGuardado {
  /** `false` con la pantalla de carga aún encima: el rato que se ve no ha empezado. */
  aLaVista?: boolean
  estado: EstadoDeLoGuardado
  mobile: boolean
  onCerrar: () => void
}

/** Las frases de lo que le pasa a lo guardado, en el idioma del jugador. */
export function frasesDeLoGuardado(
  estado: EstadoDeLoGuardado,
  idioma: 'es' | 'gl'
): string[] {
  const tx = idioma === 'gl' ? TEXTOS.gl : TEXTOS.es
  const frases: string[] = []
  if (estado.paqueteIncompleto) frases.push(tx.paqueteIncompleto)
  if (estado.paqueteViejo) frases.push(tx.paqueteViejo(estado.edadDias))
  if (estado.archivosDeAppQueFaltan > 0) frases.push(tx.faltanArchivos(estado.archivosDeAppQueFaltan))
  if (estado.mapaIncompleto) frases.push(tx.mapaIncompleto)
  return frases
}

/** 22/12: el aviso se queda leído y se va solo: se quedaba puesto encima del nodo de delante hasta tocar la ✕. */
const LO_GUARDADO_SE_VE_MS = 12_000

export function AvisoDeLoGuardado({ estado, mobile, aLaVista = true, onCerrar }: PropsDeGuardado) {
  const { locale } = useI18n()
  const idioma = locale === 'gl' ? 'gl' : 'es'
  const tx = idioma === 'gl' ? TEXTOS.gl : TEXTOS.es
  const frases = frasesDeLoGuardado(estado, idioma)
  // «Entendido» pide salir; el padre lo quita cuando ya se ha ido (como el prólogo).
  const [cerrando, setCerrando] = useState(false)
  const presencia = usePresencia(!cerrando)
  useEffect(() => {
    if (!aLaVista) return undefined
    const id = window.setTimeout(() => setCerrando(true), LO_GUARDADO_SE_VE_MS)
    return () => window.clearTimeout(id)
  }, [aLaVista])
  useEffect(() => {
    if (cerrando && !presencia.montada) onCerrar()
  }, [cerrando, presencia.montada, onCerrar])

  if (estado.todoEnOrden || frases.length === 0 || !presencia.montada) return null

  const cuerpo = (
    <div
      className="saga-aviso"
      data-estado={presencia.estado}
      data-animando={presencia.animando ? 'true' : 'false'}
      onTransitionEnd={presencia.alTerminar}
      style={caja(mobile)}
      role="status"
      data-saga-aviso="lo-guardado"
    >
      <Compacta
        texto={navigator.onLine === false ? tx.sinCoberturaTitulo : tx.sinServidorTitulo}
        detalle={[...frases, tx.conCobertura].join(' ')}
        cerrar={tx.entendido}
        onCerrar={() => setCerrando(true)}
      />
    </div>
  )

  return (
    <EnCarril id="lo-guardado" prioridad={PRIORIDAD_EN_CARRIL.loGuardado} grupo={GRUPO_SIN_RED}>
      {cuerpo}
    </EnCarril>
  )
}

/**
 * 30/11 (b): compactas como los chips del carril: un icono, una línea (dos como mucho) y un botón pequeño o una ✕.
 * Antes eran cajas de tres o cuatro líneas con botones de 36 px que tapaban medio mapa.
 */
function Compacta({
  texto,
  detalle,
  cerrar,
  onCerrar,
  children,
}: {
  texto: string
  detalle?: string
  cerrar?: string
  onCerrar?: () => void
  children?: ReactNode
}) {
  return (
    <>
      <span style={icono} aria-hidden="true">
        !
      </span>
      <span style={textos}>
        <strong style={tituloCaja}>{texto}</strong>
        {detalle ? <span style={pieCaja}>{detalle}</span> : null}
      </span>
      {children}
      {onCerrar ? (
        <button
          type="button"
          className="saga-toque"
          style={botonCerrar}
          aria-label={cerrar}
          title={cerrar}
          onClick={onCerrar}
        >
          ✕
        </button>
      ) : null}
    </>
  )
}

// 30/11: en el carril (sin posición ni capa propias) y con la piel de la barra: pizarra oscura translúcida; el ámbar
// queda en el borde y el icono.
function caja(mobile: boolean): CSSProperties {
  return {
    boxSizing: 'border-box',
    maxWidth: mobile ? 340 : 400,
    pointerEvents: 'auto',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '4px 8px',
    padding: '4px 4px 4px 8px',
    borderRadius: 16,
    fontSize: 'var(--saga-texto-xs)',
    lineHeight: 1.25,
    color: '#f8fafc',
    background: 'var(--saga-glass-bg, var(--theme-card))',
    border: '1px solid rgba(250, 204, 21, .45)', // no-tema: ámbar = aviso
    backdropFilter: 'var(--theme-blur)',
    WebkitBackdropFilter: 'var(--theme-blur)',
    boxShadow: 'var(--saga-sombra-1)',
  }
}

const icono: CSSProperties = {
  flex: 'none',
  width: 18,
  height: 18,
  borderRadius: 999,
  display: 'grid',
  placeItems: 'center',
  background: '#fbbf24', // no-tema: ámbar = aviso
  color: '#1f2937',
  fontSize: 12,
  fontWeight: 900,
}

const textos: CSSProperties = { flex: '1 1 0', minWidth: 0, display: 'grid', gap: 1, padding: '3px 0' }

const tituloCaja: CSSProperties = { fontWeight: 700 }

const listaCaja: CSSProperties = { flexBasis: '100%', margin: 0, padding: '0 8px 4px 26px', display: 'grid', gap: 3 }

const pieCaja: CSSProperties = { fontSize: 12, opacity: 0.75 }

const botonCaja: CSSProperties = {
  flex: 'none',
  minHeight: 28,
  padding: '0 10px',
  border: 0,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  background: 'transparent',
  color: '#fde68a',
  fontSize: 12,
  fontWeight: 800,
  cursor: 'pointer',
}

const botonCerrar: CSSProperties = { ...botonCaja, width: 28, padding: 0, border: 'none', color: '#f8fafc', fontSize: 13 }
