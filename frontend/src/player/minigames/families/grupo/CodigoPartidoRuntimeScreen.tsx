import { ObjetoDeJuego } from '../../core/ObjetoDeJuego'
import objeto from '../../objetos3d/partido.webp'
import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../../../i18n/useI18n'
import type { PlayerStage } from '../../../../types/player'
import { registrarEvidencia } from '../../../avance/evidencia'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import type { ResolvedMinigame } from '../../core/resolver'
import {
  RONDAS,
  codigoVacio,
  dictanEn,
  evidenciaCodigo,
  evidenciaSinJugar,
  fragmentoDe,
  guardar,
  leer,
  teclistaDe,
  trozoCorrecto,
  type ConfigCodigo,
  type EstadoCodigo,
  type FilaCodigo,
} from './grupo'
import {
  Ausentes,
  Cabecera,
  MAGENTA,
  Teclado,
  botonDeInicio, botonPrincipal,
  botonSecundario,
  caja,
  detalle,
  pantalla,
  premio,
  textoTiempoFijo,
  titulo,
  type AvisoDeRonda,
} from './piezas'

/**
 * Código partido (6/12): el código de cada ronda está repartido entre los móviles del grupo. Cada uno mira SU trozo (8 s
 * en total por ronda, manteniendo pulsado) y se lo dicta de memoria a quien teclea; la fila gira y cada ronda teclea
 * otro. Sin red: el móvil de quien teclea comprueba cada trozo con su huella. Con 2 el trozo es de 6 cifras; con 5, de 3.
 * Ver backend/app/runtime/grupo.py (`revisar_codigo`) para lo que rehace el servidor.
 */

