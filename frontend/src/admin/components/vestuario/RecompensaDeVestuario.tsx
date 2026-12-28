import { useEffect, useState } from 'react'
import {
  ensayarDesbloqueables,
  fetchDesbloqueables,
  guardarDesbloqueables,
  type DesbloqueablesResponse,
} from '../../lib/adminApi'
import { describeAdminError } from '../../lib/adminErrors'
import { Fila } from '../Fila'
import { ETIQUETA_TIPO_PIEZA } from './estilos'
import { idDeRegla, reglaDelNodo, resumenDeEnsayo } from './vestuarioComun'

/**
 * «Recompensa de vestuario» en el cajón del nodo: qué piezas gana quien supere
 * ESTE nodo. Crea o edita la regla `nodo` (por id de nodo, nunca por índice) de
 * la configuración de desbloqueables; se guarda aparte del nodo, con su propio
 * botón, enseñando antes a quién se le daría ya.
 */
export default function RecompensaDeVestuario({ nodeId }: { nodeId: string }) {
  const [datos, setDatos] = useState<DesbloqueablesResponse | null>(null)
  const [elegidas, setElegidas] = useState<string[]>([])
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const nodoGuardado = Boolean(nodeId) && !nodeId.startsWith('local-')

  async function cargar() {
    try {
      const respuesta = await fetchDesbloqueables()
      setDatos(respuesta)
      setElegidas(reglaDelNodo(respuesta.config.reglas, nodeId)?.da || [])
    } catch (e) {
      setError(describeAdminError(e, 'cargar'))
    }
  }

  useEffect(() => {
    if (nodoGuardado) void cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId])

  async function guardar() {
    if (!datos) return
    setOcupado(true)
    setError('')
    setAviso('')
    try {
      const otras = datos.config.reglas.filter(
        (r) => !(r.cuando.tipo === 'nodo' && String(r.cuando.nodo) === nodeId)
      )
      const previa = reglaDelNodo(datos.config.reglas, nodeId)
      const reglas = elegidas.length
        ? [
            ...otras,
            {
              id:
                previa?.id ||
                idDeRegla({ cuando: { tipo: 'nodo', nodo: nodeId }, da: elegidas }, otras),
              cuando: { tipo: 'nodo', nodo: nodeId },
              da: elegidas,
            },
          ]
        : otras
      if (datos.config.activos) {
        const ensayo = await ensayarDesbloqueables({ reglas })
        if (
          !window.confirm(
            `¿Guardar la recompensa del nodo y aplicarla a lo ya jugado?\n\n${resumenDeEnsayo(ensayo, datos.catalogo)}`
          )
        )
          return
      }
      const { httpStatus, data } = await guardarDesbloqueables({
        revision: datos.config.revision,
        reglas,
        aplicar_a_lo_jugado: true,
      })
      if (httpStatus === 409) {
        setError('Otra pestaña guardó antes: vuelve a abrir esta sección.')
      } else if (httpStatus !== 200) {
        setError((data?.errores || [data?.detail || `HTTP ${httpStatus}`]).join(' · '))
      } else {
        setAviso('Recompensa guardada.')
        await cargar()
      }
    } catch (e) {
      setError(describeAdminError(e, 'guardar'))
    } finally {
      setOcupado(false)
    }
  }

  const piezas = (datos?.catalogo || []).filter((p) => !p.libre)

  const tipos = [...new Set(piezas.map((p) => p.tipo))]
  const nombres = piezas.filter((p) => elegidas.includes(p.clave)).map((p) => p.nombre)

  return (
    <Fila
      titulo="Vestuario que gana quien lo supere"
      nota={
        !nodoGuardado
          ? 'Guarda antes el nodo'
          : !datos
            ? error || 'Cargando…'
            : nombres.join(', ') || (datos.config.activos ? 'Nada' : 'Nada · se gana jugando está apagado')
      }
    >
      {nodoGuardado && datos ? (
        <>
          {tipos.map((tipo) => (
            <fieldset key={tipo} className="fl-marcas">
              <legend>{ETIQUETA_TIPO_PIEZA[tipo] || tipo}</legend>
              {piezas
                .filter((p) => p.tipo === tipo)
                .map((p) => (
                  <label key={p.clave} className="fl-casilla">
                    <input
                      type="checkbox"
                      checked={elegidas.includes(p.clave)}
                      onChange={(e) => setElegidas(e.target.checked ? [...elegidas, p.clave] : elegidas.filter((c) => c !== p.clave))}
                    />
                    {p.nombre}
                  </label>
                ))}
            </fieldset>
          ))}
          {datos.config.activos ? null : <p>Lo de ganar vestuario jugando está apagado: se guarda para cuando se encienda.</p>}
          <div className="fl-acciones">
            <button type="button" className="fl-accion verde" disabled={ocupado} onClick={() => void guardar()}>
              {ocupado ? 'Guardando…' : 'Guardar la recompensa'}
            </button>
            {error ? (
              <span data-tono="error" role="alert">
                {error}
              </span>
            ) : aviso ? (
              <span data-tono="bien" role="status">
                {aviso}
              </span>
            ) : null}
          </div>
        </>
      ) : undefined}
    </Fila>
  )
}
