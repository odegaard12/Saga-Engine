/**
 * 29/12: «Importar misión» (Ajustes, junto a «Copia de respaldo»). Pone los nodos y la historia de un archivo preparado fuera.
 *
 * Del archivo sólo entran `stages` y siete ajustes; jugadores, equipos y claves ni se miran. Siempre en el mismo orden: leer →
 * ensayo en el servidor → (el organizador confirma) → copia de respaldo → nodos → historia y mapa → releer y comparar. Sin React y
 * con la red inyectada: tests/js/importar_mision.cjs.
 */
import type {
  AdminConfigSaveResponse,
  AdminRawStage,
  AdminReactOverviewStage,
  AdminSaveOptions,
  AdminSaveResponse,
  AdminStagesResponse,
} from './adminApi'
import { descartarOperacion, lanzarOperacion, nuevoOpId } from './accionesDeJugador'
import { readMapSettings, verifyMissionSettingsSaved } from './adminConfigVerify'
import { describeAdminError, traducirValidacion } from './adminErrors'
import { validateStagesBeforeSave } from './adminSaveChecks'
import { MENSAJE_CONFLICTO } from './adminSaveFlow'
import { NOMBRE_DE_ACCION } from './mensajesDelPanel'
import { persistenceJson } from './adminStagePersistence'
import { metrosEntre, type NodoCercano } from './nodosCercanos'
import { getRegistryGame } from '../../shared/gameRegistry'

type Registro = Record<string, unknown>

export type Mision = {
  stages: AdminRawStage[]
  config: Registro
  /** Ajustes que el archivo no trae y se quedan como están, en palabras. */
  faltan: string[]
}

export type Ensayo = {
  /** Huella de la misión que se va a sustituir: si cambia entretanto, el servidor no guarda. */
  revision?: string
  nodosDeAhora: number
  /** Con uno solo no se puede importar. */
  errores: Array<{ nodo: string; texto: string }>
  juntos: NodoCercano[]
}

export type Resultado =
  | {
      ok: true
      /** Lo que el servidor no dejó igual que en el archivo (vacío = todo igual). */
      distinto: string[]
      /** Está puesta, pero se cortó la conexión al releerla. */
      sinComprobar: boolean
    }
  | { ok: false; mensaje: string; /** Los nodos ya están puestos: sólo falta la historia y el mapa. */ aMedias: boolean }

export type Red = {
  leerNodos: () => Promise<AdminStagesResponse>
  guardarNodos: (stages: AdminRawStage[], opciones: AdminSaveOptions) => Promise<AdminSaveResponse>
  guardarAjustes: (config: Registro) => Promise<AdminConfigSaveResponse>
  leerAjustes: () => Promise<Registro | undefined>
  /** Lanza si no se puede bajar. */
  bajarCopia: () => Promise<unknown>
  alPaso?: (texto: string) => void
}

/** Más que esto no es una misión (la copia de respaldo, con todas las fotos, no llega). */
export const MAX_BYTES = 40 * 1024 * 1024

/** Los campos, con palabras. */
const CAMPOS: Record<string, string> = {
  title: 'el título',
  content: 'el texto',
  type: 'el juego',
  minigame: 'el juego',
  config: 'los ajustes del juego',
  messages: 'las pistas',
  lat: 'la posición',
  lon: 'la posición',
  radius: 'el radio',
  route_track: 'el trazado',
  route_via: 'el trazado',
  qr_payload: 'la pegatina QR',
  physical_qr: 'la pegatina QR',
  site_name: 'el nombre',
  ui_lang: 'el idioma',
  prologue_title: 'el prólogo',
  prologue_subtitle: 'el prólogo',
  prologue_body: 'el prólogo',
  map_center: 'el centro del mapa',
  map_zoom: 'el zoom',
}
const enPalabras = (campos: string[]) => [...new Set(campos.map((campo) => CAMPOS[campo] ?? campo))]

const registro = (valor: unknown): Registro =>
  valor && typeof valor === 'object' && !Array.isArray(valor) ? (valor as Registro) : {}

