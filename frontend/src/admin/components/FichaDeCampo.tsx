import { Suspense, useState } from 'react'
// 28/12: si una pieza no se puede bajar (sin red), falla ella y no el panel entero.
import { lazySeguro as lazy } from '../../shared/lazySeguro'
import type { AdminPerfilEnVivo, AdminReactOverviewStage } from '../lib/adminApi'
import type { Operacion } from '../lib/accionesDeJugador'
import { etiquetaDeSegundos } from '../lib/ajusteDeTiempo'
import { chipsDeJugador, entregaDeNodo } from '../lib/estadoDeJugador'
import { saldoDeEstrellas } from '../lib/estrellasEnCache'
import type { TiempoDeSalto } from '../lib/mensajesDelPanel'
import { savedFallbackCode } from '../lib/stageFields'
import { Fila, Grupo } from './Fila'
import Deshacer from './Deshacer'
import FotoDeJugador from './FotoDeJugador'
import { objetosDeNodo } from '../lib/objetosDeNodo'
import { antiguedadDeLaSenalS, textoDeAntiguedad } from '../lib/estadoEnVivo'
import { textoPorSubir } from '../lib/porSubir'
import HojaDeConfirmacion from './HojaDeConfirmacion'

// La hoja «Dar…» (buscador + accesorios + estrellas) solo se descarga al abrirla: no pesa en el panel.
const HojaDar = lazy(() => import('./HojaDar'))
const IncidenciasDeLaApp = lazy(() => import('./IncidenciasDeLaApp'))

/** Lo que acompaña a una acción sobre el jugador (ver `runPlayerProfileAction` en AdminApp). */
export type ExtraDeAccion = {
  /** Ya se confirmó en una hoja: no preguntar otra vez con `window.confirm`. */
  confirmado?: boolean
  tiempo_modo?: TiempoDeSalto['modo']
  tiempo_ms?: number
  /** 24/11: con `tiempo_modo: 'nodo'`, el nodo al que se apunta (si el jugador ya va por otro, el servidor no lo aplica). */
  nodo_id?: string
}

export type ExtraDeAjuste = {
  confirmado?: boolean
  /** «Deshacer» durante este tiempo (ms) antes de enviar. */
  retenerMs?: number
}

type ItemDeMochila = { item_id?: string; label?: string; quantity?: number }

type Props = {
  profileId: string
  nombre: string
  nivel: number
  total: number
  terminado: boolean
  stages: AdminReactOverviewStage[]
  vivo?: AdminPerfilEnVivo
  serverTs: number | null
  /** Segundos de antigüedad de los datos si ya son viejos (sin red): la ficha no dice «En vivo». */
  datosViejosS?: number | null
  tiempoTotalMs?: number | null
  inventario: ItemDeMochila[]
  /** Hay una acción de este jugador en curso. */
  ocupado: boolean
  /** Lo que ha pasado con la última acción: error, «sin enviar» o guardado. */
  aviso: { tipo: 'error' | 'espera' | 'ok'; texto: string } | null
  pendientes: Operacion[]
  onAccion: (accion: string, extra?: ExtraDeAccion) => void
  onAjustar: (segundos: number, motivo: string, extra?: ExtraDeAjuste) => void
  /** El ajuste de tiempo libre (cifra y motivo escritos a mano), plegado bajo «Otras acciones». */
  ajusteLibre: React.ReactNode
  /** Los avisos del antitrampa de este jugador, justo debajo de las cuatro acciones (panel de campo). */
  trasAcciones?: React.ReactNode
  /** 7/12: su foto de perfil (URL del panel, '' sin foto) para poder cambiarla o quitarla desde la ficha. */
  foto?: string
  fotoBloqueada?: boolean
}

type Confirmacion =
  | { accion: 'level_next' }
  | { accion: 'level_prev' }
  | { accion: 'mark_finished' }
  | { accion: 'reset_profile' }
  | { accion: 'restore_node' }
  | { accion: 'clear_inventory' }
  | { accion: 'remove_item'; itemId: string; etiqueta: string }
  | { accion: 'give_item'; itemId: string; etiqueta: string }

const PLAZO_DESHACER_MS = 6000

/** Segundos que lleva en su nodo actual según el panel (null si no se sabe). */
function segundosEnElNodo(
  vivo: AdminPerfilEnVivo | undefined,
  serverTs: number | null
): number | null {
  const desde = Number(vivo?.en_nodo_desde)
  return vivo && !vivo.finished && serverTs && Number.isFinite(desde) && desde > 0
    ? Math.max(0, serverTs - desde)
    : null
}

