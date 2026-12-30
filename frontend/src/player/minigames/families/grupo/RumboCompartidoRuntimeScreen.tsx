import { ObjetoDeJuego } from '../../core/ObjetoDeJuego'
import objeto from '../../objetos3d/catalejo.webp'
import { useEffect, useState } from 'react'
import { useI18n } from '../../../../i18n/useI18n'
import type { PlayerStage } from '../../../../types/player'
import { registrarEvidencia } from '../../../avance/evidencia'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import type { ResolvedMinigame } from '../../core/resolver'
import {
  evidenciaRumbo,
  evidenciaSinJugar,
  guardar,
  haLlegado,
  leer,
  nombreDelRumbo,
  rumboVacio,
  type ConfigRumbo,
  type EstadoRumbo,
} from './grupo'
import { Ausentes, Cabecera, botonDeInicio, botonPrincipal, caja, detalle, enlace, pantalla, premio, textoTiempoFijo, titulo } from './piezas'

/**
 * Rumbo compartido (6/12): el camino del nodo a un sitio escondido está partido en un tramo por jugador (rumbo y metros).
 * Cada móvil enseña SÓLO el suyo: hay que andar los tramos uno tras otro, en el orden del grupo, para llegar. Quien falta
 * se marca y su tramo aparece en todos los móviles. Al llegar (GPS dentro del radio) el móvil lo nota solo; sin red. El
 * servidor mira el GPS del avance contra el destino (backend/app/runtime/grupo.py, `revisar_rumbo`).
 */

const TEXTOS = {
  es: {
    grupo: 'Juego de grupo',
    sinRed: 'Funciona sin red',
    titulo: 'Rumbo compartido',
    reglas: [
      'Hay un sitio escondido cerca. El camino está partido: cada móvil tiene un tramo.',
      'Salid del nodo y andad los tramos en orden, uno detrás de otro: guía quien tiene cada tramo.',
      'Cuando estéis en el sitio, el móvil lo nota solo.',
    ],
    orden: 'El orden',
    tu: '(tú)',
    falta: '¿Alguien sin móvil o que se ha ido? Márcalo en todos los móviles: así veis todos su tramo.',
    soloAviso: 'Te has quedado sin grupo: sigue la ruta (este nodo no da estrellas así).',
    sinDestino: 'Este nodo no tiene sitio escondido todavía: sigue la ruta.',
    empezar: 'Empezar',
    seguirSolo: 'Seguir la ruta',
    tramoDe: (n: string) => `Tramo de ${n}`,
    tuTramo: 'Tu tramo',
    oculto: 'lo tiene su móvil',
    rumbo: (g: number, p: string) => `${g}° (${p})`,
    metros: (m: number) => `${m} m`,
    pista: 'Rumbo: 0° es el norte, 90° el este. Un paso normal son unos 0,75 m.',
    sinGps: 'Sin posición todavía: el móvil necesita el GPS para notar que habéis llegado.',
    buscando: 'Andad los tramos. Aún no estáis en el sitio.',
    rendirse: 'Seguir sin llegar (sin estrellas)',
    llegasteis: '¡Habéis llegado!',
    premio: (n: number) => `+${n} estrellas`,
    noLlegasteis: 'Seguís la ruta sin llegar al sitio.',
    seConfirma: 'Las estrellas se confirman cuando haya cobertura.',
    seguir: 'Seguir la ruta',
    enviando: 'Guardando…',
    reintentar: 'Reintentar',
    noSeAcepto: 'No se ha podido guardar. Vuelve a intentarlo.',
  },
  gl: {
    grupo: 'Xogo de grupo',
    sinRed: 'Funciona sen rede',
    titulo: 'Rumbo compartido',
    reglas: [
      'Hai un sitio agochado preto. O camiño está partido: cada móbil ten un tramo.',
      'Saíde do nodo e andade os tramos en orde, un detrás doutro: guía quen ten cada tramo.',
      'Cando esteades no sitio, o móbil nótao só.',
    ],
    orden: 'A orde',
    tu: '(ti)',
    falta: 'Alguén sen móbil ou que marchou? Márcao en todos os móbiles: así vedes todos o seu tramo.',
    soloAviso: 'Quedaches sen grupo: segue a ruta (este nodo non dá estrelas así).',
    sinDestino: 'Este nodo aínda non ten sitio agochado: segue a ruta.',
    empezar: 'Comezar',
    seguirSolo: 'Seguir a ruta',
    tramoDe: (n: string) => `Tramo de ${n}`,
    tuTramo: 'O teu tramo',
    oculto: 'téno o seu móbil',
    rumbo: (g: number, p: string) => `${g}° (${p})`,
    metros: (m: number) => `${m} m`,
    pista: 'Rumbo: 0° é o norte, 90° o leste. Un paso normal son uns 0,75 m.',
    sinGps: 'Aínda sen posición: o móbil precisa o GPS para notar que chegastes.',
    buscando: 'Andade os tramos. Aínda non estades no sitio.',
    rendirse: 'Seguir sen chegar (sen estrelas)',
    llegasteis: 'Chegastes!',
    premio: (n: number) => `+${n} estrelas`,
    noLlegasteis: 'Seguides a ruta sen chegar ao sitio.',
    seConfirma: 'As estrelas confírmanse cando haxa cobertura.',
    seguir: 'Seguir a ruta',
    enviando: 'Gardando…',
    reintentar: 'Tentar de novo',
    noSeAcepto: 'Non se puido gardar. Téntao de novo.',
  },
}

