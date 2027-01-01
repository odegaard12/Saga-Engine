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
  Final,
  Inicio,
  Pantalla,
  SiAlgoFalla,
  Teclado,
  botonPrincipal,
  botonSecundario,
  caja,
  detalle,
  frase,
  titulo,
  type GrupoEnPantalla,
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
    titulo: 'Cadena de códigos',
    resumen: 'Carrera por turnos: tu código abre el turno del siguiente.',
    pasos: [
      'Quien corre gana un reto corto de Chispas en su móvil.',
      'Le sale un código de 4 cifras: se lo dice al siguiente, que lo teclea y corre.',
      'El código del último tramo lo tecleáis todos.',
    ],
    tramoDe: (k: number, n: number) => `Tramo ${k} de ${n}`,
    teToca: 'Te toca correr',
    correr: 'Correr mi tramo',
    corre: (n: string) => `Corre ${n}`,
    esperaCodigo: 'Cuando acabe te dirá su código. Tecléalo aquí.',
    codigoFinal: 'Teclead el código del último tramo para acabar.',
    yaHecho: '¿Alguien ya hizo este tramo? Teclea el código que dio.',
    probar: 'Usar el código',
    noEs: 'Ese código no es de ningún tramo. Pídelo otra vez.',
    borrar: 'Borrar',
    tuCodigo: (k: number) => `Tu código del tramo ${k}`,
    diselo: (n: string) => `Díselo a ${n}.`,
    diseloATodos: 'Es el código final: díselo a todos.',
    rendirseAviso: 'Si la cadena no está completa no da estrellas. Que los demás hagan lo mismo en su móvil.',
    fin: '¡Cadena completa!',
    finSin: 'Cadena sin terminar',
    premio: (n: number) => (n ? `+${n} ${n === 1 ? 'estrella' : 'estrellas'}` : ''),
  },
  gl: {
    titulo: 'Cadea de códigos',
    resumen: 'Carreira por quendas: o teu código abre a quenda do seguinte.',
    pasos: [
      'Quen corre gaña un reto curto de Chispas no seu móbil.',
      'Sáelle un código de 4 cifras: dillo ao seguinte, que o teclea e corre.',
      'O código do último tramo tecleádelo todos.',
    ],
    tramoDe: (k: number, n: number) => `Tramo ${k} de ${n}`,
    teToca: 'Tócache correr',
    correr: 'Correr o meu tramo',
    corre: (n: string) => `Corre ${n}`,
    esperaCodigo: 'Cando remate dirache o seu código. Tecléao aquí.',
    codigoFinal: 'Tecleade o código do último tramo para rematar.',
    yaHecho: 'Alguén xa fixo este tramo? Teclea o código que deu.',
    probar: 'Usar o código',
    noEs: 'Ese código non é de ningún tramo. Pídeo outra vez.',
    borrar: 'Borrar',
    tuCodigo: (k: number) => `O teu código do tramo ${k}`,
    diselo: (n: string) => `Dillo a ${n}.`,
    diseloATodos: 'É o código final: dillo a todos.',
    rendirseAviso: 'Se a cadea non está completa non dá estrelas. Que os demais fagan o mesmo no seu móbil.',
    fin: 'Cadea completa!',
    finSin: 'Cadea sen rematar',
    premio: (n: number) => (n ? `+${n} ${n === 1 ? 'estrela' : 'estrelas'}` : ''),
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
  const tx = locale === 'gl' ? TEXTOS.gl : TEXTOS.es
  const config = resolved.config as unknown as ConfigRelevo
  const nodo = String(stage.id ?? '')
  const [estado, setEstado] = useState<EstadoRelevo>(() => leer('relevo', user, nodo, relevoVacio))
  const [codigo, setCodigo] = useState('')
  const [mal, setMal] = useState(false)
  const [rendido, setRendido] = useState(false)

  // Sólo el tramo (las Chispas) es reto: esperando el código o tecleándolo, salir de la app no cuenta.
  useSinRetoEnPantalla(estado.enTramo < 0)
  useEffect(() => guardar('relevo', user, nodo, estado), [user, nodo, estado])

  const reto = useMemo(
    () => resolveMinigame({ type: 'circuit_matrix', config: config.reto_config || { game_id: 'spark_radar' } }),
    [config.reto_config]
  )
  const miembros = config.grupo || []
  const total = config.tramos || 4
  const nombre = (id: string | null) => miembros.find((m) => m.id === id)?.nombre ?? '?'
  const corredor = corredorDe(miembros, estado.tramo, estado.ausentes)
  const ultimo = estado.corridos[estado.corridos.length - 1]

  function parche(p: Partial<EstadoRelevo>) {
    setEstado((e) => ({ ...e, ...p }))
  }

  const grupo: GrupoEnPantalla = {
    equipo: config.equipo,
    miembros,
    user,
    ausentes: estado.ausentes,
    onAusentes: (ausentes) => parche({ ausentes }),
  }

  function ganarTramo() {
    const t = estado.enTramo
    const corridos: [number, number][] = [...estado.corridos.filter((c) => c[0] !== t), [t, Date.now() - estado.tramoDesde]]
    parche({ corridos, enTramo: -1, tramo: Math.max(estado.tramo, t + 1), fin: t >= total - 1 })
  }

  function usarCodigo() {
    const cifras = codigo.split('').map(Number)
    const t = tramoDelCodigo(config, cifras)
    setCodigo('')
    setMal(t < 0)
    if (t < 0) return
    const tecleados: [number, string][] = [...estado.tecleados.filter((k) => k[0] !== t), [t, cifras.join('')]]
    parche({ tecleados, tramo: Math.max(estado.tramo, t + 1), fin: estado.fin || t >= total - 1 })
  }

  const enviar = (sinJugar = false) => {
    registrarEvidencia(nodo, sinJugar ? evidenciaSinJugar(estado.ausentes) : evidenciaRelevo(estado, Date.now()))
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

  const tramo = tx.tramoDe(Math.min(estado.tramo, total - 1) + 1, total)

  if (estado.enTramo >= 0 && reto) {
    return (
      <Pantalla paso="tramo" ronda={tx.tramoDe(estado.enTramo + 1, total)}>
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
      </Pantalla>
    )
  }

  const miCodigo = ultimo ? (
    <div style={{ ...caja, justifyItems: 'center', gap: 4 }} data-relevo-codigo={ultimo[0]}>
      <span style={detalle}>{tx.tuCodigo(ultimo[0] + 1)}</span>
      <b style={{ fontSize: 46, lineHeight: 1.1, letterSpacing: 10 }}>{codigoDeTramo(config.clave, ultimo[0]).join('')}</b>
      <b style={{ fontSize: 17 }}>
        {ultimo[0] >= total - 1 ? tx.diseloATodos : tx.diselo(nombre(corredorDe(miembros, ultimo[0] + 1, estado.ausentes)))}
      </b>
    </div>
  ) : null

  if (estado.fin || rendido) {
    return (
      <Final
        nombre={estado.fin ? tx.fin : tx.finSin}
        objeto={objeto}
        estrellas={estado.fin ? tx.premio(config.premio_estrellas) : ''}
        tiempo={config.tiempo_fijo_s}
        submitting={submitting}
        onEnviar={() => enviar()}
      >
        {estado.fin ? miCodigo : null}
      </Final>
    )
  }

  const puedoCorrer =
    corredor === user &&
    (estado.tramo === 0 ||
      estado.tecleados.some((k) => k[0] === estado.tramo - 1) ||
      estado.corridos.some((c) => c[0] === estado.tramo - 1))

  return (
    <Pantalla paso="relevo" ronda={tramo}>
      <h3 style={titulo}>{puedoCorrer ? tx.teToca : tx.corre(nombre(corredor))}</h3>
      {puedoCorrer && ultimo?.[0] !== estado.tramo - 1 ? null : miCodigo}
      {puedoCorrer ? (
        <button
          type="button"
          className="saga-toque"
          style={botonPrincipal}
          onClick={() => parche({ enTramo: estado.tramo, tramoDesde: Date.now() })}
        >
          {tx.correr}
        </button>
      ) : null}
      {/* 01/01: si falta alguien, puede que se fuera tras correr y dar su código: al rehacer los turnos, a quien ahora le
          «toca» ese tramo no le salía dónde teclearlo y la cadena se quedaba partida. */}
      {!puedoCorrer || estado.ausentes.length ? (
        <>
          <p style={frase}>
            {puedoCorrer ? tx.yaHecho : estado.tramo >= total - 1 ? tx.codigoFinal : tx.esperaCodigo}
          </p>
          <Teclado valor={codigo} largo={4} borrar={tx.borrar} onCambio={setCodigo}>
            <button
              type="button"
              className="saga-toque"
              style={{ ...(puedoCorrer ? botonSecundario : botonPrincipal), opacity: codigo.length < 4 ? 0.45 : 1 }}
              disabled={codigo.length < 4}
              onClick={usarCodigo}
            >
              {tx.probar}
            </button>
          </Teclado>
          {mal ? <p style={{ ...detalle, color: 'var(--mg-bad)', fontWeight: 800 }}>{tx.noEs}</p> : null}
        </>
      ) : null}
      <SiAlgoFalla grupo={grupo} aviso={tx.rendirseAviso} onTerminar={() => setRendido(true)} />
    </Pantalla>
  )
}
