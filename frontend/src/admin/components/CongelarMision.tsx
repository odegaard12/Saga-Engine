import { useEffect, useState } from 'react'
import { PERFIL_MISION, lanzarOperacion, operacionesPendientes, suscribirOperaciones } from '../lib/accionesDeJugador'
import { PALABRA_PARA_DESCONGELAR, anotarCongelacion, palabraValida, textoCongelada, useCongelada } from '../lib/congelacion'

/**
 * 04/12: el interruptor «Congelar misión» (Ajustes y «¿Listo para salir?»). Va por la cola del panel con `op_id`, como
 * quitar la clave o dar la salida: unos 100 B, idempotente, y sin red se envía solo al volver. Desbloquear pide escribir
 * CAMBIAR (el servidor también lo exige). Congelar y desbloquear quedan en el registro del panel, con la hora.
 */
type Fase = { texto: string; tono: 'ok' | 'aviso' | 'error' | 'suave' }

const TONO: Record<Fase['tono'], string> = {
  ok: 'var(--s-ok)',
  aviso: 'var(--s-aviso)',
  error: 'var(--s-error)',
  suave: 'var(--s-texto-2)',
}

const esDeCongelar = (accion: string) => accion === 'congelar' || accion === 'descongelar'

export default function CongelarMision() {
  const desde = useCongelada()
  const [fase, setFase] = useState<Fase | null>(() =>
    operacionesPendientes().some((o) => o.tipo === 'mision' && esDeCongelar(o.accion))
      ? { texto: 'Sin red: se enviará solo al volver la cobertura.', tono: 'aviso' }
      : null
  )

  useEffect(
    () =>
      suscribirOperaciones((evento) => {
        if (evento.op.tipo !== 'mision' || !esDeCongelar(evento.op.accion)) return
        if (evento.tipo === 'descartada') setFase(null)
        else if (evento.tipo === 'enviando') setFase({ texto: 'Enviado. Esperando confirmación del servidor…', tono: 'suave' })
        else if (evento.tipo === 'pendiente')
          setFase({ texto: 'Sin red: se reintentará solo, no hace falta pulsar otra vez.', tono: 'aviso' })
        else if (evento.tipo === 'rechazada') setFase({ texto: `No se pudo: ${evento.error}`, tono: 'error' })
        else {
          const d = evento.data as { mision_congelada?: string }
          anotarCongelacion(String(d.mision_congelada || ''))
          setFase({
            texto: d.mision_congelada ? 'Confirmado: misión congelada.' : 'Confirmado: la misión se puede volver a editar.',
            tono: 'ok',
          })
        }
      }),
    []
  )

  function lanzar(accion: 'congelar' | 'descongelar') {
    if (accion === 'congelar') {
      const ok = window.confirm(
        'Congelar la misión: nadie podrá cambiar la ruta, los nodos, las historias, los juegos, los equipos ni los ajustes ' +
          'hasta desbloquearla. Lo de partida en directo (+1 min, mover de nodo, dar objetos, salida, abrir la entrada) sigue. ¿Congelar?'
      )
      if (!ok) return
    } else {
      const escrito = window.prompt(`Para desbloquear la misión y poder editarla, escribe ${PALABRA_PARA_DESCONGELAR}:`)
      if (escrito === null) return
      if (!palabraValida(escrito)) {
        setFase({ texto: `No se ha desbloqueado: hay que escribir ${PALABRA_PARA_DESCONGELAR}.`, tono: 'error' })
        return
      }
    }
    void lanzarOperacion({
      tipo: 'mision',
      profileId: PERFIL_MISION,
      accion,
      cuerpo: accion === 'congelar' ? { accion } : { accion, palabra: PALABRA_PARA_DESCONGELAR },
      etiqueta: accion === 'congelar' ? 'Congelar la misión' : 'Desbloquear la misión',
    })
  }

  return (
    <div className="congelar-mision" role="group" aria-label="Congelar misión">
      <div className="congelar-mision-linea">
        <span className={desde ? 'congelar-mision-estado is-congelada' : 'congelar-mision-estado'}>
          {desde ? `${textoCongelada(desde)}` : 'Misión editable'}
        </span>
        <button type="button" className="congelar-mision-boton" onClick={() => lanzar(desde ? 'descongelar' : 'congelar')}>
          {desde ? 'Desbloquear…' : 'Congelar misión'}
        </button>
      </div>
      <small className="congelar-mision-ayuda">
        {desde
          ? 'Ruta, nodos, historias, juegos, equipos y ajustes bloqueados (también en el servidor). Lo de partida en directo sigue.'
          : 'Bloquea la edición de la ruta, los nodos, las historias, los juegos, los equipos y los ajustes. Lo de partida en directo sigue.'}
      </small>
      {fase ? (
        <small role="status" aria-live="polite" style={{ color: TONO[fase.tono] }}>
          {fase.texto}
        </small>
      ) : null}
    </div>
  )
}
