import { useEffect, useState } from 'react'
import {
  PERFIL_MISION,
  lanzarOperacion,
  operacionesPendientes,
  suscribirOperaciones,
  type EventoDeOperacion,
} from '../lib/accionesDeJugador'

/**
 * 03/12: las dos acciones críticas de la misión con cobertura mínima: abrir la entrada a todos (quitar la clave) y dar la
 * salida ahora. Una petición de ~100 B y una respuesta de ~250 B, por la cola del panel (con `op_id`: reintentar no
 * repite nada, y si no hay red se envía sola al volver). Sale en Ajustes y en «¿Listo para salir?».
 *
 * `puerta` = `<k>|<salida>` (ver backend/app/runtime/listos.py `puerta`): k = 0 sin clave, 1 con clave, 2 con clave fijada
 * por el entorno del servidor (vuelve al reiniciarlo).
 */

export type AccionDeMision = 'quitar_clave' | 'salida'

export function leerPuerta(pk: string | undefined): { clave: number; salida: string; codigo: string } {
  const [k, salida, codigo] = String(pk || '').split('|')
  return { clave: Number(k) || 0, salida: salida || '', codigo: codigo || '' }
}

export function puertaDe(claveActiva: boolean, desdeEntorno: boolean, salida: string, codigo = ''): string {
  return `${claveActiva ? (desdeEntorno ? 2 : 1) : 0}|${salida || ''}|${codigo || ''}`
}

/** «482 913»: en dos grupos, para dictarlo. */
export function codigoParaDictar(codigo: string): string {
  return codigo.length === 6 ? `${codigo.slice(0, 3)} ${codigo.slice(3)}` : codigo
}

export const ETIQUETA_DE_MISION: Record<AccionDeMision, string> = {
  quitar_clave: 'Abrir la entrada a todos (quitar la clave)',
  salida: 'Dar la salida ahora',
}

export const AVISO_DE_ENTORNO =
  'Esta clave la fija el servidor por su configuración: si el servidor se reinicia, la entrada vuelve a pedirla. Si pasa, pulsa otra vez este botón.'

type Estado = { accion: AccionDeMision; fase: 'enviando' | 'confirmado' | 'pendiente' | 'rechazada'; texto: string }

function hora(ms = Date.now()): string {
  return new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
}

/** El texto de cada momento: «enviado», «confirmado» o «sin red, se reintentará». */
export function textoDeEstado(evento: EventoDeOperacion): Estado | null {
  if (evento.tipo === 'descartada') return null
  const accion = evento.op.accion as AccionDeMision
  if (evento.tipo === 'enviando') return { accion, fase: 'enviando', texto: 'Enviado. Esperando confirmación del servidor…' }
  if (evento.tipo === 'pendiente') {
    const texto =
      evento.motivo === 'sesion'
        ? 'La sesión ha caducado: vuelve a entrar y se enviará sola.'
        : evento.motivo === 'servidor'
          ? 'El servidor no responde: se reintentará solo, no hace falta pulsar otra vez.'
          : 'Sin red: se reintentará solo al volver la cobertura, no hace falta pulsar otra vez.'
    return { accion, fase: 'pendiente', texto }
  }
  if (evento.tipo === 'rechazada') return { accion, fase: 'rechazada', texto: `No se pudo: ${evento.error}` }
  const d = evento.data as { mission_pass_enabled?: boolean; mission_pass_from_env?: boolean; mission_launch_at?: string }
  const ya = evento.repetida ? ' (ya estaba hecho: no se ha repetido)' : ''
  if (accion === 'quitar_clave' && d.mission_pass_enabled) {
    // Un reintento tardío: se quitó en su momento, pero después se puso otra clave y esa no se toca.
    return { accion, fase: 'confirmado', texto: 'Se había quitado, pero después se puso otra clave y sigue puesta: pulsa otra vez si quieres abrir la entrada.' }
  }
  if (accion === 'quitar_clave') {
    return {
      accion,
      fase: 'confirmado',
      texto: `Confirmado a las ${hora()}: la entrada ya no pide clave${ya}.${d.mission_pass_from_env ? ' ' + AVISO_DE_ENTORNO : ''}`,
    }
  }
  const at = Date.parse(String(d.mission_launch_at || ''))
  return { accion, fase: 'confirmado', texto: `Confirmado: salida dada a las ${hora(Number.isFinite(at) ? at : Date.now())}${ya}.` }
}

function pendienteEnCola(): Estado | null {
  const op = operacionesPendientes().find((o) => o.tipo === 'mision' && o.accion in ETIQUETA_DE_MISION)
  return op ? { accion: op.accion as AccionDeMision, fase: 'pendiente', texto: 'Sin red: se reintentará solo al volver la cobertura.' } : null
}

const COLOR: Record<Estado['fase'], string> = {
  enviando: 'var(--s-texto-2)',
  confirmado: 'var(--s-ok)',
  pendiente: 'var(--s-aviso)',
  rechazada: 'var(--s-error)',
}

