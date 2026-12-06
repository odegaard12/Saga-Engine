import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useI18n } from '../../i18n/useI18n'
import { tiempoDeEquipo } from '../../shared/fechas'
import { sinCoberturaAhora } from '../offline/redEstado'
import { fetchConLimite } from '../offline/peticiones'
import { unaALaVez } from '../offline/unaALaVez'

/**
 * 30/11: la pestaña «Equipos» de la clasificación (boceto v3 02). La calcula el servidor a partir de la individual
 * (backend/app/runtime/equipos.py) y se pide SÓLO al mirar esta pestaña, no en cada latido. La última copia se guarda en
 * el móvil: sin red se enseña con su hora («datos de 12:48»).
 */

export type EquipoDelMovil = { id: string; nombre: string; color: string }
/** Lo que trae el paquete de la misión (`equipos` de /api/game). */
export type EquiposDelMovil = {
  lista: EquipoDelMovil[]
  modo?: 'media' | 'peor'
  mio?: string
  asignacion?: Record<string, string>
}

type Falta = { user: string; nombre: string; visto_ms: number; nodo: number }
export type FilaDeEquipo = EquipoDelMovil & {
  puesto: number
  tiempo_ms: number | null
  diferencia_ms: number | null
  miembros: string[]
  al_dia: number
  terminados: number
  faltan: Falta[]
  estimado?: boolean
}
export type ClasificacionDeEquipos = {
  activos: boolean
  modo?: 'media' | 'peor'
  definitiva?: boolean
  cerrada?: boolean
  generado_ms?: number
  equipos?: FilaDeEquipo[]
}

const TEXTOS = {
  es: {
    individual: 'Individual',
    equipos: 'Equipos',
    provisional: 'Provisional',
    definitiva: 'Definitiva',
    datosDe: (h: string) => `datos de ${h}`,
    sinRed: 'Sin red · tu última copia',
    cargando: 'Calculando…',
    sinDatos: 'Aún no hay datos de los equipos. Se ven en cuanto haya cobertura.',
    elTuyo: 'el tuyo',
    alDia: (n: number, de: number) => `${n} de ${de} al día`,
    terminados: (n: number, de: number) => `${n} de ${de} han acabado`,
    falta: (n: number) => (n === 1 ? 'falta 1 dato' : `faltan ${n} datos`),
    ultimo: (nombre: string, h: string, nodo: number) => `${nombre}: último ${h} (nodo ${nodo})`,
    sinDato: (nombre: string, nodo: number) => `${nombre}: sin datos aún (nodo ${nodo})`,
    media: (n: number) => `media de ${n}`,
    peor: 'el más lento por nodo',
    sinJugadores: 'sin jugadores',
    comoTitulo: 'Cómo se calcula',
    comoMedia:
      'Tiempo del equipo = media de sus jugadores. Quien tarda sube la media; quien no acaba, cuenta con castigo. ' +
      'Lo que falta se estima con lo que tardan los demás.',
    comoPeor:
      'En cada nodo cuenta el más lento del equipo: id juntos. Quien no acaba, cuenta con castigo. ' +
      'Lo que falta se estima con lo que tardan los demás.',
  },
  gl: {
    individual: 'Individual',
    equipos: 'Equipos',
    provisional: 'Provisional',
    definitiva: 'Definitiva',
    datosDe: (h: string) => `datos das ${h}`,
    sinRed: 'Sen rede · a túa última copia',
    cargando: 'Calculando…',
    sinDatos: 'Aínda non hai datos dos equipos. Vense en canto haxa cobertura.',
    elTuyo: 'o teu',
    alDia: (n: number, de: number) => `${n} de ${de} ao día`,
    terminados: (n: number, de: number) => `${n} de ${de} remataron`,
    falta: (n: number) => (n === 1 ? 'falta 1 dato' : `faltan ${n} datos`),
    ultimo: (nombre: string, h: string, nodo: number) => `${nombre}: último ${h} (nodo ${nodo})`,
    sinDato: (nombre: string, nodo: number) => `${nombre}: sen datos aínda (nodo ${nodo})`,
    media: (n: number) => `media de ${n}`,
    peor: 'o máis lento por nodo',
    sinJugadores: 'sen xogadores',
    comoTitulo: 'Como se calcula',
    comoMedia:
      'Tempo do equipo = media dos seus xogadores. Quen tarda sobe a media; quen non remata, conta con castigo. ' +
      'O que falta estímase co que tardan os demais.',
    comoPeor:
      'En cada nodo conta o máis lento do equipo: ide xuntos. Quen non remata, conta con castigo. ' +
      'O que falta estímase co que tardan os demais.',
  },
}

const CLAVE_COPIA = 'saga-clasif-equipos:'
/** Lo que se da por bueno sin volver a preguntar (06/12). */
const FRESCO_MS = 20_000

