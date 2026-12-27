import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '../../../../i18n/useI18n'
import type { PlayerStage } from '../../../../types/player'
import { registrarEvidencia, muestrasRecientes } from '../../../avance/evidencia'
import { encolar } from '../../../offline/cola'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import { FamilyRuntimeHost } from '../../core/FamilyRuntimeHost'
import { resolveMinigame, type ResolvedMinigame } from '../../core/resolver'
import {
  GLIFO,
  esperaTrasFallos,
  evidenciaDeCofre,
  ganarLlave,
  guardarEstado,
  leerEstado,
  penalizacionMs,
  probar,
  type ConfigDeCofre,
} from './cerradura'
import { CofreSvg } from './CofreSvg'

/**
 * Cerradura de tres llaves (boceto v3 06 y 07): ganar tu llave con un reto corto, decirla en voz alta, teclear las tres
 * en TU móvil y abrir tu cofre, sin red. Ver backend/app/runtime/cerradura.py para las reglas y lo que comprueba el
 * servidor. El reloj del nodo arranca al teclear (no al llegar): esperar al grupo no cuesta.
 */

const TEXTOS = {
  es: {
    grupo: 'Juego de grupo',
    sinRed: 'Funciona sin red',
    titulo: 'Cerradura de tres llaves',
    tu: '(tú)',
    libre: 'sin dueño',
    yMas: (n: number) => ` +${n}`,
    pista: 'Dile tu llave al grupo y pregunta las suyas: tu móvil no puede saberlas.',
    ganar: 'Ganar tu llave',
    teclearBoton: 'Teclear la combinación',
    jugarSuya: 'Jugar su llave (+1 min)',
    jugarLibre: 'Jugar esta llave',
    paso: (n: number) => `Paso ${n} de 4`,
    ganaTitulo: 'Gana tu llave',
    ganaOtra: (nombre: string) => `Juega la llave de ${nombre}`,
    ganaDetalle: 'Un reto corto, sólo tuyo.',
    tuLlave: (n: number) => `Tu llave: ${n}`,
    suLlave: (nombre: string, n: number) => `La llave de ${nombre}: ${n}`,
    dila: 'Díselo en voz alta al grupo',
    siNoLlega: 'Si alguien no llega: «Jugar su llave» (+1 min)',
    volver: 'Volver al cofre',
    teclearTitulo: 'Teclea las tres llaves',
    enElOrden: 'En el orden del cofre:',
    cadaUno: 'Cada uno lo teclea en SU móvil',
    abrir: 'Abrir',
    borrar: 'Borrar',
    noAbre: 'No abre. Pregunta otra vez las llaves.',
    espera: (s: number) => `Espera ${s} s para volver a probar`,
    abierto: '¡Cofre abierto!',
    premio: (n: number) => `+${n} estrellas`,
    comprobado: 'Comprobado en tu móvil, sin red.',
    seConfirma: 'Se confirma cuando tengas cobertura.',
    losDemas: 'Tus compañeros abren el suyo en sus móviles.',
    prestadas: (n: number) =>
      n === 1 ? 'Jugaste 1 llave ajena: +1 min.' : `Jugaste ${n} llaves ajenas: +${n} min.`,
    seguir: 'Seguir la ruta',
    enviando: 'Guardando…',
    reintentar: 'Reintentar',
    noSeAcepto: 'No se ha podido guardar el cofre. Vuelve a intentarlo.',
    cerradura: (s: string) => `Cerradura ${s}`,
  },
  gl: {
    grupo: 'Xogo de grupo',
    sinRed: 'Funciona sen rede',
    titulo: 'Pechadura de tres chaves',
    tu: '(ti)',
    libre: 'sen dono',
    yMas: (n: number) => ` +${n}`,
    pista: 'Dille a túa chave ao grupo e pregunta as súas: o teu móbil non pode sabelas.',
    ganar: 'Gañar a túa chave',
    teclearBoton: 'Teclear a combinación',
    jugarSuya: 'Xogar a súa chave (+1 min)',
    jugarLibre: 'Xogar esta chave',
    paso: (n: number) => `Paso ${n} de 4`,
    ganaTitulo: 'Gaña a túa chave',
    ganaOtra: (nombre: string) => `Xoga a chave de ${nombre}`,
    ganaDetalle: 'Un reto curto, só teu.',
    tuLlave: (n: number) => `A túa chave: ${n}`,
    suLlave: (nombre: string, n: number) => `A chave de ${nombre}: ${n}`,
    dila: 'Dillo en voz alta ao grupo',
    siNoLlega: 'Se alguén non chega: «Xogar a súa chave» (+1 min)',
    volver: 'Volver ao cofre',
    teclearTitulo: 'Teclea as tres chaves',
    enElOrden: 'Na orde do cofre:',
    cadaUno: 'Cada un tecléao no SEU móbil',
    abrir: 'Abrir',
    borrar: 'Borrar',
    noAbre: 'Non abre. Pregunta outra vez as chaves.',
    espera: (s: number) => `Agarda ${s} s para volver probar`,
    abierto: 'Cofre aberto!',
    premio: (n: number) => `+${n} estrelas`,
    comprobado: 'Comprobado no teu móbil, sen rede.',
    seConfirma: 'Confírmase cando teñas cobertura.',
    losDemas: 'Os teus compañeiros abren o seu nos seus móbiles.',
    prestadas: (n: number) =>
      n === 1 ? 'Xogaches 1 chave allea: +1 min.' : `Xogaches ${n} chaves alleas: +${n} min.`,
    seguir: 'Seguir a ruta',
    enviando: 'Gardando…',
    reintentar: 'Tentar de novo',
    noSeAcepto: 'Non se puido gardar o cofre. Téntao de novo.',
    cerradura: (s: string) => `Pechadura ${s}`,
  },
}

