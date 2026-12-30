import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useI18n } from '../../i18n/useI18n'
import { fetchConLimite } from '../offline/peticiones'
import { sinCoberturaAhora } from '../offline/redEstado'
import { pizarra } from './pizarra'
import { usePresencia, useValorCongelado } from '../ui/movimiento'
import { EnCarril } from '../ui/CarrilDeAvisos'
import { PRIORIDAD_EN_CARRIL } from '../ui/logicaCarrilDeAvisos'

/**
 * El tiempo en la zona de la misión (`/api/tiempo`, ver
 * backend/app/runtime/integraciones/tiempo.py). 27/11: la tarjeta ya no lleva marca («servido por …»):
 *
 *  - `TiempoDelJuego`: un chip discreto en el mapa (cielo, temperatura, viento)
 *    y un aviso si viene lluvia fuerte, tormenta o viento fuerte.
 *  - `PrevisionDePartida`: las próximas horas, para la pantalla de carga.
 *
 * El servicio es de la estación también fuera de su zona (fuera de Galicia):
 * allí se sirve la previsión de la zona de la misión, y la marca sigue siendo
 * la protagonista. La previsión por horas sale de Open-Meteo, y se dice en
 * pequeño.
 *
 * Con la piel de SAGA, no una propia: iconos de trazo (PlayerIcons.tsx, nada
 * de emoji, que el organizador ya rechazó en los botones), tarjeta sólida del tema como
 * la de permisos y el chip con el mismo halo y alto que los botones redondos.
 *
 * Sin red se enseña lo último guardado en el móvil, con su hora. Si el servidor
 * no tiene tiempo (sin fuentes configuradas), no se enseña nada.
 */

type Cielo = 'despejado' | 'nubes' | 'niebla' | 'llovizna' | 'lluvia' | 'nieve' | 'tormenta'

interface Hora {
  hora: number
  temp: number | null
  cielo: Cielo | null
  prob_lluvia: number | null
  lluvia_mm: number | null
  racha: number | null
  /** 15/12: viento medio y dirección de cada hora (un servidor viejo no los manda). */
  viento?: number | null
  dir?: number | null
  /** 22/12: es de noche a esa hora: despejado es una luna. */
  noche?: boolean
}

interface AvisoDelTiempo {
  tipo: 'lluvia' | 'tormenta' | 'viento'
  en_min: number
}

interface Tiempo {
  disponible: true
  actualizado: number
  fuente: string
  /** 15/12: quién contestó («estacion», «modelo»); un servidor viejo sólo manda `fuente`. */
  fuentes?: string[]
  marca?: string
  ahora: {
    temp: number | null
    viento: number | null
    racha: number | null
    dir: number | null
    cielo: Cielo | null
    noche?: boolean
  } | null
  horas: Hora[]
  avisos: AvisoDelTiempo[]
}

const CLAVE = 'saga_tiempo_v1'
const CADA_MS = 20 * 60_000
/** Pasado esto el chip enseña la hora del dato: puede no ser lo que hace ahora. */
const VIEJO_MS = 30 * 60_000
/** Pasado esto no queda ninguna hora de su previsión (son seis). */
const CADUCA_MS = 6 * 3600_000
/** Un aviso de hace más de hora y media ya no dice nada útil. */
const AVISOS_CADUCAN_MS = 90 * 60_000
/** Una hora «llueve» en la previsión si moja al menos la mitad de los modelos y su mediana cuenta (mm); si falta uno de los dos datos, vale el otro. */
const PROB_DE_LLUVIA = 50
const MM_DE_LLUVIA = 0.2

