import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../../i18n/useI18n'
import {
  horaDelServidorAhora,
  leerMuestraDeReloj,
  registrarHoraDelServidor,
  ZONA_DE_LA_MISION,
} from '../offline/relojDelServidor'
import { esIos, estaInstalada } from '../offline/almacenamiento'
import { conDatosMoviles } from '../offline/redEstado'
import { porcentajeGeneral, type EstadoDeCarga } from '../offline/motorDeCarga'
import { getPlayerNameFromLocation } from '../../shared/playerRoute'
import { useCubreElMapa } from '../hooks/useCubreElMapa'
import { useWakeLock } from '../hooks/useWakeLock'
import {
  CabeceraDeBienvenida,
  COLUMNA_DE_BIENVENIDA,
  datosDeBienvenida,
  FONDO_DE_BIENVENIDA,
  fotoDelJugador,
  SOBRE_LA_FOTO,
} from './Bienvenida'
import { ESTILO_DE_ENLACE as enlace, OpcionesDeEntrada } from './OpcionesDeEntrada'
import { ESTILO_DE_LA_BARRA, textoDeLaDescarga } from './PantallaDeCarga'
import {
  comprobarCodigoDeSalida,
  limpiarCodigo,
  marcarSalidaLocal,
  salidaLocalDada,
  type ClaveDeSalida,
} from '../offline/salidaLocal'

interface MissionLockScreenProps {
  /** `mission_launch_at` tal y como viene de /api/config -vacío = sin bloqueo. */
  launchAtRaw: string
  /** `server_time_ms` de /api/config: el reloj que de verdad manda. */
  serverTimeMs: number | undefined
  /**
   * Hora del MÓVIL (ms) a la que llegó `serverTimeMs`.
   *
   * Sin ella no se sabe si el dato es de ahora o de la configuración guardada
   * hace tres días, y la cuenta atrás iba atrasada tanto como el dato. Con ella
   * la diferencia entre relojes se calcula con el momento en que se recibió.
   */
  serverTimeRecibidoEnMs?: number | null
  displayName?: string
  /** Se llama UNA vez, en el momento exacto en que deja de estar bloqueado. */
  onUnlocked: () => void
  /** Abre «Prepararse» entero (micrófono, espacio y lista final) y lo vuelve a comprobar todo. */
  onOpenDownload: () => void
  /** La tarjeta «Antes de salir», la MISMA de la pantalla de carga: la misión y los permisos, uno por fila. */
  tarjeta?: ReactNode
  /** 28/12: cómo va lo que falta por bajar. Con la salida cerrada se baja solo (ver `seguirSola` en usePreparacion). */
  descarga?: DescargaEnLaEspera
  /**
   * 04/12: sal y huella del código de salida (de /api/config). Con ella la cortina ofrece «¿Os han dado el código de
   * salida?»: el organizador lo dice en voz alta y la misión se abre en este móvil sin red (ver offline/salidaLocal.ts).
   */
  salidaClave?: ClaveDeSalida | null
}

export interface DescargaEnLaEspera {
  /** App, misión y mapa guardados y comprobados en este móvil. */
  completa: boolean
  bajando: boolean
  partes: EstadoDeCarga | null
  sinEspacio: boolean
  onBajar: () => void
}

/** El acceso (clave de misión y sesión) caduca a los 30 días SIN USARLO (main.py, MISSION_COOKIE_TTL_SECONDS). */
const DIAS_DE_ACCESO = 30

/** ¿Hay que avisar de abrir la app antes del día? Sólo si la salida cae más allá de la caducidad del acceso. */
export function avisarDeAbrirAntes(launchAtMs: number, ahoraMs: number): boolean {
  return launchAtMs - ahoraMs > (DIAS_DE_ACCESO - 1) * 86400000
}

/**
 * Los textos, en los dos idiomas de las misiones. Estaba sólo en gallego: en una
 * misión en castellano la cortina del día de la salida hablaba otro idioma.
 */