type Paso = 'cofre' | 'reto' | 'llave' | 'teclear' | 'abierto'

export interface CerraduraRuntimeProps {
  resolved: ResolvedMinigame
  stage: PlayerStage
  user: string
  submitting: boolean
  /** Sale al pulsar «Seguir la ruta» (o sola a los pocos segundos): el nodo avanza y la hoja se cierra. */
  onWin: (penaltyMs?: number, tecleoMs?: number) => Promise<void | boolean>
  onComezar?: () => void
  onCerrar?: () => void
}

export function CerraduraRuntimeScreen({
  resolved,
  stage,
  user,
  submitting,
  onWin,
  onComezar,
}: CerraduraRuntimeProps) {
  const { locale } = useI18n()
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  const config = resolved.config as unknown as ConfigDeCofre
  const nodo = String(stage.id ?? '')
  const [estado, setEstado] = useState(() => leerEstado(user, nodo))
  const [paso, setPaso] = useState<Paso>(() =>
    leerEstado(user, nodo).abierto ? 'abierto' : 'cofre'
  )
  const [jugando, setJugando] = useState(config.mio)
  const [tecleado, setTecleado] = useState<number[]>([])
  const [mal, setMal] = useState(false)
  const [bloqueadoHasta, setBloqueadoHasta] = useState(() => estado.bloqueadoHasta || 0)
  const [ahora, setAhora] = useState(() => Date.now())
  // Si el cofre sigue siendo el nodo en juego, su apertura aún no ha salido (aunque el móvil ya lo abriese).
  const [envio, setEnvio] = useState<'sin_enviar' | 'enviando' | 'fallo'>('sin_enviar')
  const relojArrancado = useRef(false)
  const tecleoDesde = useRef(0)

  // Fuera del reto no hay nada que memorizar: salir de la app (esperando al grupo, con el móvil en el bolsillo) no cuenta.
  useSinRetoEnPantalla(paso !== 'reto')

  useEffect(() => guardarEstado(user, nodo, estado), [user, nodo, estado])

  useEffect(() => {
    if (bloqueadoHasta <= ahora) return undefined
    const t = window.setTimeout(() => setAhora(Date.now()), 500)
    return () => window.clearTimeout(t)
  }, [bloqueadoHasta, ahora])

  const reto = useMemo(
    () =>
      resolveMinigame({
        type: 'circuit_matrix',
        config: config.reto_config || { game_id: 'spark_radar' },
      }),
    [config.reto_config]
  )
  const nombre = (i: number) => {
    const c = config.cerraduras[i]
    if (!c || c.libre) return tx.libre
    const primero = c.duenos.find((d) => d.id === user) || c.duenos[0]
    return `${primero.nombre}${i === config.mio ? ` ${tx.tu}` : ''}${c.duenos.length > 1 ? tx.yMas(c.duenos.length - 1) : ''}`
  }
  const colores = config.cerraduras.map((c) => c.color)
  const conocidas = [0, 1, 2].map((i) => Boolean(estado.llaves[i]))

  function ganar(i: number) {
    const nuevo = ganarLlave(estado, config, i, Date.now())
    setEstado(nuevo)
    if (i === config.mio && !estado.llaves[i]) {
      // «Gané mi llave»: cuándo y dónde. El servidor lo cruza con las aperturas del grupo (por la cola, sin red también).
      void encolar({
        user,
        type: 'llave_ganada',
        source: 'offline_queue',
        node_id: nodo,
        payload: { simbolo: i, evidence: { gps: muestrasRecientes(2) } },
      }).catch(() => undefined)
    }
    setPaso('llave')
  }

  async function enviar() {
    if (envio === 'enviando') return
    registrarEvidencia(nodo, evidenciaDeCofre(estado, config, estado.combinacion || []))
    setEnvio('enviando')
    const r = await onWin(penalizacionMs(estado, config), estado.tecleoMs)
    if (r === false) setEnvio('fallo')
  }

  // «¡Cofre abierto!» se ve unos segundos y el avance sale solo (o antes, con «Seguir la ruta»).
  const enviarRef = useRef(enviar)
  enviarRef.current = enviar
  useEffect(() => {
    if (paso !== 'abierto' || envio !== 'sin_enviar') return undefined
    const t = window.setTimeout(() => void enviarRef.current(), 6000)
    return () => window.clearTimeout(t)
  }, [paso, envio])

  function teclear() {
    if (!relojArrancado.current) {
      relojArrancado.current = true
      tecleoDesde.current = Date.now()
      onComezar?.()
    }
    setTecleado([])
    setPaso('teclear')
  }

  function abrir() {
    const r = probar(estado, config, tecleado)
    if (r.abre) {
      setEstado({ ...r.estado, combinacion: tecleado, tecleoMs: tecleoDesde.current ? Date.now() - tecleoDesde.current : undefined })
      setPaso('abierto')
      return
    }
    const espera = esperaTrasFallos(r.estado.fallos)
    setEstado(espera ? { ...r.estado, bloqueadoHasta: Date.now() + espera } : r.estado)
    setMal(true)
    setTecleado([])
    if (espera) {
      setBloqueadoHasta(Date.now() + espera)
      setAhora(Date.now())
    }
    window.setTimeout(() => setMal(false), 1600)
  }

  const cabecera = (n: number) => <span style={chipPaso}>{tx.paso(n)}</span>

  if (paso === 'reto' && reto) {
    const propio = jugando === config.mio
    return (
      <div style={pantalla} data-cofre-paso="reto">
        {cabecera(1)}
        <h3 style={titulo}>{propio ? tx.ganaTitulo : tx.ganaOtra(nombre(jugando))}</h3>
        <p style={detalle}>{tx.ganaDetalle}</p>
        <FamilyRuntimeHost
          key={`llave-${jugando}`}
          resolved={reto}
          stage={{ ...stage, id: `${nodo}-llave-${jugando}` }}
          helperText=""
          submitting={false}
          onWin={async () => {
            ganar(jugando)
            return true
          }}
          onComezar={() => undefined}
        />
      </div>
    )
  }

  if (paso === 'llave') {
    const llave = estado.llaves[jugando]?.valor ?? 0
    const propio = jugando === config.mio
    return (
      <div style={pantalla} data-cofre-paso="llave">
        {cabecera(2)}
        <h3 style={titulo}>{propio ? tx.tuLlave(llave) : tx.suLlave(nombre(jugando), llave)}</h3>
        <div style={centro}>
          <CofreSvg colores={colores} encendidas={conocidas} ancho={170} />
        </div>
        <div style={{ ...tarjetaLlave, borderColor: colores[jugando] }}>
          <span style={{ display: 'grid', gap: 4 }}>
            <b style={{ color: colores[jugando] }}>
              {GLIFO[jugando]} {nombre(jugando)}
            </b>
            <small style={detalle}>{tx.dila}</small>
          </span>
          <b style={digitoGrande}>{llave}</b>
        </div>
        <small style={{ ...detalle, textAlign: 'center' }}>{tx.siNoLlega}</small>
        <button
          type="button"
          className="saga-toque"
          style={botonPrincipal}
          onClick={() => setPaso('cofre')}
        >
          {tx.volver}
        </button>
      </div>
    )
  }

  if (paso === 'teclear') {
    const restante = Math.ceil(Math.max(0, bloqueadoHasta - ahora) / 1000)
    const pulsar = (d: number) => tecleado.length < 3 && !restante && setTecleado([...tecleado, d])
    return (
      <div style={pantalla} data-cofre-paso="teclear">
        {cabecera(3)}
        <h3 style={titulo}>{tx.teclearTitulo}</h3>
        <p style={detalle}>
          {tx.enElOrden} {GLIFO.join(' ')}
        </p>
        <div style={filaCasillas}>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              aria-label={tx.cerradura(GLIFO[i])}
              style={{ ...casilla, borderColor: mal ? 'var(--mg-bad)' : colores[i] }}
            >
              {tecleado[i] ?? '_'}
            </span>
          ))}
        </div>
        <div style={teclado}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d) => (
            <button
              key={d}
              type="button"
              className="saga-toque"
              style={tecla}
              onClick={() => pulsar(d)}
              disabled={Boolean(restante)}
            >
              {d}
            </button>
          ))}
        </div>
        <p
          style={{
            ...detalle,
            textAlign: 'center',
            color: mal || restante ? 'var(--mg-bad)' : 'var(--mg-warn)',
            fontWeight: 800,
          }}
        >
          {restante ? tx.espera(restante) : mal ? tx.noAbre : tx.cadaUno}
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
          <button
            type="button"
            className="saga-toque"
            style={botonSecundario}
            onClick={() => setTecleado(tecleado.slice(0, -1))}
          >
            {tx.borrar}
          </button>
          <button
            type="button"
            className="saga-toque"
            style={tecleado.length === 3 ? botonPrincipal : { ...botonPrincipal, opacity: 0.45 }}
            disabled={tecleado.length !== 3 || Boolean(restante)}
            onClick={abrir}
          >
            {tx.abrir}
          </button>
        </div>
      </div>
    )
  }

  if (paso === 'abierto') {
    return (
      <div style={pantalla} data-cofre-paso="abierto">
        {cabecera(4)}
        <h3 style={titulo}>{tx.abierto}</h3>
        <div style={centro}>
          <CofreSvg colores={colores} encendidas={[true, true, true]} abierto ancho={190} />
        </div>
        <b style={premio}>
          {tx.premio(config.premio_estrellas)}
          {stage.reward?.label ? ` · ${stage.reward.label}` : ''}
        </b>
        <div style={caja}>
          <b>{tx.comprobado}</b>
          <small style={detalle}>
            {tx.seConfirma} {tx.losDemas}
            {estado.prestadas.length ? ` ${tx.prestadas(estado.prestadas.length)}` : ''}
          </small>
        </div>
        {envio === 'fallo' ? (
          <>
            <small style={{ ...detalle, color: 'var(--mg-bad)' }}>{tx.noSeAcepto}</small>
            <button
              type="button"
              className="saga-toque"
              style={botonPrincipal}
              onClick={() => void enviar()}
            >
              {tx.reintentar}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="saga-toque"
            style={botonPrincipal}
            disabled={envio === 'enviando' || submitting}
            onClick={() => void enviar()}
          >
            {envio === 'enviando' ? tx.enviando : tx.seguir}
          </button>
        )}
      </div>
    )
  }

  // El cofre (boceto 06).
  const tengoLaMia = conocidas[config.mio]
  return (
    <div style={pantalla} data-cofre-paso="cofre">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ ...chip, background: MAGENTA, color: TINTA }}>
          {tx.grupo}
        </span>
        <span style={{ ...chip, background: 'var(--mg-good-fondo)', color: 'var(--mg-good)' }}>
          {tx.sinRed}
        </span>
      </div>
      <h3 style={titulo}>{tx.titulo}</h3>
      <div style={centro}>
        <CofreSvg colores={colores} encendidas={conocidas} ancho={190} />
      </div>
      <div style={filaTarjetas}>
        {config.cerraduras.map((c, i) => (
          <div
            key={c.simbolo}
            style={{ ...tarjeta, borderColor: c.color }}
            data-cerradura={c.simbolo}
          >
            <span style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0, maxWidth: '100%' }}>
              <b style={{ color: `color-mix(in srgb, ${c.color} 40%, var(--mg-text))` }}>{GLIFO[i]}</b>
              {/* 26/12: en la tuya, «Tú»: con el nombre delante no cabía y se cortaba justo el «(tú)». */}
              <small style={recorte}>{i === config.mio ? 'Tú' : nombre(i)}</small>
            </span>
            <b style={digito}>{estado.llaves[i] ? estado.llaves[i].valor : '?'}</b>
            {!estado.llaves[i] && i !== config.mio ? (
              <button
                type="button"
                className="saga-toque"
                style={enlace}
                onClick={() => {
                  setJugando(i)
                  setPaso('reto')
                }}
              >
                {c.libre ? tx.jugarLibre : tx.jugarSuya}
              </button>
            ) : null}
          </div>
        ))}
      </div>
      <p style={detalle}>{tx.pista}</p>
      <button
        type="button"
        className="saga-toque"
        style={botonPrincipal}
        onClick={() => {
          if (tengoLaMia) teclear()
          else {
            setJugando(config.mio)
            setPaso('reto')
          }
        }}
      >
        {tengoLaMia ? tx.teclearBoton : tx.ganar}
      </button>
    </div>
  )
}