const TEXTOS = {
  es: {
    grupo: 'Juego de grupo',
    sinRed: 'Funciona sin red',
    titulo: 'Código partido',
    ronda: (n: number) => `Ronda ${n} de ${RONDAS}`,
    reglas: [
      'El código de cada ronda está repartido: cada móvil tiene un trozo.',
      'Mantén pulsado para ver el tuyo: 8 segundos en total por ronda. Luego, de memoria.',
      'Díctaselo a quien teclea. Cada ronda teclea otro.',
      'Quien teclea tiene 3 intentos por ronda.',
    ],
    fila: 'El grupo',
    tu: '(tú)',
    falta: '¿Alguien sin móvil o que se ha ido? Márcalo en todos los móviles: su trozo desaparece.',
    soloAviso: 'Te has quedado sin grupo: sigue la ruta (este nodo no da estrellas así).',
    empezar: 'Empezar',
    seguirSolo: 'Seguir la ruta',
    tuTrozo: 'Tu trozo',
    ver: 'Mantén pulsado para verlo',
    escondido: 'Tu trozo está escondido',
    quedan: (s: number) => `Te quedan ${s} s de mirar`,
    agotado: 'Ya no puedes mirarlo más: díctalo de memoria.',
    dicta: (n: string) => `Díctaselo a ${n}.`,
    hecho: 'Ya lo he dictado',
    teclea: 'Tecleas tú',
    tecleaDetalle: 'Toca el trozo de cada uno y escribe lo que te dicte.',
    trozoDe: (n: string) => n,
    borrar: 'Borrar',
    comprobar: 'Comprobar',
    intento: (i: number, n: number) => `Intento ${i} de ${n}`,
    mal: (nombres: string) => `No cuadra: ${nombres}.`,
    bien: '¡código entero!',
    sinIntentos: 'se acabaron los intentos.',
    sigue: 'Siguiente ronda',
    esperaA: (n: string) => `Teclea ${n}. Cuando acabe, pasad a la siguiente ronda.`,
    fin: 'Se acabó',
    resumen: (ok: number, de: number) => `Rondas que tecleaste enteras: ${ok} de ${de}`,
    seConfirma: 'Las estrellas se confirman cuando alguien del grupo tenga cobertura.',
    seguir: 'Seguir la ruta',
    enviando: 'Guardando…',
    reintentar: 'Reintentar',
    noSeAcepto: 'No se ha podido guardar. Vuelve a intentarlo.',
  },
  gl: {
    grupo: 'Xogo de grupo',
    sinRed: 'Funciona sen rede',
    titulo: 'Código partido',
    ronda: (n: number) => `Rolda ${n} de ${RONDAS}`,
    reglas: [
      'O código de cada rolda está repartido: cada móbil ten un anaco.',
      'Mantén premido para ver o teu: 8 segundos en total por rolda. Despois, de memoria.',
      'Dítallo a quen teclea. Cada rolda teclea outro.',
      'Quen teclea ten 3 intentos por rolda.',
    ],
    fila: 'O grupo',
    tu: '(ti)',
    falta: 'Alguén sen móbil ou que marchou? Márcao en todos os móbiles: o seu anaco desaparece.',
    soloAviso: 'Quedaches sen grupo: segue a ruta (este nodo non dá estrelas así).',
    empezar: 'Comezar',
    seguirSolo: 'Seguir a ruta',
    tuTrozo: 'O teu anaco',
    ver: 'Mantén premido para velo',
    escondido: 'O teu anaco está agochado',
    quedan: (s: number) => `Quédanche ${s} s de mirar`,
    agotado: 'Xa non podes miralo máis: dítao de memoria.',
    dicta: (n: string) => `Dítallo a ${n}.`,
    hecho: 'Xa o ditei',
    teclea: 'Tecleas ti',
    tecleaDetalle: 'Toca o anaco de cada un e escribe o que che dite.',
    trozoDe: (n: string) => n,
    borrar: 'Borrar',
    comprobar: 'Comprobar',
    intento: (i: number, n: number) => `Intento ${i} de ${n}`,
    mal: (nombres: string) => `Non cadra: ${nombres}.`,
    bien: 'código enteiro!',
    sinIntentos: 'rematáronse os intentos.',
    sigue: 'Seguinte rolda',
    esperaA: (n: string) => `Teclea ${n}. Cando remate, pasade á seguinte rolda.`,
    fin: 'Rematou',
    resumen: (ok: number, de: number) => `Roldas que tecleaches enteiras: ${ok} de ${de}`,
    seConfirma: 'As estrelas confírmanse cando alguén do grupo teña cobertura.',
    seguir: 'Seguir a ruta',
    enviando: 'Gardando…',
    reintentar: 'Tentar de novo',
    noSeAcepto: 'Non se puido gardar. Téntao de novo.',
  },
}

export interface CodigoPartidoRuntimeProps {
  resolved: ResolvedMinigame
  stage: PlayerStage
  user: string
  submitting: boolean
  onWin: (penaltyMs?: number, tecleoMs?: number) => Promise<void | boolean>
  onComezar?: () => void
  onCerrar?: () => void
}

