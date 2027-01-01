import type { PlayerGamePayload, PlayerStage, PublicConfig } from '../../types/player'
import { configDeApertura, fetchFieldProofs, fetchPlayerGame } from '../../shared/api'
import { getCachedPublicConfig } from '../../shared/offlinePublicConfig'
import { esErrorDeCuota, pedirAlmacenamientoPersistente } from './almacenamiento'
import { obtenerConfigDeLaMision } from './configDeMision'
import {
  cacheCarasDelGrupo,
  avisoDeCalidadCompleta,
  cacheFieldProofAssets,
  cacheFieldProofs,
  carasDelGrupoQueFaltan,
  olvidarFotosRetiradas,
  urlsDeCarasDelGrupo,
} from './fieldProofCache'
import {
  comprobarMapaGuardado,
  crearAvanceDelMapa,
  fijarVersionDeRedDeCaminos,
  mapaContadoHacePoco,
  fijarVersionDelMapa3d,
  prefetchMissionMapTiles,
} from './mapTileCache'
import {
  conAvancesPendientes,
  getStoredMissionPack,
  listarPacksGuardados,
  podarColaSubida,
  reponerRecibos,
  saveMissionPack,
  type MissionPack,
} from './missionPack'
import { contarAvancesPendentes, subir } from './cola'
import { combinarConGuardado, pedirPartidaCompleta, pedirPartidaLigera } from './missionSync'
import {
  ESPERAS_DE_REINTENTO_MS,
  PARON_DE_PARTE_MS,
  PARTES,
  comprobarPartes,
  algunaFallo,
  descargarPartes,
  hayQueBajar,
  partesSinCompletar,
  puedeEntrarSola,
  reabrirFallidas,
  type AvanceDeParte,
  type EstadoDeCarga,
  type ParteDeCarga,
  type ParteId,
} from './motorDeCarga'
import { aspectoDe } from '../avatares3d/mixamo/catalogo'
import { urlDeAgarre, urlDeAnimaciones, urlDePersonaje } from '../avatares3d/mixamo/rutas'
import { descargarPaquetesDelJugador, verificarPaquetesDelJugador } from './pwaShell'
import { registrarHoraDelServidor } from './relojDelServidor'
import { notarRedLenta } from './redEstado'
import { recargarCuandoSeaSeguro } from './recargaSegura'
import { esperarAQueSePuedaBajar, esperarOReanudar, noSePuedeBajarAhora, ultimoLatidoDeRed } from './peticiones'
import { programarParte } from './parteDePreparacion'
import { aplicarResetDelServidor } from './reseteoDelServidor'
import { getLocale } from '../../i18n'
import { textosDePantallasDe } from '../components/textosDePantallas'

/** Lo que dice cada parte, en el idioma de ahora (22/11: antes sólo en castellano). */
const tx = () => textosDePantallasDe(getLocale()).cargaCompleta
import {
  esConfigDeRespaldo,
  evaluarLoGuardado,
  evaluarMision,
  mantenerNivel,
  paqueteCompleto,
  reconciliacionDelNivel,
  revisionDelServidor,
  type EstadoDeLoGuardado,
} from './revisiones'

/**
 * La comprobación y la descarga de TODO lo que el móvil necesita para jugar sin
 * cobertura: la aplicación, la misión del jugador y el mapa de su ruta.
 *
 * Se hace en dos sitios, con este mismo código:
 *
 *  - al ENTRAR (login o reabrir), con cobertura: una comprobación de lo que hay
 *    frente a lo último publicado; si algo falta o ha cambiado, pantalla de
 *    carga con una barra por parte, y no se entra hasta tenerlo. Si nada cambió,
 *    se entra sin pantalla.
 *  - en «Prepararse», días antes de la salida: la misma comprobación y la misma
 *    descarga en la misma pantalla, más los permisos.
 *
 * Y NADA más baja cosas mientras se juega.
 */

export type ModoDeCarga = 'entrada' | 'preparacion'

export interface OpcionesDeCarga {
  modo: ModoDeCarga
  /** Ruta de la página del jugador (`/player/NOMBRE`), para comprobar el shell. */
  playerUrl: string
  /**
   * Cada cambio del estado de la carga. `null` = todavía no hay nada que enseñar
   * por partes (pantalla neutra, con `detalle`).
   */
  alCambiar(estado: EstadoDeCarga | null, detalle: string): void
  /**
   * Se sabe cuál es la configuración de la misión (el tema, sobre todo). Sale en
   * cuanto llega, antes de bajar nada: la carga puede durar minutos la primera
   * vez, y no puede pasársela entera con el tema equivocado.
   */
  alConocerConfig?(config: PublicConfig): void
  /** La pantalla ya no está (cambió de jugador, se desmontó). */
  cancelado(): boolean
  /** El jugador pulsó «Entrar igualmente». */
  entrarIgualmente(): boolean
  /**
   * Cuántas veces ha pulsado «Reintentar». Cada vez que sube, se vuelve a
   * intentar lo que falló. Sólo en la entrada: «Prepararse» reintenta volviendo
   * a llamar a `cargarTodo`.
   */
  reintentos?(): number
  /** La partida que se ve ahora mismo, para no hacer retroceder el nivel. */
  payloadEnPantalla(): PlayerGamePayload | null
  /** 09/12: sólo para pruebas: tiempo sin avance tras el que una parte se da por atascada (ver `PARON_DE_PARTE_MS`). */
  paronMs?: number
  /** 09/12: sólo para pruebas: esperas entre reintentos automáticos (por defecto `ESPERAS_DE_REINTENTO_MS`). */
  esperasDeReintentoMs?: readonly number[]
}

