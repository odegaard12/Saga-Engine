import { useState } from 'react'
import { cleanupSimulationBench, runLongSessionPauseBench, runSimulationBench } from '../lib/adminApi'
import { Fila, Grupo } from './Fila'

interface InformeJugador {
  nombre: string
  dispositivo: string
  duracion_ms: number
  nivel_final: number
  nodos_esperados: number
  errores: string[]
  peticiones: Array<{ tipo: string; estado: number | string; ms: number }>
  nodos_en_corte: number[]
}

interface Informe {
  device: string
  network: string
  player_count: number
  stage_count: number
  duration_ms: number
  total_requests: number
  latency_p50_ms: number
  latency_p95_ms: number
  players: InformeJugador[]
  players_with_errors: number
}

type Estado = 'idle' | 'running' | 'done' | 'blocked' | 'error'

interface InformePartidaLarga {
  nombre: string
  device: string
  stage_count: number
  punto_de_pausa: number
  nivel_tras_pausa: number
  nivel_final: number
  errores: string[]
}

/**
 * El banco de pruebas, enganchado al panel.
 *
 * Lanza jugadores simulados (SIM_XX) por la misión REAL -no una de mentira-,
 * cada uno con su perfil de dispositivo y de red, y enseña el informe: qué
 * tardó, qué falló, si el nivel final cuadra. Ver
 * backend/app/runtime/simulation_bench.py para el cómo.
 *
 * Se niega a correr si hay jugadores de VERDAD con la ruta empezada -salvo
 * que se marque "forzar"-, y deja un botón para borrar el rastro (SIM_XX)
 * al terminar.
 */
