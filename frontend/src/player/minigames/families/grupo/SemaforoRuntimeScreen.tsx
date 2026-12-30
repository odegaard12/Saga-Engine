import { ObjetoDeJuego } from '../../core/ObjetoDeJuego'
import objeto from '../../objetos3d/banderas.webp'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '../../../../i18n/useI18n'
import type { PlayerStage } from '../../../../types/player'
import { registrarEvidencia } from '../../../avance/evidencia'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import type { ResolvedMinigame } from '../../core/resolver'
import {
  RONDAS,
  comprobar,
  evidenciaSemaforo,
  evidenciaSinJugar,
  guardar,
  leer,
  mensajeDe,
  puedeComprobar,
  rolDe,
  semaforoVacio,
  type ConfigSemaforo,
  type EstadoSemaforo,
  type Rol,
} from './grupo'
import {
  Cabecera,
  Gesto,
  NOMBRES_DE_GESTO,
  botonDeInicio, botonPrincipal,
  botonSecundario,
  caja,
  detalle,
  enlace,
  premio,
  pantalla,
  textoTiempoFijo,
  titulo,
  type AvisoDeRonda,
} from './piezas'

/**
 * Semáforo de brazos (boceto v4 01-02): un mensaje de gestos viaja con los brazos, de lejos y sin hablar, por una fila
 * de 2-4 personas; el último lo teclea y su móvil comprueba contra una huella. Sin red. Ver backend/app/runtime/grupo.py
 * para lo que rehace el servidor (el mensaje, el resultado, la velocidad y la coherencia de la cadena).
 */