export interface ResultadoDeCarga {
  /** El servidor contestó. */
  cobertura: boolean
  /** La partida con la que entrar (o con la que seguir, en «Prepararse»). */
  payload: PlayerGamePayload | null
  config: PublicConfig | null
  /** La configuración es de ahora (no una copia guardada). */
  configFresca: boolean
  /** Hora del móvil (ms) a la que llegó la configuración, si fue ahora. */
  configRecibidaEn: number | null
  huboReset: boolean
  /** Cómo quedó cada parte; `null` si no hubo comprobación (sin cobertura). */
  partes: EstadoDeCarga | null
  /** Partes que NO quedaron listas. Vacío = todo en orden. */
  faltan: ParteId[]
  /** Sin cobertura: qué tiene de malo lo guardado. */
  loGuardado: EstadoDeLoGuardado | null
  /** El jugador entró sin esperar a que terminase. */
  entroIgualmente: boolean
  /** Se enseñó la pantalla de carga con descargas. */
  huboPantalla: boolean
  /**
   * 09/12: la app entró SOLA porque una parte no acababa (atascada o fallando) y lo imprescindible para jugar ya estaba;
   * `faltan` dice qué sigue bajando. `seguir` termina cuando acaba de completarlo (o se rinde) y trae cómo quedó.
   */
  entroSola?: boolean
  seguir?: Promise<EstadoDeCarga>
  /** 31/12: al entrar se miró una muestra del mapa guardado. Esto lo cuenta entero, para llamarlo ya jugando: `false` = falta algo. */
  repasarMapa?: () => Promise<boolean>
}

interface Contexto {
  user: string
  playerUrl: string
  ligero: PlayerGamePayload
  config: PublicConfig
  configRecibidaEn: number | null
  guardado: MissionPack | null
  stagesIniciales: PlayerStage[]
  /** Lo fija la parte «Misión» cuando termina de bajar y guardar. */
  payloadFinal: PlayerGamePayload | null
  reconciliar(servidor: PlayerGamePayload): Promise<PlayerGamePayload>
  detenido(): boolean
  /** «Prepararse»: además, se refrescan los otros jugadores de este móvil. */
  refrescarOtros: boolean
  /** 31/12: al entrar, el mapa guardado se comprueba por una muestra (ver `repasarMapa`). */
  porMuestra: boolean
  /** 30/11: la parte «App» bajó una versión que no es la de esta página (ver `recargarEnLaVersionNueva`). */
  versionNuevaBajada?: boolean
  /** 04/12: por qué hacía falta la misión cuando `guardarMisionYa` la bajó y guardó en esta carga (la parte la valida). */
  misionGuardadaYa?: 'primera_vez' | 'mision_cambiada' | 'incompleta' | string
}

/* ------------------------------------------------------------------ *
 * Parte «App»
 * ------------------------------------------------------------------ */

/**
 * Lo primero de los avatares que hace falta para verse a uno mismo (las animaciones, su personaje y su agarre):
 * se bajan antes que los modelos de los compañeros (ver `ordenarPendientes`). Solo cambia el ORDEN de la descarga.
 */
function modelosPropios(ctx: Contexto): string[] {
  try {
    const ficha = ctx.config.player_profiles?.find((p) => p.id === ctx.user) ?? { user: ctx.user }
    const mx = aspectoDe(ficha).mx
    return [urlDeAnimaciones(), urlDePersonaje(mx), urlDeAgarre(mx)]
  } catch {
    return []
  }
}

function parteApp(ctx: Contexto): ParteDeCarga {
  return {
    id: 'app',

    async comprobar() {
      const informe = await verificarPaquetesDelJugador(ctx.playerUrl)

      if (informe.sinLista) {
        // Sin lista de archivos (servidor viejo, primera visita sin red) no hay con
        // qué comparar: no se bloquea a nadie por lo que no se puede comprobar.
        return { pendiente: false, motivo: null, detalle: tx().sinLista }
      }

      if (informe.completo) {
        // Las fotos de perfil del grupo (el mapa 2D pinta a cada uno con la suya) también se bajan AQUÍ,
        // en la pantalla de carga, y no de fondo mientras se juega.
        const caras = await carasDelGrupoQueFaltan(urlsDeCarasDelGrupo(ctx.config.player_profiles))
        if (caras.length > 0) {
          return {
            pendiente: true,
            motivo: 'version_nueva',
            detalle: tx().faltanCaras(caras.length),
            hecho: informe.total,
            total: informe.total + caras.length,
          }
        }
        return {
          pendiente: false,
          motivo: null,
          detalle: tx().appGuardada(informe.total),
          hecho: informe.total,
          total: informe.total,
        }
      }

      return {
        pendiente: true,
        // Con casi nada guardado es la primera vez; con casi todo, una versión nueva.
        motivo: informe.guardados <= 3 ? 'primera_vez' : 'version_nueva',
        detalle: tx().faltanDeTotal(informe.faltan.length, informe.total),
        hecho: informe.guardados,
        total: informe.total,
      }
    },

    async descargar(alAvanzar) {
      const informe = await descargarPaquetesDelJugador(ctx.playerUrl, alAvanzar, {
        cancelado: ctx.detenido,
        primeros: modelosPropios(ctx),
      })
      if (informe.completo && informe.paginaVieja) ctx.versionNuevaBajada = true

      if (informe.completo && informe.avataresSinBajar.length > 0 && !ctx.detenido()) {
        // Los modelos de los personajes SÍ están en el servidor y no llegaron: sin ellos los compañeros se
        // ven como retratos. No se da por buena la carga; «Reintentar» los vuelve a pedir.
        return {
          ok: false,
          error: tx().faltanPersonajes(informe.avataresSinBajar.length),
        }
      }

      if (informe.completo) {
        // Las caras del grupo no son la aplicación: si alguna no llega, el mapa 2D usa la de su personaje.
        const caras = urlsDeCarasDelGrupo(ctx.config.player_profiles)
        if (caras.length > 0 && !ctx.detenido()) {
          alAvanzar({
            hecho: informe.total,
            total: informe.total + caras.length,
            detalle: tx().guardandoCaras(caras.length),
          })
          const r = await cacheCarasDelGrupo(caras, { cancelado: ctx.detenido }).catch(() => null)
          if (r?.sinEspacio)
            return { ok: false, sinEspacio: true, error: tx().sinEspacio }
        }
        return { ok: true, detalle: tx().appGuardada(informe.total) }
      }
      return {
        ok: false,
        sinEspacio: informe.sinEspacio,
        error: informe.sinEspacio
          ? tx().sinEspacio
          : tx().faltanApp(informe.faltan.length),
      }
    },
  }
}

