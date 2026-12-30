import { ObjetoDeJuego } from '../../core/ObjetoDeJuego'
import objeto from '../../objetos3d/dudo.webp'
import { useEffect, useState, type CSSProperties } from 'react'
import { useI18n } from '../../../../i18n/useI18n'
import type { PlayerStage } from '../../../../types/player'
import { registrarEvidencia } from '../../../avance/evidencia'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import type { ResolvedMinigame } from '../../core/resolver'
import {
  CARAS,
  aplicarDuda,
  dadosDe,
  dudoInicial,
  evidenciaDudo,
  evidenciaSinJugar,
  ganadoresDe,
  mascaraDe,
  guardar,
  leer,
  quienPierde,
  terminado,
  type ConfigDudo,
  type EstadoDudo,
} from './grupo'
import {
  Cabecera,
  CartaSecreta,
  Dado,
  botonDeInicio, botonPrincipal,
  botonSecundario,
  caja,
  detalle,
  premio,
  pantalla,
  textoTiempoFijo,
  titulo,
} from './piezas'

/**
 * Contrabando: ¡dudo! (boceto v4 04-05): dados mentirosos. Cada móvil esconde los dados de SU dueño (salen de su clave);
 * se apuesta en voz alta cuántos hay de un valor entre todos los móviles de la mesa, o se duda. Al dudar todos enseñan
 * los dados, se cuentan, y quien pierde la duda pierde un dado. Sin red. El servidor tiene todas las claves y rehace
 * cada duda (backend/app/runtime/grupo.py): mentir al apostar es el juego; mentir al contar, no.
 *
 * 6/12 (el organizador): un móvil apunta cada duda entera (quién apostó, qué, quién dudó y lo contado) y los demás sólo
 * confirman quién perdió el dado con un toque. En cada ronda se marca quién deja la mesa (sin móvil, se va): desde ahí
 * está fuera y la partida sigue sin él.
 */