export default function AccionesDeMision({
  puerta,
  mostrar = 'ambas',
  onHecha,
}: {
  puerta: string | undefined
  mostrar?: 'ambas' | 'clave' | 'salida'
  onHecha?: () => void
}) {
  const [local, setLocal] = useState<string | null>(null)
  const [estado, setEstado] = useState<Estado | null>(() => pendienteEnCola())

  // Lo que contestó el servidor al confirmar vale hasta que llegue una puerta nueva de fuera.
  useEffect(() => setLocal(null), [puerta])
  useEffect(
    () =>
      suscribirOperaciones((evento) => {
        // 04/12: congelar/desbloquear también van por aquí; los enseña CongelarMision.
        if (evento.op.tipo !== 'mision' || !(evento.op.accion in ETIQUETA_DE_MISION)) return
        // null: se descartó sin enviarse.
        setEstado(textoDeEstado(evento))
        if (evento.tipo === 'hecha') {
          const d = evento.data as { mission_pass_enabled?: boolean; mission_pass_from_env?: boolean; mission_launch_at?: string }
          setLocal(
            puertaDe(
              Boolean(d.mission_pass_enabled),
              Boolean(d.mission_pass_from_env),
              String(d.mission_launch_at || ''),
              String((d as { salida_codigo?: string }).salida_codigo || '')
            )
          )
          onHecha?.()
        }
      }),
    [onHecha]
  )

  const { clave, salida, codigo } = leerPuerta(local ?? puerta)
  const conocida = Boolean(local ?? puerta)
  const salidaMs = Date.parse(salida)
  const enMarcha = Number.isFinite(salidaMs) && salidaMs <= Date.now()
  const ocupada = (a: AccionDeMision) => estado?.accion === a && (estado.fase === 'enviando' || estado.fase === 'pendiente')

  function lanzar(accion: AccionDeMision) {
    const pregunta =
      accion === 'quitar_clave'
        ? 'Abrir la entrada a todos: nadie tendrá que escribir la clave y cualquiera que sepa un nombre podrá entrar.' +
          (clave === 2 ? '\n\n' + AVISO_DE_ENTORNO : '') +
          '\n\n¿Abrir la entrada?'
        : 'Dar la salida ahora: desde este momento se pueden completar nodos y se anota el Registro de partida. ¿Dar la salida?'
    if (!window.confirm(pregunta)) return
    void lanzarOperacion({
      tipo: 'mision',
      profileId: PERFIL_MISION,
      accion,
      cuerpo: { accion },
      etiqueta: ETIQUETA_DE_MISION[accion],
    })
  }

  const boton = (peligro: boolean): React.CSSProperties => ({
    width: '100%',
    minHeight: 48,
    padding: '12px 14px',
    borderRadius: 14,
    border: `1px solid ${peligro ? 'rgba(var(--a-error-rgb, 248, 113, 113), .5)' : 'rgba(var(--a-linea-rgb, 148, 163, 184), .4)'}`,
    background: peligro ? 'rgba(var(--a-error-rgb, 248, 113, 113), .14)' : 'rgba(var(--a-linea-rgb, 148, 163, 184), .16)',
    color: 'inherit',
    font: 'inherit',
    fontWeight: 700,
    cursor: 'pointer',
  })

  return (
    <div className="acciones-de-mision" style={{ display: 'grid', gap: 8 }}>
      {mostrar !== 'salida' ? (
        clave > 0 || !conocida ? (
          <>
            <button
              type="button"
              style={boton(true)}
              disabled={ocupada('quitar_clave')}
              onClick={() => lanzar('quitar_clave')}
            >
              {ETIQUETA_DE_MISION.quitar_clave}
            </button>
            {clave === 2 ? (
              <small role="note" style={{ color: 'var(--s-aviso)' }}>
                {AVISO_DE_ENTORNO}
              </small>
            ) : null}
          </>
        ) : (
          <small role="status">Entrada abierta: no se pide clave.</small>
        )
      ) : null}
      {mostrar !== 'clave' ? (
        enMarcha ? (
          // En Ajustes (mostrar=«salida») el recuadro de encima ya dice desde cuándo.
          mostrar === 'salida' ? null : <small role="status">
            Partida en marcha desde{' '}
            {new Date(salidaMs).toDateString() === new Date().toDateString()
              ? `las ${hora(salidaMs)}`
              : `el ${new Date(salidaMs).toLocaleDateString('es-ES')} a las ${hora(salidaMs)}`}
            .
          </small>
        ) : (
          <button type="button" style={boton(false)} disabled={ocupada('salida')} onClick={() => lanzar('salida')}>
            {ETIQUETA_DE_MISION.salida}
          </button>
        )
      ) : null}
      {mostrar !== 'clave' && codigo && !enMarcha ? (
        <small role="note">
          Sin cobertura en la salida: di en voz alta el código de salida{' '}
          <strong style={{ fontSize: 18, letterSpacing: '.08em' }}>{codigoParaDictar(codigo)}</strong>. Cada jugador lo
          escribe en su cortina y empieza sin red; lo jugado se sube solo cuando el servidor sepa la salida (pulsa
          igualmente «Dar la salida ahora»: se envía al volver la cobertura).
        </small>
      ) : null}
      {estado && (mostrar === 'ambas' || (mostrar === 'clave') === (estado.accion === 'quitar_clave')) ? (
        <small role="status" aria-live="polite" style={{ color: COLOR[estado.fase] }}>
          {estado.texto}
        </small>
      ) : null}
    </div>
  )
}