/* ------------------------------------------------------------------ *
 * Parte «Misión»
 * ------------------------------------------------------------------ */

/** Las fotos de campo del jugador: la lista y las imágenes, saltándose las que ya están. */
async function bajarFotosDeCampo(user: string, cancelado: () => boolean) {
  try {
    const respuesta = await fetchFieldProofs(user)
    const fotos = Array.isArray(respuesta.proofs) ? respuesta.proofs : []
    cacheFieldProofs(user, fotos)
    await olvidarFotosRetiradas(fotos)
    const resultado = await cacheFieldProofAssets(fotos, { cancelado })
    // Aquí, sólo la versión ligera de todas. La entera (3-8 MB cada una) va luego, en segundo plano y con buena red
    // (useFotosDeCampo): 24/12, en iPhone se bajaban todas aquí, delante del mapa. El aviso sale una vez por conjunto.
    const completa = !resultado.sinEspacio && (await avisoDeCalidadCompleta(user, fotos))
    return { ...resultado, completa }
  } catch {
    // Las fotos de campo no son la misión: si no llegan, la misión sigue valiendo.
    return { total: 0, nuevas: 0, fallos: 0, sinEspacio: false, completa: false }
  }
}

/**
 * Los OTROS jugadores que han usado este móvil.
 *
 * Antes el login bajaba las catorce misiones en cada carga, con las fotos dentro
 * del JSON: unos 3 MB y seis peticiones por perfil, para jugadores que casi nunca
 * iban a entrar desde este teléfono. Ahora sólo se refrescan los que ya tienen
 * paquete AQUÍ, y sólo en la pantalla de carga o «Prepararse». Se mira su
 * revisión y se baja únicamente el que haya cambiado.
 *
 * Pedir la partida de otro jugador cambia la cookie de sesión al suyo: por eso
 * al terminar se vuelve a pedir la de quien está jugando.
 */
export async function refrescarPerfilesDeEsteTelefono(args: {
  usuarioActual: string
  config: PublicConfig
  cancelado: () => boolean
  alAvanzar?: (avance: AvanceDeParte) => void
}): Promise<{ revisados: number; refrescados: number; fallos: number }> {
  const packs = (await listarPacksGuardados().catch(() => [] as MissionPack[]))
    .filter((pack) => pack.user && pack.user !== args.usuarioActual)
    .slice(0, 8)

  let refrescados = 0
  let fallos = 0

  for (let i = 0; i < packs.length; i += 1) {
    if (args.cancelado()) break
    const pack = packs[i]
    args.alAvanzar?.({
      hecho: i,
      total: packs.length,
      detalle: tx().otrosJugadores(i + 1, packs.length),
    })

    try {
      // Sólo para comparar la revisión: con las fotos por URL (sin ellas dentro).
      const ligero = await fetchPlayerGame(pack.user, { fotosPorUrl: true })
      if (evaluarMision({ pack, ligero, config: args.config }).estado === 'ok') continue

      const partida = await pedirPartidaCompleta(pack.user, {
        forzarPaquete: true,
        ligero,
        config: args.config,
      })
      if (args.cancelado()) break

      // Aunque no sea el jugador de ahora, su nivel tampoco retrocede.
      const pendientes = await contarAvancesPendentes(pack.user).catch(() => 0)
      const reconciliacion = reconciliacionDelNivel({
        pendientes,
        huboReset: false,
        alArrancar: true,
        enPantalla: null,
        guardada: pack.payload,
      })
      const payload = mantenerNivel(
        reconciliacion.base,
        partida.payload,
        reconciliacion.permitirBajar
      )

      await saveMissionPack({
        user: pack.user,
        config: args.config,
        payload,
        mission_revision: partida.revision,
      })
      refrescados += 1
    } catch {
      fallos += 1
    }
  }

  if (packs.length > 0) {
    // La sesión vuelve a ser la de quien juega.
    await fetchPlayerGame(args.usuarioActual, { fotosPorUrl: true }).catch(() => undefined)
  }

  return { revisados: packs.length, refrescados, fallos }
}

/** Tiempo máximo para repasar a los otros jugadores: pasado esto se sigue sin ellos. */
export const TOPE_OTROS_JUGADORES_MS = 8000

/**
 * `refrescarPerfilesDeEsteTelefono` con un tope de tiempo y sin lanzar nunca:
 * lo que no llegue a tiempo se deja para otra vez, la carga no espera.
 */
async function refrescarConTope(
  args: Parameters<typeof refrescarPerfilesDeEsteTelefono>[0]
): Promise<void> {
  let agotado = false
  let temporizador: ReturnType<typeof setTimeout> | undefined
  const tope = new Promise<void>((resolver) => {
    temporizador = setTimeout(() => {
      agotado = true
      resolver()
    }, TOPE_OTROS_JUGADORES_MS)
  })
  const trabajo = refrescarPerfilesDeEsteTelefono({
    ...args,
    cancelado: () => agotado || args.cancelado(),
  })
    .then(() => undefined)
    .catch(() => undefined)
  try {
    await Promise.race([trabajo, tope])
  } finally {
    if (temporizador) clearTimeout(temporizador)
  }
}

/**
 * 04/12: la misión (~9 KB) se baja y se guarda EN CUANTO se puede, antes de comprobar la app y el mapa (que con la
 * primera visita tardan minutos). Antes se guardaba al final de la pantalla de carga: quien cerraba la app a medias la
 * primera vez no tenía nada con que jugar sin red. Guarda de una vez (saveMissionPack: una transacción) y relee; si sale
 * bien, `ctx.guardado` pasa a ser lo guardado y la parte «Misión» sólo lo valida. Si falla, la parte lo vuelve a
 * intentar en su turno, como siempre. No guarda ninguna posición del jugador: sólo la partida y la configuración.
 */
