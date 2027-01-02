import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '../../../../i18n/useI18n'
import type { PlayerStage } from '../../../../types/player'
import { registrarEvidencia, muestrasRecientes } from '../../../avance/evidencia'
import { encolar } from '../../../offline/cola'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import { FamilyRuntimeHost } from '../../core/FamilyRuntimeHost'
import { useVictoriaAlMomento } from '../../core/victoriaAlMomento'
import { resolveMinigame, type ResolvedMinigame } from '../../core/resolver'
import {
  GLIFO,
  esperaTrasFallos,
  evidenciaDeCofre,
  ganarLlave,
  guardarEstado,
  leerEstado,
  llaveDeSemilla,
  penalizacionMs,
  probar,
  type ConfigDeCofre,
} from './cerradura'
import { botonPrincipal, botonSecundario, caja, detalle, premio, titulo } from '../grupo/piezas'
import { ObjetoDeJuego } from '../../core/ObjetoDeJuego'
import objeto from '../../objetos3d/tres_llaves.webp'
import anda from '../../objetos3d/tres_llaves_anda.webp'
import cofreAbierto from '../../objetos3d/cofre_abierto.webp'

/**
 * Cerradura de tres llaves (boceto v3 06 y 07): ganar tu llave con un reto corto, decirla en voz alta, teclear las tres
 * en TU móvil y abrir tu cofre, sin red. Ver backend/app/runtime/cerradura.py para las reglas y lo que comprueba el
 * servidor. El reloj del nodo arranca al teclear (no al llegar): esperar al grupo no cuesta.
 */