const TEXTOS = {
  es: {
    rumbos: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
    lluvia: (min: number) =>
      min <= 5 ? 'Lluvia fuerte ya: busca refugio' : `Lluvia en ${min} min: busca refugio`,
    tormenta: (min: number) =>
      min <= 5
        ? 'Tormenta encima: baja de zonas altas y busca refugio'
        : `Tormenta en ${min} min: baja de zonas altas y busca refugio`,
    viento: (min: number) =>
      min <= 5
        ? 'Viento fuerte: cuidado en zonas altas'
        : `Viento fuerte en ${min} min: cuidado en zonas altas`,
    entendido: 'Entendido',
    aLas: (hora: string) => `a las ${hora}`,
    prevision: 'Tiempo para la partida',
    datoDe: (hora: string) => `Datos de las ${hora}`,
    ofrecidoPor: (quien: string) => `Ofrecido por ${quien}`,
    chip: 'Tiempo en la zona de la misión',
    lluviaAhora: 'Lluvia ahora',
    lluviaA: (h: number) => `Lluvia a las ${h}h`,
    sinLluviaHasta: (h: number) => `Sin lluvia hasta las ${h}h`,
    vientoDe: (rumbo: string, v: number) => `Viento ${rumbo} ${v} km/h`.replace('  ', ' '),
    rachas: (r: number) => `rachas ${r}`,
    vientoRumbo: (rumbo: string) => `Viento ${rumbo}`.trim(),
    probLluvia: 'Prob. de lluvia',
    etiqueta: {
      lluvia: (min: number) => (min <= 5 ? 'Lluvia fuerte ya' : `Lluvia en ${min} min`),
      tormenta: (min: number) => (min <= 5 ? 'Tormenta encima' : `Tormenta en ${min} min`),
      viento: (min: number) => (min <= 5 ? 'Viento fuerte' : `Viento fuerte en ${min} min`),
    },
  },
  gl: {
    rumbos: ['N', 'NE', 'L', 'SL', 'S', 'SO', 'O', 'NO'],
    lluvia: (min: number) =>
      min <= 5 ? 'Choiva forte xa: busca refuxio' : `Choiva en ${min} min: busca refuxio`,
    tormenta: (min: number) =>
      min <= 5
        ? 'Treboada enriba: baixa das zonas altas e busca refuxio'
        : `Treboada en ${min} min: baixa das zonas altas e busca refuxio`,
    viento: (min: number) =>
      min <= 5
        ? 'Vento forte: coidado nas zonas altas'
        : `Vento forte en ${min} min: coidado nas zonas altas`,
    entendido: 'Entendido',
    aLas: (hora: string) => `ás ${hora}`,
    prevision: 'Tempo para a partida',
    datoDe: (hora: string) => `Datos das ${hora}`,
    ofrecidoPor: (quien: string) => `Ofrecido por ${quien}`,
    chip: 'Tempo na zona da misión',
    lluviaAhora: 'Choiva agora',
    lluviaA: (h: number) => `Choiva ás ${h}h`,
    sinLluviaHasta: (h: number) => `Sen choiva ata as ${h}h`,
    vientoDe: (rumbo: string, v: number) => `Vento ${rumbo} ${v} km/h`.replace('  ', ' '),
    rachas: (r: number) => `refachos ${r}`,
    vientoRumbo: (rumbo: string) => `Vento ${rumbo}`.trim(),
    probLluvia: 'Prob. de choiva',
    etiqueta: {
      lluvia: (min: number) => (min <= 5 ? 'Choiva forte xa' : `Choiva en ${min} min`),
      tormenta: (min: number) => (min <= 5 ? 'Treboada enriba' : `Treboada en ${min} min`),
      viento: (min: number) => (min <= 5 ? 'Vento forte' : `Vento forte en ${min} min`),
    },
  },
}

/* ------------------------------------------------------------------ *
 * Iconos de trazo, como los de PlayerIcons.tsx (1.8 px, sin relleno).
 * Sólo dos toques de color, para leerlos de un vistazo: el sol y el rayo
 * en ámbar, el agua en el azul claro del tema.
 * ------------------------------------------------------------------ */

const AMBAR = '#fcd34d'
const AGUA = 'rgb(var(--theme-info-soft))'

const trazo = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

/** Nube alta, para las que llevan algo debajo (lluvia, nieve, rayo). */
const NUBE_ALTA = 'M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25'

function Svg({ size, children }: { size: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} {...trazo} aria-hidden="true" style={{ flex: 'none' }}>
      {children}
    </svg>
  )
}

function IconoCielo({ cielo, noche = false, size = 20 }: { cielo: Cielo | null; noche?: boolean; size?: number }) {
  switch (cielo) {
    case 'despejado':
      return noche ? (
        <Svg size={size}>
          <path stroke={AMBAR} d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z" />
        </Svg>
      ) : (
        <Svg size={size}>
          <g stroke={AMBAR}>
            <circle cx="12" cy="12" r="4.2" />
            <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
          </g>
        </Svg>
      )
    case 'nubes':
      return (
        <Svg size={size}>
          <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10Z" />
        </Svg>
      )
    case 'niebla':
      return (
        <Svg size={size}>
          <path d="M4 8h16M2.5 12h19M5 16h14M8 20h8" />
        </Svg>
      )
    case 'llovizna':
      return (
        <Svg size={size}>
          <path d={NUBE_ALTA} />
          <path stroke={AGUA} d="M8 19v1.5M12 21v1.5M16 19v1.5M8 14v1.5M16 14v1.5M12 16v1.5" />
        </Svg>
      )
    case 'lluvia':
      return (
        <Svg size={size}>
          <path d={NUBE_ALTA} />
          <path stroke={AGUA} d="M8 13v8M12 15v8M16 13v8" />
        </Svg>
      )
    case 'nieve':
      return (
        <Svg size={size}>
          <path d={NUBE_ALTA} />
          <path d="M8 16h.01M8 20h.01M12 18h.01M12 22h.01M16 16h.01M16 20h.01" strokeWidth={2.6} />
        </Svg>
      )
    case 'tormenta':
      return (
        <Svg size={size}>
          <path d="M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9" />
          <path stroke={AMBAR} d="M13 11l-4 6h6l-4 6" />
        </Svg>
      )
    default:
      return (
        <Svg size={size}>
          <path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0Z" />
        </Svg>
      )
  }
}

