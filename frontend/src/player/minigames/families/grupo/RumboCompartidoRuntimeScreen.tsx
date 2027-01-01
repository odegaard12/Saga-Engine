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
import { Final, Inicio, Pantalla, SiAlgoFalla, caja, detalle, frase, titulo, type GrupoEnPantalla } from './piezas'

/**
 * Rumbo compartido (6/12): el camino del nodo a un sitio escondido está partido en un tramo por jugador (rumbo y metros).
 * Cada móvil enseña SÓLO el suyo: hay que andar los tramos uno tras otro, en el orden del grupo, para llegar. Quien falta
 * se marca y su tramo aparece en todos los móviles. Al llegar (GPS dentro del radio) el móvil lo nota solo; sin red. El
 * servidor mira el GPS del avance contra el destino (backend/app/runtime/grupo.py, `revisar_rumbo`).
 */

const TEXTOS = {
  es: {
    titulo: 'Rumbo compartido',
    resumen: 'Hay un sitio escondido cerca y cada móvil guarda un tramo del camino.',
    pasos: [
      'Salid del nodo y andad los tramos en orden.',
      'En cada tramo guía quien lo tiene en su móvil.',
      'Al llegar al sitio, el móvil lo nota solo.',
    ],
    sinDestino: 'Este nodo no tiene sitio escondido todavía: sigue la ruta.',
    andad: 'Andad los tramos',
    tramoDe: (n: string) => `Tramo de ${n}`,
    tuTramo: 'Tu tramo',
    oculto: 'en su móvil',
    rumbo: (g: number, p: string) => `${g}° ${p}`,
    metros: (m: number) => `${m} m`,
    pista: '0° es el norte y 90° el este. Un paso normal son unos 0,75 m.',
    sinGps: 'Sin posición todavía: el móvil necesita el GPS para notar que habéis llegado.',
    buscando: 'Aún no estáis en el sitio.',
    rendirseAviso: 'Si no llegáis al sitio, este nodo no da estrellas.',
    llegasteis: '¡Habéis llegado!',
    noLlegasteis: 'Sitio sin encontrar',
    premio: (n: number) => (n ? `+${n} ${n === 1 ? 'estrella' : 'estrellas'}` : ''),
  },
  gl: {
    titulo: 'Rumbo compartido',
    resumen: 'Hai un sitio agochado preto e cada móbil garda un tramo do camiño.',
    pasos: [
      'Saíde do nodo e andade os tramos en orde.',
      'En cada tramo guía quen o ten no seu móbil.',
      'Ao chegar ao sitio, o móbil nótao só.',
    ],
    sinDestino: 'Este nodo aínda non ten sitio agochado: segue a ruta.',
    andad: 'Andade os tramos',
    tramoDe: (n: string) => `Tramo de ${n}`,
    tuTramo: 'O teu tramo',
    oculto: 'no seu móbil',
    rumbo: (g: number, p: string) => `${g}° ${p}`,
    metros: (m: number) => `${m} m`,
    pista: '0° é o norte e 90° o leste. Un paso normal son uns 0,75 m.',
    sinGps: 'Aínda sen posición: o móbil precisa o GPS para notar que chegastes.',
    buscando: 'Aínda non estades no sitio.',
    rendirseAviso: 'Se non chegades ao sitio, este nodo non dá estrelas.',
    llegasteis: 'Chegastes!',
    noLlegasteis: 'Sitio sen atopar',
    premio: (n: number) => (n ? `+${n} ${n === 1 ? 'estrela' : 'estrelas'}` : ''),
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
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  const config = resolved.config as unknown as ConfigRumbo
  const nodo = String(stage.id ?? '')
  const [estado, setEstado] = useState<EstadoRumbo>(() => leer('rumbo', user, nodo, rumboVacio))

  // Se juega andando con el móvil en la mano o en el bolsillo: salir de la app no es trampa.
  useSinRetoEnPantalla(true)
  useEffect(() => guardar('rumbo', user, nodo, estado), [user, nodo, estado])

  const miembros = config.grupo || []
  const tramos = config.tramos || []
  const llega = estado.empezado && !estado.terminado && haLlegado(config, appPosition, appAccuracy)

  useEffect(() => {
    if (llega) setEstado((e) => ({ ...e, llego: true, terminado: true }))
  }, [llega])

  function parche(p: Partial<EstadoRumbo>) {
    setEstado((e) => ({ ...e, ...p }))
  }

  const grupo: GrupoEnPantalla = {
    equipo: config.equipo,
    miembros,
    user,
    ausentes: estado.ausentes,
    onAusentes: (ausentes) => parche({ ausentes }),
  }

  const enviar = (sinJugar = false) => {
    registrarEvidencia(nodo, sinJugar ? evidenciaSinJugar(estado.ausentes) : evidenciaRumbo(estado, Date.now()))
    return onWin(0, undefined)
  }

  if (!estado.empezado) {
    return (
      <Inicio
        objeto={objeto}
        nombre={tx.titulo}
        resumen={tx.resumen}
        pasos={tx.pasos}
        grupo={grupo}
        solo={config.solo}
        sinDestino={config.sin_destino || !tramos.length ? tx.sinDestino : undefined}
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

  if (estado.terminado) {
    return (
      <Final
        nombre={estado.llego ? tx.llegasteis : tx.noLlegasteis}
        objeto={objeto}
        estrellas={estado.llego ? tx.premio(config.premio_estrellas) : ''}
        tiempo={config.tiempo_fijo_s}
        submitting={submitting}
        onEnviar={() => enviar()}
      />
    )
  }

  return (
    <Pantalla paso="andar">
      <h3 style={titulo}>{tx.andad}</h3>
      <div style={{ display: 'grid', gap: 6 }}>
        {miembros.map((m, i) => {
          const tramo = tramos[i]
          const mio = m.id === user
          // El tramo de quien falta sale en todos los móviles: nadie más lo tiene.
          const visible = mio || estado.ausentes.includes(m.id)
          return (
            <div key={m.id} style={{ ...caja, gridTemplateColumns: '1fr auto', alignItems: 'center' }}>
              <span style={{ fontSize: 16, color: visible ? 'var(--mg-text)' : 'var(--mg-text-2)' }}>
                <b>{i + 1}. </b>
                {mio ? <b>{tx.tuTramo}</b> : tx.tramoDe(m.nombre)}
              </span>
              {visible && tramo ? (
                <b style={{ fontSize: mio ? 22 : 17 }}>
                  {tx.rumbo(tramo.rumbo, nombreDelRumbo(tramo.rumbo))} · {tx.metros(tramo.metros)}
                </b>
              ) : (
                <small style={detalle}>{tx.oculto}</small>
              )}
            </div>
          )
        })}
      </div>
      <p style={detalle}>{tx.pista}</p>
      <p style={frase}>{appPosition ? tx.buscando : tx.sinGps}</p>
      <SiAlgoFalla grupo={grupo} aviso={tx.rendirseAviso} onTerminar={() => parche({ terminado: true, llego: false })} />
    </Pantalla>
  )
}