const TEXTOS = {
  es: {
    enGrupo: 'En grupo, sin cobertura también',
    titulo: 'Cerradura de tres llaves',
    tu: '(tú)',
    tuya: 'Tú',
    libre: 'sin dueño',
    yMas: (n: number) => ` +${n}`,
    pista: 'Cada uno gana una llave y dice su número en alto. Con los tres, abrís cada uno en vuestro móvil.',
    pistaTengo: 'Di tu número en alto y pregunta los otros dos: tu móvil no puede saberlos.',
    ganar: 'Ganar tu llave',
    teclearBoton: 'Teclear la combinación',
    jugarSuya: 'Jugarla yo, +1 min',
    jugarLibre: 'Ganarla',
    paso: (n: number) => `Paso ${n} de 4`,
    ganaTitulo: 'Gana tu llave',
    ganaOtra: (nombre: string) => `Juega la llave de ${nombre}`,
    tuLlave: (n: number) => `Tu llave: ${n}`,
    yaTuya: '¡Ya tienes tu llave!',
    yaSuya: (nombre: string) => `Ya tienes la llave de ${nombre}`,
    dila: 'Díselo en voz alta al grupo',
    siNoLlega: 'Si alguien no llega, juega tú su llave: +1 min.',
    volver: 'Volver al cofre',
    teclearTitulo: 'Teclea las llaves que te faltan',
    lasTres: 'Ya tienes las tres llaves',
    cadaUno: 'Cada uno lo teclea en SU móvil',
    abrir: 'Abrir',
    borrar: 'Borrar',
    atras: 'Volver',
    noAbre: 'No abre. Pregunta otra vez las llaves.',
    espera: (s: number) => `Espera ${s} s para volver a probar`,
    abierto: '¡Cofre abierto!',
    premio: (n: number) => `+${n} estrellas`,
    siLeFalta: 'Si a alguien le falta, díselo antes de seguir.',
    seConfirma: 'Se confirma cuando tengas cobertura.',
    prestadas: (n: number) =>
      n === 1 ? 'Jugaste 1 llave ajena: +1 min.' : `Jugaste ${n} llaves ajenas: +${n} min.`,
    seguir: 'Seguir la ruta',
    enviando: 'Guardando…',
    reintentar: 'Reintentar',
    noSeAcepto: 'No se ha podido guardar el cofre. Vuelve a intentarlo.',
    cerradura: (s: string) => `Cerradura ${s}`,
  },
  gl: {
    enGrupo: 'En grupo, sen cobertura tamén',
    titulo: 'Pechadura de tres chaves',
    tu: '(ti)',
    tuya: 'Ti',
    libre: 'sen dono',
    yMas: (n: number) => ` +${n}`,
    pista: 'Cada un gaña unha chave e di o seu número en alto. Cos tres, abrides cada un no voso móbil.',
    pistaTengo: 'Di o teu número en alto e pregunta os outros dous: o teu móbil non pode sabelos.',
    ganar: 'Gañar a túa chave',
    teclearBoton: 'Teclear a combinación',
    jugarSuya: 'Xogala eu, +1 min',
    jugarLibre: 'Gañala',
    paso: (n: number) => `Paso ${n} de 4`,
    ganaTitulo: 'Gaña a túa chave',
    ganaOtra: (nombre: string) => `Xoga a chave de ${nombre}`,
    tuLlave: (n: number) => `A túa chave: ${n}`,
    yaTuya: 'Xa tes a túa chave!',
    yaSuya: (nombre: string) => `Xa tes a chave de ${nombre}`,
    dila: 'Dillo en voz alta ao grupo',
    siNoLlega: 'Se alguén non chega, xoga ti a súa chave: +1 min.',
    volver: 'Volver ao cofre',
    teclearTitulo: 'Teclea as chaves que che faltan',
    lasTres: 'Xa tes as tres chaves',
    cadaUno: 'Cada un tecléao no SEU móbil',
    abrir: 'Abrir',
    borrar: 'Borrar',
    atras: 'Volver',
    noAbre: 'Non abre. Pregunta outra vez as chaves.',
    espera: (s: number) => `Agarda ${s} s para volver probar`,
    abierto: 'Cofre aberto!',
    premio: (n: number) => `+${n} estrelas`,
    siLeFalta: 'Se a alguén lle falta, dillo antes de seguir.',
    seConfirma: 'Confírmase cando teñas cobertura.',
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
  /** Sale en cuanto se abre el cofre; la hoja la cierra «Seguir la ruta». */
  onWin: (penaltyMs?: number, tecleoMs?: number) => Promise<void | boolean>
  onComezar?: () => void
  onCerrar?: () => void
}

export function CerraduraRuntimeScreen({
  resolved,
  stage,
  user,
  onWin,
  onComezar,
  onCerrar,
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
  // De la semilla de ahora, no de lo guardado: si se rehacen los equipos, tu número es el del equipo nuevo.
  const valorDe = (i: number) => (conocidas[i] ? llaveDeSemilla(config.cerraduras[i].semilla) : undefined)
  // 01/01: lo que este móvil ya sabe (tu llave y las que jugaste por otro) va puesto: sólo se teclean las que te dicen.
  const faltan = [0, 1, 2].filter((i) => !conocidas[i])
  const combinacion = [0, 1, 2].map((i) => valorDe(i) ?? tecleado[faltan.indexOf(i)])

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

  // 29/12: la apertura sale al momento y la pantalla se queda hasta «Seguir la ruta». Se cerraba sola a los 6 s y quien
  // abría primero ya no podía volver a mirar su número para decírselo a los demás. Si el cofre sigue siendo el nodo en
  // juego, su apertura aún no ha salido (aunque el móvil ya lo abriese): al volver a esta pantalla se manda otra vez.
  const victoria = useVictoriaAlMomento(
    paso === 'abierto',
    () => {
      registrarEvidencia(nodo, evidenciaDeCofre(estado, config, estado.combinacion || []))
      return onWin(penalizacionMs(estado, config), estado.tecleoMs)
    },
    onCerrar
  )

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
    const r = probar(estado, config, combinacion)
    if (r.abre) {
      setEstado({ ...r.estado, combinacion, tecleoMs: tecleoDesde.current ? Date.now() - tecleoDesde.current : undefined })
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

  const cabecera = (n: number) => <small style={{ ...detalle, marginBottom: -8 }}>{tx.paso(n)}</small>

  if (paso === 'reto' && reto) {
    const propio = jugando === config.mio
    return (
      <div key={paso} className="mg-paso" data-cofre-paso="reto">
        {cabecera(1)}
        <h3 style={titulo}>{propio ? tx.ganaTitulo : tx.ganaOtra(nombre(jugando))}</h3>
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
    const propio = jugando === config.mio
    return (
      <div key={paso} className="mg-paso" data-cofre-paso="llave">
        {cabecera(2)}
        <h3 style={titulo}>{propio ? tx.yaTuya : tx.yaSuya(nombre(jugando))}</h3>
        <ObjetoDeJuego src={objeto} />
        <div style={tarjetaLlave}>
          <span style={{ display: 'grid', gap: 4 }}>
            <b style={{ color: `color-mix(in srgb, ${colores[jugando]} 60%, var(--mg-text))` }}>
              {GLIFO[jugando]} {nombre(jugando)}
            </b>
            <small style={detalle}>{tx.dila}</small>
          </span>
          <b style={digitoGrande}>{valorDe(jugando)}</b>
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
    const completa = tecleado.length === faltan.length
    const pulsar = (d: number) => !completa && !restante && setTecleado([...tecleado, d])
    return (
      <div key={paso} className="mg-paso" data-cofre-paso="teclear">
        {cabecera(3)}
        <h3 style={titulo}>{faltan.length ? tx.teclearTitulo : tx.lasTres}</h3>
        <div style={filaCasillas}>
          {[0, 1, 2].map((i) => (
            <span key={i} style={{ display: 'grid', gap: 6, minWidth: 0 }}>
              <span
                aria-label={`${tx.cerradura(GLIFO[i])}: ${combinacion[i] ?? '?'}`}
                role="img"
                style={{ ...casilla, borderColor: mal && !conocidas[i] ? 'var(--mg-bad)' : colores[i] }}
              >
                {combinacion[i] ?? <span style={{ fontSize: 24, color: `color-mix(in srgb, ${colores[i]} 60%, var(--mg-text))` }}>{GLIFO[i]}</span>}
              </span>
              <b style={{ ...recorte, fontSize: 15, textAlign: 'center' }}>{i === config.mio ? tx.tuya : nombre(i)}</b>
            </span>
          ))}
        </div>
        <div style={teclado}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d) => (
            <button
              key={d}
              type="button"
              className="saga-toque"
              style={restante ? { ...tecla, opacity: 0.45 } : tecla}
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
            onClick={() => (tecleado.length ? setTecleado(tecleado.slice(0, -1)) : setPaso('cofre'))}
          >
            {tecleado.length ? tx.borrar : tx.atras}
          </button>
          <button
            type="button"
            className="saga-toque"
            style={completa && !restante ? botonPrincipal : { ...botonPrincipal, opacity: 0.45 }}
            disabled={!completa || Boolean(restante)}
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
      <div key={paso} className="mg-paso" data-cofre-paso="abierto">
        {cabecera(4)}
        <h3 style={titulo}>{tx.abierto}</h3>
        <ObjetoDeJuego src={cofreAbierto} celebra />
        <b style={premio}>
          {tx.premio(config.premio_estrellas)}
          {stage.reward?.label ? ` · ${stage.reward.label}` : ''}
        </b>
        <div style={caja}>
          {conocidas[config.mio] ? <b style={{ fontSize: 20 }}>{tx.tuLlave(valorDe(config.mio) ?? 0)}</b> : null}
          <small style={{ ...detalle, color: 'var(--mg-text)' }}>{tx.siLeFalta}</small>
          <small style={detalle}>
            {tx.seConfirma}
            {estado.prestadas.length ? ` ${tx.prestadas(estado.prestadas.length)}` : ''}
          </small>
        </div>
        {victoria.estado === 'rechazada' ? (
          <small style={{ ...detalle, color: 'var(--mg-bad)' }}>{tx.noSeAcepto}</small>
        ) : null}
        <button
          type="button"
          className="saga-toque"
          style={botonPrincipal}
          disabled={victoria.estado === 'enviando'}
          onClick={victoria.continuar}
        >
          {victoria.estado === 'enviando' ? tx.enviando : victoria.estado === 'rechazada' ? tx.reintentar : tx.seguir}
        </button>
      </div>
    )
  }

  // El cofre (boceto 06).
  const tengoLaMia = conocidas[config.mio]
  return (
    <div key={paso} className="mg-paso" data-cofre-paso="cofre">
      <ObjetoDeJuego src={objeto} anda={anda} />
      <div style={{ display: 'grid', gap: 4 }}>
        <h3 style={titulo}>{tx.titulo}</h3>
        <small style={detalle}>{tx.enGrupo}</small>
      </div>
      <p style={{ ...detalle, fontSize: 17, color: 'var(--mg-text)' }}>{tengoLaMia ? tx.pistaTengo : tx.pista}</p>
      <div style={{ display: 'grid' }}>
        {config.cerraduras.map((c, i) => (
          <div key={c.simbolo} style={filaDeLlave} data-cerradura={c.simbolo}>
            <b style={{ fontSize: 20, color: `color-mix(in srgb, ${c.color} 60%, var(--mg-text))` }}>{GLIFO[i]}</b>
            {/* 26/12: en la tuya, «Tú»: con el nombre delante no cabía y se cortaba justo el «(tú)». */}
            <b style={recorte}>{i === config.mio ? tx.tuya : nombre(i)}</b>
            {estado.llaves[i] || i === config.mio ? (
              <b style={digito}>{valorDe(i) ?? '?'}</b>
            ) : (
              <button
                type="button"
                className="saga-toque"
                style={{ ...botonSecundario, minHeight: 44, padding: '0 12px', fontSize: 15 }}
                onClick={() => {
                  setJugando(i)
                  setPaso('reto')
                }}
              >
                {c.libre ? tx.jugarLibre : tx.jugarSuya}
              </button>
            )}
          </div>
        ))}
      </div>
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

/** Una llave por renglón: el símbolo, de quién es y su número (o el botón para jugarla). */
const filaDeLlave: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '26px 1fr auto',
  alignItems: 'center',
  gap: 8,
  minHeight: 56,
  borderTop: '1px solid var(--mg-border)',
}
const digito: CSSProperties = {
  fontSize: 30,
  fontWeight: 900,
  lineHeight: 1,
  paddingRight: 8,
  fontVariantNumeric: 'tabular-nums',
}
const digitoGrande: CSSProperties = { ...digito, fontSize: 52 }
const recorte: CSSProperties = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: 17,
}
const tarjetaLlave: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  padding: '12px 16px',
  borderRadius: 16,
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