function IconoViento({ size = 14 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M9.6 4.6A2 2 0 1 1 11 8H2M12.6 19.4A2 2 0 1 0 14 16H2M17.7 7.7A2.5 2.5 0 1 1 19.5 12H2" />
    </Svg>
  )
}

function IconoAviso({ tipo, size = 16 }: { tipo: AvisoDelTiempo['tipo']; size?: number }) {
  return tipo === 'viento' ? (
    <IconoViento size={size} />
  ) : (
    <IconoCielo cielo={tipo} size={size} />
  )
}

function leerGuardado(): Tiempo | null {
  try {
    const crudo = JSON.parse(localStorage.getItem(CLAVE) || 'null')
    return crudo && crudo.disponible === true && typeof crudo.actualizado === 'number'
      ? (crudo as Tiempo)
      : null
  } catch {
    return null
  }
}

/** 11/12: lo último que llegó, en memoria: una tarjeta que se monta de nuevo (la carga, el velo) sale ya con el tiempo puesto. */
let ultimoTiempo: Tiempo | null = null

/**
 * 23/12: de lo guardado, sólo lo que queda por venir. La previsión de ayer salía entera al abrir («Choiva ás 18h», sin decir que eran las de ayer)
 * hasta que contestaba la red, y sin cobertura se quedaba. A las 6 h ya no queda ninguna hora suya: nada.
 */
export function loVigente(tiempo: Tiempo | null, ahora = Date.now()): Tiempo | null {
  if (!tiempo || ahora - tiempo.actualizado > CADUCA_MS) return null
  const horas = tiempo.horas?.filter((h) => h.hora + 3600_000 > ahora)
  return horas?.length === tiempo.horas?.length ? tiempo : { ...tiempo, horas }
}

