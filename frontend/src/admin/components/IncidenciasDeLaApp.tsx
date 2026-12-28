import { useEffect, useState } from 'react'
import { devolverTiempo, fetchIncidencias, type IncidenciasDeJugador } from '../lib/adminApi'
import { describeAdminError } from '../lib/adminErrors'
import { Fila, Grupo } from './Fila'

/**
 * Lo que la caja negra de cada móvil dice que falló (la app se cerró sola con un nodo abierto, el servidor falló al
 * avanzar) y el tiempo que se sugiere devolver por ello; más las sospechas que sólo se ven desde el móvil (la hora
 * cambiada a mano). Devolver lo decide el organizador: un botón, y se puede corregir o quitar (0).
 */

function minSeg(ms: number): string {
  const s = Math.round((ms || 0) / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const TIPOS_QUE_SE_CUENTAN: [clave: string, uno: string, varios: string][] = [
  ['error', 'error', 'errores'],
  ['reto_fallo', 'fallo en un reto', 'fallos en retos'],
  ['sin_red', 'corte de red', 'cortes de red'],
  ['gps_error', 'caída del GPS', 'caídas del GPS'],
  ['avance_rechazado', 'avance rechazado', 'avances rechazados'],
  ['qr_fallo', 'fallo de cámara/QR', 'fallos de cámara/QR'],
  ['oculta', 'salida de la app', 'salidas de la app'],
]

/** `de`: sólo los de ese jugador, sin su nombre ni los rótulos (dentro de su ficha). */
export default function IncidenciasDeLaApp({ de }: { de?: string }) {
  const [jugadores, setJugadores] = useState<IncidenciasDeJugador[]>([])
  const [aviso, setAviso] = useState('')
  const [cargado, setCargado] = useState(false)
  const [ocupado, setOcupado] = useState('')

  async function cargar() {
    try {
      const r = await fetchIncidencias()
      setJugadores(r.jugadores || [])
      setAviso('')
    } catch (error) {
      setAviso(describeAdminError(error, 'cargar'))
    }
    setCargado(true)
  }

  useEffect(() => {
    void cargar()
  }, [])

  async function devolver(j: IncidenciasDeJugador, ms: number) {
    const texto = ms
      ? `¿Devolver ${minSeg(ms)} a ${j.display_name}? Su tiempo total baja eso.`
      : `¿Quitar el tiempo devuelto a ${j.display_name}?`
    if (!window.confirm(texto)) return
    setOcupado(j.user)
    try {
      await devolverTiempo(j.user, ms)
      await cargar()
    } catch (error) {
      window.alert(`No se pudo: ${describeAdminError(error, 'guardar')}`)
    } finally {
      setOcupado('')
    }
  }

  const conAlgo = jugadores.filter(
    (j) => j.incidencias.length || j.sospechas.length || j.devuelto_ms
  )

  const resumenDe = (j: IncidenciasDeJugador) =>
    TIPOS_QUE_SE_CUENTAN.filter(([k]) => j.cuentas[k])
      .map(([k, uno, varios]) => `${j.cuentas[k]} ${j.cuentas[k] === 1 ? uno : varios}`)
      .join(' · ') || 'Sin incidencias'
  const porDevolver = (j: IncidenciasDeJugador) => j.devolver_ms !== j.devuelto_ms && j.devolver_ms > 0

  const detalle = (j: IncidenciasDeJugador) => (
    <>
      {j.incidencias.map((i, n) => (
        <p key={`i${n}`}>
          {i.texto}
          {i.nodo ? ` (nodo ${i.nodo})` : ''}: <strong>{minSeg(i.ms)}</strong>
        </p>
      ))}
      {j.sospechas.map((s, n) => (
        <p key={`s${n}`} data-tono="error">
          {s.texto}
          {s.salto_ms ? ` (salto de ${minSeg(Math.abs(s.salto_ms))})` : ''}
        </p>
      ))}
      {j.devolver_ms || j.devuelto_ms ? (
        <div className="fl-acciones">
          {porDevolver(j) ? (
            <button type="button" className="fl-accion verde" disabled={ocupado === j.user} onClick={() => void devolver(j, j.devolver_ms)}>
              Devolver {minSeg(j.devolver_ms)}
            </button>
          ) : null}
          {j.devuelto_ms ? (
            <button type="button" className="fl-accion peligro" disabled={ocupado === j.user} onClick={() => void devolver(j, 0)}>
              Quitar los {minSeg(j.devuelto_ms)} devueltos
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  )

  if (de) {
    const suyo = jugadores.find((j) => j.user === de)
    if (!suyo)
      return (
        <p className="fl-nota" role={aviso ? 'alert' : 'status'}>
          {aviso || (cargado ? 'Su móvil aún no ha mandado nada.' : 'Cargando…')}
        </p>
      )
    return (
      <>
        {aviso ? <p role="alert">{aviso}</p> : null}
        <p className="fl-nota">{resumenDe(suyo)}</p>
        {detalle(suyo)}
      </>
    )
  }

  return (
    <section aria-label="Fallos de la app y tiempo a devolver">
      <Grupo>Fallos de la app y tiempo a devolver</Grupo>
      {aviso ? (
        <p className="fl-suelta" data-tono="error" role="alert">
          {aviso}
        </p>
      ) : !conAlgo.length ? (
        <p className="fl-suelta">
          {jugadores.length
            ? 'Ningún fallo de la app que devolver ni sospechas del móvil.'
            : 'Aún no ha llegado nada de los móviles.'}
        </p>
      ) : null}

      {jugadores.map((j) => (
        <Fila
          key={j.user}
          titulo={j.display_name}
          nota={resumenDe(j)}
          valor={porDevolver(j) ? `Sugerido ${minSeg(j.devolver_ms)}` : j.devuelto_ms ? `Devuelto ${minSeg(j.devuelto_ms)}` : undefined}
          tono={porDevolver(j) ? 'aviso' : undefined}
        >
          {conAlgo.includes(j) ? detalle(j) : undefined}
        </Fila>
      ))}
      {jugadores.length ? (
        <p className="fl-suelta fl-nota">
          Sólo se sugiere devolver lo que el reloj del nodo siguió corriendo por culpa de la app o del servidor; salir de la app no
          cuenta.
        </p>
      ) : null}
    </section>
  )
}