/** Lo que se sabe de la cobertura de su móvil (8/12), en una frase. */
function fraseDeCobertura(vivo: AdminPerfilEnVivo | undefined, serverTs: number | null): string {
  if (!vivo) return 'Su móvil todavía no ha avisado.'
  const subir = textoPorSubir(vivo.por_subir)
  if (subir) return `Tiene ${subir}: están guardados en su móvil y suben solos cuando vuelva la cobertura.`
  const edad = textoDeAntiguedad(antiguedadDeLaSenalS(vivo.pos_at ?? vivo.last_seen ?? null, serverTs))
  if (!edad) return 'No ha mandado su posición. No tiene avances pendientes de subir.'
  return `${edad === 'ahora' ? 'Con señal ahora' : `Última señal ${edad}`}. No tiene avances pendientes de subir.`
}

/**
 * La ficha de un jugador. 28/12: en filas, y ordenada por lo que hace falta cuando alguien se queda parado en la ruta: las
 * cuatro acciones de siempre a un toque, después lo que lo desatasca en ESTE nodo (el objeto que le falta, el código para
 * dictárselo por teléfono, su cobertura) y lo demás plegado. Lo reversible se aplica y deja «Deshacer» 6 s; lo que mueve
 * al jugador pregunta qué se le da y qué tiempo cuesta. Sin red todo va a la cola.
 */