async function guardarMisionYa(ctx: Contexto): Promise<boolean> {
  const evaluacion = evaluarMision({ pack: ctx.guardado, ligero: ctx.ligero, config: ctx.config })
  if (evaluacion.estado === 'ok') return true
  try {
    const partida = await pedirPartidaCompleta(ctx.user, { forzarPaquete: true, ligero: ctx.ligero, config: ctx.config })
    if (ctx.detenido()) return false
    const payload = await ctx.reconciliar(partida.payload)
    await saveMissionPack({
      user: payload.user || ctx.user,
      config: ctx.config,
      payload,
      mission_revision: partida.revision,
      config_recibida_en: ctx.configRecibidaEn ?? undefined,
    })
    const releido = await getStoredMissionPack(payload.user || ctx.user)
    if (!releido || !paqueteCompleto(releido).completo) return false
    ctx.misionGuardadaYa = evaluacion.motivo || 'primera_vez'
    ctx.payloadFinal = payload
    return true
  } catch {
    return false
  }
}

function parteMision(ctx: Contexto): ParteDeCarga {
  return {
    id: 'mision',

    async comprobar() {
      // 04/12: ya se bajó y guardó en esta misma carga (guardarMisionYa): sigue contando como «se baja ahora», y su
      // descarga sólo valida lo guardado.
      if (ctx.misionGuardadaYa) {
        const motivo = ctx.misionGuardadaYa
        const detalle =
          motivo === 'primera_vez' ? tx().faltaMision : motivo === 'mision_cambiada' ? tx().misionCambiada : tx().misionIncompleta
        return { pendiente: true, motivo: motivo as 'primera_vez', detalle }
      }
      const evaluacion = evaluarMision({
        pack: ctx.guardado,
        ligero: ctx.ligero,
        config: ctx.config,
      })

      if (evaluacion.estado === 'ok') {
        const nodos = ctx.guardado?.payload?.stages?.length ?? 0
        return {
          pendiente: false,
          motivo: null,
          detalle: tx().nodosAlDia(nodos),
          hecho: 1,
          total: 1,
        }
      }

      const detalle =
        evaluacion.motivo === 'primera_vez'
          ? tx().faltaMision
          : evaluacion.motivo === 'mision_cambiada'
            ? tx().misionCambiada
            : tx().misionIncompleta

      return { pendiente: true, motivo: evaluacion.motivo, detalle }
    },

    async descargar(alAvanzar) {
      // 04/12: guardada ya en esta carga: sólo se valida lo guardado (y se siguen las fotos y los otros jugadores).
      const yaGuardada = ctx.misionGuardadaYa && ctx.payloadFinal
        ? await getStoredMissionPack(ctx.payloadFinal.user || ctx.user).catch(() => null)
        : null
      if (yaGuardada && paqueteCompleto(yaGuardada).completo && ctx.payloadFinal) {
        return terminarMision(ctx, ctx.payloadFinal, alAvanzar)
      }
      alAvanzar({ hecho: 0, total: 4, detalle: tx().bajandoNodos })

      // Los nodos enteros (minijuegos, códigos, fotos del mosaico): se piden por
      // URL, cacheables, y se guardan dentro del paquete.
      const partida = await pedirPartidaCompleta(ctx.user, {
        forzarPaquete: true,
        ligero: ctx.ligero,
        config: ctx.config,
      })
      if (ctx.detenido()) return { ok: false, error: tx().interrumpido }

      alAvanzar({ hecho: 1, total: 4, detalle: tx().guardandoMision })

      // El nivel NO retrocede por bajar la misión: con nodos hechos sin cobertura
      // que el servidor aún no conoce, manda el móvil.
      const payload = await ctx.reconciliar(partida.payload)

      try {
        await saveMissionPack({
          user: payload.user || ctx.user,
          config: ctx.config,
          payload,
          mission_revision: partida.revision,
          config_recibida_en: ctx.configRecibidaEn ?? undefined,
        })
      } catch (error) {
        // Sin sitio no se dice «listo»: el paquete no está guardado.
        if (esErrorDeCuota(error)) {
          return { ok: false, sinEspacio: true, error: tx().sinEspacio }
        }
        return { ok: false, error: tx().noSeGuardo }
      }

      // Se relee lo guardado: es lo que se jugará sin cobertura.
      const releido = await getStoredMissionPack(payload.user || ctx.user).catch(() => null)
      if (!paqueteCompleto(releido).completo) {
        return { ok: false, error: tx().quedoIncompleta }
      }
      ctx.payloadFinal = payload
      return terminarMision(ctx, payload, alAvanzar)
    },
  }
}

/** Lo que sigue a tener la misión guardada: las fotos de campo y, en «Prepararse», los otros jugadores. */
async function terminarMision(
  ctx: Contexto,
  payload: PlayerGamePayload,
  alAvanzar: Parameters<ParteDeCarga['descargar']>[0]
): Promise<Awaited<ReturnType<ParteDeCarga['descargar']>>> {
  alAvanzar({ hecho: 2, total: 4, detalle: tx().guardandoFotos })
  const fotos = await bajarFotosDeCampo(ctx.user, ctx.detenido)
  if (fotos.sinEspacio) return { ok: false, sinEspacio: true, error: tx().sinEspacio }

  // Refrescar a los OTROS jugadores nunca bloquea la entrada: sólo se hace en
  // «Prepararse», y aun así con un tope de tiempo.
  if (ctx.refrescarOtros) {
    alAvanzar({
      hecho: 3,
      total: 4,
      detalle: tx().repasandoOtros,
    })
    await refrescarConTope({
      usuarioActual: ctx.user,
      config: ctx.config,
      cancelado: ctx.detenido,
    })
  }

  const nodos = tx().nodosGuardados(payload.stages?.length ?? 0)
  const detalle = fotos.completa ? `${nodos} · ${tx().calidadCompleta}` : nodos
  alAvanzar({ hecho: 4, total: 4, detalle })
  return { ok: true, detalle }
}

/* ------------------------------------------------------------------ *
 * Parte «Mapa»
 * ------------------------------------------------------------------ */

