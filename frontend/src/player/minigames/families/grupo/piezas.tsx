import { useState, useEffect, type CSSProperties, type ReactNode } from 'react'
import { useI18n } from '../../../../i18n/useI18n'
import { ObjetoDeJuego } from '../../core/ObjetoDeJuego'
import { palabraDelGrupo, type Miembro } from './grupo'

const CARA_DADO = '#f4f4f8' // no-tema: el dado es el juego
const PUNTO_DADO = '#141a28' // no-tema
export const MAGENTA = '#d946ef' // no-tema: el color de los nodos de minijuego

// Piezas comunes de los juegos de grupo (4/12; 01/01: la entrada, quién falta, la salida y el final son los mismos en
// todos): la carta secreta («mantén pulsado para ver»), el muñeco de gestos y los estilos de la hoja (tema `--mg-*`).

const COMUN = {
  es: {
    enGrupo: 'En grupo, sin cobertura también',
    empezar: 'Empezar',
    estaisTodos: '¿Estáis todos?',
    estamos: 'Sí, a jugar',
    jugarSin: (nombres: string) => `Jugar sin ${nombres}`,
    tu: 'Tú',
    quienFalta: 'Toca a quien falte o no tenga móvil. Hacedlo en todos los móviles.',
    palabra: 'Vuestra palabra',
    palabraDetalle: 'Decidla en alto: tiene que salir la misma a todos. Si no, repasad a quién habéis marcado.',
    tiempo: (min: number) => `Cuenta ${min} min para todos: jugad sin prisa.`,
    tiempoFin: (min: number) => `Este nodo cuenta ${min} min para todos.`,
    soloAviso: 'Te has quedado sin grupo: sigue la ruta. Este nodo no da estrellas así.',
    sinJugar: 'Seguir sin jugarlo',
    sinJugarAviso: 'Te quedas sin las estrellas de este juego. Los demás pueden jugarlo igual: que te marquen.',
    problema: '¿Falta alguien o estáis atascados?',
    terminar: 'Terminar aquí',
    terminarAviso: 'Cuenta lo que ya habéis hecho. Que los demás hagan lo mismo en su móvil.',
    jugando: 'Seguir la partida',
    volver: 'Volver',
    seConfirma: 'Las estrellas se confirman al volver la cobertura.',
    seguir: 'Seguir la ruta',
    enviando: 'Guardando…',
    reintentar: 'Reintentar',
    noSeAcepto: 'No se ha podido guardar. Vuelve a intentarlo.',
  },
  gl: {
    enGrupo: 'En grupo, sen cobertura tamén',
    empezar: 'Comezar',
    estaisTodos: 'Estades todos?',
    estamos: 'Si, a xogar',
    jugarSin: (nombres: string) => `Xogar sen ${nombres}`,
    tu: 'Ti',
    quienFalta: 'Toca a quen falte ou non teña móbil. Facédeo en todos os móbiles.',
    palabra: 'A vosa palabra',
    palabraDetalle: 'Dicídea en alto: ten que saírlles a mesma a todos. Se non, repasade a quen marcastes.',
    tiempo: (min: number) => `Conta ${min} min para todos: xogade sen présa.`,
    tiempoFin: (min: number) => `Este nodo conta ${min} min para todos.`,
    soloAviso: 'Quedaches sen grupo: segue a ruta. Este nodo non dá estrelas así.',
    sinJugar: 'Seguir sen xogalo',
    sinJugarAviso: 'Quedas sen as estrelas deste xogo. Os demais poden xogalo igual: que te marquen.',
    problema: 'Falta alguén ou estades atascados?',
    terminar: 'Rematar aquí',
    terminarAviso: 'Conta o que xa fixestes. Que os demais fagan o mesmo no seu móbil.',
    jugando: 'Seguir a partida',
    volver: 'Volver',
    seConfirma: 'As estrelas confírmanse ao volver a cobertura.',
    seguir: 'Seguir a ruta',
    enviando: 'Gardando…',
    reintentar: 'Tentar de novo',
    noSeAcepto: 'Non se puido gardar. Téntao de novo.',
  },
}