/** Mantener pulsado para ver, con un tope de tiempo en total: lo que se mira se suma a `vistoMs`. */
function TrozoSecreto({
  digitos,
  restanteMs,
  onVisto,
  ayuda,
  oculto,
}: {
  digitos: number[]
  restanteMs: number
  onVisto: (ms: number) => void
  ayuda: string
  oculto: string
}) {
  const desde = useRef(0)
  const [visto, setVisto] = useState(false)
  const soltar = () => {
    if (!desde.current) return
    onVisto(Date.now() - desde.current)
    desde.current = 0
    setVisto(false)
  }
  const soltarRef = useRef(soltar)
  soltarRef.current = soltar
  useEffect(() => {
    if (!visto) return undefined
    const t = window.setTimeout(() => soltarRef.current(), Math.max(0, restanteMs))
    const esconder = () => soltarRef.current()
    document.addEventListener('visibilitychange', esconder)
    window.addEventListener('blur', esconder)
    return () => {
      window.clearTimeout(t)
      document.removeEventListener('visibilitychange', esconder)
      window.removeEventListener('blur', esconder)
    }
  }, [visto, restanteMs])
  return (
    <button
      type="button"
      className="saga-toque"
      data-carta-secreta={visto ? 'visible' : 'oculta'}
      aria-label={visto ? ayuda : oculto}
      disabled={restanteMs <= 0}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: '100%',
        minHeight: 104,
        borderRadius: 18,
        border: '3px solid',
        borderColor: visto ? MAGENTA : 'var(--mg-border)',
        background: 'var(--mg-cell)',
        color: 'var(--mg-text)',
        cursor: 'pointer',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
        touchAction: 'none',
        opacity: restanteMs <= 0 ? 0.5 : 1,
      }}
      onPointerDown={(e) => {
        if (restanteMs <= 0) return
        e.currentTarget.setPointerCapture?.(e.pointerId)
        desde.current = Date.now()
        setVisto(true)
      }}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      onPointerLeave={soltar}
      onContextMenu={(e) => e.preventDefault()}
    >
      {visto ? (
        <b style={{ fontSize: 36, letterSpacing: 8 }}>{digitos.join('')}</b>
      ) : (
        <span style={{ display: 'grid', gap: 4, justifyItems: 'center' }}>
          <b style={{ fontSize: 28, letterSpacing: 6 }}>• • •</b>
          <small style={{ fontSize: 12 }}>{ayuda}</small>
        </span>
      )}
    </button>
  )
}

