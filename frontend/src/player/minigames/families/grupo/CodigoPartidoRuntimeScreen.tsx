import objeto from '../../objetos3d/partido.webp'
import anda from '../../objetos3d/partido_anda.webp'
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
  mascaraDe,
  teclistaDe,
  trozoCorrecto,
  type ConfigCodigo,
  type EstadoCodigo,
} from './grupo'
import {
  Final,
  Inicio,
  MAGENTA,
  Pantalla,
  SiAlgoFalla,
  Teclado,
  botonPrincipal,
  botonSecundario,
  detalle,
  frase,
  premio,
  titulo,
  type AvisoDeRonda,
  type GrupoEnPantalla,
} from './piezas'

/**
 * Código partido (6/12): el código de cada ronda está repartido entre los móviles del grupo. Cada uno mira SU trozo (8 s
 * en total por ronda, manteniendo pulsado) y se lo dicta de memoria a quien teclea; la fila gira y cada ronda teclea
 * otro. Sin red: el móvil de quien teclea comprueba cada trozo con su huella. Con 2 el trozo es de 6 cifras; con 5, de 3.
 * Ver backend/app/runtime/grupo.py (`revisar_codigo`) para lo que rehace el servidor.
 */

const TEXTOS = {
  es: {
    titulo: 'Código partido',
    resumen: 'El código está repartido: cada móvil guarda un trozo.',
    pasos: [
      'Mira tu trozo: tienes 8 segundos en cada ronda.',
      'Díctaselo de memoria a quien teclea.',
      'En cada ronda teclea otra persona, con 3 intentos.',
    ],
    ronda: (n: number) => `Ronda ${n} de ${RONDAS}`,
    tuTrozo: (n: string) => `Díctaselo a ${n}`,
    ver: 'Mantén pulsado para ver tu trozo',
    escondido: 'Tu trozo está escondido',
    quedan: (s: number) => `Te quedan ${s} s de mirar.`,
    agotado: 'Ya no puedes mirarlo más: de memoria.',
    espera: (n: string) => `Espera a que ${n} diga si está bien.`,
    hecho: 'Ya ha comprobado: siguiente ronda',
    teclea: 'Tecleas tú',
    tecleaDetalle: 'Toca un nombre y escribe lo que te dicte.',
    borrar: 'Borrar',
    comprobar: 'Comprobar',
    intento: (i: number, n: number) => `Intento ${i} de ${n}`,
    mal: (nombres: string) => `No cuadra lo de ${nombres}.`,
    bien: '¡código entero!',
    sinIntentos: 'se acabaron los intentos.',
    sigue: 'Siguiente ronda',
    esperaA: (n: string) => `Teclea ${n}. Cuando acabe, pasad a la siguiente ronda.`,
    fin: 'Fin del código',
    resumenFinal: (ok: number, de: number) => `Rondas que tecleaste enteras: ${ok} de ${de}`,
    premio: (n: number) => `Hasta ${n} ${n === 1 ? 'estrella' : 'estrellas'} para el grupo`,
  },
  gl: {
    titulo: 'Código partido',
    resumen: 'O código está repartido: cada móbil garda un anaco.',
    pasos: [
      'Mira o teu anaco: tes 8 segundos en cada rolda.',
      'Dítallo de memoria a quen teclea.',
      'En cada rolda teclea outra persoa, con 3 intentos.',
    ],
    ronda: (n: number) => `Rolda ${n} de ${RONDAS}`,
    tuTrozo: (n: string) => `Dítallo a ${n}`,
    ver: 'Mantén premido para ver o teu anaco',
    escondido: 'O teu anaco está agochado',
    quedan: (s: number) => `Quédanche ${s} s de mirar.`,
    agotado: 'Xa non podes miralo máis: de memoria.',
    espera: (n: string) => `Agarda a que ${n} diga se está ben.`,
    hecho: 'Xa comprobou: seguinte rolda',
    teclea: 'Tecleas ti',
    tecleaDetalle: 'Toca un nome e escribe o que che dite.',
    borrar: 'Borrar',
    comprobar: 'Comprobar',
    intento: (i: number, n: number) => `Intento ${i} de ${n}`,
    mal: (nombres: string) => `Non cadra o de ${nombres}.`,
    bien: 'código enteiro!',
    sinIntentos: 'rematáronse os intentos.',
    sigue: 'Seguinte rolda',
    esperaA: (n: string) => `Teclea ${n}. Cando remate, pasade á seguinte rolda.`,
    fin: 'Fin do código',
    resumenFinal: (ok: number, de: number) => `Roldas que tecleaches enteiras: ${ok} de ${de}`,
    premio: (n: number) => `Ata ${n} ${n === 1 ? 'estrela' : 'estrelas'} para o grupo`,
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
        minHeight: 132,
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
        <b style={{ fontSize: 46, letterSpacing: 10 }}>{digitos.join('')}</b>
      ) : (
        <span style={{ display: 'grid', gap: 4, justifyItems: 'center' }}>
          <b style={{ fontSize: 28, letterSpacing: 6 }}>• • •</b>
          <small style={{ fontSize: 15, fontWeight: 800 }}>{ayuda}</small>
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
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  const config = resolved.config as unknown as ConfigCodigo
  const nodo = String(stage.id ?? '')
  const [estado, setEstado] = useState<EstadoCodigo>(() => leer('codigo', user, nodo, codigoVacio))
  const [editando, setEditando] = useState('')
  const [fallos, setFallos] = useState<string[]>([])
  const [aviso, setAviso] = useState<AvisoDeRonda>(null)

  // Se juega mirando y hablando con el grupo: salir de la app no da ventaja (el trozo se esconde solo).
  useSinRetoEnPantalla(true)
  useEffect(() => guardar('codigo', user, nodo, estado), [user, nodo, estado])

  const miembros = config.grupo || []
  const nombre = (id: string) => miembros.find((m) => m.id === id)?.nombre ?? id
  const r = estado.ronda
  const teclista = teclistaDe(miembros, r, estado.ausentes)
  const dictan = dictanEn(miembros, r, estado.ausentes)
  const vistaMs = config.vista_ms || 8000
  const ronda = tx.ronda(r + 1)

  function parche(p: Partial<EstadoCodigo>) {
    setEstado((e) => ({ ...e, ...p }))
  }

  const grupo: GrupoEnPantalla = {
    equipo: config.equipo,
    miembros,
    user,
    ausentes: estado.ausentes,
    onAusentes: (ausentes) => parche({ ausentes }),
  }

  function cerrarRonda(papel: string, tecleado: string, intentos: number, ms: number, entero: 0 | 1) {
    const filas = [
      ...estado.filas.filter((f) => f[0] !== r),
      [r, papel, tecleado, intentos, ms, entero, mascaraDe(miembros, estado.ausentes)] as EstadoCodigo['filas'][number],
    ]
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
    if (!malos.length || intentos >= (config.intentos || 3)) {
      cerrarRonda('t', tecleado, intentos, ms, malos.length ? 0 : 1)
      setAviso({ bien: !malos.length, texto: `${ronda}: ${malos.length ? tx.sinIntentos : tx.bien}` })
      return
    }
    parche({ intentos })
    setFallos(malos)
    setEditando(malos[0])
  }

  const enviar = (sinJugar = false) => {
    registrarEvidencia(nodo, sinJugar ? evidenciaSinJugar(estado.ausentes) : evidenciaCodigo(estado, Date.now()))
    return onWin(0, undefined)
  }

  if (!estado.empezado) {
    return (
      <Inicio
        objeto={objeto}
        anda={anda}
        nombre={tx.titulo}
        resumen={tx.resumen}
        pasos={tx.pasos}
        grupo={grupo}
        solo={config.solo}
        tiempo={config.tiempo_fijo_s}
        submitting={submitting}
        onEmpezar={() => {
          parche({ empezado: true, inicioMs: Date.now(), rondaInicioMs: Date.now() })
          onComezar?.()
        }}
        onSinJugar={() => enviar(true)}
      />
    )
  }

  if (estado.terminado) {
    const mias = estado.filas.filter((f) => f[1] === 't')
    return (
      <Final
        nombre={tx.fin}
        objeto={objeto}
        estrellas={estado.filas.length && config.premio_estrellas ? tx.premio(config.premio_estrellas) : ''}
        tiempo={config.tiempo_fijo_s}
        submitting={submitting}
        onEnviar={() => enviar()}
      >
        {mias.length ? <b style={premio}>{tx.resumenFinal(mias.filter((f) => f[5] === 1).length, mias.length)}</b> : null}
      </Final>
    )
  }

  const siAlgoFalla = <SiAlgoFalla grupo={grupo} onTerminar={() => parche({ terminado: true, rondaInicioMs: 0 })} />

  if (teclista === user) {
    const largo = config.largo || 4
    const completo = dictan.every((m) => (estado.tecleado[m] || '').length >= largo)
    const enCurso = editando || dictan.find((m) => (estado.tecleado[m] || '').length < largo) || dictan[0]
    return (
      <Pantalla paso="teclear" ronda={`${ronda} · ${tx.intento(estado.intentos + 1, config.intentos || 3)}`} aviso={aviso}>
        <h3 style={titulo}>{tx.teclea}</h3>
        <p style={frase}>{tx.tecleaDetalle}</p>
        <div style={{ display: 'grid', gap: 6 }}>
          {dictan.map((m) => (
            <button
              key={m}
              type="button"
              className="saga-toque"
              style={{
                ...botonSecundario,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 14px',
                outline: fallos.includes(m) ? '2px solid var(--mg-bad)' : enCurso === m ? '2px solid var(--theme-primary)' : 'none',
              }}
              onClick={() => setEditando(m)}
            >
              <span>{nombre(m)}</span>
              <b style={{ letterSpacing: 5, fontSize: 21 }}>{(estado.tecleado[m] || '').padEnd(largo, '·')}</b>
            </button>
          ))}
        </div>
        {fallos.length ? (
          <p style={{ ...detalle, color: 'var(--mg-bad)', fontWeight: 800 }}>{tx.mal(fallos.map(nombre).join(', '))}</p>
        ) : null}
        <Teclado
          // Un trozo que no cuadra sigue a la vista, pero la primera cifra nueva empieza de cero.
          valor={fallos.includes(enCurso) ? '' : estado.tecleado[enCurso] || ''}
          largo={largo}
          borrar={tx.borrar}
          sinVisor
          onCambio={(v) => {
            parche({ tecleado: { ...estado.tecleado, [enCurso]: v } })
            setFallos(fallos.filter((f) => f !== enCurso))
            const siguiente = v.length === largo ? dictan.find((m) => m !== enCurso && (estado.tecleado[m] || '').length < largo) : enCurso
            setEditando(siguiente || enCurso)
          }}
        >
          <button
            type="button"
            className="saga-toque"
            style={completo ? botonPrincipal : { ...botonPrincipal, opacity: 0.45 }}
            disabled={!completo}
            onClick={comprobar}
          >
            {tx.comprobar}
          </button>
        </Teclado>
        {siAlgoFalla}
      </Pantalla>
    )
  }

  if (teclista && dictan.includes(user)) {
    const restante = Math.max(0, vistaMs - estado.vistoMs)
    return (
      <Pantalla paso="dictar" ronda={ronda} aviso={aviso}>
        <h3 style={titulo}>{tx.tuTrozo(nombre(teclista))}</h3>
        <TrozoSecreto
          digitos={fragmentoDe(config.clave, r, config.largo || 4)}
          restanteMs={restante}
          ayuda={tx.ver}
          oculto={tx.escondido}
          onVisto={(ms) => setEstado((e) => ({ ...e, vistoMs: Math.min(vistaMs, e.vistoMs + ms) }))}
        />
        <p style={{ ...detalle, textAlign: 'center' }}>
          {restante > 0 ? tx.quedan(Math.ceil(restante / 1000)) : tx.agotado} {tx.espera(nombre(teclista))}
        </p>
        <button type="button" className="saga-toque" style={botonPrincipal} onClick={() => cerrarRonda('f', '', 0, estado.vistoMs, 0)}>
          {tx.hecho}
        </button>
        {siAlgoFalla}
      </Pantalla>
    )
  }

  // Nadie con quien jugar (todos marcados): que los desmarque o acabe aquí.
  return (
    <Pantalla paso={teclista ? 'espera' : 'sin-grupo'} ronda={ronda}>
      {teclista ? <p style={frase}>{tx.esperaA(nombre(teclista))}</p> : null}
      {teclista ? (
        <button type="button" className="saga-toque" style={botonPrincipal} onClick={() => cerrarRonda('-', '', 0, 0, 0)}>
          {tx.sigue}
        </button>
      ) : null}
      {siAlgoFalla}
    </Pantalla>
  )
}