function useComun() {
  return useI18n().locale === 'gl' ? COMUN.gl : COMUN.es
}

/**
 * La carta secreta: lo escondido se ve MIENTRAS se mantiene pulsado y se esconde al soltar, al salir del dedo o al
 * cambiar de pantalla. Así el vecino no lo lee de reojo ni se queda en la pantalla del móvil sobre la mesa.
 */
export function CartaSecreta({
  children,
  alto = 112,
  ayuda,
  oculto,
}: {
  children: ReactNode
  alto?: number
  ayuda: string
  oculto: string
}) {
  const [visto, setVisto] = useState(false)
  useEffect(() => {
    const esconder = () => setVisto(false)
    document.addEventListener('visibilitychange', esconder)
    window.addEventListener('blur', esconder)
    return () => {
      document.removeEventListener('visibilitychange', esconder)
      window.removeEventListener('blur', esconder)
    }
  }, [])
  return (
    <button
      type="button"
      className="saga-toque"
      data-carta-secreta={visto ? 'visible' : 'oculta'}
      aria-label={visto ? ayuda : oculto}
      style={{
        ...carta,
        minHeight: alto,
        borderColor: visto ? MAGENTA : 'var(--mg-border)',
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId)
        setVisto(true)
      }}
      onPointerUp={() => setVisto(false)}
      onPointerCancel={() => setVisto(false)}
      onPointerLeave={() => setVisto(false)}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') setVisto(true)
      }}
      onKeyUp={() => setVisto(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {visto ? (
        children
      ) : (
        <span style={{ display: 'grid', gap: 4, justifyItems: 'center' }}>
          <b style={{ fontSize: 28, letterSpacing: 6 }}>• • •</b>
          <small style={{ fontSize: 15, fontWeight: 800 }}>{ayuda}</small>
        </span>
      )}
    </button>
  )
}

const carta: CSSProperties = {
  display: 'grid',
  placeItems: 'center',
  width: '100%',
  padding: '12px 10px',
  borderRadius: 18,
  border: '3px solid',
  background: 'var(--mg-cell)',
  color: 'var(--mg-text)',
  fontSize: 13,
  fontWeight: 800,
  cursor: 'pointer',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  WebkitTouchCallout: 'none',
  touchAction: 'none',
}

export const NOMBRES_DE_GESTO = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const

/** Cada brazo: cuánto se separa del cuerpo (0 = abajo, 90 = en cruz, 180 = arriba) y cuánto dobla el codo hacia dentro. */
type Brazo = [hombro: number, codo: number]
const POSES: [izquierdo: Brazo, derecho: Brazo][] = [
  [[152, 0], [152, 0]], // A: los dos arriba
  [[90, 0], [90, 0]], // B: en cruz
  [[152, 0], [16, 0]], // C: izquierdo arriba (como lo ve quien mira)
  [[16, 0], [152, 0]], // D: derecho arriba
  [[90, 0], [16, 0]], // E: izquierdo en cruz
  [[16, 0], [90, 0]], // F: derecho en cruz
  [[108, 118], [108, 118]], // G: manos a la cabeza
  [[38, -128], [38, -128]], // H: brazos cruzados en el pecho
]

/**
 * Un gesto como lo ve QUIEN MIRA. Quien señala lo ve en espejo (`espejo`): copia la figura como delante de un cristal.
 * 01/01: los brazos van articulados (hombro y codo) y pasan de un gesto al siguiente moviéndose, no de golpe.
 */