export function CodigoPartidoRuntimeScreen({
  resolved,
  stage,
  user,
  submitting,
  onWin,
  onComezar,
}: CodigoPartidoRuntimeProps) {
  const { locale } = useI18n()
  const gl = locale === 'gl'
  const tx = gl ? TEXTOS.gl : TEXTOS.es
  const config = resolved.config as unknown as ConfigCodigo
  const nodo = String(stage.id ?? '')
  const [estado, setEstado] = useState<EstadoCodigo>(() => leer('codigo', user, nodo, codigoVacio))
  const [editando, setEditando] = useState('')
  const [fallos, setFallos] = useState<string[]>([])
  const [aviso, setAviso] = useState<AvisoDeRonda>(null)
  const [envio, setEnvio] = useState<'sin_enviar' | 'enviando' | 'fallo'>('sin_enviar')

  // Se juega mirando y hablando con el grupo: salir de la app no da ventaja (el trozo se esconde solo).
  useSinRetoEnPantalla(true)
  useEffect(() => guardar('codigo', user, nodo, estado), [user, nodo, estado])

  const grupo = config.grupo || []
  const nombre = (id: string) => grupo.find((m) => m.id === id)?.nombre ?? id
  const r = estado.ronda
  const teclista = teclistaDe(grupo, r, estado.ausentes)
  const dictan = dictanEn(grupo, r, estado.ausentes)
  const sinGrupo = config.solo || grupo.filter((m) => !estado.ausentes.includes(m.id)).length < 2
  const vistaMs = config.vista_ms || 8000

  function parche(p: Partial<EstadoCodigo>) {
    setEstado((e) => ({ ...e, ...p }))
  }

  function cerrarRonda(fila: FilaCodigo) {
    const filas = [...estado.filas.filter((f) => f[0] !== r), fila]
    const sigue = r + 1 < RONDAS
    parche({
      filas,
      ronda: sigue ? r + 1 : r,
      terminado: !sigue,
      vistoMs: 0,
      intentos: 0,
      tecleado: {},
      rondaInicioMs: sigue ? Date.now() : 0,
    })
    setEditando('')
    setFallos([])
    setAviso(null)
  }

  function comprobar() {
    const malos = dictan.filter(
      (m) => !trozoCorrecto(config, r, m, (estado.tecleado[m] || '').split('').map(Number))
    )
    const intentos = estado.intentos + 1
    const tecleado = dictan.map((m) => estado.tecleado[m] || '').join('.')
    const ms = estado.rondaInicioMs ? Date.now() - estado.rondaInicioMs : 0
    if (!malos.length) {
      cerrarRonda([r, 't', tecleado, intentos, ms, 1])
      setAviso({ bien: true, texto: `${tx.ronda(r + 1)}: ${tx.bien}` })
      return
    }
    if (intentos >= (config.intentos || 3)) {
      cerrarRonda([r, 't', tecleado, intentos, ms, 0])
      setAviso({ bien: false, texto: `${tx.ronda(r + 1)}: ${tx.sinIntentos}` })
      return
    }
    parche({ intentos })
    setFallos(malos)
  }

  async function enviar(sinJugar = false) {
    if (envio === 'enviando') return
    registrarEvidencia(nodo, sinJugar ? evidenciaSinJugar(estado.ausentes) : evidenciaCodigo(estado, Date.now()))
    setEnvio('enviando')
    const res = await onWin(0, undefined)
    if (res === false) setEnvio('fallo')
  }

  const botonEnviar = (sinJugar = false) => (
    <>
      {envio === 'fallo' ? <small style={{ ...detalle, color: 'var(--mg-bad)' }}>{tx.noSeAcepto}</small> : null}
      <button
        type="button"
        className="saga-toque"
        style={botonPrincipal}
        disabled={envio === 'enviando' || submitting}
        onClick={() => void enviar(sinJugar)}
      >
        {envio === 'enviando' ? tx.enviando : envio === 'fallo' ? tx.reintentar : sinJugar ? tx.seguirSolo : tx.seguir}
      </button>
    </>
  )

  const cabecera = (
    <Cabecera grupo={tx.grupo} sinRed={tx.sinRed} paso={estado.empezado && !estado.terminado ? tx.ronda(r + 1) : undefined} aviso={aviso} />
  )
  const ausentes = (
    <Ausentes grupo={grupo} user={user} ausentes={estado.ausentes} texto={tx.falta} onCambio={(a) => parche({ ausentes: a })} />
  )

  if (!estado.empezado) {
    return (
      <div style={pantalla} data-grupo-paso="intro">
        {cabecera}
        <ObjetoDeJuego src={objeto} />
        <h3 style={titulo}>{tx.titulo}</h3>
        <ol style={{ ...detalle, margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
          {tx.reglas.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
        <div style={caja}>
          <b>{tx.fila}</b>
          <small style={detalle}>{grupo.map((m) => `${m.nombre}${m.id === user ? ` ${tx.tu}` : ''}`).join(' · ')}</small>
        </div>
        <small style={detalle}>{textoTiempoFijo(gl, config.tiempo_fijo_s)}</small>
        {config.solo ? null : ausentes}
        {sinGrupo ? (
          <>
            <p style={detalle}>{tx.soloAviso}</p>
            {botonEnviar(true)}
          </>
        ) : (
          <button
            type="button"
            className="saga-toque"
            style={botonDeInicio}
            onClick={() => {
              parche({ empezado: true, inicioMs: Date.now(), rondaInicioMs: Date.now() })
              onComezar?.()
            }}
          >
            {tx.empezar}
          </button>
        )}
      </div>
    )
  }

  if (estado.terminado) {
    const mias = estado.filas.filter((f) => f[1] === 't')
    return (
      <div style={pantalla} data-grupo-paso="fin">
        {cabecera}
        <h3 style={titulo}>{tx.fin}</h3>
        {mias.length ? <b style={premio}>{tx.resumen(mias.filter((f) => f[5] === 1).length, mias.length)}</b> : null}
        <div style={caja}>
          <small style={detalle}>{textoTiempoFijo(gl, config.tiempo_fijo_s)}</small>
          <small style={detalle}>{tx.seConfirma}</small>
        </div>
        {botonEnviar()}
      </div>
    )
  }

  if (!teclista) {
    return (
      <div style={pantalla} data-grupo-paso="sin-grupo">
        {cabecera}
        <p style={detalle}>{tx.soloAviso}</p>
        {ausentes}
        {botonEnviar()}
      </div>
    )
  }

  if (teclista === user) {
    const largo = config.largo || 4
    return (
      <div style={pantalla} data-grupo-paso="teclear">
        {cabecera}
        <h3 style={titulo}>{tx.teclea}</h3>
        <p style={detalle}>{tx.tecleaDetalle}</p>
        <div style={{ display: 'grid', gap: 6 }}>
          {dictan.map((m) => (
            <button
              key={m}
              type="button"
              className="saga-toque"
              style={{
                ...botonSecundario,
                display: 'flex',
                justifyContent: 'space-between',
                padding: '0 14px',
                outline: editando === m ? '2px solid var(--theme-primary)' : fallos.includes(m) ? '2px solid var(--mg-bad)' : 'none',
              }}
              onClick={() => setEditando(m)}
            >
              <span>{tx.trozoDe(nombre(m))}</span>
              <b style={{ letterSpacing: 4 }}>{(estado.tecleado[m] || '').padEnd(largo, '·')}</b>
            </button>
          ))}
        </div>
        {editando ? (
          <Teclado
            valor={estado.tecleado[editando] || ''}
            largo={largo}
            borrar={tx.borrar}
            onCambio={(v) => {
              parche({ tecleado: { ...estado.tecleado, [editando]: v } })
              if (v.length === largo) {
                const siguiente = dictan.find((m) => m !== editando && (estado.tecleado[m] || '').length < largo)
                if (siguiente) setEditando(siguiente)
              }
            }}
          />
        ) : null}
        {fallos.length ? (
          <small style={{ ...detalle, color: 'var(--mg-bad)' }}>{tx.mal(fallos.map(nombre).join(', '))}</small>
        ) : null}
        <small style={detalle}>{tx.intento(estado.intentos + 1, config.intentos || 3)}</small>
        <button
          type="button"
          className="saga-toque"
          style={botonPrincipal}
          disabled={dictan.some((m) => (estado.tecleado[m] || '').length < largo)}
          onClick={comprobar}
        >
          {tx.comprobar}
        </button>
        {ausentes}
      </div>
    )
  }

  if (dictan.includes(user)) {
    const restante = Math.max(0, vistaMs - estado.vistoMs)
    return (
      <div style={pantalla} data-grupo-paso="dictar">
        {cabecera}
        <h3 style={titulo}>{tx.tuTrozo}</h3>
        <TrozoSecreto
          digitos={fragmentoDe(config.clave, r, config.largo || 4)}
          restanteMs={restante}
          ayuda={tx.ver}
          oculto={tx.escondido}
          onVisto={(ms) => setEstado((e) => ({ ...e, vistoMs: Math.min(vistaMs, e.vistoMs + ms) }))}
        />
        <small style={{ ...detalle, textAlign: 'center' }}>
          {restante > 0 ? tx.quedan(Math.ceil(restante / 1000)) : tx.agotado}
        </small>
        <p style={detalle}>{tx.dicta(nombre(teclista))}</p>
        <button
          type="button"
          className="saga-toque"
          style={botonPrincipal}
          onClick={() => cerrarRonda([r, 'f', '', 0, estado.vistoMs, 0])}
        >
          {tx.hecho}
        </button>
        {ausentes}
      </div>
    )
  }

  // Marcado como ausente en su propio móvil por error: que lo desmarque o siga sin ronda.
  return (
    <div style={pantalla} data-grupo-paso="espera">
      {cabecera}
      <p style={detalle}>{tx.esperaA(nombre(teclista))}</p>
      <button type="button" className="saga-toque" style={botonPrincipal} onClick={() => cerrarRonda([r, '-', '', 0, 0, 0])}>
        {tx.sigue}
      </button>
      {ausentes}
    </div>
  )
}