export default function SimulationBenchPanel() {
  const [playerCount, setPlayerCount] = useState(3)
  const [device, setDevice] = useState('mixed')
  const [network, setNetwork] = useState('mala')
  const [estado, setEstado] = useState<Estado>('idle')
  const [informe, setInforme] = useState<Informe | null>(null)
  const [aviso, setAviso] = useState<string>('')
  const [jugadoresEnMarcha, setJugadoresEnMarcha] = useState<string[]>([])
  const [limpiando, setLimpiando] = useState(false)
  const [limpiado, setLimpiado] = useState<string[] | null>(null)

  const [estadoLarga, setEstadoLarga] = useState<Estado>('idle')
  const [informeLarga, setInformeLarga] = useState<InformePartidaLarga | null>(null)
  const [avisoLarga, setAvisoLarga] = useState<string>('')
  const [jugadoresEnMarchaLarga, setJugadoresEnMarchaLarga] = useState<string[]>([])

  async function ejecutarPartidaLarga(forzar: boolean) {
    setEstadoLarga('running')
    setAvisoLarga('')

    const { httpStatus, data } = await runLongSessionPauseBench({
      device,
      pause_at: 0.5,
      force: forzar,
    })

    if (httpStatus === 409) {
      setEstadoLarga('blocked')
      setJugadoresEnMarchaLarga(data?.players_in_progress || [])
      return
    }

    if (httpStatus !== 200 || data?.status !== 'ok') {
      setEstadoLarga('error')
      setAvisoLarga(data?.detail || `HTTP ${httpStatus}`)
      return
    }

    setInformeLarga(data.report)
    setEstadoLarga('done')
  }

  // playerCount/network/forzar como parámetros, no solo leídos del estado:
  // el botón de "Prueba grande" pone los dos con setState y lanza en el
  // mismo gesto -si ejecutar() leyera el estado directamente, vería los
  // valores de ANTES del clic, el mismo fallo de cierre obsoleto que ya
  // costó el audio_challenge que no oía el micrófono (ver 4.9.60).
  async function ejecutar(forzar: boolean, jugadoresOverride?: number, coberturaOverride?: string) {
    setEstado('running')
    setAviso('')
    setLimpiado(null)

    const { httpStatus, data } = await runSimulationBench({
      player_count: jugadoresOverride ?? playerCount,
      device,
      network: coberturaOverride ?? network,
      force: forzar,
    })

    if (httpStatus === 409) {
      setEstado('blocked')
      setJugadoresEnMarcha(data?.players_in_progress || [])
      return
    }

    if (httpStatus !== 200 || data?.status !== 'ok') {
      setEstado('error')
      setAviso(data?.detail || `HTTP ${httpStatus}`)
      return
    }

    setInforme(data.report)
    setEstado('done')
  }

  async function limpiar() {
    setLimpiando(true)
    const { httpStatus, data } = await cleanupSimulationBench()
    setLimpiando(false)
    if (httpStatus === 200) {
      setLimpiado(data?.cleaned || [])
    }
  }

  return (
    <div className="fl-panel">
      <p className="fl-suelta">
        Recorre la misión real con jugadores de mentira (SIM_…), cada uno con su móvil y su cobertura, para ver cómo aguanta antes
        de que salga gente de verdad.
      </p>
      <div className="fl-campos">
        <label>
          Jugadores (1-20)
          <input
            type="number"
            min={1}
            max={20}
            value={playerCount}
            onChange={(event) => setPlayerCount(Math.max(1, Math.min(20, Number(event.target.value) || 1)))}
          />
        </label>
        <label>
          Dispositivo
          <select value={device} onChange={(event) => setDevice(event.target.value)}>
            <option value="mixed">Mezclado (iPhone + Android)</option>
            <option value="iphone">iPhone</option>
            <option value="android">Android</option>
          </select>
        </label>
        <label className="fl-ancho">
          Cobertura
          {/* Agrupado por qué variable se está probando, no por orden de
              creación -antes eran 8 opciones seguidas sin ningún criterio
              visual, y encontrar "el perfil GPS" entre "cliente viejo" y
              "corte a mitad de ruta" costaba más de lo que debería-. */}
          <select value={network} onChange={(event) => setNetwork(event.target.value)}>
            <optgroup label="Con cobertura de sobra">
              <option value="buena">Buena</option>
              <option value="mala">Mala (lenta, algún eco)</option>
              <option value="inestable">Inestable (lenta y con ecos)</option>
            </optgroup>
            <optgroup label="Cortes de cobertura">
              <option value="corte">Corte a mitad de ruta (vaguada, tramo sin señal)</option>
              <option value="a_saltos">A saltos (entra y sale de cobertura toda la ruta)</option>
              <option value="sin_cobertura">Sin cobertura (todo por la cola offline)</option>
            </optgroup>
            <optgroup label="GPS, no la red">
              <option value="gps_degradado">GPS malo, cobertura buena (sin fix / desviado, aislado)</option>
            </optgroup>
            <optgroup label="Casos especiales">
              <option value="cliente_antiguo">Móvil viejo (no manda level_before)</option>
              <option value="ruta_larga_caotica">Ruta larga y caótica (todas las variables a la vez)</option>
            </optgroup>
          </select>
        </label>
      </div>

      {estado === 'blocked' ? (
        <div className="fl-suelta" role="alert">
          <p data-tono="aviso">
            Hay jugadores de verdad con la ruta empezada: {jugadoresEnMarcha.join(', ')}. Lanzar el banco ahora metería jugadores de
            mentira en medio de la partida real.
          </p>
          <button type="button" className="fl-accion peligro" onClick={() => ejecutar(true)}>
            Lanzar de todos modos
          </button>
        </div>
      ) : null}

      <Grupo>Pruebas hechas</Grupo>
      {/* Éstas ya traen sus propios parámetros: pulsar aquí cambia lo elegido arriba, no lo respeta. */}
      <Fila
        titulo="Un día de verdad"
        nota="15 jugadores, cobertura a saltos"
        accion={
          <button
            type="button"
            className="fl-accion verde"
            disabled={estado === 'running'}
            onClick={() => {
              setPlayerCount(15)
              setNetwork('a_saltos')
              void ejecutar(false, 15, 'a_saltos')
            }}
          >
            Lanzar
          </button>
        }
      />
      <Fila
        titulo="GPS malo"
        nota="5 jugadores con buena cobertura: dice si el fallo es del GPS o de la red"
        accion={
          <button
            type="button"
            className="fl-accion verde"
            disabled={estado === 'running'}
            onClick={() => {
              setPlayerCount(5)
              setNetwork('gps_degradado')
              void ejecutar(false, 5, 'gps_degradado')
            }}
          >
            Lanzar
          </button>
        }
      />
      <Fila
        titulo="Pausa y retomar"
        nota="Uno llega a la mitad, se queda sin batería y vuelve con otra sesión"
        accion={
          <button type="button" className="fl-accion verde" disabled={estadoLarga === 'running'} onClick={() => ejecutarPartidaLarga(false)}>
            {estadoLarga === 'running' ? 'Corriendo…' : 'Lanzar'}
          </button>
        }
      />
      {estadoLarga === 'blocked' ? (
        <div className="fl-suelta" role="alert">
          <p data-tono="aviso">Hay jugadores de verdad con la ruta empezada: {jugadoresEnMarchaLarga.join(', ')}.</p>
          <button type="button" className="fl-accion peligro" onClick={() => ejecutarPartidaLarga(true)}>
            Lanzar de todos modos
          </button>
        </div>
      ) : null}
      {estadoLarga === 'error' ? (
        <p className="fl-suelta" data-tono="error" role="alert">
          {avisoLarga}
        </p>
      ) : null}
      {informeLarga ? (
        <Fila
          titulo={informeLarga.errores.length ? 'La pausa ha fallado' : 'Se guardó bien'}
          nota={`Pausa en el nodo ${informeLarga.punto_de_pausa}, retomó en el ${informeLarga.nivel_tras_pausa} y acabó en el ${informeLarga.nivel_final} de ${informeLarga.stage_count}`}
          valor={informeLarga.errores.length ? informeLarga.errores.join(' · ') : undefined}
          tono="error"
        />
      ) : null}

      {informe ? (
        <>
          <Grupo dato={`${informe.stage_count} nodos · ${informe.device} · ${informe.network} · ${(informe.duration_ms / 1000).toFixed(1)} s`}>
            Informe
          </Grupo>
          <Fila
            titulo="Jugadores con errores"
            valor={`${informe.players_with_errors} de ${informe.player_count}`}
            tono={informe.players_with_errors ? 'error' : 'bien'}
          />
          <Fila titulo="Peticiones" valor={informe.total_requests} />
          <Fila
            titulo="Lo que tarda el servidor"
            nota="La mitad de las veces, y en el peor 5 %"
            valor={`${informe.latency_p50_ms.toFixed(0)} ms · ${informe.latency_p95_ms.toFixed(0)} ms`}
          />
          {informe.players.map((jugador) => (
            <Fila
              key={jugador.nombre}
              titulo={jugador.nombre}
              nota={[
                `Nivel ${jugador.nivel_final} de ${jugador.nodos_esperados}`,
                `${(jugador.duracion_ms / 1000).toFixed(1)} s`,
                `${jugador.peticiones.length} peticiones`,
                jugador.nodos_en_corte?.length ? `sin cobertura en ${jugador.nodos_en_corte.map((n) => n + 1).join(', ')}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
              valor={jugador.errores.length ? jugador.errores.join(' · ') : 'Sin errores'}
              tono={jugador.errores.length ? 'error' : undefined}
            />
          ))}
        </>
      ) : null}

      <div className="fl-pie">
        {estado === 'error' ? (
          <p data-tono="error" role="alert">
            {aviso}
          </p>
        ) : limpiado !== null ? (
          <p role="status">{limpiado.length === 0 ? 'No había nada que limpiar.' : `Limpiado: ${limpiado.join(', ')}`}</p>
        ) : null}
        <button type="button" className="fl-accion" disabled={limpiando} onClick={limpiar}>
          {limpiando ? 'Limpiando…' : 'Borrar los jugadores de mentira'}
        </button>
        <button type="button" className="fl-guardar" disabled={estado === 'running'} onClick={() => ejecutar(false)}>
          {estado === 'running' ? 'Corriendo…' : 'Lanzar'}
        </button>
      </div>
    </div>
  )
}