export function Gesto({
  n,
  ancho = 54,
  espejo = false,
}: {
  n: number
  ancho?: number
  espejo?: boolean
}) {
  const pose = POSES[n % 8]
  return (
    <svg
      viewBox="0 0 60 80"
      width={ancho}
      height={(ancho * 80) / 60}
      role="img"
      aria-label={`Gesto ${NOMBRES_DE_GESTO[n]}`}
      style={espejo ? { transform: 'scaleX(-1)' } : undefined}
    >
      <g stroke="currentColor" strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <circle cx="30" cy="12" r="6.4" />
        <path d="M25 25 L35 25 M30 25 L30 48 M30 48 L23 70 M30 48 L37 70" />
        {([-1, 1] as const).map((lado) => {
          const [hombro, codo] = pose[lado < 0 ? 0 : 1]
          const x = 30 + lado * 5
          return (
            <g key={lado} className="gesto-brazo" style={{ transformOrigin: `${x}px 25px`, transform: `rotate(${-lado * hombro}deg)` }}>
              <path d={`M${x} 25 L${x} 36`} />
              <g className="gesto-brazo" style={{ transformOrigin: `${x}px 36px`, transform: `rotate(${-lado * codo}deg)` }}>
                <path d={`M${x} 36 L${x} 47`} />
              </g>
            </g>
          )
        })}
      </g>
    </svg>
  )
}

/** Un dado con sus puntos (1-6). */
export function Dado({
  v,
  lado = 52,
  apagado = false,
}: {
  v: number
  lado?: number
  apagado?: boolean
}) {
  const puntos: Record<number, [number, number][]> = {
    1: [[2, 2]],
    2: [
      [1, 1],
      [3, 3],
    ],
    3: [
      [1, 1],
      [2, 2],
      [3, 3],
    ],
    4: [
      [1, 1],
      [3, 1],
      [1, 3],
      [3, 3],
    ],
    5: [
      [1, 1],
      [3, 1],
      [2, 2],
      [1, 3],
      [3, 3],
    ],
    6: [
      [1, 1],
      [3, 1],
      [1, 2],
      [3, 2],
      [1, 3],
      [3, 3],
    ],
  }
  return (
    <svg
      viewBox="0 0 40 40"
      width={lado}
      height={lado}
      role="img"
      aria-label={`Dado ${v}`}
      style={{ opacity: apagado ? 0.35 : 1 }}
    >
      <rect x="2" y="2" width="36" height="36" rx="8" fill={CARA_DADO} />
      {(puntos[v] ?? []).map(([i, j]) => (
        <circle key={`${i}${j}`} cx={i * 10} cy={j * 10} r="3.4" fill={PUNTO_DADO} />
      ))}
    </svg>
  )
}

export const titulo: CSSProperties = {
  margin: 0,
  fontSize: 24,
  lineHeight: 1.15,
  fontWeight: 900,
  letterSpacing: '-0.02em',
}
export const detalle: CSSProperties = {
  margin: 0,
  fontSize: 15,
  color: 'var(--mg-text-2)',
  lineHeight: 1.4,
}
/** Lo que hay que hacer ahora mismo, en una frase que se lea de pie y al sol. */
export const frase: CSSProperties = { margin: 0, fontSize: 17, lineHeight: 1.35, color: 'var(--mg-text)' }
export const botonPrincipal: CSSProperties = {
  minHeight: 52,
  borderRadius: 'var(--saga-radio-control)',
  border: 'none',
  background: 'var(--theme-primary)',
  color: 'var(--mg-on-primary)',
  fontSize: 17,
  fontWeight: 900,
  cursor: 'pointer',
}
/** «Empezar» a la vista aunque lo demás no quepa: se queda pegado al borde de abajo de la hoja. */
const botonDeInicio: CSSProperties = { ...botonPrincipal, position: 'sticky', bottom: 8, zIndex: 1, boxShadow: '0 12px 0 10px var(--saga-pizarra-b)' }
export const botonSecundario: CSSProperties = {
  ...botonPrincipal,
  background: 'var(--mg-cell)',
  color: 'var(--mg-text)',
}
export const caja: CSSProperties = {
  display: 'grid',
  gap: 8,
  padding: 12,
  borderRadius: 14,
  background: 'var(--mg-cell)',
}
export const premio: CSSProperties = {
  textAlign: 'center',
  fontSize: 19,
  fontWeight: 900,
  color: 'var(--mg-warn)',
}
const enlace: CSSProperties = {
  border: 'none',
  background: 'transparent',
  color: 'var(--mg-text-2)',
  fontSize: 15,
  fontWeight: 700,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  cursor: 'pointer',
  minHeight: 44,
  padding: 0,
}
/** Elegir a una persona o un valor: se marca con el borde, no con el color de fondo. */
export const elegir = (marcado: boolean, color = 'var(--theme-primary)'): CSSProperties => ({
  ...botonSecundario,
  minHeight: 44,
  padding: '0 14px',
  fontSize: 16,
  fontWeight: 800,
  background: 'color-mix(in srgb, var(--mg-text) 10%, var(--mg-cell))',
  outline: marcado ? `2px solid ${color}` : 'none',
})
export const filaDeNombres: CSSProperties = { display: 'flex', gap: 8, flexWrap: 'wrap' }