const TEXTOS = {
  es: {
    antetitulo: 'AÚN NO TOCA',
    hola: 'Hola',
    empieza: (dia: string, hora: string) => `Empieza el ${dia} a las ${hora}`,
    seAbreSola: 'El mapa y los retos se abren solos a esa hora.',
    unidades: { dias: ['día', 'días'], horas: ['hora', 'horas'], minutos: ['min', 'min'], segundos: ['s', 's'] },
    horaDelMovil: 'Contando con la hora de este móvil (no hay una hora reciente del servidor).',
    descargado: 'Todo descargado ✓',
    descargadoNota: 'Ese día ábrela aunque no haya cobertura: ya está todo en el móvil.',
    bajandoNota: 'Déjala abierta hasta que acabe. Si la cierras, sigue donde iba.',
    sinRed: 'Sin cobertura ahora',
    sinRedNota: 'Lo que falta se baja solo cuando vuelva.',
    falta: 'Falta por bajar',
    faltaNota: 'Lo vuelve a intentar sola en un momento.',
    datosMoviles: 'Con datos móviles gasta unos 170 MB. Con wifi se baja sola.',
    bajarAhora: 'Bajar ahora',
    sinEspacio: 'Sin espacio en el móvil',
    sinEspacioNota: 'Libera espacio y pulsa «Volver a comprobar».',
    abrirAntes: 'Ábrela al menos una vez al mes hasta el día: el acceso caduca a los 30 días sin usarla.',
    instalar:
      'En iPhone, prepárate desde el icono: en Safari toca Compartir › Añadir a pantalla de inicio y ábrela desde ahí. Lo descargado en Safari se borra a los 7 días sin abrirla.',
    repasar: 'Volver a comprobar',
    tengoCodigo: 'Tengo el código de salida',
    codigoPregunta: 'El código que ha dicho el organizador',
    codigoBoton: 'Empezar',
    codigoMal: 'Ese no es el código de salida. Pídeselo otra vez al organizador.',
    codigoComprobando: 'Comprobando…',
    lugar: 'es-ES',
  },
  gl: {
    antetitulo: 'AÍNDA NON TOCA',
    hola: 'Ola',
    empieza: (dia: string, hora: string) => `Empeza o ${dia} ás ${hora}`,
    seAbreSola: 'O mapa e os retos ábrense sós a esa hora.',
    unidades: { dias: ['día', 'días'], horas: ['hora', 'horas'], minutos: ['min', 'min'], segundos: ['s', 's'] },
    horaDelMovil: 'Contando coa hora deste móbil (non hai unha hora recente do servidor).',
    descargado: 'Todo descargado ✓',
    descargadoNota: 'Ese día ábrea aínda que non haxa cobertura: xa está todo no móbil.',
    bajandoNota: 'Déixaa aberta ata que remate. Se a pechas, segue onde ía.',
    sinRed: 'Sen cobertura agora',
    sinRedNota: 'O que falta báixase só cando volva.',
    falta: 'Falta por baixar',
    faltaNota: 'Téntao de novo soa nun momento.',
    datosMoviles: 'Con datos móbiles gasta uns 170 MB. Con wifi báixase soa.',
    bajarAhora: 'Baixar agora',
    sinEspacio: 'Sen espazo no móbil',
    sinEspacioNota: 'Libera espazo e preme «Volver a comprobar».',
    abrirAntes: 'Ábrea polo menos unha vez ao mes ata o día: o acceso caduca aos 30 días sen usala.',
    instalar:
      'No iPhone, prepárate desde a icona: en Safari toca Compartir › Engadir á pantalla de inicio e ábrea desde aí. O descargado en Safari bórrase aos 7 días sen abrila.',
    repasar: 'Volver a comprobar',
    tengoCodigo: 'Teño o código de saída',
    codigoPregunta: 'O código que dixo o organizador',
    codigoBoton: 'Comezar',
    codigoMal: 'Ese non é o código de saída. Pídello outra vez ao organizador.',
    codigoComprobando: 'Comprobando…',
    lugar: 'gl-ES',
  },
}