function hora(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}


function leerCopia(user: string): ClasificacionDeEquipos | null {
  try {
    const crudo = window.localStorage.getItem(CLAVE_COPIA + user)
    return crudo ? (JSON.parse(crudo) as ClasificacionDeEquipos) : null
  } catch {
    return null
  }
}

/** La clasificación de equipos mientras la pestaña está a la vista: al abrirla y cada 30 s; sin red, la copia. */
export function useClasificacionDeEquipos(user: string, activa: boolean) {
  const [datos, setDatos] = useState<ClasificacionDeEquipos | null>(() => leerCopia(user))
  const [deCopia, setDeCopia] = useState(true)
  useEffect(() => {
    if (!activa) return undefined
    let vivo = true
    let t = 0
    const pedir = async () => {
      // 05/12: con la pantalla apagada o sin cobertura no se pide (cada intento despierta la radio): vale la copia.
      if (document.visibilityState === 'hidden' || navigator.onLine === false || sinCoberturaAhora()) {
        if (vivo) {
          setDeCopia(true)
          t = window.setTimeout(pedir, 30_000)
        }
        return
      }
      try {
        // 06/12: una sola petición a la vez y sin repetir en 20 s: alternar Individual/Equipos o abrir y cerrar la hoja
        // pedía cada vez lo mismo (con un 304, pero con cabeceras de ~1 KB cada una).
        const nuevo = await unaALaVez(
          `clasif-equipos:${user}`,
          async () => {
            // 05/12: con límite. Sin él, con poca cobertura la petición podía colgarse minutos: «Calculando…» sin fin (o la
            // última copia como si fuese fresca) y el ciclo de 30 s parado hasta que el navegador la diese por perdida.
            const r = await fetchConLimite(
              '/api/equipos/clasificacion',
              {
                credentials: 'same-origin',
                // Revalida siempre: sin cambios el servidor contesta un 304 sin cuerpo y el navegador da la copia que tenía.
                cache: 'no-cache',
              },
              15_000
            )
            if (!r.ok) throw new Error(String(r.status))
            return { ...((await r.json()) as ClasificacionDeEquipos), generado_ms: Date.now() }
          },
          FRESCO_MS
        )
        if (!vivo) return
        setDatos(nuevo)
        setDeCopia(false)
        try {
          window.localStorage.setItem(CLAVE_COPIA + user, JSON.stringify(nuevo))
        } catch {
          /* sin sitio: se queda sólo en pantalla */
        }
      } catch {
        if (vivo) setDeCopia(true)
      }
      if (vivo) t = window.setTimeout(pedir, 30_000)
    }
    void pedir()
    return () => {
      vivo = false
      window.clearTimeout(t)
    }
  }, [user, activa])
  return { datos, deCopia }
}

export function PestanasDeClasificacion({
  pestana,
  onCambio,
}: {
  pestana: 'individual' | 'equipos'
  onCambio: (p: 'individual' | 'equipos') => void
}) {
  const { locale } = useI18n()
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  return (
    <div role="tablist" aria-label={tx.equipos} style={pestanas}>
      {(['individual', 'equipos'] as const).map((p) => (
        <button
          key={p}
          type="button"
          role="tab"
          aria-selected={pestana === p}
          className="saga-toque"
          onClick={() => onCambio(p)}
          style={pestana === p ? { ...pestanaBoton, ...pestanaActiva } : pestanaBoton}
        >
          {p === 'individual' ? tx.individual : tx.equipos}
        </button>
      ))}
    </div>
  )
}