export type AvisoDeRonda = { bien: boolean; texto: string } | null

/** Cada paso del juego: entra con un movimiento corto, para que se note que la pantalla ha cambiado. */
export function Pantalla({
  paso,
  rol,
  ronda,
  aviso,
  children,
}: {
  paso: string
  rol?: string
  /** «Ronda 1 de 3», en texto normal encima del título. */
  ronda?: string
  /** 29/12: cómo acabó la ronda anterior. Se pasaba a la siguiente sin decir si había salido bien. */
  aviso?: AvisoDeRonda
  children: ReactNode
}) {
  return (
    <div key={`${paso}:${ronda ?? ''}`} className="mg-paso" data-grupo-paso={paso} data-rol={rol}>
      {aviso ? (
        <b role="status" style={{ fontSize: 17, color: aviso.bien ? 'var(--mg-good)' : 'var(--mg-warn)' }}>
          {aviso.texto}
        </b>
      ) : null}
      {ronda ? <small style={{ ...detalle, marginBottom: -8 }}>{ronda}</small> : null}
      {children}
    </div>
  )
}

/** Una salida que no se pulsa sin querer: el primer toque la explica y el segundo la da. */
function Salida({ texto, aviso, volver, onSalir }: { texto: string; aviso: string; volver: string; onSalir: () => void }) {
  const [seguro, setSeguro] = useState(false)
  if (!seguro)
    return (
      <button type="button" className="saga-toque" style={enlace} onClick={() => setSeguro(true)}>
        {texto}
      </button>
    )
  return (
    <div style={{ display: 'grid', gap: 8 }} role="alert">
      <p style={{ ...detalle, color: 'var(--mg-text)' }}>{aviso}</p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button type="button" className="saga-toque" style={elegir(false)} onClick={() => setSeguro(false)}>
          {volver}
        </button>
        <button type="button" className="saga-toque" style={elegir(true, 'var(--mg-bad)')} onClick={onSalir}>
          {texto}
        </button>
      </div>
    </div>
  )
}

export type GrupoEnPantalla = {
  equipo: string
  miembros: Miembro[]
  user: string
  ausentes: string[]
  onAusentes: (ausentes: string[]) => void
}

/** Quién juega, en orden; tocar a alguien lo marca como que falta. Debajo, la palabra que tiene que salir en todos. */
function ElGrupo({ equipo, miembros, user, ausentes, onAusentes }: GrupoEnPantalla) {
  const tx = useComun()
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <p style={{ ...detalle, fontSize: 16, color: 'var(--mg-text)' }}>{tx.quienFalta}</p>
      <div style={filaDeNombres}>
        {miembros.map((m, i) => {
          if (m.id === user)
            return (
              <b key={m.id} style={{ display: 'flex', alignItems: 'center', minHeight: 44, paddingRight: 6, fontSize: 16 }}>
                {i + 1}. {tx.tu}
              </b>
            )
          const falta = ausentes.includes(m.id)
          return (
            <button
              key={m.id}
              type="button"
              className="saga-toque"
              aria-pressed={falta}
              style={{
                ...elegir(falta, 'var(--mg-bad)'),
                textDecoration: falta ? 'line-through' : 'none',
                color: falta ? 'var(--mg-text-2)' : 'var(--mg-text)',
              }}
              onClick={() => onAusentes(falta ? ausentes.filter((a) => a !== m.id) : [...ausentes, m.id])}
            >
              {i + 1}. {m.nombre}
            </button>
          )
        })}
      </div>
      <div style={{ ...caja, justifyItems: 'center', textAlign: 'center', gap: 4 }}>
        <span style={{ fontSize: 15, color: 'var(--mg-text-2)' }}>{tx.palabra}</span>
        <b data-palabra-del-grupo="" style={{ fontSize: 34, lineHeight: 1.1 }}>
          {palabraDelGrupo(equipo, miembros.map((m) => m.id), ausentes)}
        </b>
        <span style={detalle}>{tx.palabraDetalle}</span>
      </div>
    </div>
  )
}