const TEXTOS = {
  es: {
    grupo: 'Juego de grupo',
    sinRed: 'Funciona sin red',
    titulo: 'Semáforo de brazos',
    ronda: (n: number) => `Ronda ${n} de ${RONDAS}`,
    reglas: [
      'Poneos en fila, a 20-30 m unos de otros, a la vista y sin hablar.',
      'Quien señala ve el mensaje y lo hace con los brazos, un gesto cada 3 s.',
      'Los del medio miran, apuntan lo que ven y se lo señalan al siguiente.',
      'El último lo teclea y su móvil dice si ha llegado entero.',
    ],
    fila: 'La fila',
    tu: '(tú)',
    falta: '¿Alguien sin móvil? Márcalo (en todos los móviles):',
    soloAviso: 'Te has quedado sin grupo: sigue la ruta (este nodo no da estrellas así).',
    seguirSolo: 'Seguir la ruta',
    empezar: 'Empezar',
    papel: {
      s: 'Señalas tú',
      r: 'Miras y repites',
      v: 'Miras y compruebas',
      '-': 'Hoy no juegas esta ronda',
    } as Record<Rol, string>,
    papelDetalle: {
      s: 'Ves el mensaje y lo haces con los brazos, mirando al siguiente.',
      r: 'Miras al de delante, apuntas lo que ves y luego se lo señalas al siguiente.',
      v: 'Miras al de delante y tecleas lo que ves. Tu móvil comprueba.',
      '-': 'Falta alguien o sois pocos: esta ronda no cuenta para ti.',
    } as Record<Rol, string>,
    listos: '¡Listos!',
    tuMensaje: 'Tu mensaje',
    mostrar: 'Mostrar el mensaje',
    ocultar: 'Esconder',
    copia: 'Copia la figura, como delante de un espejo. Cada gesto, 3 segundos, quieto.',
    siguiente: 'Siguiente gesto',
    hecho: 'Ya lo he señalado',
    gestoDe: (i: number, n: number) => `Gesto ${i} de ${n}`,
    loQueVes: 'Lo que ves',
    tocaEl: 'Toca el gesto que ves, en orden',
    borrar: 'Borrar',
    seLoSenalo: 'Ahora se lo señalo',
    comprobar: 'Comprobar',
    intento: (i: number, n: number) => `Intento ${i} de ${n}`,
    noCoincide: 'No coincide. Mira otra vez y vuelve a teclear.',
    llego: '¡mensaje entero!',
    noLlego: 'el mensaje no ha llegado entero.',
    preguntaLlego: '¿Llegó entero el mensaje al último?',
    si: 'Sí, entero',
    no: 'No',
    sigue: 'Siguiente ronda',
    fin: 'Se acabó',
    resumen: (ok: number) => `Mensajes que llegaron enteros: ${ok} de ${RONDAS}`,
    premio: (n: number) => `+${n} estrellas`,
    seConfirma: 'Las estrellas se confirman cuando alguien del grupo tenga cobertura.',
    seguir: 'Seguir la ruta',
    enviando: 'Guardando…',
    reintentar: 'Reintentar',
    noSeAcepto: 'No se ha podido guardar. Vuelve a intentarlo.',
  },
  gl: {
    grupo: 'Xogo de grupo',
    sinRed: 'Funciona sen rede',
    titulo: 'Semáforo de brazos',
    ronda: (n: number) => `Rolda ${n} de ${RONDAS}`,
    reglas: [
      'Poñédevos en fila, a 20-30 m uns dos outros, á vista e sen falar.',
      'Quen sinala ve a mensaxe e fai os xestos cos brazos, un cada 3 s.',
      'Os do medio miran, apuntan o que ven e sinálanllo ao seguinte.',
      'O último teclea e o seu móbil di se chegou enteira.',
    ],
    fila: 'A fila',
    tu: '(ti)',
    falta: 'Alguén sen móbil? Márcao (en todos os móbiles):',
    soloAviso: 'Quedaches sen grupo: segue a ruta (este nodo non dá estrelas así).',
    seguirSolo: 'Seguir a ruta',
    empezar: 'Comezar',
    papel: {
      s: 'Sinalas ti',
      r: 'Miras e repites',
      v: 'Miras e comprobas',
      '-': 'Hoxe non xogas esta rolda',
    } as Record<Rol, string>,
    papelDetalle: {
      s: 'Ves a mensaxe e represéntala cos brazos, mirando ao seguinte.',
      r: 'Miras ao de diante, apuntas o que ves e despois sinálasllo ao seguinte.',
      v: 'Miras ao de diante e tecleas o que ves. O teu móbil comproba.',
      '-': 'Falta alguén ou sodes poucos: esta rolda non conta para ti.',
    } as Record<Rol, string>,
    listos: 'Listos!',
    tuMensaje: 'A túa mensaxe',
    mostrar: 'Amosar a mensaxe',
    ocultar: 'Agochar',
    copia: 'Copia a figura, coma diante dun espello. Cada xesto, 3 segundos, quieto.',
    siguiente: 'Seguinte xesto',
    hecho: 'Xa o sinalei',
    gestoDe: (i: number, n: number) => `Xesto ${i} de ${n}`,
    loQueVes: 'O que ves',
    tocaEl: 'Toca o xesto que ves, en orde',
    borrar: 'Borrar',
    seLoSenalo: 'Agora sinálollo',
    comprobar: 'Comprobar',
    intento: (i: number, n: number) => `Intento ${i} de ${n}`,
    noCoincide: 'Non coincide. Mira outra vez e volve teclear.',
    llego: 'mensaxe enteira!',
    noLlego: 'a mensaxe non chegou enteira.',
    preguntaLlego: 'Chegou enteira a mensaxe ao último?',
    si: 'Si, enteira',
    no: 'Non',
    sigue: 'Seguinte rolda',
    fin: 'Rematou',
    resumen: (ok: number) => `Mensaxes que chegaron enteiras: ${ok} de ${RONDAS}`,
    premio: (n: number) => `+${n} estrelas`,
    seConfirma: 'As estrelas confírmanse cando alguén do grupo teña cobertura.',
    seguir: 'Seguir a ruta',
    enviando: 'Gardando…',
    reintentar: 'Tentar de novo',
    noSeAcepto: 'Non se puido gardar. Téntao de novo.',
  },
}

type Fase = 'preparar' | 'accion' | 'senalar' | 'resultado'

export interface SemaforoRuntimeProps {
  resolved: ResolvedMinigame
  stage: PlayerStage
  user: string
  submitting: boolean
  onWin: (penaltyMs?: number, tecleoMs?: number) => Promise<void | boolean>
  onComezar?: () => void
  onCerrar?: () => void
}

