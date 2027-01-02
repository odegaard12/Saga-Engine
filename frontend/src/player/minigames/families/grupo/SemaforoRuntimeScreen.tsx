import objeto from '../../objetos3d/banderas.webp'
import anda from '../../objetos3d/banderas_anda.webp'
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
  mascaraDe,
  mensajeDe,
  ordenDeRonda,
  presentes,
  puedeComprobar,
  rolDe,
  semaforoVacio,
  type ConfigSemaforo,
  type EstadoSemaforo,
  type FilaSemaforo,
  type Rol,
} from './grupo'
import {
  Final,
  Gesto,
  Inicio,
  NOMBRES_DE_GESTO,
  Pantalla,
  SiAlgoFalla,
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
 * Semáforo de brazos (boceto v4 01-02): un mensaje de gestos viaja con los brazos, de lejos y sin hablar, por una fila
 * de 2-4 personas; el último lo teclea y su móvil comprueba contra una huella. Sin red. Ver backend/app/runtime/grupo.py
 * para lo que rehace el servidor (el mensaje, el resultado, la velocidad y la coherencia de la cadena).
 *
 * 01/01: la fila se enseña en el orden de ESA ronda (salía siempre el de la primera y no cuadraba con los papeles), se
 * puede marcar a quien se va en cualquier momento y, si cambia quien señala, el último sigue pudiendo comprobar.
 */

const TEXTOS = {
  es: {
    titulo: 'Semáforo de brazos',
    resumen: 'Pasáis un mensaje de gestos de un extremo a otro de la fila, sin hablar.',
    pasos: [
      'Poneos en fila, a unos 20-30 m y viéndoos bien.',
      'El primero hace los gestos con los brazos; cada uno se los repite al siguiente.',
      'El último los marca en su móvil, que dice si han llegado bien.',
    ],
    ronda: (n: number) => `Ronda ${n} de ${RONDAS}`,
    tu: 'Tú',
    hace: { s: 'señala', r: 'mira y repite', v: 'mira y comprueba' },
    haces: { s: 'señalas', r: 'miras y repites', v: 'miras y compruebas' },
    papel: {
      s: 'Señalas tú',
      r: 'Miras y repites',
      v: 'Miras y compruebas',
      '-': 'Esta ronda no juegas',
    } as Record<Rol, string>,
    papelDetalle: {
      s: 'Ponte el primero. Verás el mensaje: hazlo con los brazos mirando al siguiente.',
      r: 'Apunta lo que te señalen y luego repíteselo al siguiente.',
      v: 'Ponte el último. Marca lo que te señalen: tu móvil comprueba.',
      '-': 'Falta alguien o sois pocos: esta ronda no cuenta para ti.',
    } as Record<Rol, string>,
    alFinal: (n: string) => `${n} pasa al final de la fila.`,
    pasasAlFinal: 'Tú pasas al final de la fila.',
    listos: '¡Listos!',
    tuMensaje: 'Haz este gesto',
    mostrar: 'Ver el mensaje',
    ocultar: 'Esconder',
    copia: 'Como delante de un espejo. Aguanta 3 segundos, quieto.',
    siguiente: 'Siguiente gesto',
    hecho: 'Ya están todos',
    gestoDe: (i: number, n: number) => `Gesto ${i} de ${n}`,
    repetir: 'Otra vez desde el primero',
    loQueVes: '¿Qué gestos te hacen?',
    borrar: 'Borrar',
    seLoSenalo: 'Ahora los hago yo',
    comprobar: 'Comprobar',
    intento: (i: number, n: number) => `Intento ${i} de ${n}`,
    noCoincide: 'No coincide. Pídele que los repita y vuelve a marcarlos.',
    llego: '¡mensaje entero!',
    noLlego: 'el mensaje no ha llegado entero.',
    preguntaLlego: '¿Ha llegado bien al último?',
    preguntaDetalle: 'Su móvil lo dice: preguntadle a voces.',
    si: 'Sí, entero',
    no: 'No',
    sigue: 'Siguiente ronda',
    fin: 'Fin del semáforo',
    resumenFinal: (ok: number) => `Mensajes que llegaron enteros: ${ok} de ${RONDAS}`,
    premio: (n: number) => (n ? `+${n} ${n === 1 ? 'estrella' : 'estrellas'}` : ''),
  },
  gl: {
    titulo: 'Semáforo de brazos',
    resumen: 'Pasades unha mensaxe de xestos dun extremo a outro da fila, sen falar.',
    pasos: [
      'Poñédevos en fila, a uns 20-30 m e véndovos ben.',
      'O primeiro fai os xestos cos brazos; cada un repíteos ao seguinte.',
      'O último márcaos no seu móbil, que di se chegaron ben.',
    ],
    ronda: (n: number) => `Rolda ${n} de ${RONDAS}`,
    tu: 'Ti',
    hace: { s: 'sinala', r: 'mira e repite', v: 'mira e comproba' },
    haces: { s: 'sinalas', r: 'miras e repites', v: 'miras e comprobas' },
    papel: {
      s: 'Sinalas ti',
      r: 'Miras e repites',
      v: 'Miras e comprobas',
      '-': 'Esta rolda non xogas',
    } as Record<Rol, string>,
    papelDetalle: {
      s: 'Ponte o primeiro. Verás a mensaxe: faina cos brazos mirando ao seguinte.',
      r: 'Apunta o que che sinalen e despois repítello ao seguinte.',
      v: 'Ponte o último. Marca o que che sinalen: o teu móbil comproba.',
      '-': 'Falta alguén ou sodes poucos: esta rolda non conta para ti.',
    } as Record<Rol, string>,
    alFinal: (n: string) => `${n} pasa ao final da fila.`,
    pasasAlFinal: 'Ti pasas ao final da fila.',
    listos: 'Listos!',
    tuMensaje: 'Fai este xesto',
    mostrar: 'Ver a mensaxe',
    ocultar: 'Agochar',
    copia: 'Coma diante dun espello. Aguanta 3 segundos, quieto.',
    siguiente: 'Seguinte xesto',
    hecho: 'Xa están todos',
    gestoDe: (i: number, n: number) => `Xesto ${i} de ${n}`,
    repetir: 'Outra vez desde o primeiro',
    loQueVes: 'Que xestos che fan?',
    borrar: 'Borrar',
    seLoSenalo: 'Agora fágoos eu',
    comprobar: 'Comprobar',
    intento: (i: number, n: number) => `Intento ${i} de ${n}`,
    noCoincide: 'Non coincide. Pídelle que os repita e volve marcalos.',
    llego: 'mensaxe enteira!',
    noLlego: 'a mensaxe non chegou enteira.',
    preguntaLlego: 'Chegou ben ao último?',
    preguntaDetalle: 'O seu móbil dino: preguntádelle a voces.',
    si: 'Si, enteira',
    no: 'Non',
    sigue: 'Seguinte rolda',
    fin: 'Fin do semáforo',
    resumenFinal: (ok: number) => `Mensaxes que chegaron enteiras: ${ok} de ${RONDAS}`,
    premio: (n: number) => (n ? `+${n} ${n === 1 ? 'estrela' : 'estrelas'}` : ''),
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
  const ocultarEn = useRef<number | undefined>(undefined)

  // Fuera de la ronda no hay nada que memorizar: salir de la app (en el monte, mirando a los demás) no cuenta.
  useSinRetoEnPantalla(true)
  useEffect(() => guardar('semaforo', user, nodo, estado), [user, nodo, estado])
  useEffect(() => () => window.clearTimeout(ocultarEn.current), [])

  const r = estado.ronda
  const ids = config.cadena.map((m) => m.id)
  const rol: Rol = rolDe(config.cadena, user, r, estado.ausentes)
  const n = 3 + r
  const mensaje = mensajeDe(config.clave, r)
  const nombre = (id: string) => config.cadena.find((m) => m.id === id)?.nombre ?? id
  const ronda = tx.ronda(r + 1)

  function parche(p: Partial<EstadoSemaforo>) {
    setEstado((e) => ({ ...e, ...p }))
  }

  const grupo: GrupoEnPantalla = {
    equipo: config.equipo,
    miembros: config.cadena,
    user,
    ausentes: estado.ausentes,
    onAusentes: (ausentes) => {
      // A mitad de una ronda cambian los papeles (y quizá el mensaje): se vuelve a «¡Listos!» de la misma ronda.
      parche({ ausentes, tecleado: [] })
      setFase('preparar')
    },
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
    const fila: FilaSemaforo = [
      r,
      rol,
      tecleado.join(''),
      intentos,
      ms,
      llego ? 1 : 0,
      mascaraDe(config.cadena, estado.ausentes),
    ]
    const filas = [...estado.filas.filter((f) => f[0] !== r), fila]
    if (r + 1 < RONDAS) parche({ filas, ronda: r + 1, tecleado: [], intentos: 0, rondaInicioMs: 0 })
    else parche({ filas, terminado: true, rondaInicioMs: 0 })
    setFase('preparar')
  }

  function mostrarMensaje() {
    setMostrar(true)
    window.clearTimeout(ocultarEn.current)
    ocultarEn.current = window.setTimeout(() => setMostrar(false), 40000)
  }

  const enviar = (sinJugar = false) => {
    registrarEvidencia(nodo, sinJugar ? evidenciaSinJugar(estado.ausentes) : evidenciaSemaforo(estado, Date.now()))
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
        grupo={grupo}
        solo={config.solo}
        tiempo={config.tiempo_fijo_s}
        submitting={submitting}
        onEmpezar={() => {
          parche({ empezado: true, inicioMs: Date.now() })
          onComezar?.()
        }}
        onSinJugar={() => enviar(true)}
      />
    )
  }

  // --- Fin ---
  if (estado.terminado) {
    const ok = estado.filas.filter((f) => f[5] === 1).length
    return (
      <Final
        nombre={tx.fin}
        objeto={objeto}
        estrellas={tx.premio(Math.floor((config.premio_estrellas * ok) / RONDAS))}
        tiempo={config.tiempo_fijo_s}
        submitting={submitting}
        onEnviar={() => enviar()}
      >
        <b style={premio}>{tx.resumenFinal(ok)}</b>
      </Final>
    )
  }

  const siAlgoFalla = <SiAlgoFalla grupo={grupo} onTerminar={() => parche({ terminado: true, rondaInicioMs: 0 })} />

  // --- Preparar la ronda ---
  if (fase === 'preparar') {
    const orden = presentes(ordenDeRonda(ids, r), estado.ausentes)
    // Quien acaba de señalar pasa de primero a último: sin decirlo, la fila de la ronda 2 no cuadraba con el monte.
    const ultimo = orden[orden.length - 1]
    return (
      <Pantalla paso="preparar" rol={rol} ronda={ronda} aviso={aviso}>
        <h3 style={titulo}>{tx.papel[rol]}</h3>
        <p style={frase}>{tx.papelDetalle[rol]}</p>
        {orden.length > 1 ? (
          <ol style={lista}>
            {orden.map((id, i) => {
              const papel = i === 0 ? 's' : i === orden.length - 1 ? 'v' : 'r'
              const mio = id === user
              return (
                <li key={id} style={{ ...puesto, fontWeight: mio ? 900 : 600, color: mio ? 'var(--mg-text)' : 'var(--mg-text-2)' }}>
                  <span>
                    {i + 1}. {mio ? tx.tu : nombre(id)}
                  </span>
                  <span>{mio ? tx.haces[papel] : tx.hace[papel]}</span>
                </li>
              )
            })}
          </ol>
        ) : null}
        {r > 0 && orden.length > 1 ? (
          <p style={detalle}>{ultimo === user ? tx.pasasAlFinal : tx.alFinal(nombre(ultimo))}</p>
        ) : null}
        <button type="button" className="saga-toque" style={botonPrincipal} onClick={listos}>
          {tx.listos}
        </button>
        {siAlgoFalla}
      </Pantalla>
    )
  }

  // --- Resultado de la ronda (quien no comprueba declara si llegó entero) ---
  if (fase === 'resultado') {
    return (
      <Pantalla paso="resultado" ronda={ronda}>
        {rol === '-' ? (
          <>
            <h3 style={titulo}>{tx.papel['-']}</h3>
            <button type="button" className="saga-toque" style={botonPrincipal} onClick={() => cerrarFila(false, [], 0)}>
              {tx.sigue}
            </button>
          </>
        ) : (
          <>
            <h3 style={titulo}>{tx.preguntaLlego}</h3>
            <p style={frase}>{tx.preguntaDetalle}</p>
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
        {siAlgoFalla}
      </Pantalla>
    )
  }

  // --- Quien señala (o repite lo que tecleó): un gesto cada vez, en grande ---
  if (fase === 'senalar' || rol === 's') {
    const secuencia = rol === 's' ? mensaje : estado.tecleado
    const ultimo = gesto >= secuencia.length - 1
    const actual = Math.min(gesto, secuencia.length - 1)
    return (
      <Pantalla paso="senalar" rol={rol} ronda={ronda}>
        {rol === 's' && !mostrar ? (
          <>
            <h3 style={titulo}>{tx.papel.s}</h3>
            <button type="button" className="saga-toque" style={botonPrincipal} onClick={mostrarMensaje}>
              {tx.mostrar}
            </button>
          </>
        ) : (
          <>
            <h3 style={titulo}>{tx.tuMensaje}</h3>
            <div style={{ display: 'grid', justifyItems: 'center', gap: 4 }}>
              <Gesto n={secuencia[actual]} ancho={150} espejo />
              <b style={{ fontSize: 17 }}>{tx.gestoDe(actual + 1, secuencia.length)}</b>
            </div>
            <p style={{ ...detalle, textAlign: 'center' }}>{tx.copia}</p>
            <button
              type="button"
              className="saga-toque"
              style={botonPrincipal}
              onClick={() => (ultimo ? setFase('resultado') : setGesto(gesto + 1))}
            >
              {ultimo ? tx.hecho : tx.siguiente}
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: rol === 's' ? '2fr 1fr' : '1fr', gap: 8 }}>
              <button
                type="button"
                className="saga-toque"
                style={{ ...botonSecundario, fontSize: 15 }}
                disabled={!gesto}
                onClick={() => setGesto(0)}
              >
                {tx.repetir}
              </button>
              {rol === 's' ? (
                <button type="button" className="saga-toque" style={{ ...botonSecundario, fontSize: 15 }} onClick={() => setMostrar(false)}>
                  {tx.ocultar}
                </button>
              ) : null}
            </div>
          </>
        )}
        {siAlgoFalla}
      </Pantalla>
    )
  }

  // --- Quien mira: marca lo que ve ---
  const pulsar = (g: number) =>
    estado.tecleado.length < n && parche({ tecleado: [...estado.tecleado, g] })
  const completo = estado.tecleado.length === n
  const puede = puedeComprobar(config, user, r, estado.ausentes)

  function probar() {
    if (!puede) {
      setFase('resultado')
      return
    }
    const intentos = estado.intentos + 1
    if (comprobar(config, r, estado.tecleado, estado.ausentes)) {
      cerrarFila(true, estado.tecleado, intentos)
      setAviso({ bien: true, texto: `${ronda}: ${tx.llego}` })
      return
    }
    if (intentos >= config.intentos) {
      cerrarFila(false, estado.tecleado, intentos)
      setAviso({ bien: false, texto: `${ronda}: ${tx.noLlego}` })
      return
    }
    parche({ intentos, tecleado: [] })
    setFallo(tx.noCoincide)
  }

  return (
    <Pantalla paso="ver" rol={rol} ronda={rol === 'v' && puede ? `${ronda} · ${tx.intento(estado.intentos + 1, config.intentos)}` : ronda}>
      <h3 style={titulo}>{tx.loQueVes}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${n}, 1fr)`, gap: 6 }}>
        {Array.from({ length: n }, (_, i) => (
          <div
            key={i}
            style={{
              ...casillaGesto,
              borderColor: i === estado.tecleado.length ? 'var(--theme-primary)' : 'transparent',
            }}
          >
            {estado.tecleado[i] !== undefined ? <Gesto n={estado.tecleado[i]} ancho={42} /> : <b style={hueco}>{i + 1}</b>}
          </div>
        ))}
      </div>
      {fallo ? <p style={{ ...detalle, color: 'var(--mg-bad)', fontWeight: 800 }}>{fallo}</p> : null}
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
            <Gesto n={g} ancho={52} />
          </button>
        ))}
      </div>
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
      {siAlgoFalla}
    </Pantalla>
  )
}

const lista: CSSProperties = { margin: 0, padding: 0, listStyle: 'none', display: 'grid' }
const puesto: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 10,
  padding: '9px 0',
  borderTop: '1px solid var(--mg-border)',
  fontSize: 16,
}
const casillaGesto: CSSProperties = {
  display: 'grid',
  placeItems: 'center',
  minHeight: 68,
  borderRadius: 12,
  border: '2px solid',
  background: 'var(--mg-cell)',
  minWidth: 0,
}
const hueco: CSSProperties = { fontSize: 20, color: 'var(--mg-text-2)' }
const paleta: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }
const teclaGesto: CSSProperties = {
  display: 'grid',
  placeItems: 'center',
  padding: '6px 0',
  borderRadius: 12,
  border: 'none',
  background: 'var(--mg-cell)',
  color: 'var(--mg-text)',
  cursor: 'pointer',
}