function useTiempo(): Tiempo | null {
  const [tiempo, setTiempo] = useState<Tiempo | null>(() => ultimoTiempo ?? leerGuardado())

  useEffect(() => {
    let vivo = true
    let ultimo = 0
    const pedir = async () => {
      // 25/10: un chip que nadie mira (pantalla apagada) o sin cobertura no pide nada; al volver se actualiza si toca.
      if (ultimo && (document.visibilityState !== 'visible' || sinCoberturaAhora())) return
      ultimo = Date.now()
      try {
        const respuesta = await fetchConLimite(
          '/api/tiempo',
          { cache: 'no-store', credentials: 'same-origin' },
          8000
        )
        if (!respuesta.ok || !vivo) return
        const datos = await respuesta.json()
        if (!vivo) return
        if (datos?.disponible === true) {
          ultimoTiempo = datos as Tiempo
          setTiempo(datos as Tiempo)
          try {
            localStorage.setItem(CLAVE, JSON.stringify(datos))
          } catch {
            /* sin sitio: se queda sólo en memoria */
          }
        } else {
          // El servidor dice que no hay tiempo (apagado o sin zona): no se enseña lo viejo.
          ultimoTiempo = null
          setTiempo(null)
          try {
            localStorage.removeItem(CLAVE)
          } catch {
            /* nada */
          }
        }
      } catch {
        /* sin red: vale lo guardado */
      }
    }
    void pedir()
    const id = window.setInterval(() => void pedir(), CADA_MS)
    const alVolver = () => {
      if (document.visibilityState === 'visible' && Date.now() - ultimo >= CADA_MS) void pedir()
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      vivo = false
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [])

  return loVigente(tiempo)
}

function useTextos() {
  const { locale } = useI18n()
  return TEXTOS[locale]
}

function horaCorta(ms: number) {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function rumbo(grados: number | null | undefined, rumbos: string[]) {
  if (grados === null || grados === undefined || !Number.isFinite(grados)) return ''
  return rumbos[Math.round((((grados % 360) + 360) % 360) / 45) % 8]
}

/** «12 km/h SO», o «12–30 km/h SO» si las rachas pasan bastante del viento medio. */
function textoDeViento(
  a: { viento: number | null; racha: number | null; dir: number | null },
  rumbos: string[]
) {
  if (a.viento === null) return ''
  const racha = a.racha !== null && a.racha > a.viento + 5 ? `–${Math.round(a.racha)}` : ''
  return `${Math.round(a.viento)}${racha} km/h ${rumbo(a.dir, rumbos)}`.trim()
}

/** Los avisos que siguen valiendo, con los minutos contados desde AHORA. */
function avisosVigentes(tiempo: Tiempo, ahora: number): AvisoDelTiempo[] {
  const pasado = ahora - tiempo.actualizado
  if (pasado > AVISOS_CADUCAN_MS) return []
  return (tiempo.avisos || []).map((aviso) => ({
    ...aviso,
    en_min: Math.max(0, Math.round(aviso.en_min - pasado / 60_000)),
  }))
}

export function TiempoDelJuego({ mobile }: { mobile: boolean }) {
  const tiempo = useTiempo()
  const tx = useTextos()
  const [cerrados, setCerrados] = useState<string[]>([])
  const [ahora, setAhora] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const claveDe = (a: AvisoDelTiempo) => `${a.tipo}:${tiempo?.actualizado}`
  const avisos = tiempo ? avisosVigentes(tiempo, ahora).filter((a) => !cerrados.includes(claveDe(a))) : []
  const aviso = avisos[0]
  // 21/11: el aviso entra y SALE con `.saga-aviso` (al pulsar «Entendido» se borraba en seco). Mientras sale se sigue
  // viendo el mismo, que sigue en la lista sin filtrar.
  const presencia = usePresencia(Boolean(aviso))
  const claveVista = useValorCongelado(aviso ? claveDe(aviso) : '', Boolean(aviso))

  if (!tiempo) return null

  const actual = tiempo.ahora
  const viejo = ahora - tiempo.actualizado > VIEJO_MS
  const chip =
    actual && actual.temp !== null ? (
      <div style={estiloChip(mobile)} role="status" aria-label={tx.chip} data-saga-tiempo="chip">
        <span style={{ color: CIELO_MC, display: 'inline-flex' }}>
          <IconoCielo cielo={actual.cielo} noche={actual.noche} size={15} />
        </span>
        <b style={chipTemp}>{Math.round(actual.temp)}°</b>
        {actual.viento !== null ? (
          <span style={{ ...chipViento, ...chipSeparado }}>
            <span style={{ color: CIELO_MC, display: 'inline-flex' }}>
              <IconoViento size={12} />
            </span>
            {textoDeViento(actual, tx.rumbos)}
          </span>
        ) : null}
        {viejo ? (
          <span style={{ ...chipViento, ...chipSeparado }}>
            {tx.aLas(horaCorta(tiempo.actualizado))}
          </span>
        ) : null}
      </div>
    ) : null

  const avisoVisto = aviso ?? avisosVigentes(tiempo, ahora).find((a) => claveDe(a) === claveVista)
  const banner = presencia.montada && avisoVisto ? (
    <div
      className="saga-aviso"
      data-estado={presencia.estado}
      data-animando={presencia.animando ? 'true' : 'false'}
      onTransitionEnd={presencia.alTerminar}
      style={estiloAviso(mobile)}
      role="alert"
      data-saga-tiempo="aviso"
    >
      <span style={avisoIcono}>
        <IconoAviso tipo={avisoVisto.tipo} size={18} />
      </span>
      <div style={{ display: 'grid', gap: 2, minWidth: 0 }}>
        <strong style={{ fontSize: 13.5, lineHeight: 1.3, color: 'var(--s-texto)' }}>
          {tx[avisoVisto.tipo](avisoVisto.en_min)}
        </strong>
        {viejo ? (
          <span style={{ fontSize: 12, color: 'rgb(var(--theme-line))' }}>
            {tx.datoDe(horaCorta(tiempo.actualizado))}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        className="saga-toque"
        style={botonAviso}
        onClick={() => setCerrados((lista) => [...lista, claveDe(avisoVisto)])}
      >
        {tx.entendido}
      </button>
    </div>
  ) : null

  // Dentro de la capa del jugador, para quedar SIEMPRE por debajo de la carga, la cámara, las hojas, los minijuegos y
  // los menús (que van encima). 30/11: el aviso, en el carril de avisos (el carril también está en esa capa).
  return (
    <>
      {chip}
      {banner ? (
        <EnCarril id="tiempo" prioridad={PRIORIDAD_EN_CARRIL.tiempo}>
          {banner}
        </EnCarril>
      ) : null}
    </>
  )
}

/** ¿Llueve en esta hora? 23/12 («pone choiva ás 18 y no va a llover»): la mitad de los modelos moja y con agua que se note (la regla de la web de la estación). */
function llueve(h: Pick<Hora, 'lluvia_mm' | 'prob_lluvia'>) {
  if (h.prob_lluvia == null && h.lluvia_mm == null) return false
  return (h.prob_lluvia ?? 100) >= PROB_DE_LLUVIA && (h.lluvia_mm ?? MM_DE_LLUVIA) >= MM_DE_LLUVIA
}

function mm(valor: number) {
  return valor < 1 ? `${valor.toFixed(1).replace('.', ',')} mm` : `${Math.round(valor)} mm`
}

/**
 * 15/12 (propuesta A): lo de arriba de la tarjeta, calculado aquí con las horas del servidor. `lluvia`: cuándo empieza a
 * llover y cuánto cae en las horas a la vista (o la probabilidad, si no se espera agua medible), o hasta cuándo no llueve.
 * `viento`: el de la hora con más rachas (si el servidor no manda viento por horas, el de ahora). `credito`: quién lo
 * ofrece; la marca sólo cuando la estación aportó.
 */
export function resumenDePrevision(tiempo: Tiempo | null, locale: keyof typeof TEXTOS) {
  const tx = TEXTOS[locale]
  const horas = tiempo?.horas ?? []
  let lluvia = ''
  const primera = horas.findIndex(llueve)
  if (primera >= 0) {
    const total = horas.reduce((suma, h) => suma + (h.lluvia_mm ?? 0), 0)
    const prob = Math.max(...horas.map((h) => h.prob_lluvia ?? 0))
    const cuanto = total >= 0.1 ? mm(total) : prob > 0 ? `${Math.round(prob)}%` : ''
    lluvia = [primera === 0 ? tx.lluviaAhora : tx.lluviaA(new Date(horas[primera].hora).getHours()), cuanto]
      .filter(Boolean)
      .join(' · ')
  } else if (horas.length) {
    lluvia = tx.sinLluviaHasta((new Date(horas[horas.length - 1].hora).getHours() + 1) % 24)
  }

  const conViento = horas.filter((h) => h.viento !== null && h.viento !== undefined)
  const fuerte = conViento.length
    ? conViento.reduce((a, b) => ((b.racha ?? b.viento ?? 0) > (a.racha ?? a.viento ?? 0) ? b : a))
    : tiempo?.ahora
  let viento = ''
  if (fuerte && fuerte.viento !== null && fuerte.viento !== undefined) {
    const v = Math.round(fuerte.viento)
    const r = fuerte.racha !== null && fuerte.racha !== undefined && fuerte.racha > fuerte.viento + 5 ? Math.round(fuerte.racha) : null
    viento = [tx.vientoDe(rumbo(fuerte.dir, tx.rumbos), v), r !== null ? tx.rachas(r) : ''].filter(Boolean).join(', ')
  }

  const fuentes = tiempo?.fuentes ?? (tiempo ? [tiempo.fuente, ...(horas.length ? ['modelo'] : [])] : [])
  const marca = (tiempo?.marca || '').trim()
  // 16/12 (el dueño: «debe poner ofrecido por la marca de la web del tiempo, no OpenMeteo»): el crédito es la MARCA del servidor (`SAGA_TIEMPO_MARCA`, se pone al desplegar: el
  // nombre no va en el repositorio) tanto si contestó la estación como el modelo; sin marca configurada, Open-Meteo (CC BY, también citado en los créditos del mapa).
  const quien = marca && (fuentes.includes('estacion') || fuentes.includes('modelo')) ? marca : fuentes.includes('modelo') ? 'Open-Meteo' : ''
  return { lluvia, llueve: primera >= 0, viento, credito: quien ? tx.ofrecidoPor(quien) : '' }
}

/**
 * 16/12 (el dueño elige la opción B, que sustituye a las 6 columnas por hora de la A): dos casillas con la cifra grande y el texto pequeño debajo: la lluvia (lo que más cae por hora en
 * las horas a la vista: «0,7 mm/h»; sin agua medible, la probabilidad; seco, «0») y el viento de la hora con más rachas («12 km/h»,
 * «Viento SO, rachas 30»). Sin dato, «—».
 */
export function casillasDePrevision(tiempo: Tiempo | null, locale: keyof typeof TEXTOS) {
  const tx = TEXTOS[locale]
  const horas = tiempo?.horas ?? []
  let lluvia = { cifra: '—', unidad: '', texto: '', llueve: false }
  if (horas.length) {
    const mojada = horas.findIndex(llueve)
    const cuando = (k: number) => (k === 0 ? tx.lluviaAhora : tx.lluviaA(new Date(horas[k].hora).getHours()))
    // La hora es la de la primera gota y la cifra, lo que más cae en una hora de las que llueve.
    const agua = Math.max(0, ...horas.filter(llueve).map((h) => h.lluvia_mm ?? 0))
    if (agua >= 0.1) lluvia = { cifra: agua.toFixed(1).replace('.', ','), unidad: 'mm/h', texto: cuando(mojada), llueve: true }
    else if (mojada >= 0) lluvia = { cifra: `${Math.round(Math.max(...horas.map((h) => h.prob_lluvia ?? 0)))}`, unidad: '%', texto: tx.probLluvia, llueve: true }
    else lluvia = { cifra: '0', unidad: 'mm/h', texto: tx.sinLluviaHasta((new Date(horas[horas.length - 1].hora).getHours() + 1) % 24), llueve: false }
  }
  const conViento = horas.filter((h) => h.viento !== null && h.viento !== undefined)
  const fuerte = conViento.length ? conViento.reduce((a, b) => ((b.racha ?? b.viento ?? 0) > (a.racha ?? a.viento ?? 0) ? b : a)) : tiempo?.ahora
  let viento = { cifra: '—', unidad: '', texto: '' }
  if (fuerte && fuerte.viento !== null && fuerte.viento !== undefined) {
    const r = fuerte.racha !== null && fuerte.racha !== undefined && fuerte.racha > fuerte.viento + 5 ? Math.round(fuerte.racha) : null
    viento = { cifra: `${Math.round(fuerte.viento)}`, unidad: 'km/h', texto: [tx.vientoRumbo(rumbo(fuerte.dir, tx.rumbos)), r !== null ? tx.rachas(r) : ''].filter(Boolean).join(', ') }
  }
  return { lluvia, viento }
}

/**
 * La previsión de la pantalla de carga: UNA sola forma, la misma desde el primer fotograma hasta entrar.
 *
 * 14/12 (iPhone: «aparece el tiempo, de repente desaparece, pone "Todo descargado" y pide permisos: brusco»): tenía dos
 * tamaños y no existía hasta llegar el dato. Ahora siempre el mismo marco; mientras no hay dato, las horas y «—».
 * 15/12 (propuesta A, elegida por el dueño): arriba lo importante (la lluvia y, a la derecha, el viento) y debajo 6
 * columnas: hora, cielo de esa hora y temperatura (en el azul del tema si llueve). El pie, «Ofrecido por …», en la esquina
 * y fuera del flujo: llegar el dato, cambiar de lluvia o dejar de ser viejo no cambia su alto.
 */
export function PrevisionDePartida() {
  const tiempo = useTiempo()
  const { locale } = useI18n()
  const tx = TEXTOS[locale]
  const ahora = Date.now()
  const avisos = tiempo ? avisosVigentes(tiempo, ahora) : []
  const viejo = Boolean(tiempo) && ahora - tiempo!.actualizado > VIEJO_MS
  const resumen = resumenDePrevision(tiempo, locale)

  const etiquetas = avisos.length ? (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {avisos.map((aviso) => (
        <span key={aviso.tipo} style={etiquetaAviso} data-saga-tiempo-aviso={aviso.tipo}>
          <IconoAviso tipo={aviso.tipo} size={13} />
          {tx.etiqueta[aviso.tipo](aviso.en_min)}
        </span>
      ))}
    </div>
  ) : null

  const casillas = casillasDePrevision(tiempo, locale)
  // 21/12 (el dueño, iPhone: «no muestra el tiempo por horas, 10, 12…, sólo choiva y vento; eso no me gusta»): vuelven las 6 columnas. Sin dato, las
  // mismas columnas con «—»: el alto no cambia al llegar.
  const horasDe: Hora[] = tiempo?.horas?.length
    ? tiempo.horas
    : Array.from({ length: 6 }, (_, i) => ({ hora: ahora + i * 3600_000, temp: null, cielo: null, prob_lluvia: null, lluvia_mm: null, racha: null }))
  const horas = horasDe.map((hora) => {
    const mojada = llueve(hora)
    const cielo = hora.cielo ?? (mojada ? 'lluvia' : null)
    return (
      <div key={hora.hora} style={celda} data-saga-tiempo-hora>
        <span style={horaEstilo}>{new Date(hora.hora).getHours()}h</span>
        {cielo ? <IconoCielo cielo={cielo} noche={hora.noche} size={19} /> : <span style={{ width: 19, height: 19 }} />}
        <b style={mojada ? { ...tempEstilo, color: AGUA } : tempEstilo}>
          {hora.temp !== null && hora.temp !== undefined ? `${Math.round(hora.temp)}°` : '—'}
        </b>
      </div>
    )
  })
  return (
    <section
      // 28/12: sin dato no se enseña un marco lleno de rayas: guarda su sitio y entra fundiendo cuando llega.
      style={{ ...tarjeta, padding: '5px 14px 17px', gap: 4, position: 'relative', opacity: tiempo ? 1 : 0, transition: 'opacity var(--saga-dur-larga) var(--saga-curva-entra)' }}
      aria-hidden={tiempo ? undefined : true}
      data-saga-tiempo="prevision"
      data-sin-dato={tiempo ? undefined : ''}
      data-llueve={resumen.llueve ? '' : undefined}
      aria-label={tx.prevision}
    >
      <div style={casillasEstilo}>
        <div style={casilla} data-saga-tiempo="lluvia">
          <span style={cifraEstilo}>
            <span style={casillas.lluvia.llueve ? { color: AGUA } : undefined}>{casillas.lluvia.cifra}</span>
            {casillas.lluvia.unidad ? <span style={unidadEstilo}>{casillas.lluvia.unidad}</span> : null}
          </span>
          <span style={textoCasilla}>{casillas.lluvia.texto || '\u00a0'}</span>
        </div>
        <div style={{ ...casilla, ...casillaDerecha }} data-saga-tiempo="viento">
          <span style={cifraEstilo}>
            {casillas.viento.cifra}
            {casillas.viento.unidad ? <span style={unidadEstilo}>{casillas.viento.unidad}</span> : null}
          </span>
          <span style={textoCasilla}>{casillas.viento.texto || '\u00a0'}</span>
        </div>
      </div>
      <div style={{ ...rejilla, gridTemplateColumns: `repeat(${horasDe.length}, 1fr)` }}>{horas}</div>
      {etiquetas}
      <span style={atribucion} data-saga-tiempo="atribucion">
        {[resumen.credito, viejo ? tx.datoDe(horaCorta(tiempo!.actualizado)) : ''].filter(Boolean).join(' · ')}
      </span>
    </section>
  )
}

/**
 * 5.59.6: con la piel del servicio del tiempo (los posts: azul marino, crema, celeste) y más pequeño y ligero. Antes
 * era una pastilla sólida del color del tema, del alto de los botones redondos (38 px): pesaba mucho en el mapa.
 * Ahora 30 px, translúcida con un degradado del azul marino de la estación, el número en crema y los iconos en celeste.
 */
const CIELO_MC = 'rgb(119, 207, 251)' // no-tema: el celeste de la estación
function estiloChip(mobile: boolean): CSSProperties {
  return {
    position: 'fixed',
    // Debajo de la barra del nodo, a la derecha: abajo choca con los botones del mapa. Y, si se ve el reloj de la
    // pegatina (que cuelga de la barra), debajo de él: antes lo tapaba (24/10, ver QrScanClock).
    right: mobile ? 20 : 16,
    top: 'calc(max(env(safe-area-inset-top) + 78px, var(--saga-reloj-qr-bajo, 0px) + 8px))',
    zIndex: 600, // por debajo de la barra de arriba (1200) y de todo lo que se abre
    boxSizing: 'border-box',
    height: 30,
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '0 10px 0 9px',
    borderRadius: 999,
    fontFamily: 'Barlow, "Barlow Semi Condensed", system-ui, sans-serif',
    fontSize: 12,
    fontWeight: 700,
    lineHeight: 1,
    color: 'rgb(245, 234, 216)', // no-tema: el crema de la estación
    // 24/10: de pizarra, como la barra y la hoja (antes azul marino de la estación).
    background: pizarra.background,
    border: pizarra.border,
    backdropFilter: pizarra.backdropFilter,
    WebkitBackdropFilter: pizarra.WebkitBackdropFilter,
    boxShadow: '0 3px 10px rgba(0,0,0,.28)',
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
    fontVariantNumeric: 'tabular-nums',
  }
}

const chipTemp: CSSProperties = { fontSize: 13.5, fontWeight: 800, letterSpacing: '-.01em', color: 'rgb(245, 234, 216)' } // no-tema

const chipViento: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 3,
  color: 'rgb(155, 181, 202)', // no-tema: el gris azulado de los textos de la estación
  fontWeight: 700,
}

const chipSeparado: CSSProperties = {
  marginLeft: 1,
  paddingLeft: 7,
  borderLeft: '1px solid rgba(119, 207, 251, .25)', // no-tema
  height: 13,
}

function estiloAviso(mobile: boolean): CSSProperties {
  return {
    // 30/11: en el carril de avisos, bajo el chip (que sigue a la vista con el aviso abierto); sin posición propia.
    alignSelf: 'stretch',
    pointerEvents: 'auto',
    maxWidth: mobile ? 380 : 440,
    boxSizing: 'border-box',
    display: 'grid',
    gridTemplateColumns: 'auto 1fr auto',
    alignItems: 'center',
    gap: 10,
    padding: '10px 10px 10px 12px',
    borderRadius: 'var(--theme-radius-card)',
    background: 'var(--theme-card)',
    border: '1px solid color-mix(in srgb, var(--s-aviso) 40%, transparent)',
    boxShadow: 'var(--theme-card-shadow)',
  }
}

const avisoIcono: CSSProperties = {
  width: 34,
  height: 34,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  color: 'var(--s-aviso)',
  background: 'color-mix(in srgb, var(--s-aviso) 12%, transparent)',
}

const botonAviso: CSSProperties = {
  minHeight: 36,
  padding: '0 12px',
  borderRadius: 12,
  border: '1px solid var(--theme-hairline)',
  background: 'transparent',
  color: 'var(--s-texto)',
  fontSize: 12.5,
  fontWeight: 800,
  cursor: 'pointer',
}

/** La misma tarjeta que la de permisos (FieldPrepPanel): sólida, filo fino, radio del tema. */
const tarjeta: CSSProperties = {
  boxSizing: 'border-box',
  width: 'min(100%, 340px)',
  display: 'grid',
  gap: 12,
  padding: '14px 16px 12px',
  borderRadius: 'var(--theme-radius-card)',
  color: 'var(--s-texto)',
  background: 'var(--theme-card)',
  border: 'var(--theme-border-w) solid var(--theme-hairline)',
  boxShadow: 'var(--theme-card-shadow)',
  textAlign: 'left',
}

const rejilla: CSSProperties = { display: 'grid', gap: 2, paddingTop: 4, borderTop: '1px solid var(--theme-hairline)' }

const celda: CSSProperties = { display: 'grid', justifyItems: 'center', gap: 1, minWidth: 0, color: 'var(--s-texto)' }

const horaEstilo: CSSProperties = { fontSize: 12, fontWeight: 700, lineHeight: '13px', color: 'rgb(var(--theme-line))', fontVariantNumeric: 'tabular-nums' }

const tempEstilo: CSSProperties = { fontSize: 15, fontWeight: 900, lineHeight: '18px', color: 'var(--s-texto)', fontVariantNumeric: 'tabular-nums' }

const casillasEstilo: CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', alignItems: 'stretch' }

const casilla: CSSProperties = { display: 'grid', gap: 1, minWidth: 0, padding: '4px 0 2px', whiteSpace: 'nowrap' }

/** La segunda casilla, con un filo fino a su izquierda que la separa de la primera. */
const casillaDerecha: CSSProperties = { paddingLeft: 14, borderLeft: '1px solid var(--theme-hairline)' }

const cifraEstilo: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 4,
  fontSize: 24,
  fontWeight: 900,
  lineHeight: '26px',
  color: 'var(--s-texto)',
  fontVariantNumeric: 'tabular-nums',
}

const unidadEstilo: CSSProperties = { fontSize: 12, fontWeight: 700, color: 'rgb(var(--theme-line))' }

const textoCasilla: CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  lineHeight: '14px',
  color: 'rgb(var(--theme-line))',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
}

const etiquetaAviso: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '4px 10px 4px 8px',
  borderRadius: 'var(--theme-radius-pill)',
  fontSize: 12,
  fontWeight: 800,
  color: 'var(--s-aviso)',
  background: 'color-mix(in srgb, var(--s-aviso) 12%, transparent)',
  border: '1px solid color-mix(in srgb, var(--s-aviso) 40%, transparent)',
}

const atribucion: CSSProperties = {
  // 14/12: en la esquina de abajo, sobre la línea de lluvia (casi siempre vacía) y fuera del flujo: que aparezca o se vaya
  // no cambia el alto de la tarjeta, y sin reservarle una línea vacía.
  // 16/12 (iPhone: «Choiva, ofrecido por OpenMeteo queda cortado»): de borde a borde, en una línea y a la derecha;
  // si no cabe, puntos suspensivos en vez de partirse o salirse.
  position: 'absolute',
  left: 14,
  right: 12,
  bottom: 3,
  textAlign: 'right',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  lineHeight: '14px',
  fontSize: 12,
  fontWeight: 600,
  color: 'rgba(var(--theme-line), .6)',
}