const TINTA = '#141a28' // no-tema: sobre el magenta, igual en los tres temas
const MAGENTA = '#d946ef' // no-tema: el color de los nodos de minijuego (COLOR_TIPO.minijuego)
const pantalla: CSSProperties = {
  display: 'grid',
  gap: 12,
  padding: '4px 2px 8px',
  color: 'var(--mg-text)',
}
const titulo: CSSProperties = { margin: 0, fontSize: 22, fontWeight: 900, letterSpacing: '-0.02em' }
const detalle: CSSProperties = {
  margin: 0,
  fontSize: 13,
  color: 'var(--mg-text-2)',
  lineHeight: 1.4,
}
const centro: CSSProperties = { display: 'grid', placeItems: 'center' }
const chip: CSSProperties = {
  padding: '4px 10px',
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 800,
  color: 'var(--mg-text)',
}
const chipPaso: CSSProperties = {
  ...chip,
  justifySelf: 'start',
  background: 'var(--mg-cell)',
  color: 'var(--mg-text-2)',
}
const filaTarjetas: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(3, 1fr)',
  gap: 8,
}
const tarjeta: CSSProperties = {
  display: 'grid',
  gap: 6,
  justifyItems: 'center',
  padding: '10px 6px',
  borderRadius: 14,
  border: '2px solid',
  background: 'var(--mg-cell)',
  minWidth: 0,
}
const digito: CSSProperties = {
  fontSize: 30,
  fontWeight: 900,
  lineHeight: 1,
  fontVariantNumeric: 'tabular-nums',
}
const digitoGrande: CSSProperties = { ...digito, fontSize: 44 }
const enlace: CSSProperties = {
  border: 'none',
  background: 'transparent',
  color: 'var(--mg-text-2)',
  fontSize: 12,
  fontWeight: 800,
  textDecoration: 'underline',
  cursor: 'pointer',
  padding: 0,
}
const recorte: CSSProperties = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontWeight: 800,
}
const tarjetaLlave: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  padding: '12px 16px',
  borderRadius: 16,
  border: '2px solid',
  background: 'var(--mg-cell)',
}
const filaCasillas: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(3, 1fr)',
  gap: 12,
  padding: '0 12px',
}
const casilla: CSSProperties = {
  display: 'grid',
  placeItems: 'center',
  height: 76,
  borderRadius: 16,
  border: '3px solid',
  background: 'var(--mg-cell)',
  fontSize: 36,
  fontWeight: 900,
  fontVariantNumeric: 'tabular-nums',
}
const teclado: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }
const tecla: CSSProperties = {
  minHeight: 48,
  borderRadius: 12,
  border: 'none',
  background: 'var(--mg-cell)',
  color: 'var(--mg-text)',
  fontSize: 20,
  fontWeight: 900,
  cursor: 'pointer',
}
const botonPrincipal: CSSProperties = {
  minHeight: 52,
  borderRadius: 16,
  border: 'none',
  background: 'var(--theme-primary)',
  color: 'var(--mg-on-primary)',
  fontSize: 16,
  fontWeight: 900,
  cursor: 'pointer',
}
const botonSecundario: CSSProperties = {
  ...botonPrincipal,
  background: 'var(--mg-cell)',
  color: 'var(--mg-text)',
}
const premio: CSSProperties = {
  textAlign: 'center',
  fontSize: 17,
  fontWeight: 900,
  color: 'var(--mg-warn)',
}
const caja: CSSProperties = {
  display: 'grid',
  gap: 4,
  padding: 12,
  borderRadius: 14,
  background: 'var(--mg-cell)',
}
