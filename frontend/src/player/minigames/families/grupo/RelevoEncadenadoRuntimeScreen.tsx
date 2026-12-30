import { ObjetoDeJuego } from '../../core/ObjetoDeJuego'
import objeto from '../../objetos3d/relevo.webp'
import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../../../i18n/useI18n'
import type { PlayerStage } from '../../../../types/player'
import { registrarEvidencia } from '../../../avance/evidencia'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import { FamilyRuntimeHost } from '../../core/FamilyRuntimeHost'
import { resolveMinigame, type ResolvedMinigame } from '../../core/resolver'
import {
  codigoDeTramo,
  corredorDe,
  evidenciaRelevo,
  evidenciaSinJugar,
  guardar,
  leer,
  relevoVacio,
  tramoDelCodigo,
  type ConfigRelevo,
  type EstadoRelevo,
} from './grupo'
import {
  Ausentes,
  Cabecera,
  Teclado,
  botonDeInicio, botonPrincipal,
  caja,
  detalle,
  enlace,
  pantalla,
  premio,
  textoTiempoFijo,
  titulo,
} from './piezas'

/**
 * Cadena de códigos (6/12): el grupo corre 4 tramos (5 si sois 5) por turnos; con 2, cada uno corre dos. Cada tramo es un
 * reto corto de Chispas en el móvil de quien corre, y acaba en un código de 4 cifras que el siguiente teclea en SU móvil
 * para empezar el suyo. El código del último tramo lo teclean todos para acabar. Sin red: cada móvil comprueba los
 * códigos con sus huellas. Quien falta se marca y los turnos se rehacen sin él. Ver backend/app/runtime/grupo.py
 * (`revisar_relevo`).
 */

const TEXTOS = {
  es: {
    grupo: 'Juego de grupo',
    sinRed: 'Funciona sin red',
    titulo: 'Cadena de códigos',
    tramoDe: (k: number, n: number) => `Tramo ${k} de ${n}`,
    reglas: [
      'Corréis los tramos por turnos: cada tramo es un reto corto de Chispas.',
      'Quien gana su tramo recibe un código de 4 cifras y se lo dice al siguiente.',
      'El siguiente lo teclea en su móvil y empieza el suyo.',
      'El código del último tramo lo tecleáis todos para acabar.',
    ],
    orden: 'Los turnos',
    tu: '(tú)',
    falta: '¿Alguien sin móvil o que se ha ido? Márcalo en todos los móviles: los turnos siguen.',
    soloAviso: 'Te has quedado sin grupo: sigue la ruta (este nodo no da estrellas así).',
    empezar: 'Empezar',
    seguirSolo: 'Seguir la ruta',
    teToca: 'Te toca correr',
    correr: 'Correr mi tramo',
    corre: (n: string) => `Corre ${n}`,
    esperaCodigo: 'Cuando acabe te dirá su código: tecléalo aquí.',
    codigoFinal: 'Teclea el código del último tramo para acabar.',
    probar: 'Usar el código',
    noEs: 'Ese código no es de ningún tramo. Pídelo otra vez.',
    borrar: 'Borrar',
    tuCodigo: (k: number) => `Tu código del tramo ${k}`,
    diselo: (n: string) => `Díselo a ${n}.`,
    diseloATodos: 'Es el código final: díselo a todos.',
    rendirse: 'Seguir sin terminar (sin estrellas)',
    fin: '¡Cadena completa!',
    finSin: 'Seguís la ruta sin terminar la cadena.',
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
    titulo: 'Cadea de códigos',
    tramoDe: (k: number, n: number) => `Tramo ${k} de ${n}`,
    reglas: [
      'Corredes os tramos por quendas: cada tramo é un reto curto de Chispas.',
      'Quen gaña o seu tramo recibe un código de 4 cifras e dillo ao seguinte.',
      'O seguinte tecléao no seu móbil e comeza o seu.',
      'O código do último tramo tecleádelo todos para rematar.',
    ],
    orden: 'As quendas',
    tu: '(ti)',
    falta: 'Alguén sen móbil ou que marchou? Márcao en todos os móbiles: as quendas seguen.',
    soloAviso: 'Quedaches sen grupo: segue a ruta (este nodo non dá estrelas así).',
    empezar: 'Comezar',
    seguirSolo: 'Seguir a ruta',
    teToca: 'Tócache correr',
    correr: 'Correr o meu tramo',
    corre: (n: string) => `Corre ${n}`,
    esperaCodigo: 'Cando remate dirache o seu código: tecléao aquí.',
    codigoFinal: 'Teclea o código do último tramo para rematar.',
    probar: 'Usar o código',
    noEs: 'Ese código non é de ningún tramo. Pídeo outra vez.',
    borrar: 'Borrar',
    tuCodigo: (k: number) => `O teu código do tramo ${k}`,
    diselo: (n: string) => `Dillo a ${n}.`,
    diseloATodos: 'É o código final: dillo a todos.',
    rendirse: 'Seguir sen rematar (sen estrelas)',
    fin: 'Cadea completa!',
    finSin: 'Seguides a ruta sen rematar a cadea.',
    premio: (n: number) => `+${n} estrelas`,
    seConfirma: 'As estrelas confírmanse cando alguén do grupo teña cobertura.',
    seguir: 'Seguir a ruta',
    enviando: 'Gardando…',
    reintentar: 'Tentar de novo',
    noSeAcepto: 'Non se puido gardar. Téntao de novo.',
  },
}