function parteMapa(ctx: Contexto): ParteDeCarga {
  const nodos = () => ctx.payloadFinal?.stages ?? ctx.stagesIniciales

  return {
    id: 'mapa',

    async comprobar() {
      // Sin Cache Storage (una dirección http sin cifrar, un navegador antiguo) no
      // hay dónde guardar el mapa: no es algo que esperar ni reintentar.
      if (typeof caches === 'undefined') {
        return {
          pendiente: false,
          motivo: null,
          detalle: tx().sinMapaOffline,
        }
      }

      fijarVersionDeRedDeCaminos(ctx.config.road_graph_version)
      const comprobacion = await comprobarMapaGuardado(nodos(), { porMuestra: ctx.porMuestra })

      if (comprobacion.evaluacion.estado === 'ok') {
        return {
          pendiente: false,
          motivo: null,
          detalle: comprobacion.sinRuta
            ? tx().sinCoordenadas
            : tx().mapaAlDia,
          hecho: 1,
          total: 1,
        }
      }

      const faltan = comprobacion.faltan
      return {
        pendiente: true,
        motivo: comprobacion.evaluacion.motivo,
        detalle:
          comprobacion.evaluacion.motivo === 'ruta_cambiada'
            ? tx().rutaCambiada
            : faltan !== null && faltan > 0
              ? tx().faltanTeselas(faltan.toLocaleString('es'), false)
              : comprobacion.grafo === 'falta'
                ? tx().faltaRed
                : tx().faltaMapa,
      }
    },

    async descargar(alAvanzar, abandonada) {
      // 23/11: todas las fases del mapa (teselas, caminos, casas) en una escala que sólo avanza (ver crearAvanceDelMapa).
      const avance = crearAvanceDelMapa()
      const resumen = await prefetchMissionMapTiles(
        nodos(),
        (progreso) => alAvanzar(avance(progreso)),
        {
          // 24/12: también si se dio por atascada: seguía bajando a la vez que el reintento, las mismas teselas dos veces.
          cancelado: () => ctx.detenido() || abandonada(),
        }
      )

      if (resumen.completo) {
        return { ok: true, detalle: tx().teselas(resumen.saved.toLocaleString('es')) }
      }
      return {
        ok: false,
        sinEspacio: Boolean(resumen.sin_espacio),
        error: resumen.sin_espacio
          ? tx().sinEspacio
          : tx().faltanTeselas((resumen.faltan ?? 0).toLocaleString('es'), resumen.grafo === 'error'),
      }
    },
  }
}

/* ------------------------------------------------------------------ *
 * La carga entera
 * ------------------------------------------------------------------ */

/**
 * Comprueba y completa lo que el móvil tiene frente a lo último publicado.
 *
 * `entrada` devuelve la partida con la que entrar; `preparacion`, la partida
 * puesta al día. Sin cobertura no se descarga nada: en `entrada` se devuelve lo
 * guardado (con qué tiene de malo), y en `preparacion` se avisa de que no hay red.
 */
/** Con la ruta guardada, lo que se espera al servidor al abrir la app antes de entrar con lo guardado. */
export const ESPERA_CON_RUTA_GUARDADA_MS = 6000

/** La promesa, o un fallo de red si no acaba a tiempo (la petición sigue sola; su resultado ya no se usa). */
export function conLimiteDeTiempo<T>(promesa: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => {
      // 22/11: lenta, no «sin red»; el TypeError hace que quien espera entre con lo guardado, como sin red.
      notarRedLenta()
      reject(new TypeError('sin respuesta del servidor a tiempo'))
    }, ms)
    promesa.then(
      (valor) => {
        clearTimeout(id)
        resolve(valor)
      },
      (error) => {
        clearTimeout(id)
        reject(error)
      }
    )
  })
}

/**
 * 30/11: recarga la página para abrir la versión recién bajada, UNA vez por versión (si la nueva no llegara a abrirse,
 * no se entra en bucle: se sigue con ésta). `false` si no recarga.
 */
const CLAVE_RECARGA_DE_VERSION = 'saga:recarga-a-la-version-nueva'
export function recargarEnLaVersionNueva(
  entorno: { almacen?: Storage; recargar?: () => void; huella?: string } = {}
): boolean {
  try {
    const almacen = entorno.almacen ?? window.sessionStorage
    const huella = entorno.huella ?? Array.from(document.scripts, (s) => s.src).join('|')
    if (almacen.getItem(CLAVE_RECARGA_DE_VERSION) === huella) return false
    almacen.setItem(CLAVE_RECARGA_DE_VERSION, huella)
    ;(entorno.recargar ?? (() => window.location.reload()))()
    return true
  } catch {
    return false
  }
}

export async function cargarTodo(
  user: string,
  opciones: OpcionesDeCarga
): Promise<ResultadoDeCarga> {
  // Cuando la carga termina (o el jugador entra igualmente), lo que quedara bajando
  // no puede seguir moviendo la pantalla: una barra que llega tarde volvería a
  // poner «cargando» encima del juego.
  let cerrado = false
  // 07/12 (el panel de campo enseñaba 31 % con el móvil al 95 %): el parte se medía sólo al ACABAR la comprobación y no
  // volvía a medirse hasta el final de la carga. Ahora también cuando una parte termina de bajarse (se junta con las
  // demás medidas y respeta el mínimo entre partes, ver `programarParte`).
  const hechas = new Set<string>()
  const envuelto: OpcionesDeCarga = {
    ...opciones,
    alCambiar: (estado, detalle) => {
      if (cerrado) return
      opciones.alCambiar(estado, detalle)
      if (!estado) return
      let nueva = false
      for (const id of PARTES) {
        if (['listo', 'al_dia'].includes(estado[id].estado) && !hechas.has(id)) {
          hechas.add(id)
          nueva = true
        }
      }
      if (nueva && hechas.size < PARTES.length) programarParte(user)
    },
  }

  try {
    const resultado = await cargarTodoInterno(user, envuelto)
    // 30/11: acabada la comprobación, el parte para el panel «¿Listo para salir?» (sale si cambió algo o, al abrir la
    // app, si el último tiene más de 3 h).
    programarParte(user, undefined, true)
    return resultado
  } finally {
    cerrado = true
  }
}