export default function FichaDeCampo(props: Props) {
  const {
    profileId,
    nombre,
    nivel,
    total,
    terminado,
    stages,
    vivo,
    serverTs,
    datosViejosS,
    tiempoTotalMs,
    inventario,
    ocupado,
    aviso,
    pendientes,
    onAccion,
    onAjustar,
    ajusteLibre,
    trasAcciones,
    foto = '',
    fotoBloqueada = false,
  } = props
  const [confirmando, setConfirmando] = useState<Confirmacion | null>(null)
  const [dando, setDando] = useState(false)

  const stage = stages[nivel]
  const siguiente = stages[nivel + 1]
  const chips = chipsDeJugador({
    vivo,
    serverTs,
    terminado,
    datosViejosS,
    tiempoTexto:
      tiempoTotalMs && tiempoTotalMs > 0 ? etiquetaDeSegundos(tiempoTotalMs / 1000) : undefined,
    estrellas: saldoDeEstrellas(profileId),
  })
  const aLaVez = ocupado
  const minutos = Math.floor((segundosEnElNodo(vivo, serverTs) ?? 0) / 60)
  const { pide, pideId, da } = stage ? objetosDeNodo(stage) : { pide: '', pideId: '', da: '' }
  const falta = Boolean(pideId) && !inventario.some((i) => String(i.item_id || '') === pideId)
  const codigo = savedFallbackCode(stage)

  function confirmar(c: Confirmacion, tiempo: TiempoDeSalto) {
    setConfirmando(null)
    const extra: ExtraDeAccion = { confirmado: true }
    if (c.accion === 'level_next' || c.accion === 'mark_finished') {
      extra.tiempo_modo = tiempo.modo
      if (tiempo.modo === 'cifra' || tiempo.modo === 'nodo') extra.tiempo_ms = tiempo.ms
      if (tiempo.modo === 'nodo' && stage?.id != null) extra.nodo_id = String(stage.id)
    }
    onAccion(
      c.accion === 'remove_item' || c.accion === 'give_item' ? `${c.accion}:${c.itemId}` : c.accion,
      extra
    )
  }

  function hojaDe(c: Confirmacion) {
    switch (c.accion) {
      case 'level_next':
        return {
          titulo: 'Un nodo adelante',
          intro: `${nombre} pasa del nodo ${nivel + 1} al ${nivel + 2}${siguiente?.title ? ` · ${siguiente.title}` : ''}. Lo verá en su móvil al reconectar.`,
          entrega: entregaDeNodo(stage),
          avisos: [] as string[],
          conTiempo: true,
          // 24/11: en un nodo con juego se apunta el tiempo que tardó (como si lo hubiera superado), no una penalización.
          tiempoDeNodo: stage?.lleva_tiempo
            ? {
                nombre: String(stage.title || `nodo ${nivel + 1}`),
                enNodoS: segundosEnElNodo(vivo, serverTs),
              }
            : undefined,
          texto: 'Pasar de nodo',
        }
      case 'level_prev':
        return {
          titulo: 'Un nodo atrás',
          intro: `${nombre} vuelve del nodo ${nivel + 1} al ${Math.max(1, nivel)}. Tendrá que volver a hacerlo: se borra el tiempo que tenga en ese nodo.`,
          entrega: [] as string[],
          avisos: [] as string[],
          conTiempo: false,
          texto: 'Volver un nodo',
        }
      case 'mark_finished':
        return {
          titulo: 'Terminar partida',
          intro: `${nombre} termina la partida ahora${
            total - nivel > 1
              ? ` (le quedaban ${total - nivel} nodos)`
              : total - nivel === 1
                ? ' (le quedaba 1 nodo)'
                : ''
          }.`,
          entrega: stages.slice(nivel).flatMap((s) => entregaDeNodo(s)),
          avisos: [] as string[],
          conTiempo: true,
          texto: 'Terminar partida',
        }
      case 'reset_profile':
        return {
          titulo: `Reiniciar la partida de ${nombre}`,
          intro: 'Vuelve al primer nodo y pierde sus tiempos. No se puede deshacer.',
          entrega: [] as string[],
          avisos: [] as string[],
          conTiempo: false,
          texto: 'Reiniciar partida',
          peligro: true,
        }
      case 'restore_node':
        return {
          titulo: 'Restaurar nodo',
          intro: `${nombre} baja un nodo y se le quita el tiempo que gastó en él y su penalización.`,
          entrega: [] as string[],
          avisos: [] as string[],
          conTiempo: false,
          texto: 'Restaurar nodo',
        }
      case 'clear_inventory':
        return {
          titulo: 'Vaciar la mochila',
          intro: `Se quitan todos los objetos de la mochila de ${nombre}.`,
          entrega: [] as string[],
          avisos: [] as string[],
          conTiempo: false,
          texto: 'Vaciar mochila',
          peligro: true,
        }
      case 'give_item':
        return {
          titulo: `Dar «${c.etiqueta}»`,
          intro: `Se le da ese objeto a ${nombre}. Lo verá en su mochila al reconectar.`,
          entrega: [] as string[],
          avisos: [] as string[],
          conTiempo: false,
          texto: 'Dar',
        }
      default:
        return {
          titulo: `Quitar «${c.etiqueta}»`,
          intro: `Se le quita ese objeto a ${nombre}.`,
          entrega: [] as string[],
          avisos: [] as string[],
          conTiempo: false,
          texto: 'Quitar',
          peligro: true,
        }
    }
  }

  const hoja = confirmando ? hojaDe(confirmando) : null

  return (
    <div className="r8-ficha fl-panel">
      <p className="ficha-situacion" aria-label={`Estado de ${nombre}`}>
        {chips.map((chip) => (
          <span key={chip.clave} data-tono={chip.tono}>
            {chip.texto}
          </span>
        ))}
      </p>

      {aviso ? (
        <p className={`r8-estado ${aviso.tipo}`} role={aviso.tipo === 'error' ? 'alert' : 'status'}>
          {aviso.texto}
        </p>
      ) : null}

      <section className="campo-acciones" aria-label="Acciones">
        <div className="campo-cuatro">
          {[60, 30].map((segundos) => (
            <button
              key={segundos}
              type="button"
              disabled={aLaVez}
              onClick={() => onAjustar(segundos, '', { confirmado: true, retenerMs: PLAZO_DESHACER_MS })}
            >
              <strong>{segundos === 60 ? '+1 min' : '+30 s'}</strong>
              <small>a su tiempo</small>
            </button>
          ))}
          <button
            type="button"
            disabled={aLaVez || (!terminado && nivel <= 0)}
            onClick={() => setConfirmando({ accion: 'level_prev' })}
          >
            <strong>{terminado ? '‹ Reabrir' : `‹ Nodo ${Math.max(1, nivel)}`}</strong>
            <small>{terminado ? 'el último nodo' : 'nodo atrás'}</small>
          </button>
          <button
            type="button"
            disabled={aLaVez || terminado}
            onClick={() => setConfirmando({ accion: 'level_next' })}
          >
            <strong>{terminado ? 'Terminó' : nivel + 1 >= total ? 'Final ›' : `Nodo ${nivel + 2} ›`}</strong>
            <small>{terminado ? 'la ruta' : 'nodo adelante'}</small>
          </button>
        </div>
        <Deshacer pendientes={pendientes} jugador={profileId} />
        {trasAcciones}
      </section>

      {stage && !terminado ? (
        <>
          <Grupo dato={minutos > 0 ? `lleva ${minutos} min` : undefined}>
            Si está atascado en {String(stage.title || `el nodo ${nivel + 1}`)}
          </Grupo>
          {pide || da ? (
            <Fila
              titulo={falta ? `Le falta ${pide}` : 'Objetos de este nodo'}
              nota={`Aquí pide: ${pide ? pide + (falta ? '' : ' (ya lo tiene)') : 'nada'} · Da: ${da || 'nada'}`}
              tono={falta ? 'aviso' : undefined}
              accion={
                falta ? (
                  <button
                    type="button"
                    className="fl-accion verde"
                    disabled={aLaVez}
                    aria-label={`Dar ${pide} a ${nombre}`}
                    onClick={() => setConfirmando({ accion: 'give_item', itemId: pideId, etiqueta: pide })}
                  >
                    Dar
                  </button>
                ) : undefined
              }
            />
          ) : null}
          <Fila
            titulo="Código de respaldo"
            nota={
              codigo
                ? 'Díctaselo: lo escribe en «Escribir el código» y pasa el nodo, también sin cobertura.'
                : 'Este nodo no tiene. Pásale el nodo con «nodo adelante».'
            }
            valor={codigo ? <span className="ficha-codigo">{codigo}</span> : 'No hay'}
          />
          <Fila etiqueta="Cobertura" titulo="Cobertura" nota={fraseDeCobertura(vivo, serverTs)} />
          <Fila titulo="Fallos de su app" nota="Lo que registró su móvil y el tiempo que perdió por ello" perezosa>
            <Suspense fallback={<p className="fl-nota" role="status">Cargando…</p>}>
              <IncidenciasDeLaApp key={profileId} de={profileId} />
            </Suspense>
          </Fila>
        </>
      ) : null}

      <Grupo>Sus cosas</Grupo>
      <Fila titulo="Dar o quitar…" nota="Objetos, accesorios y estrellas, con buscador" onPulsar={() => setDando(true)} deshabilitada={aLaVez} />
      <Fila titulo="Mochila" valor={inventario.length || 'Vacía'}>
        {inventario.length === 0 ? <p className="fl-nota">No lleva nada.</p> : null}
        {inventario.map((item, i) => {
          const etiqueta = String(item.label || item.item_id || 'objeto')
          return (
            <Fila
              key={`${item.item_id}-${i}`}
              titulo={etiqueta}
              valor={Number(item.quantity) > 1 ? `× ${item.quantity}` : undefined}
              accion={
                <button
                  type="button"
                  className="fl-accion"
                  disabled={aLaVez || !item.item_id}
                  aria-label={`Quitar ${etiqueta} a ${nombre}`}
                  onClick={() => setConfirmando({ accion: 'remove_item', itemId: String(item.item_id), etiqueta })}
                >
                  Quitar
                </button>
              }
            />
          )
        })}
      </Fila>
      <Fila titulo="Foto de perfil" valor={foto ? undefined : 'Sin foto'} perezosa>
        <FotoDeJugador profileId={profileId} nombre={nombre} foto={foto} bloqueada={fotoBloqueada} />
      </Fila>
      <Fila titulo="Otras acciones" nota="Restaurar, terminar, reiniciar o ajustar su tiempo a mano">
        <Fila
          titulo="Restaurar nodo"
          nota="Baja un nodo y quita su tiempo y su penalización"
          onPulsar={() => setConfirmando({ accion: 'restore_node' })}
          deshabilitada={aLaVez || nivel <= 0}
        />
        <Fila
          titulo="Terminar partida"
          nota="La da por acabada ahora"
          onPulsar={() => setConfirmando({ accion: 'mark_finished' })}
          deshabilitada={aLaVez || terminado}
        />
        <Fila
          titulo="Reiniciar partida"
          nota="Vuelve al primer nodo y pierde sus tiempos"
          onPulsar={() => setConfirmando({ accion: 'reset_profile' })}
          deshabilitada={aLaVez}
        />
        {inventario.length > 0 ? (
          <Fila
            titulo="Vaciar mochila"
            nota="Quita todos los objetos"
            onPulsar={() => setConfirmando({ accion: 'clear_inventory' })}
            deshabilitada={aLaVez}
          />
        ) : null}
        {ajusteLibre}
      </Fila>

      {confirmando && hoja ? (
        <HojaDeConfirmacion
          titulo={hoja.titulo}
          intro={hoja.intro}
          entrega={hoja.entrega}
          avisos={hoja.avisos}
          conTiempo={hoja.conTiempo}
          tiempoDeNodo={'tiempoDeNodo' in hoja ? hoja.tiempoDeNodo : undefined}
          textoConfirmar={hoja.texto}
          peligro={'peligro' in hoja ? hoja.peligro : false}
          onCancelar={() => setConfirmando(null)}
          onConfirmar={(tiempo) => confirmar(confirmando, tiempo)}
        />
      ) : null}

      {dando ? (
        <Suspense fallback={null}>
          <HojaDar
            profileId={profileId}
            nombre={nombre}
            nivel={nivel}
            stages={stages}
            enMochila={inventario.map((i) => String(i.item_id || ''))}
            onDarObjeto={(itemId) => onAccion(`give_item:${itemId}`, { confirmado: true })}
            onCerrar={() => setDando(false)}
          />
        </Suspense>
      ) : null}
    </div>
  )
}
