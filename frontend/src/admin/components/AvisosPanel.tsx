import { useEffect, useState } from 'react'
import {
  fetchAvisosNtfy,
  guardarAvisosNtfy,
  probarAvisosNtfy,
  type AvisosNtfyEstado,
  type TipoDeAvisoNtfy,
} from '../lib/adminApi'
import { describeAdminError } from '../lib/adminErrors'
import { Fila, Grupo } from './Fila'

const TIPOS: { id: TipoDeAvisoNtfy; texto: string; ayuda: string }[] = [
  { id: 'fin', texto: 'Jugador que termina la misión', ayuda: 'Uno por jugador.' },
  {
    id: 'primero',
    texto: 'Primer jugador en llegar a cada nodo',
    ayuda: 'Sólo el primero de cada nodo en esta partida.',
  },
  {
    id: 'sospecha',
    texto: 'Sospecha fuerte del antitrampas',
    ayuda: '3 sospechas del mismo jugador en 15 min.',
  },
  {
    id: 'sin_senal',
    texto: 'Jugador sin señal más de 30 min',
    ayuda: 'Con la partida en marcha, empezada y sin acabar.',
  },
  { id: 'errores', texto: 'Errores del servidor repetidos', ayuda: '3 o más en 10 min.' },
]

const PRUEBA: Record<string, string> = {
  sin_configurar: 'El servidor no tiene ntfy configurado.',
  limite: 'Se ha llegado al límite de avisos de esta hora. Prueba más tarde.',
}

/**
 * Avisos al móvil del organizador por ntfy. El servidor y el tema van en
 * variables de entorno del servidor (`SAGA_NTFY_URL`, `SAGA_NTFY_TOPIC`,
 * `SAGA_NTFY_TOKEN`); aquí sólo se encienden, por tipo. Apagado por defecto.
 */
export default function AvisosPanel() {
  const [estado, setEstado] = useState<AvisosNtfyEstado | null>(null)
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState('')
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    fetchAvisosNtfy()
      .then(setEstado)
      .catch((e) => setError(describeAdminError(e, 'cargar')))
  }, [])

  async function guardar(siguiente: AvisosNtfyEstado) {
    const anterior = estado
    setEstado(siguiente)
    setOcupado(true)
    setError('')
    setHecho('')
    try {
      setEstado(await guardarAvisosNtfy({ activo: siguiente.activo, tipos: siguiente.tipos }))
      setHecho('Guardado')
    } catch (e) {
      // El interruptor vuelve a como está en el servidor: si no, se quedaba encendido (o apagado) con el error
      // al lado, y lo que se veía no era lo guardado (revisión 23/10).
      setEstado(anterior)
      setError(describeAdminError(e, 'guardar'))
    } finally {
      setOcupado(false)
    }
  }

  async function probar() {
    setOcupado(true)
    setError('')
    setHecho('')
    try {
      const respuesta = await probarAvisosNtfy()
      if (respuesta.status === 'ok') setHecho('Aviso de prueba enviado. Mira el móvil.')
      else setError(PRUEBA[respuesta.detail] || `ntfy no aceptó el aviso (${respuesta.detail}).`)
    } catch (e) {
      setError(describeAdminError(e, 'accion'))
    } finally {
      setOcupado(false)
    }
  }

  if (!estado)
    return (
      <div className="fl-panel">
        <p className="fl-suelta" data-tono={error ? 'error' : undefined} role={error ? 'alert' : 'status'}>
          {error || 'Cargando…'}
        </p>
      </div>
    )

  return (
    <div className="fl-panel" data-saga-panel="avisos">
      <Fila
        titulo="Servidor ntfy"
        nota={estado.con_token ? 'Con token' : undefined}
        valor={estado.configurado ? 'Configurado' : 'Sin configurar'}
        tono={estado.configurado ? undefined : 'aviso'}
      >
        {estado.configurado ? (
          <p>Los avisos se agrupan (uno cada minuto como mucho) y hay un límite por hora para no inundar.</p>
        ) : (
          <p>
            Pon <code>SAGA_NTFY_URL</code> y <code>SAGA_NTFY_TOPIC</code> (y <code>SAGA_NTFY_TOKEN</code> si el tema está
            protegido) en el entorno del servidor y reinícialo.
          </p>
        )}
      </Fila>
      <Fila
        titulo="Mandar avisos"
        nota="Al móvil del organizador"
        accion={
          <input
            type="checkbox"
            aria-label="Mandar avisos"
            checked={estado.activo}
            disabled={ocupado}
            onChange={(e) => void guardar({ ...estado, activo: e.target.checked })}
          />
        }
      />

      <Grupo>Qué se avisa</Grupo>
      {TIPOS.map((tipo) => (
        <Fila
          key={tipo.id}
          titulo={tipo.texto}
          nota={tipo.ayuda}
          accion={
            <input
              type="checkbox"
              aria-label={tipo.texto}
              checked={estado.tipos[tipo.id]}
              disabled={ocupado || !estado.activo}
              onChange={(e) => void guardar({ ...estado, tipos: { ...estado.tipos, [tipo.id]: e.target.checked } })}
            />
          }
        />
      ))}

      <div className="fl-pie">
        {error ? (
          <p data-tono="error" role="alert">
            {error}
          </p>
        ) : hecho ? (
          <p data-tono="bien" role="status">
            {hecho}
          </p>
        ) : null}
        <button type="button" className="fl-accion verde" disabled={ocupado || !estado.configurado} onClick={() => void probar()}>
          Enviar aviso de prueba
        </button>
      </div>
    </div>
  )
}
