import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { TEXTOS_POR_DEFECTO } from '../../shared/textosPorDefecto'
import {
  fetchAdminReactOverview,
  fetchAdminStages,
  saveAdminConfig,
  saveAdminStages,
  type AdminReactOverviewProfile,
} from '../lib/adminApi'
import { operacionesPendientes } from '../lib/accionesDeJugador'
import { describeLaunchState } from '../lib/adminHelpers'
import { MOTIVO_CONGELADA, useCongelada } from '../lib/congelacion'
import { getAdminGameForStage } from '../lib/gameCatalog'
import {
  MAX_BYTES,
  contar,
  ensayar,
  importar,
  leerMision,
  reiniciarATodos,
  type Ensayo,
  type Mision,
  type Resultado,
} from '../lib/importarMision'
import { describirPar } from '../lib/nodosCercanos'
import { Fila, Grupo } from './Fila'
import HojaDeConfirmacion from './HojaDeConfirmacion'

type Props = {
  profiles: AdminReactOverviewProfile[]
  /** «Pantalla de acceso» de Ajustes: lo que esté escrito ahí manda en la portada sobre la misión nueva. */
  textosDeLaPortada: string[]
  /** La fecha de inicio que hay puesta (no viene en el archivo). */
  salida: string
  sinGuardar: boolean
  /** Lanza si no se puede bajar. */
  bajarCopia: () => Promise<unknown>
  onImportada: () => Promise<unknown>
  onAjustes: (seccion: string) => void
  onPanel: (panel: 'listos' | 'players') => void
}

const numero = (valor: number, decimales = 0) => valor.toLocaleString('es-ES', { maximumFractionDigits: decimales })
const jugadores = (n: number) => (n === 1 ? '1 jugador' : `${n} jugadores`)
const conPartida = (perfiles: AdminReactOverviewProfile[]) => perfiles.filter((perfil) => Number(perfil.level) > 0 || perfil.finished)

type Hecho = {
  leida: { mision: Mision; ensayo: Ensayo } | null
  resultado: Resultado | null
  /** Los jugadores tal y como estaban al sustituir la misión: después el nivel de alguno ya no dice que tenía partida. */
  porReiniciar: AdminReactOverviewProfile[]
  /** null = aún no se ha intentado. */
  reiniciados: number | null
  /** Lo que está haciendo ahora mismo, en palabras. */
  paso: string | null
}
const NADA: Hecho = { leida: null, resultado: null, porReiniciar: [], reiniciados: null, paso: null }
/** Ir a Ajustes desmonta este panel, y lo de «Antes de jugarla» se hace allí: al volver tiene que seguir la lista. */
let guardado = NADA
let avisar: ((hecho: Hecho) => void) | null = null
/** 30/12: fuera del componente: si se sale del panel a media importación, el resultado también se apunta. */
function anotar(cambio: Partial<Hecho>) {
  guardado = { ...guardado, ...cambio }
  avisar?.(guardado)
}
const setPaso = (paso: string | null) => anotar({ paso })

