import { useEffect, useState, type DragEvent } from 'react'
import { Fila, Grupo, Opciones } from './Fila'
import { MOTIVO_CONGELADA, useCongelada } from '../lib/congelacion'
import { describeAdminError } from '../lib/adminErrors'
import { avisoPorSubirAlCerrar } from '../lib/porSubir'
import { tiempoDeEquipo } from '../../shared/fechas'
import {
  cerrarClasificacion,
  fetchEquipos,
  guardarEquipos,
  type AdminEquipos,
  type AdminEquiposRespuesta,
} from '../lib/adminApi'

/**
 * 30/11: Equipos (boceto v3 05), dentro de «Jugadores y equipos». Sin equipos o de 2 a 4 (4/12); nombre y color; arrastrar
 * jugadores (o tocar uno y luego la columna, en el móvil) o «Repartir al azar»; cómo se puntúa. El servidor valida y,
 * con la misión en marcha, congela el reparto (cambiarlo pide confirmar). Debajo, cerrar la clasificación y los cofres.
 */

const COLORES = ['#38bdf8', '#f59e0b', '#d946ef', '#f43f5e'] // no-tema: los colores de equipo por defecto (los del boceto)
const NOMBRES = ['Faro', 'Castro', 'Ría', 'Muíño']
const SIN = '' // la columna «Sin equipo»

function slug(texto: string, i: number) {
  return (
    texto
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || `e${i + 1}`
  )
}

function barajar<T>(lista: T[]): T[] {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copia[i], copia[j]] = [copia[j], copia[i]]
  }
  return copia
}

const ESTADO_COFRE: Record<string, string> = {
  confirmado: 'confirmado',
  pendiente: 'falta el dato de un compañero',
  dudoso: 'dudoso, sin premio',
}
const MOTIVO_COFRE: Record<string, string> = {
  antes_de_tiempo: 'abrió antes de que su compañero tuviera la llave',
  llave_lejos: 'una llave se ganó lejos del cofre',
  llave_sin_ganar: 'usó una llave que su dueño nunca ganó, sin pagar el +1 min',
  combinacion: 'combinación que no es la de su grupo',
  // 4/12: juegos de grupo ligeros (Semáforo de brazos, Contrabando).
  resultado_falso: 'dijo un resultado que no cuadra con los dados o el mensaje',
  demasiado_rapido: 'comprobó o tecleó más rápido de lo posible',
  atajo: 'acertó algo que su compañero no le había pasado',
  intentos_de_mas: 'más intentos de los permitidos',
  ganador_falso: 'dio un ganador que no es el de la partida',
  jugador_eliminado: 'apostó o dudó estando eliminado',
  ronda_ilegible: 'una ronda mal registrada',
  ronda_tras_el_final: 'rondas después de acabar la partida',
  // 6/12: Código partido, Rumbo compartido y Cadena de códigos.
  mira_de_mas: 'miró su trozo del código más rato del permitido',
  llegada_falsa: 'dijo que llegó al sitio escondido y su GPS no estuvo allí',
  codigo_falso: 'tecleó un código de tramo que no es de nadie del grupo',
  final_falso: 'dio por acabada la cadena sin el código del último tramo',
}
const JUEGO_DE_GRUPO: Record<string, string> = {
  semaforo_brazos: 'Semáforo de brazos',
  dudo_contrabando: 'Contrabando ¡dudo!',
  codigo_partido: 'Código partido',
  rumbo_compartido: 'Rumbo compartido',
  relevo_encadenado: 'Cadena de códigos',
}

