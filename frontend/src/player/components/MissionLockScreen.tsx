import { useEffect, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../../i18n/useI18n'
import {
  horaDelServidorAhora,
  leerMuestraDeReloj,
  registrarHoraDelServidor,
  ZONA_DE_LA_MISION,
} from '../offline/relojDelServidor'
import { esIos, estaInstalada } from '../offline/almacenamiento'
import { useCubreElMapa } from '../hooks/useCubreElMapa'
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
  mobile: boolean
  displayName?: string
  /** Se llama UNA vez, en el momento exacto en que deja de estar bloqueado. */
  onUnlocked: () => void
  /** Abre el panel de "antes de salir" -descarga offline y permisos-, que
   * sigue funcionando igual esté bloqueada la misión o no. */
  onOpenDownload: () => void
  /**
   * 27/11 (apagado por defecto, `aviso_listo_para_el_dia`): la app, la misión y el mapa están guardados y comprobados
   * en este móvil. Con él la cortina dice «Listo para el día» en vez de pedir que se prepare.
   */
  listo?: boolean
  /**
   * 04/12: sal y huella del código de salida (de /api/config). Con ella la cortina ofrece «¿Os han dado el código de
   * salida?»: el organizador lo dice en voz alta y la misión se abre en este móvil sin red (ver offline/salidaLocal.ts).
   */
  salidaClave?: ClaveDeSalida | null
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
    titulo: 'La misión empieza el',
    saludo: (nombre: string) => `Hola, ${nombre}`,
    explicacion:
      'Ya puedes prepararte: descarga la misión para jugar sin cobertura y concede los permisos. El mapa y los retos se abren solos en cuanto llegue la hora.',
    prepararse: 'Prepararse antes de salir',
    horaDelMovil: 'Contando con la hora de este móvil (no hay una hora reciente del servidor).',
    listo: 'Listo para el día: todo está en el móvil',
    listoExplicacion: 'Ese día ábrela aunque no haya cobertura: el mapa, los retos y tu personaje ya están guardados.',
    abrirAntes: 'Ábrela al menos una vez al mes hasta el día: el acceso caduca a los 30 días sin usarla.',
    instalar:
      'En iPhone, prepárate desde el icono: en Safari toca Compartir › Añadir a pantalla de inicio y ábrela desde ahí. Lo descargado en Safari se borra a los 7 días sin abrirla.',
    repasar: 'Volver a comprobar',
    codigoPregunta: '¿El organizador ha dado la salida? Escribe el código que dice en voz alta:',
    codigoBoton: 'Empezar',
    codigoMal: 'Ese no es el código de salida. Pídeselo otra vez al organizador.',
    codigoComprobando: 'Comprobando…',
    lugar: 'es-ES',
  },
  gl: {
    antetitulo: 'AÍNDA NON TOCA',
    titulo: 'A misión empeza o',
    saludo: (nombre: string) => `Ola, ${nombre}`,
    explicacion:
      'Xa podes prepararte: descarga a misión para xogar sen cobertura e concede os permisos. O mapa e os retos ábrense sós en canto chegue a hora.',
    prepararse: 'Prepararse antes de saír',
    horaDelMovil: 'Contando coa hora deste móbil (non hai unha hora recente do servidor).',
    listo: 'Listo para o día: todo está no móbil',
    listoExplicacion: 'Ese día ábrea aínda que non haxa cobertura: o mapa, os retos e o teu personaxe xa están gardados.',
    abrirAntes: 'Ábrea polo menos unha vez ao mes ata o día: o acceso caduca aos 30 días sen usala.',
    instalar:
      'No iPhone, prepárate desde a icona: en Safari toca Compartir › Engadir á pantalla de inicio e ábrea desde aí. O descargado en Safari bórrase aos 7 días sen abrila.',
    repasar: 'Volver a comprobar',
    codigoPregunta: 'O organizador deu a saída? Escribe o código que di en voz alta:',
    codigoBoton: 'Comezar',
    codigoMal: 'Ese non é o código de saída. Pídello outra vez ao organizador.',
    codigoComprobando: 'Comprobando…',
    lugar: 'gl-ES',
  },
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

