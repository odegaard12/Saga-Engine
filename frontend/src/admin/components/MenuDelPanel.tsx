import { useEffect, useState } from 'react'
import { cadaMientrasVisible } from '../../shared/cadaMientrasVisible'
import { fetchListos } from '../lib/adminApi'
import { useEstadoEnVivo } from '../lib/estadoEnVivo'
import { fusionar, peticionDe, tablaVacia } from '../lib/listos'
import { guardar, leerGuardado } from '../lib/listosGuardado'
import { datosDelMenu, estadoDePartida, lineaDeJugadores } from '../lib/resumenDelMenu'
import type { EntradaMenu, GrupoMenu } from './AdminMissionControlShell'
import { IconoAdmin } from './IconosAdmin'

const EN_ORDENADOR = '(min-width: 1100px)'
const CADA_MS = 60_000

/**
 * 27/12 (lámina B, elegida por el organizador): el menú del ordenador. Arriba cómo está la partida, cada entrada con su dato
 * y, al pie, lo que casi no se usa. Aparte de la carcasa para que el refresco no repinte el panel entero.
 */
export default function MenuDelPanel({
  grupos,
  jugadores,
  nodos,
  conTexto,
  onPulsar,
  onSalir,
}: {
  grupos: GrupoMenu[]
  jugadores: number
  nodos: number
  conTexto: number
  onPulsar: (entrada: EntradaMenu) => void
  onSalir: () => void
}) {
  // En el móvil esta columna no se ve: allí no se pide nada.
  const [enOrdenador, setEnOrdenador] = useState(() => window.matchMedia(EN_ORDENADOR).matches)
  useEffect(() => {
    const mq = window.matchMedia(EN_ORDENADOR)
    const alCambiar = () => setEnOrdenador(mq.matches)
    mq.addEventListener('change', alCambiar)
    return () => mq.removeEventListener('change', alCambiar)
  }, [])
  const vivo = useEstadoEnVivo(enOrdenador)
  const [listos, setListos] = useState(leerGuardado)
  useEffect(() => {
    if (!enOrdenador) return
    let montado = true
    const pedir = async () => {
      const previa = leerGuardado()?.tabla ?? tablaVacia()
      try {
        const nuevo = { tabla: fusionar(previa, await fetchListos(peticionDe(previa))), okMs: Date.now() }
        guardar(nuevo)
        if (montado) setListos(nuevo)
      } catch {
        // Sin red se queda lo último.
      }
    }
    void pedir()
    const parar = cadaMientrasVisible(() => void pedir(), CADA_MS)
    return () => {
      montado = false
      parar()
    }
  }, [enOrdenador])

  const ahoraMs = listos ? listos.tabla.s + (Date.now() - listos.okMs) : Date.now()
  const partida = estadoDePartida(listos?.tabla.pk, ahoraMs)
  const datos = datosDelMenu({ jugadores, nodos, conTexto, avisos: vivo.avisos, tabla: listos?.tabla ?? null, ahoraMs })
  const alPie = grupos.flatMap((g) => g.entradas).filter((e) => e.alPie)

  return (
    <>
      <div className="saga-menu-estado">
        <b className={partida?.viva ? 'viva' : ''}>{partida?.titulo ?? 'Panel de la misión'}</b>
        <span>{lineaDeJugadores(jugadores, vivo.perfiles, vivo.serverTs)}</span>
      </div>
      <nav className="saga-panel-switcher saga-menu-agrupado" aria-label="Menú del admin">
        {grupos.map((grupo) => (
          <div key={grupo.id} className="saga-menu-grupo" role="group" aria-label={grupo.titulo}>
            <span className="saga-menu-titulo">{grupo.titulo}</span>
            <div className="saga-menu-botones">
              {grupo.entradas
                .filter((entrada) => !entrada.soloMovil && !entrada.alPie)
                .map((entrada) => {
                  const dato = datos[entrada.id]
                  return (
                    <button
                      key={entrada.id}
                      type="button"
                      className={entrada.activa ? 'active' : ''}
                      aria-pressed={entrada.panel ? Boolean(entrada.activa) : undefined}
                      disabled={entrada.ocupada}
                      title={entrada.titulo || entrada.detalle || entrada.etiqueta}
                      onClick={() => onPulsar(entrada)}
                    >
                      <IconoAdmin id={entrada.icono} />
                      <span className="saga-menu-etiqueta">
                        {entrada.etiqueta}
                        {entrada.detalle ? <small className="saga-menu-detalle">{entrada.detalle}</small> : null}
                      </span>
                      {dato ? <span className={dato.ojo ? 'saga-menu-dato ojo' : 'saga-menu-dato'}>{dato.texto}</span> : null}
                    </button>
                  )
                })}
            </div>
          </div>
        ))}
      </nav>
      <div className="saga-rail-pie">
        {alPie.map((entrada) => (
          <button
            key={entrada.id}
            type="button"
            className="saga-ghost-action"
            disabled={entrada.ocupada}
            title={entrada.titulo || entrada.detalle || entrada.etiqueta}
            onClick={() => onPulsar(entrada)}
          >
            {entrada.etiqueta}
          </button>
        ))}
        <button
          type="button"
          className="saga-ghost-action"
          onClick={onSalir}
          title="Cierra la sesión de administración de este navegador"
        >
          Salir
        </button>
      </div>
    </>
  )
}