/** La misión del archivo, o por qué no vale. Admite también la copia de respaldo: es la vuelta atrás. */
export function leerMision(texto: string): Mision | string {
  let archivo: Registro
  try {
    archivo = registro(JSON.parse(texto))
  } catch {
    return 'El archivo no se puede leer: no es un JSON o está cortado.'
  }
  if (archivo.format !== 'saga-mision' && archivo.format !== 'saga-backup') return 'Este archivo no es una misión de SAGA.'
  const stages = Array.isArray(archivo.stages) ? (archivo.stages as AdminRawStage[]) : []
  if (!stages.length) return 'El archivo no trae ningún nodo.'
  const malo = stages.findIndex((nodo) => (registro(nodo).id ?? '') === '')
  if (malo >= 0) return `El nodo ${malo + 1} del archivo no tiene identificador.`

  const cfg = registro(archivo.config)
  const faltan: string[] = []
  // El prólogo va con la misión: si el archivo no lo trae, se quita el de la anterior.
  const config: Registro = {
    prologue_title: String(cfg.prologue_title ?? ''),
    prologue_subtitle: String(cfg.prologue_subtitle ?? ''),
    prologue_body: String(cfg.prologue_body ?? ''),
  }
  const nombre = String(cfg.site_name ?? '').trim()
  if (nombre) config.site_name = nombre
  else faltan.push('el nombre')
  if (cfg.ui_lang === 'es' || cfg.ui_lang === 'gl') config.ui_lang = cfg.ui_lang
  else faltan.push('el idioma')
  const [lat, lon] = Array.isArray(cfg.map_center) ? cfg.map_center : []
  const mapa = readMapSettings({
    map_center_lat: String(lat ?? ''),
    map_center_lon: String(lon ?? ''),
    map_zoom: String(cfg.map_zoom ?? ''),
  })
  if (mapa.error) return mapa.error
  if (mapa.center) config.map_center = mapa.center
  else faltan.push('el centro del mapa')
  if (mapa.zoom) config.map_zoom = mapa.zoom
  else faltan.push('el zoom')
  return { stages, config, faltan }
}

/** Lo que trae, contado: para reconocer el archivo antes de guardar nada. */
export function contar(stages: AdminRawStage[]) {
  const puntos = stages
    .flatMap((nodo) => (Array.isArray(nodo.route_track) ? (nodo.route_track as unknown[]) : []))
    .map((p) => (Array.isArray(p) ? { lat: Number(p[0]), lon: Number(p[1]) } : (p as { lat: number; lon: number })))
    .filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon))
  const con = (campo: string) =>
    stages.filter((nodo) => nodo[campo] || registro(nodo.config)[campo] || registro(registro(nodo.minigame).config)[campo]).length
  return {
    nodos: stages.length,
    km: puntos.slice(1).reduce((suma, punto, i) => suma + metrosEntre(puntos[i], punto), 0) / 1000,
    regalos: con('reward_item_id'),
    qr: con('qr_payload'),
    fotos: stages.filter((nodo) => JSON.stringify(nodo).includes('"data:image/')).length,
    /** Juegos que esta versión no tiene: el servidor los acepta y el jugador vería otro en su lugar. */
    desconocidos: stages.flatMap((nodo, i) => {
      const juego = registro(nodo.config).game_id || registro(registro(nodo.minigame).config).game_id
      return juego && !getRegistryGame(juego) ? [`${i + 1}. ${nodo.title || 'Sin título'}: ${String(juego)}`] : []
    }),
  }
}

/** Pregunta al servidor sin guardar nada. Devuelve el motivo si no se pudo ni preguntar. */
export async function ensayar(mision: Mision, red: Red): Promise<Ensayo | string> {
  const ahora = await red.leerNodos()
  if (ahora.status !== 'ok' || !ahora.stages) return ahora.message || 'No se pudo leer la misión que hay en el servidor.'
  const r = await red.guardarNodos(mision.stages, { stagesRevision: ahora.stages_revision, dryRun: true })
  if (r.status === 'conflict') return MENSAJE_CONFLICTO
  if (r.status !== 'ok' && !r.errors?.length) return r.message || 'El servidor no ha contestado al ensayo.'
  if (r.status === 'ok' && r.dry_run !== true) return 'El servidor no ha hecho el ensayo. Recarga el panel antes de seguir.'
  const errores = (r.errors ?? []).map(({ index, field, detail }) => {
    const nodo = typeof index === 'number' ? mision.stages[index] : undefined
    const texto = traducirValidacion(String(detail || 'no válido'))
    return {
      nodo: nodo ? `Nodo ${Number(index) + 1} · ${nodo.title || 'sin título'}` : 'Misión',
      texto: texto === detail && field ? `${field}: ${texto}` : texto,
    }
  })
  const orden = validateStagesBeforeSave(mision.stages as unknown as AdminReactOverviewStage[])
  if (orden) errores.push({ nodo: 'Misión', texto: orden })
  return {
    revision: ahora.stages_revision,
    nodosDeAhora: ahora.stages.length,
    errores,
    juntos: r.nodos_cercanos ?? [],
  }
}