const TEXTOS = {
  es: {
    grupo: 'Juego de grupo',
    sinRed: 'Funciona sin red',
    titulo: 'Contrabando: ¡dudo!',
    reglas: [
      'Cada móvil esconde los dados de su dueño: mantén pulsado para verlos.',
      'Apostad en voz alta: «al menos 5 cuatros» entre todos los móviles de la mesa. Quien sigue, sube la apuesta o duda.',
      'Al dudar, todos enseñáis los dados y los contáis: los 1 valen por cualquier número.',
      'Si había la cantidad apostada o más, pierde un dado quien dudó. Si no, quien apostó.',
      'Mentir al apostar vale. Mentir al contar, no: el servidor rehace los dados.',
    ],
    mesa: 'La mesa',
    tu: '(tú)',
    falta: '¿Alguien sin móvil? Márcalo (en todos los móviles):',
    soloAviso: 'Te has quedado sin grupo: sigue la ruta (este nodo no da estrellas así).',
    seguirSolo: 'Seguir la ruta',
    empezar: 'Empezar',
    ronda: (n: number) => `Ronda ${n}`,
    apuntoYo: '¡Dudo! Lo apunto yo',
    apuntaOtro: 'Lo apunta otro móvil',
    quienPerdio: '¿Quién ha perdido el dado?',
    seVa: '¿Alguien deja la mesa en esta ronda? Márcalo:',
    misDados: 'Tus dados',
    ver: 'Mantén pulsado para ver',
    escondidos: 'Tus dados están escondidos',
    abre: (n: string) => `Abre la ronda: ${n}`,
    dudo: '¡Dudo!',
    quienApuesta: '¿Quién apostó?',
    quienDuda: '¿Quién duda?',
    apuesta: 'La apuesta',
    cantidad: 'Cantidad',
    cara: 'Valor',
    ensenar: 'Enseñar los dados',
    atras: 'Atrás',
    dudaDe: (c: number, cara: number) => `Se duda de «${c} × ${cara}»`,
    enseniad: 'Enseñad todos los móviles al centro y contad.',
    cuantos: (cara: number) =>
      cara === 1 ? 'Cuántos 1 hay en total' : `Cuántos ${cara} hay en total (los 1 valen)`,
    pierde: (n: string) => `Pierde un dado: ${n}`,
    confirmar: 'Confirmar y seguir',
    corregir: 'Corregir lo contado',
    dados: (n: number) => (n === 1 ? '1 dado' : `${n} dados`),
    fuera: 'fuera',
    fin: 'Fin de la partida',
    gana: (n: string) => `Gana ${n}`,
    empate: 'Empate',
    tuPremio: (n: number) => `+${n} estrellas`,
    seConfirma: 'Las estrellas se confirman al volver la cobertura.',
    seguir: 'Seguir la ruta',
    enviando: 'Guardando…',
    reintentar: 'Reintentar',
    noSeAcepto: 'No se ha podido guardar. Vuelve a intentarlo.',
  },
  gl: {
    grupo: 'Xogo de grupo',
    sinRed: 'Funciona sen rede',
    titulo: 'Contrabando: dubido!',
    reglas: [
      'Cada móbil agocha os dados do seu dono: mantén premido para velos.',
      'Apostade en voz alta: «polo menos 5 catros» entre todos os móbiles da mesa. Quen segue, sobe a aposta ou dubida.',
      'Ao dubidar, todos amosades os dados e contádelos: os 1 valen por calquera número.',
      'Se había a cantidade apostada ou máis, perde un dado quen dubidou. Se non, quen apostou.',
      'Mentir ao apostar vale. Mentir ao contar, non: o servidor refai os dados.',
    ],
    mesa: 'A mesa',
    tu: '(ti)',
    falta: 'Alguén sen móbil? Márcao (en todos os móbiles):',
    soloAviso: 'Quedaches sen grupo: segue a ruta (este nodo non dá estrelas así).',
    seguirSolo: 'Seguir a ruta',
    empezar: 'Comezar',
    ronda: (n: number) => `Rolda ${n}`,
    apuntoYo: 'Dubido! Apúntoo eu',
    apuntaOtro: 'Apúntao outro móbil',
    quienPerdio: 'Quen perdeu o dado?',
    seVa: 'Alguén deixa a mesa nesta rolda? Márcao:',
    misDados: 'Os teus dados',
    ver: 'Mantén premido para ver',
    escondidos: 'Os teus dados están agochados',
    abre: (n: string) => `Abre a rolda: ${n}`,
    dudo: 'Dubido!',
    quienApuesta: 'Quen apostou?',
    quienDuda: 'Quen dubida?',
    apuesta: 'A aposta',
    cantidad: 'Cantidade',
    cara: 'Valor',
    ensenar: 'Amosar os dados',
    atras: 'Atrás',
    dudaDe: (c: number, cara: number) => `Dubídase de «${c} × ${cara}»`,
    enseniad: 'Amosade todos os móbiles ao centro e contade.',
    cuantos: (cara: number) =>
      cara === 1 ? 'Cantos 1 hai en total' : `Cantos ${cara} hai en total (os 1 valen)`,
    pierde: (n: string) => `Perde un dado: ${n}`,
    confirmar: 'Confirmar e seguir',
    corregir: 'Corrixir o contado',
    dados: (n: number) => (n === 1 ? '1 dado' : `${n} dados`),
    fuera: 'fóra',
    fin: 'Fin da partida',
    gana: (n: string) => `Gaña ${n}`,
    empate: 'Empate',
    tuPremio: (n: number) => `+${n} estrelas`,
    seConfirma: 'As estrelas confírmanse ao volver a cobertura.',
    seguir: 'Seguir a ruta',
    enviando: 'Gardando…',
    reintentar: 'Tentar de novo',
    noSeAcepto: 'Non se puido gardar. Téntao de novo.',
  },
}

type Fase = 'mesa' | 'duda' | 'revela' | 'confirma'

export interface DudoRuntimeProps {
  resolved: ResolvedMinigame
  stage: PlayerStage
  user: string
  submitting: boolean
  onWin: (penaltyMs?: number, tecleoMs?: number) => Promise<void | boolean>
  onComezar?: () => void
  onCerrar?: () => void
}