export default function EquiposPanel() {
  const congelada = useCongelada()
  const [datos, setDatos] = useState<AdminEquiposRespuesta | null>(null)
  const [borrador, setBorrador] = useState<AdminEquipos | null>(null)
  const [cambiado, setCambiado] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState('')
  const [elegido, setElegido] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    fetchEquipos()
      .then((r) => {
        if (!vivo) return
        setDatos(r)
        setBorrador(r.equipos)
      })
      .catch((e) => vivo && setAviso(describeAdminError(e, 'cargar')))
    return () => {
      vivo = false
    }
  }, [])

  if (!borrador || !datos) {
    return <Fila titulo="Equipos" nota={aviso || 'Cargando…'} />
  }

  // «Peor por nodo» sólo con equipos iguales: si dejan de serlo, vuelve a «Media» (el servidor tampoco lo acepta).
  const iguales = (e: AdminEquipos) => {
    const cuenta = e.lista.map((x) => Object.values(e.asignacion).filter((v) => v === x.id).length)
    return cuenta.length > 0 && Math.min(...cuenta) > 0 && new Set(cuenta).size === 1
  }
  const cambiar = (pedido: AdminEquipos) => {
    const nuevo = pedido.modo === 'peor' && !iguales(pedido) ? { ...pedido, modo: 'media' as const } : pedido
    setBorrador(nuevo)
    setCambiado(true)
    setAviso('')
  }

  const numero = (n: 0 | 2 | 3 | 4) => {
    const lista = Array.from(
      { length: n },
      (_, i) =>
        borrador.lista[i] || { id: slug(NOMBRES[i], i), nombre: NOMBRES[i], color: COLORES[i] }
    )
    const ids = new Set(lista.map((e) => e.id))
    const asignacion = Object.fromEntries(
      Object.entries(borrador.asignacion).filter(([, e]) => ids.has(e))
    )
    cambiar({ ...borrador, lista, asignacion })
  }

  const mover = (jugador: string, equipo: string) => {
    const asignacion = { ...borrador.asignacion }
    if (equipo === SIN) delete asignacion[jugador]
    else asignacion[jugador] = equipo
    cambiar({ ...borrador, asignacion })
    setElegido(null)
  }

  const repartir = () => {
    const ids = barajar(datos.jugadores.map((j) => j.id))
    cambiar({
      ...borrador,
      asignacion: Object.fromEntries(
        ids.map((id, i) => [id, borrador.lista[i % borrador.lista.length].id])
      ),
    })
  }

  const guardar = async (forzar = false) => {
    setOcupado(true)
    setAviso('')
    try {
      const r = await guardarEquipos(borrador, forzar, datos.rev || '')
      setDatos(r)
      setBorrador(r.equipos)
      setCambiado(false)
      setAviso(
        'Guardado. Cada móvil recoge sus equipos y sus llaves la próxima vez que abra con cobertura.'
      )
    } catch (e) {
      const conflicto = (e as { status?: number })?.status === 409
      if (conflicto && (e as { detail?: string })?.detail === 'cambiado') {
        // 4/12: otro dispositivo guardó antes: se cargan sus equipos en vez de pisarlos.
        const r = await fetchEquipos().catch(() => null)
        if (r) {
          setDatos(r)
          setBorrador(r.equipos)
          setCambiado(false)
        }
        setAviso(describeAdminError(e))
        return
      }
      if (
        conflicto &&
        window.confirm(`${describeAdminError(e)}\n\n¿Cambiar los equipos de todas formas?`)
      ) {
        setOcupado(false)
        return guardar(true)
      }
      setAviso(describeAdminError(e))
    } finally {
      setOcupado(false)
    }
  }

  const cierre = datos.cierre
  const cerrar = async (cerrada: boolean) => {
    const faltan = cierre ? Math.max(0, cierre.jugadores - cierre.acabados) : 0
    const porSubir = avisoPorSubirAlCerrar(cierre?.por_subir)
    if (
      cerrada &&
      !window.confirm(
        `Cerrar la clasificación (individual y equipos).

` +
          (faltan
            ? `${faltan === 1 ? 'Queda 1 jugador' : `Quedan ${faltan} jugadores`} sin acabar: ${faltan === 1 ? 'queda' : 'quedan'} como no terminados, detrás de los que acabaron` +
              (borrador.lista.length ? ', y en su equipo cuenta con castigo lo que le falta.' : '.')
            : 'Han acabado todos.') +
          `
Las pantallas finales de los móviles pasan a «definitiva». Si luego sube el final de alguien que acabó sin red, entra solo. Se puede reabrir.
${porSubir ? `
${porSubir}
` : ''}
¿Cerrar?`
      )
    )
      return
    setOcupado(true)
    try {
      const r = await cerrarClasificacion(cerrada)
      setDatos(r)
    } catch (e) {
      setAviso(describeAdminError(e))
    } finally {
      setOcupado(false)
    }
  }

  const columnas = [
    ...borrador.lista.map((e) => ({ ...e })),
    ...(borrador.lista.length ? [{ id: SIN, nombre: 'Sin equipo', color: '' }] : []),
  ]
  const deEquipo = (id: string) =>
    datos.jugadores.filter((j) => (borrador.asignacion[j.id] || SIN) === id)
  const soltar = (equipo: string) => (ev: DragEvent) => {
    ev.preventDefault()
    const jugador = ev.dataTransfer.getData('text/plain')
    if (jugador) mover(jugador, equipo)
  }
  const nombreDe = (id: string) => datos.jugadores.find((j) => j.id === id)?.display_name || id
  const clasif = datos.clasificacion

  return (
    <section aria-label="Equipos" data-panel="equipos">
      <Fila
        titulo="Equipos"
        nota={
          datos.bloqueados
            ? 'Partida en marcha: cambiarlo pide confirmar'
            : borrador.lista.length
              ? undefined
              : 'Sin equipos, la clasificación es individual'
        }
        accion={
          <Opciones
            etiqueta="Número de equipos"
            opciones={[[0, 'Sin'], [2, '2'], [3, '3'], [4, '4']] as const}
            valor={borrador.lista.length as 0 | 2 | 3 | 4}
            onCambiar={numero}
          />
        }
      />
      {/* Los del reparto guardado: con cambios sin guardar ya no dicen la verdad. */}
      {cambiado
        ? null
        : datos.avisos?.map((texto) => (
            <p key={texto} className="fl-suelta fl-nota" data-tono="aviso">
              {texto}
            </p>
          ))}

      {borrador.lista.length ? (
        <>
          <Fila
            titulo="Tiempo del equipo"
            nota={borrador.modo === 'peor' ? 'Exigente: el equipo va al ritmo del más lento' : 'La media de todos: justo con equipos distintos'}
            accion={
              <select
                className="fl-corto"
                aria-label="Tiempo del equipo"
                value={borrador.modo}
                onChange={(ev) => cambiar({ ...borrador, modo: ev.target.value as AdminEquipos['modo'] })}
              >
                <option value="media">Media</option>
                <option value="peor" disabled={!iguales(borrador)}>
                  {iguales(borrador) ? 'Peor por nodo' : 'Peor por nodo (sólo con equipos iguales)'}
                </option>
              </select>
            }
          />

          <div className="fl-equipos">
            {columnas.map((e, i) => (
              <div
                key={e.id || 'sin'}
                data-columna={e.id || 'sin'}
                onDragOver={(ev) => ev.preventDefault()}
                onDrop={soltar(e.id)}
                onClick={() => elegido && mover(elegido, e.id)}
              >
                <div className="fl-equipo-cabeza">
                  {e.id ? (
                    <input
                      type="color"
                      aria-label={`Color de ${e.nombre}`}
                      value={e.color}
                      onClick={(ev) => ev.stopPropagation()}
                      onChange={(ev) =>
                        cambiar({
                          ...borrador,
                          lista: borrador.lista.map((x, k) =>
                            k === i ? { ...x, color: ev.target.value } : x
                          ),
                        })
                      }
                    />
                  ) : null}
                  {e.id ? (
                    <input
                      aria-label="Nombre del equipo"
                      value={e.nombre}
                      maxLength={24}
                      onClick={(ev) => ev.stopPropagation()}
                      onChange={(ev) =>
                        cambiar({
                          ...borrador,
                          lista: borrador.lista.map((x, k) =>
                            k === i ? { ...x, nombre: ev.target.value } : x
                          ),
                        })
                      }
                    />
                  ) : (
                    <span>{e.nombre}</span>
                  )}
                  <small>{deEquipo(e.id).length}</small>
                </div>
                {deEquipo(e.id).map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    className="fl-accion"
                    draggable
                    onDragStart={(ev) => ev.dataTransfer.setData('text/plain', j.id)}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      setElegido(elegido === j.id ? null : j.id)
                    }}
                    aria-pressed={elegido === j.id}
                  >
                    {j.display_name || j.id}
                  </button>
                ))}
              </div>
            ))}
          </div>
          <p className="fl-nota" role="status">
            {elegido
              ? `Toca el equipo al que va ${nombreDe(elegido)}.`
              : 'Para cambiar a alguien de equipo, tócalo y luego toca el equipo (o arrástralo).'}
          </p>
          <div className="fl-acciones">
            <button type="button" className="fl-accion" disabled={ocupado} onClick={repartir}>
              Repartir al azar
            </button>
          </div>
        </>
      ) : null}

      {cambiado ? (
        <div className="fl-acciones">
          <button
            type="button"
            className="fl-accion verde"
            disabled={ocupado || Boolean(congelada)}
            title={congelada ? MOTIVO_CONGELADA : undefined}
            onClick={() => void guardar()}
          >
            {ocupado ? 'Guardando equipos…' : 'Guardar equipos'}
          </button>
          <button
            type="button"
            className="fl-accion"
            disabled={ocupado}
            onClick={() => {
              setBorrador(datos.equipos)
              setCambiado(false)
              setElegido(null)
            }}
          >
            Descartar
          </button>
        </div>
      ) : null}
      {aviso ? (
        <p role="status" className="fl-suelta">
          {aviso}
        </p>
      ) : null}

      {cierre ? (
        <div data-panel="cierre-clasificacion">
          <Fila
            titulo={cierre.cerrada ? 'Clasificación cerrada' : 'Clasificación'}
            nota={
              <>
                {cierre.cerrada
                  ? `Definitiva desde las ${new Date(cierre.cerrada_ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · ${cierre.acabados} de ${cierre.jugadores} acabaron`
                  : `${cierre.acabados} de ${cierre.jugadores} han acabado`}
                {!cierre.cerrada && avisoPorSubirAlCerrar(cierre.por_subir) ? (
                  <span data-panel="por-subir" data-tono="aviso" role="status">
                    {' '}
                    · {avisoPorSubirAlCerrar(cierre.por_subir)}
                  </span>
                ) : null}
              </>
            }
            accion={
              <button type="button" className="fl-accion verde" disabled={ocupado} onClick={() => void cerrar(!cierre.cerrada)}>
                {cierre.cerrada ? 'Reabrir' : 'Cerrar clasificación'}
              </button>
            }
          />
        </div>
      ) : null}

      {clasif.activos && clasif.equipos?.length ? (
        <div data-panel="clasificacion-equipos">
          <Grupo dato={clasif.definitiva ? 'definitiva' : 'provisional'}>Clasificación de equipos</Grupo>
          {clasif.equipos.map((f) => (
            <Fila
              key={f.id}
              titulo={`${f.puesto}. ${f.nombre}`}
              nota={
                f.faltan.length
                  ? `sin datos al día de ${f.faltan.map((x) => x.nombre).join(', ')}`
                  : `${f.terminados}/${f.miembros.length} acabados`
              }
              valor={f.tiempo_ms === null ? '—' : tiempoDeEquipo(f.tiempo_ms)}
            />
          ))}
        </div>
      ) : null}

      {datos.cofres?.length ? (
        <div data-panel="cofres">
          <Grupo>Cofres (Cerradura de tres llaves)</Grupo>
          {datos.cofres.map((c) => (
            <Fila
              key={`${c.nodo}:${c.equipo}`}
              titulo={c.titulo || `Nodo ${c.nodo}`}
              nota={
                <>
                  {borrador.lista.find((e) => e.id === c.equipo)?.nombre || (c.equipo.startsWith('solo:') ? 'sin equipo' : 'todo el grupo')}
                  {Object.entries(c.aperturas).map(([j, a]) => (
                    <span key={j} className="fl-renglon" data-tono={a.estado === 'dudoso' ? 'aviso' : undefined}>
                      {nombreDe(j)}: {ESTADO_COFRE[a.estado] || a.estado}
                      {a.motivos.length ? ` (${a.motivos.map((m) => MOTIVO_COFRE[m] || m).join(', ')})` : ''}
                    </span>
                  ))}
                </>
              }
              valor={c.completo ? 'Completo' : Object.keys(c.aperturas).length ? undefined : 'Nadie lo ha abierto'}
            />
          ))}
        </div>
      ) : null}

      {datos.juegos_grupo?.length ? (
        <div data-panel="juegos-grupo">
          <Grupo>Juegos de grupo</Grupo>
          {datos.juegos_grupo.map((c) => (
            <Fila
              key={`${c.nodo}:${c.equipo}`}
              titulo={c.titulo || JUEGO_DE_GRUPO[c.juego] || `Nodo ${c.nodo}`}
              nota={
                <>
                  {borrador.lista.find((e) => e.id === c.equipo)?.nombre || (c.equipo.startsWith('solo:') ? 'sin equipo' : 'todo el grupo')}
                  {c.miembros.map((j) => {
                    const a = c.jugadores[j]
                    const motivos = (a?.motivos ?? []).map((m) => MOTIVO_COFRE[m] || m)
                    return (
                      <span key={j} className="fl-renglon" data-tono={a?.estado === 'dudoso' ? 'aviso' : undefined}>
                        {nombreDe(j)}: {a && a.estado !== 'sin_datos' ? ESTADO_COFRE[a.estado] || a.estado : 'sin datos'}
                        {motivos.length ? ` (${motivos.join(', ')})` : ''}
                      </span>
                    )
                  })}
                </>
              }
            />
          ))}
        </div>
      ) : null}
    </section>
  )
}