/** ¿Ya se puede jugar? Llegó la hora (con la del servidor), no hay hora puesta o se dio la salida con el código en este móvil. */
export function salidaDada(launchAtRaw: string, salidaClave: ClaveDeSalida | null | undefined, ahora = Date.now()): boolean {
  const en = parseLaunchAt(launchAtRaw)
  return en === null || en <= horaDelServidorAhora(leerMuestraDeReloj(), ahora).ms || salidaLocalDada(salidaClave)
}

export function parseLaunchAt(raw: string): number | null {
  const texto = (raw || '').trim()
  if (!texto) return null
  // <input type="datetime-local"> manda "2026-12-25T10:00", sin segundos ni
  // zona. Date.parse lo entiende igual sin añadir nada, en la hora LOCAL del
  // navegador. 24/12: el servidor ya manda la hora con su zona (ver `con_zona`
  // en backend/app/runtime/mission_schedule.py); esto queda para una copia vieja.
  const ms = Date.parse(texto)
  return Number.isFinite(ms) ? ms : null
}

export function formatearFalta(msRestantes: number): string {
  const totalSeg = Math.max(0, Math.floor(msRestantes / 1000))
  const dias = Math.floor(totalSeg / 86400)
  const horas = Math.floor((totalSeg % 86400) / 3600)
  const minutos = Math.floor((totalSeg % 3600) / 60)
  const segundos = totalSeg % 60

  if (dias > 0) return `${dias}d ${horas}h ${minutos}m`
  if (horas > 0) return `${horas}h ${minutos}m ${segundos}s`
  return `${minutos}m ${segundos}s`
}

/** Las tres cifras grandes de la espera: días, horas y minutos; el último día, horas, minutos y segundos. */
function cifras(msRestantes: number): { clave: 'dias' | 'horas' | 'minutos' | 'segundos'; valor: number }[] {
  const s = Math.max(0, Math.floor(msRestantes / 1000))
  const todas = [
    { clave: 'dias' as const, valor: Math.floor(s / 86400) },
    { clave: 'horas' as const, valor: Math.floor((s % 86400) / 3600) },
    { clave: 'minutos' as const, valor: Math.floor((s % 3600) / 60) },
    { clave: 'segundos' as const, valor: s % 60 },
  ]
  return todas[0].valor > 0 ? todas.slice(0, 3) : todas.slice(1)
}

/**
 * La espera de "aún no toca", entre el login y el mapa.
 *
 * 28/12 (el dueño: «esos botones de antes de salir o sus formas no cuadran con el diseño general»): era una tarjeta de
 * cristal suelta, con sus propios botones. Ahora es la pantalla de carga que sigue —misma foto, misma cabecera, misma
 * tarjeta «Antes de salir»— con la cuenta atrás donde iba la barra. Tapa el mapa y los nodos (opaca) hasta la fecha que
 * ponga el organizador (`mission_launch_at`). El bloqueo de VERDAD es del
 * servidor -/api/advance y node_completed lo rechazan igual aunque esta
 * pantalla se saltara a mano-; esto es sólo la cortina.
 *
 * La cuenta atrás se mide contra el reloj del SERVIDOR, no contra el del móvil:
 * cambiar la hora del teléfono no adelanta nada. La diferencia entre los dos
 * relojes se mide en el instante en que llega `server_time_ms` (ver
 * `offline/relojDelServidor.ts`), se sustituye en cuanto llega una hora más
 * nueva, y si la última es vieja se usa el reloj del móvil, que el sistema
 * corrige solo.
 */