export function SemaforoRuntimeScreen({
  resolved,
  stage,
  user,
  submitting,
  onWin,
  onComezar,
}: SemaforoRuntimeProps) {
  const { locale } = useI18n()
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  const config = resolved.config as unknown as ConfigSemaforo
  const nodo = String(stage.id ?? '')
  const [estado, setEstado] = useState<EstadoSemaforo>(() =>
    leer('semaforo', user, nodo, semaforoVacio)
  )
  const [fase, setFase] = useState<Fase>('preparar')
  const [mostrar, setMostrar] = useState(false)
  const [gesto, setGesto] = useState(0)
  const [fallo, setFallo] = useState('')
  const [aviso, setAviso] = useState<AvisoDeRonda>(null)
  const [envio, setEnvio] = useState<'sin_enviar' | 'enviando' | 'fallo'>('sin_enviar')
  const ocultarEn = useRef<number | undefined>(undefined)

  // Fuera de la ronda no hay nada que memorizar: salir de la app (en el monte, mirando a los demás) no cuenta.
  useSinRetoEnPantalla(true)
  useEffect(() => guardar('semaforo', user, nodo, estado), [user, nodo, estado])
  useEffect(() => () => window.clearTimeout(ocultarEn.current), [])

  const r = estado.ronda
  const rol: Rol = rolDe(config.cadena, user, r, estado.ausentes)
  const n = 3 + r
  const mensaje = mensajeDe(config.clave, r)

  function parche(p: Partial<EstadoSemaforo>) {
    setEstado((e) => ({ ...e, ...p }))
  }

  function empezar() {
    parche({ empezado: true, inicioMs: Date.now() })
    onComezar?.()
  }

  function listos() {
    // 6/12: la ronda empieza UNA vez. Tras recargar a mitad se vuelve a «¡Listos!»: poner los intentos y el reloj a cero
    // daba intentos sin fin y un tiempo de ronda corto (el servidor marcaba «demasiado rápido» a quien no hizo nada).
    parche({ rondaInicioMs: estado.rondaInicioMs || Date.now() })
    setGesto(0)
    setFallo('')
    setAviso(null)
    setMostrar(false)
    setFase(rol === '-' ? 'resultado' : 'accion')
  }

  function cerrarFila(llego: boolean, tecleado: number[], intentos: number) {
    const ms = estado.rondaInicioMs ? Date.now() - estado.rondaInicioMs : 0
    const fila: [number, string, string, number, number, number] = [
      r,
      rol,
      tecleado.join(''),
      intentos,
      ms,
      llego ? 1 : 0,
    ]
    const filas = [...estado.filas.filter((f) => f[0] !== r), fila]
    if (r + 1 < RONDAS) parche({ filas, ronda: r + 1, tecleado: [], intentos: 0, rondaInicioMs: 0 })
    else parche({ filas, terminado: true, rondaInicioMs: 0 })
    setFase('preparar')
  }

  function mostrarMensaje() {
    setMostrar(true)
    window.clearTimeout(ocultarEn.current)
    ocultarEn.current = window.setTimeout(() => setMostrar(false), 25000)
  }

  // 6/12: quien se queda solo (equipo de uno, o todos los demás marcados como ausentes) sigue la ruta sin estrellas.
  const sinGrupo = config.solo || config.cadena.filter((m) => !estado.ausentes.includes(m.id)).length < 2

  async function enviar(sinJugar = false) {
    if (envio === 'enviando') return
    registrarEvidencia(nodo, sinJugar ? evidenciaSinJugar(estado.ausentes) : evidenciaSemaforo(estado, Date.now()))
    setEnvio('enviando')
    const res = await onWin(0, undefined)
    if (res === false) setEnvio('fallo')
  }

  const ok = estado.filas.filter((f) => f[5] === 1).length
  const cabecera = (
    <Cabecera
      grupo={tx.grupo}
      sinRed={tx.sinRed}
      paso={estado.empezado && !estado.terminado ? tx.ronda(r + 1) : undefined}
      aviso={aviso}
    />
  )

  // --- Fila de gestos de un mensaje ---
  const fila = (secuencia: number[], espejo: boolean, actual: number) => (
    <div style={filaGestos}>
      {secuencia.map((g, i) => (
        <div
          key={i}
          style={{
            ...casillaGesto,
            borderColor: i === actual ? 'var(--theme-primary)' : 'transparent',
            opacity: i < actual ? 0.45 : 1,
          }}
        >
          <Gesto n={g} ancho={46} espejo={espejo} />
          <small style={{ fontWeight: 800 }}>{i + 1}</small>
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
          <b>{tx.fila}</b>
          <small style={detalle}>
            {config.cadena
              .map((m, i) => `${i ? ' → ' : ''}${m.nombre}${m.id === user ? ` ${tx.tu}` : ''}`)
              .join('')}
          </small>
        </div>
        <small style={detalle}>{textoTiempoFijo(locale === 'gl', config.tiempo_fijo_s)}</small>
        {sinGrupo ? <p style={detalle}>{tx.soloAviso}</p> : null}
        {config.cadena.length > 1 ? (
          <div style={caja}>
            <small style={detalle}>{tx.falta}</small>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {config.cadena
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
                      onClick={() =>
                        parche({
                          ausentes: falta
                            ? estado.ausentes.filter((a) => a !== m.id)
                            : [...estado.ausentes, m.id],
                        })
                      }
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
          <button type="button" className="saga-toque" style={botonDeInicio} onClick={empezar}>
            {tx.empezar}
          </button>
        )}
      </div>
    )
  }

  // --- Fin ---
  if (estado.terminado) {
    const estrellas = Math.floor((config.premio_estrellas * ok) / RONDAS)
    return (
      <div style={pantalla} data-grupo-paso="fin">
        {cabecera}
        <h3 style={titulo}>{tx.fin}</h3>
        <b style={premio}>{tx.resumen(ok)}</b>
        <b style={premio}>{tx.premio(estrellas)}</b>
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

  // --- Preparar la ronda ---
  if (fase === 'preparar') {
    return (
      <div style={pantalla} data-grupo-paso="preparar" data-rol={rol}>
        {cabecera}
        <h3 style={titulo}>{tx.papel[rol]}</h3>
        <p style={detalle}>{tx.papelDetalle[rol]}</p>
        <div style={caja}>
          <b>{tx.fila}</b>
          <small style={detalle}>
            {config.cadena
              .map((m, i) => `${i ? ' → ' : ''}${m.nombre}${m.id === user ? ` ${tx.tu}` : ''}`)
              .join('')}
          </small>
        </div>
        <button type="button" className="saga-toque" style={botonPrincipal} onClick={listos}>
          {tx.listos}
        </button>
      </div>
    )
  }

  // --- Resultado de la ronda (quien no comprueba declara si llegó entero) ---
  if (fase === 'resultado') {
    return (
      <div style={pantalla} data-grupo-paso="resultado">
        {cabecera}
        {rol === '-' ? (
          <>
            <h3 style={titulo}>{tx.papel['-']}</h3>
            <button
              type="button"
              className="saga-toque"
              style={botonPrincipal}
              onClick={() => cerrarFila(false, [], 0)}
            >
              {tx.sigue}
            </button>
          </>
        ) : (
          <>
            <h3 style={titulo}>{tx.preguntaLlego}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className="saga-toque"
                style={botonPrincipal}
                onClick={() => cerrarFila(true, estado.tecleado, estado.intentos)}
              >
                {tx.si}
              </button>
              <button
                type="button"
                className="saga-toque"
                style={botonSecundario}
                onClick={() => cerrarFila(false, estado.tecleado, estado.intentos)}
              >
                {tx.no}
              </button>
            </div>
          </>
        )}
      </div>
    )
  }

  // --- Quien señala (o repite lo que tecleó) ---
  if (fase === 'senalar' || rol === 's') {
    const secuencia = rol === 's' ? mensaje : estado.tecleado
    const ultimo = gesto >= secuencia.length - 1
    return (
      <div style={pantalla} data-grupo-paso="senalar" data-rol={rol}>
        {cabecera}
        <h3 style={titulo}>{rol === 's' ? tx.tuMensaje : tx.seLoSenalo}</h3>
        {rol === 's' && !mostrar ? (
          <button
            type="button"
            className="saga-toque"
            style={botonSecundario}
            onClick={mostrarMensaje}
          >
            {tx.mostrar}
          </button>
        ) : (
          <>
            {fila(secuencia, true, gesto)}
            <p style={detalle}>{tx.copia}</p>
            <small style={{ ...detalle, textAlign: 'center' }}>
              {tx.gestoDe(Math.min(gesto + 1, secuencia.length), secuencia.length)}
            </small>
            {ultimo ? (
              <button
                type="button"
                className="saga-toque"
                style={botonPrincipal}
                onClick={() => setFase('resultado')}
              >
                {tx.hecho}
              </button>
            ) : (
              <button
                type="button"
                className="saga-toque"
                style={botonPrincipal}
                onClick={() => setGesto(gesto + 1)}
              >
                {tx.siguiente}
              </button>
            )}
            {rol === 's' ? (
              <button type="button" style={enlace} onClick={() => setMostrar(false)}>
                {tx.ocultar}
              </button>
            ) : null}
          </>
        )}
      </div>
    )
  }

  // --- Quien mira: teclea lo que ve ---
  const pulsar = (g: number) =>
    estado.tecleado.length < n && parche({ tecleado: [...estado.tecleado, g] })
  const completo = estado.tecleado.length === n
  const puede = puedeComprobar(config, user, r, estado.ausentes)

  function probar() {
    if (!puede) {
      setFase('resultado')
      return
    }
    if (comprobar(config, r, estado.tecleado)) {
      const intentos = estado.intentos + 1
      cerrarFila(true, estado.tecleado, intentos)
      setAviso({ bien: true, texto: `${tx.ronda(r + 1)}: ${tx.llego}` })
      return
    }
    const intentos = estado.intentos + 1
    if (intentos >= config.intentos) {
      cerrarFila(false, estado.tecleado, intentos)
      setAviso({ bien: false, texto: `${tx.ronda(r + 1)}: ${tx.noLlego}` })
      return
    }
    parche({ intentos, tecleado: [] })
    setFallo(tx.noCoincide)
  }

  return (
    <div style={pantalla} data-grupo-paso="ver" data-rol={rol}>
      {cabecera}
      <h3 style={titulo}>{tx.loQueVes}</h3>
      <div style={filaGestos}>
        {Array.from({ length: n }, (_, i) => (
          <div
            key={i}
            style={{
              ...casillaGesto,
              borderColor: i === estado.tecleado.length ? 'var(--theme-primary)' : 'transparent',
            }}
          >
            {estado.tecleado[i] !== undefined ? (
              <Gesto n={estado.tecleado[i]} ancho={46} />
            ) : (
              <b style={{ fontSize: 26, color: 'var(--mg-text-2)' }}>?</b>
            )}
            <small style={{ fontWeight: 800 }}>{i + 1}</small>
          </div>
        ))}
      </div>
      <small style={detalle}>{tx.tocaEl}</small>
      <div style={paleta}>
        {Array.from({ length: 8 }, (_, g) => (
          <button
            key={g}
            type="button"
            className="saga-toque"
            style={teclaGesto}
            aria-label={`${NOMBRES_DE_GESTO[g]}`}
            onClick={() => pulsar(g)}
          >
            <Gesto n={g} ancho={40} />
            <small style={{ fontWeight: 800, color: 'var(--mg-text-2)' }}>
              {NOMBRES_DE_GESTO[g]}
            </small>
          </button>
        ))}
      </div>
      {rol === 'v' && puede ? (
        <small style={{ ...detalle, textAlign: 'center' }}>
          {tx.intento(estado.intentos + 1, config.intentos)}
        </small>
      ) : null}
      {fallo ? (
        <small style={{ ...detalle, color: 'var(--mg-bad)', textAlign: 'center', fontWeight: 800 }}>
          {fallo}
        </small>
      ) : null}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
        <button
          type="button"
          className="saga-toque"
          style={botonSecundario}
          onClick={() => parche({ tecleado: estado.tecleado.slice(0, -1) })}
        >
          {tx.borrar}
        </button>
        <button
          type="button"
          className="saga-toque"
          style={completo ? botonPrincipal : { ...botonPrincipal, opacity: 0.45 }}
          disabled={!completo}
          onClick={() => {
            setFallo('')
            if (rol === 'v') probar()
            else {
              setGesto(0)
              setFase('senalar')
            }
          }}
        >
          {rol === 'v' ? tx.comprobar : tx.seLoSenalo}
        </button>
      </div>
    </div>
  )
}

const filaGestos: CSSProperties = {
  display: 'flex',
  gap: 6,
  justifyContent: 'center',
  flexWrap: 'wrap',
}
const casillaGesto: CSSProperties = {
  display: 'grid',
  justifyItems: 'center',
  gap: 2,
  padding: '8px 6px',
  borderRadius: 14,
  border: '2px solid',
  background: 'var(--mg-cell)',
  minWidth: 54,
}
const paleta: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }
const teclaGesto: CSSProperties = {
  display: 'grid',
  justifyItems: 'center',
  gap: 0,
  padding: '6px 0',
  borderRadius: 12,
  border: 'none',
  background: 'var(--mg-cell)',
  color: 'var(--mg-text)',
  cursor: 'pointer',
}