/**
 * Cortina de "aún no toca", entre el login y el mapa.
 *
 * Deja preparar todo -descargar la misión offline, dar los permisos de GPS,
 * cámara y movimiento- pero tapa el mapa y los nodos hasta la fecha que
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
  mobile,
  displayName,
  onUnlocked,
  onOpenDownload,
  listo,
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
  const desbloqueada = launchAtMs === null || faltan <= 0 || conCodigo
  // 24/12: tapa la pantalla entera; sin decirlo, el mapa seguía latiendo debajo toda la espera (batería).
  useCubreElMapa(!desbloqueada)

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

  useEffect(() => {
    if (desbloqueada) onUnlocked()
    // Sólo importa el momento en que pasa a true: no hay que repetir la
    // llamada en cada segundo que ya está desbloqueada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desbloqueada])

  if (desbloqueada) return null

  const fecha = new Date(launchAtMs as number)
  const fechaTexto = fecha.toLocaleString(tx.lugar, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: ZONA_DE_LA_MISION,
  })

  const panel = (
    <div style={capa}>
      <section className="saga-glass-panel" style={tarjeta(mobile)}>
        <div style={antetitulo}>{tx.antetitulo}</div>
        <strong style={titulo}>{tx.titulo}</strong>
        <div style={fechaEstilo}>{fechaTexto}</div>
        <div style={contador}>{formatearFalta(faltan)}</div>
        {displayName ? <div style={saudo}>{tx.saludo(displayName)}</div> : null}
        {hora.fuente === 'movil' ? <div style={notaDeReloj}>{tx.horaDelMovil}</div> : null}
        {listo ? (
          <>
            <strong style={titulo}>{tx.listo}</strong>
            <p style={explicacion}>{tx.listoExplicacion}</p>
          </>
        ) : (
          <p style={explicacion}>{tx.explicacion}</p>
        )}
        {avisarDeAbrirAntes(launchAtMs as number, hora.ms) ? <p style={explicacion}>{tx.abrirAntes}</p> : null}
        {esIos() && !estaInstalada() ? <p style={explicacion}>{tx.instalar}</p> : null}
        <button type="button" className="saga-toque" style={boton} onClick={onOpenDownload}>
          {listo ? tx.repasar : tx.prepararse}
        </button>
        {salidaClave ? (
          <form
            style={{ display: 'grid', gap: 6, width: '100%', marginTop: 10 }}
            onSubmit={(evento) => {
              evento.preventDefault()
              void probarCodigo()
            }}
          >
            <label style={explicacion} htmlFor="saga-codigo-salida">
              {tx.codigoPregunta}
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="saga-codigo-salida"
                inputMode="numeric"
                autoComplete="off"
                maxLength={9}
                value={codigo}
                onChange={(evento) => {
                  setCodigo(evento.target.value)
                  setCodigoEstado('')
                }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 12,
                  border: '1px solid var(--theme-hairline)',
                  background: 'transparent',
                  color: 'inherit',
                  font: 'inherit',
                  fontSize: 20,
                  letterSpacing: '.15em',
                  textAlign: 'center',
                }}
              />
              <button
                type="submit"
                className="saga-toque"
                style={boton}
                disabled={limpiarCodigo(codigo).length < 4 || codigoEstado === 'comprobando'}
              >
                {codigoEstado === 'comprobando' ? tx.codigoComprobando : tx.codigoBoton}
              </button>
            </div>
            {codigoEstado === 'mal' ? (
              <small role="alert" style={{ color: 'var(--s-error)' }}>
                {tx.codigoMal}
              </small>
            ) : null}
          </form>
        ) : null}
      </section>
    </div>
  )

  if (typeof document === 'undefined') return panel

  return createPortal(panel, document.body)
}

const capa: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 6500,
  display: 'grid',
  placeItems: 'center',
  padding: 16,
  background: 'radial-gradient(circle at 50% 38%, rgba(0,0,0,.55), rgba(0,0,0,.82))',
  backdropFilter: 'var(--theme-blur)',
  WebkitBackdropFilter: 'var(--theme-blur)',
}

function tarjeta(mobile: boolean): CSSProperties {
  return {
    width: mobile ? 'min(100%, 360px)' : 'min(100%, 420px)',
    display: 'grid',
    gap: 8,
    padding: '24px 20px',
    textAlign: 'center',
    justifyItems: 'center',
    color: 'var(--theme-text)',
    borderRadius: 'var(--theme-radius-panel)',
    background: 'var(--theme-card)',
    border: '1px solid var(--theme-hairline)',
    backdropFilter: 'var(--theme-blur)',
    WebkitBackdropFilter: 'var(--theme-blur)',
    boxShadow:
      'inset 0 1px 0 rgba(255,255,255,.24), 0 26px 60px rgba(var(--theme-ink-deep), .55)',
  }
}

const antetitulo: CSSProperties = {
  fontSize: 10,
  fontWeight: 900,
  letterSpacing: '.2em',
  color: 'rgb(var(--theme-info-soft))',
}

const titulo: CSSProperties = {
  fontSize: 16,
  fontWeight: 800,
}

const fechaEstilo: CSSProperties = {
  fontSize: 15,
  fontWeight: 700,
  textTransform: 'capitalize',
  color: 'var(--theme-text)',
}

const contador: CSSProperties = {
  marginTop: 6,
  fontSize: 30,
  fontWeight: 900,
  fontVariantNumeric: 'tabular-nums',
  letterSpacing: '-.02em',
}

const notaDeReloj: CSSProperties = {
  fontSize: 11,
  opacity: 0.6,
  maxWidth: 280,
}

const saudo: CSSProperties = {
  marginTop: 4,
  fontSize: 12.5,
  opacity: 0.85,
}

const explicacion: CSSProperties = {
  marginTop: 8,
  fontSize: 12.5,
  lineHeight: 1.4,
  color: 'var(--s-texto-2)',
}

const boton: CSSProperties = {
  marginTop: 10,
  minHeight: 40,
  padding: '0 18px',
  borderRadius: 'var(--theme-radius-pill)',
  border: '1px solid rgba(var(--theme-info-soft), .55)',
  background: 'linear-gradient(180deg,rgba(var(--theme-info), .92),rgba(var(--theme-info-deep), .92))',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,.3), 0 6px 16px rgba(2,132,199,.35)',
  color: '#fff',
  fontSize: 13,
  fontWeight: 850,
  cursor: 'pointer',
}