async function cargarTodoInterno(
  user: string,
  opciones: OpcionesDeCarga
): Promise<ResultadoDeCarga> {
  const enPreparacion = opciones.modo === 'preparacion'
  // 09/12: ya dentro del juego, lo que sigue bajando de fondo sólo se detiene al irse la pantalla (no por «Entrar»).
  let enSegundoPlano = false
  const detenido = () => opciones.cancelado() || (!enSegundoPlano && opciones.entrarIgualmente())
  const vigilancia = {
    paronMs: opciones.paronMs ?? PARON_DE_PARTE_MS,
    vida: ultimoLatidoDeRed,
    enPausa: noSePuedeBajarAhora,
  }

  opciones.alCambiar(null, textosDePantallasDe(getLocale()).ui.carga.conectando)
  // 22/11 (cargas): el almacenamiento persistente sólo se pedía en «Prepararse»; quien entraba directo bajaba los
  // ~70 MB en una caché que el navegador puede vaciar al ir justo de espacio (Safari, a los 7 días sin abrir). Se pide
  // sin esperar la respuesta: Chrome decide solo y Firefox pregunta sin frenar la descarga.
  // 30/11 (offline total): en CADA apertura, no sólo cuando hay algo que bajar. Chrome lo concede según el uso (y la
  // app instalada): quien lo bajó todo el primer día y luego sólo abre se quedaba sin pedirlo nunca más.
  void pedirAlmacenamientoPersistente()
  // 31/12 (cargas): la configuración sale a la vez que la partida (iban en fila).
  const configPedida = enPreparacion ? undefined : configDeApertura(true)
  configPedida?.catch(() => undefined)

  const guardado = await getStoredMissionPack(user).catch(() => null)
  // 13/11: con avances en la cola que el paquete no recogió (sin espacio al guardarlo), el paquete va a su nivel real.
  if (guardado?.payload) guardado.payload = await conAvancesPendientes(user, guardado.payload)

  // Antes de mirar al servidor: en «Prepararse» se sube lo pendiente, para que el
  // servidor no vaya por detrás del móvil y la descarga no le haga retroceder.
  if (enPreparacion) await subir(user).catch(() => undefined)

  let ligero: PlayerGamePayload
  try {
    // 5/11 («se va la luz en casa»): con la ruta ya guardada no se esperan los 15 s de un servidor que acepta y no
    // contesta (o va lentísimo): pasado ESPERA_CON_RUTA_GUARDADA_MS se entra con lo guardado y la cola sube después.
    // Medido con un proxy colgado: la app tardaba ~34 s en abrir; ahora ~11 (5 de la navegación + 6).
    ligero =
      guardado?.payload && guardado.config && !enPreparacion
        ? await conLimiteDeTiempo(pedirPartidaLigera(user, guardado), ESPERA_CON_RUTA_GUARDADA_MS)
        : await pedirPartidaLigera(user, guardado)
  } catch (error) {
    /* -------------------------- SIN COBERTURA -------------------------- */
    if (enPreparacion) {
      return {
        cobertura: false,
        payload: null,
        config: null,
        configFresca: false,
        configRecibidaEn: null,
        huboReset: false,
        partes: null,
        faltan: [],
        loGuardado: null,
        entroIgualmente: false,
        huboPantalla: false,
      }
    }

    // Se entra directo con lo guardado. Si no hay nada, no hay con qué entrar.
    if (!guardado?.payload || !guardado.config) throw error

    if (typeof guardado.config_recibida_en === 'number') {
      registrarHoraDelServidor(guardado.config.server_time_ms, guardado.config_recibida_en)
    }

    // 5/11: sin servidor, la lista de paquetes guardada; pedirla a la red eran otros 6 s de espera con él colgado.
    const app = await verificarPaquetesDelJugador(opciones.playerUrl, { soloCopia: true }).catch(() => null)
    // Sin red manda la versión del mapa 3D de lo guardado: es la que está en la caché.
    fijarVersionDelMapa3d(guardado.config.mapa3d_version, {
      relieve: guardado.config.relieve_version,
      teselas: guardado.config.teselas_version,
    })
    const mapa = await comprobarMapaGuardado(guardado.payload.stages || [], { sinRed: true }).catch(
      () => null
    )

    // La del paquete si es buena; si no (nunca llegó una de verdad), la copia
    // que el navegador guardó de la última vez que hubo red.
    const configGuardada = esConfigDeRespaldo(guardado.config)
      ? (getCachedPublicConfig() ?? guardado.config)
      : guardado.config

    return {
      cobertura: false,
      payload: guardado.payload,
      config: configGuardada,
      configFresca: false,
      configRecibidaEn: guardado.config_recibida_en ?? null,
      huboReset: false,
      partes: null,
      faltan: [],
      loGuardado: evaluarLoGuardado({
        pack: guardado,
        ahoraMs: Date.now(),
        app: app ? { faltan: app.faltan.length, sinLista: app.sinLista } : null,
        mapa: mapa ? mapa.evaluacion : null,
        inicioMs: Date.parse(configGuardada.mission_launch_at || ''),
      }),
      entroIgualmente: false,
      huboPantalla: false,
    }
  }

  /* --------------------------- CON COBERTURA --------------------------- */
  const cfg = await obtenerConfigDeLaMision({
    user,
    guardada: guardado?.config,
    guardadaRecibidaEn: guardado?.config_recibida_en,
    pedida: configPedida,
  })
  if (!cfg.esRespaldo) opciones.alConocerConfig?.(cfg.config)
  // Antes de comprobar el mapa: la versión va en las URL del relieve y en la firma.
  if (!cfg.esRespaldo)
    fijarVersionDelMapa3d(cfg.config.mapa3d_version, {
      relieve: cfg.config.relieve_version,
      teselas: cfg.config.teselas_version,
    })

  // Un reinicio del organizador (nivel o mochila) se obedece aquí, sea cual sea
  // la vía por la que llegue la partida.
  const huboReset = await aplicarResetDelServidor(user, ligero)
  // 24/12: tras saltar al servidor de respaldo le puede faltar un nodo que este móvil ya vio aceptado: su recibo vuelve a
  // la cola, sólo si el servidor tiene ese nodo aún por delante (si el organizador lo quitó, no). Sin esto, reabrir la app
  // hacía repetir un nodo ya hecho.
  if (!huboReset) {
    // Lo que subió el service worker con la app dormida aún no tiene recibo: se lo pone la poda.
    await podarColaSubida(user).catch(() => 0)
    const nivel = Number(ligero.level) || 0
    const sinHacer = new Set((ligero.stages ?? []).slice(nivel).map((stage) => String(stage.id)))
    await reponerRecibos(user, nivel, sinHacer).catch(() => 0)
  }
  const pendientes = huboReset ? 0 : await contarAvancesPendentes(user).catch(() => 0)

  const reconciliar = async (servidor: PlayerGamePayload) => {
    const reconciliacion = reconciliacionDelNivel({
      pendientes,
      huboReset,
      alArrancar: !enPreparacion,
      enPantalla: opciones.payloadEnPantalla(),
      guardada: guardado?.payload,
    })
    return mantenerNivel(reconciliacion.base, servidor, reconciliacion.permitirBajar)
  }

  const combinado = combinarConGuardado(ligero, guardado)

  const contexto: Contexto = {
    user,
    playerUrl: opciones.playerUrl,
    ligero,
    config: cfg.config,
    configRecibidaEn: cfg.fresca ? cfg.recibidaEn : null,
    guardado,
    stagesIniciales: combinado?.stages ?? ligero.stages ?? [],
    payloadFinal: null,
    reconciliar,
    detenido,
    refrescarOtros: enPreparacion,
    porMuestra: !enPreparacion,
  }
  const repasarMapa = async () =>
    mapaContadoHacePoco() ||
    (await comprobarMapaGuardado(contexto.payloadFinal?.stages ?? contexto.stagesIniciales, { despacio: true })).evaluacion.estado === 'ok'

  // 04/12: la misión primero y guardada del todo (ver guardarMisionYa); después se comprueba lo demás.
  await guardarMisionYa(contexto)

  const partes = [parteApp(contexto), parteMision(contexto), parteMapa(contexto)]

  if (!enPreparacion) opciones.alCambiar(null, tx().comprobando)

  // La comprobación es lo único que se hace siempre. En la entrada no se enseña
  // por partes hasta saber si hay algo que bajar; en «Prepararse» ya está a la vista.
  const estadoInicial = await comprobarPartes(
    partes,
    enPreparacion ? (estado) => opciones.alCambiar(estado, '') : undefined
  )

  const revision = revisionDelServidor(ligero, cfg.config)
  const guardarNivelDeAhora = async (payload: PlayerGamePayload) => {
    // 30/12: si mientras tanto se guardó OTRA misión más nueva (cambió en el panel), esta ronda no la pisa con la de su principio.
    const hay = await getStoredMissionPack(payload.user || user).catch(() => null)
    if (hay && hay.mission_revision !== revision && Number(hay.config?.server_time_ms) > Number(cfg.config.server_time_ms)) return
    await saveMissionPack({
      user: payload.user || user,
      config: cfg.config,
      payload,
      mission_revision: revision,
      config_recibida_en: contexto.configRecibidaEn ?? undefined,
    }).catch(() => undefined)
  }

  /* ---- Nada cambió: se entra en 1-2 s, sin pantalla. ---- */
  if (!enPreparacion && !hayQueBajar(estadoInicial)) {
    // 04/12: si la misión se acaba de guardar (guardarMisionYa), esa es la buena y ya está guardada: la partida ligera
    // no la sustituye.
    const payload = contexto.payloadFinal ?? (await reconciliar(combinado ?? ligero))
    if (!contexto.payloadFinal) await guardarNivelDeAhora(payload)

    return {
      cobertura: true,
      payload,
      config: cfg.config,
      configFresca: cfg.fresca,
      configRecibidaEn: contexto.configRecibidaEn,
      huboReset,
      partes: estadoInicial,
      faltan: [],
      loGuardado: null,
      entroIgualmente: false,
      huboPantalla: false,
      ...(enPreparacion ? null : { repasarMapa }),
    }
  }

  /* ---- Hay algo que bajar: pantalla de carga, una barra por parte. ---- */
  opciones.alCambiar(estadoInicial, '')

  let final = await descargarPartes(partes, estadoInicial, {
    cancelado: detenido,
    alCambiar: (estado) => opciones.alCambiar(estado, ''),
    ...vigilancia,
  })
  let entroSola = false

  /**
   * No se entra con algo a medias. Si una parte falló se queda la pantalla, con
   * el error a la vista, hasta que el jugador reintente (se vuelve a intentar sólo
   * lo que falló) o pulse «Entrar igualmente». Sin esto un fallo de red al bajar
   * el mapa dejaba entrar como si nada y el aviso de «listo» mentía.
   */
  if (!enPreparacion) {
    // 5.59: un reintento solo, sin pantalla de error, antes de pedir nada al jugador: casi siempre es un corte
    // de datos de un segundo, y el «No se ha podido completar» que cambiaba de golpe a «Todo preparado» asustaba.
    // 09/12: una parte ATASCADA (sin avance, ver `descargarPartes`) cuenta como fallo. Si lo imprescindible para jugar ya está
    // (misión y ruta del mapa, `puedeEntrarSola`) la app entra SOLA y lo que falte sigue bajando de fondo, con reintentos de
    // espera creciente (`completarEnSegundoPlano`): cada parte ya agotó antes sus propias rondas, así que no se espera más.
    // Si lo imprescindible NO está, aquí van varios reintentos con esperas crecientes y a la vista (`reintento`) y, agotados,
    // se queda la pantalla con el error y «Reintentar» / «Entrar igualmente», como siempre. Sin espacio no se reintenta.
    const esperas = opciones.esperasDeReintentoMs ?? ESPERAS_DE_REINTENTO_MS
    let ronda = 0
    let reintentosVistos = opciones.reintentos?.() ?? 0
    const bajarOtraVez = async (marca?: { ronda: number; de: number }) => {
      const antes = final
      const otra = await descargarPartes(partes, reabrirFallidas(final, marca), {
        cancelado: detenido,
        alCambiar: (estado) => opciones.alCambiar(estado, ''),
        ...vigilancia,
      })
      final = detenido() ? antes : otra
      if (detenido()) opciones.alCambiar(antes, '')
    }
    while (algunaFallo(final) && !detenido()) {
      const reintentosAhora = opciones.reintentos?.() ?? 0
      if (reintentosAhora !== reintentosVistos) {
        reintentosVistos = reintentosAhora
        ronda = 0
        await bajarOtraVez()
        continue
      }
      if (Object.values(final).some((p) => p.sinEspacio)) {
        await new Promise<void>((resolver) => setTimeout(resolver, 250))
        continue
      }
      if (puedeEntrarSola(final)) {
        entroSola = true
        break
      }
      if (ronda < esperas.length) {
        const marca = { ronda: ronda + 1, de: esperas.length }
        // Mientras espera, las partes están «pendientes» con su marca: la pantalla dice «reintentando», no «falló».
        opciones.alCambiar(reabrirFallidas(final, marca), '')
        await esperarOReanudar(esperas[ronda], () => detenido() || (opciones.reintentos?.() ?? 0) !== reintentosVistos)
        if (detenido()) {
          opciones.alCambiar(final, '')
          break
        }
        // «Reintentar» pulsado durante la espera: lo atiende la vuelta siguiente (con sus rondas a cero).
        if ((opciones.reintentos?.() ?? 0) !== reintentosVistos) continue
        ronda += 1
        await bajarOtraVez(marca)
        continue
      }
      await new Promise<void>((resolver) => setTimeout(resolver, 250))
    }
  }

  // 30/11 (offline total): con la versión nueva ya bajada y lo de esta página entero, se abre la nueva AQUÍ, en la
  // pantalla de carga: ella comprueba y baja lo suyo (su plan de teselas). Antes decía «Todo listo» con el mapa de la
  // versión vieja y la nueva, al abrirla sin red, no tenía su mapa: «lo tenía descargado y el mapa cargó mal».
  if (!enPreparacion && contexto.versionNuevaBajada && !algunaFallo(final) && !detenido()) {
    // 13/12 (iPhone, tras desplegar: «pantallazo al 67 %, quita los permisos, vuelve el tiempo y la carga empieza otra vez»):
    // esta recarga cortaba la pantalla de carga con la tarjeta de permisos a la vista y la barra empezaba de nuevo. Ahora
    // NO se recarga con la carga delante: se entra con esta versión y la nueva (ya guardada) se abre cuando la aplicación
    // pase a segundo plano y no haya nada abierto, una sola vez por versión (el guardián de sesión impide repetirla).
    recargarEnLaVersionNueva({ recargar: () => void recargarCuandoSeaSeguro({ soloOculta: true }) })
  }

  // «Prepararse» revisa además a los otros jugadores de este móvil aunque la
  // misión de éste estuviera al día (si no, sólo lo hace la descarga de la misión).
  if (enPreparacion && final.mision.estado === 'al_dia' && !detenido()) {
    await refrescarConTope({
      usuarioActual: user,
      config: cfg.config,
      cancelado: detenido,
    })
  }

  let payload = contexto.payloadFinal
  if (!payload) {
    payload = await reconciliar(combinado ?? ligero)
    // Con la misión al día se guarda el nivel de ahora; si no llegó a bajarse,
    // NO se toca el paquete guardado: la partida ligera no lo sustituye.
    if (combinado && final.mision.estado === 'al_dia') await guardarNivelDeAhora(payload)
  }

  return {
    cobertura: true,
    payload,
    config: cfg.config,
    configFresca: cfg.fresca,
    configRecibidaEn: contexto.configRecibidaEn,
    huboReset,
    partes: final,
    faltan: partesSinCompletar(final),
    loGuardado: null,
    entroIgualmente: !entroSola && opciones.entrarIgualmente() && partesSinCompletar(final).length > 0,
    huboPantalla: true,
    // Si el mapa quedó a medias ya se sabe que falta: lo termina quien lleva la descarga de fondo.
    ...(!enPreparacion && (final.mapa.estado === 'al_dia' || final.mapa.estado === 'listo') ? { repasarMapa } : null),
    ...(entroSola
      ? {
          entroSola: true,
          seguir: ((): Promise<EstadoDeCarga> => {
            enSegundoPlano = true
            return completarEnSegundoPlano(partes, final, {
              cancelado: opciones.cancelado,
              paronMs: vigilancia.paronMs,
              esperasMs: opciones.esperasDeReintentoMs,
            }).then((estado) => {
              programarParte(user, undefined, true)
              return estado
            })
          })(),
        }
      : null),
  }
}