/** Qué nodos no han quedado como en el archivo. De las fotos sólo se mira que sigan: el servidor les quita los metadatos. */
export function diferencias(enviados: AdminRawStage[], guardados: AdminRawStage[]): string[] {
  if (enviados.length !== guardados.length) return [`iban ${enviados.length} nodos y hay ${guardados.length}`]
  const comparable = (valor: unknown) => persistenceJson(valor).replace(/"data:image\/[^"]*"/g, '"foto"')
  return enviados.flatMap((nodo, i) => {
    const campos = [...new Set([...Object.keys(nodo), ...Object.keys(guardados[i])])].filter(
      (campo) => comparable(nodo[campo]) !== comparable(guardados[i][campo])
    )
    return campos.length ? [`nodo ${i + 1} (${enPalabras(campos).join(', ')})`] : []
  })
}

/**
 * Pone a cero a los jugadores, de uno en uno, y devuelve los que faltan. Si se corta la red se para ahí, y ese reinicio NO se
 * queda esperando en la cola: saldría solo al volver la cobertura, con la ruta ya empezada.
 */
export async function reiniciarATodos<P extends { id: string }>(perfiles: P[], alPaso: (hechos: number) => void): Promise<P[]> {
  const faltan: P[] = []
  for (const [i, perfil] of perfiles.entries()) {
    alPaso(i)
    const opId = nuevoOpId()
    const { estado } = await lanzarOperacion({
      opId,
      tipo: 'perfil',
      profileId: perfil.id,
      accion: 'reset_profile',
      cuerpo: { profile_id: perfil.id, action: 'reset_profile' },
      etiqueta: NOMBRE_DE_ACCION.reset_profile,
    })
    if (estado === 'pendiente') {
      descartarOperacion(opId)
      return [...faltan, ...perfiles.slice(i)]
    }
    if (estado === 'rechazada') faltan.push(perfil)
  }
  return faltan
}

/** Lo de verdad. `soloAjustes`: los nodos ya se guardaron y se reintenta lo que faltó. */
export async function importar(mision: Mision, ensayo: Ensayo, red: Red, soloAjustes = false): Promise<Resultado> {
  const nada = (motivo: string): Resultado => ({ ok: false, aMedias: false, mensaje: `No se ha cambiado nada. ${motivo}` })
  let llegaron = true

  if (!soloAjustes) {
    red.alPaso?.('Bajando la copia de respaldo…')
    try {
      await red.bajarCopia()
    } catch (err) {
      return nada(`No se pudo bajar la copia de respaldo: ${describeAdminError(err, 'cargar')}`)
    }

    red.alPaso?.('Guardando los nodos…')
    const r = await red.guardarNodos(mision.stages, {
      stagesRevision: ensayo.revision,
      aceptarNodosEncima: ensayo.juntos.some((par) => par.encima),
    })
    if (r.status === 'conflict') return nada('Otra persona acaba de guardar la misión. Vuelve a elegir el archivo.')
    if (r.status !== 'ok' && r.httpStatus && r.httpStatus >= 400 && r.httpStatus < 500) return nada(r.message || 'El servidor no ha guardado los nodos.')

    llegaron = r.status === 'ok'
  }

  // Si se perdió la respuesta (o la pisó un 5xx del camino) no se sabe si llegó a guardar: lo dice la relectura. 30/12: también al
  // reintentar sólo los ajustes: salía «todo bien» sin repetir lo que no había quedado como en el archivo.
  red.alPaso?.('Comprobando los nodos…')
  const leidos = await red.leerNodos()
  const hay = leidos.status === 'ok' ? leidos.stages : undefined
  if (!llegaron && !hay)
    return {
      ok: false,
      aMedias: false,
      mensaje: 'Se cortó la conexión y no se sabe si los nodos se guardaron. Cuando haya red, vuelve a elegir el archivo: repetirlo no estropea nada.',
    }
  if (!llegaron && leidos.stages_revision === ensayo.revision) return nada('Se cortó la conexión: inténtalo otra vez.')
  const distinto = hay ? diferencias(mision.stages, hay) : []

  red.alPaso?.('Guardando la historia y el mapa…')
  const c = await red.guardarAjustes(mision.config)
  if (c.status !== 'ok')
    return { ok: false, aMedias: true, mensaje: `Los nodos ya están puestos, pero la historia y el mapa no. ${c.message || ''}`.trim() }
  const vistos = await red.leerAjustes()
  return {
    ok: true,
    sinComprobar: !hay || !vistos,
    distinto: [...distinto, ...(vistos ? enPalabras(verifyMissionSettingsSaved(mision.config, vistos)) : [])],
  }
}
