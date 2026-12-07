import { useEffect, useState, type CSSProperties, type DragEvent } from 'react'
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

const ESTADO_COFRE: Record<string, string> = { confirmado: '✓', pendiente: '…', dudoso: '⚠' }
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
    return (
      <section style={caja} aria-label="Equipos">
        <h3 style={titulo}>Equipos</h3>
        <p style={nota}>{aviso || 'Cargando…'}</p>
      </section>
    )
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
    <section style={caja} aria-label="Equipos" data-panel="equipos">
      <div style={fila}>
        <h3 style={titulo}>Equipos</h3>
        <span style={{ flex: 1 }} />
        <span style={nota}>Número de equipos</span>
        <div role="group" aria-label="Número de equipos" style={segmentos}>
          {([0, 2, 3, 4] as const).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={borrador.lista.length === n}
              style={borrador.lista.length === n ? { ...segmento, ...segmentoActivo } : segmento}
              onClick={() => numero(n)}
            >
              {n === 0 ? 'Sin' : n}
            </button>
          ))}
        </div>
      </div>

      {datos.bloqueados ? (
        <p className="r8-estado espera" role="status">
          La misión ya está en marcha: el reparto está congelado. Cambiarlo pide confirmar (cambia
          las llaves de los cofres).
        </p>
      ) : null}

      {borrador.lista.length ? (
        <>
          <span style={nota}>Tiempo del equipo</span>
          {(
            [
              ['media', 'Media', 'recomendado: justo con equipos de distinto tamaño'],
              ['peor', 'Peor por nodo', 'exigente: el equipo va al ritmo del más lento'],
            ] as const
          ).map(([modo, nombre, detalle]) => {
            const deshabilitado = modo === 'peor' && !iguales(borrador)
            return (
              <label
                key={modo}
                data-modo={modo}
                style={{
                  ...opcion,
                  ...(borrador.modo === modo ? opcionActiva : null),
                  ...(deshabilitado ? { opacity: 0.55, cursor: 'not-allowed' } : null),
                }}
              >
                <input
                  type="radio"
                  name="modo-equipos"
                  checked={borrador.modo === modo}
                  disabled={deshabilitado}
                  onChange={() => cambiar({ ...borrador, modo })}
                />
                <span style={{ display: 'grid', gap: 2 }}>
                  <strong>{nombre}</strong>
                  <small style={nota}>{deshabilitado ? 'Solo con equipos iguales' : detalle}</small>
                </span>
              </label>
            )
          })}
          <small style={nota}>
            Quien no acaba: sus nodos sin hacer cuentan como la mediana de los demás + 2 min (y
            nunca menos que el más lento + 1 min).
          </small>

          <div style={columnasEstilo}>
            {columnas.map((e, i) => (
              <div
                key={e.id || 'sin'}
                data-columna={e.id || 'sin'}
                style={{ ...columna, borderColor: e.color || 'var(--r7-borde)' }}
                onDragOver={(ev) => ev.preventDefault()}
                onDrop={soltar(e.id)}
                onClick={() => elegido && mover(elegido, e.id)}
              >
                <div style={fila}>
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
                      style={colorEstilo}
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
                      style={nombreEstilo}
                    />
                  ) : (
                    <strong style={{ flex: 1 }}>{e.nombre}</strong>
                  )}
                  <span style={nota}>{deEquipo(e.id).length}</span>
                </div>
                {deEquipo(e.id).map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    draggable
                    onDragStart={(ev) => ev.dataTransfer.setData('text/plain', j.id)}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      setElegido(elegido === j.id ? null : j.id)
                    }}
                    aria-pressed={elegido === j.id}
                    style={{
                      ...ficha,
                      ...(elegido === j.id ? fichaElegida : null),
                      borderColor: e.color || 'var(--r7-borde)',
                    }}
                  >
                    <span style={{ ...inicial, background: e.color || 'var(--r7-fondo-3)' }}>
                      {(j.display_name || j.id).slice(0, 1)}
                    </span>
                    <span style={recorte}>{j.display_name}</span>
                    <span aria-hidden="true" style={nota}>
                      ⠿
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </>
      ) : (
        <p style={nota}>
          Sin equipos: la clasificación es sólo individual y los cofres se abren con cualquiera del
          grupo.
        </p>
      )}

      <div style={fila} className="equipos-acciones">
        <button
          type="button"
          className="r7-btn"
          disabled={ocupado || !borrador.lista.length}
          onClick={repartir}
        >
          Repartir al azar
        </button>
        <span style={{ flex: 1 }} className="equipos-hueco" />
        <button
          type="button"
          className="r7-btn primario"
          disabled={ocupado || !cambiado || Boolean(congelada)}
          title={congelada ? MOTIVO_CONGELADA : undefined}
          onClick={() => void guardar()}
        >
          {ocupado ? 'Guardando equipos…' : 'Guardar equipos'}
        </button>
      </div>
      <small style={{ ...nota, textAlign: 'center' }}>
        {elegido
          ? `Toca la columna a la que va ${nombreDe(elegido)}.`
          : 'Arrastra (o toca y elige columna) para cambiar de equipo · se congela con la misión'}
      </small>
      {aviso ? (
        <p role="status" style={nota}>
          {aviso}
        </p>
      ) : null}

      {cierre ? (
        <div style={fila} data-panel="cierre-clasificacion">
          <span style={{ display: 'grid', minWidth: 0 }}>
            <strong>Clasificación {cierre.cerrada ? 'cerrada' : 'abierta'}</strong>
            <small style={nota}>
              {cierre.cerrada
                ? `Individual y equipos, definitiva desde las ${new Date(cierre.cerrada_ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · ${cierre.acabados} de ${cierre.jugadores} acabaron`
                : `${cierre.acabados} de ${cierre.jugadores} han acabado · al cerrar, quien falte queda como no terminado`}
            </small>
            {!cierre.cerrada && avisoPorSubirAlCerrar(cierre.por_subir) ? (
              <small style={nota} data-panel="por-subir" role="status">
                {avisoPorSubirAlCerrar(cierre.por_subir)}
              </small>
            ) : null}
          </span>
          <span style={{ flex: 1 }} />
          <button
            type="button"
            className="r7-btn"
            disabled={ocupado}
            onClick={() => void cerrar(!cierre.cerrada)}
          >
            {cierre.cerrada ? 'Reabrir' : 'Cerrar clasificación'}
          </button>
        </div>
      ) : null}

      {clasif.activos && clasif.equipos?.length ? (
        <div style={{ display: 'grid', gap: 6 }} data-panel="clasificacion-equipos">
          <div style={fila}>
            <strong>Clasificación de equipos</strong>
            <span style={nota}>{clasif.definitiva ? 'definitiva' : 'provisional'}</span>
          </div>
          {clasif.equipos.map((f) => (
            <div key={f.id} style={filaClasif}>
              <span style={{ ...inicial, background: f.color }}>{f.puesto}</span>
              <span style={{ display: 'grid', minWidth: 0 }}>
                <strong>{f.nombre}</strong>
                <small style={nota}>
                  {f.faltan.length
                    ? `sin datos al día de ${f.faltan.map((x) => x.nombre).join(', ')}`
                    : `${f.terminados}/${f.miembros.length} acabados`}
                </small>
              </span>
              <strong>
                {f.tiempo_ms === null
                  ? '—'
                  : tiempoDeEquipo(f.tiempo_ms)}
              </strong>
            </div>
          ))}
        </div>
      ) : null}

      {datos.cofres?.length ? (
        <div style={{ display: 'grid', gap: 4 }} data-panel="cofres">
          <strong>Cofres (Cerradura de tres llaves)</strong>
          <small style={nota}>✓ confirmado · … falta el dato de un compañero · ⚠ dudoso (sin premio)</small>
          {datos.cofres.map((c) => (
            <div key={`${c.nodo}:${c.equipo}`} style={{ display: 'grid', gap: 2 }}>
              <span style={nota}>
                {c.titulo || `Nodo ${c.nodo}`} ·{' '}
                {borrador.lista.find((e) => e.id === c.equipo)?.nombre || (c.equipo.startsWith('solo:') ? 'sin equipo' : 'todo el grupo')}
                {c.completo ? ' · completo' : ''}
              </span>
              <span>
                {Object.entries(c.aperturas).length
                  ? Object.entries(c.aperturas).map(([j, a]) => (
                      <span
                        key={j}
                        title={a.motivos.map((m) => MOTIVO_COFRE[m] || m).join(', ')}
                        style={{ marginRight: 10 }}
                      >
                        {ESTADO_COFRE[a.estado] || a.estado} {nombreDe(j)}
                        {a.motivos.length
                          ? ` (${a.motivos.map((m) => MOTIVO_COFRE[m] || m).join(', ')})`
                          : ''}
                      </span>
                    ))
                  : 'nadie lo ha abierto aún'}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {datos.juegos_grupo?.length ? (
        <div style={{ display: 'grid', gap: 4 }} data-panel="juegos-grupo">
          <strong>Juegos de grupo</strong>
          <small style={nota}>
            ✓ confirmado por el servidor · … falta el dato de alguien · ⚠ dudoso (sin premio; el organizador decide)
          </small>
          {datos.juegos_grupo.map((c) => (
            <div key={`${c.nodo}:${c.equipo}`} style={{ display: 'grid', gap: 2 }}>
              <span style={nota}>
                {c.titulo || JUEGO_DE_GRUPO[c.juego] || `Nodo ${c.nodo}`} ·{' '}
                {borrador.lista.find((e) => e.id === c.equipo)?.nombre || (c.equipo.startsWith('solo:') ? 'sin equipo' : 'todo el grupo')}
              </span>
              <span>
                {c.miembros.map((j) => {
                  const a = c.jugadores[j]
                  const motivos = (a?.motivos ?? []).map((m) => MOTIVO_COFRE[m] || m)
                  return (
                    <span key={j} title={motivos.join(', ')} style={{ marginRight: 10 }}>
                      {a && a.estado !== 'sin_datos' ? ESTADO_COFRE[a.estado] || a.estado : '·'} {nombreDe(j)}
                      {motivos.length ? ` (${motivos.join(', ')})` : ''}
                    </span>
                  )
                })}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  )
}

const caja: CSSProperties = {
  display: 'grid',
  gap: 10,
  padding: 14,
  marginBottom: 14,
  borderRadius: 'var(--r7-radio)',
  border: '1px solid var(--r7-borde)',
  background: 'var(--r7-fondo-2)',
  color: 'var(--r7-texto)',
}
const titulo: CSSProperties = { margin: 0, fontSize: 18 }
const nota: CSSProperties = { fontSize: 12.5, color: 'var(--r7-texto-3)' }
const fila: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }
const segmentos: CSSProperties = {
  display: 'flex',
  gap: 4,
  padding: 3,
  borderRadius: 999,
  background: 'var(--r7-fondo-3)',
}
const segmento: CSSProperties = {
  minWidth: 52,
  minHeight: 36,
  borderRadius: 999,
  border: 'none',
  background: 'transparent',
  color: 'var(--r7-texto)',
  fontWeight: 800,
  cursor: 'pointer',
}
const segmentoActivo: CSSProperties = { background: 'var(--r7-texto)', color: 'var(--r7-fondo)' }
const opcion: CSSProperties = {
  display: 'flex',
  gap: 10,
  alignItems: 'center',
  padding: '10px 12px',
  borderRadius: 'var(--r7-radio-chico)',
  border: '1px solid var(--r7-borde)',
  cursor: 'pointer',
}
const opcionActiva: CSSProperties = { borderColor: 'var(--r7-acento)', boxShadow: 'var(--r7-foco)' }
const columnasEstilo: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
  gap: 8,
}
const columna: CSSProperties = {
  display: 'grid',
  alignContent: 'start',
  gap: 6,
  minHeight: 120,
  padding: 8,
  borderRadius: 'var(--r7-radio)',
  border: '2px solid',
}
const filaClasif: CSSProperties = { display: 'grid', gridTemplateColumns: 'auto 1fr auto', alignItems: 'center', gap: 10 }
const colorEstilo: CSSProperties = {
  width: 22,
  height: 22,
  padding: 0,
  border: 'none',
  background: 'none',
  cursor: 'pointer',
}
const nombreEstilo: CSSProperties = {
  flex: 1,
  minWidth: 0,
  background: 'transparent',
  border: 'none',
  borderBottom: '1px dashed var(--r7-borde)',
  color: 'var(--r7-texto)',
  fontWeight: 800,
  fontSize: 15,
}
const ficha: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 40,
  padding: '4px 8px',
  borderRadius: 'var(--r7-radio-chico)',
  border: '1px solid',
  background: 'var(--r7-fondo-3)',
  color: 'var(--r7-texto)',
  cursor: 'grab',
  textAlign: 'left',
}
const fichaElegida: CSSProperties = { boxShadow: 'var(--r7-foco)' }
const inicial: CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: 999,
  display: 'grid',
  placeItems: 'center',
  fontSize: 12,
  fontWeight: 900,
  color: 'var(--r7-fondo)',
  flexShrink: 0,
}
const recorte: CSSProperties = {
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}