export function TablaDeEquipos({
  user,
  mio,
  activa,
  cara,
}: {
  user: string
  /** Tu equipo, para marcarlo. */
  mio?: string
  activa: boolean
  /** La cara de un jugador (la misma que en la tabla individual). */
  cara: (user: string, color: string) => ReactNode
}) {
  const { locale } = useI18n()
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  const { datos, deCopia } = useClasificacionDeEquipos(user, activa)
  const filas = datos?.equipos || []

  if (!datos || !datos.activos || !filas.length) {
    return <p style={{ ...meta, padding: '18px 4px' }}>{datos ? tx.sinDatos : tx.cargando}</p>
  }

  const estado = datos.definitiva && !deCopia ? 'definitiva' : 'provisional'
  return (
    <div style={{ display: 'grid', gap: 10 }} data-clasificacion="equipos">
      <span
        style={{ ...chipEstado, ...(estado === 'definitiva' ? chipBien : null) }}
        data-estado={estado}
      >
        <i
          style={{ ...punto, background: estado === 'definitiva' ? VERDE : AMBAR }}
          aria-hidden="true"
        />
        {deCopia ? tx.sinRed : estado === 'definitiva' ? tx.definitiva : tx.provisional}
        {datos.generado_ms ? ` · ${tx.datosDe(hora(datos.generado_ms))}` : ''}
      </span>

      {filas.map((f) => {
        const tuyo = Boolean(mio && f.id === mio)
        const n = f.miembros.length
        const lento = f.faltan[0]
        const linea = !n
          ? tx.sinJugadores
          : f.faltan.length
            ? `${tx.falta(f.faltan.length)} · ${lento.visto_ms ? tx.ultimo(lento.nombre, hora(lento.visto_ms), lento.nodo) : tx.sinDato(lento.nombre, lento.nodo)}`
            : f.terminados === n
              ? tx.terminados(n, n)
              : tx.alDia(f.al_dia, n)
        return (
          <div
            key={f.id}
            data-equipo={f.id}
            style={{
              ...tarjeta,
              ...(tuyo ? { borderColor: f.color, boxShadow: `0 0 0 1px ${f.color}` } : null),
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <span style={{ ...puesto, background: f.color }}>{f.puesto}</span>
              <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 3 }}>
                <b style={nombre}>
                  {f.nombre}
                  {tuyo ? <span style={{ ...meta, marginLeft: 6 }}>· {tx.elTuyo}</span> : null}
                </b>
                <small style={{ ...meta, color: f.faltan.length ? AMBAR : VERDE }}>{linea}</small>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0, display: 'grid', gap: 2 }}>
                <b style={tiempo}>{f.tiempo_ms === null ? '—' : tiempoDeEquipo(f.tiempo_ms)}</b>
                <small style={meta}>
                  {f.puesto === 1 || f.diferencia_ms === null
                    ? datos.modo === 'peor'
                      ? tx.peor
                      : tx.media(n)
                    : `+${tiempoDeEquipo(f.diferencia_ms)}`}
                </small>
              </div>
            </div>
            {n ? (
              <div style={caras}>
                {f.miembros.map((m) => (
                  <span
                    key={m}
                    title={m}
                    style={{
                      opacity: f.faltan.some((x) => x.user === m) ? 0.55 : 1,
                      display: 'inline-flex',
                    }}
                  >
                    {cara(m, f.color)}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        )
      })}

      <div style={{ ...tarjeta, gap: 4 }}>
        <b style={{ ...nombre, fontSize: 13 }}>{tx.comoTitulo}</b>
        <small style={{ ...meta, lineHeight: 1.45 }}>
          {datos.modo === 'peor' ? tx.comoPeor : tx.comoMedia}
        </small>
      </div>
    </div>
  )
}

const VERDE = 'rgb(var(--theme-ok-soft))'
const AMBAR = 'rgb(var(--s-aviso-rgb, 245, 158, 11))'

const pestanas: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 4,
  padding: 4,
  marginBottom: 10,
  borderRadius: 999,
  background: 'var(--saga-pizarra-tarjeta)',
  border: '1px solid var(--saga-pizarra-raya)',
}
const pestanaBoton: CSSProperties = {
  minHeight: 36,
  borderRadius: 999,
  border: 'none',
  background: 'transparent',
  color: 'var(--s-texto-2)',
  fontSize: 13.5,
  fontWeight: 800,
  cursor: 'pointer',
}
const pestanaActiva: CSSProperties = {
  background: 'var(--theme-text)',
  color: 'var(--saga-pizarra-a)',
}
const chipEstado: CSSProperties = {
  justifySelf: 'start',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '4px 10px',
  borderRadius: 999,
  fontSize: 11.5,
  fontWeight: 800,
  color: 'var(--theme-text)',
  background: 'rgba(var(--s-aviso-rgb, 245, 158, 11), .16)',
}
const chipBien: CSSProperties = { background: 'rgba(var(--theme-ok-soft), .16)' }
const punto: CSSProperties = { width: 8, height: 8, borderRadius: 999, flex: 'none' }
const tarjeta: CSSProperties = {
  display: 'grid',
  gap: 10,
  padding: 12,
  borderRadius: 16,
  background: 'var(--saga-pizarra-tarjeta)',
  border: '1px solid var(--saga-pizarra-raya)',
}
const puesto: CSSProperties = {
  width: 26,
  height: 26,
  borderRadius: 999,
  display: 'grid',
  placeItems: 'center',
  fontSize: 13,
  fontWeight: 900,
  color: 'var(--saga-pizarra-a)',
  flexShrink: 0,
}
const nombre: CSSProperties = {
  fontSize: 15,
  fontWeight: 900,
  color: 'var(--theme-text)',
  minWidth: 0,
}
const tiempo: CSSProperties = {
  fontSize: 17,
  fontWeight: 900,
  color: 'var(--theme-text)',
  fontVariantNumeric: 'tabular-nums',
}
const meta: CSSProperties = { fontSize: 11.5, fontWeight: 700, color: 'var(--s-texto-2)' }
const caras: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6 }
