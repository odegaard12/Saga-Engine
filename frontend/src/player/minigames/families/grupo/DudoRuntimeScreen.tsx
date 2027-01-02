import objeto from '../../objetos3d/dudo.webp'
import anda from '../../objetos3d/dudo_anda.webp'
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
  guardar,
  leer,
  mascaraDe,
  quienPierde,
  terminado,
  type ConfigDudo,
  type EstadoDudo,
} from './grupo'
import {
  CartaSecreta,
  Dado,
  Final,
  Inicio,
  Pantalla,
  SiAlgoFalla,
  botonPrincipal,
  botonSecundario,
  detalle,
  elegir,
  filaDeNombres,
  frase,
  premio,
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
    titulo: 'Contrabando: ¡dudo!',
    resumen: 'Dados escondidos y apuestas en voz alta. Mentir al apostar vale.',
    pasos: [
      'Mira tus dados sin enseñarlos a nadie.',
      'Por turnos: «al menos 5 cuatros entre todos». El siguiente sube la apuesta o dice «¡dudo!».',
      'Al dudar, enseñad y contad (los 1 valen por cualquiera). Quien se equivoca pierde un dado.',
    ],
    tu: 'Tú',
    ronda: (n: number) => `Ronda ${n}`,
    apuntoYo: '¡Dudo! Lo apunto yo',
    apuntaOtro: 'Lo apunta otro móvil',
    quienPerdio: '¿Quién ha perdido el dado?',
    misDados: 'Tus dados',
    ver: 'Mantén pulsado para ver tus dados',
    escondidos: 'Tus dados están escondidos',
    abre: (n: string) => `Empieza apostando ${n}.`,
    abresTu: 'Empiezas apostando tú.',
    dudo: '¡Dudo!',
    quienApuesta: '¿Quién apostó?',
    quienDuda: '¿Quién duda?',
    apuesta: '¿Qué apostó?',
    cara: 'Valor',
    ensenar: 'Enseñar los dados',
    atras: 'Atrás',
    dudaDe: (c: number, cara: number) => `¿Hay ${c} × ${cara}?`,
    enseniad: 'Juntad los móviles y contad.',
    cuantos: (cara: number) =>
      cara === 1 ? 'Cuántos 1 hay en total' : `Cuántos ${cara} hay en total (los 1 también valen)`,
    pierde: (n: string) => `Pierde un dado: ${n}`,
    confirmar: 'Confirmar y seguir',
    corregir: 'Atrás',
    dados: (n: number) => (n === 1 ? '1 dado' : `${n} dados`),
    fuera: 'fuera',
    fin: 'Fin de la partida',
    gana: (n: string) => `Gana ${n}`,
    empate: 'Empate',
    terminarAviso: 'Hay estrellas desde la tercera ronda. Que los demás hagan lo mismo en su móvil.',
    tuPremio: (n: number) => (n ? `+${n} ${n === 1 ? 'estrella' : 'estrellas'}` : ''),
  },
  gl: {
    titulo: 'Contrabando: dubido!',
    resumen: 'Dados agochados e apostas en voz alta. Mentir ao apostar vale.',
    pasos: [
      'Mira os teus dados sen amosalos a ninguén.',
      'Por quendas: «polo menos 5 catros entre todos». O seguinte sobe a aposta ou di «dubido!».',
      'Ao dubidar, amosade e contade (os 1 valen por calquera). Quen se equivoca perde un dado.',
    ],
    tu: 'Ti',
    ronda: (n: number) => `Rolda ${n}`,
    apuntoYo: 'Dubido! Apúntoo eu',
    apuntaOtro: 'Apúntao outro móbil',
    quienPerdio: 'Quen perdeu o dado?',
    misDados: 'Os teus dados',
    ver: 'Mantén premido para ver os teus dados',
    escondidos: 'Os teus dados están agochados',
    abre: (n: string) => `Comeza apostando ${n}.`,
    abresTu: 'Comezas apostando ti.',
    dudo: 'Dubido!',
    quienApuesta: 'Quen apostou?',
    quienDuda: 'Quen dubida?',
    apuesta: 'Que apostou?',
    cara: 'Valor',
    ensenar: 'Amosar os dados',
    atras: 'Atrás',
    dudaDe: (c: number, cara: number) => `Hai ${c} × ${cara}?`,
    enseniad: 'Xuntade os móbiles e contade.',
    cuantos: (cara: number) =>
      cara === 1 ? 'Cantos 1 hai en total' : `Cantos ${cara} hai en total (os 1 tamén valen)`,
    pierde: (n: string) => `Perde un dado: ${n}`,
    confirmar: 'Confirmar e seguir',
    corregir: 'Atrás',
    dados: (n: number) => (n === 1 ? '1 dado' : `${n} dados`),
    fuera: 'fóra',
    fin: 'Fin da partida',
    gana: (n: string) => `Gaña ${n}`,
    empate: 'Empate',
    terminarAviso: 'Hai estrelas desde a terceira rolda. Que os demais fagan o mesmo no seu móbil.',
    tuPremio: (n: number) => (n ? `+${n} ${n === 1 ? 'estrela' : 'estrelas'}` : ''),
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

  // Con dados en la mano y gente alrededor, salir de la app no es una trampa: no hay nada que memorizar fuera.
  useSinRetoEnPantalla(true)
  useEffect(() => guardar('dudo', user, nodo, estado), [user, nodo, estado])

  const r = estado.log.length
  const vivos = estado.vivos
  const nombre = (i: number) => (i === yo ? tx.tu : (config.mesa[i]?.nombre ?? '?'))
  const manos = dadosDe(config.clave, r, vivos[yo] ?? 0)
  const fin = terminado(estado, config.rondas_max)
  const ganadores = ganadoresDe(estado)
  const sigue = (i: number) => vivos[i] > 0 && !seVan.includes(config.mesa[i]?.id)
  const puestos = vivos.map((_, i) => i).filter(sigue)
  const totalDados = puestos.reduce((a, i) => a + vivos[i], 0)
  const ronda = tx.ronda(r + 1)

  function cerrarRonda(d: [number, number, number, number, number]) {
    setEstado(aplicarDuda(estado, [...d, mascaraDe(config.mesa, seVan)]))
    setApostador(-1)
    setRetador(yo)
    setPerdio(-1)
    setSeVan([])
    setFase('mesa')
  }

  const enviar = (sinJugar = false) => {
    registrarEvidencia(nodo, sinJugar ? evidenciaSinJugar(estado.ausentes) : evidenciaDudo(estado, Date.now()))
    return onWin(0, undefined)
  }

  // --- Entrada ---
  if (!estado.empezado) {
    return (
      <Inicio
        objeto={objeto}
        anda={anda}
        nombre={tx.titulo}
        resumen={tx.resumen}
        pasos={tx.pasos}
        grupo={{
          equipo: config.equipo,
          miembros: config.mesa,
          user,
          ausentes: estado.ausentes,
          onAusentes: (ausentes) => setEstado({ ...dudoInicial(config, ausentes), empezado: false }),
        }}
        solo={config.solo}
        tiempo={config.tiempo_fijo_s}
        submitting={submitting}
        onEmpezar={() => {
          setEstado({ ...estado, empezado: true, inicioMs: Date.now() })
          onComezar?.()
        }}
        onSinJugar={() => enviar(true)}
      />
    )
  }

  const mesa = (
    <div style={filaMesa}>
      {config.mesa.map((m, i) => (
        <div key={m.id} style={{ display: 'grid', gap: 1, minWidth: 0, opacity: sigue(i) ? 1 : 0.45 }}>
          <b style={{ ...recorte, fontSize: 16, textDecoration: i === yo ? 'underline' : 'none' }}>{nombre(i)}</b>
          <small style={{ fontSize: 15, color: 'var(--mg-text-2)' }}>{sigue(i) ? tx.dados(vivos[i]) : tx.fuera}</small>
        </div>
      ))}
    </div>
  )

  // --- Fin ---
  if (fin && fase === 'mesa') {
    const gano = ganadores.length === 1 && ganadores[0] === yo
    const estrellas = (r >= 3 ? config.premio_estrellas : 0) + (r >= 3 && gano ? config.premio_ganador : 0)
    return (
      <Final
        nombre={tx.fin}
        objeto={objeto}
        estrellas={tx.tuPremio(estrellas)}
        tiempo={config.tiempo_fijo_s}
        submitting={submitting}
        onEnviar={() => enviar()}
      >
        {mesa}
        <b style={premio}>{ganadores.length === 1 ? tx.gana(nombre(ganadores[0])) : tx.empate}</b>
      </Final>
    )
  }

  const personas = (elegido: number, alElegir: (i: number) => void) => (
    <div style={filaDeNombres}>
      {puestos.map((i) => (
        <button
          key={i}
          type="button"
          className="saga-toque"
          aria-pressed={elegido === i}
          style={elegir(elegido === i)}
          onClick={() => alElegir(i)}
        >
          {nombre(i)}
        </button>
      ))}
    </div>
  )
  const contador = (valor: number, minimo: number, alCambiar: (v: number) => void, sufijo = '') => (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'center' }}>
      <button type="button" className="saga-toque" style={mas} onClick={() => alCambiar(Math.max(minimo, valor - 1))} aria-label="-">
        −
      </button>
      <b style={{ fontSize: 34, minWidth: 84, textAlign: 'center' }}>
        {valor}
        {sufijo}
      </b>
      <button type="button" className="saga-toque" style={mas} onClick={() => alCambiar(Math.min(totalDados, valor + 1))} aria-label="+">
        +
      </button>
    </div>
  )
  const pie = (volver: string, aDonde: Fase, texto: string, listo: boolean, alSeguir: () => void) => (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
      <button type="button" className="saga-toque" style={botonSecundario} onClick={() => setFase(aDonde)}>
        {volver}
      </button>
      <button
        type="button"
        className="saga-toque"
        style={listo ? botonPrincipal : { ...botonPrincipal, opacity: 0.45 }}
        disabled={!listo}
        onClick={alSeguir}
      >
        {texto}
      </button>
    </div>
  )

  // --- La duda: quién apostó, qué y quién duda ---
  if (fase === 'duda') {
    const valido = apostador !== retador && puestos.includes(apostador) && puestos.includes(retador)
    return (
      <Pantalla paso="duda" ronda={ronda}>
        <h3 style={titulo}>{tx.quienDuda}</h3>
        {personas(retador, setRetador)}
        <h3 style={titulo}>{tx.quienApuesta}</h3>
        {personas(apostador, setApostador)}
        <h3 style={titulo}>{tx.apuesta}</h3>
        {contador(cantidad, 1, setCantidad, ' ×')}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
          {Array.from({ length: CARAS }, (_, i) => i + 1).map((c) => (
            <button
              key={c}
              type="button"
              className="saga-toque"
              aria-label={`${tx.cara} ${c}`}
              aria-pressed={cara === c}
              style={{ ...elegir(cara === c), display: 'grid', placeItems: 'center', padding: 3, minHeight: 48 }}
              onClick={() => setCara(c)}
            >
              <Dado v={c} lado={40} />
            </button>
          ))}
        </div>
        {pie(tx.atras, 'mesa', tx.ensenar, valido, () => {
          setContados(0)
          setFase('revela')
        })}
      </Pantalla>
    )
  }

  // --- Enseñar y contar ---
  if (fase === 'revela') {
    const pierde = quienPierde(cantidad, contados, apostador, retador)
    return (
      <Pantalla paso="revela" ronda={ronda}>
        <h3 style={titulo}>{tx.dudaDe(cantidad, cara)}</h3>
        <p style={frase}>{tx.enseniad}</p>
        <div className="dados-salen" style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
          {manos.map((d, i) => (
            <Dado key={i} v={d} lado={76} />
          ))}
        </div>
        <b style={{ fontSize: 17, textAlign: 'center' }}>{tx.cuantos(cara)}</b>
        {contador(contados, 0, setContados)}
        <b style={premio}>{tx.pierde(nombre(pierde))}</b>
        {pie(tx.corregir, 'duda', tx.confirmar, true, () => cerrarRonda([cantidad, cara, apostador, retador, pierde]))}
      </Pantalla>
    )
  }

  // --- Otro móvil apunta la duda: aquí sólo quién perdió ---
  if (fase === 'confirma') {
    return (
      <Pantalla paso="confirma" ronda={ronda}>
        <h3 style={titulo}>{tx.quienPerdio}</h3>
        {personas(perdio, setPerdio)}
        {pie(tx.atras, 'mesa', tx.confirmar, perdio >= 0, () => cerrarRonda([-1, -1, -1, -1, perdio]))}
      </Pantalla>
    )
  }

  // --- La mesa ---
  const ultimo = estado.log[estado.log.length - 1]
  const quienAbre = ultimo && sigue(ultimo[4]) ? ultimo[4] : (puestos[0] ?? -1)
  return (
    <Pantalla paso="mesa" ronda={ronda}>
      {mesa}
      {manos.length ? (
        <CartaSecreta ayuda={tx.ver} oculto={tx.escondidos} alto={132}>
          <span className="dados-salen" style={{ display: 'flex', gap: 12 }}>
            {manos.map((d, i) => (
              <Dado key={i} v={d} lado={76} />
            ))}
          </span>
        </CartaSecreta>
      ) : null}
      {quienAbre >= 0 ? (
        <p style={{ ...detalle, textAlign: 'center' }}>{quienAbre === yo ? tx.abresTu : tx.abre(nombre(quienAbre))}</p>
      ) : null}
      <button
        type="button"
        className="saga-toque"
        style={botonPrincipal}
        // 6/12: sin «disabled» para quien se quedó sin dados: cada móvil apunta todas las dudas y, sin poder apuntarlas,
        // el eliminado no llegaba nunca al final ni enviaba su partida (sólo le quedaba el código de respaldo).
        onClick={() => setFase('duda')}
      >
        {tx.apuntoYo}
      </button>
      <button type="button" className="saga-toque" style={botonSecundario} onClick={() => setFase('confirma')}>
        {tx.apuntaOtro}
      </button>
      <SiAlgoFalla
        aviso={tx.terminarAviso}
        grupo={{
          equipo: config.equipo,
          // Los que siguen en la mesa, iguales en todos los móviles (también en el de quien ya se quedó sin dados).
          miembros: config.mesa.filter((_, i) => vivos[i] > 0),
          user,
          ausentes: seVan,
          onAusentes: setSeVan,
        }}
        onTerminar={() => setEstado({ ...estado, dejado: true })}
      />
    </Pantalla>
  )
}

const filaMesa: CSSProperties = { display: 'grid', gridAutoFlow: 'column', gridAutoColumns: '1fr', gap: 8 }
const recorte: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const mas: CSSProperties = { ...botonSecundario, width: 56, fontSize: 26 }