/** El botón que acaba el nodo: guarda el informe del grupo y, si el servidor no lo acepta, deja repetir. */
function BotonSeguir({ texto, submitting, onEnviar }: { texto: string; submitting: boolean; onEnviar: () => Promise<void | boolean> }) {
  const tx = useComun()
  const [envio, setEnvio] = useState<'sin_enviar' | 'enviando' | 'fallo'>('sin_enviar')
  return (
    <>
      {envio === 'fallo' ? <small style={{ ...detalle, color: 'var(--mg-bad)' }}>{tx.noSeAcepto}</small> : null}
      <button
        type="button"
        className="saga-toque"
        style={botonPrincipal}
        disabled={envio === 'enviando' || submitting}
        onClick={async () => {
          if (envio === 'enviando') return
          setEnvio('enviando')
          if ((await onEnviar()) === false) setEnvio('fallo')
        }}
      >
        {envio === 'enviando' ? tx.enviando : envio === 'fallo' ? tx.reintentar : texto}
      </button>
    </>
  )
}

const minutos = (segundos?: number) => Math.max(1, Math.round((segundos ?? 180) / 60))

/** La entrada de todos los juegos de grupo: el objeto, una frase, tres pasos y «Empezar»; después, quién juega. */
export function Inicio({
  objeto,
  nombre,
  resumen,
  pasos,
  grupo,
  solo,
  sinDestino,
  tiempo,
  submitting,
  onEmpezar,
  onSinJugar,
}: {
  objeto: string
  nombre: string
  resumen: string
  pasos: string[]
  grupo: GrupoEnPantalla
  solo: boolean
  /** Rumbo compartido sin sitio escondido: no hay nada que jugar. */
  sinDestino?: string
  tiempo?: number
  submitting: boolean
  onEmpezar: () => void
  onSinJugar: () => Promise<void | boolean>
}) {
  const tx = useComun()
  const [saliendo, setSaliendo] = useState(false)
  const [repasando, setRepasando] = useState(false)
  // 6/12: quien se queda solo (equipo de uno, o todos los demás marcados) sigue la ruta sin estrellas.
  const sinGrupo = solo || grupo.miembros.filter((m) => !grupo.ausentes.includes(m.id)).length < 2
  const porQue = sinDestino || (solo ? tx.soloAviso : '')
  const faltan = grupo.miembros.filter((m) => grupo.ausentes.includes(m.id)).map((m) => m.nombre)

  if (repasando && !solo && !sinDestino)
    return (
      <Pantalla paso="grupo">
        <h3 style={titulo}>{tx.estaisTodos}</h3>
        <ElGrupo {...grupo} />
        {sinGrupo ? (
          <>
            <p style={frase}>{tx.soloAviso}</p>
            <BotonSeguir texto={tx.seguir} submitting={submitting} onEnviar={onSinJugar} />
          </>
        ) : (
          <button type="button" className="saga-toque" style={botonPrincipal} onClick={onEmpezar}>
            {faltan.length ? tx.jugarSin(faltan.join(', ')) : tx.estamos}
          </button>
        )}
      </Pantalla>
    )

  return (
    <Pantalla paso="intro">
      <ObjetoDeJuego src={objeto} />
      <div style={{ display: 'grid', gap: 4 }}>
        <h3 style={titulo}>{nombre}</h3>
        <small style={detalle}>{tx.enGrupo}</small>
      </div>
      <p style={frase}>{resumen}</p>
      <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
        {pasos.map((t, i) => (
          <li key={t} style={{ ...detalle, fontSize: 16, color: 'var(--mg-text)', display: 'grid', gridTemplateColumns: '22px 1fr' }}>
            <b aria-hidden="true">{i + 1}</b>
            <span>{t}</span>
          </li>
        ))}
      </ol>
      {porQue ? <p style={frase}>{porQue}</p> : <small style={detalle}>{tx.tiempo(minutos(tiempo))}</small>}
      {porQue || saliendo ? (
        <BotonSeguir texto={saliendo ? tx.sinJugar : tx.seguir} submitting={submitting} onEnviar={onSinJugar} />
      ) : (
        <>
          <button type="button" className="saga-toque" style={botonDeInicio} onClick={() => setRepasando(true)}>
            {tx.empezar}
          </button>
          <Salida texto={tx.sinJugar} aviso={tx.sinJugarAviso} volver={tx.volver} onSalir={() => setSaliendo(true)} />
        </>
      )}
    </Pantalla>
  )
}