export interface RelevoEncadenadoRuntimeProps {
  resolved: ResolvedMinigame
  stage: PlayerStage
  user: string
  submitting: boolean
  onWin: (penaltyMs?: number, tecleoMs?: number) => Promise<void | boolean>
  onComezar?: () => void
  onCerrar?: () => void
}

export function RelevoEncadenadoRuntimeScreen({
  resolved,
  stage,
  user,
  submitting,
  onWin,
  onComezar,
}: RelevoEncadenadoRuntimeProps) {
  const { locale } = useI18n()
  const gl = locale === 'gl'
  const tx = gl ? TEXTOS.gl : TEXTOS.es
  const config = resolved.config as unknown as ConfigRelevo
  const nodo = String(stage.id ?? '')
  const [estado, setEstado] = useState<EstadoRelevo>(() => leer('relevo', user, nodo, relevoVacio))
  const [codigo, setCodigo] = useState('')
  const [mal, setMal] = useState(false)
  const [rendido, setRendido] = useState(false)
  const [envio, setEnvio] = useState<'sin_enviar' | 'enviando' | 'fallo'>('sin_enviar')

  // Sólo el tramo (las Chispas) es reto: esperando el código o tecleándolo, salir de la app no cuenta.
  useSinRetoEnPantalla(estado.enTramo < 0)
  useEffect(() => guardar('relevo', user, nodo, estado), [user, nodo, estado])

  const reto = useMemo(
    () => resolveMinigame({ type: 'circuit_matrix', config: config.reto_config || { game_id: 'spark_radar' } }),
    [config.reto_config]
  )
  const grupo = config.grupo || []
  const total = config.tramos || 4
  const nombre = (id: string | null) => grupo.find((m) => m.id === id)?.nombre ?? '?'
  const sinGrupo = config.solo || grupo.filter((m) => !estado.ausentes.includes(m.id)).length < 2
  const corredor = corredorDe(grupo, estado.tramo, estado.ausentes)
  const ultimo = estado.corridos[estado.corridos.length - 1]

  function parche(p: Partial<EstadoRelevo>) {
    setEstado((e) => ({ ...e, ...p }))
  }

  function ganarTramo() {
    const t = estado.enTramo
    const corridos: [number, number][] = [...estado.corridos.filter((c) => c[0] !== t), [t, Date.now() - estado.tramoDesde]]
    parche({ corridos, enTramo: -1, tramo: Math.max(estado.tramo, t + 1), fin: t >= total - 1 })
  }

  function usarCodigo() {
    const cifras = codigo.split('').map(Number)
    const t = tramoDelCodigo(config, cifras)
    if (t < 0) {
      setMal(true)
      setCodigo('')
      return
    }
    setMal(false)
    setCodigo('')
    const tecleados: [number, string][] = [...estado.tecleados.filter((k) => k[0] !== t), [t, cifras.join('')]]
    parche({ tecleados, tramo: Math.max(estado.tramo, t + 1), fin: estado.fin || t >= total - 1 })
  }

  async function enviar(sinJugar = false) {
    if (envio === 'enviando') return
    registrarEvidencia(nodo, sinJugar ? evidenciaSinJugar(estado.ausentes) : evidenciaRelevo(estado, Date.now()))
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
  const enCurso = estado.empezado && !estado.fin && !rendido
  const cabecera = (
    <Cabecera
      grupo={tx.grupo}
      sinRed={tx.sinRed}
      paso={enCurso ? tx.tramoDe(Math.min(estado.tramo, total - 1) + 1, total) : undefined}
    />
  )
  const ausentes = (
    <Ausentes grupo={grupo} user={user} ausentes={estado.ausentes} texto={tx.falta} onCambio={(a) => parche({ ausentes: a })} />
  )
  const turnos = (
    <div style={caja}>
      <b>{tx.orden}</b>
      <small style={detalle}>
        {Array.from({ length: total }, (_, t) => corredorDe(grupo, t, estado.ausentes))
          .map((id, t) => `${t + 1}. ${nombre(id)}${id === user ? ` ${tx.tu}` : ''}`)
          .join(' · ')}
      </small>
    </div>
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
        {turnos}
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
              parche({ empezado: true, inicioMs: Date.now() })
              onComezar?.()
            }}
          >
            {tx.empezar}
          </button>
        )}
      </div>
    )
  }

  if (estado.enTramo >= 0 && reto) {
    return (
      <div style={pantalla} data-grupo-paso="tramo">
        {cabecera}
        <h3 style={titulo}>{tx.teToca}</h3>
        <FamilyRuntimeHost
          key={`tramo-${estado.enTramo}`}
          resolved={reto}
          stage={{ ...stage, id: `${nodo}-tramo-${estado.enTramo}` }}
          helperText=""
          submitting={false}
          onWin={async () => {
            ganarTramo()
            return true
          }}
          onComezar={() => undefined}
        />
      </div>
    )
  }

  const miCodigo = ultimo ? (
    <div style={{ ...caja, justifyItems: 'center' }} data-relevo-codigo={ultimo[0]}>
      <small style={detalle}>{tx.tuCodigo(ultimo[0] + 1)}</small>
      <b style={{ fontSize: 40, letterSpacing: 10 }}>{codigoDeTramo(config.clave, ultimo[0]).join('')}</b>
      <small style={detalle}>
        {ultimo[0] >= total - 1 ? tx.diseloATodos : tx.diselo(nombre(corredorDe(grupo, ultimo[0] + 1, estado.ausentes)))}
      </small>
    </div>
  ) : null

  if (estado.fin || rendido) {
    return (
      <div style={pantalla} data-grupo-paso="fin">
        {cabecera}
        <h3 style={titulo}>{estado.fin ? tx.fin : tx.finSin}</h3>
        {estado.fin ? <b style={premio}>{tx.premio(config.premio_estrellas)}</b> : null}
        {estado.fin ? miCodigo : null}
        <div style={caja}>
          <small style={detalle}>{textoTiempoFijo(gl, config.tiempo_fijo_s)}</small>
          <small style={detalle}>{tx.seConfirma}</small>
        </div>
        {botonEnviar()}
      </div>
    )
  }

  const puedoCorrer =
    corredor === user &&
    (estado.tramo === 0 ||
      estado.tecleados.some((k) => k[0] === estado.tramo - 1) ||
      estado.corridos.some((c) => c[0] === estado.tramo - 1))

  return (
    <div style={pantalla} data-grupo-paso="relevo">
      {cabecera}
      <h3 style={titulo}>{puedoCorrer ? tx.teToca : tx.corre(nombre(corredor))}</h3>
      {miCodigo}
      {puedoCorrer ? (
        <button
          type="button"
          className="saga-toque"
          style={botonPrincipal}
          onClick={() => parche({ enTramo: estado.tramo, tramoDesde: Date.now() })}
        >
          {tx.correr}
        </button>
      ) : (
        <>
          <p style={detalle}>{estado.tramo >= total - 1 && corredor !== user ? tx.codigoFinal : tx.esperaCodigo}</p>
          <Teclado valor={codigo} largo={4} borrar={tx.borrar} onCambio={setCodigo} />
          {mal ? <small style={{ ...detalle, color: 'var(--mg-bad)' }}>{tx.noEs}</small> : null}
          <button
            type="button"
            className="saga-toque"
            style={botonPrincipal}
            disabled={codigo.length < 4}
            onClick={usarCodigo}
          >
            {tx.probar}
          </button>
        </>
      )}
      {turnos}
      {ausentes}
      <button type="button" style={enlace} onClick={() => setRendido(true)}>
        {tx.rendirse}
      </button>
    </div>
  )
}