export function DudoRuntimeScreen({
  resolved,
  stage,
  user,
  submitting,
  onWin,
  onComezar,
}: DudoRuntimeProps) {
  const { locale } = useI18n()
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  const config = resolved.config as unknown as ConfigDudo
  const nodo = String(stage.id ?? '')
  const yo = Math.max(
    0,
    config.mesa.findIndex((m) => m.id === user)
  )
  const [estado, setEstado] = useState<EstadoDudo>(() =>
    leer('dudo', user, nodo, () => dudoInicial(config, []))
  )
  const [fase, setFase] = useState<Fase>('mesa')
  const [apostador, setApostador] = useState(-1)
  const [retador, setRetador] = useState(yo)
  const [cantidad, setCantidad] = useState(2)
  const [cara, setCara] = useState(3)
  const [contados, setContados] = useState(0)
  /** Quién deja la mesa en esta ronda (6/12): se apunta con la duda y desde ahí está fuera. */
  const [seVan, setSeVan] = useState<string[]>([])
  const [perdio, setPerdio] = useState(-1)
  const [envio, setEnvio] = useState<'sin_enviar' | 'enviando' | 'fallo'>('sin_enviar')

  // Con dados en la mano y gente alrededor, salir de la app no es una trampa: no hay nada que memorizar fuera.
  useSinRetoEnPantalla(true)
  useEffect(() => guardar('dudo', user, nodo, estado), [user, nodo, estado])

  const r = estado.log.length
  const vivos = estado.vivos
  const nombre = (i: number) => config.mesa[i]?.nombre ?? '?'
  const manos = dadosDe(config.clave, r, vivos[yo] ?? 0)
  const fin = terminado(estado, config.rondas_max)
  const ganadores = ganadoresDe(estado)
  const cabecera = (
    <Cabecera
      grupo={tx.grupo}
      sinRed={tx.sinRed}
      paso={estado.empezado && !fin ? tx.ronda(r + 1) : undefined}
    />
  )
  const totalDados = vivos.reduce((a, b) => a + b, 0)

  const sinGrupo = config.solo || config.mesa.filter((m) => !estado.ausentes.includes(m.id)).length < 2

  function cerrarRonda(d: [number, number, number, number, number]) {
    setEstado(aplicarDuda(estado, [...d, mascaraDe(config.mesa, seVan)]))
    setApostador(-1)
    setRetador(yo)
    setPerdio(-1)
    setSeVan([])
    setFase('mesa')
  }

  const marcarSeVan = (
    <div style={caja}>
      <small style={detalle}>{tx.seVa}</small>
      <div style={filaChips}>
        {config.mesa.map((m, i) =>
          vivos[i] > 0 && m.id !== user ? (
            <button
              key={m.id}
              type="button"
              className="saga-toque"
              aria-pressed={seVan.includes(m.id)}
              style={{
                ...chipElegir,
                outline: seVan.includes(m.id) ? '2px solid var(--mg-bad)' : 'none',
                textDecoration: seVan.includes(m.id) ? 'line-through' : 'none',
              }}
              onClick={() => setSeVan(seVan.includes(m.id) ? seVan.filter((x) => x !== m.id) : [...seVan, m.id])}
            >
              {m.nombre}
            </button>
          ) : null
        )}
      </div>
    </div>
  )

  async function enviar(sinJugar = false) {
    if (envio === 'enviando') return
    registrarEvidencia(nodo, sinJugar ? evidenciaSinJugar(estado.ausentes) : evidenciaDudo(estado, Date.now()))
    setEnvio('enviando')
    const res = await onWin(0, undefined)
    if (res === false) setEnvio('fallo')
  }

  const tarjetas = (
    <div style={filaMesa}>
      {config.mesa.map((m, i) => (
        <div
          key={m.id}
          style={{
            ...ficha,
            opacity: vivos[i] > 0 ? 1 : 0.4,
            borderColor: i === yo ? 'var(--theme-primary)' : 'transparent',
          }}
        >
          <b
            style={{
              fontSize: 12,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: '100%',
            }}
          >
            {m.nombre}
            {i === yo ? ` ${tx.tu}` : ''}
          </b>
          <small style={{ color: 'var(--mg-text-2)' }}>
            {vivos[i] > 0 ? tx.dados(vivos[i]) : tx.fuera}
          </small>
        </div>
      ))}
    </div>
  )

  // --- Intro ---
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
          <b>{tx.mesa}</b>
          {tarjetas}
        </div>
        <small style={detalle}>{textoTiempoFijo(locale === 'gl', config.tiempo_fijo_s)}</small>
        {sinGrupo ? <p style={detalle}>{tx.soloAviso}</p> : null}
        {config.mesa.length > 1 ? (
          <div style={caja}>
            <small style={detalle}>{tx.falta}</small>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {config.mesa
                .filter((m) => m.id !== user)
                .map((m) => {
                  const falta = estado.ausentes.includes(m.id)
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className="saga-toque"
                      style={{
                        ...botonSecundario,
                        minHeight: 44,
                        padding: '0 12px',
                        fontSize: 13,
                        opacity: falta ? 1 : 0.7,
                        outline: falta ? '2px solid var(--mg-bad)' : 'none',
                      }}
                      onClick={() => {
                        const ausentes = falta
                          ? estado.ausentes.filter((a) => a !== m.id)
                          : [...estado.ausentes, m.id]
                        setEstado({ ...dudoInicial(config, ausentes), empezado: false })
                      }}
                    >
                      {m.nombre}
                    </button>
                  )
                })}
            </div>
          </div>
        ) : null}
        {sinGrupo ? (
          <button
            type="button"
            className="saga-toque"
            style={botonPrincipal}
            disabled={envio === 'enviando' || submitting}
            onClick={() => void enviar(true)}
          >
            {envio === 'enviando' ? tx.enviando : envio === 'fallo' ? tx.reintentar : tx.seguirSolo}
          </button>
        ) : (
          <button
            type="button"
            className="saga-toque"
            style={botonDeInicio}
            onClick={() => {
              setEstado({ ...estado, empezado: true, inicioMs: Date.now() })
              onComezar?.()
            }}
          >
            {tx.empezar}
          </button>
        )}
      </div>
    )
  }

  // --- Fin ---
  if (fin && fase === 'mesa') {
    const gano = ganadores.length === 1 && ganadores[0] === yo
    const estrellas = (r >= 3 ? config.premio_estrellas : 0) + (gano ? config.premio_ganador : 0)
    return (
      <div style={pantalla} data-grupo-paso="fin">
        {cabecera}
        <h3 style={titulo}>{tx.fin}</h3>
        {tarjetas}
        <b style={premio}>{ganadores.length === 1 ? tx.gana(nombre(ganadores[0])) : tx.empate}</b>
        <b style={premio}>{tx.tuPremio(estrellas)}</b>
        <div style={caja}>
          <small style={detalle}>{textoTiempoFijo(locale === 'gl', config.tiempo_fijo_s)}</small>
          <small style={detalle}>{tx.seConfirma}</small>
        </div>
        {envio === 'fallo' ? (
          <small style={{ ...detalle, color: 'var(--mg-bad)' }}>{tx.noSeAcepto}</small>
        ) : null}
        <button
          type="button"
          className="saga-toque"
          style={botonPrincipal}
          disabled={envio === 'enviando' || submitting}
          onClick={() => void enviar()}
        >
          {envio === 'enviando' ? tx.enviando : envio === 'fallo' ? tx.reintentar : tx.seguir}
        </button>
      </div>
    )
  }

  // --- La duda: quién apostó, qué y quién duda ---
  if (fase === 'duda') {
    const vivosIdx = vivos
      .map((v, i) => (v > 0 && !seVan.includes(config.mesa[i]?.id) ? i : -1))
      .filter((i) => i >= 0)
    const valido =
      apostador >= 0 && apostador !== retador && vivos[apostador] > 0 && vivos[retador] > 0
    return (
      <div style={pantalla} data-grupo-paso="duda">
        {cabecera}
        <h3 style={titulo}>{tx.dudo}</h3>
        <b>{tx.quienApuesta}</b>
        <div style={filaChips}>
          {vivosIdx.map((i) => (
            <button
              key={i}
              type="button"
              className="saga-toque"
              style={{
                ...chipElegir,
                outline: apostador === i ? '2px solid var(--theme-primary)' : 'none',
              }}
              onClick={() => setApostador(i)}
            >
              {nombre(i)}
            </button>
          ))}
        </div>
        <b>{tx.quienDuda}</b>
        <div style={filaChips}>
          {vivosIdx.map((i) => (
            <button
              key={i}
              type="button"
              className="saga-toque"
              style={{
                ...chipElegir,
                outline: retador === i ? '2px solid var(--theme-primary)' : 'none',
              }}
              onClick={() => setRetador(i)}
            >
              {nombre(i)}
            </button>
          ))}
        </div>
        <b>{tx.apuesta}</b>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'center' }}>
          <button
            type="button"
            className="saga-toque"
            style={mas}
            onClick={() => setCantidad(Math.max(1, cantidad - 1))}
            aria-label="-"
          >
            −
          </button>
          <b style={{ fontSize: 30, minWidth: 90, textAlign: 'center' }}>{cantidad} ×</b>
          <button
            type="button"
            className="saga-toque"
            style={mas}
            onClick={() => setCantidad(Math.min(totalDados, cantidad + 1))}
            aria-label="+"
          >
            +
          </button>
        </div>
        <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
          {Array.from({ length: CARAS }, (_, i) => i + 1).map((c) => (
            <button
              key={c}
              type="button"
              className="saga-toque"
              aria-label={`${tx.cara} ${c}`}
              style={{
                ...chipElegir,
                padding: 4,
                outline: cara === c ? '2px solid var(--theme-primary)' : 'none',
              }}
              onClick={() => setCara(c)}
            >
              <Dado v={c} lado={40} />
            </button>
          ))}
        </div>
        {marcarSeVan}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
          <button
            type="button"
            className="saga-toque"
            style={botonSecundario}
            onClick={() => setFase('mesa')}
          >
            {tx.atras}
          </button>
          <button
            type="button"
            className="saga-toque"
            style={valido ? botonPrincipal : { ...botonPrincipal, opacity: 0.45 }}
            disabled={!valido}
            onClick={() => {
              setContados(0)
              setFase('revela')
            }}
          >
            {tx.ensenar}
          </button>
        </div>
      </div>
    )
  }

  // --- Enseñar y contar ---
  if (fase === 'revela') {
    const pierde = quienPierde(cantidad, contados, apostador, retador)
    return (
      <div style={pantalla} data-grupo-paso="revela">
        {cabecera}
        <h3 style={titulo}>{tx.dudaDe(cantidad, cara)}</h3>
        <p style={detalle}>{tx.enseniad}</p>
        <div style={{ ...caja, gridAutoFlow: 'column', justifyContent: 'center', gap: 10 }}>
          {manos.map((d, i) => (
            <Dado key={i} v={d} lado={64} />
          ))}
        </div>
        <b>{tx.cuantos(cara)}</b>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'center' }}>
          <button
            type="button"
            className="saga-toque"
            style={mas}
            onClick={() => setContados(Math.max(0, contados - 1))}
            aria-label="-"
          >
            −
          </button>
          <b style={{ fontSize: 34, minWidth: 70, textAlign: 'center' }}>{contados}</b>
          <button
            type="button"
            className="saga-toque"
            style={mas}
            onClick={() => setContados(Math.min(totalDados, contados + 1))}
            aria-label="+"
          >
            +
          </button>
        </div>
        <b style={premio}>{tx.pierde(nombre(pierde))}</b>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
          <button
            type="button"
            className="saga-toque"
            style={botonSecundario}
            onClick={() => setFase('duda')}
          >
            {tx.corregir}
          </button>
          <button
            type="button"
            className="saga-toque"
            style={botonPrincipal}
            onClick={() => cerrarRonda([cantidad, cara, apostador, retador, pierde])}
          >
            {tx.confirmar}
          </button>
        </div>
      </div>
    )
  }

  // --- Otro móvil apunta la duda: aquí sólo quién perdió (y quién se va) ---
  if (fase === 'confirma') {
    return (
      <div style={pantalla} data-grupo-paso="confirma">
        {cabecera}
        <h3 style={titulo}>{tx.quienPerdio}</h3>
        <div style={filaChips}>
          {vivos.map((v, i) =>
            v > 0 ? (
              <button
                key={i}
                type="button"
                className="saga-toque"
                aria-pressed={perdio === i}
                style={{ ...chipElegir, outline: perdio === i ? '2px solid var(--theme-primary)' : 'none' }}
                onClick={() => setPerdio(i)}
              >
                {nombre(i)}
              </button>
            ) : null
          )}
        </div>
        {marcarSeVan}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
          <button type="button" className="saga-toque" style={botonSecundario} onClick={() => setFase('mesa')}>
            {tx.atras}
          </button>
          <button
            type="button"
            className="saga-toque"
            style={perdio >= 0 ? botonPrincipal : { ...botonPrincipal, opacity: 0.45 }}
            disabled={perdio < 0}
            onClick={() => cerrarRonda([-1, -1, -1, -1, perdio])}
          >
            {tx.confirmar}
          </button>
        </div>
      </div>
    )
  }

  // --- La mesa ---
  const ultimo = estado.log[estado.log.length - 1]
  const quienAbre = ultimo
    ? vivos[ultimo[4]] > 0
      ? ultimo[4]
      : vivos.findIndex((v) => v > 0)
    : vivos.findIndex((v) => v > 0)
  return (
    <div style={pantalla} data-grupo-paso="mesa">
      {cabecera}
      <h3 style={titulo}>{tx.titulo}</h3>
      {tarjetas}
      <b>{tx.misDados}</b>
      <CartaSecreta ayuda={tx.ver} oculto={tx.escondidos} alto={110}>
        <span style={{ display: 'flex', gap: 10 }}>
          {manos.map((d, i) => (
            <Dado key={i} v={d} lado={64} />
          ))}
        </span>
      </CartaSecreta>
      {quienAbre >= 0 ? (
        <small style={{ ...detalle, textAlign: 'center' }}>{tx.abre(nombre(quienAbre))}</small>
      ) : null}
      <button
        type="button"
        className="saga-toque"
        style={{ ...botonPrincipal, background: 'var(--mg-bad)' }}
        // 6/12: sin «disabled» para quien se quedó sin dados: cada móvil apunta todas las dudas y, sin poder apuntarlas,
        // el eliminado no llegaba nunca al final ni enviaba su partida (sólo le quedaba el código de respaldo).
        onClick={() => setFase('duda')}
      >
        {tx.apuntoYo}
      </button>
      <button type="button" className="saga-toque" style={botonSecundario} onClick={() => setFase('confirma')}>
        {tx.apuntaOtro}
      </button>
    </div>
  )
}

const filaMesa: CSSProperties = { display: 'flex', gap: 6, flexWrap: 'wrap' }
const ficha: CSSProperties = {
  display: 'grid',
  gap: 2,
  justifyItems: 'center',
  padding: '6px 10px',
  borderRadius: 12,
  border: '2px solid',
  background: 'var(--mg-cell)',
  minWidth: 64,
}
const filaChips: CSSProperties = { display: 'flex', gap: 6, flexWrap: 'wrap' }
const chipElegir: CSSProperties = {
  border: 'none',
  borderRadius: 999,
  padding: '8px 14px',
  background: 'var(--mg-cell)',
  color: 'var(--mg-text)',
  fontWeight: 800,
  fontSize: 14,
  cursor: 'pointer',
}
const mas: CSSProperties = {
  width: 52,
  height: 52,
  borderRadius: 14,
  border: 'none',
  background: 'var(--mg-cell)',
  color: 'var(--mg-text)',
  fontSize: 26,
  fontWeight: 900,
  cursor: 'pointer',
}