export function MissionLockScreen({
  launchAtRaw,
  serverTimeMs,
  serverTimeRecibidoEnMs,
  displayName,
  onUnlocked,
  onOpenDownload,
  tarjeta,
  descarga,
  salidaClave,
}: MissionLockScreenProps) {
  const { locale } = useI18n()
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  const launchAtMs = parseLaunchAt(launchAtRaw)

  // Una hora más nueva que la guardada la sustituye (registrar sólo acepta las
  // posteriores). Sólo con su instante de recepción: sin él no se sabe si es de
  // ahora, y tomarla por de ahora es justo el fallo que esto arregla.
  useEffect(() => {
    if (typeof serverTimeRecibidoEnMs === 'number') {
      registrarHoraDelServidor(serverTimeMs, serverTimeRecibidoEnMs)
    }
  }, [serverTimeMs, serverTimeRecibidoEnMs])

  const [ahora, setAhora] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  // Se lee en cada tick: una hora del servidor que llegue con la cortina puesta
  // (refresco de fondo, vuelta de la cobertura) se recoge sola.
  const hora = horaDelServidorAhora(leerMuestraDeReloj(), ahora)
  const faltan = launchAtMs !== null ? launchAtMs - hora.ms : -1

  // 04/12: o el organizador dio la salida con el código (apuntado en este móvil: sobrevive a cerrar la app).
  const [conCodigo, setConCodigo] = useState(() => salidaLocalDada(salidaClave))
  const [codigo, setCodigo] = useState('')
  const [codigoEstado, setCodigoEstado] = useState<'' | 'comprobando' | 'mal'>('')
  const desbloqueada = conCodigo || salidaDada(launchAtRaw, null, ahora)
  // 24/12: tapa la pantalla entera; sin decirlo, el mapa seguía latiendo debajo toda la espera (batería).
  useCubreElMapa(!desbloqueada)

  const usuario = getPlayerNameFromLocation() || ''
  const [foto, setFoto] = useState(() => fotoDelJugador(datosDeBienvenida().cara))
  const [pideCodigo, setPideCodigo] = useState(false)
  // El juego ya está montado debajo: sin esto, el lector de pantalla y el tabulador entraban en sus botones.
  useEffect(() => {
    if (desbloqueada) return undefined
    const juego = document.getElementById('root')
    juego?.setAttribute('inert', '')
    return () => juego?.removeAttribute('inert')
  }, [desbloqueada])
  const bajando = descarga?.bajando === true && !descarga.completa
  // La pantalla apagada congela la página en el iPhone y la descarga se para: encendida mientras baja, como en la carga.
  useWakeLock(!desbloqueada && bajando)
  // La cifra no baja nunca (una ronda nueva vuelve a comprobar desde cero).
  const pctRef = useRef(0)
  const pctReal = descarga?.partes ? porcentajeGeneral(descarga.partes) : null
  if (bajando && pctReal !== null) pctRef.current = Math.max(pctRef.current, Math.min(99, pctReal))

  async function probarCodigo() {
    if (!salidaClave) return
    setCodigoEstado('comprobando')
    const vale = await comprobarCodigoDeSalida(codigo, salidaClave).catch(() => false)
    if (vale) {
      marcarSalidaLocal(salidaClave)
      setConCodigo(true)
      setCodigoEstado('')
    } else {
      setCodigoEstado('mal')
    }
  }

  // Antes de pintar: con un efecto normal asomaba el mapa un fotograma.
  useLayoutEffect(() => {
    if (desbloqueada) onUnlocked()
    // Sólo importa el momento en que pasa a true: no hay que repetir la
    // llamada en cada segundo que ya está desbloqueada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desbloqueada])

  if (desbloqueada) return null

  const fecha = new Date(launchAtMs as number)
  const dia = fecha.toLocaleDateString(tx.lugar, { weekday: 'long', day: 'numeric', month: 'long', timeZone: ZONA_DE_LA_MISION })
  const horaTexto = fecha.toLocaleTimeString(tx.lugar, { hour: '2-digit', minute: '2-digit', timeZone: ZONA_DE_LA_MISION })
  const nombre = displayName || usuario

  // Se mira en cada tic: con la cortina puesta la cobertura va y viene.
  const sinRed = typeof navigator !== 'undefined' && navigator.onLine === false
  const conDatos = !sinRed && conDatosMoviles()
  const estado: [texto: string, nota: string] = !descarga || descarga.completa
    ? [tx.descargado, tx.descargadoNota]
    : descarga.sinEspacio
      ? [tx.sinEspacio, tx.sinEspacioNota]
      : sinRed
        ? [tx.sinRed, tx.sinRedNota]
        : bajando
          ? [textoDeLaDescarga(descarga.partes, locale), tx.bajandoNota]
          : [tx.falta, conDatos ? tx.datosMoviles : tx.faltaNota]
  const pct = descarga?.completa ? 100 : pctRef.current

  const panel = (
    <div style={capa} data-saga-anim="espera">
      <div style={{ ...FONDO_DE_BIENVENIDA.velo, position: 'fixed' }} />
      <div style={COLUMNA_DE_BIENVENIDA}>
        <div style={centro}>
          <CabeceraDeBienvenida nombre={nombre} foto={foto} linea={null} />
          <OpcionesDeEntrada
            linea={nombre ? `${tx.hola}, ${nombre}` : tx.hola}
            usuario={usuario}
            locale={locale}
            hayFoto={!!foto}
            cara={datosDeBienvenida().cara}
            alCambiarFoto={() => setFoto(fotoDelJugador(datosDeBienvenida().cara))}
          />

          <section style={cuenta}>
            <div style={antetitulo}>{tx.antetitulo}</div>
            <div style={cifrasFila} role="timer" aria-label={formatearFalta(faltan)}>
              {cifras(faltan).map(({ clave, valor }, i) => (
                <div key={clave} style={i > 0 ? { ...cifraCaja, borderLeft: '1px solid var(--s-borde)' } : cifraCaja}>
                  <strong style={cifraValor}>{valor}</strong>
                  <span style={cifraUnidad}>{tx.unidades[clave][valor === 1 ? 0 : 1]}</span>
                </div>
              ))}
            </div>
            <strong style={cuando}>{tx.empieza(dia, horaTexto)}</strong>
            <span style={nota}>{hora.fuente === 'movil' ? tx.horaDelMovil : tx.seAbreSola}</span>
          </section>

          {descarga ? (
            <div style={ESTILO_DE_LA_BARRA.bloque} data-saga-espera-descarga={descarga.completa ? 'completa' : bajando ? 'bajando' : 'falta'}>
              <div
                style={ESTILO_DE_LA_BARRA.pista}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                aria-valuetext={`${estado[0]} · ${pct} %`}
              >
                <div
                  style={{
                    ...ESTILO_DE_LA_BARRA.relleno,
                    transform: `translateX(${pct - 100}%)`,
                    background: descarga.completa ? 'var(--s-ok)' : descarga.sinEspacio ? 'var(--s-aviso)' : 'var(--s-acento)',
                  }}
                />
              </div>
              <div style={ESTILO_DE_LA_BARRA.fila}>
                <span>{estado[0]}</span>
                {bajando && pct > 0 ? <span style={ESTILO_DE_LA_BARRA.numero}>{pct} %</span> : null}
              </div>
              <span style={nota}>{estado[1]}</span>
              {conDatos && !bajando && !descarga.completa ? (
                <button type="button" className="saga-btn-secondary" onClick={descarga.onBajar}>
                  {tx.bajarAhora}
                </button>
              ) : null}
            </div>
          ) : null}

          {esIos() && !estaInstalada() ? <p style={aviso}>{tx.instalar}</p> : null}
          {avisarDeAbrirAntes(launchAtMs as number, hora.ms) ? <p style={aviso}>{tx.abrirAntes}</p> : null}
        </div>

        {tarjeta ? <div style={hueco} data-saga-carga-hueco data-saga-sin-entrada>{tarjeta}</div> : null}

        <div style={pie}>
          <div style={enlaces}>
            <button type="button" className="saga-toque" style={enlace} onClick={onOpenDownload}>
              {tx.repasar}
            </button>
            {salidaClave && !pideCodigo ? (
              <button type="button" className="saga-toque" style={enlace} onClick={() => setPideCodigo(true)}>
                {tx.tengoCodigo}
              </button>
            ) : null}
          </div>
          {salidaClave && pideCodigo ? (
            <form
              style={formulario}
              onSubmit={(evento) => {
                evento.preventDefault()
                void probarCodigo()
              }}
            >
              {/* El fallo va en el sitio de la pregunta: debajo del campo lo tapa el teclado. */}
              <label style={{ fontSize: 14, fontWeight: 700 }} htmlFor="saga-codigo-salida">
                {codigoEstado === 'mal' ? (
                  <span id="saga-codigo-salida-mal" role="alert" style={{ color: 'var(--s-aviso)' }}>
                    {tx.codigoMal}
                  </span>
                ) : (
                  tx.codigoPregunta
                )}
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="saga-codigo-salida"
                  inputMode="numeric"
                  autoComplete="off"
                  autoFocus
                  maxLength={9}
                  value={codigo}
                  aria-invalid={codigoEstado === 'mal' || undefined}
                  aria-describedby={codigoEstado === 'mal' ? 'saga-codigo-salida-mal' : undefined}
                  onChange={(evento) => {
                    setCodigo(evento.target.value)
                    setCodigoEstado('')
                  }}
                  style={campoDelCodigo}
                />
                <button
                  type="submit"
                  className="saga-btn-primary"
                  disabled={limpiarCodigo(codigo).length < 4 || codigoEstado === 'comprobando'}
                >
                  {codigoEstado === 'comprobando' ? tx.codigoComprobando : tx.codigoBoton}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </div>
      {/* La tarjeta es la misma que ya estaba en la carga: no vuelve a entrar, y va al ancho de la barra. */}
      <style>{`
        [data-saga-anim='espera'] [data-saga-anim='prep-tarjeta'] { animation: none !important; width: 100% !important; }
        [data-saga-anim='espera'] [data-saga-logo] { display: none !important; }
      `}</style>
    </div>
  )

  if (typeof document === 'undefined') return panel

  return createPortal(panel, document.body)
}

/** Opaca y con la foto del login, como la pantalla de carga. Por encima del juego y por debajo de «Prepararse». */
const capa: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 6500,
  overflowY: 'auto',
  background: FONDO_DE_BIENVENIDA.foto.background,
  color: 'var(--s-texto)',
}

const centro: CSSProperties = {
  ...SOBRE_LA_FOTO,
  width: '100%',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 16,
}

const cuenta: CSSProperties = {
  width: '100%',
  display: 'grid',
  gap: 8,
  justifyItems: 'center',
  textAlign: 'center',
}

const antetitulo: CSSProperties = {
  fontSize: 12,
  fontWeight: 900,
  letterSpacing: '.18em',
  color: 'var(--s-texto-2)',
}

// Tres columnas entre líneas finas, como la previsión de la carga: sin caja alrededor.
const cifrasFila: CSSProperties = {
  width: '100%',
  maxWidth: 330,
  display: 'grid',
  gridAutoFlow: 'column',
  gridAutoColumns: '1fr',
}

const cifraCaja: CSSProperties = { display: 'grid', justifyItems: 'center', gap: 4 }

const cifraValor: CSSProperties = {
  fontSize: 46,
  lineHeight: 1,
  fontWeight: 900,
  letterSpacing: '-.03em',
  fontVariantNumeric: 'tabular-nums',
}

const cifraUnidad: CSSProperties = { fontSize: 13, fontWeight: 700, color: 'var(--s-texto-2)' }

const cuando: CSSProperties = { fontSize: 16, lineHeight: 1.3, fontWeight: 800 }

const nota: CSSProperties = { fontSize: 13, lineHeight: 1.4, fontWeight: 600, color: 'var(--s-texto-2)' }

const aviso: CSSProperties = { ...nota, margin: 0, color: 'var(--s-aviso)' }

const hueco: CSSProperties = {
  width: '100%',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  justifyItems: 'center',
  paddingTop: 14,
}

const pie: CSSProperties = { ...SOBRE_LA_FOTO, width: '100%', paddingTop: 8 }

const enlaces: CSSProperties = { display: 'flex', flexWrap: 'wrap', justifyContent: 'center' }

const formulario: CSSProperties = { display: 'grid', gap: 8, paddingTop: 4 }

const campoDelCodigo: CSSProperties = {
  flex: 1,
  minWidth: 0,
  minHeight: 46,
  padding: '0 12px',
  borderRadius: 'var(--saga-radio-control)',
  border: '1px solid var(--s-borde)',
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  fontSize: 20,
  letterSpacing: '.15em',
  textAlign: 'center',
}