/** 09/12: esperas entre las rondas de fondo (crecientes y acotadas): ~16 min en total, luego se rinde sin ruido. */
export const ESPERAS_DE_FONDO_MS: readonly number[] = [5000, 15000, 45000, 120000, 300000, 300000]

/**
 * 09/12: lo que quedó sin bajar tras entrar SOLA se sigue bajando aquí, ya dentro del juego y sin tocar la pantalla. Cada ronda
 * espera a poder bajar (con red y la app a la vista: no gasta intentos sin cobertura) y se adelanta si vuelve la red.
 * Devuelve cómo quedaron las partes; no lanza nunca.
 */
export async function completarEnSegundoPlano(
  partes: ParteDeCarga[],
  inicial: EstadoDeCarga,
  args: { cancelado: () => boolean; paronMs?: number; esperasMs?: readonly number[] }
): Promise<EstadoDeCarga> {
  let actual = inicial
  for (const espera of args.esperasMs ?? ESPERAS_DE_FONDO_MS) {
    if (!algunaFallo(actual) || args.cancelado() || Object.values(actual).some((p) => p.sinEspacio)) break
    await esperarOReanudar(espera, args.cancelado)
    await esperarAQueSePuedaBajar(args.cancelado)
    if (args.cancelado()) break
    try {
      actual = await descargarPartes(partes, reabrirFallidas(actual), {
        cancelado: args.cancelado,
        paronMs: args.paronMs ?? PARON_DE_PARTE_MS,
        vida: ultimoLatidoDeRed,
        enPausa: noSePuedeBajarAhora,
      })
    } catch {
      // una ronda que se rompe no mata a las demás
    }
  }
  return actual
}