/** A mitad de partida, en todos los pasos: marcar a quien se ha ido y, si no hay manera, acabar con lo hecho. */
export function SiAlgoFalla({ grupo, onTerminar, aviso }: { grupo?: GrupoEnPantalla; onTerminar: () => void; aviso?: string }) {
  const tx = useComun()
  const [abierto, setAbierto] = useState(false)
  if (!abierto)
    return (
      <button type="button" className="saga-toque" style={enlace} aria-expanded={false} onClick={() => setAbierto(true)}>
        {tx.problema}
      </button>
    )
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {grupo ? <ElGrupo {...grupo} /> : null}
      <Salida texto={tx.terminar} aviso={aviso ?? tx.terminarAviso} volver={tx.jugando} onSalir={onTerminar} />
    </div>
  )
}

/** El final de todos: qué ha pasado, las estrellas y «Seguir la ruta». */
export function Final({
  nombre,
  objeto,
  estrellas,
  children,
  tiempo,
  submitting,
  onEnviar,
}: {
  nombre: string
  objeto: string
  estrellas: string
  children?: ReactNode
  tiempo?: number
  submitting: boolean
  onEnviar: () => Promise<void | boolean>
}) {
  const tx = useComun()
  return (
    <Pantalla paso="fin">
      {estrellas ? <ObjetoDeJuego src={objeto} celebra /> : null}
      <h3 style={{ ...titulo, textAlign: 'center' }}>{nombre}</h3>
      {children}
      {estrellas ? <b style={premio}>{estrellas}</b> : null}
      <small style={{ ...detalle, textAlign: 'center' }}>
        {estrellas ? `${tx.seConfirma} ` : ''}
        {tx.tiempoFin(minutos(tiempo))}
      </small>
      <BotonSeguir texto={tx.seguir} submitting={submitting} onEnviar={onEnviar} />
    </Pantalla>
  )
}

/** Teclado de cifras para los códigos (grande: se usa de pie, al aire libre). */
export function Teclado({
  valor,
  largo,
  onCambio,
  borrar,
  sinVisor = false,
  children,
}: {
  valor: string
  largo: number
  onCambio: (valor: string) => void
  borrar: string
  /** Lo tecleado ya se ve en otro sitio de la pantalla. */
  sinVisor?: boolean
  /** El botón de comprobar: en la fila de «Borrar», que debajo no cabía en un iPhone con las barras de Safari. */
  children: ReactNode
}) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {sinVisor ? null : (
        <div style={{ ...caja, textAlign: 'center', fontSize: 30, fontWeight: 900, letterSpacing: 8, minHeight: 44 }}>
          {valor.padEnd(largo, '·')}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d) => (
          <button
            key={d}
            type="button"
            className="saga-toque"
            style={{ ...botonSecundario, minHeight: 48, fontSize: 20 }}
            disabled={valor.length >= largo}
            onClick={() => onCambio(valor + String(d))}
          >
            {d}
          </button>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
        <button
          type="button"
          className="saga-toque"
          style={valor ? botonSecundario : { ...botonSecundario, opacity: 0.45 }}
          onClick={() => onCambio(valor.slice(0, -1))}
          disabled={!valor}
        >
          {borrar}
        </button>
        {children}
      </div>
    </div>
  )
}