export interface RumboCompartidoRuntimeProps {
  resolved: ResolvedMinigame
  stage: PlayerStage
  user: string
  submitting: boolean
  onWin: (penaltyMs?: number, tecleoMs?: number) => Promise<void | boolean>
  onComezar?: () => void
  onCerrar?: () => void
  appPosition?: { lat: number; lon: number } | null
  appAccuracy?: number | null
}

export function RumboCompartidoRuntimeScreen({
  resolved,
  stage,
  user,
  submitting,
  onWin,
  onComezar,
  appPosition = null,
  appAccuracy = null,
}: RumboCompartidoRuntimeProps) {
  const { locale } = useI18n()
  const gl = locale === 'gl'
  const tx = gl ? TEXTOS.gl : TEXTOS.es
  const config = resolved.config as unknown as ConfigRumbo
  const nodo = String(stage.id ?? '')
  const [estado, setEstado] = useState<EstadoRumbo>(() => leer('rumbo', user, nodo, rumboVacio))
  const [envio, setEnvio] = useState<'sin_enviar' | 'enviando' | 'fallo'>('sin_enviar')

  // Se juega andando con el móvil en la mano o en el bolsillo: salir de la app no es trampa.
  useSinRetoEnPantalla(true)
  useEffect(() => guardar('rumbo', user, nodo, estado), [user, nodo, estado])

  const grupo = config.grupo || []
  const tramos = config.tramos || []
  const sinGrupo = config.solo || grupo.filter((m) => !estado.ausentes.includes(m.id)).length < 2
  const llega = estado.empezado && !estado.terminado && haLlegado(config, appPosition, appAccuracy)

  useEffect(() => {
    if (llega) setEstado((e) => ({ ...e, llego: true, terminado: true }))
  }, [llega])

  function parche(p: Partial<EstadoRumbo>) {
    setEstado((e) => ({ ...e, ...p }))
  }

  async function enviar(sinJugar = false) {
    if (envio === 'enviando') return
    registrarEvidencia(nodo, sinJugar ? evidenciaSinJugar(estado.ausentes) : evidenciaRumbo(estado, Date.now()))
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
  const cabecera = <Cabecera grupo={tx.grupo} sinRed={tx.sinRed} />
  const ausentes = (
    <Ausentes grupo={grupo} user={user} ausentes={estado.ausentes} texto={tx.falta} onCambio={(a) => parche({ ausentes: a })} />
  )

  if (!estado.empezado) {
    const nadaQueJugar = sinGrupo || config.sin_destino || !tramos.length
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
        <small style={detalle}>{textoTiempoFijo(gl, config.tiempo_fijo_s)}</small>
        {config.solo || config.sin_destino ? null : ausentes}
        {nadaQueJugar ? (
          <>
            <p style={detalle}>{config.sin_destino || !tramos.length ? tx.sinDestino : tx.soloAviso}</p>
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

  if (estado.terminado) {
    return (
      <div style={pantalla} data-grupo-paso="fin">
        {cabecera}
        <h3 style={titulo}>{estado.llego ? tx.llegasteis : tx.noLlegasteis}</h3>
        {estado.llego ? <b style={premio}>{tx.premio(config.premio_estrellas)}</b> : null}
        <div style={caja}>
          <small style={detalle}>{textoTiempoFijo(gl, config.tiempo_fijo_s)}</small>
          <small style={detalle}>{tx.seConfirma}</small>
        </div>
        {botonEnviar()}
      </div>
    )
  }

  return (
    <div style={pantalla} data-grupo-paso="andar">
      {cabecera}
      <h3 style={titulo}>{tx.titulo}</h3>
      <div style={{ display: 'grid', gap: 6 }}>
        {grupo.map((m, i) => {
          const tramo = tramos[i]
          const mio = m.id === user
          const visible = mio || estado.ausentes.includes(m.id)
          return (
            <div
              key={m.id}
              style={{ ...caja, gridTemplateColumns: '1fr auto', alignItems: 'center', opacity: visible ? 1 : 0.6 }}
            >
              <span>
                <b>{`${i + 1}. `}</b>
                {mio ? tx.tuTramo : tx.tramoDe(m.nombre)}
              </span>
              {visible && tramo ? (
                <b style={{ fontSize: mio ? 20 : 16 }}>
                  {tx.rumbo(tramo.rumbo, nombreDelRumbo(tramo.rumbo))} · {tx.metros(tramo.metros)}
                </b>
              ) : (
                <small style={detalle}>{tx.oculto}</small>
              )}
            </div>
          )
        })}
      </div>
      <small style={detalle}>{tx.pista}</small>
      <small style={detalle}>{appPosition ? tx.buscando : tx.sinGps}</small>
      {ausentes}
      <button type="button" style={enlace} onClick={() => parche({ terminado: true, llego: false })}>
        {tx.rendirse}
      </button>
    </div>
  )
}
