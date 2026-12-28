import { useEffect, useState } from 'react'
import {
  descargarExportacionPartida,
  fetchResumenExportacion,
  type ResumenExportacion,
} from '../lib/adminApi'
import { describeAdminError } from '../lib/adminErrors'
import { Fila, Grupo } from './Fila'

/**
 * «Exportar partida»: un ZIP con todo lo que hace falta para revisar una
 * partida en casa (clasificación con su desglose, nodos por jugador, eventos,
 * sospechas, errores, cambios del admin y un INFORME.md con un primer análisis).
 *
 * Lleva nombres y posiciones de personas: sólo lo baja el admin, el servidor lo
 * manda con `Cache-Control: no-store` y con «Anonimizar» sale con J01, J02…,
 * posiciones redondeadas y sin fotos.
 */
export default function ExportarPartidaPanel() {
  const [resumen, setResumen] = useState<ResumenExportacion | null>(null)
  const [cargando, setCargando] = useState(true)
  const [errorResumen, setErrorResumen] = useState<string | null>(null)
  const [anonimizar, setAnonimizar] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [errorExportar, setErrorExportar] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)

  async function cargar() {
    setCargando(true)
    setErrorResumen(null)
    try {
      setResumen(await fetchResumenExportacion())
    } catch (err) {
      setErrorResumen(describeAdminError(err, 'cargar'))
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => {
    void cargar()
  }, [])

  async function exportar() {
    if (exportando) return
    setExportando(true)
    setErrorExportar(null)
    setHecho(null)
    try {
      const { blob, nombre } = await descargarExportacionPartida({ anonimizar })
      const url = URL.createObjectURL(blob)
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = nombre
      document.body.appendChild(enlace)
      enlace.click()
      document.body.removeChild(enlace)
      window.setTimeout(() => URL.revokeObjectURL(url), 4000)
      setHecho(`Descargado ${nombre} (${Math.max(1, Math.round(blob.size / 1024))} KB).`)
    } catch (err) {
      setErrorExportar(describeAdminError(err, 'cargar'))
    } finally {
      setExportando(false)
    }
  }

  const origen = typeof window !== 'undefined' ? window.location.origin : 'http://SERVIDOR:PUERTO'

  return (
    <div className="fl-panel">
      <Fila titulo="Qué lleva" nota="Un ZIP para revisar la partida en casa">
        <p>
          La clasificación y su desglose, los tiempos por nodo (declarado, observado y aplicado), todos los eventos, las
          sospechas, los errores del servidor y de los móviles, los cambios hechos desde este panel y un <b>INFORME.md</b> con un
          primer análisis: podio, empates, tiempos que no cuadran, nodos donde más se atascó la gente y quién jugó mucho rato sin
          cobertura.
        </p>
      </Fila>
      <Fila
        titulo="Anonimizar"
        nota="J01, J02…, posiciones redondeadas (~1 km) y sin fotos"
        accion={
          <input
            type="checkbox"
            aria-label="Anonimizar"
            checked={anonimizar}
            onChange={(evento) => setAnonimizar(evento.target.checked)}
          />
        }
      />

      <Grupo>Registrado hasta ahora</Grupo>
      {cargando ? (
        <p className="fl-suelta" role="status">
          Contando lo que hay registrado…
        </p>
      ) : errorResumen ? (
        <div className="fl-suelta" role="alert">
          <p data-tono="error">{errorResumen}</p>
          <button type="button" className="fl-accion verde" onClick={() => void cargar()}>
            Reintentar
          </button>
        </div>
      ) : resumen ? (
        <>
          {!resumen.registro_activo ? (
            <p className="fl-suelta" data-tono="aviso" role="note">
              El Registro de partida está apagado (la misión no tiene fecha de inicio o aún no ha llegado). La exportación sale
              igual, pero sin la línea de tiempo de lo que se juegue ahora.
            </p>
          ) : null}
          <Fila titulo="Jugadores" valor={resumen.jugadores} />
          <Fila titulo="Nodos" valor={resumen.nodos} />
          <Fila titulo="Filas del registro" valor={resumen.filas_registro} />
          <Fila titulo="Sospechas" valor={resumen.sospechas} tono={resumen.sospechas ? 'aviso' : undefined} />
          <Fila titulo="Errores" valor={resumen.errores} tono={resumen.errores ? 'aviso' : undefined} />
          <Fila titulo="Cambios del panel" valor={resumen.auditoria} />
        </>
      ) : null}

      <Fila titulo="Descargarlo por línea de comandos">
        <p>Con la contraseña del panel en una variable (nunca escrita en el comando):</p>
        <pre className="fl-orden-de-consola">
          {`read -rs SAGA_ADMIN_PASS && export SAGA_ADMIN_PASS
curl -s -c /tmp/saga.cookies -H 'Content-Type: application/json' \\
  -d "{\\"password\\":\\"$SAGA_ADMIN_PASS\\"}" ${origen}/api/admin/login
curl -s -b /tmp/saga.cookies -o partida.zip \\
  "${origen}/api/admin/partida/exportar?anonimizar=0"
rm /tmp/saga.cookies`}
        </pre>
      </Fila>

      <p className="fl-suelta fl-nota">
        El ZIP lleva nombres y posiciones de personas. Guárdalo sólo donde haga falta y bórralo al acabar. Borrar los datos
        personales (en Altas y equipos) también borra estos registros.
      </p>

      <div className="fl-pie">
        {errorExportar ? (
          <p data-tono="error" role="alert">
            {errorExportar}
          </p>
        ) : hecho ? (
          <p data-tono="bien" role="status">
            {hecho}
          </p>
        ) : null}
        <button type="button" className="fl-guardar" onClick={() => void exportar()} disabled={exportando}>
          {exportando ? 'Preparando el ZIP…' : 'Exportar partida'}
        </button>
      </div>
    </div>
  )
}
