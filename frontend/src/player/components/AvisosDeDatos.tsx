import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useI18n } from '../../i18n/useI18n'
import type { PlayerStage } from '../../types/player'
import {
  descartarRechazos,
  listarRechazosDefinitivos,
  type RechazoDefinitivo,
} from '../offline/missionPack'
import type { EstadoDeLoGuardado } from '../offline/revisiones'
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
    noAceptados: (n: number) =>
      n === 1
        ? '1 nodo no contó. Toca «Ver cuáles» para saber por qué y repítelo.'
        : `${n} nodos no contaron. Toca «Ver cuáles» para saber por qué y repítelos.`,
    entendido: 'Entendido',
    verLista: 'Ver cuáles',
    ocultar: 'Ocultar',
    nodo: 'Nodo',
    sinCoberturaTitulo: 'Sin cobertura: entras con lo guardado en el móvil',
    paqueteIncompleto: 'La misión guardada está incompleta (le faltan nodos o fotos).',
    paqueteViejo: (dias: number) => `La misión guardada es de hace ${dias} días.`,
    faltanArchivos: (n: number) => `Faltan partes de la app (${n}).`,
    mapaIncompleto: 'El mapa guardado no está completo para esta ruta.',
    conCobertura: 'Con cobertura se actualizará todo al abrir la aplicación.',
    fotosFallidas: (n: number) =>
      n === 1 ? '1 foto no se pudo subir' : `${n} fotos no se pudieron subir`,
    fotoMotivo: {
      rechazada: 'el servidor no la acepta',
      demasiado_grande: 'es demasiado grande',
      cupo_lleno: 'has llegado al máximo de fotos',
    } as Record<string, string>,
    quitarDelMovil: 'Quitar del móvil',
    sinEspacioTitulo: 'El móvil se ha quedado sin espacio',
    sinEspacioMochila: 'Lo último que has recogido no se pudo guardar.',
    sinEspacioFoto: 'La última foto no se pudo guardar.',
    sinEspacioPie: 'Libera espacio y vuelve a intentarlo.',
  },
  gl: {
    noAceptados: (n: number) =>
      n === 1
        ? '1 nodo non contou. Toca «Ver cales» para saber por que e repíteo.'
        : `${n} nodos non contaron. Toca «Ver cales» para saber por que e repíteos.`,
    entendido: 'Entendido',
    verLista: 'Ver cales',
    ocultar: 'Agochar',
    nodo: 'Nodo',
    sinCoberturaTitulo: 'Sen cobertura: entras co gardado no móbil',
    paqueteIncompleto: 'A misión gardada está incompleta (faltanlle nodos ou fotos).',
    paqueteViejo: (dias: number) => `A misión gardada é de hai ${dias} días.`,
    faltanArchivos: (n: number) => `Faltan partes da app (${n}).`,
    mapaIncompleto: 'O mapa gardado non está completo para esta ruta.',
    conCobertura: 'Con cobertura actualizarase todo ao abrir a aplicación.',
    fotosFallidas: (n: number) =>
      n === 1 ? '1 foto non se puido subir' : `${n} fotos non se puideron subir`,
    fotoMotivo: {
      rechazada: 'o servidor non a acepta',
      demasiado_grande: 'é demasiado grande',
      cupo_lleno: 'chegaches ao máximo de fotos',
    } as Record<string, string>,
    quitarDelMovil: 'Quitar do móbil',
    sinEspacioTitulo: 'O móbil quedou sen espazo',
    sinEspacioMochila: 'O último que recolliches non se puido gardar.',
    sinEspacioFoto: 'A última foto non se puido gardar.',
    sinEspacioPie: 'Libera espazo e téntao de novo.',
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
      <strong style={tituloCaja}>{tx.sinEspacioTitulo}</strong>
      <span>{queVisto === 'foto' ? tx.sinEspacioFoto : tx.sinEspacioMochila}</span>
      <span style={pieCaja}>{tx.sinEspacioPie}</span>
      <div style={acciones}>
        <button type="button" className="saga-toque" style={botonCaja} onClick={() => setQue(null)}>
          {tx.entendido}
        </button>
      </div>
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
      <strong style={tituloCaja}>{tx.fotosFallidas(fallidasVistas.length)}</strong>
      {motivos.length ? <span style={pieCaja}>{motivos.join(' · ')}</span> : null}
      <div style={acciones}>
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
      </div>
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

  const leer = useCallback(async () => {
    setRechazos(await listarRechazosDefinitivos(user).catch(() => []))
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
      <strong style={tituloCaja}>{tx.noAceptados(visibles.length)}</strong>

      {abierta ? (
        <ul style={listaCaja}>
          {visibles.map((rechazo) => (
            <li key={rechazo.id}>
              <strong>{nombreDe(rechazo)}</strong>: {motivoDeRechazo(rechazo.motivo, locale)}
            </li>
          ))}
        </ul>
      ) : null}

      <div style={acciones}>
        <button type="button" className="saga-toque" style={botonCaja} onClick={() => setAbierta((valor) => !valor)}>
          {abierta ? tx.ocultar : tx.verLista}
        </button>
        <button
          type="button"
          className="saga-toque"
          style={botonCaja}
          onClick={() => {
            void descartarRechazos(
              user,
              visibles.map((r) => r.id)
            ).then(leer)
          }}
        >
          {tx.entendido}
        </button>
      </div>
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

export function AvisoDeLoGuardado({ estado, mobile, onCerrar }: PropsDeGuardado) {
  const { locale } = useI18n()
  const idioma = locale === 'gl' ? 'gl' : 'es'
  const tx = idioma === 'gl' ? TEXTOS.gl : TEXTOS.es
  const frases = frasesDeLoGuardado(estado, idioma)
  // «Entendido» pide salir; el padre lo quita cuando ya se ha ido (como el prólogo).
  const [cerrando, setCerrando] = useState(false)
  const presencia = usePresencia(!cerrando)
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
      <strong style={tituloCaja}>{tx.sinCoberturaTitulo}</strong>
      <ul style={listaCaja}>
        {frases.map((frase) => (
          <li key={frase}>{frase}</li>
        ))}
      </ul>
      <span style={pieCaja}>{tx.conCobertura}</span>
      <div style={acciones}>
        <button type="button" className="saga-toque" style={botonCaja} onClick={() => setCerrando(true)}>
          {tx.entendido}
        </button>
      </div>
    </div>
  )

  return (
    <EnCarril id="lo-guardado" prioridad={PRIORIDAD_EN_CARRIL.loGuardado} grupo={GRUPO_SIN_RED}>
      {cuerpo}
    </EnCarril>
  )
}

// 30/11: en el carril (sin posición ni capa propias) y con la piel de la barra: pizarra oscura translúcida; el ámbar
// queda en el borde y el título (antes, caja ámbar opaca que no casaba con nada del mapa).
function caja(mobile: boolean): CSSProperties {
  return {
    alignSelf: 'stretch',
    boxSizing: 'border-box',
    maxWidth: mobile ? 380 : 440,
    pointerEvents: 'auto',
    display: 'grid',
    gap: 6,
    padding: '10px 12px',
    borderRadius: 14,
    fontSize: 12.5,
    lineHeight: 1.45,
    color: '#f8fafc',
    background: 'var(--saga-glass-bg, var(--theme-card))',
    border: '1px solid rgba(250, 204, 21, .45)', // no-tema: ámbar = aviso
    backdropFilter: 'var(--theme-blur)',
    WebkitBackdropFilter: 'var(--theme-blur)',
    boxShadow: 'var(--saga-sombra-1)',
  }
}

const tituloCaja: CSSProperties = { fontSize: 13.5, color: '#fde68a' }

const listaCaja: CSSProperties = { margin: 0, paddingLeft: 18, display: 'grid', gap: 3 }

const pieCaja: CSSProperties = { fontSize: 11.5, opacity: 0.8 }

const acciones: CSSProperties = { display: 'flex', gap: 8, justifyContent: 'flex-end' }

const botonCaja: CSSProperties = {
  minHeight: 36,
  padding: '0 14px',
  borderRadius: 10,
  border: '1px solid rgba(250, 204, 21, .5)',
  background: 'transparent',
  color: '#fde68a',
  fontSize: 12,
  fontWeight: 800,
  cursor: 'pointer',
}