/** Pone los nodos y la historia de un archivo. La lógica, y el porqué del orden, en lib/importarMision.ts. */
export default function ImportarMisionPanel({
  profiles,
  textosDeLaPortada,
  salida,
  sinGuardar,
  bajarCopia,
  onImportada,
  onAjustes,
  onPanel,
}: Props) {
  const congelada = useCongelada()
  const [{ leida, resultado, porReiniciar, reiniciados, paso }, setHecho] = useState(guardado)
  useEffect(() => {
    avisar = setHecho
    setHecho(guardado)
    return () => {
      avisar = null
    }
  }, [])
  // El resultado sale arriba, y a «Sustituir la misión» se llega con la lista ya bajada.
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (resultado?.ok) panel.current?.scrollIntoView()
  }, [resultado])
  const [error, setError] = useState<string | null>(null)
  const [preguntando, setPreguntando] = useState<'importar' | 'reiniciar' | null>(null)

  const red = {
    leerNodos: () => fetchAdminStages(),
    guardarNodos: (stages: Mision['stages'], opciones: Parameters<typeof saveAdminStages>[2]) => saveAdminStages(undefined, stages, opciones),
    guardarAjustes: (config: Record<string, unknown>) => saveAdminConfig(undefined, config),
    leerAjustes: () =>
      fetchAdminReactOverview()
        .then((vista) => vista.config as Record<string, unknown> | undefined)
        .catch(() => undefined),
    bajarCopia,
    alPaso: setPaso,
  }

  async function elegir(evento: ChangeEvent<HTMLInputElement>) {
    const archivo = evento.target.files?.[0]
    if (!archivo) return
    anotar(NADA)
    setError(null)
    setPaso(`Comprobando ${archivo.name}…`)
    try {
      const mision = archivo.size > MAX_BYTES ? 'El archivo pesa demasiado para ser una misión.' : leerMision(await archivo.text())
      const ensayo = typeof mision === 'string' ? mision : await ensayar(mision, red)
      if (typeof mision === 'string' || typeof ensayo === 'string') setError(String(typeof mision === 'string' ? mision : ensayo))
      else anotar({ leida: { mision, ensayo } })
    } catch {
      setError('No se pudo leer el archivo.')
    } finally {
      setPaso(null)
    }
  }

  async function poner(soloAjustes = false) {
    if (!leida) return
    setPreguntando(null)
    anotar(soloAjustes ? { resultado: null } : { resultado: null, porReiniciar: profiles })
    const r = await importar(leida.mision, leida.ensayo, red, soloAjustes)
    // Con el panel ya al día: si no, al abrir un nodo o Ajustes salía la misión de antes.
    if (r.ok || r.aMedias) {
      setPaso('Poniendo el panel al día…')
      await onImportada()
    }
    setPaso(null)
    anotar({ resultado: r })
  }

  async function reiniciar() {
    setPreguntando(null)
    const sinHacer = await reiniciarATodos(porReiniciar, (hechos) => setPaso(`Reiniciando ${hechos + 1} de ${porReiniciar.length}…`))
    setPaso(null)
    anotar({ reiniciados: (reiniciados ?? 0) + porReiniciar.length - sinHacer.length, porReiniciar: sinHacer })
  }

  const puesta = Boolean(resultado?.ok)
  const aMedias = Boolean(resultado && !resultado.ok && resultado.aMedias)
  const bloqueo = congelada
    ? MOTIVO_CONGELADA
    : puesta || aMedias
      ? null
      : sinGuardar
        ? 'Hay cambios sin guardar en el panel. Guárdalos, o recarga la misión para descartarlos, antes de importar.'
        : operacionesPendientes().length
          ? 'Hay acciones sobre jugadores esperando cobertura. Deja que salgan antes de importar: se aplicarían a la misión nueva.'
          : null
  const empezados = conPartida(profiles).length
  const seguirian = conPartida(porReiniciar).length
  const inicio = describeLaunchState(salida)
  const portada = textosDeLaPortada
    .map((texto) => (texto || '').trim())
    .filter((texto) => texto && texto !== TEXTOS_POR_DEFECTO.login_subtitle)
  const nombre = String(leida?.mision.config.site_name || 'Misión sin nombre')
  const trae = leida ? contar(leida.mision.stages) : null

  return (
    <div className="fl-panel" ref={panel}>
      {puesta ? null : (
        <>
          <p className="fl-suelta">
            Sustituye los nodos, los juegos, el trazado y la historia por los de un archivo. No toca jugadores, equipos ni claves.
          </p>
          {bloqueo ? (
            <p className="fl-suelta" data-tono="aviso" role="note">
              {bloqueo}
            </p>
          ) : (
            <div className="fl-suelta">
              <input
                type="file"
                accept=".json,application/json"
                aria-label="Archivo de la misión"
                disabled={Boolean(paso)}
                // Se vacía al abrirlo, no al elegir: se puede repetir el mismo archivo, ya corregido, y se ve cuál está puesto.
                onClick={(evento) => (evento.currentTarget.value = '')}
                onChange={(evento) => void elegir(evento)}
              />
            </div>
          )}
        </>
      )}

      {error ? (
        <p className="fl-suelta" data-tono="error" role="alert">
          {error}
        </p>
      ) : null}

      {leida && trae && !puesta ? (
        <>
          <Grupo>{nombre}</Grupo>
          <Fila titulo="Nodos que entran" valor={trae.nodos} perezosa>
            {leida.mision.stages.map((nodo, i) => (
              <Fila
                key={String(nodo.id)}
                titulo={`${i + 1}. ${nodo.title || 'Sin título'}`}
                valor={getAdminGameForStage(String(nodo.type || ''), nodo.config as Record<string, unknown>).title}
              />
            ))}
          </Fila>
          <Fila titulo="Trazado" valor={trae.km ? `${numero(trae.km, 1)} km` : 'No lo trae'} tono={trae.km ? undefined : 'aviso'} />
          <Fila titulo="Regalos" valor={trae.regalos} />
          {trae.qr ? <Fila titulo="Pegatinas QR" valor={trae.qr} /> : null}
          {trae.fotos ? <Fila titulo="Nodos con foto" valor={trae.fotos} /> : null}
          {leida.mision.config.ui_lang ? <Fila titulo="Idioma" valor={leida.mision.config.ui_lang === 'gl' ? 'Galego' : 'Castellano'} /> : null}
          <Fila titulo="Prólogo" valor={leida.mision.config.prologue_body ? 'Lo trae' : 'No lo trae: se quita el de ahora'} />
          {leida.mision.faltan.length ? (
            <Fila titulo="Se queda como está" nota={`El archivo no trae ${leida.mision.faltan.join(', ')}`} />
          ) : null}

          <Grupo>Lo que hay ahora</Grupo>
          <Fila titulo="Nodos que se quitan" valor={leida.ensayo.nodosDeAhora} />
          {empezados ? (
            <Fila titulo="Con la partida empezada" nota="Podrás reiniciarlos al acabar" valor={jugadores(empezados)} tono="aviso" />
          ) : null}
          <Fila titulo="Fecha de inicio" nota={inicio.alImportar} valor={inicio.valor} tono={inicio.valor === 'En marcha' ? 'aviso' : inicio.tono} />

          {leida.ensayo.errores.length ? (
            <>
              <Grupo dato={leida.ensayo.errores.length}>Errores: así no se puede importar</Grupo>
              {leida.ensayo.errores.map(({ nodo, texto }, i) => (
                <Fila key={i} titulo={nodo} nota={<span data-tono="error">{texto}</span>} />
              ))}
            </>
          ) : null}
          {trae.desconocidos.length ? (
            <>
              <Grupo dato={trae.desconocidos.length}>Juegos que esta versión no tiene</Grupo>
              {trae.desconocidos.map((texto) => (
                <Fila key={texto} titulo={texto} nota="El jugador vería otro en su lugar" tono="aviso" />
              ))}
            </>
          ) : null}
          {leida.ensayo.juntos.length ? (
            <>
              <Grupo dato={leida.ensayo.juntos.length}>Nodos muy juntos</Grupo>
              {leida.ensayo.juntos.map((par) => (
                <Fila key={`${par.a}-${par.b}`} titulo={describirPar(par)} />
              ))}
            </>
          ) : null}
        </>
      ) : null}

      {resultado?.ok && trae ? (
        <>
          <p className="fl-suelta" data-tono={resultado.distinto.length || resultado.sinComprobar ? 'aviso' : 'bien'} role="status">
            {resultado.distinto.length
              ? `«${nombre}» está puesta, pero esto no ha quedado como en el archivo: ${resultado.distinto.join('; ')}.`
              : resultado.sinComprobar
                ? `«${nombre}» está puesta, pero se cortó la conexión antes de comprobarla. Míralo en el mapa.`
                : `«${nombre}» está puesta. Los ${trae.nodos} nodos, el trazado, los regalos y la historia han quedado igual que en el archivo.`}
          </p>
          <Grupo>Antes de jugarla</Grupo>
          {porReiniciar.length ? (
            <Fila
              titulo="Reiniciar a los jugadores"
              nota={
                reiniciados !== null
                  ? `Sin contestar, vuelve a intentarlo: ${porReiniciar.map((perfil) => perfil.display_name || perfil.id).join(', ')}`
                  : seguirian
                  ? `${jugadores(seguirian)} con la partida empezada: sin reiniciar, ${seguirian === 1 ? 'sigue' : 'siguen'} por el nodo en que ${seguirian === 1 ? 'iba' : 'iban'}`
                  : 'Así todos los móviles empiezan de cero con la misión nueva'
              }
              accion={
                <button type="button" className="fl-accion peligro" disabled={Boolean(paso)} onClick={() => setPreguntando('reiniciar')}>
                  Reiniciar
                </button>
              }
            />
          ) : null}
          {reiniciados ? <Fila titulo="Partidas de antes" valor={reiniciados === 1 ? '1 reiniciada' : `${reiniciados} reiniciadas`} tono="bien" /> : null}
          {portada.length ? (
            <Fila titulo="Textos de la portada" nota={`Son los de antes: «${portada.join('» · «')}»`} onPulsar={() => onAjustes('acceso')} />
          ) : null}
          <Fila titulo="Fecha de inicio" nota={inicio.alImportar} onPulsar={() => onAjustes('inicio')} />
          <Fila titulo="Red de caminos" nota="Prepárala para la zona nueva" onPulsar={() => onAjustes('red')} />
          <Fila titulo="Mapa 3D de la zona" nota="Prepáralo para la zona nueva" onPulsar={() => onAjustes('mapa3d')} />
          <Fila titulo="Precalentar mapa" nota="Para que los móviles lo bajen antes" onPulsar={() => onAjustes('precalentar')} />
          <Fila
            titulo="Móviles"
            nota="Que cada uno cierre la app y la abra con cobertura: así baja la misión y su mapa"
            onPulsar={() => onPanel('listos')}
          />
          <Fila titulo="Fotos y posiciones de antes" nota="Siguen guardadas y en el mapa hasta que las borres" onPulsar={() => onPanel('players')} />
          <Fila titulo="Importar otra misión" onPulsar={() => anotar(NADA)} />
        </>
      ) : null}

      {paso || (resultado && !resultado.ok) || (leida && !puesta && !bloqueo) ? (
        <div className="fl-pie">
          {paso ? <p role="status">{paso}</p> : null}
          {resultado && !resultado.ok ? (
            <p data-tono="error" role="alert">
              {resultado.mensaje}
            </p>
          ) : null}
          {leida && !puesta && !bloqueo ? (
            aMedias ? (
              <button type="button" className="fl-guardar" disabled={Boolean(paso)} onClick={() => void poner(true)}>
                Guardar la historia y el mapa
              </button>
            ) : (
              <button
                type="button"
                className="fl-guardar"
                disabled={Boolean(paso) || leida.ensayo.errores.length > 0}
                onClick={() => setPreguntando('importar')}
              >
                Sustituir la misión
              </button>
            )
          ) : null}
        </div>
      ) : null}

      {preguntando === 'importar' && leida && trae ? (
        <HojaDeConfirmacion
          titulo="¿Sustituir la misión?"
          intro={`Se quitan los ${leida.ensayo.nodosDeAhora} nodos de ahora y entran los ${trae.nodos} de «${nombre}». Antes se baja una copia de respaldo: importándola aquí vuelven los nodos y la historia; las partidas, no.`}
          textoConfirmar="Bajar la copia y sustituir"
          peligro
          onCancelar={() => setPreguntando(null)}
          onConfirmar={() => void poner()}
        />
      ) : null}
      {preguntando === 'reiniciar' ? (
        <HojaDeConfirmacion
          titulo={`¿Reiniciar a ${jugadores(porReiniciar.length)}?`}
          intro={`${porReiniciar.map((perfil) => perfil.display_name || perfil.id).join(', ')}: vuelven al primer nodo y pierden el tiempo y los objetos de la partida anterior. Sus fotos y el registro de la partida se quedan.`}
          textoConfirmar="Reiniciar"
          peligro
          onCancelar={() => setPreguntando(null)}
          onConfirmar={() => void reiniciar()}
        />
      ) : null}
    </div>
  )
}
