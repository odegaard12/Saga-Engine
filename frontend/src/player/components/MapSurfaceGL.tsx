import { cargarImagen } from './mapa/cargarImagen'
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentProps, type ComponentType } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import urlDelWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

/**
 * EL fallo de toda la migración, y el más silencioso.
 *
 * MapLibre v6 hace su trabajo pesado en un web worker que carga como
 * módulo desde una URL calculada AL LADO de su propio chunk:
 * `new URL('./maplibre-gl-worker.mjs', import.meta.url)`. Vite no copia
 * ese fichero porque nadie lo importa, así que la petición devolvía 404
 * -los dos 404 sin explicar de cada carga- y el worker moría sin decir
 * una palabra.
 *
 * Todo lo que pasa por el worker estuvo muerto desde 5.10: las fuentes
 * GeoJSON (trazado, radio, extrusión, símbolos) y la decodificación del
 * relieve. Las teselas satélite y los marcadores del DOM no lo usan, y
 * por eso eran lo único que se veía. Tuvo pinta de bug de datos, de bug
 * de eventos, de bug de posición y de bug del móvil, y no era ninguno.
 *
 * Y no vale con `?url`: ese worker hace a su vez
 * `import "./maplibre-gl-shared.mjs"`, que tampoco estaría. Con
 * `?worker&url` Vite empaqueta el worker CON lo que importa en un único
 * fichero con hash en `/assets/`, y aquí se le da a MapLibre esa
 * dirección. Mismo origen, mismo caché offline que el resto.
 */
maplibregl.setWorkerUrl(urlDelWorker)
/**
 * Teselas en paralelo: casi todas salen de la caché del service worker, no
 * de la red, así que las 16 de fábrica dejaban el mapa esperando turno al
 * desampliar -la vista nueva pide de golpe decenas de teselas-.
 */
maplibregl.setMaxParallelImageRequests(32)
import type { FieldProof, TeamProfileLiveStatus } from '../../types/player'
import { getPlayerAvatarUrl, getPlayerColor } from '../../shared/playerIdentity'
import type { MapSurfacePropsGL } from './mapSurfaceContract'
import { repintarAlVolverLaRed, repintarTeselas } from './mapa/repintarAlVolverLaRed'
import { fijarTeselasDeCerca, registrarProtocoloDeCerca } from './mapa/teselasDeCerca'
import { crearRedDeCaminos, type RedDeCaminos } from '../routing/redDeCaminos'
import {
  ALTO_BOLA_PX,
  ANCHO_BOLA_PX,
  CENTRO_HALO_3D_PX,
  COLOR_TIPO,
  DESPLAZAMIENTO_ANCLA_PX,
  cargarBolasGuardadas,
  dibujarSuelo,
  renderizarBola,
  renderizarSoporteDeFoto,
} from './bolaRenderizada'
import {
  claveDeGrupo,
  claveDeJugador,
  tipoDePresencia,
  contenidoPopupGrupo,
  metrosPorPixel,
  ordenDePresencia,
  tamanoDeNodoPx,
  estaLejos,
  zoomDeReparto,
  ZOOM_DEL_REPARTO,
  planDeJugadores,
  sitioAparte,
  medirMonedas,
  radioDePeanaM,
  radioDelHaloM,
  huellasDelHaloM,
  RADIO_PEANA_PX,
  factorDeTamanoDeNodo,
  distanciaEnMetros,
  radioDeMonedaPx,
  radioDeRetratoPx,
  separacionEntreRetratosM,
  type ElementoDeMapa,
} from './jugadoresEnMapa'
import { crearCapaNodosTresD, type CapaNodosTresD, type TipoDeNodo } from './nodosTresD'
import { alCambiarCoberturaDelMapa, mapaCubierto } from '../hooks/useCubreElMapa'
import { INTERVALO_DEL_CRUCE_MS, intervaloDeDibujoMs } from '../avatares/movimientoSuave'
import { FuentePosicion, HOLGURA_PIES_PEANA, radioDeMonedaM, SEPARACION_FIJA_M, type Poste } from '../posicion/fuentePosicion'

/**
 * 24/11: la separación entre personas (m) que se VE a este zoom, antes de cada cálculo de la fuente. Sólo el zoom y tu
 * latitud (no el centro del mapa, que cambia al arrastrar): mover la cámara no la toca.
 * 11/12 (tarde, Óscar: «las fotos se mueven al ampliar, girar o inclinar»): la separación es `SEPARACION_FIJA_M` (metros del suelo,
 * ni zoom ni rumbo ni inclinación) y las peanas y monedas ya no apartan la foto de nadie: cada foto, clavada a su coordenada.
 */
function ponerSeparacion(fuente: FuentePosicion, mapa: maplibregl.Map | null, lat: number | undefined, vista3D?: boolean, carteles: readonly SitioDeCartel[] = []): void {
  if (!mapa) return
  const zoom = mapa.getZoom()
  // 15/12 (revisión): cuerpo o retrato, por el MODO de la vista (el de los carteles, `formaQuePermiteTresD`), igual para todos: no por si
  // tu cuerpo se pinta (con tu punto fuera de pantalla o sin tu cota todos saltaban a la huella de retrato).
  // 16/12: bajo z16,15 (grupo) el reparto ya es el de los cuerpos (con peanas): al salir no cruzan la peana deslizándose desde su sitio real
  const cuerpos = formaQuePermiteTresD(Math.max(zoom, ZOOM_MINIMO_CUERPOS), mapa.getPitch(), vista3D)
  // 15/12 (el dueño: «se reubican al ampliar; en una partida real eso no es realista»): vuelve la regla del 11/12. Cada uno en su sitio
  // real; la única corrección, `SEPARACION_FIJA_M` (metros del suelo, entre los demás y contigo), sin zoom, rumbo ni inclinación.
  // Que dos retratos se pisen un poco en pantalla vale (gente junta); lejos, los que se tapan van en un grupo con su número.
  // 15/12 (tarde, el dueño: «un jugador no puede estar dentro de otro»): con cuerpos (se dibujan mucho mayores que una persona), lo que
  // ocupan a la escala de ahora (`separacionEntreCuerposM`): cambia con el zoom de forma continua, como su tamaño; ni rumbo ni inclinación.
  // El reparto, con la de referencia (la del zoom en que aparecen los cuerpos: no cambia al hacer zoom, así nadie cambia de sitio
  // con otro), y el apartado escalado a la de ahora (`escalaApartado`).
  // 15/12 (tarde, «en 2D todos se ven»): con retratos, igual: su huella en pantalla en metros (`separacionEntreRetratosM`), nunca menos
  // de `SEPARACION_FIJA_M`.
  const latSep = lat ?? mapa.getCenter().lat
  const huella = (z: number) => (cuerpos ? separacionEntreCuerposM(z, latSep) : Math.max(SEPARACION_FIJA_M, separacionEntreRetratosM(z, latSep)))
  // 21/12: con cuerpos, la de z17,5 (desde la 6.12.74 el cuerpo crece en metros al desampliar, como el nodo; la de z16 ya no es la de siempre).
  const sep = huella(cuerpos ? ZOOM_ESCALA_DE_MUNDO : ZOOM_MINIMO_AVATARES)
  fuente.separacionM = sep
  fuente.separacionYoM = sep
  // 15/12 (revisión): por debajo de z16 (sólo retratos) la huella sigue creciendo con el zoom: ni los sueltos ni el icono de un grupo caen
  // encima de tu retrato (en z16, la misma que la de referencia: continuo; los cuerpos sólo se ven desde z16).
  fuente.escalaApartado = huella(zoom) / sep
  fuente.ajusteInmediato = zoom < ZOOM_MINIMO_CUERPOS
  fuente.recogida = cuerpos ? recogidaAlAgrupar(zoom) : 1
  // 21/12: la de ahora (antes, la de z16 como mucho: con cuerpos ya hay grupos de cerca, y a z19,5 su icono salía a 40 m de ti)
  // y de lejos x1,9 como mucho (z14 o menos): su icono es mayor que un retrato (TAMANO_JUGADOR) y quedaba medio debajo del tuyo
  fuente.separacionGrupoYoM = huella(zoom) * (1 + 0.9 * Math.min(1, Math.max(0, (ZOOM_MINIMO_AVATARES - zoom) / 2)))
  fuente.inflar = true
  // 15/12 (noche): el corro cabe en un radio de media pantalla (el lado corto) en el zoom más cercano (19,5, donde la huella se ve
  // mayor; con el 40-45 %, 15 en 10 m bajaban al suelo de 0,5): con la geometría de ese zoom, así la escala del grupo no cambia al hacer zoom.
  const lienzo = mapa.getCanvas()
  const corto = Math.min(lienzo.clientWidth, lienzo.clientHeight) || 390
  // 17/12 (cuerpos x1,3): con cuerpos el sitio crece con ellos y no encogen por debajo de 0,65 (con 14 a ~0,65 ya se veía pequeño); los retratos, como estaban.
  fuente.cabe = { radioM: (cuerpos ? AMPLIACION_CUERPO : 1) * 0.5 * corto * ((78271.517 * Math.cos((latSep * Math.PI) / 180)) / 2 ** 19.5), t: huella(19.5) / sep, ...(cuerpos ? { minima: ESCALA_MINIMA_CUERPOS } : {}) }
  // 16/12 (el dueño, 6.12.59: «los jugadores no pueden estar subidos a la peana, ni rozar con el nodo»): la PEANA de cada nodo es un obstáculo
  // sólido para los demás (no para ti): su radio en metros a esa escala (la peana que se ve) y los pies de cada cuerpo (con holgura) quedan fuera, así nadie pisa peana, poste,
  // cubo ni moneda (todos caen dentro de ese disco). Igual que los carteles: sólo con cuerpos.
  const peanas = (z: number): { lat: number; lon: number; radioM: number; disco: true; piesM: number }[] => {
    const h = huellasDelHaloM(z, latSep)
    return fuente.postes.map((p) => ({ lat: p.lat, lon: p.lon, radioM: h.podio, disco: true as const, piesM: h.pies + 0.05 * h.podio + 0.1 }))
  }
  // 23/12 (iPhone: «la foto puesta en mi ubicación gira a mi alrededor y queda debajo de mis pies»): con cuerpos la foto ya no aparta a nadie (era un disco
  // sólido): cada uno en su sitio y la foto en el suyo, con el marco por encima de las cabezas (cartelesDeFotos.ts).
  // 21/12 (el dueño: «la foto no puede quedar debajo de nadie»): en 2D la miniatura también es sólida. Un disco centrado en SU coordenada que
  // cubre la tarjeta con cualquier rumbo (la de un nodo va en su moneda y cuenta con ella: `monedaPx`). 21/12 (noche, iPhone: «mi jugador se reubica si yo giro»): el sitio de nadie depende de la cámara
  // (ni rumbo ni inclinación), sólo de las posiciones reales y del zoom; la franja que seguía a la cámara (6.12.77) barría el suelo al girar.
  const miniaturas2D = () => {
    const m = metrosPorPxDeTarjeta(zoom, latSep)
    // 23/12: tú no te apartas: la tarjeta se apoya en tu retrato (`alzaDeMiniaturaPx`), y los demás dejan sitio a las dos cosas.
    const yo = fuente.real('yo', performance.now())
    return carteles.filter((c) => c.nodo === null).map((c) => ({ lat: c.lat, lon: c.lon, radioM: (ALTO_TARJETA_PX + (yo ? alzaDeMiniaturaPx(zoom, metrosEntre(yo, c), latSep) : 0)) * m + (0.5 - HOLGURA_PIES_PEANA) * huella(zoom), disco: true as const, salvoYo: true }))
  }
  fuente.obstaculosFijos = cuerpos ? [...peanas(Math.max(ZOOM_MINIMO_CUERPOS, zoom))] : miniaturas2D()
  fuente.obstaculosEscala = cuerpos ? peanas(19.5) : []
  fuente.separacionYoEnSuelo = true
  // 24/11: y las monedas de la vista 2D, con el mismo zoom y latitud (sin crear nada: se llama en cada dibujo).
  medirMonedas(mapa.getZoom(), lat ?? mapa.getCenter().lat, fuente.monedas)
  // 16/12 (el dueño: «en su peana no podemos subirnos»): con retratos (2D), la moneda de cada nodo es el mismo disco sólido (todos, tú incluido): el centro de un
  // retrato queda fuera de `radioDeMonedaM`; `separarPorFranjas` suma a su radio la holgura de los pies, que aquí se resta para no abrir de más.
  if (!cuerpos && fuente.monedas.mpp > 0)
    fuente.obstaculosFijos = [
      ...fuente.postes.map((p) => ({ lat: p.lat, lon: p.lon, radioM: Math.max(0, radioDeMonedaM(p, fuente.monedas) - HOLGURA_PIES_PEANA * huella(zoom)), disco: true as const })).filter((o) => o.radioM > 0),
      ...fuente.obstaculosFijos,
    ]
  // 25/11: y la peana del nodo 3D (los demás no se suben a ella; tú no te mueves).
  // 17/12: en 2D el aro del cuerpo cuenta como antes de los cuerpos x1,3 (el retrato no cambia)
  fuente.peanaM = radioDePeanaM(mapa.getZoom(), lat ?? mapa.getCenter().lat, cuerpos ? 1 : 1 / AMPLIACION_CUERPO)
  // 25/11: y el halo del nodo en juego: quien está dentro de su radio se dibuja dentro del halo, y quien está fuera, fuera.
  const latitud = lat ?? mapa.getCenter().lat
  const huellas = huellasDelHaloM(zoom, latitud)
  const halo = (fuente.halo ??= { radioM: (r) => radioDelHaloM(zoom, r, latitud), huellaTresM: 0, huellaDosM: 0 })
  halo.radioM = (r) => radioDelHaloM(zoom, r, latitud)
  halo.huellaTresM = huellas.tres
  halo.huellaDosM = huellas.dos
  halo.aroM = huellas.aro
  halo.retratoM = huellas.retrato
  halo.podioM = huellas.podio
  halo.piesM = huellas.pies
  // 11/12: los DEMÁS se reparten con las medidas de un zoom de referencia (el de juego): su sitio es el mismo a cualquier zoom, giro e inclinación.
  if (!fuente.fijo) {
    const h = huellasDelHaloM(ZOOM_DE_REFERENCIA, latitud)
    const monedas = { mpp: 0, escala: 0, retratoPx: 0 }
    medirMonedas(ZOOM_DE_REFERENCIA, latitud, monedas)
    fuente.fijo = {
      peanaM: radioDePeanaM(ZOOM_DE_REFERENCIA, latitud),
      monedas,
      halo: { radioM: (r) => radioDelHaloM(ZOOM_DE_REFERENCIA, r, latitud), huellaTresM: h.tres, huellaDosM: h.dos, aroM: h.aro, retratoM: h.retrato, podioM: h.podio, piesM: h.pies },
    }
  }
}
/** 11/12: el zoom (de juego, ~z17-18) con cuyas medidas se reparte a los demás alrededor del nodo en juego. */
const ZOOM_DE_REFERENCIA = 17.5

/**
 * 24/11 (el organizador: «que esquiven la moneda»): los DEMÁS nunca la tapan en 2D (fuentePosicion). Con TU retrato encima (juegas
 * en el nodo) tú no te mueves; qué se ve: 'encima' = tu retrato sobre la moneda (como hasta ahora: asoman su canto y su
 * halo), 'translucido' = tu retrato se aclara lo que la pisa (hasta la mitad) y deja leer el número. Se cambia aquí.
 * 24/11 (el organizador: «no debo estar encima, ni translúcido: al lado de la moneda, como los demás»): 'al-lado' (el de ahora) = en 2D
 * TU RETRATO sale de la moneda lo mínimo (`FuentePosicion.retratoPropio`) y los demás esquivan ese retrato; tu cuerpo 3D, la
 * cámara y tu posición no se mueven. Las otras dos quedan como alternativa. 25/11 (el organizador): sin el punto de tu sitio real.
 * 10/12 (el organizador: «mi foto se mueve y se separa de mi posición real al ampliar, reducir o inclinar»): 'translucido'. Tu retrato va
 * SIEMPRE en tu posición (ni la moneda ni el halo lo apartan: lo apartado crecía en metros al alejarte) y se aclara lo que pisa una moneda.
 * 16/12 (el dueño: «la base tiene una peana y no debemos estar encima, ni yo»): vuelve 'al-lado'. La peana (3D) y la moneda (2D) son sólidas para TODOS,
 * tú incluido: tu cuerpo o retrato se dibuja justo fuera de ella, en la dirección real desde el centro del nodo, continuo con el zoom y tu movimiento (sin
 * peana a la vista no te mueve nada). La CÁMARA y tu GPS siguen en tu posición REAL (`yoRef`/`fuente.real`), no en la dibujada: el mapa no se desliza.
 */
const TU_SOBRE_LA_MONEDA: 'al-lado' | 'encima' | 'translucido' = 'al-lado'
/** 24/11: lecturas de GPS peores que esto (m) no mueven tu muñeco (el juego las sigue viendo). */
const PRECISION_MAX_DIBUJO_M = 50
/** 24/11: sin lecturas crudas en este tiempo (ms), tu muñeco vuelve a ir con lo que publica FiltroGps. */
const CRUDA_VIGENTE_MS = 5000
/** Lo más que se aclara tu retrato del todo encima de una moneda ('translucido'). */
const ACLARADO_SOBRE_LA_MONEDA = 0.5
import { anotarRumboPropio } from '../avatares/rumboPropio'
import { lecturasAceptadas, type LecturaCruda } from '../hooks/gpsDecisiones'
import { MovilQuieto } from '../avatares/movilQuieto'
import { dibujarSueloDeJugador } from '../avatares/dibujarSuelo'
import {
  dibujarRetratoConFoto,
  dibujarRetratoDeMapa,
  idDeRetrato,
  idDeRetratoConFoto,
  leerIdDeFoto,
  leerIdDeRetrato,
  precargarFotos,
  reintentarFotos,
  urlDeFotoValida,
} from '../avatares/retratoDeMapa'
import {
  dibujarBrilloDeNodo,
  dibujarChispa,
  dibujarFlechaDeRuta,
  dibujarInsignia,
  dibujarOnda,
} from '../avatares/dibujarEfectos'
import {
  EVENTO_ELEGIR_PERSONAJE,
  EVENTO_GESTO,
  EVENTO_HOJA_DE_GESTOS,
  EVENTO_MENU_DE_GESTOS,
  EVENTO_PERSONAJE_ELEGIDO,
} from '../avatares/GestorDePersonaje'
import { avatarLocal, hayPendiente, reintentarPendiente } from '../avatares/elegirPersonaje'
import { normalizarAvatar, type AvatarConfig } from '../avatares/avatarConfig'
import { aspectoDe, aspectoPorDefecto, GESTO_DE_LLEGADA, partsAAspecto, saludoDeLlegada, type Aspecto, type MxId } from '../avatares3d/mixamo/catalogo'
import type { ComplementoDeAvatares, JugadorAvatar } from '../avatares3d/mixamo/capaAvatares'
import { adelantarElMapa, recordarPersonajes } from '../avatares3d/adelantar'
import { EVENTO_ORGANIZADOR, organizadorActivo } from '../utils/modoOrganizador'
import { hayWebGL } from '../utils/sinMapa'
import { crearOcultadoresDeNodos, siluetasDeNodos } from './ocultarTrasNodos'
import { agruparNodosA, agruparNodosLejos, etiquetaDeGrupo, repartirNodos, ZOOM_MINIMO_SIN_GRUPOS, zoomDeRepartoDeNodos } from './repartoDeNodos'
import { pintarRadiosDeEntrada } from './mapa/radiosDeEntrada'
import { recortarTransparente } from './mapa/recorteDeImagenes'
import { crearPulsoDelNodo, type PulsoDelNodo } from './mapa/pulsoDelNodo'
import { DURACION_FUNDIDO_JUGADORES_MS, crearFundidoDeJugadores } from './mapa/fundidoDeJugadores'
import { crearSalidasDeGrupo } from './mapa/salidaDeGrupo'
import { curvaDeEntrada, conEntradaDeNodos, conSalidaDeNodos, crearEntradaDeNodos, ESTADO_ENTRADA_NODOS, ESTADO_SALIDA_NODOS, opacidadApagada, opacidadSaliendo } from './mapa/entradaDeNodos'
import { AvisoPersonajes } from '../avatares3d/mixamo/AvisoPersonajes'
import { bajarModelosQueFaltan, debeMostrarseElPanel, hayDepuracionDeMapa, instalarPanelDeDepuracion } from '../avatares3d/mixamo/panelDepuracion'
import { motivoDeRetrato, type FilaDeDiagnostico } from '../avatares3d/mixamo/diagnosticoMapa'
import {
  almacenDeSesion,
  aplicarConmutadores,
  guardarConmutadores,
  leerConmutadores,
  pixelRatioDelMapa,
  ahorroActivo,
  conAhorro,
  vigilarBateria,
  type ConmutadorDelMapa,
} from './conmutadoresMapa'
import { controlesDeConmutadores, textoDelMapa } from './diagnosticoDelMapa'
import {
  brillo as curvaBrillo,
  Celebracion,
  chispas as curvaChispas,
  decidirCelebracion,
  onda as curvaOnda,
  prefiereMenosMovimiento,
  quienesAvanzan,
  rebote as curvaRebote,
  CADUCA_ESPERANDO_MS,
  DURACION_FESTEJO_MS,
  DURACION_VUELO_MS,
} from '../avatares/celebracion'
import { cortarTrazado, guiaDesdeAqui, progresoAndado } from '../avatares/rutaAndada'
import { GESTO_SALUDAR } from '../avatares3d/mixamo/fichaJugador'
import { crearBocadillos, EVENTO_MENSAJE, textoDeMensaje } from '../avatares3d/mixamo/reacciones'
import { enviarReaccion } from '../../shared/api'
import { textosDePantallasDe } from './textosDePantallas'
import { getLocale } from '../../i18n'
import { cadaMientrasVisible } from '../../shared/cadaMientrasVisible'
import { crearAbanicos, type Abanico } from './abanicoDeJugadores'
import { agruparSitiosDeFotos, fotosPorPoste, ZOOM_AL_ABRIR_GRUPO, ZOOM_FOTOS_SUELTAS } from './mapa/agruparFotos'
import {
  duracionDeCamara,
  encuadrarPuntos,
  zoomMinimoParaRuta,
  gestoSueltaElMapa,
  inclinar,
  modoAlSoltarInclinacion,
  monedasSegunInclinacion,
  seguirA,
  volarA,
  centrarEnTi,
  PASO_2D_3D_MS,
  ZOOM_AL_INCLINAR,
} from './movimientoDeCamara'
import { destelloDeMoneda, encuadrarJugador, ENCUADRE_MS, ondaDeLlegada, ORO_MONEDA_MS, pulsoDorado, sellarNodo, verRutaEntera, VER_RUTA_MS } from './efectosDelMapa'
import { AvisoDeDesbloqueo } from '../avatares3d/mixamo/AvisoDeDesbloqueo'
import { alturaEnPantallaPx, tamanoJugador, ladoDeRetratoPx, cuerpoTapaAlCartel, formaQuePermiteTresD, recogidaAlAgrupar, separacionEntreCuerposM, ZOOM_ESCALA_DE_MUNDO, ZOOM_MINIMO_AVATARES, ZOOM_MINIMO_CUERPOS, INCLINACION_MINIMA_GRADOS, AMPLIACION_CUERPO, ESCALA_MINIMA_CUERPOS } from '../avatares3d/mixamo/lodAvatares'
import { ALCANCE_DE_PRENDIDA_PX, ALTO_TARJETA_PX, LADO_FOTO_PX, PICO_FOTO_PX, alzaDeMiniaturaPx, iconoDeFoto, metrosPorPxDeTarjeta, iconoDePila, iconoDePrendida, leerIconoDeFoto, sitiosDeCarteles, type SitioDeCartel } from './mapa/cartelDeFoto'
import { crearCartelesDeFotos, type CartelesDeFotos } from './mapa/cartelesDeFotos'
import {
  FUENTE_RADIO,
  CAPA_RADIO_RELLENO,
  CAPA_RADIO_BORDE,
  FUENTE_RUTA,
  CAPA_RUTA,
  CAPA_RUTA_BORDE,
  FUENTE_NODOS_VOLUMEN,
  CAPA_EDIFICIOS,
  EDIFICIOS_EN_EL_MAPA,
  FUENTE_NODOS_ICONOS,
  FUENTE_FOTOS,
  CAPA_RUTA_PULSO,
  LATIDO_TRAS_CAMBIO_MS,
  FUENTE_JUGADOR,
  CAPA_JUGADOR,
  CAPA_AURA,
  ICONO_FLECHA_RUTA,
  ICONO_FLECHA_LEJOS,
  CAPA_GUIA_SIN_CAMINO,
  CAPA_GUIA_FLECHAS,
  CAPA_RUTA_FLECHAS,
  CAPA_RUTA_FLECHAS_LEJOS,
  GUIA_POR_CAMINOS_DESDE_M,
  SIN_CAMINO_DESDE_M,
  FUENTE_CELEBRACION,
  CAPA_CELEB_ONDA,
  CAPA_CELEB_BRILLO,
  CAPA_CELEB_CHISPAS,
  CAPA_CELEB_INSIGNIA,
  ICONO_CELEB_ONDA,
  ICONO_CELEB_BRILLO,
  ICONO_CELEB_CHISPA,
  ICONO_CELEB_INSIGNIA,
  FUENTE_OTROS,
  FUENTE_OTROS_LINEAS,
  CAPA_OTROS,
  FUENTE_GUIA,
  CAPA_NODOS_TRES_D,
  CAPA_GUIA,
  CAPA_GUIA_BORDE,
  CAPA_TESELAS_CERCA,
  CAPA_FOTOS,
  CAPA_FOTOS_NODO,
  CAPA_NODOS_ICONOS,
  CAPA_NODOS_HALO,
  CAPA_NODOS_MONEDA,
  CAPA_NODOS_MONEDAS_2D,
  OPACIDAD_DEL_HALO,
  ICONO_HALO,
  ICONO_HALO_3D,
  ALTURA_NODOS_M,
  CAPA_NODOS_SUELO,
  CAPA_NODO_ENTRADA,
  OPACIDAD_NODO_CERCANO,
  RADIO_ENTRADA_PX,
  METROS_POR_PX_Z0,
  CAPA_FOTOS_GRUPO,
  CAPA_NODOS_VOLUMEN,
  refrescarColoresDelMapa,
  colorDeLaRuta,
  PITCH_3D,
  CLAVE_YO,
  ICONO_HUECO_3D,
  COLOR_NODO_HECHO,
  COLOR_NODO_ACTUAL,
  COLOR_NODO_PENDIENTE,
  COLOR_RUTA_CONTORNO,
  COLOR_GUIA,
  COLOR_RADIO,
  COLOR_RADIO_BORDE,
} from './mapa/capas'
import {
  type RutaGuia,
  leerGuiaGuardada,
  guardarGuia,
  type Punto,
  metrosEntre,
  FUERA_DE_TRAZADO_M,
  DE_VUELTA_AL_TRAZADO_M,
  tipoDelNodo,
  circuloGeoJSON,
  cerrarTramo,
  leerTrackDelNodo,
  COLECCION_VACIA,
} from './mapa/guia'
import {
  dibujarChincheta,
  dibujarBola,
  dibujarMoneda,
  dibujarEntrada,
  dibujarHalo,
  dibujarGrupoDeFotos,
  registrarIconoDeFoto,
  dibujarGrupo,
  dibujarMasEnRetrato,
  dibujarPilaDeMonedas,
} from './mapa/iconos'
import { estiloBase, FUNDIDO_TESELAS_MS, OPACIDAD_DE_CERCA } from './mapa/estilo'
import { crearAsientoDeSimbolos } from './mapa/asientoDeSimbolos'
import { aplicarAhorroEnVivo } from './mapa/ahorroEnVivo'
import { aligerarMientrasSeMueve, type LigeroDelMapa } from './mapa/movimientoLigero'

/**
 * La ficha de un compañero (hoja con su muñeco 3D). Su código se pide a los pocos segundos de montar el mapa (y lo
 * guarda la caché sin cobertura): sin red, la ficha tiene que abrir igual. Si aun así no llega, no rompe el mapa:
 * se cierra sola.
 */
const cargarFicha = () => import('../avatares3d/mixamo/FichaDeJugador')
/** 22/11: la ruta con la que ya se pasó por los zooms de alrededor al arrancar (ver `calentar`). */
const CLAVE_ZOOMS_CALENTADOS = 'saga:zooms-calentados'
type PropsDeFicha = ComponentProps<Awaited<ReturnType<typeof cargarFicha>>['FichaDeJugador']>
function FichaNoDisponible({ alCerrar }: PropsDeFicha) {
  useEffect(() => {
    alCerrar()
  }, [alCerrar])
  return null
}
const FichaDeJugador = lazy<ComponentType<PropsDeFicha>>(() =>
  cargarFicha().then(
    (m) => ({ default: m.FichaDeJugador }),
    () => ({ default: FichaNoDisponible })
  )
)

/**
 * El mapa del jugador, en WebGL (MapLibre): el único que hay.
 *
 * Sustituyó al de Leaflet, que dibujaba el mapa como un mosaico de <img> con
 * zoom por niveles enteros, costuras entre teselas y blanco mientras llegaban
 * las de cada nivel. Aquí lo dibuja la GPU: zoom continuo, relieve y nodos 3D.
 *
 * Las teselas salen del proxy con caché en disco
 * (`/map-tiles/{z}/{x}/{y}.png`) y el relieve de `/dem-tiles`: mismo origen,
 * mismas URL y mismo service worker, así que el modo sin cobertura y el
 * paquete offline (`offline/mapTileCache.ts`) siguen valiendo.
 *
 * Sin WebGL (contexto que no se puede crear) no hay mapa: se muestra un
 * aviso y la partida sigue con el resto de la interfaz. No hay segundo mapa.
 */

/**
 * La perspectiva de MapLibre en un punto del suelo (`0,5 + 0,5 × distancia al centro / distancia al punto`, la del
 * sombreador de símbolos): lo que crece lo que va pegado al suelo, como el aro que late bajo tu retrato.
 */
/** 16/12: el icono del grupo (número) respecto a la curva de los retratos. 23/12 (iPhone: «un +6 grandísimo»): va al pie de su nodo como una etiqueta, más estrecho que la peana. */
const ESCALA_DEL_ICONO_DE_GRUPO = 0.55
function escalaDePerspectiva(vivo: maplibregl.Map, q: { lat: number; lon: number }): number {
  const pxPorMetro = (p: { lat: number; lon: number }) => {
    const a = vivo.project([p.lon, p.lat])
    const b = vivo.unproject([a.x + 20, a.y])
    return 20 / Math.max(1e-6, b.distanceTo(new maplibregl.LngLat(p.lon, p.lat)))
  }
  const centro = vivo.getCenter()
  return Math.min(4, 0.5 + (0.5 * pxPorMetro(q)) / pxPorMetro({ lat: centro.lat, lon: centro.lng }))
}

/**
 * El estilo del mapa, declarado en crudo y NO por URL.
 *
 * Una URL de estilo sería una petición más que falla sin cobertura, justo
 * lo que no puede pasar en el monte. Sin tipografías ni iconos externos por
 * el mismo motivo: cada recurso de fuera es otra cosa que puede faltar.
 *
 * Es una función y no una constante porque hace falta poder volver a
 * aplicarlo si el montaje se queda a medias (ver el vigilante de abajo).
 */
function estiloDelMapa(): maplibregl.StyleSpecification {
  // Sin conmutadores de diagnóstico (`?mapa=`), el mismo objeto: ver conmutadoresMapa.ts.
  return aplicarConmutadores(estiloBase(), conmutadoresActivos)
}

/** Los conmutadores de diagnóstico de esta carga: se leen al montar el mapa (dirección o sesión). */
let conmutadoresActivos: ConmutadorDelMapa[] = []

/**
 * 22/11: las fuentes que casi siempre están vacías (la celebración, las fotos de campo). Con sus capas visibles, MapLibre
 * calculaba sus teselas con el relieve en CADA fotograma como las de una fuente llena (medido con 15 jugadores, CPU ×4:
 * ~3 ms por fotograma entre las dos). Vacías, sus capas se ocultan (MapLibre deja de usar la fuente) y vuelven a verse
 * con los primeros datos: no hay nada que enseñar mientras están vacías.
 */
const CAPAS_SOLO_CON_DATOS: Readonly<Record<string, readonly string[]>> = {
  [FUENTE_CELEBRACION]: [CAPA_CELEB_ONDA, CAPA_CELEB_BRILLO, CAPA_CELEB_CHISPAS, CAPA_CELEB_INSIGNIA],
  [FUENTE_FOTOS]: [CAPA_FOTOS, CAPA_FOTOS_NODO, CAPA_FOTOS_GRUPO],
  /**
   * 22/11 (r2): el trazado y la guía también (sus capas sólo se ocultan aquí). Son líneas sobre el relieve: vacías,
   * MapLibre seguía buscando en cada fotograma las teselas del terreno de cada tesela suya (`getTerrainCoords`).
   */
  [FUENTE_RUTA]: [CAPA_RUTA_BORDE, CAPA_RUTA, CAPA_RUTA_FLECHAS, CAPA_RUTA_FLECHAS_LEJOS, CAPA_RUTA_PULSO],
  [FUENTE_GUIA]: [CAPA_GUIA_BORDE, CAPA_GUIA, CAPA_GUIA_FLECHAS, CAPA_GUIA_SIN_CAMINO],
}
function verSoloConDatos(mapa: maplibregl.Map, fuente: string, datos: GeoJSON.FeatureCollection) {
  const capas = CAPAS_SOLO_CON_DATOS[fuente]
  if (!capas) return
  const valor = datos.features?.length ? 'visible' : 'none'
  for (const capa of capas) {
    if (mapa.getLayer(capa) && (mapa.getLayoutProperty(capa, 'visibility') ?? 'visible') !== valor) {
      mapa.setLayoutProperty(capa, 'visibility', valor)
    }
  }
}

/** El de mapa mudo no se dibuja en ningún sitio: ni él, ni nada que diga dónde está. */
const esMudo = (nodo: unknown): boolean => String((nodo as { kind?: string }).kind || '').toLowerCase() === 'mapa_mudo'

/** En la vista 3D cada foto es una pieza de la escena (cartelesDeFotos.ts) y su miniatura del mapa se esconde (`cartel`); en la 2D, la miniatura, por encima de los retratos. */
function conCarteles(base: GeoJSON.FeatureCollection, carteles: boolean): GeoJSON.FeatureCollection {
  if (!carteles) return base
  return {
    type: 'FeatureCollection',
    features: base.features.map((f) => (f.properties?.tipo === 'foto' || f.properties?.tipo === 'pila' ? { ...f, properties: { ...f.properties, cartel: true } } : f)),
  }
}

export function MapSurfaceGL({
  className,
  currentStage,
  missionStages,
  currentLevel = 0,
  playerPosition,
  initialCenter,
  tresD = true,
  fieldProofs,
  onOpenFieldProofs,
  selfProfile,
  onListo,
  focusRequest,
  followPlayer = false,
  onUserMapMove,
  onRumbo,
  onTresD,
  gpsState,
  debugSimulation = false,
  gpsAccuracy = null,
  onDebugSetPosition,
  onNodeTap,
  otherPlayers,
}: MapSurfacePropsGL) {
  /**
   * El mapa YA NO retiene la pantalla (26/10, antitrampas V2).
   *
   * Hasta la 5.97 la mantenía encendida a menos de 250 m del nodo o 2 min tras un toque: la pantalla es lo que más
   * gasta y la gente la apaga para ahorrar batería. Ahora sólo la retiene la HOJA del reto mientras está abierta
   * (ver InteractionSheet y hooks/useWakeLock.ts): andando por el mapa el móvil se bloquea como siempre, y eso ya no
   * se confunde con «se fue a mirar otra app» porque las salidas sólo cuentan con un reto delante.
   */

  /** WebGL no disponible: no hay mapa, sí aviso. */
  const [sinWebGL, setSinWebGL] = useState(false)
  /** Callbacks y datos que leen los escuchadores del mapa (se registran una vez). */
  const debugRef = useRef({ activo: false, alPosicionar: onDebugSetPosition, alNodo: onNodeTap })
  debugRef.current = { activo: debugSimulation, alPosicionar: onDebugSetPosition, alNodo: onNodeTap }
  const etapaActualRef = useRef(currentStage)
  etapaActualRef.current = currentStage
  /** Hasta cuándo late el aro del nodo en juego (`performance.now()`); después, quieto. Ver mapa/pulsoDelNodo.ts. */
  const pulsoHastaRef = useRef(0)
  /** El aro que late en el DOM (animación CSS de opacidad, sin tocar el estilo del mapa). Se crea con el primer nodo en juego. */
  const pulsoNodoRef = useRef<PulsoDelNodo | null>(null)
  if (!pulsoNodoRef.current) {
    pulsoNodoRef.current = crearPulsoDelNodo({
      crearMarcador: (el) => new maplibregl.Marker({ element: el, anchor: 'center', pitchAlignment: 'map', rotationAlignment: 'map' }),
      despiertoHasta: () => pulsoHastaRef.current,
      ahora: () => performance.now(),
      reducido: () => prefiereMenosMovimiento(typeof window !== 'undefined' ? window.matchMedia?.bind(window) : undefined),
      ahorro: () => ahorroActivo(window.localStorage),
    })
  }
  /** 10/12: fundido breve cuando los nodos cambian de forma (grupo ↔ postes, moneda ↔ poste): ver mapa/entradaDeNodos.ts. */
  const entradaNodosRef = useRef<ReturnType<typeof crearEntradaDeNodos> | null>(null)
  /** 11/12: ¿hay un cruce 2D <-> 3D en marcha? Las capas que se apagan bajan con `salidaNodos` en vez de caer a 0 de golpe. */
  const cruceNodosRef = useRef(false)
  /** 27/12: ¿hay algún nodo atenuado por caer en el halo del que toca? Sólo entonces su opacidad depende de cada nodo (ver `visto`). */
  const hayCercanosRef = useRef(false)
  const salidaNodosRef = useRef(0)
  if (!entradaNodosRef.current) {
    entradaNodosRef.current = crearEntradaDeNodos({
      poner: (k, salida) => {
        try {
          mapaRef.current?.setGlobalStateProperty(ESTADO_ENTRADA_NODOS, k)
          if (salida !== salidaNodosRef.current) {
            salidaNodosRef.current = salida
            mapaRef.current?.setGlobalStateProperty(ESTADO_SALIDA_NODOS, salida)
          }
        } catch {
          // Estilo a medio montar: el fundido se pierde, los nodos salen directos.
        }
      },
      alAcabar: () => {
        // Lo que se iba pasa a estar apagado de verdad (opacidad 0, que es lo que MapLibre no dibuja ni lee `ocultarTrasNodos`).
        cruceNodosRef.current = false
        aplicarModoRef.current?.()
      },
      ahora: () => performance.now(),
      pedirFotograma: (f) => requestAnimationFrame(f),
      reducido: () => prefiereMenosMovimiento(typeof window !== 'undefined' ? window.matchMedia?.bind(window) : undefined),
      ahorro: () => typeof document !== 'undefined' && document.documentElement.classList.contains('saga-ahorro'),
    })
  }
  // Nodo nuevo (y al montar): que se vea dónde está.
  useEffect(() => {
    pulsoHastaRef.current = performance.now() + LATIDO_TRAS_CAMBIO_MS
    pulsoNodoRef.current?.refrescar()
  }, [currentLevel])
  /** Una foto tocada no cuenta como toque al mapa (ni mueve al jugador en modo prueba). */
  const fotoTocadaRef = useRef(false)
  /** Lo que hay en cada punto de la capa de compañeros (índice = propiedad `idx`). */
  const elementosOtrosRef = useRef<ElementoDeMapa[]>([])
  /** 21/12: el grupo que está contigo (va como «+N» en tu retrato, no como icono aparte). */
  const grupoContigoRef = useRef<ElementoDeMapa | null>(null)
  /** 23/12: desde cuándo llevas el «+N» (entra con el mismo fundido que los demás). */
  const contigoDesdeRef = useRef(-Infinity)
  const popupOtrosRef = useRef<maplibregl.Popup | null>(null)
  /** La ficha abierta: la clave del compañero tocado (se busca en cada render: se actualiza sola). */
  const [fichaDe, setFichaDe] = useState<string | null>(null)
  /** Lo último que se supo de él: si deja de llegar en el equipo, la ficha sigue con esto. */
  const fichaUltimaRef = useRef<TeamProfileLiveStatus | null>(null)
  // Tu posición, para el popup (distancia) y para apartar a los demás de ti.
  const miPosicionRef = useRef<Punto | null>(null)
  const totalNodosRef = useRef(0)
  const [zoomActual, setZoomActual] = useState(16)
  // 7/11: la corona de retratos depende del giro y la inclinación del mapa: se recoloca al acabar de girar/inclinar.
  const [giroDeLaVista, setGiroDeLaVista] = useState(0)
  const contenedorRef = useRef<HTMLDivElement | null>(null)
  const mapaRef = useRef<maplibregl.Map | null>(null)
  // 30/11 (offline total): el satélite de cerca, sólo donde lo baja la pantalla de carga (mapa/teselasDeCerca.ts). Se
  // fija al pintar, antes de crear el mapa; si la ruta cambia con el mapa ya puesto, se vuelven a pedir sus teselas.
  const cercaCambio = fijarTeselasDeCerca(missionStages)
  useEffect(() => {
    if (cercaCambio && mapaRef.current) repintarTeselas(mapaRef.current)
  }, [cercaCambio, missionStages])
  /** El aviso de "pintado" se da una vez; la prop puede cambiar de identidad entre renders. */
  const onListoRef = useRef(onListo)
  onListoRef.current = onListo
  /** `número-estado-tipo` y posición de cada nodo: lo que se hornea bajo la carga. */
  const adelantarSiguientesRef = useRef<() => void>(() => undefined)
  const esperaDeAdelantarRef = useRef(0)
  const nodosParaHornearRef = useRef<{ clave: string; lon: number; lat: number }[]>([])
  /**
   * El precalentado en curso (ver `calentar`), para pararlo. Se medía en el
   * móvil: si la carga se quitaba por tope antes de acabar, la cámara seguía
   * saltando de zoom delante del jugador y, al final, volvía a donde estaba
   * al empezar, pisando el "centrar en mí" o el seguimiento del GPS: "no se
   * centra bien".
   */
  const calentadoRef = useRef<{ cancelar: (restaurarZoom: boolean) => void } | null>(null)
  /** Metros al camino cuando estás fuera de él; null cuando vas por él. */
  const [fueraDeTrazado, setFueraDeTrazado] = useState<number | null>(null)
  /** 5/11: la guía sale de ti sin camino conocido hasta la red de caminos (se dice en el aviso). */
  const [sinCaminoConocido, setSinCaminoConocido] = useState(false)
  /** Un gesto del jugador en curso: seguirle ahora le quitaría el mapa de las manos. */
  const gestoRef = useRef(false)
  /** Para reaplicar el modo 2D/3D (capas visibles) cuando cambia el botón. */
  const aplicarModoRef = useRef<(() => void) | null>(null)
  /**
   * 20/11 (QA: «3D→2D, los nodos pierden el cartel con el número ~300 ms; 2D→3D, el nodo 1 falta ~150 ms»): las imágenes
   * del otro modo (moneda 2D, poste y moneda 3D) se hornean al pintar los nodos, no cuando el cambio de modo las pide:
   * pedidas en ese momento llegaban a la capa unos fotogramas tarde y el nodo se veía sin cartel.
   */
  const precargarImagenesRef = useRef<(ids: readonly unknown[]) => void>(() => undefined)
  /**
   * 7/11: monedas (2D, o 3D con el mapa sin inclinar) o los nodos 3D de siempre con su poste. Se cambia al CRUZAR un
   * umbral de inclinación con histéresis (a postes por encima de 12°, a monedas por debajo de 8°): un único cambio de
   * diseño en el momento del cruce, sin fundidos (animar la opacidad con `setPaintProperty` repinta todas las texturas
   * del terreno en cada paso, ver la memoria de rendimiento del mapa) y con las imágenes ya horneadas.
   */
  const [monedas, setMonedas] = useState(!tresD)
  const monedasRef = useRef(!tresD)
  // El reparto de los nodos cercanos en arco (repartoDeNodos.ts), con la vista del mapa de ahora.
  const pintarNodosRef = useRef<() => void>(() => {})
  // Dónde se dibuja el nodo en juego (puede ir apartado en arco): también se abre tocándolo ahí.
  const sitioDelActualRef = useRef<{ lat: number; lon: number; color: string } | null>(null)
  /** Los nodos en 3D (three.js dentro del mapa). Se crea una vez. */
  const capaNodosRef = useRef<CapaNodosTresD | null>(null)
  if (!capaNodosRef.current) capaNodosRef.current = crearCapaNodosTresD(CAPA_NODOS_TRES_D)
  const tresDRef = useRef(tresD)
  tresDRef.current = tresD
  /** La red de caminos, si el panel la preparó; null mientras no está o si no hay. */
  /** La red de caminos, en su worker; `redLista` re-pinta la guía al llegar. */
  const redRef = useRef<RedDeCaminos | null>(null)
  if (!redRef.current) redRef.current = crearRedDeCaminos()
  const [redLista, setRedLista] = useState(false)
  /** Sube cada vez que el worker devuelve una ruta: re-pinta la guía. */
  const [rutaVersion, setRutaVersion] = useState(0)
  const pedidaRef = useRef<{ desde: Punto; hastaClave: string } | null>(null)
  /** Última ruta por caminos calculada, para no recalcular a cada aviso del GPS. */
  const rutaCaminosRef = useRef<RutaGuia | null>(null)
  const guiaLeidaRef = useRef(false)
  /** Última posición a la que se siguió, para no encadenar animaciones por 2 metros. */
  const ultimoSeguimientoRef = useRef<Punto | null>(null)
  /** Callbacks por ref: los escuchadores del mapa se registran una vez. */
  const onUserMapMoveRef = useRef(onUserMapMove)
  onUserMapMoveRef.current = onUserMapMove
  const onRumboRef = useRef(onRumbo)
  onRumboRef.current = onRumbo
  const onTresDRef = useRef(onTresD)
  onTresDRef.current = onTresD
  /** 8/11: el modo lo acaba de cambiar el gesto: la cámara se queda como la dejó el dedo (sin la inclinación del botón). */
  const tresDPorGestoRef = useRef(false)
  /** Inclinación (°) con la que empezó el gesto de inclinar con dos dedos; null si no hay gesto. */
  const inclinandoConDedoRef = useRef<number | null>(null)
  const followPlayerRef = useRef(followPlayer)
  followPlayerRef.current = followPlayer
  /** Último encuadre atendido, para no repetir el mismo `token`. */
  const ultimoEncuadreRef = useRef<number | null>(null)
  /** Ya se centró una vez en ti (la primera va sin animación, ver el encuadre). */
  const primerEncuadreEnTiRef = useRef(false)
  const focusRequestRef = useRef(focusRequest)
  focusRequestRef.current = focusRequest
  /** Tu color de equipo (#rrggbb en minúsculas) y el aura del GPS, para el bucle de dibujo. */
  const miColorRef = useRef('#3b82f6')
  const auraRef = useRef('ninguna')
  /** Tu foto de perfil (vista 2D), si el servidor te la sirve. */
  const miFotoRef = useRef<string | null>(null)
  const gpsAccuracyRef = useRef<number | null>(gpsAccuracy)
  gpsAccuracyRef.current = gpsAccuracy
  /**
   * 23/11: UNA sola fuente de la posición de cada jugador (posicion/fuentePosicion.ts): real (filtro + banda muerta +
   * deslizamiento) y dibujo (real + apartado del poste). Retrato, cuerpo, abanico, aro y pulso la leen; la cámara sólo
   * proyecta. `yoRef` es tu deslizador dentro de ella (la cámara que te sigue y tu rumbo lo leen).
   */
  const fuenteRef = useRef(new FuentePosicion())
  /**
   * 24/11: la moneda cuenta para quien se ve en retrato y sólo con las monedas puestas (2D): `1 - mezcla` de su cuerpo,
   * así que el fundido 3D <-> 2D la mete y la saca poco a poco.
   */
  // 25/11: lo que se ve tu cuerpo 3D (el fundido de vista): tu cuerpo sale de la peana con ese peso.
  // 27/11: con movimiento reducido, los demás encogen y crecen sin animación.
  fuenteRef.current.reducido = prefiereMenosMovimiento(typeof window !== 'undefined' ? window.matchMedia?.bind(window) : undefined)
  fuenteRef.current.pesoCuerpo ??= (id) => {
    // 11/12 (el organizador: «si desamplío en 3D mi jugador se aleja»): tu cuerpo, como tu retrato, SIEMPRE en tu posición. Con peso, la
    // fuente lo sacaba de la peana del nodo (hasta TOPE_APARTADO_M, y esa peana crece en metros al alejarte).
    if (id === CLAVE_YO && TU_SOBRE_LA_MONEDA !== 'al-lado') return 0
    const capa = avataresRef.current
    return capa ? capa.mezcla(id) : enTresDRef.current.has(id) ? 1 : 0
  }
  fuenteRef.current.pesoMoneda ??= (id) => {
    if (!monedasRef.current || (id === CLAVE_YO && TU_SOBRE_LA_MONEDA !== 'al-lado')) return 0
    const capa = avataresRef.current
    return 1 - (capa ? capa.mezcla(id) : enTresDRef.current.has(id) ? 1 : 0)
  }
  const yoRef = useRef(fuenteRef.current.deslizador(CLAVE_YO, 'yo'))
  /** Los postes de los nodos (donde se dibujan al zoom del reparto): el disco de suelo donde nadie se queda. */
  const postesRef = useRef<Poste[]>([])
  /** Qué abanicos hay puestos (para no repetir el mismo en cada dibujo). */
  const firmaAbanicosRef = useRef('')
  /** 16/11: vista lejana (jugadoresEnMapa.estaLejos) de la última pasada. */
  const lejosRef = useRef<boolean | undefined>(undefined)
  /**
   * 16/12 (el dueño: «de lejos un 13, amplío, salen en 2D y luego pasan a 3D»): el plan de JUGADORES va como de lejos (los que se tapan,
   * un icono con su número) también con la vista 3D por debajo del zoom de los cuerpos (`ZOOM_MINIMO_CUERPOS`) y, al cruzarlo, hasta que los
   * cuerpos están listos (`esperandoCuerpos`): el cambio es de una vez, sin retratos ni hueco en medio. Los nodos siguen con `lejosRef`.
   */
  const lejosJugadoresRef = useRef<boolean | undefined>(undefined)
  const esperaDelGrupoRef = useRef(0)
  const TOPE_DEL_GRUPO_MS = 5000
  /**
   * 25/12: con cuerpos en camino el número espera por ellos. 29/12 (el dueño: «se veían 2 personajes en 2D y a los 10-15 segundos aparecieron todos»): quien
   * decide cuándo salen es la capa (`ESPERA_CON_GRUPO_MS` desde que hay uno listo); esto sólo es un seguro por si no saliera ninguno. Abrirlo antes sacaba a todos en plano.
   */
  const TOPE_CON_CUERPOS_MS = 25000
  /** 31/12: lo que la pantalla de carga espera, con el mapa ya listo, a que los cuerpos de la vista estén montados (ver `esperarCuerpos`). */
  const TOPE_DE_CUERPOS_BAJO_EL_VELO_MS = 8000
  const lejosDeJugadores = (zoom: number): boolean => {
    if (estaLejos(zoom)) {
      esperaDelGrupoRef.current = 0
      return true
    }
    const inclinacion = mapaRef.current?.getPitch() ?? 0
    const con3D = tresDRef.current ?? inclinacion >= INCLINACION_MINIMA_GRADOS
    if (!con3D) {
      esperaDelGrupoRef.current = 0
      return false
    }
    if (zoom < ZOOM_MINIMO_CUERPOS) return true
    // desde z16 con la vista 3D, el grupo se queda hasta que los cuerpos de TODOS están (la capa lo dice: `cuerposEnsenados`)
    // y nunca más de `TOPE_DEL_GRUPO_MS` (6.12.61: «el 13 no pasa a cuerpos»): si la capa no da el cambio por hecho, se sueltan igual, sin retrato mezclado
    // (los que falten entran solos como cuerpos cuando se montan)
    const espera = avataresRef.current?.cuerposEnsenados() !== true
    // 21/12 (el dueño, iPhone: «de 2D a 3D aparecen de golpe»): si ya estaban sueltos (retratos de cerca), NO se juntan en el grupo para esperar:
    // con el grupo todos caían a un «+7» y la foto se iba ~2 s, y luego salían de golpe. Cada retrato sigue en su sitio y se funde con su cuerpo.
    if (espera && esperaDelGrupoRef.current === 0 && lejosJugadoresRef.current === false) return false
    if (!espera) {
      esperaDelGrupoRef.current = 0
      return false
    }
    const ahora = performance.now()
    if (esperaDelGrupoRef.current === 0) {
      esperaDelGrupoRef.current = ahora
      for (const tope of [TOPE_DEL_GRUPO_MS, TOPE_CON_CUERPOS_MS]) window.setTimeout(() => setGiroDeLaVista((v) => v + 1), tope + 100)
    }
    return ahora - esperaDelGrupoRef.current < (avataresRef.current?.cuerposEnCamino() ? TOPE_CON_CUERPOS_MS : TOPE_DEL_GRUPO_MS)
  }
  /** 13/12: el cuarto de nivel de zoom de la última pasada del plan de jugadores. */
  const cuartoDeZoomRef = useRef(Number.NaN)
  const firmaPlanRef = useRef('')
  const gruposDeNodosRef = useRef(new Map<string, { puntos: [number, number][] }>())
  /** ¿Los nodos están pintados agrupados (a vista de región)? Para rehacerlos al cruzar el umbral en pleno gesto. */
  const gruposDeNodosActivosRef = useRef<boolean | undefined>(undefined)
  /** 16/12: los grupos de nodos (sus miembros) que se pintarían a este zoom, para rehacerlos con fundido cuando cambian (`firmaDeGruposRef`, rellena `pintarNodos`). */
  const firmaDeGruposRef = useRef<() => string>(() => '')
  const firmaDeGruposVistaRef = useRef<string | null>(null)
  const pasoDeGruposRef = useRef(Number.NaN)
  /** 21/12: ¿algún nodo se dibuja apartado de su sitio viendo la ruta entera? (lo pone `pintarNodos`). */
  const nodosApartadosRef = useRef(false)
  /** Cuándo se rehízo por última vez tu punto del mapa (ver `dibujarMovil`). */
  const ultimoPuntoPropioRef = useRef(0)
  /** 22/11: cuándo se rehízo la fuente de los demás y con quién (ver `dibujarMovil`). */
  const ultimosOtrosRef = useRef({ en: 0, claves: '' })
  type BaseOtro = {
    clave: string
    lat: number
    lon: number
    /** Color de equipo si es un jugador suelto (lleva aro y flecha); null en un grupo. */
    color: string | null
    props: Record<string, unknown>
    /** Su aspecto 3D si es un jugador suelto y está conectado; null si va en grupo o sin conexión. */
    aspecto: Aspecto | null
    /** Su personaje y su foto de perfil (si tiene), para el retrato de la vista 2D; null en un grupo. */
    mx: MxId | null
    foto: string | null
    aparte?: ElementoDeMapa['aparte']
    /** 15/12: la escala con que se veía al irse (los que se desvanecen); los demás, la de la fuente. */
    escala?: number
  }
  const basesOtrosRef = useRef<BaseOtro[]>([])
  /** 13/12: el cruce de 600 ms cuando un grupo se abre en retratos o los que se pisan pasan a un grupo (fundidoDeJugadores.ts). */
  const fundidoOtrosRef = useRef(crearFundidoDeJugadores<BaseOtro>())
  // 15/12: al abrirse un grupo cada uno sale del icono hacia su sitio (y al formarse, va hacia él): `salidaDeGrupo`.
  const salidasRef = useRef(crearSalidasDeGrupo((j) => claveDeJugador(j as Parameters<typeof claveDeJugador>[0])))
  const bucleActivoRef = useRef(false)
  const movilRef = useRef<{ dibujar: () => boolean; arrancar: () => void } | null>(null)
  const sincronizarTresDRef = useRef<() => void>(() => undefined)
  /** La celebración de un nodo completado, y qué hay pendiente de empezar. */
  const celebracionRef = useRef(new Celebracion())
  const celebracionEnRef = useRef<{ lat: number; lon: number } | null>(null)
  /** Índice del nodo recién hecho cuya moneda va dorada (sólo durante la celebración) y el aviso para volver a la normal. */
  const oroRef = useRef(-1)
  const oroTimerRef = useRef(0)
  const pendienteCelebrarRef = useRef<{ plan: NonNullable<ReturnType<typeof decidirCelebracion>>; desde: number } | null>(null)
  const nivelPrevioRef = useRef<number | null>(null)
  const nivelRef = useRef(currentLevel)
  nivelRef.current = currentLevel
  /** Hasta cuándo no se sigue al jugador con la cámara (celebración y vuelo en curso). */
  const retenerSeguimientoRef = useRef(0)
  /** 16/12: el zoom con que ibas siguiéndote (se anota al acabar cada movimiento mientras sigues): la diana vuelve a él. */
  const vistaSiguiendoRef = useRef<{ zoom: number } | null>(null)
  const celebrarRef = useRef<(() => void) | null>(null)
  /** 01/01: el nivel que llevaba cada compañero y quién tiene un festejo por hacer (espera si el mapa está tapado). */
  const nivelesDeOtrosRef = useRef(new Map<string, number>())
  const porFestejarRef = useRef(new Map<string, number>())
  const festejarOtros = useCallback(() => {
    if (mapaCubierto()) return
    let turno = 0
    for (const [clave, desde] of porFestejarRef.current) {
      // Uno tras otro: todos a la vez parecería una coreografía.
      if (performance.now() - desde < CADUCA_ESPERANDO_MS) window.setTimeout(() => avataresRef.current?.festejar(clave), 300 * ++turno)
    }
    porFestejarRef.current.clear()
  }, [])
  /** Al acabar la ruta, la vista de la ruta entera espera al festejo: se cancela si el jugador toca el mapa. */
  const verRutaRef = useRef(0)
  /** La cámara está encuadrando al compañero que tocaste: su ficha espera para crear el muñeco (el tirón). */
  const encuadrandoRef = useRef(false)
  const cortarCelebracionRef = useRef<(() => void) | null>(null)
  /** Lo andado del tramo en juego y el trazado de ese tramo (para cortarlo en tu posición). */
  const tramoActualRef = useRef<Punto[]>([])
  const [progresoRuta, setProgresoRuta] = useState({ clave: '', m: 0 })
  const progresoRutaPrevio = useRef({ clave: '', m: 0 })
  const [mapaListo, setMapaListo] = useState(false)
  /** 30/12: su primer fotograma, aún bajo la pantalla de carga (`mapaListo` llega cuando acaba `calentar`, hasta ~5 s después). */
  const [mapaPintado, setMapaPintado] = useState(false)
  const [elegido, setElegido] = useState<AvatarConfig | null>(null)
  const usuarioYo = String(selfProfile?.user || selfProfile?.id || '')
  /**
   * Tu aspecto 3D: el que acabas de elegir; si hay uno pendiente de subir, el del
   * móvil; si no, el del servidor (si lo eligió él); si no, el del móvil, y si no
   * hay nada, el que te toca por tu id (igual en todos los móviles).
   */
  const avatarServidor = normalizarAvatar(selfProfile?.character_chosen ? selfProfile?.avatar : null)
  const miAspecto: Aspecto =
    partsAAspecto(elegido?.parts) ??
    partsAAspecto(usuarioYo && hayPendiente(usuarioYo) ? avatarLocal(usuarioYo)?.parts : null) ??
    partsAAspecto(avatarServidor?.parts) ??
    partsAAspecto(usuarioYo ? avatarLocal(usuarioYo)?.parts : null) ??
    aspectoPorDefecto(usuarioYo || 'player')
  const miAspectoRef = useRef<Aspecto>(miAspecto)
  miAspectoRef.current = miAspecto
  /** Los avatares 3D (complemento de la capa three.js) y quiénes van en 3D ahora mismo. */
  const avataresRef = useRef<ComplementoDeAvatares | null>(null)
  /** 7/11: quién va en el abanico (3D, sin sitio) y los abanicos puestos en el mapa (abanicoDeJugadores.ts). */
  const enAbanicoRef = useRef<ReadonlySet<string>>(new Set())
  const abanicosRef = useRef<ReturnType<typeof crearAbanicos> | null>(null)
  /** 11/11: el aro que late alrededor de TU retrato (marcador del DOM; ver `ponerPulsoPropio`). */
  const pulsoPropioRef = useRef<{ marcador: maplibregl.Marker; el: HTMLElement; mapa: maplibregl.Map } | null>(null)
  const sitioPulsoRef = useRef<{ lat: number; lon: number } | null>(null)
  /** 25/12: dónde va AHORA (con el zoom de este fotograma) un grupo que taparía tu retrato sin estar a tu lado (`sitioAparte`); null si no va aparte. */
  const aUnLadoRef = useRef((aparte: ElementoDeMapa['aparte']) => {
    const yo = sitioPulsoRef.current
    return aparte && yo ? sitioAparte(yo, aparte, mapaRef.current?.getZoom() ?? ZOOM_MINIMO_AVATARES) : null
  })
  const ponerPulsoPropioRef = useRef<() => void>(() => undefined)
  const obtenerAvatares = useCallback(() => avataresRef.current, [])
  const otrosCrudosRef = useRef(otherPlayers)
  otrosCrudosRef.current = otherPlayers
  /** Pone la capa three.js (con los avatares) en el mapa si falta: tras cargar el estilo y tras rehacerlo. */
  const aplicarCapaAvataresRef = useRef<(() => void) | null>(null)
  const enTresDRef = useRef<ReadonlySet<string>>(new Set())
  // 20/11: ¿modo organizador en este dispositivo? (utils/modoOrganizador.ts): sólo con él, o con `?depurar-mapa`, hay panel.
  const [organizadorVista, setOrganizadorVista] = useState(() => organizadorActivo())
  useEffect(() => {
    const alCambiar = () => setOrganizadorVista(organizadorActivo())
    window.addEventListener(EVENTO_ORGANIZADOR, alCambiar)
    return () => window.removeEventListener(EVENTO_ORGANIZADOR, alCambiar)
  }, [])
  const marcadoresNodosRef = useRef<maplibregl.Marker[]>([])
  /** Miniatura de cada foto por nombre de icono, para dibujarla cuando el mapa la pida. */
  const fotosPorIconoRef = useRef(new Map<string, string>())
  /** 14/12: miniaturas ya bajadas (el icono se rehace con la foto sin esperar). */
  const miniaturasRef = useRef(new Map<string, HTMLImageElement>())
  const coleccionFotosRef = useRef<GeoJSON.FeatureCollection | null>(null)
  /** Los sitios de fotos (de campo y de nodo) para la vista 3D, su complemento de la escena y si toca enseñarlo ahora. */
  const gruposCartelesRef = useRef<SitioDeCartel[]>([])
  /** 29/12: dónde se dibuja cada nodo ahora (de ahí cuelgan sus fotos) y cuáles tienen alguna (la gente deja sitio también a la miniatura). */
  const sitiosDeNodosRef = useRef(new Map<string, { lat: number; lon: number }>())
  const nodosConFotoRef = useRef(new Set<string>())
  const cartelesRef = useRef<CartelesDeFotos | null>(null)
  const conCartelesRef = useRef(false)
  /** 21/12: la miniatura 2D ya se fue (acabó su fundido): hasta entonces sigue en el mapa aunque esté entrando la pieza 3D. */
  const fotos2DFueraRef = useRef(false)
  /** 21/12: registra una imagen del mapa antes de que la pida una capa (lo pone el efecto del mapa). */
  const prepararImagenRef = useRef<(id: string) => void>(() => {})
  const repintarFotosRef = useRef<() => void>(() => undefined)
  /** Lo último recibido, para resolver un toque sobre una foto sin cerrar props viejas. */
  const fotosRef = useRef<FieldProof[]>([])
  /** Las fotos por sitio: el visor abre el grupo entero, empezando por la tocada. */
  const gruposFotosRef = useRef<FieldProof[][]>([])
  const abrirFotosRef = useRef<((proofs: FieldProof[]) => void) | undefined>(undefined)

  /** Lo último que se mandó pintar a cada fuente, para poder reintentarlo. */
  const ultimoDatoRef = useRef(new Map<string, GeoJSON.FeatureCollection>())
  /**
   * Lo que tiene DE VERDAD cada fuente: el objeto de la fuente y los datos
   * que se le dieron. `setData` no mira si es lo mismo: recorta y recoloca
   * la fuente entera cada vez. Y `volcarPendientes` cuelga de `styledata`,
   * que salta con CADA cambio de estilo -diez por segundo, por `latir`-:
   * todo el trazado, los nodos y las fotos se reteselaban sin parar. Eran
   * los nodos y fotos que aparecían y desaparecían y los tirones al hacer
   * zoom. Sólo se vuelca a una fuente nueva (tras rehacer el estilo) o lo
   * que de verdad ha cambiado.
   */
  const aplicadoRef = useRef(
    new Map<string, { fuente: maplibregl.GeoJSONSource; datos: GeoJSON.FeatureCollection; json: string }>()
  )
  /** La ruta se encuadra una vez al entrar, no cada vez que llegan datos. */
  const encuadreInicialRef = useRef(false)
  /** Sube cuando hay que repintar todo: el estilo se rehizo por debajo. */
  const [versionEstilo, setVersionEstilo] = useState(0)

  useEffect(() => {
    if (!contenedorRef.current || mapaRef.current) return

    const centro =
      initialCenter ||
      (currentStage?.lat != null && currentStage?.lon != null
        ? { lat: currentStage.lat, lon: currentStage.lon }
        : { lat: 42.4333, lon: -3.65 })

    // Sin WebGL, MapLibre lanza al construirse. Se mira antes -una vez por sesión, ver sinMapa.ts- y también se atrapa el lanzamiento, por si el
    // navegador cambia de opinión entre una cosa y otra.
    let mapaCreado: maplibregl.Map | null = null
    // Diagnóstico (`?mapa=…`, ver conmutadoresMapa.ts): sin parámetro ni sesión, ninguno y nada cambia.
    // 20/11: sin modo organizador ni `?depurar-mapa`/`?mapa=` en la dirección, los conmutadores guardados se restablecen a «Normal»
    // (antes el ahorro, que añade los suyos, enseñaba el panel de desarrollo a cualquier jugador).
    const conParametroDeMapa = (() => {
      try {
        return new URLSearchParams(window.location.search).has('mapa')
      } catch {
        return false
      }
    })()
    if (organizadorActivo() || hayDepuracionDeMapa() || conParametroDeMapa) {
      conmutadoresActivos = leerConmutadores(window.location.search, almacenDeSesion())
    } else {
      guardarConmutadores([], almacenDeSesion())
      conmutadoresActivos = []
    }
    // 30/10: modo ahorro de batería (conmutadoresMapa.ts): con batería baja o activado a mano, el mapa más ligero.
    vigilarBateria(window.localStorage)
    conmutadoresActivos = conAhorro(conmutadoresActivos, ahorroActivo(window.localStorage))
    // 6/11: los colores del tema, ANTES de construir el estilo: así no hace falta ningún setPaintProperty al montar.
    refrescarColoresDelMapa()
    const pixelRatioForzado = pixelRatioDelMapa(conmutadoresActivos, window.devicePixelRatio)
    registrarProtocoloDeCerca(maplibregl.addProtocol)
    if (hayWebGL()) {
      try {
        mapaCreado = new maplibregl.Map({
      ...(pixelRatioForzado ? { pixelRatio: pixelRatioForzado } : {}),
      container: contenedorRef.current,
      center: [centro.lon, centro.lat],
      // 17 (antes 16): el zoom al que se centra en ti. Abrir en otro hacía que al llegar el GPS el mapa
      // se moviera y acercara justo al entrar (5.59).
      zoom: 17,
      // Inclinado ya al abrir, no animándose desde plano: con la vista 3D
      // por defecto, empezar en plano y bascular al montar se ve como un
      // tirón cada vez que entras.
      pitch: tresD ? PITCH_3D : 0,
      attributionControl: false,
      /**
       * SIN antialiasing de contexto (MSAA). Se probó en 5.25.24 y en el
       * móvil no se notó nada, pero desde entonces las fotos del mapa
       * aparecían y desaparecían: con relieve, MapLibre decide qué
       * símbolos tapa el terreno leyendo profundidad, y con el lienzo
       * multimuestreado eso se rompe. La calidad de lo 3D va por otro
       * lado: texturas difuminadas y geometría con más caras.
       *
       * Tope de zoom 19,5: la foto aérea no tiene más detalle que z19, y
       * por encima el mapa estira píxeles; eso era "amplío mucho y se
       * pixela", y ningún antialiasing lo arregla.
       */
      maxZoom: 19.5,
      /**
       * 10 hasta conocer la ruta; luego `zoomMinimoParaRuta` lo baja (hasta 8) lo justo para verla entera con un 30 % de margen (13/12,
       * Óscar: «la vista no se aleja mucho, se aleja hasta un punto y no más, es feo»; antes siempre 10: 06/12 11, 07/12 10).
       * Con teselas de 256 px MapLibre pide un nivel más (z9 a z8): el paquete offline lleva imagen desde z3 (NIVELES: z9 a 260 km, z10 a 180)
       * y relieve desde z8 (la fuente de elevación tiene `minzoom: 8`), y el servidor sirve esos niveles con su margen; fuera de lo
       * guardado, sin red, sale el color de fondo (el de la foto, sin gris: COLOR_FONDO_SIN_TESELA) con la ruta y los nodos encima.
       */
      minZoom: 10,
      /**
       * Nodos y fotos sin fundido: al cruzar de un zoom a otro MapLibre
       * rehace los símbolos y los fundía -300 ms- entre el viejo y el
       * nuevo. Era el "desamplío y los nodos desaparecen y aparecen".
       */
      fadeDuration: 0,
      // Al pellizcar, las teselas pedidas siguen su curso: cancelarlas a
      // cada paso del gesto dejaba el mapa en blanco hasta soltar.
      cancelPendingTileRequestsWhileZooming: false,
      /**
       * Más teselas en memoria: ocho niveles de zoom en vez de cinco. Al
       * desampliar y volver, lo que ya se vio sigue ahí en vez de leerse y
       * decodificarse otra vez ("se tiene que cargar de vuelta").
       */
      maxTileCacheZoomLevels: 8,
      // 23/11: las teselas (satélite, relieve, casas) no caducan durante la sesión: sin repetir peticiones ni decodificados a mitad de gesto.
      refreshExpiredTiles: false,
      // El estilo va declarado en crudo, NO por URL: una URL de estilo
      // sería una petición más que falla sin cobertura, justo lo que no
      // puede pasar en el monte. Sin sprites ni fuentes por el mismo
      // motivo: cada recurso externo es otra cosa que puede faltar.
      style: estiloDelMapa(),
        })
      } catch {
        mapaCreado = null
      }
    }
    if (!mapaCreado) {
      setSinWebGL(true)
      // La pantalla de carga espera a `onListo`: sin mapa, no hay nada que esperar.
      onListoRef.current?.()
      return
    }
    const mapa = mapaCreado

    mapaRef.current = mapa
    /*
     * 06/12: siguiéndote, el doble toque (y el toque con dos dedos para alejar) acerca sobre ti, como pellizcar y la rueda.
     * MapLibre no tiene opción para eso: acercaba sobre el dedo (300 ms) y al soltar `seguirA` volvía a ti (600 ms), dos
     * movimientos con un tirón en medio. Sólo se tocan los suyos (llevan `originalEvent` y `around`), no los del código.
     */
    const deslizarDeMapLibre = mapa.easeTo.bind(mapa)
    mapa.easeTo = ((opciones, datos) =>
      deslizarDeMapLibre(
        followPlayerRef.current && datos?.originalEvent && opciones.around ? { ...opciones, around: undefined } : opciones,
        datos
      )) as typeof mapa.easeTo
    // 23/11: menos píxeles mientras la cámara se mueve (ver mapa/movimientoLigero.ts); quieto, el mapa de siempre.
    const ligero: LigeroDelMapa = aligerarMientrasSeMueve(mapa)
    const soltarAhorroEnVivo = aplicarAhorroEnVivo(mapa, ligero)
    // 29/11: las teselas que fallaron (o salieron de menos calidad con poca red) se vuelven a pedir al volver la red.
    const soltarRepintado = repintarAlVolverLaRed(mapa)
    /*
     * 5.53: sin tope de fotogramas. 5.52 envolvía `mapa._render` (privado de MapLibre) en calidad baja, y el iPhone
     * SIEMPRE es calidad baja (Safari no da `deviceMemory` y da pocos núcleos): era la única pieza nueva del pintado
     * que sólo corría en el móvil donde el mapa salió borroso. Fuera; la batería ya la cuida el latido.
     */

    /**
     * Sin botón de créditos sobre el mapa (`attributionControl: false`). La atribución de las fuentes sigue en su
     * estilo y los textos están en `creditosMapa.ts`, visibles al pie de la pantalla de carga.
     */

    /**
     * Contexto WebGL perdido (iOS al volver de la cámara, o con poca memoria). MapLibre rehace lo suyo al recuperarlo;
     * la capa three.js (nodos y avatares) tiene su propio renderizador sobre ese contexto, que ya no vale: se quita y se
     * vuelve a poner (al ponerla crea uno nuevo, que vuelve a subir geometrías y texturas) y se redibuja todo.
     */
    const alRecuperarContexto = () => {
      try {
        if (mapa.getLayer(CAPA_NODOS_TRES_D)) mapa.removeLayer(CAPA_NODOS_TRES_D)
      } catch {
        // Estilo a medias: el siguiente `styledata` la pone.
      }
      aplicarCapaAvataresRef.current?.()
      movilRef.current?.dibujar()
      capaNodosRef.current?.repintar()
      mapa.triggerRepaint()
    }
    mapa.on('webglcontextrestored', alRecuperarContexto)

    /**
     * Imagen de chincheta dibujada al vuelo.
     *
     * MapLibre pide la imagen la primera vez que una capa la nombra y no
     * la tiene. Se dibuja aquí en un canvas, con el número horneado, y se
     * registra. Funciona igual tras un rehecho del estilo -que borra las
     * imágenes-: las pide otra vez y se vuelven a dibujar.
     *
     * Formato del nombre: `nodo-<número>-<estado>`.
     */
    // 22/11: las bolas 3D horneadas en otra apertura se leen de IndexedDB antes de hornear ninguna: el resolvedor de
    // MapLibre espera esta promesa. Sin tope propio (abrir IndexedDB ya tiene el suyo): con 1,5 s, a CPU ×4, se perdía la
    // carrera y se horneaban las 25 igual (6-8 s de hilo principal, más que cualquier espera).
    let bolasLeidas = false
    const bolasGuardadas = cargarBolasGuardadas().then(() => {
      bolasLeidas = true
    })
    const alFaltarImagen = (evento: { id: string }): void | Promise<void> => {
      if (!bolasLeidas && /^nodo3dm?-/.test(evento.id)) return bolasGuardadas.then(() => alFaltarImagen(evento))
      if (evento.id === ICONO_HUECO_3D) {
        if (mapa.hasImage(evento.id)) return
        // El hueco tocable de quien va en 3D: 56 × 96 px a tamaño 1 (~63 × 107 a z16, ~100 × 170 a z19,5): el cuerpo mide
        // 80-126 px y un dedo necesita ~44 px de ancho. Transparente: sólo sirve para recibir el toque.
        mapa.addImage(evento.id, { width: 56, height: 96, data: new Uint8Array(56 * 96 * 4) }, { pixelRatio: 1 })
        return
      }
      const conFoto = leerIdDeFoto(evento.id)
      if (conFoto) {
        if (mapa.hasImage(evento.id)) return
        // Su foto de perfil (vista 2D). Mientras llega sale la cara de su personaje; al llegar se repinta.
        const imagen = dibujarRetratoConFoto(conFoto.url, conFoto.mx, conFoto.color, () => {
          const nueva = dibujarRetratoConFoto(conFoto.url, conFoto.mx, conFoto.color)
          if (nueva && mapaRef.current === mapa && mapa.hasImage(evento.id)) mapa.updateImage(evento.id, nueva)
        })
        if (imagen) mapa.addImage(evento.id, imagen, { pixelRatio: 3 })
        return
      }
      const retrato = leerIdDeRetrato(evento.id)
      if (retrato) {
        if (mapa.hasImage(evento.id)) return
        // Sin foto: su silueta en su color (5/11: nunca la cara del personaje), que no espera a nada.
        const imagen = dibujarRetratoDeMapa(retrato.mx, retrato.color)
        if (imagen) mapa.addImage(evento.id, imagen, { pixelRatio: 3 })
        return
      }
      const sueloJugador = /^pjs-([0-9a-f]{6})-([01])$/.exec(evento.id)
      if (sueloJugador) {
        if (mapa.hasImage(evento.id)) return
        const imagen = dibujarSueloDeJugador(`#${sueloJugador[1]}`, sueloJugador[2] === '1')
        if (imagen) mapa.addImage(evento.id, imagen, { pixelRatio: 3 })
        return
      }
      // 28/11: «nodos-grupo-<etiqueta>-<estado.tipo>_<estado.tipo>…» (hasta 3 colores): una pila de monedas, no un disco negro.
      const grupoNodos = /^nodos-grupo-([\d×–]+)-([a-z._]+)$/.exec(evento.id)
      if (grupoNodos) {
        if (mapa.hasImage(evento.id)) return
        const capas = grupoNodos[2].split('_').map((c) => {
          const [estado, tipo] = c.split('.')
          return { estado, tipo: tipo as TipoDeNodo }
        })
        const imagen = dibujarPilaDeMonedas(grupoNodos[1], capas)
        if (imagen) mapa.addImage(evento.id, imagen, { pixelRatio: 3 })
        return
      }
      const mas = /^otros-mas-(\d+)$/.exec(evento.id)
      if (mas) {
        if (mapa.hasImage(evento.id)) return
        const imagen = dibujarMasEnRetrato(Number(mas[1]))
        if (imagen) mapa.addImage(evento.id, imagen, { pixelRatio: 3 })
        return
      }
      const grupoOtros = /^otros-grupo-(\d+)$/.exec(evento.id)
      if (grupoOtros) {
        if (mapa.hasImage(evento.id)) return
        const imagen = dibujarGrupo(Number(grupoOtros[1]))
        if (imagen) mapa.addImage(evento.id, imagen, { pixelRatio: 3 })
        return
      }
      if (
        evento.id === ICONO_FLECHA_RUTA ||
        evento.id === ICONO_FLECHA_LEJOS ||
        evento.id === ICONO_CELEB_ONDA ||
        evento.id === ICONO_CELEB_CHISPA ||
        evento.id === ICONO_CELEB_INSIGNIA ||
        evento.id === ICONO_CELEB_BRILLO
      ) {
        if (mapa.hasImage(evento.id)) return
        const imagen =
          evento.id === ICONO_FLECHA_RUTA
            ? dibujarFlechaDeRuta()
            : evento.id === ICONO_FLECHA_LEJOS
              ? dibujarFlechaDeRuta(110)
            : evento.id === ICONO_CELEB_ONDA
              ? dibujarOnda()
              : evento.id === ICONO_CELEB_CHISPA
                ? dibujarChispa()
                : evento.id === ICONO_CELEB_INSIGNIA
                  ? dibujarInsignia()
                  : dibujarBrilloDeNodo(ANCHO_BOLA_PX, ALTO_BOLA_PX, CENTRO_HALO_3D_PX)
        const escala = evento.id === ICONO_CELEB_ONDA ? 2 : 3
        if (imagen) mapa.addImage(evento.id, imagen, { pixelRatio: escala })
        return
      }
      // 07/12: el marcador de grupo («×N»): la miniatura ya guardada de su primera foto, sin pedir nada nuevo.
      const grupoDeFotos = /^grupofoto-(.+)-(\d+)$/.exec(evento.id)
      if (grupoDeFotos) {
        if (mapa.hasImage(evento.id)) return
        const cuantas = Number(grupoDeFotos[2])
        const vacio = dibujarGrupoDeFotos(null, cuantas)
        if (vacio) mapa.addImage(evento.id, vacio, { pixelRatio: 2 })
        const url = fotosPorIconoRef.current.get(`foto-${grupoDeFotos[1]}`)
        if (!url) return
        cargarImagen(url, (imagen) => {
          const lista = dibujarGrupoDeFotos(imagen, cuantas)
          if (!lista || mapaRef.current !== mapa) return
          if (mapa.hasImage(evento.id)) mapa.updateImage(evento.id, lista)
          else mapa.addImage(evento.id, lista, { pixelRatio: 2 })
        })
        return
      }
      // Fotos de campo y montones de nodo (15/12: la miniatura con su piquito).
      const iconoDeFotoPedido = leerIconoDeFoto(evento.id)
      if (iconoDeFotoPedido) {
        registrarIconoDeFoto(mapa, evento.id, fotosPorIconoRef.current.get(`foto-${iconoDeFotoPedido.id}`), miniaturasRef.current, () => mapaRef.current === mapa)
        return
      }
      if (evento.id === ICONO_HALO) {
        if (mapa.hasImage(ICONO_HALO)) return
        const halo = dibujarHalo()
        if (halo) mapa.addImage(ICONO_HALO, halo, { pixelRatio: 3 })
        return
      }
      if (evento.id === ICONO_HALO_3D) {
        if (mapa.hasImage(ICONO_HALO_3D)) return
        const halo = dibujarHalo(CENTRO_HALO_3D_PX, ANCHO_BOLA_PX, ALTO_BOLA_PX)
        if (halo) mapa.addImage(ICONO_HALO_3D, halo, { pixelRatio: 3 })
        return
      }
      const entrada = /^entrada-(checkpoint|qr|minijuego|coleccionable)$/.exec(evento.id)
      if (entrada) {
        if (mapa.hasImage(evento.id)) return
        const imagen = dibujarEntrada(entrada[1] as TipoDeNodo)
        if (imagen) mapa.addImage(evento.id, imagen, { pixelRatio: 2 })
        return
      }
      const suelo = /^suelo-(hecho|actual|pendiente)-(checkpoint|qr|minijuego|coleccionable)$/.exec(evento.id)
      if (suelo) {
        if (mapa.hasImage(evento.id)) return
        const imagen = dibujarSuelo(suelo[1] as 'hecho' | 'actual' | 'pendiente', suelo[2] as TipoDeNodo)
        // 2/12: sin los bordes transparentes (el ancla es el centro): el atlas de la tesela pesa menos (ver recorteDeImagenes.ts).
        if (imagen) mapa.addImage(evento.id, recortarTransparente(imagen, 'centro'), { pixelRatio: 3 })
        return
      }
      const moneda3d = /^nodo3dm-(\d+)-(hecho|actual|pendiente|oro)-(checkpoint|qr|minijuego|coleccionable)$/.exec(evento.id)
      if (moneda3d) {
        if (mapa.hasImage(evento.id)) return
        const dorada3d = moneda3d[2] === 'oro'
        const imagen = renderizarBola(Number(moneda3d[1]), dorada3d ? 'hecho' : (moneda3d[2] as 'hecho' | 'actual' | 'pendiente'), moneda3d[3] as TipoDeNodo, 'moneda', dorada3d)
        // Sin WebGL, la base ya lleva la bola dibujada entera: la moneda, vacía.
        mapa.addImage(evento.id, imagen ? recortarTransparente(imagen, 'abajo') : new ImageData(1, 1), { pixelRatio: 3 })
        return
      }
      const bola3d = /^nodo3d-(\d+)-(hecho|actual|pendiente|oro)-(checkpoint|qr|minijuego|coleccionable)(-grupo)?$/.exec(evento.id)
      if (bola3d) {
        if (mapa.hasImage(evento.id)) return
        const estado3d = bola3d[2] as 'hecho' | 'actual' | 'pendiente' | 'oro'
        const tipo3d = bola3d[3] as TipoDeNodo
        // Objeto 3D renderizado una vez; si este navegador no puede, la bola dibujada. La base del 'oro' es la del hecho de siempre (dorada es la moneda).
        const imagen =
          renderizarBola(Number(bola3d[1]), estado3d === 'oro' ? 'hecho' : estado3d, tipo3d, 'base', false, Boolean(bola3d[4])) ??
          dibujarBola(bola3d[1], estado3d, tipo3d)
        if (imagen) mapa.addImage(evento.id, recortarTransparente(imagen, 'abajo'), { pixelRatio: 3 })
        return
      }
      const moneda = /^moneda-(\d+)-(hecho|actual|siguiente|pendiente|oro)-(checkpoint|qr|minijuego|coleccionable)(-grupo)?$/.exec(evento.id)
      if (moneda) {
        if (mapa.hasImage(evento.id)) return
        const imagen = dibujarMoneda(
          moneda[1],
          moneda[2] as 'hecho' | 'actual' | 'siguiente' | 'pendiente' | 'oro',
          moneda[3] as TipoDeNodo,
          Boolean(moneda[4])
        )
        if (imagen) mapa.addImage(evento.id, recortarTransparente(imagen, 'centro'), { pixelRatio: 3 })
        return
      }
      const bola = /^nodo-(\d+)-(hecho|actual|pendiente)-(checkpoint|qr|minijuego|coleccionable)$/.exec(evento.id)
      if (bola) {
        if (mapa.hasImage(evento.id)) return
        const imagen = dibujarBola(bola[1], bola[2] as 'hecho' | 'actual' | 'pendiente', bola[3] as TipoDeNodo)
        if (imagen) mapa.addImage(evento.id, imagen, { pixelRatio: 3 })
        return
      }
      const partes = /^nodo-(\d+)-(hecho|actual|pendiente)$/.exec(evento.id)
      if (!partes) return
      if (mapa.hasImage(evento.id)) return
      const color =
        partes[2] === 'hecho'
          ? COLOR_NODO_HECHO
          : partes[2] === 'actual'
            ? COLOR_NODO_ACTUAL
            : COLOR_NODO_PENDIENTE
      const imagen = dibujarChincheta(partes[1], color)
      if (imagen) mapa.addImage(evento.id, imagen, { pixelRatio: 2 })
    }
    prepararImagenRef.current = (id) => {
      if (!mapa.hasImage(id)) void alFaltarImagen({ id })
    }
    mapa.on('styleimagemissing', alFaltarImagen)
    // 30/10: MapLibre 6 responde a la maquetación con las imágenes que HAY y avisa de las que faltan DESPUÉS: lo que
    // se añade en `styleimagemissing` ya no entra y la capa se queda sin esa imagen hasta el siguiente setData. Al
    // completar un nodo, el hecho y el nuevo en juego (imágenes nuevas) desaparecían del mapa. El resolvedor se
    // espera ANTES de responder.
    mapa.setMissingStyleImageResolver((id) => alFaltarImagen({ id }))
    precargarImagenesRef.current = (ids) => {
      for (const id of ids) if (typeof id === 'string' && id && !mapa.hasImage(id)) alFaltarImagen({ id })
    }
    // Las fotos que fallaron sin red se piden otra vez al volver y se repintan (5/11: ya no hay caras de personaje).
    const repintarRetratos = () => {
      if (mapaRef.current !== mapa) return
      for (const id of mapa.listImages()) {
        const retrato = leerIdDeRetrato(id)
        const foto = retrato ? null : leerIdDeFoto(id)
        const nueva = retrato
          ? dibujarRetratoDeMapa(retrato.mx, retrato.color)
          : foto
            ? dibujarRetratoConFoto(foto.url, foto.mx, foto.color)
            : null
        if (nueva) mapa.updateImage(id, nueva)
      }
    }
    const alVolverLaRedCaras = () => {
      reintentarFotos(repintarRetratos)
    }
    // 'saga:red-ok' y no 'online' (22/10): con la primera barra suben antes los avances del jugador (ver PlayerApp).
    window.addEventListener('saga:red-ok', alVolverLaRedCaras)

    /**
     * Vigilante: si el estilo no montó, volver a aplicarlo.
     *
     * MapLibre v6 monta el estilo dentro de un `requestAnimationFrame`. Un
     * navegador NO ejecuta fotogramas en una pestaña que no se está
     * pintando, así que si el mapa se crea con la pantalla bloqueada o con
     * la app en segundo plano -algo normalísimo durante los segundos que
     * tarda la descarga offline- ese fotograma no llega, el estilo se
     * queda sin montar y el mapa se ve EN BLANCO, con los nodos flotando
     * encima porque son marcadores del DOM y esos sí aparecen.
     *
     * No da ningún error ni se recupera solo si el fotograma pendiente se
     * perdió. Volver a aplicar el estilo al recuperar visibilidad cuesta
     * nada y evita quedarse mirando un mapa vacío en mitad del monte.
     */
    /**
     * Volcar en el mapa lo que no cupo antes.
     *
     * `styledata` salta cada vez que el estilo cambia de estado, incluida
     * la primera vez que termina de montarse. Es el momento exacto en que
     * las fuentes pasan a existir y hay que rellenarlas con lo que ya se
     * había calculado mientras tanto.
     */
    /**
     * La capa three.js (donde viven los avatares 3D) se pone encima de los símbolos de
     * jugador y debajo de la celebración. Los nodos NO se pintan en ella: siguen siendo
     * los símbolos horneados de siempre. Si el estilo se rehace la capa desaparece, y
     * esto la vuelve a poner.
     */
    aplicarCapaAvataresRef.current = () => {
      const vivo = mapaRef.current
      const capa = capaNodosRef.current
      if (!vivo || !capa || !avataresRef.current) return
      try {
        if (!vivo.getLayer(CAPA_NODOS_TRES_D) && vivo.getLayer(CAPA_CELEB_ONDA)) {
          vivo.addLayer(capa.capa, CAPA_CELEB_ONDA)
        }
      } catch {
        // Estilo a medias: se repite en el siguiente `styledata`.
      }
    }
    // 07/12: las fotos ya no se suben sobre los jugadores (Óscar: «la foto queda solapada encima de mi jugador»): van en su sitio del
    // estilo, bajo los nodos y los jugadores, y las de campo abierto cuelgan por debajo de los pies (BAJO_LOS_PIES_FOTO).
    /**
     * 04/11: cambiar una propiedad de diseño SÓLO si cambia. `setLayoutProperty` repinta el mapa aunque el valor sea el
     * mismo, y esto va colgado de `styledata`, que salta con cada cambio de estilo (también con estos): medido andando,
     * ~13 llamadas por segundo y el mapa repintando por ellas sin que cambiara nada.
     */
    const ponerDiseno = (
      vivo: maplibregl.Map,
      capa: string,
      propiedad: Parameters<maplibregl.Map['setLayoutProperty']>[1],
      valor: Parameters<maplibregl.Map['setLayoutProperty']>[2]
    ) => {
      if (JSON.stringify(vivo.getLayoutProperty(capa, propiedad)) === JSON.stringify(valor)) return
      vivo.setLayoutProperty(capa, propiedad, valor)
    }
    const volcarPendientes = () => {
      const vivo = mapaRef.current
      if (!vivo) return
      aplicarCapaAvataresRef.current?.()
      sincronizarTresDRef.current()
      for (const [id, datos] of ultimoDatoRef.current) {
        const fuente = vivo.getSource(id) as maplibregl.GeoJSONSource | undefined
        if (!fuente) continue
        const previo = aplicadoRef.current.get(id)
        if (previo && previo.fuente === fuente && previo.datos === datos) continue
        aplicadoRef.current.set(id, { fuente, datos, json: JSON.stringify(datos) })
        fuente.setData(datos)
      }
      // También las que nunca recibieron datos (el estilo las trae visibles).
      for (const id of Object.keys(CAPAS_SOLO_CON_DATOS)) {
        try {
          verSoloConDatos(vivo, id, ultimoDatoRef.current.get(id) ?? COLECCION_VACIA)
        } catch {
          // Estilo a medio montar: se repite en el siguiente `styledata`.
        }
      }
      /**
       * La capa 3D (three.js) se añade cuando el estilo tiene capas, y se
       * vuelve a añadir tras un rehecho del estilo, que la borra. En 3D
       * los nodos son los modelos; las chinchetas planas y los discos
       * extruidos se ocultan. En 2D, al revés.
       */
      try {
        /**
         * La capa three.js en vivo NO se añade al mapa. Dibujar dentro del
         * lienzo de MapLibre salía serrado y parpadeaba al girar en el
         * móvil: "se genera en el momento y con el giro hace píxeles
         * nuevos". En 3D los nodos son objetos 3D renderizados UNA vez,
         * con luz y sombra, a tres veces la resolución y con sobremuestreo,
         * que el mapa coloca como símbolos (`renderizarBola`). En 2D, la
         * bola dibujada (`dibujarBola`). Misma capa, distinta imagen.
         */
        // 7/11: postes 3D sólo con el mapa inclinado; si no, la moneda (sin poste, sin peana, sin disco de suelo).
        const enTresD = !monedasRef.current
        // 28/11: el satélite de cerca (otro vuelo) sólo con el mapa plano: inclinado haría costura con la PNOA.
        // 23/12: se funde al inclinar, y sólo después se quita (antes, de golpe).
        if (vivo.getLayer(CAPA_TESELAS_CERCA)) {
          const apagada = vivo.getPaintProperty(CAPA_TESELAS_CERCA, 'raster-opacity') === 0
          if (!enTresD) {
            ponerDiseno(vivo, CAPA_TESELAS_CERCA, 'visibility', 'visible')
            if (apagada) vivo.setPaintProperty(CAPA_TESELAS_CERCA, 'raster-opacity', OPACIDAD_DE_CERCA)
          } else if (!apagada) {
            vivo.setPaintProperty(CAPA_TESELAS_CERCA, 'raster-opacity', 0)
            window.setTimeout(() => {
              if (mapaRef.current !== vivo || !vivo.getLayer(CAPA_TESELAS_CERCA)) return
              if (vivo.getPaintProperty(CAPA_TESELAS_CERCA, 'raster-opacity') === 0) ponerDiseno(vivo, CAPA_TESELAS_CERCA, 'visibility', 'none')
            }, FUNDIDO_TESELAS_MS)
          }
        }
        if (vivo.getLayer(CAPA_NODOS_VOLUMEN)) {
          ponerDiseno(vivo, CAPA_NODOS_VOLUMEN, 'visibility', 'none')
        }
        /**
         * 20/11 (QA: «al pasar 2D→3D el nodo 1 no se ve ~100 ms»): cambiar la imagen, el ancla o la visibilidad de una
         * capa de símbolos obliga a MapLibre a rehacer CADA tesela en el worker, y las teselas vuelven en fotogramas
         * distintos: el nodo de otra tesela seguía con su moneda 2D (tapada por tu retrato) mientras los demás ya eran
         * postes. Ahora el diseño de las capas es FIJO y siempre maquetado (la moneda 2D en la suya; poste, moneda,
         * suelo y halo 3D en las suyas) y el modo sólo cambia su OPACIDAD: una propiedad de pintura, que vale para todas
         * las teselas en el mismo fotograma (sin transición). Con opacidad 0 MapLibre ni dibuja la capa.
         */
        if (vivo.getLayer(CAPA_NODOS_ICONOS)) {
          ponerDiseno(vivo, CAPA_NODOS_ICONOS, 'visibility', 'visible')
          ponerDiseno(vivo, CAPA_NODOS_ICONOS, 'icon-image', ['get', 'icono3d'])
          ponerDiseno(vivo, CAPA_NODOS_ICONOS, 'icon-anchor', 'bottom')
          ponerDiseno(vivo, CAPA_NODOS_ICONOS, 'icon-offset', [0, DESPLAZAMIENTO_ANCLA_PX])
        }
        for (const capa of [CAPA_NODOS_MONEDA, CAPA_NODOS_SUELO, CAPA_NODOS_HALO]) {
          if (vivo.getLayer(capa)) ponerDiseno(vivo, capa, 'visibility', 'visible')
        }
        if (vivo.getLayer(CAPA_NODOS_HALO)) {
          // La moneda lleva su halo horneado: el que late es sólo el de los postes.
          ponerDiseno(vivo, CAPA_NODOS_HALO, 'icon-image', ICONO_HALO_3D)
          ponerDiseno(vivo, CAPA_NODOS_HALO, 'icon-offset', [0, DESPLAZAMIENTO_ANCLA_PX])
        }
        // 25/11 (el organizador: «el halo es del siguiente nodo y no se distingue cuál es»): los otros nodos que caen dentro del halo
        // del nodo en juego se ven atenuados (`cerca`), así el halo y su nodo se leen juntos.
        // 27/12: y sólo si hay alguno. Una opacidad que mira los datos de cada nodo obliga a MapLibre a rehacer TODAS sus teselas (y a volver a subir sus
        // imágenes, ~1 Mpx cada vez) en cada fotograma del fundido 2D <-> 3D: era el tirón del cambio. Con un número, sólo se pinta.
        const visto: number | maplibregl.ExpressionSpecification = hayCercanosRef.current ? ['case', ['to-boolean', ['get', 'cerca']], OPACIDAD_NODO_CERCANO, 1] : 1
        // 11/12: [capa, opacidad con la que se ve, ¿se ve en 3D?]. La que no toca en este modo está apagada (0) y, mientras dura el
        // cruce 2D <-> 3D, baja de lo que tenía a 0 (`salidaNodos`) a la vez que la otra sube: nunca hay un instante sin nodos.
        const modos: [string, number | maplibregl.ExpressionSpecification, boolean][] = [
          [CAPA_NODOS_ICONOS, visto, true],
          [CAPA_NODOS_MONEDA, visto, true],
          [CAPA_NODOS_SUELO, visto, true],
          [CAPA_NODOS_HALO, OPACIDAD_DEL_HALO, true],
          [CAPA_NODOS_MONEDAS_2D, visto, false],
        ]
        const opacidades: [string, number | maplibregl.ExpressionSpecification][] = modos.map(([capa, visible, en3d]) => [
          capa,
          enTresD === en3d ? visible : cruceNodosRef.current ? conSalidaDeNodos(visible) : 0,
        ])
        for (const [capa, valor] of opacidades) {
          if (!vivo.getLayer(capa)) continue
          const actual = vivo.getPaintProperty(capa, 'icon-opacity')
          /**
           * 22/11: en 3D la opacidad del halo es de `latir` (late y se queda en OPACIDAD_DEL_HALO): el modo sólo lo
           * enciende si venía apagado de 2D. Si no, esto (colgado de `styledata`) y el latido se la pisaban: cada
           * `setPaintProperty` vuelve a disparar `styledata`, y el mapa quieto repintaba a ~6 fps sin fin.
           */
          // 10/12: la opacidad lleva el fundido de entrada (`entradaNodos`); «apagado» es esa misma expresión por 0.
          // 11/12: la que se apaga en un cruce lleva en su lugar `salidaNodos` (ya viene como expresión en `valor`).
          const nueva = JSON.stringify(valor).includes(ESTADO_SALIDA_NODOS) ? (valor as maplibregl.ExpressionSpecification) : conEntradaDeNodos(valor)
          // (22/11) El halo de 3D late solo (`latir`): el modo sólo lo enciende si venía apagado de 2D, o yéndose en un cruce.
          if (capa === CAPA_NODOS_HALO && enTresD && JSON.stringify(actual) !== JSON.stringify(conEntradaDeNodos(0)) && !opacidadSaliendo(actual)) continue
          if (JSON.stringify(actual) !== JSON.stringify(nueva)) vivo.setPaintProperty(capa, 'icon-opacity', nueva)
        }
      } catch {
        // Estilo a medio montar: se repite en el siguiente `styledata`.
      }
    }
    aplicarModoRef.current = volcarPendientes
    mapa.on('styledata', volcarPendientes)

    let rescates = 0
    const vigilarEstilo = () => {
      const vivo = mapaRef.current
      if (!vivo || document.visibilityState !== 'visible') return
      /**
       * `isStyleLoaded()` NO vale aquí: es `false` cada vez que hay una
       * tesela cargando, o sea, en cada zoom. Con esa comprobación el
       * vigilante rehacía el estilo entero hasta cinco veces sobre un
       * mapa sano: vaciaba las fuentes, recargaba teselas y descolocaba
       * los marcadores -"carga raro y al soltar se recoloca"-. Lo que
       * importa es si el estilo llegó a montarse, y eso se ve en si tiene
       * capas.
       *
       * Con `getLayersOrder()` (auditoría 23/10): pedir el estilo lo serializa
       * ENTERO —fuentes GeoJSON incluidas— cada 4 s sólo para contar capas;
       * esto copia la lista de ids y nada más.
       */
      let capas = 0
      try {
        capas = vivo.getLayersOrder().length
      } catch {
        capas = 0
      }
      if (capas > 0) return
      // Cinco intentos y basta: si a estas alturas no monta, el problema no
      // es el fotograma perdido y reintentar en bucle solo gasta batería.
      if (rescates >= 5) return
      rescates += 1
      try {
        vivo.setStyle(estiloDelMapa())
        // El estilo nuevo nace con las fuentes vacías, así que hay que
        // volver a meterles los datos que ya se habían calculado.
        vivo.once('styledata', () => setVersionEstilo((v) => v + 1))
      } catch {
        // Si el mapa ya no existe, no hay nada que rescatar.
      }
    }
    /**
     * Vigilante del mapa: una vez por segundo, SIN animar nada.
     *
     * 30/11: aquí latían la ruta, el resplandor, el aro de entrada y la guía cambiando su opacidad con `setPaintProperty` unas 16
     * veces por segundo. Con el relieve, cada cambio repinta el mapa entero (50-500 ms a CPU 4x): eran los tirones del halo y del
     * parpadeo del nodo en el iPhone. Ahora esas capas tienen su opacidad FIJA en el estilo (estilo.ts, la del reposo) y el
     * aro del nodo late por CSS en un marcador del DOM (mapa/pulsoDelNodo.ts). Lo único que queda aquí es mirar si el
     * medidor de los avatares ha bajado a «baja» para quitar las casas: una lectura, sin tocar el estilo en cada vuelta.
     */
    const despertarPulso = () => {
      pulsoHastaRef.current = performance.now() + LATIDO_TRAS_CAMBIO_MS
      pulsoNodoRef.current?.refrescar()
    }
    // 05/12 (batería): cada 3 s y sólo con la pantalla encendida; antes era cada segundo, también en el bolsillo.
    const vigilar = () => {
      const vivo = mapaRef.current
      // El móvil no llega (el medidor de los avatares bajó a «baja»): fuera las casas, y vuelven si se recupera.
      const calidad = avataresRef.current?.calidad()
      if (vivo && EDIFICIOS_EN_EL_MAPA && calidad) {
        try {
          const visibilidad = calidad === 'baja' ? 'none' : 'visible'
          if (vivo.getLayer(CAPA_EDIFICIOS) && (vivo.getLayoutProperty(CAPA_EDIFICIOS, 'visibility') ?? 'visible') !== visibilidad) {
            vivo.setLayoutProperty(CAPA_EDIFICIOS, 'visibility', visibilidad)
          }
        } catch {
          // Estilo a medias: se mira en la siguiente vuelta.
        }
      }
    }
    const dejarDeVigilarCalidad = cadaMientrasVisible(vigilar, 3000)

    // La animación de los nodos 3D (si la capa está puesta) también se para.
    capaNodosRef.current?.pausar(mapaCubierto())
    pulsoNodoRef.current?.pausar('cubierta', mapaCubierto())
    const dejarDeVigilarCobertura = alCambiarCoberturaDelMapa((cubierto) => {
      capaNodosRef.current?.pausar(cubierto)
      pulsoNodoRef.current?.pausar('cubierta', cubierto)
      // Se vuelve al mapa (se cerró la hoja del nodo o el reto): un latido para encontrar el sitio.
      if (!cubierto) despertarPulso()
    })

    /**
     * `idle` salta cuando no queda nada por cargar ni por dibujar: teselas,
     * elevación, imágenes de símbolos. La primera vez es "el mapa está".
     * Sólo se avisa una vez: después, cada zoom vuelve a pasar por `idle`
     * y eso ya no le importa a nadie.
     */
    /**
     * "El mapa ha pintado" NO es el evento `idle`.
     *
     * `idle` sólo salta cuando no queda nada por hacer, y el pulso del
     * trazado cambia una propiedad del estilo diez veces por segundo: el
     * mapa no está ocioso NUNCA. Todo lo que colgaba de idle -el aviso al
     * velo de carga, la red de caminos, la animación de los nodos 3D- no
     * se ejecutaba jamás: la guía salía recta, los modelos se quedaban
     * bajo el monte y el velo esperaba su tope. Lo que importa es que las
     * teselas de la vista estén: se pregunta cada cuarto de segundo, con
     * tope de ocho segundos por si alguna tesela no llega nunca.
     */
    const desde = performance.now()

    /**
     * Todo lo que el juego va a enseñar, preparado BAJO la pantalla de
     * carga y no cuando aparece.
     *
     * 1. Los nodos. Cada poképarada es un render de three.js que se hacía
     *    la primera vez que el nodo salía en pantalla: llegabas a la zona y
     *    no había puntos, el mapa se trababa horneándolos y salían después.
     * 2. Los zooms de alrededor. Al entrar sólo estaba el zoom de la vista;
     *    al desampliar, 2-3 segundos en blanco mientras se leían las
     *    teselas. Se pasa por dos zooms más lejanos y por la ruta entera,
     *    y se vuelve: todo eso queda en la memoria del mapa.
     *
     * Con tope: a los doce segundos de crear el mapa se deja lo que falte.
     * El de la carga (ver PlayerApp) es mayor, así que el velo nunca se
     * levanta con la cámara aún dando saltos.
     */
    const calentar = async (vivo: maplibregl.Map) => {
      const tope = desde + 12000
      const respiro = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0))
      await bolasGuardadas
      // 22/11: primero las de los nodos que se ven (el orden de la ruta, dentro de cada grupo).
      const enVista = vivo.getBounds()
      const fuera = (nodo: { lon: number; lat: number }) => Number(!enVista.contains([nodo.lon, nodo.lat]))
      const claves = [...nodosParaHornearRef.current].sort((a, b) => fuera(a) - fuera(b)).map((nodo) => nodo.clave)
      const entradas = claves.filter((clave) => clave.includes('-actual-')).map((clave) => `entrada-${clave.split('-')[2]}`)
      const imagenes = tresDRef.current
        ? [
            ...entradas,
            ICONO_HALO_3D,
            ...claves.flatMap((clave) => [`suelo-${clave.replace(/^\d+-/, '')}`, `nodo3d-${clave}`, `nodo3dm-${clave}`]),
          ]
        : [ICONO_HALO, ...entradas, ...claves.map((clave) => `nodo-${clave}`)]
      for (const id of imagenes) {
        if (!mapaRef.current || performance.now() > tope) return
        if (vivo.hasImage(id)) continue
        alFaltarImagen({ id })
        await respiro()
      }

      let capas = 0
      try {
        capas = vivo.getLayersOrder().length
      } catch {
        capas = 0
      }
      if (capas === 0) return
      /**
       * 22/11: los saltos de zoom (cuatro y la ruta entera, hasta 2,5 s cada uno con el lienzo oculto) se hacían en CADA
       * arranque. Las teselas ya están en la caché del móvil: se hacen una vez por ruta. 30/12: llevaba delante la versión de la app
       * («versión|ruta») y se repetía entero, varios segundos más de carga, en la primera apertura tras cada actualización.
       */
      const firmaDeRuta = nodosParaHornearRef.current.map((nodo) => `${nodo.lat.toFixed(5)},${nodo.lon.toFixed(5)}`).join(';')
      try {
        if (window.localStorage.getItem(CLAVE_ZOOMS_CALENTADOS)?.split('|').pop() === firmaDeRuta) return
        // 30/12: se apunta al EMPEZAR. Al acabar no llegaba a apuntarse si el móvil era lento (tope) o si el juego movía la cámara
        // (cancelado), y esos repetían el repaso, con el mapa oculto varios segundos, en cada apertura.
        window.localStorage.setItem(CLAVE_ZOOMS_CALENTADOS, firmaDeRuta)
      } catch {
        // sin almacenamiento: se calienta como siempre
      }
      // 22/11: con 'idle' del mapa en vez de mirar cada 100 ms; cancelar lo suelta al momento.
      let soltarEspera: (() => void) | null = null
      const esperarTeselas = (maximo: number) =>
        new Promise<void>((resolve) => {
          const inicio = performance.now()
          const acabar = () => {
            window.clearTimeout(reloj)
            vivo.off('idle', alQuedarQuieto)
            soltarEspera = null
            resolve()
          }
          // Unos fotogramas de gracia: justo tras mover la cámara, las
          // teselas nuevas aún no se han pedido y "todo cargado" miente.
          const alQuedarQuieto = () => window.setTimeout(acabar, Math.max(0, inicio + 200 - performance.now()))
          const reloj = window.setTimeout(acabar, Math.max(0, Math.min(inicio + maximo, tope) - inicio))
          soltarEspera = acabar
          vivo.on('idle', alQuedarQuieto)
        })
      const camara = {
        center: vivo.getCenter(),
        zoom: vivo.getZoom(),
        pitch: vivo.getPitch(),
        bearing: vivo.getBearing(),
      }
      let cancelado = false
      // Los saltos de zoom del calentamiento no se ven: el lienzo queda
      // transparente hasta que la cámara vuelve a su sitio. Si el velo de
      // carga ya se había ido (móvil lento), lo que se veía era el mapa
      // saltando; ahora el mapa aparece una sola vez, ya colocado.
      const lienzo = vivo.getCanvas()
      lienzo.style.opacity = '0'
      const mostrarLienzo = () => {
        lienzo.style.opacity = ''
      }
      calentadoRef.current = {
        // Quien mueve el mapa de verdad manda: se deja de saltar y, si es el
        // propio juego (seguir, encuadrar), se devuelve el zoom antes de que
        // él ponga el centro.
        cancelar: (restaurarZoom) => {
          if (cancelado) return
          cancelado = true
          soltarEspera?.()
          calentadoRef.current = null
          if (restaurarZoom) vivo.jumpTo({ zoom: camara.zoom, pitch: camara.pitch, bearing: camara.bearing })
          mostrarLienzo()
        },
      }
      // Cada nivel por el que se desampliará, no saltando: el que se salta
      // es el que luego falta (ver `maxTileCacheZoomLevels`).
      const vistas: (() => void)[] = [1, 2, 3, 4.5].map((menos) => () => vivo.jumpTo({ zoom: camara.zoom - menos }))
      const posiciones = nodosParaHornearRef.current
      if (posiciones.length > 1) {
        const limites = new maplibregl.LngLatBounds()
        for (const nodo of posiciones) limites.extend([nodo.lon, nodo.lat])
        vistas.push(() => vivo.fitBounds(limites, { padding: 70, duration: 0, maxZoom: 16, pitch: camara.pitch }))
      }
      for (const ver of vistas) {
        if (!mapaRef.current || cancelado || performance.now() > tope) break
        ver()
        await esperarTeselas(2500)
      }
      if (!mapaRef.current || cancelado) return
      calentadoRef.current = null
      vivo.jumpTo(camara)
      mostrarLienzo()
      await esperarTeselas(1500)
    }

    /**
     * Y en ratos libres, lo que pedirá el siguiente paso: el nodo en juego
     * ya hecho y el siguiente en juego. Así, al completar uno, el cambio de
     * imagen no se hornea en ese momento.
     */
    const adelantarSiguientes = () => {
      const claves = nodosParaHornearRef.current.map((nodo) => nodo.clave)
      const enJuego = claves.findIndex((clave) => clave.includes('-actual-'))
      if (enJuego < 0) return
      const siguientes = [claves[enJuego].replace('-actual-', '-hecho-')]
      if (claves[enJuego + 1]) siguientes.push(claves[enJuego + 1].replace('-pendiente-', '-actual-'))
      const trabajos = siguientes.flatMap((clave) => {
        const [numero, estadoSig, tipoSig] = clave.split('-')
        return (['base', 'moneda'] as const).map(
          (parte) => () => renderizarBola(Number(numero), estadoSig as 'hecho' | 'actual' | 'pendiente', tipoSig as TipoDeNodo, parte)
        )
      })
      // La moneda dorada del nodo en juego (al completarlo, la celebración la pide sin esperar).
      const [numeroEnJuego, , tipoEnJuego] = claves[enJuego].split('-')
      trabajos.push(() => renderizarBola(Number(numeroEnJuego), 'hecho', tipoEnJuego as TipoDeNodo, 'moneda', true))
      // Y los soportes de las fotos: así la primera foto de la ruta no los hornea al volver de la cámara.
      for (const n of [1, 2, 3]) trabajos.push(() => renderizarSoporteDeFoto(n), () => renderizarSoporteDeFoto(n, true))
      const siguiente = () => {
        const trabajo = trabajos.shift()
        if (!trabajo || !mapaRef.current) return
        trabajo()
        window.setTimeout(siguiente, 400)
      }
      window.setTimeout(siguiente, 1500)
    }
    adelantarSiguientesRef.current = adelantarSiguientes

    // 31/12 (cargas): la carga ya acaba antes que los personajes, y sin esto la pantalla se iba con los retratos planos a la vista. Con tope, y sin
    // esperar a quien no tiene cuerpo que sacar (vista 2D, de lejos, con el ahorro o sin sus modelos en el móvil).
    const esperarCuerpos = async () => {
      const inicio = performance.now()
      for (;;) {
        const capa = avataresRef.current
        const ms = performance.now() - inicio
        if (!mapaRef.current || !tresDRef.current || ms > TOPE_DE_CUERPOS_BAJO_EL_VELO_MS) return
        if (capa ? capa.cuerposEnsenados() || (ms > 400 && !capa.cuerposEnCamino()) : ms > 1500) return
        await new Promise((resolver) => window.setTimeout(resolver, 80))
      }
    }

    // 22/11: al quedarse quieto el mapa ('idle') o a los 8 s, no mirando cada 250 ms.
    let pintadoVisto = false
    const alPintarse = () => {
      const vivo = mapaRef.current
      if (!vivo || pintadoVisto) return
      let capas = 0
      try {
        capas = vivo.getLayersOrder().length
      } catch {
        capas = 0
      }
      const listo = capas > 0 && vivo.areTilesLoaded()
      if (!listo && performance.now() - desde < 8000) return
      pintadoVisto = true
      window.clearTimeout(esperarPintado)
      mapa.off('idle', alPintarse)
      setMapaPintado(true)
      const terminar = () => {
        if (!mapaRef.current) return
        // 1/11: el calentamiento deja el lienzo transparente mientras salta de zoom; si se corta a mitad (excepción, mapa
        // lento) no puede quedarse así: se vería el fondo gris en vez del mapa.
        vivo.getCanvas().style.opacity = ''
        onListoRef.current?.()
        setMapaListo(true)
        capaNodosRef.current?.arrancarAnimacion()
        adelantarSiguientes()
      }
      void calentar(vivo).then(esperarCuerpos).then(terminar, terminar)
    }
    mapa.on('idle', alPintarse)
    // 30/12 (el dueño: «que salgan los personajes antes»): los cuerpos se empiezan a montar con el primer fotograma. Esperaban a que estuvieran TODAS las teselas:
    // varios segundos, y con mala cobertura siempre los 8 del tope.
    const alPrimerFotograma = () => {
      if (!mapa.getLayersOrder().length) return
      mapa.off('render', alPrimerFotograma)
      setMapaPintado(true)
    }
    mapa.on('render', alPrimerFotograma)
    const esperarPintado = window.setTimeout(alPintarse, Math.max(0, desde + 8000 - performance.now()))

    /**
     * La red de caminos se carga en un worker desde el primer momento: la
     * descarga (guardada por el service worker desde la pantalla de carga)
     * y el análisis de 21 MB de JSON no tocan el hilo principal. Antes se
     * analizaba aquí mismo y el mapa se quedaba congelado unos segundos
     * nada más entrar: "el trazado aparece mucho después".
     */
    void redRef.current?.cargar().then((ok) => setRedLista(ok))
    // Si la primera carga falló, la red se reintenta sola (al volver la cobertura): que el mapa se entere.
    const dejarDeOirLaRed = redRef.current?.alQuedarLista(() => setRedLista(true))

    // El rumbo cambia con dos dedos; el botón de norte sólo tiene sentido
    // cuando el mapa está girado.
    const alGirar = () => onRumboRef.current?.(Math.round(mapa.getBearing()))
    mapa.on('rotate', alGirar)
    alGirar()
    const alZoom = () => setZoomActual(Math.round(mapa.getZoom() * 2) / 2)
    mapa.on('zoomend', alZoom)
    // 24/11: la separación entre personas sigue al zoom (lo que se ve): los retratos se recolocan durante el gesto, poco a
    // poco (el bucle sólo sigue mientras alguien se está apartando; si nadie se pisa, se para en el primer dibujo).
    const alZoomFotograma = () => {
      movilRef.current?.arrancar()
      /**
       * 20/11 (QA: «al acercar asoma 100-200 ms una burbuja gris "2"»): cruzar ZOOM_SEPARAR cambia de plan (lejos, los
       * que se tapan en un grupo con su número; cerca, cada uno en su sitio y, en 3D, con su cuerpo). Durante el zoom el
       * plan no se rehacía hasta que pasaba otra cosa (el primer cuerpo, soltar), y el grupo del plan lejano seguía
       * encima de los cuerpos que ya salían. Se rehace en el fotograma del cruce, una vez.
       */
      const lejos = estaLejos(mapa.getZoom())
      if (lejosRef.current !== undefined && lejos !== lejosRef.current) {
        lejosRef.current = lejos
        setGiroDeLaVista((v) => v + 1)
      }
      const zAhora = mapa.getZoom()
      const lejosJ = lejosDeJugadores(zAhora)
      if (lejosJugadoresRef.current !== undefined && lejosJ !== lejosJugadoresRef.current) {
        lejosJugadoresRef.current = lejosJ
        setGiroDeLaVista((v) => v + 1)
      }
      // 13/12: y cada cuarto de nivel de zoom se rehace quién se pisa (la agrupación de cerca depende del zoom).
      const cuarto = Math.floor(mapa.getZoom() * 4)
      if (cuartoDeZoomRef.current !== cuarto) {
        cuartoDeZoomRef.current = cuarto
        setGiroDeLaVista((v) => v + 1)
      }
      /**
       * 07/12 (Óscar: «amplío y los nodos en 3D aparecen muy bruscamente»): los nodos de la vista de región forman un grupo
       * (agruparNodosA, por debajo de z13) y sólo se rehacían al soltar el gesto: el pellizco acababa en z15 con el
       * montoncito encima y, al soltar, saltaban de golpe los diez postes 3D. Ahora se rehacen en el fotograma en que se cruza
       * z13 (una vez, sólo los nodos: no mueve a nadie), así salen mientras la cámara aún se mueve, ya a su tamaño por zoom.
       */
      const agrupados = agruparNodosA(mapa.getZoom())
      if (gruposDeNodosActivosRef.current !== agrupados) {
        gruposDeNodosActivosRef.current = agrupados
        pintarNodosRef.current()
      } else if (estaLejos(mapa.getZoom())) {
        // 16/12: a vista de región los números se parten o se juntan EN el zoom en que ocurre (1/16 de nivel; el reparto es a cuartos): el repintado decide si cambió algo y lo hace con fundido
        const paso = Math.floor(mapa.getZoom() * 16)
        if (paso !== pasoDeGruposRef.current) {
          pasoDeGruposRef.current = paso
          // 21/12: y si hay nodos pegados que se apartan, su hueco sigue al zoom de forma continua
          if (nodosApartadosRef.current || firmaDeGruposRef.current() !== firmaDeGruposVistaRef.current) pintarNodosRef.current()
        }
      }
    }
    mapa.on('zoom', alZoomFotograma)
    // 11/12: los símbolos levantados del suelo se clavan a su coordenada con cualquier zoom e inclinación (asientoDeSimbolos.ts).
    const asiento = crearAsientoDeSimbolos(mapa)
    // 27/12: sólo con `move` (salta también al ampliar y al inclinar): con los tres eventos la cuenta se hacía tres veces por fotograma.
    const alAsentar = () => asiento.poner(true)
    mapa.on('move', alAsentar)
    // En reposo (llegan jugadores o fotos sin mover el mapa): la corrección es la del punto medio de lo que hay a la vista ahora.
    const alReposar = () => asiento.poner()
    mapa.on('idle', alReposar)
    // 15/12: en la vista 3D (como los cuerpos: zoom e inclinación o el botón 3D), cada foto es una pieza 3D y su miniatura se esconde.
    // 21/12 (iPhone: «la foto parpadea al pasar a 3D»): la miniatura es siempre 1 − la mezcla de la pieza, al entrar y al salir: hay una y sólo una.
    // 29/12: sin reloj ni fotogramas propios (los pide la pieza mientras cambia). Si la pieza no puede entrar, se queda la miniatura y el mapa, quieto.
    let opacidadFotos = 1
    const alPintarFotos = () => {
      const con = formaQuePermiteTresD(mapa.getZoom(), mapa.getPitch(), tresDRef.current)
      if (con !== conCartelesRef.current) {
        conCartelesRef.current = con
        capaNodosRef.current?.repintar()
      }
      const v = 1 - (cartelesRef.current?.mezcla() ?? 0)
      if (v === opacidadFotos) return
      opacidadFotos = v
      for (const capa of [CAPA_FOTOS, CAPA_FOTOS_NODO]) if (mapa.getLayer(capa)) mapa.setPaintProperty(capa, 'icon-opacity', v)
      if (fotos2DFueraRef.current !== v <= 0) {
        fotos2DFueraRef.current = v <= 0
        repintarFotosRef.current()
      }
    }
    mapa.on('render', alPintarFotos)
    mapa.on('styledata', alAsentar)
    alAsentar()
    // 20/11: el plan ya NO se rehace a cada cuarto de zoom (cada rehecho movía a los jugadores durante y después del gesto):
    // se repasa al soltar (`moveend`), conservándolo si nadie cambió.
    alZoom()
    // 7/11 (3): y al mover el mapa (en pasos de ~1/4 de pantalla): un grupo pegado al borde se recoloca dentro.
    // 7/11 (nodos A): cada vez que se suelta el mapa se vuelve a repartir TODO (nodos y retratos, con esta vista): el
    // hueco de un retrato depende de dónde han quedado los nodos y, inclinado, de la perspectiva respecto al centro.
    const alGirarLaVista = () => setGiroDeLaVista((v) => v + 1)
    mapa.on('rotateend', alGirarLaVista)
    mapa.on('pitchend', alGirarLaVista)
    mapa.on('moveend', alGirarLaVista)
    const alInclinar = () => {
      const antes = monedasRef.current
      const ahora = monedasSegunInclinacion(mapa.getPitch(), tresDRef.current, antes, PITCH_3D)
      if (ahora === antes) return
      monedasRef.current = ahora
      cruceNodosRef.current = entradaNodosRef.current?.arrancar(true) ?? false
      aplicarModoRef.current?.()
      // Imagen y sitio en el mismo fotograma: el reparto de la moneda no vale para el poste (y al revés).
      pintarNodosRef.current()
      setMonedas(ahora)
    }
    mapa.on('pitch', alInclinar)
    // 8/11 (el organizador: «si pongo 3D y muevo hacia 2D no sale a 2D»): al soltar un gesto de inclinar, el modo sigue a la
    // cámara y la cámara se ajusta al modo (2D = plano del todo: monedas sin poste; 3D = su inclinación de siempre).
    // Histéresis: estando en 3D pasa a 2D por debajo de 20°; estando en 2D pasa a 3D por encima de 15°.
    const alSoltarInclinacion = () => {
      const inicial = inclinandoConDedoRef.current
      if (inicial === null) return
      inclinandoConDedoRef.current = null
      const p = mapa.getPitch()
      // 07/12: el criterio es uno solo y el de lo que se ve (modoAlSoltarInclinacion, movimientoDeCamara.ts).
      const quiere = modoAlSoltarInclinacion(tresDRef.current, inicial, p)
      if (quiere !== tresDRef.current && onTresDRef.current) {
        tresDPorGestoRef.current = true
        onTresDRef.current(quiere)
      } else if (!tresDRef.current && p > 0.5) inclinar(mapa, 0, 0)
    }
    mapa.on('pitchend', alSoltarInclinacion)

    /**
     * Si el jugador mueve el mapa con la mano, "seguirme" se apaga. Sólo
     * gestos con `originalEvent`: los movimientos que hace el propio
     * código (seguir, encuadrar) no cuentan, o se apagaría solo.
     */
    // 27/11: un pellizco (o girar/inclinar con dos dedos) con «seguirme» puesto: al soltar, la cámara vuelve a ti.
    let pellizcoSiguiendo = false
    const alTocar = (evento: { originalEvent?: unknown; type?: string }) => {
      if (evento.originalEvent) {
        if (evento.type === 'pitchstart') inclinandoConDedoRef.current = mapa.getPitch()
        // Tocar el mapa corta la celebración y se queda donde estás mirando.
        cortarCelebracionRef.current?.()
        calentadoRef.current?.cancelar(false)
        gestoRef.current = true
        // 27/11 (el organizador): sólo arrastrar suelta el mapa; pellizcar para acercar o alejar sigue contigo.
        if (gestoSueltaElMapa(evento.type, evento.originalEvent)) {
          pellizcoSiguiendo = false
          onUserMapMoveRef.current?.()
        } else if (followPlayerRef.current) pellizcoSiguiendo = true
      }
    }
    const alSoltar = () => {
      gestoRef.current = false
      if (!pellizcoSiguiendo) return
      pellizcoSiguiendo = false
      // Fuera del evento: con `moveend` en curso MapLibre aún se da por «moviéndose».
      window.setTimeout(() => {
        // 16/12: la cámara te sigue en tu posición REAL (filtrada), nunca en el sitio donde se dibuja tu cuerpo fuera de la peana
        const yo = yoRef.current.posicion(performance.now())
        if (yo && followPlayerRef.current && !gestoRef.current) seguirA(mapa, [yo.lon, yo.lat])
      }, 0)
    }
    mapa.on('moveend', alSoltar)
    mapa.on('moveend', () => {
      if (followPlayerRef.current && mapa.getZoom() >= 14) vistaSiguiendoRef.current = { zoom: mapa.getZoom() }
    })
    mapa.on('dragstart', alTocar)
    mapa.on('zoomstart', alTocar)
    mapa.on('rotatestart', alTocar)
    mapa.on('pitchstart', alTocar)

    document.addEventListener('visibilitychange', vigilarEstilo)
    // 14/11: con la pantalla oculta no hay nadie a quien vigilarle el estilo: se para y, al volver, comprueba al momento.
    const relojVigilante = cadaMientrasVisible(vigilarEstilo, 4000)

    /**
     * Al acabar cada movimiento, la altura del centro = la del terreno ahí.
     *
     * Medido en el móvil simulado: tras "ver la ruta" (centro en un alto,
     * 943 m con la exageración) y volver a ti (886 m), MapLibre dejaba la
     * cámara con la altura del centro de antes. El centro estaba en tus
     * coordenadas, pero tú salías 100 px más abajo: "centra, pero se mueve
     * más hacia arriba de más". Con la altura corregida quedas en el centro
     * exacto. Si ya coincide (lo normal), no se toca nada.
     */
    mapa.on('moveend', () => {
      if (!mapa.getTerrain()) return
      const real = mapa.queryTerrainElevation(mapa.getCenter())
      if (real == null || !Number.isFinite(real)) return
      if (Math.abs(mapa.getCenterElevation() - real) > 2) mapa.setCenterElevation(real)
    })

    /** El toque que abrió una foto: la foto va ENCIMA de los jugadores, así que ese toque no abre además su ficha. */
    let toqueDeFoto: unknown = null
    /**
     * 07/12: tocar un grupo («×N») acerca hasta abrirlo en sus pilas. Con «reducir movimiento» la cámara salta; sigue
     * a quien lo toca (suelta el seguimiento) y no abre además el mapa de debajo.
     */
    mapa.on('click', CAPA_FOTOS_GRUPO, (evento) => {
      const punto = evento.features?.[0]?.geometry
      if (!punto || punto.type !== 'Point') return
      fotoTocadaRef.current = true
      toqueDeFoto = evento.originalEvent ?? null
      onUserMapMoveRef.current?.()
      mapa.easeTo({
        center: punto.coordinates as [number, number],
        zoom: Math.max(mapa.getZoom(), ZOOM_AL_ABRIR_GRUPO),
        duration: duracionDeCamara(PASO_2D_3D_MS),
      })
    })
    // Los sitios agrupados siguen en el mapa (a opacidad 0) mientras el grupo los tapa: de lejos, sin toque propio.
    const sueltaDeLejos = (props: { agrupada?: boolean } | undefined) =>
      props?.agrupada === true && mapa.getZoom() < ZOOM_FOTOS_SUELTAS
    // Se abren TODAS las de ese sitio -en un nodo suele haber varias y el visor ya sabe pasarlas-, empezando por la que se ha tocado.
    const abrirFotosDe = (indiceGrupo: number, id: string | number | undefined, original: unknown) => {
      fotoTocadaRef.current = true
      toqueDeFoto = original ?? null
      const grupo = gruposFotosRef.current[indiceGrupo] || []
      const tocada = grupo.findIndex((foto) => String(foto.id) === String(id))
      const ordenadas = tocada > 0 ? [...grupo.slice(tocada), ...grupo.slice(0, tocada)] : grupo
      if (ordenadas.length) abrirFotosRef.current?.(ordenadas)
    }
    mapa.on('click', [CAPA_FOTOS, CAPA_FOTOS_NODO], (evento) => {
      const props = evento.features?.[0]?.properties as { grupo?: number; id?: string | number; agrupada?: boolean } | undefined
      if (!props || typeof props.grupo !== 'number' || sueltaDeLejos(props)) return
      abrirFotosDe(props.grupo, props.id, evento.originalEvent)
    })
    // 15/12: la foto 3D se toca igual, en su marco (antes que el cuerpo que pueda haber detrás). Si el toque cae también en un cuerpo que
    // está delante, gana el cuerpo: este toque lo deja para el de los avatares.
    mapa.on('click', (evento) => {
      if (toqueDeFoto !== null && toqueDeFoto === evento.originalEvent) return
      const c = cartelesRef.current?.tocado(evento.point.x, evento.point.y)
      if (!c) return
      // 30/12: el nodo que se juega va delante: si el poste de la foto queda por detrás y se toca el cubo, es el nodo.
      const nodo = debugRef.current.activo ? null : sitioDelActualRef.current
      if (nodo) {
        const p = mapa.project([nodo.lon, nodo.lat])
        const t = tamanoDeNodoPx(mapa.getZoom())
        const dy = p.y - evento.point.y
        const enElCubo = Math.abs(evento.point.x - p.x) <= t.ancho / 2 && dy >= t.alto * 0.35 && dy <= t.alto * 1.3
        if (enElCubo && p.y > c.suelo + 6) return
      }
      const cuerpo = debugRef.current.activo ? null : avataresRef.current?.tocadoConPies(evento.point.x, evento.point.y)
      if (cuerpo && cuerpoTapaAlCartel(cuerpo.pies, c.suelo)) return
      abrirFotosDe(c.sitio.grupo, c.sitio.id, evento.originalEvent)
    })
    /**
     * Tocar a un compañero (o a un grupo): la tarjeta oscura, anclada a su
     * posición REAL. El contenido se rehace al abrir (la distancia y el «hace
     * 2 min» cambian).
     */
    // Cualquier toque corta la celebración (los gestos con mano ya lo hacen por `alTocar`).
    // Y despierta el pulso del tramo unos segundos (auditoría 23/10: ya no late sin parar).
    const alPulsar = () => {
      cortarCelebracionRef.current?.()
      despertarPulso()
    }
    mapa.on('touchstart', alPulsar)
    mapa.on('mousedown', alPulsar)
    /**
     * Tocar un avatar 3D (el tuyo o el de un compañero). Se mide en pantalla (`tocado`), no con el hueco del
     * símbolo: MapLibre lo alza 3 m y, con el cuerpo de 30-60 px, tocar el cuerpo no daba en él. Va ANTES de los
     * toques por capa, que se saltan este mismo toque.
     */
    let toqueDeAvatar: unknown = null
    const abrirPopupDe = (el: ElementoDeMapa) => {
      fotoTocadaRef.current = true
      popupOtrosRef.current?.remove()
      popupOtrosRef.current = null
      // Un jugador suelto: su ficha (hoja inferior). Un grupo: la lista, y cada nombre abre su ficha.
      if (el.tipo === 'jugador') {
        // Como «Ver en el mapa»: deja de seguirte (si no, la cámara vuelve a ti con el siguiente punto del GPS)
        // y lo deja encima de su ficha.
        onUserMapMoveRef.current?.()
        encuadrandoRef.current = encuadrarJugador(mapa, el)
        fichaUltimaRef.current = el.jugadores[0] ?? null
        setFichaDe(el.clave)
        return
      }
      encuadrandoRef.current = false
      const ventana = new maplibregl.Popup({ offset: 26, closeButton: false, maxWidth: '300px' })
      ventana.on('open', () =>
        ventana.setDOMContent(
          contenidoPopupGrupo(
            el.jugadores,
            () => ventana.remove(),
            (j) => {
              ventana.remove()
              fichaUltimaRef.current = j
              setFichaDe(claveDeJugador(j))
            }
          )
        )
      )
      ventana.setLngLat([el.lon, el.lat]).addTo(mapa)
      popupOtrosRef.current = ventana
      // 16/12 (iPhone: «toco el 13, sale "Xogadores preto" y queda debajo de mi barra inferior»): la barra de abajo (objetivo y acciones) va por encima del mapa; si la
      // tarjeta llega a ella, el mapa se desplaza hacia arriba lo justo para que se vea entera (y sin pasarse del borde de arriba).
      window.requestAnimationFrame(() => {
        // 16/12 (iPhone: «no la puedo cerrar, se tapa por arriba y por abajo»): entre la cabecera REAL de arriba y la barra REAL de abajo (medidas en el DOM)
        const barra = document.querySelector('[data-saga-barra-inferior]')?.getBoundingClientRect()
        const cabeza = document.querySelector('[data-saga-cabecera]')?.getBoundingClientRect()
        // con 13 nombres la lista (44 px cada uno) no cabe entre el borde de arriba y la barra: se acorta y se desplaza por dentro (la cabecera con la × queda fija)
        const sup = Math.max(64, (cabeza && cabeza.height > 0 ? cabeza.bottom : 0) + 8)
        const inf = (barra && barra.height > 0 ? barra.top : window.innerHeight) - 12
        const lista = ventana.getElement()?.querySelector<HTMLElement>('.saga-popup-jugador')
        if (lista) {
          lista.style.maxHeight = `${Math.max(160, inf - sup - 48)}px`
          lista.style.overflowY = 'auto'
        }
        const caja = ventana.getElement()?.getBoundingClientRect()
        if (!caja) return
        const subir = caja.bottom - inf
        const bajar = sup - caja.top
        const d = subir > 0 ? subir : bajar > 0 ? -bajar : 0
        if (d === 0) return
        // con la cámara inclinada un `panBy` no mueve igual un punto bajo que el centro: se pide que ESE punto del suelo pase a donde caería `d` px más arriba
        const p0 = mapa.project([el.lon, el.lat])
        const dondeCae = mapa.unproject([p0.x, p0.y - d])
        const c0 = mapa.getCenter()
        mapa.easeTo({ center: [c0.lng + (el.lon - dondeCae.lng), c0.lat + (el.lat - dondeCae.lat)], duration: duracionDeCamara(300) })
      })
    }
    /**
     * ¿Este toque cae en el nodo actual (su radio de entrada o su moneda donde se dibuja)? Se mide en píxeles con `project`
     * (ver el toque en el mapa, más abajo).
     */
    const tocaElNodoActual = (punto: maplibregl.Point): boolean => {
      const etapa = etapaActualRef.current
      if (!etapa || etapa.lat == null || etapa.lon == null) return false
      if (String(etapa.kind || '') === 'mapa_mudo') return false
      const centro = mapa.project([etapa.lon, etapa.lat])
      const metrosPorPixel =
        (156543.03392 * Math.cos((etapa.lat * Math.PI) / 180)) / Math.pow(2, mapa.getZoom())
      const radio = typeof etapa.radius === 'number' && etapa.radius > 0 ? etapa.radius : 30
      const umbral = Math.max(36, radio / metrosPorPixel)
      // 7/11: y tocando su moneda donde se dibuja (puede ir apartada en arco); con postes, la moneda va arriba del poste.
      const sitio = sitioDelActualRef.current
      const enSuSitio = sitio ? mapa.project([sitio.lon, sitio.lat]) : null
      const tam = tamanoDeNodoPx(mapa.getZoom())
      const dx = enSuSitio ? Math.abs(punto.x - enSuSitio.x) : Infinity
      const dy = enSuSitio ? enSuSitio.y - punto.y : Infinity
      const enSuMoneda = monedasRef.current
        ? Math.hypot(dx, dy) <= Math.max(36, tam.ancho * 0.6)
        : dx <= Math.max(36, tam.ancho * 0.75) && dy >= -12 && dy <= tam.alto * 1.3
      return Math.hypot(punto.x - centro.x, punto.y - centro.y) <= umbral || enSuMoneda
    }
    mapa.on('click', (evento) => {
      if (debugRef.current.activo) return
      if (toqueDeFoto !== null && toqueDeFoto === evento.originalEvent) return
      const clave = avataresRef.current?.tocado(evento.point.x, evento.point.y)
      if (!clave) return
      toqueDeAvatar = evento.originalEvent ?? null
      // 25/11: en 3D, de pie en la peana del nodo actual tu cuerpo tapa su poste: ese toque abre el nodo, no tus gestos.
      if (clave === CLAVE_YO && debugRef.current.alNodo && tocaElNodoActual(evento.point)) return
      if (clave === CLAVE_YO) {
        fotoTocadaRef.current = true
        window.dispatchEvent(new CustomEvent(EVENTO_MENU_DE_GESTOS))
        return
      }
      const el = elementosOtrosRef.current.find((x) => x.clave === clave)
      if (el) abrirPopupDe(el)
      // 24/10: el que tocas se gira hacia ti y hace un gesto alegre (sólo en tu mapa).
      avataresRef.current?.reaccionarAlToque(clave)
    })
    // Tocarte a ti mismo: el selector de personaje (en modo prueba el toque coloca al jugador).
    mapa.on('click', CAPA_JUGADOR, (evento) => {
      if (debugRef.current.activo) return
      if (toqueDeAvatar !== null && toqueDeAvatar === evento.originalEvent) return
      if (toqueDeFoto !== null && toqueDeFoto === evento.originalEvent) return
      fotoTocadaRef.current = true
      // 21/12: la chapita «+N» de tu retrato abre el grupo que está contigo
      const contigo = grupoContigoRef.current
      if (contigo && evento.features?.some((f) => (f.properties as { fid?: string })?.fid === 'mas')) {
        abrirPopupDe(contigo)
        return
      }
      // Con tu avatar 3D a la vista, el menú de gestos; si no, directo a la tienda de ropa.
      window.dispatchEvent(
        new CustomEvent(avataresRef.current?.enTresD().has(CLAVE_YO) ? EVENTO_MENU_DE_GESTOS : EVENTO_ELEGIR_PERSONAJE)
      )
    })
    // 11/11: el aro que late en tu retrato cambia de tamaño con el zoom y la perspectiva.
    mapa.on('move', () => ponerPulsoPropioRef.current())
    mapa.on('mouseenter', CAPA_JUGADOR, () => {
      if (!debugRef.current.activo) mapa.getCanvas().style.cursor = 'pointer'
    })
    mapa.on('mouseleave', CAPA_JUGADOR, () => {
      mapa.getCanvas().style.cursor = debugRef.current.activo ? 'crosshair' : ''
    })
    /**
     * Al destapar el mapa (se cierra una hoja, vuelve la pantalla): se
     * redibujan los muñecos donde toca AHORA y se empieza la celebración que
     * estuviera esperando.
     */
    const dejarDeVigilarMovil = alCambiarCoberturaDelMapa((cubierto) => {
      if (cubierto) return
      // Tapado no se seguía (revisión 19/10 de batería): al destapar, la cámara salta a ti sin animar.
      const yo = yoRef.current.posicion(performance.now())
      if (yo && followPlayerRef.current && !gestoRef.current && performance.now() >= retenerSeguimientoRef.current) {
        mapa.jumpTo({ center: [yo.lon, yo.lat] })
      }
      movilRef.current?.dibujar()
      movilRef.current?.arrancar()
      // 19/11: la hoja del juego aún se está yendo al destapar y se comía el principio del pulso: se espera a que acabe.
      window.setTimeout(() => {
        if (mapaCubierto()) return
        celebrarRef.current?.()
        festejarOtros()
      }, 450)
    })
    const alVolver = () => {
      if (document.visibilityState !== 'visible') return
      movilRef.current?.dibujar()
      movilRef.current?.arrancar()
    }
    document.addEventListener('visibilitychange', alVolver)
    // Un rumbo caduca solo al quedarte quieto: se repasa de vez en cuando (no pinta si no cambia nada).
    const relojRumbo = cadaMientrasVisible(() => {
      if (!mapaCubierto()) movilRef.current?.dibujar()
    }, 3000)

    mapa.on('click', CAPA_OTROS, (evento) => {
      if (toqueDeAvatar !== null && toqueDeAvatar === evento.originalEvent) return
      if (toqueDeFoto !== null && toqueDeFoto === evento.originalEvent) return
      const props = evento.features?.find((f) => !(f.properties as { oculto?: boolean })?.oculto)?.properties as { idx?: number } | undefined
      const el = props && typeof props.idx === 'number' ? elementosOtrosRef.current[props.idx] : undefined
      if (!el) return
      abrirPopupDe(el)
    })
    // 16/11: tocar un clúster de nodos acerca el mapa a sus límites (sin tocar la ficha de un nodo suelto).
    const alTocarCluster = (evento: maplibregl.MapLayerMouseEvent) => {
      // 20/11: poste y moneda 2D están siempre maquetados; sólo vale el toque en la capa que se ve.
      const capa = evento.features?.[0]?.layer?.id
      if (capa && opacidadApagada(mapa.getPaintProperty(capa, 'icon-opacity'))) return
      const id = (evento.features?.[0]?.properties as { grupoId?: string } | undefined)?.grupoId
      const g = id ? gruposDeNodosRef.current.get(id) : undefined
      if (!g) return
      fotoTocadaRef.current = true
      // 06/12: con la perspectiva de la vista y con «reducir movimiento» de golpe (antes `fitBounds` de 600 ms siempre).
      encuadrarPuntos(mapa, g.puntos, {
        maxZoom: 15.5,
        duracion: duracionDeCamara(600),
        margen: { top: 90, bottom: 90, left: 90, right: 90 },
      })
    }
    mapa.on('click', CAPA_NODOS_ICONOS, alTocarCluster)
    mapa.on('click', CAPA_NODOS_MONEDAS_2D, alTocarCluster)
    mapa.on('mouseenter', CAPA_OTROS, () => {
      mapa.getCanvas().style.cursor = 'pointer'
    })
    mapa.on('mouseleave', CAPA_OTROS, () => {
      mapa.getCanvas().style.cursor = debugRef.current.activo ? 'crosshair' : ''
    })
    mapa.on('mouseenter', [CAPA_FOTOS, CAPA_FOTOS_NODO], () => {
      mapa.getCanvas().style.cursor = 'pointer'
    })
    mapa.on('mouseleave', [CAPA_FOTOS, CAPA_FOTOS_NODO], () => {
      mapa.getCanvas().style.cursor = debugRef.current.activo ? 'crosshair' : ''
    })
    mapa.on('mouseenter', CAPA_FOTOS_GRUPO, () => {
      mapa.getCanvas().style.cursor = 'pointer'
    })
    mapa.on('mouseleave', CAPA_FOTOS_GRUPO, () => {
      mapa.getCanvas().style.cursor = debugRef.current.activo ? 'crosshair' : ''
    })

    /**
     * Toque en el mapa. Va DESPUÉS de los de las fotos (mismo orden de
     * registro = mismo orden de disparo), que levantan `fotoTocadaRef`.
     *
     * - Modo prueba: coloca al jugador donde se toca. Es el recurso que
     *   siempre está disponible cuando no hay GPS.
     * - Si no: un toque sobre el nodo actual (o dentro de su radio de
     *   entrada) avisa a `onNodeTap`. Se mide en píxeles con `project`, sin
     *   `queryRenderedFeatures` (no vale en algunos móviles con relieve).
     */
    mapa.on('click', (evento) => {
      if (fotoTocadaRef.current) {
        fotoTocadaRef.current = false
        return
      }
      const { activo, alPosicionar, alNodo } = debugRef.current
      if (activo) {
        alPosicionar?.({ lat: evento.lngLat.lat, lon: evento.lngLat.lng })
        return
      }
      if (alNodo && tocaElNodoActual(evento.point)) alNodo()
    })

    if (
      new URLSearchParams(window.location.search).has('depurar-mapa') ||
      // El banco de pruebas SIEMPRE necesita el asa: es su razón de ser, y
      // pedírsela por parámetro llegaba tarde -los efectos del hijo corren
      // antes que los del padre, así que el mapa miraba la dirección antes
      // de que el banco hubiera podido escribir el parámetro-.
      window.location.pathname === '/banco-mapa'
    ) {
      /**
       * Asa de depuración, solo con `?depurar-mapa=1` en la dirección.
       *
       * MapLibre no deja ninguna referencia al mapa accesible desde el
       * DOM, así que comprobar desde fuera si el terreno está puesto o qué
       * capas hay era imposible y se estaba verificando a ojo. Que es
       * exactamente como se colaron los fallos de esta pantalla.
       *
       * No se expone nunca por defecto: es una puerta abierta al mapa.
       */
      const ventana = window as unknown as {
        __sagaMapa?: maplibregl.Map
        __sagaEstilo?: () => maplibregl.StyleSpecification
        __sagaPos?: () => unknown
        __sagaFuente?: () => FuentePosicion
        __sagaLigero?: LigeroDelMapa
      }
      ventana.__sagaMapa = mapa
      ventana.__sagaLigero = ligero
      // 23/11: sólo con `?depurar-mapa`: dónde está cada uno según la única fuente de posición (real, dibujo, rumbo).
      if (new URLSearchParams(window.location.search).has('depurar-mapa')) {
        ventana.__sagaPos = () => {
          const ahora = performance.now()
          fuenteRef.current.postes = postesRef.current
          ponerSeparacion(fuenteRef.current, mapa, miPosicionRef.current?.lat, tresDRef.current, gruposCartelesRef.current)
          return Object.fromEntries([...fuenteRef.current.puestos(ahora)].map(([id, p]) => [id, p]))
        }
        // 24/11: y la fuente entera (postes con su moneda, medida de las monedas, pesos), para medir la moneda 2D.
        ventana.__sagaFuente = () => fuenteRef.current
      }
      // Las lecturas de diagnóstico de la capa 3D (gl.readPixels) sólo se
      // encienden aquí: cada una hace esperar a la GPU y no hacen falta para jugar.
      capaNodosRef.current?.activarDiagnostico(true)
      // El estilo también: en una pestaña que no pinta, MapLibre nunca
      // monta el estilo (espera un fotograma). Con esto se puede forzar
      // desde fuera y medir las capas de datos aunque nadie mire.
      ventana.__sagaEstilo = estiloDelMapa
      ;(window as unknown as { __sagaNodos3D?: () => unknown }).__sagaNodos3D = () => capaNodosRef.current?.estadisticas()
      ;(window as unknown as { __sagaCapa3D?: () => unknown }).__sagaCapa3D = () => capaNodosRef.current?.interno()
      ;(window as unknown as { __sagaAvatares?: () => unknown }).__sagaAvatares = () => avataresRef.current
      ;(window as unknown as { __sagaCarteles?: () => unknown }).__sagaCarteles = () => cartelesRef.current
      // La celebración de verdad (de un nivel al siguiente), para el banco.
      ;(window as unknown as { __sagaCelebrar?: (a: number, b: number) => boolean }).__sagaCelebrar = (previo, actual) => {
        const plan = decidirCelebracion({ previo, actual, totalNodos: totalNodosRef.current, reducido: false, siguienteEsMapaMudo: false, mapaListo: true })
        if (!plan) return false
        pendienteCelebrarRef.current = { plan, desde: performance.now() }
        celebrarRef.current?.()
        return true
      }
    }

    return () => {
      dejarDeOirLaRed?.()
      dejarDeVigilarCalidad()
      dejarDeVigilarCobertura()
      dejarDeVigilarMovil()
      document.removeEventListener('visibilitychange', alVolver)
      relojRumbo()
      window.removeEventListener('saga:red-ok', alVolverLaRedCaras)
      mapa.off('touchstart', alPulsar)
      mapa.off('mousedown', alPulsar)
      celebracionRef.current.cancelar()
      window.clearTimeout(esperarPintado)
      mapa.off('idle', alPintarse)
      mapa.off('rotate', alGirar)
      mapa.off('render', alPintarFotos)
      mapa.off('move', alAsentar)
      mapa.off('idle', alReposar)
      mapa.off('styledata', alAsentar)
      mapa.off('rotateend', alGirarLaVista)
      mapa.off('pitchend', alGirarLaVista)
      mapa.off('moveend', alGirarLaVista)
      mapa.off('pitch', alInclinar)
      mapa.off('pitchend', alSoltarInclinacion)
      mapa.off('zoomend', alZoom)
      mapa.off('moveend', alSoltar)
      mapa.off('dragstart', alTocar)
      mapa.off('zoomstart', alTocar)
      mapa.off('rotatestart', alTocar)
      mapa.off('pitchstart', alTocar)
      mapa.off('styledata', volcarPendientes)
      document.removeEventListener('visibilitychange', vigilarEstilo)
      relojVigilante()
      marcadoresNodosRef.current.forEach((marcador) => marcador.remove())
      marcadoresNodosRef.current = []
      popupOtrosRef.current?.remove()
      popupOtrosRef.current = null
      // Los marcadores del DOM de los jugadores (abanicos y el aro de tu retrato) se van con su mapa.
      abanicosRef.current?.quitar()
      firmaAbanicosRef.current = ''
      pulsoPropioRef.current?.marcador.remove()
      pulsoPropioRef.current = null
      pulsoNodoRef.current?.destruir()
      soltarRepintado()
      soltarAhorroEnVivo()
      ligero.destruir()
      mapa.remove()
      mapaRef.current = null
    }
    // Solo al montar, a propósito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Cambia los datos de una fuente, si el mapa está en condiciones. */
  /**
   * Cambia los datos de una fuente, y si no puede, se acuerda.
   *
   * ESTE era el fallo que se llevó media docena de versiones. La línea
   * anterior era `fuente?.setData(datos)`: si el estilo todavía no había
   * terminado de montarse, `getSource` devolvía nada, la interrogación se
   * tragaba la llamada y NO SE REINTENTABA JAMÁS. Los nodos llegan de la
   * API en menos de lo que tarda el estilo en montar, así que el trazado,
   * el radio y los volúmenes se perdían casi siempre.
   *
   * Y el síntoma engañaba: las teselas y el relieve se veían -van
   * declarados en el estilo, no necesitan que nadie les meta datos- y los
   * nodos y las fotos también -son marcadores del DOM-. Lo único que
   * faltaba era lo que hay que rellenar después. Sin un solo error.
   *
   * Ahora lo último de cada fuente se guarda siempre, y se vuelca en
   * cuanto el estilo está en condiciones.
   */
  const pintarFuente = useCallback(
    (id: string, datos: GeoJSON.FeatureCollection | typeof COLECCION_VACIA) => {
      ultimoDatoRef.current.set(id, datos as GeoJSON.FeatureCollection)
      const mapa = mapaRef.current
      if (!mapa) return
      const fuente = mapa.getSource(id) as maplibregl.GeoJSONSource | undefined
      if (!fuente) return
      const coleccion = datos as GeoJSON.FeatureCollection
      const json = JSON.stringify(coleccion)
      const previo = aplicadoRef.current.get(id)
      // Lo mismo otra vez (el efecto se rehace al refrescar la misión): no se toca.
      if (previo && previo.fuente === fuente && previo.json === json) {
        previo.datos = coleccion
        return
      }
      aplicadoRef.current.set(id, { fuente, datos: coleccion, json })
      fuente.setData(coleccion)
      verSoloConDatos(mapa, id, coleccion)
    },
    // `versionEstilo` no se usa dentro, pero al cambiar obliga a repintar
    // tras un rescate del estilo, que es justo lo que hace falta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [versionEstilo]
  )

  /**
   * El estado `tresD` de cada punto (tú y los demás) = lo que la capa de avatares pinta en 3D. Sólo se toca lo que
   * cambia, y se rehace entero si la fuente es otra (rescate del estilo). Va por el hilo principal: el mapa lo
   * aplica en su siguiente fotograma, el mismo en que la capa enciende o apaga el cuerpo.
   */
  const estadoTresDRef = useRef<{ fuentes: Map<string, unknown>; valores: Map<string, number> }>({
    fuentes: new Map(),
    valores: new Map(),
  })
  /**
   * 11/11 (el organizador: «el mío que parpadee, para diferenciarse del resto»): un aro de tu color que late alrededor de TU
   * retrato. Es un marcador del DOM con una animación CSS (opacidad y escala: las compone el navegador), NO una
   * propiedad del estilo: un `setPaintProperty` por latido repintaría el terreno entero (ver `latir`). Sólo con
   * retrato: con tu cuerpo 3D puesto se esconde. Mide lo que el círculo del retrato a este zoom y con su perspectiva.
   */
  const ponerPulsoPropio = useCallback(() => {
    const mapa = mapaRef.current
    const sitio = sitioPulsoRef.current
    let p = pulsoPropioRef.current
    if (p && p.mapa !== mapa) {
      p.marcador.remove()
      p = pulsoPropioRef.current = null
    }
    if (!mapa || !sitio || enTresDRef.current.has(CLAVE_YO)) {
      if (p) p.el.style.display = 'none'
      return
    }
    if (!p) {
      const el = document.createElement('div')
      el.className = 'saga-yo-pulso'
      el.setAttribute('aria-hidden', 'true')
      el.appendChild(document.createElement('span'))
      const marcador = new maplibregl.Marker({ element: el, anchor: 'center', pitchAlignment: 'viewport', rotationAlignment: 'viewport' })
      marcador.setLngLat([sitio.lon, sitio.lat]).addTo(mapa)
      p = pulsoPropioRef.current = { marcador, el, mapa }
    } else {
      // 05/12 (batería): sólo si te has movido. Con el mapa moviéndose el marcador ya se recoloca solo, y cada
      // `setLngLat` le pide un cuadro más al navegador (uno por segundo con el mapa quieto, medido).
      const ya = p.marcador.getLngLat()
      if (ya.lng !== sitio.lon || ya.lat !== sitio.lat) p.marcador.setLngLat([sitio.lon, sitio.lat])
    }
    const k = mapa.getPitch() > 1 ? escalaDePerspectiva(mapa, sitio) : 1
    // 15/12: lo que tu retrato (curva de `TAMANO_JUGADOR`, con la escala de tu grupo): antes, más grande y despegado, encima de los vecinos.
    const lado = `${Math.round(ladoDeRetratoPx(mapa.getZoom(), fuenteRef.current.escala(CLAVE_YO)) * k)}px`
    p.el.style.display = ''
    if (p.el.style.width !== lado) p.el.style.width = p.el.style.height = lado
    if (p.el.style.color !== miColorRef.current) p.el.style.color = miColorRef.current
  }, [])
  ponerPulsoPropioRef.current = ponerPulsoPropio

  const sincronizarTresD = useCallback(() => {
    ponerPulsoPropio()
    const mapa = mapaRef.current
    if (!mapa) return
    const memo = estadoTresDRef.current
    const claves: [string, string][] = [[FUENTE_JUGADOR, CLAVE_YO], ...basesOtrosRef.current.map((b): [string, string] => [FUENTE_OTROS, b.clave])]
    for (const id of [FUENTE_JUGADOR, FUENTE_OTROS]) {
      const fuente = mapa.getSource(id)
      if (memo.fuentes.get(id) !== fuente) {
        memo.fuentes.set(id, fuente)
        for (const k of [...memo.valores.keys()]) if (k.startsWith(id + '|')) memo.valores.delete(k)
      }
    }
    const enTresD = enTresDRef.current
    const capa = avataresRef.current
    for (const [fuente, clave] of claves) {
      if (!memo.fuentes.get(fuente)) continue
      // 24/11: 0-1, cuánto se ve el cuerpo en el fundido con el retrato (el retrato se pinta con 1 − esto: OPACIDAD_SIN_TRES_D).
      const valor = Math.round((capa ? capa.mezcla(clave) : enTresD.has(clave) ? 1 : 0) * 50) / 50
      const k = fuente + '|' + clave
      if (memo.valores.get(k) === valor) continue
      try {
        mapa.setFeatureState({ source: fuente, id: clave }, { tresD: valor })
        memo.valores.set(k, valor)
      } catch {
        // Estilo a medio montar: se repite en el siguiente dibujo.
      }
    }
  }, [ponerPulsoPropio])

  /** 23/12: pone en cada foto de campo lo que sube su miniatura para no quedar debajo ni encima de tu retrato; dice si algo cambió. */
  const alzarMiniaturas = useCallback((): boolean => {
    const mapa = mapaRef.current
    const yo = yoRef.current.posicion(performance.now())
    let cambio = false
    for (const f of coleccionFotosRef.current?.features ?? []) {
      if (f.properties?.tipo !== 'foto' || f.geometry.type !== 'Point') continue
      const [lon, lat] = f.geometry.coordinates
      const alza = mapa && yo ? Math.round(alzaDeMiniaturaPx(mapa.getZoom(), metrosEntre(yo, { lat, lon }), lat)) : 0
      if ((f.properties.alza ?? 0) === alza) continue
      f.properties.alza = alza
      cambio = true
    }
    return cambio
  }, [])

  /**
   * Dibuja a todos en su posición DE AHORA (la interpolada entre fixes) y
   * dice si alguno sigue deslizándose. `pintarFuente` no toca el mapa si los
   * datos no han cambiado, así que llamarla de más sale gratis.
   */
  const dibujarMovil = useCallback((): boolean => {
    const ahora = performance.now()
    const fuente = fuenteRef.current
    fuente.postes = postesRef.current
    ponerSeparacion(fuente, mapaRef.current, miPosicionRef.current?.lat, tresDRef.current, gruposCartelesRef.current)
    fuente.calcular(ahora)
    const yo = yoRef.current
    const posYo = yo.posicion(ahora)
    // 27/12: mientras el cuerpo sale (o se va), su retrato AÚN se ve: se mueve a la par, en cada dibujo. Antes se quedaba quieto hasta medio segundo y
    // el cuerpo crecía a un lado de su retrato.
    const mezclaDe = (clave: string) => avataresRef.current?.mezcla(clave) ?? 1
    const soloCuerpo = (clave: string) => enTresDRef.current.has(clave) && mezclaDe(clave) >= 1
    /**
     * Revisión 19/10 de batería: con tu cuerpo 3D puesto, tu punto del mapa es invisible (estado `tresD`) y
     * sólo sirve para tocarte; rehacer su fuente 15-30 veces por segundo andando era trabajo del worker para
     * nada. Ahí se rehace a ~2 por segundo (y siempre al pararte o al salir del 3D). El cuerpo lo coloca la
     * capa three.js con tu posición de cada fotograma.
     */
    const puntoPropioAlDia =
      posYo !== null && soloCuerpo(CLAVE_YO) && yo.enMovimiento(ahora) && ahora - ultimoPuntoPropioRef.current < 500
    if (puntoPropioAlDia) {
      // Nada: se rehace en el siguiente medio segundo.
    } else if (!posYo) {
      pintarFuente(FUENTE_JUGADOR, COLECCION_VACIA)
      sitioPulsoRef.current = null
    } else {
      ultimoPuntoPropioRef.current = ahora
      // 7/11: tu retrato, apartado de la moneda del nodo (el punto del mapa y su aro van juntos).
      // 23/11: sin apartado: tu retrato, tu aro y tu cuerpo están SIEMPRE en tu posición filtrada (`dibujo(yo) = real(yo)`).
      // 24/11: salvo tu RETRATO en 2D, que sale de la moneda ('al-lado'; 0 con tu cuerpo 3D): tu cuerpo sigue en `posYo`.
      const sitioPropio = (TU_SOBRE_LA_MONEDA === 'al-lado' ? fuente.retratoPropio(CLAVE_YO, ahora) : null) ?? posYo
      sitioPulsoRef.current = sitioPropio
      // Para el latido: los demás te ven mirando hacia donde vas.
      anotarRumboPropio(yo.rumbo(ahora), ahora)
      // Tu foto de perfil en el retrato: en la vista 2D y también en la 3D cuando el zoom lejano te pasa a retrato.
      const miFoto = urlDeFotoValida(miFotoRef.current) ? miFotoRef.current : null
      // 24/11: encima de una moneda (2D), tu retrato se aclara lo que la pisa (ver TU_SOBRE_LA_MONEDA): continuo, sin escalón.
      let aclarado = 0
      // 07/12 (Óscar: «si amplío siguen con el check verde, sin su número»): también con 'al-lado'. De cerca (z17+) la moneda
      // crece con el zoom pero el apartado tiene tope (TOPE_APARTADO_M, 8 m = unos 9 px a z17): tu retrato, parado en el nodo
      // que acabas de hacer, seguía encima de su número y sólo asomaba la chapa ✓. Lo que no cabe se aclara (continuo).
      if (TU_SOBRE_LA_MONEDA !== 'encima' && monedasRef.current && fuente.monedas.mpp > 0) {
        const kLon = 111320 * Math.cos((sitioPropio.lat * Math.PI) / 180)
        const retratoM = radioDeRetratoPx(mapaRef.current?.getZoom() ?? 17) * fuente.monedas.mpp
        for (const p of fuente.postes) {
          const r = radioDeMonedaM(p, fuente.monedas)
          if (!r) continue
          const d = Math.hypot((p.lon - sitioPropio.lon) * kLon, (p.lat - sitioPropio.lat) * 111320)
          const t = Math.min(1, Math.max(0, (r - d) / (2 * retratoM)))
          aclarado = Math.max(aclarado, t * t * (3 - 2 * t))
        }
      }
      pintarFuente(FUENTE_JUGADOR, {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            // Los datos son los mismos vayas en 3D o en retrato: lo que cambia es el estado `tresD` del punto
            // (`sincronizarTresD`), que apaga retrato, aro y aura en el MISMO fotograma en que se enciende el cuerpo.
            properties: {
              fid: CLAVE_YO,
              aura: auraRef.current,
              ...(aclarado > 0.005 ? { opacidad: Math.round((1 - ACLARADO_SOBRE_LA_MONEDA * aclarado) * 50) / 50 } : {}),
              // 15/12 (noche): tu retrato, del tamaño de los de tu corro (escala de grupo; `TAMANO_JUGADOR` la multiplica)
              ...(fuente.escala(CLAVE_YO) < 0.999 ? { escala: Math.round(fuente.escala(CLAVE_YO) * 1000) / 1000 } : {}),
              // Tu foto (2D, o 3D lejos); sin ella, la cara de tu personaje.
              icono: miFoto
                ? idDeRetratoConFoto(miFoto, miAspectoRef.current.mx, miColorRef.current)
                : idDeRetrato(miAspectoRef.current.mx, miColorRef.current),
              // 11/11 (el organizador: «solamente su círculo con su foto»): el retrato ya no lleva aro ni flecha en el suelo
              // (capa CAPA_SUELO_JUGADOR sin datos). El cuerpo 3D pinta su propio aro en la capa de avatares.
            },
            geometry: { type: 'Point', coordinates: [sitioPropio.lon, sitioPropio.lat] },
          },
          // 25/11 (el organizador): sin el punto de tu sitio real al apartarte de la moneda; molestaba.
          ...(grupoContigoRef.current
            ? [
                {
                  type: 'Feature' as const,
                  properties: {
                    fid: 'mas',
                    ...(fuente.escala(CLAVE_YO) < 0.999 ? { escala: Math.round(fuente.escala(CLAVE_YO) * 1000) / 1000 } : {}),
                    icono: `otros-mas-${grupoContigoRef.current.jugadores.length}`,
                    ...(ahora - contigoDesdeRef.current < DURACION_FUNDIDO_JUGADORES_MS && !fuente.reducido ? { opacidad: curvaDeEntrada((ahora - contigoDesdeRef.current) / DURACION_FUNDIDO_JUGADORES_MS) } : {}),
                  },
                  geometry: { type: 'Point' as const, coordinates: [sitioPropio.lon, sitioPropio.lat] },
                },
              ]
            : []),
        ],
      })
    }
    let moviendose = yo.enMovimiento(ahora)
    // 7/11: los del abanico no se pintan sueltos (ni retrato ni aro): los enseña el abanico. 23/11: quién va al abanico
    // (los que no caben junto al poste) lo decide la fuente de posición, con la geografía de ahora.
    {
      const abanicos = new Map<string, Abanico>()
      const lejos = lejosRef.current ?? false
      for (const base of basesOtrosRef.current) {
        const ab = lejos ? null : fuente.abanico(base.clave)
        if (!ab || !base.mx || !base.color) continue
        const a = abanicos.get(ab.id) ?? { id: ab.id, lat: ab.lat, lon: ab.lon, miembros: [] }
        a.miembros.push({ clave: base.clave, mx: base.mx, color: base.color, foto: base.foto ?? undefined })
        abanicos.set(a.id, a)
      }
      const firma = JSON.stringify([...abanicos.values()].map((a) => [a.id, a.miembros.map((m) => m.clave)]))
      if (firma !== firmaAbanicosRef.current) {
        firmaAbanicosRef.current = firma
        enAbanicoRef.current = new Set([...abanicos.values()].flatMap((a) => a.miembros.map((m) => m.clave)))
        abanicosRef.current ??= crearAbanicos()
        abanicosRef.current.poner(mapaRef.current, [...abanicos.values()], getLocale())
        ultimosOtrosRef.current = { en: 0, claves: '' }
      }
    }
    if (alzarMiniaturas()) repintarFotosRef.current()
    const enAbanico = enAbanicoRef.current
    /** Se mueve alguien cuyo retrato se VE (no va en 3D): entonces su punto va a la cadencia normal. */
    let sueltoMoviendose = false
    const features = basesOtrosRef.current.filter((base) => !enAbanico.has(base.clave)).map((base) => {
      const pos = salidasRef.current.posicion(base.clave, aUnLadoRef.current(base.aparte) ?? fuente.dibujo(base.clave, ahora) ?? { lat: base.lat, lon: base.lon }, ahora)
      if (fuente.moviendose(base.clave, ahora)) {
        moviendose = true
        if (!soloCuerpo(base.clave)) sueltoMoviendose = true
      }
      const propiedades: Record<string, unknown> = { ...base.props, fid: base.clave }
      // Un salto de verdad (más de 300 m: llegó de golpe tras un corte) se funde en ~0,5 s en vez de aparecer de golpe.
      // 13/12: y el que acaba de salir (un grupo que se abre, o quien pasa a un grupo) entra de 0 a 1 en 600 ms.
      const fundido = fuente.desvanecer(base.clave, ahora) * fundidoOtrosRef.current.entrada(base.clave, ahora)
      if (fundido < 1) propiedades.opacidad = Number(base.props.opacidad ?? 1) * fundido
      // Retrato (vista 2D, o 3D con el zoom lejano): cada uno con SU foto de perfil. En 3D es el mismo punto con el
      // estado `tresD` (opacidad 0, sigue tocable): su cuerpo lo pinta la capa three.js, en el mismo corro.
      if (base.foto && base.mx) propiedades.icono = idDeRetratoConFoto(base.foto, base.mx, base.color ?? '#3b82f6')
      // 27/11: con mucha gente dentro del halo, su retrato más pequeño (`escala` multiplica TAMANO_JUGADOR).
      const escala = fuente.escala(base.clave)
      if (escala < 0.999) propiedades.escala = Math.round(escala * 1000) / 1000
      // 16/12 (iPhone: «el 13 es mucho más grande que los nodos de la zona»): el icono del grupo, como mucho del tamaño de la moneda de un nodo
      if (base.mx === null) propiedades.escala = ESCALA_DEL_ICONO_DE_GRUPO
      // 11/11: sin aro ni flecha en el suelo bajo el retrato (sólo su círculo con su foto), igual que el tuyo.
      return {
        type: 'Feature' as const,
        properties: propiedades,
        geometry: { type: 'Point' as const, coordinates: [pos.lon, pos.lat] },
      }
    })
    // 13/12: los que acaban de irse (el grupo que se abre, quienes pasan a un grupo) siguen en su sitio mientras se desvanecen.
    for (const { base, k } of fundidoOtrosRef.current.salientes(ahora)) {
      const grupo = base.mx === null
      features.push({
        type: 'Feature' as const,
        properties: {
          ...base.props,
          idx: -1,
          fid: base.clave,
          opacidad: Number(base.props.opacidad ?? 1) * k,
          ...(base.escala !== undefined && base.escala < 0.999 ? { escala: Math.round(base.escala * 1000) / 1000 } : {}),
          ...(grupo ? { escala: ESCALA_DEL_ICONO_DE_GRUPO } : {}),
          ...(!grupo && base.foto && base.mx ? { icono: idDeRetratoConFoto(base.foto, base.mx, base.color ?? '#3b82f6') } : {}), // no-tema: el color de equipo por defecto, ya horneado en el retrato
        },
        geometry: { type: 'Point' as const, coordinates: (({ lat, lon }) => [lon, lat])(salidasRef.current.posicion(base.clave, { lat: base.lat, lon: base.lon }, ahora)) },
      })
    }
    if (fundidoOtrosRef.current.activo(ahora) || salidasRef.current.activo(ahora)) {
      moviendose = true
      sueltoMoviendose = true
    }
    /**
     * 22/11: como tu punto, los de quien va en 3D (cuerpo o imagen fija) son invisibles (estado `tresD`) y sólo sirven para
     * tocarlos: con 15 jugadores andando, rehacer la fuente ~15 veces por segundo (worker, subida de búferes y colocación
     * de símbolos en cada fotograma) era trabajo para nada. Si sólo se mueven ésos, a ~2 por segundo; siempre al cambiar
     * quién está, al pararse todos o en cuanto se mueve alguien que se ve en retrato.
     */
    const ultimos = ultimosOtrosRef.current
    const claves = features.map((f) => f.properties.fid).join('|')
    if (!moviendose || sueltoMoviendose || claves !== ultimos.claves || ahora - ultimos.en >= 500) {
      ultimosOtrosRef.current = { en: ahora, claves }
      pintarFuente(FUENTE_OTROS, { type: 'FeatureCollection', features })
    }
    sincronizarTresD()
    return moviendose
  }, [pintarFuente, sincronizarTresD, alzarMiniaturas])

  /**
   * El bucle del deslizamiento: a ~15 dibujos por segundo (30 en el cruce entre cuerpos e iconos) y SÓLO mientras
   * alguien se está moviendo. Quieto, no hay bucle ni `setData`. Sólo toca
   * fuentes de símbolos (no se dibujan sobre el terreno), nunca una
   * `setPaintProperty`, y se para con la pestaña oculta o con algo tapando el
   * mapa (ver hooks/useCubreElMapa.ts); al destapar se reanuda.
   */
  const arrancarBucle = useCallback(() => {
    if (bucleActivoRef.current) return
    bucleActivoRef.current = true
    let ultimo = 0
    const paso = (t: number) => {
      if (!mapaRef.current || document.visibilityState !== 'visible' || mapaCubierto()) {
        bucleActivoRef.current = false
        return
      }
      const cruzando = fundidoOtrosRef.current.activo(t) || salidasRef.current.activo(t) || t - contigoDesdeRef.current < DURACION_FUNDIDO_JUGADORES_MS
      if (t - ultimo >= (cruzando ? INTERVALO_DEL_CRUCE_MS : intervaloDeDibujoMs(mapaRef.current.getZoom()))) {
        ultimo = t
        if (!dibujarMovil()) {
          bucleActivoRef.current = false
          return
        }
      }
      window.requestAnimationFrame(paso)
    }
    window.requestAnimationFrame(paso)
  }, [dibujarMovil])
  movilRef.current = { dibujar: dibujarMovil, arrancar: arrancarBucle }
  sincronizarTresDRef.current = sincronizarTresD

  /**
   * Los avatares 3D: un complemento de la capa three.js de los nodos. Se carga
   * aparte (y sus modelos salen de la caché del móvil, nunca de la red): si algo
   * falla, el mapa sigue con los retratos redondos.
   */
  useEffect(() => {
    const capaNodos = capaNodosRef.current
    if (!capaNodos || sinWebGL) return undefined
    capaNodos.dibujarNodos(false)
    // 25/10: la silueta de cada nodo en la profundidad, para que un cuerpo que está DETRÁS quede tapado (ocultarTrasNodos.ts).
    const quitarOcultadores = capaNodos.anadirComplemento(
      crearOcultadoresDeNodos({ capaIconos: CAPA_NODOS_ICONOS, capaMoneda: CAPA_NODOS_MONEDA, alturaM: ALTURA_NODOS_M })
    )
    return () => quitarOcultadores()
  }, [sinWebGL])
  // Las fotos en la vista 3D (`conCartelesRef`), en la escena de los cuerpos. Después de las siluetas de los nodos y antes de los cuerpos: el orden cuenta.
  useEffect(() => {
    const capaNodos = capaNodosRef.current
    if (!capaNodos || sinWebGL) return undefined
    const carteles = crearCartelesDeFotos({
      visibles: () => conCartelesRef.current,
      repintar: () => capaNodos.repintar(),
      sitios: () => gruposCartelesRef.current,
      // (y los nodos: el hueco no puede ser su peana)
      gente: () => [...fuenteRef.current.parados(performance.now()), ...postesRef.current],
    })
    cartelesRef.current = carteles
    const quitar = capaNodos.anadirComplemento(carteles)
    return () => {
      quitar()
      carteles.liberar()
      cartelesRef.current = null
    }
  }, [sinWebGL])
  // 30/12: la primera vez que se abre el mapa no hay lista de la vez anterior (`adelantarElMapa`): leerlos empezaba con el mapa ya a la vista. En cuanto se sabe
  // quién está, con la pantalla de carga aún puesta.
  useEffect(() => {
    if (sinWebGL || mapaPintado) return
    recordarPersonajes([miAspectoRef.current.mx, ...(otherPlayers || []).map((j) => aspectoDe(j).mx)])
    void adelantarElMapa()
  }, [otherPlayers, sinWebGL, mapaPintado])
  useEffect(() => {
    const capaNodos = capaNodosRef.current
    // 22/11: los cuerpos (lo más caro del mapa) cuando el mapa ya está pintado, no compitiendo con el arranque. 30/12: sin esperar a que esté también
    // calentado: se montan y se compilan bajo la pantalla de carga (la primera vez son varios segundos, y se veían).
    if (!capaNodos || sinWebGL || !mapaPintado) return undefined
    let cancelado = false
    let quitar: (() => void) | null = null
    const lista: JugadorAvatar[] = []
    void import('../avatares3d/mixamo/capaAvatares')
      .then((m) => {
        if (cancelado) return
        const comp = m.crearComplementoDeAvatares({
          // 28/12: los nodos donde se dibujan (`postesRef` no trae el del mapa mudo: mirarlo diría dónde está) y las fotos.
          sitios: () => [
            ...postesRef.current.map((p) => ({ tipo: 'nodo' as const, lat: p.lat, lon: p.lon })),
            ...gruposCartelesRef.current.map((s) => {
              const { lat, lon } = cartelesRef.current?.plantada(s.grupo) ?? s
              return { tipo: 'foto' as const, lat, lon }
            }),
          ],
          proveedor: () => {
            lista.length = 0
            const ahora = performance.now()
            const fuente = fuenteRef.current
            fuente.postes = postesRef.current
            ponerSeparacion(fuente, mapaRef.current, miPosicionRef.current?.lat, tresDRef.current, gruposCartelesRef.current)
            fuente.calcular(ahora)
            // 23/11: la capa sólo lee `dibujo` y no suma nada. 25/11: tu cuerpo, fuera de la peana (`retratoPropio`, con su
            // peso de cuerpo); tu real (la cámara, la cercanía) no cambia.
            const gps = fuente.real(CLAVE_YO, ahora)
            if (gps) {
              const cuerpo = (TU_SOBRE_LA_MONEDA === 'al-lado' ? fuente.retratoPropio(CLAVE_YO, ahora) : null) ?? gps
              lista.push({ clave: CLAVE_YO, lat: cuerpo.lat, lon: cuerpo.lon, rumbo: yoRef.current.rumbo(ahora), real: gps, aspecto: miAspectoRef.current, esYo: true, color: miColorRef.current, velocidad: fuente.velocidadReal(CLAVE_YO, ahora), escala: fuente.escala(CLAVE_YO) * fuente.recogida })
            }
            for (const base of basesOtrosRef.current) {
              if (!base.aspecto) continue
              const real = fuente.real(base.clave, ahora) ?? { lat: base.lat, lon: base.lon }
              const p = salidasRef.current.posicion(base.clave, fuente.dibujo(base.clave, ahora) ?? real, ahora)
              // Su cuerpo mira hacia donde apunta SU móvil; si no lo manda, hacia donde anda (un solo cálculo: la fuente).
              lista.push({ clave: base.clave, lat: p.lat, lon: p.lon, rumbo: fuente.rumbo(base.clave, ahora), real, aspecto: base.aspecto, esYo: false, color: base.color ?? '#3b82f6', tenue: Number(base.props.opacidad) < 1, velocidad: fuente.velocidadReal(base.clave, ahora), escala: fuente.escala(base.clave) * fuente.recogida })
            }
            // 16/12: quien va en un grupo también está en la lista (la capa lo ve aunque el mapa lo pinte como un número): su modelo se pide y su cuerpo se
            // monta antes, y el cambio a cuerpos es de una vez.
            // 29/12 (el dueño: «al ampliar tardan 10-15 segundos»): SIEMPRE, también en 2D y con el ahorro. Sólo iban con la vista 3D ya puesta: ampliando
            // desde el mapa plano, los diez modelos se empezaban a leer en ese momento.
            for (const el of elementosOtrosRef.current) {
              if (el.tipo !== 'grupo') continue
              for (const j of el.jugadores) {
                const clave = claveDeJugador(j)
                const real = fuente.real(clave, ahora) ?? { lat: Number(j.lat), lon: Number(j.lon) }
                const colorCrudo = getPlayerColor(j)
                const sitio = salidasRef.current.posicion(clave, fuente.dibujo(clave, ahora) ?? real, ahora) // 23/12: al formarse el grupo, el cuerpo vuela al icono
                lista.push({ clave, lat: sitio.lat, lon: sitio.lon, rumbo: fuente.rumbo(clave, ahora), real, aspecto: aspectoDe(j), esYo: false, color: colorCrudo && /^#[0-9a-f]{6}$/i.test(colorCrudo) ? colorCrudo.toLowerCase() : '#3b82f6', escala: fuente.escala(clave) * fuente.recogida }) // no-tema: el color de equipo por defecto
              }
            }
            return lista
          },
          alCambiar: (tresD) => {
            enTresDRef.current = tresD
            // Quien sale del 3D vuelve a su retrato: que su punto se rehaga ya (ver `dibujarMovil`).
            ultimosOtrosRef.current = { en: 0, claves: '' }
            // Quien pasa a 3D apaga su retrato, su aro y su aura (estado del punto, sin rehacer datos), y al revés.
            sincronizarTresDRef.current()
          },
          pedirFotograma: () => capaNodos.repintar(),
          ocultos: () => enAbanicoRef.current,
          // 24/11: el botón 2D/3D (o soltar un gesto de inclinar) manda: el fundido empieza al pulsar, no cuando llega la cámara.
          vista3D: () => tresDRef.current,
          // El retrato se funde con el cuerpo en el mismo punto (estado `tresD` 0-1 del punto, ver `sincronizarTresD`).
          // 24/11: y la moneda 2D entra o sale con el mismo fundido: que el bucle recoloque los retratos.
          conGrupo: () => lejosJugadoresRef.current !== false,
          conGrupoContigo: () => grupoContigoRef.current !== null,
          alMezclar: () => {
            sincronizarTresDRef.current()
            movilRef.current?.arrancar()
            // 16/12: los cuerpos ya están (o dejan de esperarse): el plan de jugadores pasa de la mancha de lejos a los cuerpos de una vez.
            const zm = mapaRef.current?.getZoom()
            if (zm !== undefined && lejosJugadoresRef.current !== undefined && lejosDeJugadores(zm) !== lejosJugadoresRef.current) setGiroDeLaVista((v) => v + 1)
          },
        })
        avataresRef.current = comp
        const quitarComplemento = capaNodos.anadirComplemento(comp)
        // Un modelo que falló (sin red al arrancar, caché a medias) se reintenta al volver la red y cada minuto y medio.
        const reintentar = () => comp.reintentarCarga()
        // 'saga:red-ok' y no 'online' (22/10): los modelos pesan; con la primera barra van antes los avances.
        window.addEventListener('saga:red-ok', reintentar)
        const temporizador = window.setInterval(reintentar, 90000)
        quitar = () => {
          window.removeEventListener('saga:red-ok', reintentar)
          window.clearInterval(temporizador)
          quitarComplemento()
          // Revisión 19/10 de batería: los cuerpos quedaban en memoria de la GPU al quitar la capa.
          comp.liberar()
        }
        aplicarCapaAvataresRef.current?.()
      })
      .catch(() => undefined)
    return () => {
      cancelado = true
      quitar?.()
      avataresRef.current = null
      enTresDRef.current = new Set()
    }
  }, [sinWebGL, mapaPintado])

  /**
   * `?depurar-mapa`: la tabla de diagnóstico de los jugadores (3D o retrato y por qué) con «Copiar». Sin el
   * parámetro no se instala nada. Con un conmutador del mapa activo (`?mapa=`) sale siempre, con la sección «Mapa»
   * y el botón «Normal» para quitarlo: que nadie se quede con el mapa cambiado sin saberlo.
   */
  useEffect(() => {
    if (sinWebGL || !debeMostrarseElPanel(organizadorVista)) return undefined
    return instalarPanelDeDepuracion({
      mapa: {
        leer: () => textoDelMapa(mapaRef.current, conmutadoresActivos),
        controles: controlesDeConmutadores(conmutadoresActivos),
      },
      bajarModelos: () => bajarModelosQueFaltan(avataresRef.current),
      leer: () => {
        const mapa = mapaRef.current
        const comp = avataresRef.current
        const diag = comp?.diagnostico()
        const zoom = mapa?.getZoom() ?? 0
        const inclinacion = mapa?.getPitch() ?? 0
        const filas: FilaDeDiagnostico[] = []
        if (miPosicionRef.current) {
          filas.push({
            nombre: 'Tú',
            elegido: null,
            aspecto: miAspectoRef.current.mx,
            tresD: Boolean(diag?.tresD.has(CLAVE_YO)),
            motivo: diag?.motivos.get(CLAVE_YO) ?? 'cargando_modelo',
            esYo: true,
          })
        }
        for (const j of otrosCrudosRef.current || []) {
          const clave = claveDeJugador(j)
          const el = elementosOtrosRef.current.find((x) => x.jugadores.includes(j))
          const presencia = tipoDePresencia(j)
          const aspecto = aspectoDe(j)
          const tresD = Boolean(diag?.tresD.has(el?.clave ?? clave))
          const deCapa = diag?.motivos.get(el?.clave ?? clave)
          filas.push({
            nombre: j.display_name || j.user || '?',
            elegido: typeof j.character_chosen === 'boolean' ? j.character_chosen : null,
            aspecto: aspecto.mx,
            tresD,
            motivo: tresD
              ? null
              : motivoDeRetrato({
                  tienePosicion: typeof j.lat === 'number' && typeof j.lon === 'number',
                  presencia,
                  agrupado: el?.tipo === 'grupo',
                  zoomAlto: zoom >= 16,
                  inclinado: inclinacion >= 20,
                  dentroDePantalla: true,
                  modelo: 'listo',
                  elegido: true,
                  cotaConocida: true,
                }) ?? deCapa ?? 'cargando_modelo',
          })
        }
        return {
          filas,
          resumen: {
            calidad: diag?.calidad ?? '?',
            tope: diag?.tope ?? 0,
            fps: diag?.fps ?? 0,
            zoom,
            inclinacion,
          },
        }
      },
    })
  }, [sinWebGL, organizadorVista])

  // Reenviar al servidor el personaje que se eligió sin cobertura.
  useEffect(() => {
    if (!usuarioYo) return undefined
    void reintentarPendiente(usuarioYo)
    const alVolverLaRed = () => void reintentarPendiente(usuarioYo)
    // 'saga:red-ok' y no 'online' (22/10): sale cuando ya subió la cola de avances, que va antes que esto.
    window.addEventListener('saga:red-ok', alVolverLaRed)
    return () => window.removeEventListener('saga:red-ok', alVolverLaRed)
  }, [usuarioYo])

  // El selector vive en PlayerApp (antes de la carga y desde Herramientas): aquí sólo se
  // recibe lo elegido para verlo al instante, sin esperar al siguiente fix del servidor.
  useEffect(() => {
    const alElegir = (ev: Event) => {
      const detalle = (ev as CustomEvent<unknown>).detail
      const config = normalizarAvatar(detalle)
      if (config) setElegido(config)
    }
    window.addEventListener(EVENTO_PERSONAJE_ELEGIDO, alElegir)
    return () => window.removeEventListener(EVENTO_PERSONAJE_ELEGIDO, alElegir)
  }, [])

  /**
   * Bocadillos sobre las cabezas (5.59): tus mensajes rápidos al momento y los de los demás cuando llegan en la
   * tabla del equipo. Encima de su muñeco 3D si se ve; si va en retrato, encima de su punto.
   */
  const bocadillosRef = useRef<ReturnType<typeof crearBocadillos> | null>(null)
  const reaccionesVistasRef = useRef(new Set<string>())
  const bocadillos = useCallback(() => {
    const mapa = mapaRef.current
    if (!bocadillosRef.current && mapa) {
      bocadillosRef.current = crearBocadillos(mapa.getContainer(), (clave) => {
        const enTresD = avataresRef.current?.cabeza(clave)
        if (enTresD) return enTresD
        const vivo = mapaRef.current
        if (!vivo) return null
        const ahora = performance.now()
        const base = clave === CLAVE_YO ? null : basesOtrosRef.current.find((b) => b.clave === clave)
        const punto =
          clave === CLAVE_YO
            ? yoRef.current.posicion(ahora)
            : base
              ? (fuenteRef.current.dibujo(clave, ahora) ?? base)
              : null
        if (!punto) return null
        const p = vivo.project([punto.lon, punto.lat])
        const caja = vivo.getContainer()
        if (p.x < 0 || p.y < 0 || p.x > caja.clientWidth || p.y > caja.clientHeight) return null
        return { x: p.x, y: p.y - 46 }
      })
    }
    return bocadillosRef.current
  }, [])
  useEffect(() => () => bocadillosRef.current?.quitarTodos(), [])
  useEffect(() => {
    const alMensaje = (ev: Event) => {
      const texto = textoDeMensaje(String((ev as CustomEvent<unknown>).detail), getLocale())
      if (texto) bocadillos()?.mostrar(CLAVE_YO, texto)
    }
    window.addEventListener(EVENTO_MENSAJE, alMensaje)
    return () => window.removeEventListener(EVENTO_MENSAJE, alMensaje)
  }, [bocadillos])

  // Un gesto de tu avatar 3D (el menú que sale al tocarte).
  useEffect(() => {
    const alGesto = (ev: Event) => {
      const clip = (ev as CustomEvent<unknown>).detail
      if (typeof clip === 'string' && clip.startsWith('ge__')) avataresRef.current?.gesto(CLAVE_YO, clip)
    }
    window.addEventListener(EVENTO_GESTO, alGesto)
    return () => window.removeEventListener(EVENTO_GESTO, alGesto)
  }, [])

  // Con el menú de gestos abierto, el mapa sube (margen inferior = alto de la hoja) para que tu muñeco se vea
  // encima de la hoja mientras eliges; al cerrarlo vuelve el margen de antes.
  useEffect(() => {
    // 5.59.2: ya no se cambia el margen ni se recentra (subía tu muñeco hasta casi salirse por arriba). Si la hoja
    // te tapa los pies, el mapa se desliza SÓLO lo que falta para que asomen encima de ella; al cerrar, vuelve.
    let desplazado = 0
    const alHoja = (ev: Event) => {
      const mapa = mapaRef.current
      const alto = Number((ev as CustomEvent<{ alto?: number }>).detail?.alto) || 0
      if (!mapa) return
      if (alto > 0) {
        const yo = yoRef.current.posicion(performance.now())
        if (!yo) return
        const pies = mapa.project([yo.lon, yo.lat]).y
        const limite = mapa.getContainer().clientHeight - alto - 24
        const falta = Math.round(pies - limite)
        if (falta <= 0) return
        desplazado = falta
        mapa.panBy([0, falta], { duration: 320 })
      } else if (desplazado) {
        mapa.panBy([0, -desplazado], { duration: 300 })
        desplazado = 0
      }
    }
    window.addEventListener(EVENTO_HOJA_DE_GESTOS, alHoja)
    return () => window.removeEventListener(EVENTO_HOJA_DE_GESTOS, alHoja)
  }, [])

  // El personaje cambió: se redibuja sin esperar al siguiente fix.
  useEffect(() => {
    dibujarMovil()
  }, [miAspecto.mx, dibujarMovil])

  /**
   * 24/11 (el organizador: «que no se muevan cuando no tienen que moverse»): tu MUÑECO sigue cada lectura cruda aceptada por FiltroGps,
   * suavizada para dibujar (`SuavizadoPropio`: parado de verdad con ±8 m de ruido, andando sin tirones); el juego sigue con el
   * ancla de FiltroGps. Las de más de `PRECISION_MAX_DIBUJO_M` no mueven el muñeco. Sin re-render: va directa a la fuente.
   */
  const crudaEnRef = useRef(-1e12)
  useEffect(() => {
    if (debugSimulation) return
    const movil = new MovilQuieto()
    const dejarDeEscuchar = movil.escuchar()
    const alLeer = (l: LecturaCruda) => {
      if (typeof l.precision === 'number' && l.precision > PRECISION_MAX_DIBUJO_M) return
      const ahora = performance.now()
      crudaEnRef.current = ahora
      fuenteRef.current.fijar(CLAVE_YO, 'yo', { lat: l.lat, lon: l.lon }, ahora, { precisionM: l.precision, pista: movil.pista(l.velocidad, ahora) })
      arrancarBucle()
    }
    lecturasAceptadas.add(alLeer)
    return () => {
      lecturasAceptadas.delete(alLeer)
      dejarDeEscuchar()
    }
  }, [debugSimulation, arrancarBucle])

  // Tu posición: te deslizas de un fix al siguiente y caminas hacia donde miras.
  useEffect(() => {
    const color = getPlayerColor(selfProfile || {})
    miColorRef.current = /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : '#3b82f6'
    miFotoRef.current = getPlayerAvatarUrl(selfProfile || {}) || null
    auraRef.current = debugSimulation ? 'debug' : gpsState === 'ready' || gpsState === 'stale' ? 'gps' : 'ninguna'
    const mapa = mapaRef.current

    if (!playerPosition) {
      fuenteRef.current.olvidar(CLAVE_YO)
      yoRef.current = fuenteRef.current.deslizador(CLAVE_YO, 'yo')
      dibujarMovil()
      return
    }
    // Ya llegas filtrado (FiltroGps: descarte, salto imposible y banda muerta): sin una segunda banda muerta aquí.
    // 24/11: con lecturas crudas recientes (`lecturasAceptadas`, abajo), tu muñeco va con ellas; esto queda para el modo prueba
    // y para cuando no llegan (posición guardada, otra fuente).
    if (debugSimulation || performance.now() - crudaEnRef.current > CRUDA_VIGENTE_MS)
      fuenteRef.current.fijar(CLAVE_YO, 'yo', { lat: playerPosition.lat, lon: playerPosition.lon }, performance.now(), { precisionM: debugSimulation ? 0.1 : gpsAccuracyRef.current })
    dibujarMovil()
    arrancarBucle()

    // Cuánto del tramo en juego llevas andado (se pinta distinto de lo que queda).
    const tramo = tramoActualRef.current
    if (tramo.length > 1) {
      const clave = String(nivelRef.current)
      const minimo = progresoRutaPrevio.current.clave === clave ? progresoRutaPrevio.current.m : 0
      const nuevo = progresoAndado(tramo, playerPosition, minimo)
      if (nuevo !== progresoRutaPrevio.current.m || progresoRutaPrevio.current.clave !== clave) {
        progresoRutaPrevio.current = { clave, m: nuevo }
        setProgresoRuta({ clave, m: nuevo })
      }
    }

    /**
     * Seguirme, sin tirones.
     *
     * Cada aviso del GPS lanzaba una animación de 600 ms, y como los avisos
     * llegan cada pocos segundos -a veces con el anterior sin terminar-, el
     * mapa iba a sacudidas. Ahora: no se sigue mientras el jugador tiene
     * el mapa en la mano, y sólo se recentra al salir de la caja central
     * (revisión 19/10 de batería, abajo). Durante la celebración de un nodo no se sigue (la cámara vuela al
     * siguiente nodo y se queda un momento enseñándolo).
     */
    // Con una hoja tapando el mapa no se sigue (nadie lo ve): al destapar se salta a ti (ver `dejarDeVigilarMovil`).
    if (followPlayerRef.current && mapa && !gestoRef.current && !mapaCubierto() && performance.now() >= retenerSeguimientoRef.current) {
      // Un encuadre «centrar en mí» pendiente (el modo prueba lo pide al
      // colocarte) va a mover el mapa en este mismo fotograma: seguir además
      // lanzaba dos animaciones seguidas, y la segunda pisaba a la primera.
      const encuadrePendiente =
        focusRequestRef.current?.target === 'player' && ultimoEncuadreRef.current !== focusRequestRef.current.token
      /**
       * Revisión 19/10 de batería: los easeTo encadenados, uno por fix y más largos que el intervalo entre
       * fixes, tenían el mapa entero repintándose a 60 fps todo el rato andando. Ahora la cámara se queda
       * quieta mientras estés en la caja central (20 % del ancho y del alto) y, al salir, un único easeTo
       * corto te vuelve a centrar: andando, el mapa se repinta una vez cada varios pasos.
       */
      const yo = mapa.project([playerPosition.lon, playerPosition.lat])
      const centro = mapa.project(mapa.getCenter())
      const lienzo = mapa.getCanvas()
      const fueraDeLaCaja =
        Math.abs(yo.x - centro.x) > lienzo.clientWidth * 0.1 || Math.abs(yo.y - centro.y) > lienzo.clientHeight * 0.1
      if (encuadrePendiente) {
        ultimoSeguimientoRef.current = { lat: playerPosition.lat, lon: playerPosition.lon }
      } else if ((!ultimoSeguimientoRef.current || fueraDeLaCaja) && !mapa.isMoving()) {
        // 27/11: nunca encima de otro movimiento de cámara (ver `seguirA`): el siguiente punto del GPS ya te recentra.
        ultimoSeguimientoRef.current = { lat: playerPosition.lat, lon: playerPosition.lon }
        calentadoRef.current?.cancelar(true)
        seguirA(mapa, [playerPosition.lon, playerPosition.lat])
      }
    }
  }, [
    playerPosition?.lat,
    playerPosition?.lon,
    selfProfile?.color,
    selfProfile?.display_name,
    selfProfile?.avatar_ref,
    selfProfile?.avatar_url,
    gpsState,
    debugSimulation,
    dibujarMovil,
    arrancarBucle,
  ])

  // Fuera del trazado la guía sale de ti sin más: sin el aro del GPS/modo
  // prueba alrededor (tu marcador ya lo dice, y el aro quedaba en el suelo,
  // separado del avatar, como un segundo círculo).
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa) return
    try {
      if (mapa.getLayer(CAPA_AURA)) {
        mapa.setLayoutProperty(CAPA_AURA, 'visibility', fueraDeTrazado !== null ? 'none' : 'visible')
      }
    } catch {
      // Sin estilo todavía: se aplica en cuanto vuelva a cambiar algo.
    }
  }, [fueraDeTrazado, versionEstilo])

  // Cursor en cruz en modo prueba: se ve que tocar mueve al jugador.
  useEffect(() => {
    const mapa = mapaRef.current
    if (mapa) mapa.getCanvas().style.cursor = debugSimulation ? 'crosshair' : ''
  }, [debugSimulation])

  /**
   * El resto del grupo: el plan de `planDeJugadores` (qué elementos hay: de lejos, grupos con su número; de cerca, uno por
   * jugador, y en la vista 2D racimos de retratos) y las bases que dibujan `dibujarMovil` y la capa de cuerpos.
   * 23/11: DÓNDE se dibuja cada uno (real + apartado del poste) lo decide la fuente de posición, con geografía y sin
   * cámara: aquí sólo se le pasa cada fix (compañeros: banda muerta max(precisión, 12 m) y deslizamiento al ritmo de su
   * latido). Nada de lo que hace la cámara (girar, inclinar, mover, zoom) rehace el plan ni mueve a nadie.
   */
  useEffect(() => {
    miPosicionRef.current = playerPosition ? { lat: playerPosition.lat, lon: playerPosition.lon } : null
    totalNodosRef.current = missionStages?.length || 0
    const ahora = performance.now()
    const fuente = fuenteRef.current
    const zoom = mapaRef.current?.getZoom() ?? zoomActual
    // 20/11: con el zoom REAL, no `zoomActual` (sólo cambia al soltar).
    const lejos = (lejosJugadoresRef.current = lejosDeJugadores(zoom))
    // 24/11: sin racimo de retratos en la vista 2D (lo calculaba en píxeles a z17,5 y movía a cada uno ~26 m al pasar de 3D
    // a 2D): en las dos vistas, cada uno en el `dibujo` de la fuente, que ya separa a las personas con la huella que se ve.
    // 7/11: los nodos, repartidos ANTES de colocar a nadie (`postesRef` = su sitio).
    pintarNodosRef.current()
    const postes = postesRef.current
    fuente.postes = postes
    // Cada compañero en su ancla (banda muerta de la fuente): el plan y el dibujo parten del mismo punto.
    const vivas = new Set<string>([CLAVE_YO])
    const otrosAnclados = (otherPlayers || []).map((j) => {
      if (typeof j.lat !== 'number' || typeof j.lon !== 'number' || j.is_self) return j
      const clave = claveDeJugador(j)
      vivas.add(clave)
      const a = fuente.fijar(clave, 'jugador', { lat: j.lat, lon: j.lon }, ahora, { precisionM: j.accuracy, heading: j.heading, pista: j.quieto ? 'quieto' : null })
      return a.lat === j.lat && a.lon === j.lon ? j : { ...j, lat: a.lat, lon: a.lon }
    })
    const zSolape = Math.floor(zoom * 4) / 4
    // 15/12: con la vista de cuerpos (la elegida, no la que ya se ve: los modelos tardan), nadie en grupo (`planDeJugadores`).
    const cuerpo = formaQuePermiteTresD(zoom, mapaRef.current?.getPitch() ?? 0, tresD)
    {
      const firma = JSON.stringify([
        otrosAnclados,
        lejos,
        zSolape,
        cuerpo,
        tresD,
        monedas,
        versionEstilo,
        postes.map((q) => [q.lat.toFixed(6), q.lon.toFixed(6), q.dibujo?.lat.toFixed(6), q.dibujo?.lon.toFixed(6)]),
      ])
      if (firma === firmaPlanRef.current) {
        for (const el of elementosOtrosRef.current) vivas.add(el.clave)
        fuente.podar(vivas)
        dibujarMovil()
        arrancarBucle()
        return
      }
      firmaPlanRef.current = firma
    }
    const deLejos = (z: number) => planDeJugadores(otrosAnclados, zoomDeReparto(z), { lejos: true, racimos: false, solape: { zoom: z }, propio: miPosicionRef.current, conmigo: true, nodos: postes })
    const plan = lejos ? deLejos(zSolape) : planDeJugadores(otrosAnclados, ZOOM_DEL_REPARTO, { lejos, racimos: false, solape: { zoom: zSolape, cuerpo }, propio: miPosicionRef.current })
    // 23/12: a qué icono irá cada uno al alejar (el plan justo en el umbral): hacia ahí se recoge el corro (`FuentePosicion.recogida`). Los de un nodo no: ya
    // van alrededor de su peana y acercarlos los subiría a ella.
    fuente.iconoFuturo = new Map(
      deLejos(ZOOM_MINIMO_AVATARES).flatMap((el) => (el.tipo === 'grupo' && !el.enNodo ? el.jugadores.map((j): [string, Punto | 'yo'] => [claveDeJugador(j), el.contigo ? 'yo' : { lat: el.lat, lon: el.lon }]) : []))
    )
    // 21/12 (noche, iPhone: «los jugadores tienen que aparecer en 3D a la misma altura que el mío»): con cuerpos nadie va en grupo; el «tope y grupo» de la
    // mañana los dejaba en «+7» hasta z18,75 con tu cuerpo ya fuera. Lo que se aparta cada uno EN PANTALLA es casi igual a cualquier zoom.
    const elementos = plan
    for (const el of elementos) {
      vivas.add(el.clave)
      // Los grupos (de lejos) son elementos con su propia cadena; los sueltos, la suya.
      if (el.tipo === 'grupo') fuente.fijar(el.clave, 'grupo', { lat: el.lat, lon: el.lon }, ahora)
    }
    fuente.alPie = new Set(elementos.filter((el) => el.tipo === 'grupo' && el.enNodo && !el.contigo && !el.aparte).map((el) => el.clave))
    // 21/12 (el dueño: «+7 en mi retrato»): el grupo en el que también estás tú va como chapita «+N» en tu retrato
    const contigoAntes = grupoContigoRef.current?.clave
    const contigo = (grupoContigoRef.current = elementos.find((el) => el.contigo) ?? null)
    if (contigo && !contigoAntes) contigoDesdeRef.current = ahora
    // 15/12 (revisión): quien va dentro de un grupo, fuera de las franjas y de las escalas de la fuente
    fuente.enGrupo = new Set(elementos.flatMap((el) => (el.tipo === 'grupo' ? el.jugadores.map(claveDeJugador) : [])))
    // 15/12: antes de podar (si no, el grupo que se abre ya no tiene dibujo y la salida arrancaba de su sitio crudo, no del icono). Y los
    // que se van (se desvanecen) quedan donde y como se veían: su dibujo y su escala de ahora, no su sitio crudo.
    // 23/12: el icono del grupo contigo eres tú: de ahí salen y ahí van.
    const enMi = fuente.retratoPropio(CLAVE_YO, ahora)
    salidasRef.current.cambiar(
      elementosOtrosRef.current,
      elementos.map((el) => (el === contigo && enMi ? { ...el, lat: enMi.lat, lon: enMi.lon } : { ...el, ...aUnLadoRef.current(el.aparte) })),
      (c) => (c === contigoAntes && enMi ? enMi : (aUnLadoRef.current(basesOtrosRef.current.find((b) => b.clave === c)?.aparte) ?? fuente.dibujo(c, ahora))),
      ahora,
      fuente.reducido
    )
    for (const b of basesOtrosRef.current) {
      const d = vivas.has(b.clave) ? null : (aUnLadoRef.current(b.aparte) ?? fuente.dibujo(b.clave, ahora))
      if (d) Object.assign(b, { lat: d.lat, lon: d.lon, escala: fuente.escala(b.clave) })
    }
    fuente.podar(vivas)
    salidasRef.current.podar(vivas)
    elementosOtrosRef.current = elementos
    // 21/12 (banco: al abrir el grupo, 7 retratos con foto subidos de golpe = el atlas de iconos rehecho 14 veces en pleno zoom): los de quien va
    // en un grupo se registran ya, con el mapa quieto, y al abrirse están.
    for (const el of elementos) {
      if (el.tipo !== 'grupo') continue
      for (const j of el.jugadores) {
        const foto = getPlayerAvatarUrl(j)
        if (!urlDeFotoValida(foto)) continue
        const colorCrudo = getPlayerColor(j)
        prepararImagenRef.current(idDeRetratoConFoto(foto as string, aspectoDe(j).mx, colorCrudo && /^#[0-9a-f]{6}$/i.test(colorCrudo) ? colorCrudo.toLowerCase() : '#3b82f6')) // no-tema: el color de equipo por defecto
      }
    }
    // 24/11: las líneas finas del racimo de la vista 2D ya no tienen racimo que unir.
    pintarFuente(FUENTE_OTROS_LINEAS, COLECCION_VACIA)
    basesOtrosRef.current = elementos.map((el, idx) => {
      const grupo = el.tipo === 'grupo'
      const j = el.jugadores[0]
      const colorCrudo = grupo ? null : getPlayerColor(j)
      const color = grupo ? null : colorCrudo && /^#[0-9a-f]{6}$/i.test(colorCrudo) ? colorCrudo.toLowerCase() : '#3b82f6'
      return {
        clave: el.clave,
        lat: el.lat,
        lon: el.lon,
        aparte: el.aparte,
        color,
        // Todos se ven como muñeco, también quien no tiene conexión (en su última posición conocida): antes
        // se les quitaba el aspecto y sólo salía su retrato, que es lo que el organizador veía con una compañera parada.
        aspecto: grupo ? null : aspectoDe(j),
        mx: grupo ? null : aspectoDe(j).mx,
        foto: grupo ? null : urlDeFotoValida(getPlayerAvatarUrl(j)) ? getPlayerAvatarUrl(j) : null,
        props: {
          idx,
          icono: grupo ? `otros-grupo-${el.jugadores.length}` : idDeRetrato(aspectoDe(j).mx, color ?? '#3b82f6'),
          grupo,
          ...(grupo && el.enNodo && !el.contigo && !el.aparte ? { alPie: true } : {}),
          // 21/12: el grupo contigo no se pinta aparte (va en tu retrato) ni se toca aquí
          ...(el === grupoContigoRef.current ? { oculto: true } : {}),
          // Tú siempre encima (otra capa); entre ellos, los conectados encima.
          orden: (grupo ? 3 : 0) + ordenDePresencia(el.presencia),
          // 15/11: sin conexión se ve algo apagado (también su cuerpo 3D, por `tenue`). 14/12 (iPhone: «el suyo, a mi lado, se ve
          // degradado y queda feo»): quien sólo lleva un rato sin señal («visto hace poco», un móvil en el bolsillo) ya no: igual que el tuyo.
          opacidad: el === grupoContigoRef.current ? 0 : el.presencia === 'offline' ? 0.7 : 1,
        },
      }
    })
    fundidoOtrosRef.current.cambiar(basesOtrosRef.current, ahora, fuente.reducido, (clave) => !enTresDRef.current.has(clave))
    // Lo que acaban de hacer los demás (5.59): su gesto en su muñeco y su mensaje en un bocadillo, una vez cada uno.
    for (const el of elementos) {
      for (const j of el.jugadores) {
        const r = j.reaccion
        if (!r || reaccionesVistasRef.current.has(r.id)) continue
        reaccionesVistasRef.current.add(r.id)
        if (r.edad_s > 40) continue
        if (r.gesto && el.tipo !== 'grupo') avataresRef.current?.gesto(el.clave, r.gesto)
        const texto = r.mensaje ? textoDeMensaje(r.mensaje, getLocale()) : null
        if (texto) bocadillos()?.mostrar(el.clave, el.tipo === 'grupo' ? `${j.display_name}: ${texto}` : texto)
      }
    }
    for (const clave of quienesAvanzan(
      nivelesDeOtrosRef.current,
      (otherPlayers || []).map((j) => ({ clave: claveDeJugador(j), nivel: j.level }))
    )) {
      porFestejarRef.current.set(clave, performance.now())
    }
    festejarOtros()
    dibujarMovil()
    arrancarBucle()
  }, [otherPlayers, zoomActual, playerPosition, missionStages?.length, festejarOtros, dibujarMovil, arrancarBucle, bocadillos, tresD, pintarFuente, giroDeLaVista, monedas, versionEstilo])

  /**
   * 24/10 (personajes «Con peso»): al ENTRAR en el radio del nodo tu muñeco saluda, una sola vez por nodo (salir y
   * volver a entrar no lo repite, y el festejo de completarlo ya no usa el saludo). En mapa mudo no: su radio llega
   * difuminado y el saludo diría que estás dentro del de verdad.
   */
  const saludadosRef = useRef(new Set<string>())
  useEffect(() => {
    if (!playerPosition || currentStage?.lat == null || currentStage?.lon == null) return
    if (String(currentStage.kind || '') === 'mapa_mudo') return
    const radio = typeof currentStage.radius === 'number' && currentStage.radius > 0 ? currentStage.radius : 30
    const dentro = metrosEntre(playerPosition, { lat: currentStage.lat, lon: currentStage.lon }) <= radio
    if (saludoDeLlegada(saludadosRef.current, String(currentStage.id ?? currentLevel), dentro)) {
      avataresRef.current?.festejar(CLAVE_YO, GESTO_DE_LLEGADA)
      // 01/01: y el nodo contesta con una onda de su color, una vez (antes, al llegar, sólo cambiaba el botón).
      const nodo = sitioDelActualRef.current
      const mapa = mapaRef.current
      if (mapa && nodo && !mapaCubierto()) ondaDeLlegada(mapa, nodo, nodo.color, radio / metrosPorPixel(mapa.getZoom(), nodo.lat))
    }
  }, [playerPosition, currentStage, currentLevel])

  /**
   * La celebración al completar un nodo (ver avatares/celebracion.ts).
   *
   * Pasa EXACTAMENTE de un nivel al siguiente con el mapa pintado: onda,
   * brillo, chispas e insignia sobre el nodo hecho (1 s) y, después, la cámara
   * vuela a enseñarte el siguiente nodo (1,3 s). Mapa mudo: nunca se vuela a un
   * nodo de posición secreta, y si el nodo hecho era de mapa mudo el festejo se
   * hace sobre TI, no sobre unas coordenadas que podrían no ser las reales.
   * Con «reducir movimiento» sólo hay un destello quieto y sin vuelo. Tocar el
   * mapa la corta en seco; si hay algo tapando el mapa, espera a que lo destapen.
   */
  const empezarCelebracion = useCallback(() => {
    const pendiente = pendienteCelebrarRef.current
    const mapa = mapaRef.current
    if (!pendiente || !mapa) return
    if (performance.now() - pendiente.desde > CADUCA_ESPERANDO_MS) {
      pendienteCelebrarRef.current = null
      return
    }
    if (mapaCubierto()) return
    pendienteCelebrarRef.current = null
    const { plan } = pendiente
    const hecho = (Array.isArray(missionStages) ? missionStages : [])[plan.nodoHecho]
    const secreto = String((hecho as { kind?: string } | undefined)?.kind || '').toLowerCase() === 'mapa_mudo'
    const donde =
      !secreto && typeof hecho?.lat === 'number' && typeof hecho?.lon === 'number'
        ? { lat: hecho.lat as number, lon: hecho.lon as number }
        : miPosicionRef.current
    if (!donde) return
    celebracionEnRef.current = donde
    celebracionRef.current.iniciar(plan, performance.now())
    // Tu avatar 3D (si está a la vista) también lo festeja, con un gesto alegre.
    avataresRef.current?.festejar(CLAVE_YO)
    // El nodo se sella con un golpe; ese sello ES la insignia (con «reducir movimiento» no hay sello y queda ella).
    const sellado = sellarNodo(mapa, donde)
    // 31/10: la onda, el brillo y las chispas, como pulso dorado en DOM (ver efectosDelMapa.ts): por la fuente no se veían.
    const pulso = pulsoDorado(mapa, donde)
    // La moneda del nodo hecho va dorada un momento (pop) y vuelve a su estado de siempre con UN cambio de icono (sin rAF).
    // Ahorro y «reducir movimiento»: sólo el cambio de icono, más corto; el destello DOM sólo con movimiento y sin ahorro.
    const ahorro = typeof document !== 'undefined' && document.documentElement.classList.contains('saga-ahorro')
    if (!ahorro) destelloDeMoneda(mapa, donde, mapa.getPitch() >= 20 ? 60 : 0)
    oroRef.current = plan.nodoHecho
    pintarNodosRef.current?.()
    window.clearTimeout(oroTimerRef.current)
    oroTimerRef.current = window.setTimeout(
      () => {
        oroRef.current = -1
        if (mapaRef.current) pintarNodosRef.current?.()
      },
      plan.reducido || ahorro ? 1000 : ORO_MONEDA_MS
    )
    retenerSeguimientoRef.current = plan.conVuelo ? performance.now() + 1000 + DURACION_VUELO_MS + 1500 : 0
    // Fin de ruta: tras el festejo, la cámara se aleja para enseñarla entera.
    const nodos = Array.isArray(missionStages) ? missionStages : []
    if (plan.nodoHecho + 1 >= nodos.length) {
      retenerSeguimientoRef.current = performance.now() + DURACION_FESTEJO_MS + VER_RUTA_MS + 1500
      window.clearTimeout(verRutaRef.current)
      verRutaRef.current = window.setTimeout(() => verRutaEntera(mapa, nodos), DURACION_FESTEJO_MS)
    }

    const volar = () => {
      const siguiente = (Array.isArray(missionStages) ? missionStages : [])[nivelRef.current]
      if (
        !siguiente ||
        typeof siguiente.lat !== 'number' ||
        typeof siguiente.lon !== 'number' ||
        String((siguiente as { kind?: string }).kind || '').toLowerCase() === 'mapa_mudo'
      ) {
        return
      }
      const puntos: [number, number][] = [[siguiente.lon, siguiente.lat]]
      if (miPosicionRef.current) puntos.push([miPosicionRef.current.lon, miPosicionRef.current.lat])
      // 06/12: con la perspectiva de la vista (antes `fitBounds`, que en 3D encuadra como en plano).
      encuadrarPuntos(mapa, puntos, {
        maxZoom: 17.5,
        duracion: DURACION_VUELO_MS,
        margen: { top: 150, bottom: 240, left: 60, right: 60 },
      })
    }

    const limpiar = () => pintarFuente(FUENTE_CELEBRACION, COLECCION_VACIA)
    let ultimo = 0
    const paso = (t: number) => {
      const c = celebracionRef.current
      const ahora = performance.now()
      const { fase, cambio } = c.avanzar(ahora)
      if (fase === 'inactiva') {
        limpiar()
        return
      }
      if (mapaCubierto()) {
        // Algo tapó el mapa a medias: nadie la ve, se da por terminada.
        c.cancelar()
        limpiar()
        return
      }
      if (cambio && fase === 'vuelo') volar()
      if (t - ultimo >= 50) {
        ultimo = t
        if (fase === 'festejo') {
          const x = c.progresoFestejo(ahora)
          const centro = celebracionEnRef.current as Punto
          const features: GeoJSON.Feature[] = []
          const punto = (props: Record<string, unknown>, lat = centro.lat, lon = centro.lon): GeoJSON.Feature => ({
            type: 'Feature',
            properties: props,
            geometry: { type: 'Point', coordinates: [lon, lat] },
          })
          const b = curvaBrillo(x)
          if (!pulso) features.push(punto({ tipo: 'brillo', s: b.escala, o: b.opacidad }))
          const r = curvaRebote(x)
          if (!sellado) features.push(punto({ tipo: 'insignia', s: plan.reducido ? 1 : r.escala, o: r.opacidad }))
          if (!plan.reducido && !pulso) {
            for (const [i, retraso] of [0, 0.22].entries()) {
              const o = curvaOnda(x, retraso)
              features.push(punto({ tipo: 'onda', s: o.escala, o: o.opacidad, i }))
            }
            // Las chispas salen en píxeles de pantalla; aquí, a metros con el zoom de ahora.
            const mpp = metrosPorPixel(mapa.getZoom(), centro.lat)
            const grados = 1 / 111320
            for (const ch of curvaChispas(x)) {
              features.push(
                punto(
                  { tipo: 'chispa', s: ch.escala, o: ch.opacidad },
                  centro.lat - ch.dy * mpp * grados,
                  centro.lon + (ch.dx * mpp * grados) / Math.cos((centro.lat * Math.PI) / 180)
                )
              )
            }
          }
          pintarFuente(FUENTE_CELEBRACION, { type: 'FeatureCollection', features })
        } else {
          limpiar()
        }
      }
      window.requestAnimationFrame(paso)
    }
    window.requestAnimationFrame(paso)
  }, [missionStages, pintarFuente])
  celebrarRef.current = empezarCelebracion
  cortarCelebracionRef.current = () => {
    window.clearTimeout(verRutaRef.current)
    if (!celebracionRef.current.cancelar()) return
    retenerSeguimientoRef.current = 0
    pintarFuente(FUENTE_CELEBRACION, COLECCION_VACIA)
    mapaRef.current?.stop()
  }

  useEffect(() => {
    if (!mapaListo) return
    const previo = nivelPrevioRef.current
    nivelPrevioRef.current = currentLevel
    const siguiente = (Array.isArray(missionStages) ? missionStages : [])[currentLevel]
    const plan = decidirCelebracion({
      previo,
      actual: currentLevel,
      totalNodos: missionStages?.length || 0,
      reducido: prefiereMenosMovimiento(typeof window !== 'undefined' ? window.matchMedia?.bind(window) : undefined),
      siguienteEsMapaMudo: String((siguiente as { kind?: string } | undefined)?.kind || '').toLowerCase() === 'mapa_mudo',
      mapaListo,
    })
    if (!plan) return
    pendienteCelebrarRef.current = { plan, desde: performance.now() }
    empezarCelebracion()
    // Sólo al cambiar de nivel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLevel, mapaListo])

  // 2D / 3D: modelos en 3D, chinchetas planas en 2D.
  useEffect(() => {
    aplicarModoRef.current?.()
    // En retrato cada uno se ve con su foto (2D y 3D lejos); en 3D cerca, con su personaje: los iconos se eligen al dibujar.
    movilRef.current?.dibujar()
  }, [tresD])

  // Las fotos de perfil, ya (de la caché del móvil): así el mapa 2D no sale primero con las caras de los personajes.
  useEffect(() => {
    precargarFotos([miFotoRef.current, ...basesOtrosRef.current.map((b) => b.foto)])
  }, [otherPlayers, selfProfile?.avatar_ref, selfProfile?.avatar_url])

  /**
   * La guía de ti al nodo que toca, POR EL CAMINO.
   *
   * Recta era mentira: cruzaba el monte por donde no se puede andar. Ahora
   * se busca el punto del trazado del nodo más cercano a ti y la guía es
   * un tramito recto hasta ese punto más el trazado que queda desde ahí
   * hasta el nodo. Y de paso se sabe a cuántos metros del camino estás:
   * si son más de 500, "fuera del trazado".
   */
  useEffect(() => {
    // Mapa mudo: sin línea guía hacia el nodo mientras esté oculto -llevaría
    // recto justo al centro del círculo difuso, que es exactamente la pista
    // que este juego no quiere dar-. Vuelve sola en cuanto kind pasa a
    // 'checkpoint' (nodo completado).
    const esMapaMudo = String(currentStage?.kind || '') === 'mapa_mudo'
    if (!playerPosition || currentStage?.lat == null || currentStage?.lon == null || esMapaMudo) {
      pintarFuente(FUENTE_GUIA, COLECCION_VACIA)
      setFueraDeTrazado(null)
      return
    }
    const nodo = { lat: currentStage.lat as number, lon: currentStage.lon as number }
    const track = cerrarTramo(leerTrackDelNodo(currentStage), null, currentStage)
    const camino = track.length > 1 ? track : [nodo]

    let mejor = 0
    let mejorMetros = Infinity
    camino.forEach((punto, indice) => {
      const metros = metrosEntre(playerPosition, punto)
      if (metros < mejorMetros) {
        mejorMetros = metros
        mejor = indice
      }
    })

    /**
     * Lejos del trazado: por carreteras y caminos hasta el punto más
     * cercano de la ruta, si el panel preparó la red de caminos. La ruta
     * se recalcula sólo cuando te has movido más de quince metros o ha
     * cambiado el destino: A* sobre decenas de miles de nodos cada aviso
     * del GPS gastaría batería para nada.
     */
    let porCaminos: [number, number][] = []
    /**
     * Fuera del trazado y sin ruta por caminos todavía (la red cargando, o
     * el worker calculando), el tramo de ti al camino NO se pinta: recto
     * era mentira y se recolocaba a la vista. La guía empieza en el
     * trazado y el tramo aparece cuando llega, por carreteras si estás
     * lejos y por pistas si estás cerca (ver `factorPorLejania`).
     */
    let esperandoCaminos = false
    const objetivo = camino[mejor]
    const claveObjetivo = `${objetivo.lat.toFixed(5)},${objetivo.lon.toFixed(5)}`
    if (mejorMetros > GUIA_POR_CAMINOS_DESDE_M) {
      if (!guiaLeidaRef.current) {
        guiaLeidaRef.current = true
        rutaCaminosRef.current = rutaCaminosRef.current ?? leerGuiaGuardada()
      }
      const previa = rutaCaminosRef.current
      const mismaMeta = previa !== null && previa.hastaClave === claveObjetivo
      const desdePrevia = previa !== null && mismaMeta ? metrosEntre(previa.desde, playerPosition) : Infinity
      if (previa && desdePrevia < 15) {
        // 5/11: desde tu punto, no desde donde se pidió (ver `guiaDesdeAqui`).
        porCaminos = guiaDesdeAqui(previa.coords, playerPosition)
      } else {
        // Mientras se calcula la buena, la de antes si sale de cerca (hasta
        // 150 m; p. ej. la guardada de la última vez en casa): aparece al
        // instante y se cambia en cuanto llega la nueva.
        if (previa && desdePrevia < 150 && previa.coords.length > 0) porCaminos = guiaDesdeAqui(previa.coords, playerPosition)
        else esperandoCaminos = true
        const red = redRef.current
        const pedida = pedidaRef.current
        const yaPedida =
          pedida !== null && pedida.hastaClave === claveObjetivo && metrosEntre(pedida.desde, playerPosition) < 15
        if (red && redLista && !yaPedida) {
          const peticion = { desde: { lat: playerPosition.lat, lon: playerPosition.lon }, hastaClave: claveObjetivo }
          pedidaRef.current = peticion
          void red.ruta(peticion.desde, objetivo, mejorMetros).then((coords) => {
            // 5/11: sólo se tira si cambió el destino. Andando deprisa cada paso de 15 m pedía otra y tiraba la que
            // llegaba: la guía se quedaba con una de hacía 100 m. La que llega tarde se corta en tu punto al pintarla.
            if (pedidaRef.current?.hastaClave !== peticion.hastaClave) return
            rutaCaminosRef.current = {
              desde: peticion.desde,
              hastaClave: claveObjetivo,
              coords: coords ?? [],
              alCaminoM: red.alCaminoM(),
            }
            if (coords && coords.length > 0) guardarGuia(rutaCaminosRef.current)
            setRutaVersion((v) => v + 1)
          })
        }
      }
    }

    const yo: [number, number] = [playerPosition.lon, playerPosition.lat]
    const coordenadas: [number, number][] = [
      ...(esperandoCaminos ? [] : [yo]),
      ...porCaminos,
      ...camino.slice(mejor).map((punto) => [punto.lon, punto.lat] as [number, number]),
    ]
    // 5/11: si la ruta por caminos empieza lejos de ti (zona sin caminos en la red), ese primer tramo va aparte.
    // Sólo si de verdad no hay camino cerca (la ruta sale del cruce más cercano, que en una pista larga puede
    // estar lejos aunque vayas por ella).
    const alCamino = rutaCaminosRef.current?.alCaminoM
    const sinCamino =
      !esperandoCaminos &&
      porCaminos.length > 0 &&
      (alCamino === null || (alCamino ?? 0) > SIN_CAMINO_DESDE_M) &&
      metrosEntre(playerPosition, { lat: porCaminos[0][1], lon: porCaminos[0][0] }) > SIN_CAMINO_DESDE_M
    setSinCaminoConocido(sinCamino)
    pintarFuente(FUENTE_GUIA, {
      type: 'FeatureCollection',
      features: sinCamino
        ? [
            { type: 'Feature', properties: { tipo: 'sin_camino' }, geometry: { type: 'LineString', coordinates: [yo, porCaminos[0]] } },
            { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coordenadas.slice(1) } },
          ]
        : [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coordenadas } }],
    })

    // Con histéresis: se enciende a 500 m y se apaga por debajo de 400,
    // para que en el borde no parpadee a cada aviso del GPS.
    // 22/11: descontado el error declarado: una lectura de antena (1-2 km de error) decía «fuera del trazado» a quien
    // iba por él. Se enciende sólo si ni con el error a favor llegas al camino.
    const alTrazadoSeguroM = mejorMetros - Math.max(0, gpsAccuracyRef.current ?? 0)
    setFueraDeTrazado((antes) => {
      if (antes === null) return alTrazadoSeguroM > FUERA_DE_TRAZADO_M ? Math.round(mejorMetros) : null
      return alTrazadoSeguroM > DE_VUELTA_AL_TRAZADO_M ? Math.round(mejorMetros) : null
    })
  }, [playerPosition?.lat, playerPosition?.lon, currentStage, pintarFuente, redLista, rutaVersion])

  /**
   * Los tres encuadres, siempre con el norte arriba.
   *
   * "Ver la ruta" y "volver a mí" giran el mapa al norte además de
   * encuadrar: es lo que hace de este botón también el de la brújula, y
   * por eso no hace falta otro. La aguja de la barra dice si el mapa está
   * girado; un toque aquí lo endereza.
   */
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa || !focusRequest) return
    if (ultimoEncuadreRef.current === focusRequest.token) return
    /**
     * "Centrar en mí" sin posición todavía: se pulsa, el navegador pide el
     * permiso de ubicación, el jugador acepta… y la posición llega DESPUÉS
     * de que este efecto haya corrido. Consumir el token aquí era perderlo:
     * el mapa no se centraba nunca. Se deja pendiente y se vuelve a pasar
     * por aquí cuando la posición aparece.
     */
    if (focusRequest.target === 'player' && !playerPosition) return
    ultimoEncuadreRef.current = focusRequest.token
    calentadoRef.current?.cancelar(true)

    if (focusRequest.target === 'route') {
      const nodos = (Array.isArray(missionStages) ? missionStages : []).filter(
        (nodo) => typeof nodo.lat === 'number' && typeof nodo.lon === 'number'
      )
      if (nodos.length === 0) return
      // 27/11: con la vista que haya (3D inclinado o 2D plano), la ruta entera en el hueco libre de la pantalla.
      const puntos: [number, number][] = nodos.map((nodo) => [nodo.lon as number, nodo.lat as number])
      if (playerPosition) puntos.push([playerPosition.lon, playerPosition.lat])
      // 16/12: «ver el mapa completo» con duración y curva según lo que recorre (antes 800 ms fijos para 20 m o para 30 km).
      encuadrarPuntos(mapa, puntos, { maxZoom: 16, duracion: duracionDeCamara(800), auto: true })
      return
    }
    const destino =
      focusRequest.target === 'player' && playerPosition
        ? { lat: playerPosition.lat, lon: playerPosition.lon }
        : currentStage?.lat != null && currentStage?.lon != null
          ? { lat: currentStage.lat as number, lon: currentStage.lon as number }
          : null
    if (!destino) return
    // 5.59: la PRIMERA vez que se centra en ti (llega el GPS, casi siempre justo al aceptar los permisos y
    // levantarse la pantalla de carga) va de golpe, sin animación: se veía el mapa deslizarse y tu muñeco
    // subir al entrar. Después, cuando lo pides tú, con su animación de siempre.
    const deGolpe = mapaCubierto() || (focusRequest.target === 'player' && !primerEncuadreEnTiRef.current)
    if (focusRequest.target === 'player') primerEncuadreEnTiRef.current = true
    // 24/10: en arco (variante «Vuelo»); de golpe con «reducir movimiento». Ver movimientoDeCamara.ts.
    if (focusRequest.target === 'player') {
      // 16/12: la diana vuelve a tu zoom de antes de soltar el mapa o de ver la ruta, con duración según lo que recorre (`centrarEnTi`).
      centrarEnTi(mapa, [destino.lon, destino.lat], { zoomPrevio: vistaSiguiendoRef.current?.zoom, deGolpe })
    } else volarA(mapa, [destino.lon, destino.lat], deGolpe)
    // `missionStages`/posición se leen en el momento del encuadre; no hay
    // que reencuadrar cuando cambian.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.token, focusRequest?.target, playerPosition?.lat, playerPosition?.lon])

  // 13/12: el zoom mínimo sale de la ruta (ver zoomMinimoParaRuta): se puede alejar hasta verla entera con margen, y no más.
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa || !mapaListo) return
    const puntos = (Array.isArray(missionStages) ? missionStages : [])
      .filter((n) => typeof n.lat === 'number' && typeof n.lon === 'number')
      .map((n) => [n.lon as number, n.lat as number] as [number, number])
    const lienzo = mapa.getCanvas()
    mapa.setMinZoom(zoomMinimoParaRuta(puntos, lienzo.clientWidth, lienzo.clientHeight))
  }, [mapaListo, missionStages])

  // 6/11: si cambia el tema (la clase del body), el trazado, la guía y el radio se repintan UNA vez con los colores
  // nuevos. Nada en bucle: si los colores no cambian (el body cambia de clase por otras cosas), no se toca el mapa.
  useEffect(() => {
    const alCambiarElTema = () => {
      const mapa = mapaRef.current
      if (!refrescarColoresDelMapa() || !mapa) return
      const pintar = (capa: string, propiedad: string, valor: unknown) => {
        if (mapa.getLayer(capa)) mapa.setPaintProperty(capa, propiedad as never, valor as never)
      }
      pintar(CAPA_RUTA, 'line-color', colorDeLaRuta())
      pintar(CAPA_RUTA_BORDE, 'line-color', COLOR_RUTA_CONTORNO)
      pintar(CAPA_GUIA, 'line-color', COLOR_GUIA)
      pintar(CAPA_GUIA_SIN_CAMINO, 'line-color', COLOR_GUIA)
      pintar(CAPA_RADIO_RELLENO, 'fill-color', COLOR_RADIO)
      pintar(CAPA_RADIO_BORDE, 'line-color', COLOR_RADIO_BORDE)
      // Las chinchetas van horneadas en imágenes: se quitan y `styleimagemissing` las vuelve a dibujar con el color nuevo.
      for (const id of mapa.listImages()) if (/^nodo-\d+-(hecho|actual|pendiente)$/.test(String(id))) mapa.removeImage(id)
    }
    const vigia = new MutationObserver(alCambiarElTema)
    vigia.observe(document.body, { attributes: true, attributeFilter: ['class'] })
    return () => vigia.disconnect()
  }, [])

  // Radio del nodo actual.
  //
  // Mapa mudo: mientras el kind del nodo en juego siga siendo 'mapa_mudo'
  // (el servidor no lo cambia a 'checkpoint' hasta completarlo), lat/lon/
  // radius YA vienen difuminados desde el servidor -no hay nada que
  // difuminar aquí-, y este es el único sitio del mapa donde se pinta esa
  // zona: un círculo relleno y de borde suave, sin pin encima (ver el
  // filtro `mapaMudo` de CAPA_NODO_ENTRADA/CAPA_NODOS_SUELO más abajo).
  useEffect(() => {
    const mapa = mapaRef.current
    const esMapaMudo = String(currentStage?.kind || '') === 'mapa_mudo'

    const aplicarVisibilidad = (): boolean => {
      if (!mapa || !mapa.getLayer(CAPA_RADIO_RELLENO) || !mapa.getLayer(CAPA_RADIO_BORDE)) return false
      mapa.setLayoutProperty(CAPA_RADIO_RELLENO, 'visibility', esMapaMudo ? 'visible' : 'none')
      mapa.setLayoutProperty(CAPA_RADIO_BORDE, 'visibility', esMapaMudo ? 'visible' : 'none')
      if (esMapaMudo) {
        // Borde suave y difuso a propósito: nada que se lea como "aquí
        // exactamente", solo "por esta zona".
        mapa.setPaintProperty(CAPA_RADIO_BORDE, 'line-color', COLOR_RADIO_BORDE)
        mapa.setPaintProperty(CAPA_RADIO_BORDE, 'line-opacity', 0.5)
        mapa.setPaintProperty(CAPA_RADIO_BORDE, 'line-width', 2)
      }
      return true
    }
    // Si el estilo aún no ha montado las capas (los datos llegan antes),
    // el círculo del mapa mudo se quedaba oculto para siempre: se reintenta
    // en cada `styledata` hasta que se pueda aplicar.
    let reintento: (() => void) | null = null
    if (mapa && !aplicarVisibilidad()) {
      reintento = () => {
        if (aplicarVisibilidad() && reintento) mapa.off('styledata', reintento)
      }
      mapa.on('styledata', reintento)
    }
    const limpiarReintento = () => {
      if (mapa && reintento) mapa.off('styledata', reintento)
    }

    if (currentStage?.lat == null || currentStage?.lon == null) {
      pintarFuente(FUENTE_RADIO, COLECCION_VACIA)
      return limpiarReintento
    }

    const radio = typeof currentStage.radius === 'number' && currentStage.radius > 0
      ? currentStage.radius
      : 30

    pintarFuente(
      FUENTE_RADIO,
      circuloGeoJSON({ lat: currentStage.lat, lon: currentStage.lon }, radio)
    )
    return limpiarReintento
  }, [currentStage?.lat, currentStage?.lon, currentStage?.radius, currentStage?.kind, pintarFuente])

  /**
   * Los nodos van como marcadores del DOM, NO como capa de círculos.
   *
   * Con el relieve activado, una capa de círculos queda ENTERRADA bajo la
   * malla del terreno: el mapa se veía bien y los nodos no aparecían por
   * ningún lado -reportado en el móvil, y costó encontrarlo porque no da
   * ningún error: se dibujan, pero por debajo del monte-.
   *
   * Un marcador del DOM va por encima del lienzo siempre, lo tape lo que
   * lo tape, y además permite ponerle el número dentro, como en el motor
   * de Leaflet. Son diez, no diez mil: el coste de tenerlos en el DOM es
   * irrelevante aquí.
   */
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa) return

    marcadoresNodosRef.current.forEach((marcador) => marcador.remove())
    marcadoresNodosRef.current = []

    const nodos = (Array.isArray(missionStages) ? missionStages : []).filter(
      (nodo) => typeof nodo.lat === 'number' && typeof nodo.lon === 'number'
    )

    const estado = (indice: number) =>
      indice < currentLevel ? 'hecho' : indice === currentLevel ? 'actual' : 'pendiente'

    // 7/11: los apilados ya no se esconden (26/10 y 6/11 sólo se pintaba uno de cada sitio): se abren en arco
    // compacto alrededor de su punto (repartoDeNodos.ts). El de mapa mudo queda fuera: ni se mueve ni aparta a nadie.
    const estadoMoneda = (indice: number) => (indice === currentLevel + 1 ? 'siguiente' : estado(indice))

    capaNodosRef.current?.setNodos(
      nodos.map((nodo, indice) => ({
        id: String((nodo as { id?: unknown }).id ?? indice),
        lat: nodo.lat as number,
        lon: nodo.lon as number,
        numero: indice + 1,
        tipo: tipoDelNodo(nodo),
        estado: estado(indice),
      }))
    )

    // 25/11: ¿este nodo cae dentro del halo del nodo en juego (su radio dibujado a z16 más su peana)?
    const actual = nodos[currentLevel]
    const radioActual = actual && typeof actual.radius === 'number' && actual.radius > 0 ? actual.radius : 30
    const alcanceHalo = actual && typeof actual.lat === 'number' ? radioDelHaloM(16, radioActual, actual.lat) + RADIO_PEANA_PX * factorDeTamanoDeNodo(16) * metrosPorPixel(16, actual.lat) : 0
    const dentroDelHaloDelActual = (nodo: (typeof nodos)[number]) =>
      Boolean(actual && typeof nodo.lat === 'number' && typeof nodo.lon === 'number' && typeof actual.lat === 'number' && typeof actual.lon === 'number') &&
      distanciaEnMetros({ lat: nodo.lat as number, lon: nodo.lon as number }, { lat: actual.lat as number, lon: actual.lon as number }) <= alcanceHalo
    // 30/11 (organizador): un juego de grupo es el nodo de siempre (cubo en 3D, estación en 2D) con la marca de multijugador.
    const grupoDe = (nodo: (typeof nodos)[number]) => ((nodo as { juego_de_grupo?: string }).juego_de_grupo ? '-grupo' : '')
    const base = nodos.map((nodo, indice) => ({
      clave: String(indice),
      lat: nodo.lat as number,
      lon: nodo.lon as number,
      mudo: esMudo(nodo),
      actual: indice === currentLevel,
      pila: `${estado(indice)}.${tipoDelNodo(nodo)}`,
      // 29/11: su radio de entrada real (m) y su tipo, para pintarlo en 2D (radiosDeEntrada.ts).
      radio: typeof nodo.radius === 'number' && nodo.radius > 0 ? nodo.radius : 30,
      tipo: tipoDelNodo(nodo),
      // El diámetro de su moneda 2D respecto a la del siguiente (radios de `dibujarMoneda`: 21, 18 y 15,5).
      moneda: indice === currentLevel ? 21 / 18 : indice === currentLevel + 1 ? 1 : 15.5 / 18,
      // 24/11: su moneda 2D en pantalla (px a tamaño 1, con canto y chapa) y, la del nodo en juego, el mínimo del toque (36 px, ver `click`).
      monedaPx: radioDeMonedaPx(estadoMoneda(indice)),
      toquePx: indice === currentLevel ? 36 : 0,
      // 25/11: el halo del nodo en juego (su punto real y su radio de entrada): quien está dentro se dibuja dentro.
      entrada:
        indice === currentLevel && !esMudo(nodo)
          ? { lat: nodo.lat as number, lon: nodo.lon as number, m: typeof nodo.radius === 'number' && nodo.radius > 0 ? nodo.radius : 30 }
          : undefined,
      props: {
        // Número, estado y tipo van en el nombre: la imagen se hornea al vuelo con los tres (ver `styleimagemissing`).
        // En 2D, la moneda (dibujarMoneda); con el mapa inclinado, el nodo 3D de siempre.
        icono: `moneda-${indice + 1}-${estadoMoneda(indice)}-${tipoDelNodo(nodo)}${grupoDe(nodo)}`,
        icono3d: `nodo3d-${indice + 1}-${estado(indice)}-${tipoDelNodo(nodo)}${grupoDe(nodo)}`,
        icono3dm: `nodo3dm-${indice + 1}-${estado(indice)}-${tipoDelNodo(nodo)}`,
        iconoSuelo: `suelo-${estado(indice)}-${tipoDelNodo(nodo)}`,
        iconoEntrada: `entrada-${tipoDelNodo(nodo)}`,
        // Mapa mudo: nunca moneda, poste ni aro de entrada -ver los filtros de las capas-, solo el círculo difuso.
        mapaMudo: esMudo(nodo),
        entradaK:
          (typeof nodo.radius === 'number' && nodo.radius > 0 ? nodo.radius : 30) /
          (METROS_POR_PX_Z0 * Math.cos(((nodo.lat as number) * Math.PI) / 180) * RADIO_ENTRADA_PX),
        estado: estado(indice),
        // 25/11: otro nodo dentro del halo del nodo en juego (a la distancia de juego, z16): se atenúa.
        cerca: indice !== currentLevel && dentroDelHaloDelActual(nodo),
        orden: indice === currentLevel ? 1000 : indice,
      },
      // Las imágenes de la moneda dorada (celebración): sólo cambia el icono, el estado de la ruta y los filtros no.
      oroIconos: {
        icono: `moneda-${indice + 1}-oro-${tipoDelNodo(nodo)}${grupoDe(nodo)}`,
        icono3d: `nodo3d-${indice + 1}-oro-${tipoDelNodo(nodo)}${grupoDe(nodo)}`,
        icono3dm: `nodo3dm-${indice + 1}-oro-${tipoDelNodo(nodo)}`,
      },
      silueta: {
        icono: `nodo-${indice + 1}-${estado(indice)}-${tipoDelNodo(nodo)}`,
        icono3d: `nodo3d-${indice + 1}-${estado(indice)}-${tipoDelNodo(nodo)}${grupoDe(nodo)}`,
        icono3dm: `nodo3dm-${indice + 1}-${estado(indice)}-${tipoDelNodo(nodo)}`,
      },
    }))
    const iconoDeGrupo = (miembros: readonly string[]): string => {
      // Arriba el que importa: el nodo en juego, luego los pendientes por orden y al final los hechos.
      const peso = (k: string) => (base[Number(k)].actual ? -1 : base[Number(k)].pila.startsWith('hecho.') ? 1000 + Number(k) : Number(k))
      const pila = [...miembros].sort((a, b) => peso(a) - peso(b)).slice(0, 3).reverse().map((k) => base[Number(k)].pila)
      return `nodos-grupo-${etiquetaDeGrupo(miembros.map(Number))}-${pila.join('_')}`
    }
    const pintarNodosYa = () => {
      const vivo = mapaRef.current
      const hayCercanos = base.some((n) => n.props.cerca)
      if (hayCercanos !== hayCercanosRef.current) {
        hayCercanosRef.current = hayCercanos
        aplicarModoRef.current?.()
      }
      const planos = monedasRef.current
      const repartibles = base.filter((n) => !n.mudo).map((n) => ({ ...n, tamano: planos ? n.moneda : 1, inmovil: n.actual }))
      // 16/11: sin inclinación ni rumbo: el reparto depende sólo del zoom y de la geografía. 23/11: de cerca, SIEMPRE al
      // zoom del reparto (el nodo y el disco de suelo donde nadie se queda no se mueven al hacer zoom): una sola definición.
      const zoomVivo = vivo?.getZoom() ?? 16
      const zoomN = zoomDeReparto(zoomVivo)
      const zoomSitios = zoomDeRepartoDeNodos(zoomVivo)
      const lejos = (lejosRef.current = estaLejos(zoomVivo))
      // 28/11 (organizador: «¿por qué no se pueden ver todos?»): viendo la ruta entera (lejos pero desde z13) cada nodo con su
      // moneda, repartidos con el tope de siempre y apartados de tu retrato (que no se mueve). Sólo se agrupa más lejos.
      const agrupar = lejos && agruparNodosA(zoomVivo)
      gruposDeNodosActivosRef.current = agruparNodosA(zoomVivo)
      // 16/11: a vista de región los nodos que se taparían forman un clúster con su número (en el centroide real).
      const clusters = agrupar ? agruparNodosLejos(repartibles, zoomN) : []
      const yo = lejos && !clusters.length ? sitioPulsoRef.current : null
      const fijos = yo ? [{ clave: 'yo', lat: yo.lat, lon: yo.lon, tamano: (50 * tamanoJugador(zoomVivo) + 8) / tamanoDeNodoPx(zoomSitios).ancho }] : []
      const sitios = repartirNodos(repartibles, zoomSitios, 0, 0, clusters.length > 0, fijos)
      nodosApartadosRef.current = lejos && repartibles.some((n) => { const s = sitios.get(n.clave); return s !== undefined && (s.lat !== n.lat || s.lon !== n.lon) })
      const enCluster = new Set(clusters.flatMap((c) => c.miembros))
      gruposDeNodosRef.current = new Map(
        clusters.map((c) => [c.clave, { puntos: c.miembros.map((k) => { const n = base.find((b) => b.clave === k) as (typeof base)[number]; return [n.lon, n.lat] as [number, number] }) }])
      )
      const sitioDe = (n: (typeof base)[number]) => sitios.get(n.clave) ?? { lat: n.lat, lon: n.lon }
      pintarFuente(FUENTE_NODOS_ICONOS, {
        type: 'FeatureCollection',
        features: [
          ...clusters.map((c) => {
            const p0 = (base.find((b) => b.clave === c.miembros[0]) as (typeof base)[number]).props
            const icono = iconoDeGrupo(c.miembros)
            return { type: 'Feature' as const, properties: { ...p0, icono, icono3d: icono, icono3dm: icono, grupoId: c.clave, estado: 'pendiente', orden: 900 }, geometry: { type: 'Point' as const, coordinates: [c.lon, c.lat] } }
          }),
          ...base.filter((n) => !enCluster.has(n.clave)).map((n) => {
            const sitio = sitioDe(n)
            const props = n.clave === String(oroRef.current) ? { ...n.props, ...n.oroIconos } : n.props
            return { type: 'Feature' as const, properties: props, geometry: { type: 'Point' as const, coordinates: [sitio.lon, sitio.lat] } }
          }),
          // El aro de entrada, en el punto REAL del nodo en juego.
          ...base
            .filter((n) => n.actual && !n.mudo)
            .map((n) => ({ type: 'Feature' as const, properties: { ...n.props, entrada: true }, geometry: { type: 'Point' as const, coordinates: [n.lon, n.lat] } })),
        ],
      })
      for (const n of base) {
        const pr = n.props as Record<string, unknown>
        precargarImagenesRef.current([pr.icono, pr.icono3d, pr.icono3dm])
      }
      // El cuerpo 3D y los retratos se apartan del nodo en su sitio repartido (avA, 24/10; 7/11); los de mapa mudo no
      // están: delatarían dónde están. Y su silueta tapa al cuerpo que esté detrás (ocultarTrasNodos.ts).
      // 21/11: los jugadores se apartan de los nodos donde quedan al zoom FIJO del reparto, no al de ahora: si no, cada
      // cuarto de zoom que recoloca los nodos movería también a los jugadores (ver ZOOM_DEL_REPARTO).
      const sitiosDelReparto = lejos ? repartirNodos(repartibles, ZOOM_DEL_REPARTO, 0, 0, false) : sitios
      // 30/12: y dónde se ve cada uno AHORA (el icono de su grupo o su sitio repartido): ahí va el contador de su gente.
      const iconoDe = new Map(clusters.flatMap((c) => c.miembros.map((k) => [k, { lat: c.lat, lon: c.lon }] as const)))
      postesRef.current = repartibles.map((n) => ({ ...(sitiosDelReparto.get(n.clave) ?? { lat: n.lat, lon: n.lon }), ...(lejos ? { dibujo: iconoDe.get(n.clave) ?? sitioDe(n) } : {}), monedaPx: nodosConFotoRef.current.has(n.clave) ? Math.max(n.monedaPx, ALCANCE_DE_PRENDIDA_PX) : n.monedaPx, toquePx: n.toquePx, entrada: n.entrada }))
      siluetasDeNodos.splice(0, siluetasDeNodos.length, ...repartibles.map((n) => ({ clave: n.clave, ...sitioDe(n), props: n.silueta })))
      sitiosDeNodosRef.current = new Map(repartibles.map((n) => [n.clave, sitioDe(n)]))
      repintarFotosRef.current()
      // 29/11 (el organizador eligió la A): en 2D, el radio de entrada real de cada nodo y el hilo de las fichas apartadas.
      // 10/12 (el organizador: «el halo no se ajusta a su radio y a zoom máximo sale ampliado»): en 3D, el mismo polígono en metros
      // (sólo el del nodo en juego). El aro de imagen (CAPA_NODO_ENTRADA) se estiraba como bitmap y quedaba borroso de cerca: ya no se enseña.
      if (vivo) {
        const plano = Boolean(planos)
        pintarRadiosDeEntrada(
          vivo,
          (plano ? repartibles : repartibles.filter((n) => n.actual)).map((n) => ({ lat: n.lat, lon: n.lon, radio: n.radio, estado: estado(Number(n.clave)), siguiente: Number(n.clave) === currentLevel + 1, tipo: n.tipo, sitio: sitioDe(n) })),
          true
        )
        if (vivo.getLayer(CAPA_NODO_ENTRADA)) vivo.setLayoutProperty(CAPA_NODO_ENTRADA, 'visibility', 'none')
      }
      const actual = repartibles.find((n) => n.actual)
      sitioDelActualRef.current = actual ? { ...sitioDe(actual), color: COLOR_TIPO[actual.tipo] } : null
      // 30/11: el aro de entrada del nodo en juego latía en el DOM (mapa/pulsoDelNodo.ts), en 3D.
      // 10/12: ya no (`null`): era un disco plano de píxeles sin perspectiva, que de cerca (radio de cientos de px) salía como un halo
      // ampliado y no coincidía con el suelo al inclinar. El aro es ahora el polígono en metros de arriba.
      if (vivo) pulsoNodoRef.current?.poner(vivo, null)
    }
    // QUÉ nodos se pintan a este zoom: nada (de cerca) o los grupos de números de lejos (sus miembros). Si cambia, se cambia con fundido (`cambiarConFundido`).
    firmaDeGruposRef.current = () => {
      const z = mapaRef.current?.getZoom() ?? 16
      if (!agruparNodosA(z)) return ''
      const miembros = agruparNodosLejos(
        base.filter((n) => !n.mudo).map((n) => ({ clave: n.clave, lat: n.lat, lon: n.lon })),
        zoomDeReparto(z)
      ).map((c) => c.miembros)
      return miembros.length ? JSON.stringify(miembros) : ''
    }
    let aplicandoElCambio = false
    pintarNodosRef.current = () => {
      // 16/12 (el dueño: «los números de nodo se dividen y luego los nodos aparecen de golpe»): venga de donde venga el repintado (zoom, cuarto de nivel, jugadores), si
      // cambia QUÉ nodos hay (grupos que se parten o se juntan, el grupo se abre en postes) lo de antes se desvanece y lo nuevo sale después; lo demás (2D/3D, estado) se pinta ya.
      const firma = firmaDeGruposRef.current()
      if (!aplicandoElCambio && firmaDeGruposVistaRef.current !== null && firma !== firmaDeGruposVistaRef.current) {
        entradaNodosRef.current?.cambiarConFundido(() => {
          aplicandoElCambio = true
          try {
            pintarNodosRef.current()
          } finally {
            aplicandoElCambio = false
          }
        })
        return
      }
      firmaDeGruposVistaRef.current = firma
      pintarNodosYa()
    }
    firmaDeGruposVistaRef.current = null
    pintarNodosRef.current()
    // 21/12 (iPhone: «el 2 carga mal»): los iconos de todos los grupos que pueden salir al desampliar, listos antes de hacer falta.
    {
      const sueltos = base.filter((n) => !n.mudo)
      const iconos = new Set<string>()
      for (let z = 6; z < ZOOM_MINIMO_SIN_GRUPOS; z += 0.25) for (const c of agruparNodosLejos(sueltos, z)) iconos.add(iconoDeGrupo(c.miembros))
      precargarImagenesRef.current([...iconos])
    }
    nodosParaHornearRef.current = nodos.map((nodo, indice) => ({
      clave: `${indice + 1}-${estado(indice)}-${tipoDelNodo(nodo)}`,
      lon: nodo.lon as number,
      lat: nodo.lat as number,
    }))
    // Y las del paso de después, pasada la celebración (lo ya hecho sale de la caché).
    window.clearTimeout(esperaDeAdelantarRef.current)
    esperaDeAdelantarRef.current = window.setTimeout(() => adelantarSiguientesRef.current(), 8000)

    /**
     * El volumen de cada nodo: un poste corto que sale del suelo.
     *
     * Radio pequeño y altura en METROS, no en píxeles: así la perspectiva
     * lo trata como lo que dice ser -algo plantado en el terreno- y crece,
     * se inclina y se tapa solo, sin una línea de código que lo simule.
     */
    /**
     * Bajo cada chincheta, un disco de metro y medio de alto pegado al
     * terreno: es geometría del mapa, así que se inclina, se tapa y se
     * escala con el relieve. Da la lectura de "clavada AHÍ" sin levantar
     * un poste que tape el icono. El del nodo en juego es más ancho.
     */
    pintarFuente(FUENTE_NODOS_VOLUMEN, {
      type: 'FeatureCollection',
      // Mapa mudo: sin disco de suelo bajo el nodo mientras está oculto -es
      // justo el bulto que delataría "aquí, exacto" bajo el círculo difuso-.
      features: nodos
        .map((nodo, indice) => ({ nodo, indice }))
        .filter(({ nodo }) => String((nodo as { kind?: string }).kind || '').toLowerCase() !== 'mapa_mudo')
        .map(({ nodo, indice }) => ({
          type: 'Feature' as const,
          properties: {
            color:
              indice < currentLevel
                ? COLOR_NODO_HECHO
                : indice === currentLevel
                  ? COLOR_NODO_ACTUAL
                  : COLOR_NODO_PENDIENTE,
            base: 0,
            altura: 1.5,
          },
          geometry: circuloGeoJSON(
            { lat: nodo.lat as number, lon: nodo.lon as number },
            indice === currentLevel ? 7 : 4.5,
            24
          ).features[0].geometry,
        })),
    })

    /**
     * Abrir sobre el NODO ACTUAL, no sobre la ruta entera.
     *
     * Encuadrar los diez nodos de golpe sonaba bien y quedó fatal: a zoom
     * 13 la ruta entra en pantalla pero los alfileres, que tienen tamaño
     * fijo en píxeles, se amontonan en una fila de chinchetas sobre un
     * mapa de media Galicia. No informa de nada y parece roto.
     *
     * Lo que hace falta al abrir es "dónde tengo que ir ahora", así que se
     * abre encima del nodo en juego. Solo la primera vez y solo sin GPS:
     * en cuanto hay posición, manda ella.
     */
    /**
     * Y sólo si nadie dio un centro inicial. La pantalla del jugador ya
     * abre el mapa sobre el nodo o el GPS; saltar otra vez al llegar los
     * datos era un tirón visible -el mapa se movía y las teselas se
     * borraban justo después de cargar-.
     */
    if (!encuadreInicialRef.current && !initialCenter && !playerPosition && currentStage?.lat != null) {
      encuadreInicialRef.current = true
      mapa.jumpTo({ center: [currentStage.lon as number, currentStage.lat as number], zoom: 17 })
    }

    // `playerPosition` solo decide si procede encuadrar al entrar; no debe
    // rehacer los marcadores en cada paso que das.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionStages, currentLevel, currentStage?.lat, currentStage?.lon, pintarFuente])

  useEffect(() => {
    const ahora = monedasSegunInclinacion(mapaRef.current?.getPitch() ?? 0, tresD, monedasRef.current, PITCH_3D)
    if (ahora === monedasRef.current) return
    monedasRef.current = ahora
    cruceNodosRef.current = entradaNodosRef.current?.arrancar(true) ?? false
    aplicarModoRef.current?.()
    pintarNodosRef.current()
    setMonedas(ahora)
  }, [tresD])

  /**
   * Trazado REAL, el que guarda administración en cada nodo
   * (`route_track`): sigue caminos de verdad.
   *
   * Aquí hubo una línea recta de nodo a nodo y se quitó porque mentía
   * -cruzaba el monte por donde no se puede andar-. Esto no: es el
   * mismo trazado que dibuja el motor de Leaflet, leído del mismo sitio.
   *
   * Cada tramo es el trazado que LLEGA a su nodo, así que hereda el estado
   * de ese nodo: andado, en juego o pendiente. El tramo en juego se parte en
   * tu posición: lo andado (`andado`, verde) y lo que queda (`actual`, azul,
   * con flechas y pulso). Va aparte del efecto de los nodos para que andar
   * no rehaga marcadores ni imágenes: sólo cambia cuando avanzas ~8 m.
   */
  useEffect(() => {
    const nodos = (Array.isArray(missionStages) ? missionStages : []).filter(
      (nodo) => typeof nodo.lat === 'number' && typeof nodo.lon === 'number'
    )
    const estado = (indice: number) =>
      indice < currentLevel ? 'hecho' : indice === currentLevel ? 'actual' : 'pendiente'
    const tramos = nodos
      .map((nodo, indice) => ({
        track: cerrarTramo(leerTrackDelNodo(nodo), indice > 0 ? nodos[indice - 1] : null, nodo),
        estado: estado(indice),
      }))
      .filter((tramo) => tramo.track.length > 1)
    tramoActualRef.current = tramos.find((tramo) => tramo.estado === 'actual')?.track ?? []

    const hechos = progresoRuta.clave === String(currentLevel) ? progresoRuta.m : 0
    const linea = (estadoTramo: string, track: Punto[]) => ({
      type: 'Feature' as const,
      properties: { estado: estadoTramo },
      geometry: { type: 'LineString' as const, coordinates: track.map((punto) => [punto.lon, punto.lat]) },
    })
    const features = tramos.flatMap((tramo) => {
      if (tramo.estado !== 'actual' || hechos <= 0) return [linea(tramo.estado, tramo.track)]
      const { andado, resto } = cortarTrazado(tramo.track, hechos)
      return [
        ...(andado.length > 1 ? [linea('andado', andado)] : []),
        ...(resto.length > 1 ? [linea('actual', resto)] : []),
      ]
    })
    pintarFuente(FUENTE_RUTA, features.length > 0 ? { type: 'FeatureCollection', features } : COLECCION_VACIA)
  }, [missionStages, currentLevel, progresoRuta, pintarFuente])

  /** Fotos de campo: puntos en una fuente del mapa; la imagen se pide al dibujar. */
  useEffect(() => {
    const fotos = (Array.isArray(fieldProofs) ? fieldProofs : []).filter(
      (foto) => typeof foto.lat === 'number' && typeof foto.lon === 'number'
    )
    fotosRef.current = fotos
    abrirFotosRef.current = onOpenFieldProofs

    const tabla = new Map<string, string>()
    fotos.forEach((foto) => {
      tabla.set(`foto-${foto.id}`, foto.thumbnail_url || foto.image_url)
    })
    fotosPorIconoRef.current = tabla

    // Un poste por sitio (`fotosPorPoste`): las de cerca de un nodo, con él; las demás, juntas si se hicieron cerca.
    // El de mapa mudo no se queda con ninguna: su montón diría dónde está.
    const nodos = (Array.isArray(missionStages) ? missionStages : [])
      .filter((nodo) => typeof nodo.lat === 'number' && typeof nodo.lon === 'number')
      .map((nodo) => (esMudo(nodo) ? { lat: NaN, lon: NaN } : { lat: nodo.lat as number, lon: nodo.lon as number }))
    const grupos = fotosPorPoste(fotos, nodos)
    gruposFotosRef.current = grupos.map((grupo) => grupo.fotos)
    // 07/12: los sitios a menos de ~100 m que de lejos se pisan: un marcador «×N» por debajo de ZOOM_FOTOS_SUELTAS (la capa
    // lo quita al cruzarlo, sin repintar) y sus pilas se esconden hasta entonces. Datos fijos: nada se recalcula al zoom.
    const juntos = agruparSitiosDeFotos(
      grupos.map((grupo) => ({ lat: grupo.lat, lon: grupo.lon, fotos: grupo.fotos.length })),
      ZOOM_FOTOS_SUELTAS - 0.01
    )
    const agrupados = new Set(juntos.flatMap((junto) => junto.sitios))
    const marcadoresDeGrupo = juntos.map((junto) => ({
      type: 'Feature' as const,
      properties: {
        tipo: 'grupo',
        icono: `grupofoto-${grupos[junto.sitios[0]].fotos[0].id}-${junto.fotos}`,
        id: grupos[junto.sitios[0]].fotos[0].id,
      },
      geometry: { type: 'Point' as const, coordinates: [junto.lon, junto.lat] },
    }))

    const coleccion: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [...marcadoresDeGrupo, ...grupos.flatMap((grupo, indiceGrupo): GeoJSON.Feature[] => {
        const agrupada = agrupados.has(indiceGrupo)
        if (grupo.nodo >= 0) {
          // Las de un nodo: un solo montón con la primera y cuántas hay.
          return [
            {
              type: 'Feature' as const,
              properties: {
                tipo: 'pila',
                icono: iconoDePrendida(String(grupo.fotos[0].id), grupo.fotos.length),
                cuantas: grupo.fotos.length,
                nodo: String(grupo.nodo),
                orden: 0,
                id: grupo.fotos[0].id,
                grupo: indiceGrupo,
                agrupada,
              },
              // En su nodo: la capa la prende de su moneda (`PRENDIDA_BAJO_EL_CENTRO_PX`, asientoDeSimbolos.ts).
              geometry: { type: 'Point' as const, coordinates: [grupo.lon, grupo.lat] },
            },
          ]
        }
        const portada = grupo.fotos[0]
        return [
          {
            type: 'Feature' as const,
            properties: {
              tipo: 'foto',
              icono: grupo.fotos.length > 1 ? iconoDePila(String(portada.id), grupo.fotos.length) : iconoDeFoto(String(portada.id)),
              id: portada.id,
              grupo: indiceGrupo,
              agrupada,
              orden: 0,
            },
            geometry: { type: 'Point' as const, coordinates: [grupo.lon, grupo.lat] },
          },
        ]
      })],
    }
    coleccionFotosRef.current = coleccion
    // 15/12: y cada sitio con sus fotos para la vista 3D (el índice de grupo es el del visor: `gruposFotosRef`).
    gruposCartelesRef.current = sitiosDeCarteles(
      grupos.map((grupo) => ({ ...grupo, fotos: grupo.fotos.map((foto) => ({ id: foto.id, url: foto.thumbnail_url || foto.image_url })) }))
    )
    alzarMiniaturas()
    repintarFotosRef.current = () => {
      // Las de un nodo, donde se dibuja él (apartado de otro, si hizo falta).
      for (const f of coleccion.features) {
        const sitio = f.properties?.tipo === 'pila' ? sitiosDeNodosRef.current.get(String(f.properties.nodo)) : undefined
        if (sitio && f.geometry.type === 'Point') f.geometry.coordinates = [sitio.lon, sitio.lat]
      }
      pintarFuente(FUENTE_FOTOS, conCarteles(coleccion, conCartelesRef.current && fotos2DFueraRef.current))
    }
    const conFoto = grupos.filter((grupo) => grupo.nodo >= 0).map((grupo) => String(grupo.nodo))
    const cambian = conFoto.length !== nodosConFotoRef.current.size || conFoto.some((clave) => !nodosConFotoRef.current.has(clave))
    nodosConFotoRef.current = new Set(conFoto)
    if (cambian) pintarNodosRef.current()
    repintarFotosRef.current()
    capaNodosRef.current?.repintar()
  }, [fieldProofs, onOpenFieldProofs, pintarFuente, missionStages, alzarMiniaturas])


  // 2D / 3D. Inclinar la cámara es gratis aquí -es la misma escena, otra
  // matriz- y no pide ni un dato más, así que funciona igual sin cobertura.
  // 24/10: 700 ms con curva suave y medio punto de zoom; al montar, sin tocar el zoom. Ver movimientoDeCamara.ts.
  const tresDAntesRef = useRef(tresD)
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa) return
    const cambio = tresDAntesRef.current !== tresD
    tresDAntesRef.current = tresD
    // Cambiado con el gesto: se termina de inclinar (o de aplanar) sin tocar el zoom.
    if (tresDPorGestoRef.current) {
      tresDPorGestoRef.current = false
      inclinar(mapa, tresD ? PITCH_3D : 0, 0)
      return
    }
    inclinar(mapa, tresD ? PITCH_3D : 0, cambio ? (tresD ? ZOOM_AL_INCLINAR : -ZOOM_AL_INCLINAR) : 0)
  }, [tresD])

  // 27/11: siguiéndote, pellizcar o la rueda acercan sobre el centro (sobre ti), no sobre los dedos.
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa) return
    const alrededor = followPlayer ? { around: 'center' as const } : undefined
    mapa.touchZoomRotate.enable(alrededor)
    mapa.scrollZoom.enable(alrededor)
  }, [followPlayer])

  // El código de la ficha, ya en memoria antes de que nadie toque a nadie (y sin cobertura, desde la caché).
  useEffect(() => {
    const reloj = window.setTimeout(() => void cargarFicha().catch(() => undefined), 6000)
    return () => window.clearTimeout(reloj)
  }, [])

  // La ficha abierta, con los datos de AHORA (posición, conexión, nodos) o los últimos que llegaron.
  const fichaActual = fichaDe ? (otherPlayers || []).find((j) => claveDeJugador(j) === fichaDe) : undefined
  if (fichaActual) fichaUltimaRef.current = fichaActual
  const fichaJugador = fichaDe ? (fichaActual ?? fichaUltimaRef.current) : null
  /** «Ir a él»: deja de seguirte y centra el mapa en él (sin cambiar la inclinación ni el giro). */
  const irAJugador = (j: TeamProfileLiveStatus) => {
    const mapa = mapaRef.current
    if (!mapa || typeof j.lat !== 'number' || typeof j.lon !== 'number') return
    onUserMapMoveRef.current?.()
    const p = fuenteRef.current.dibujo(claveDeJugador(j), performance.now()) ?? { lat: j.lat, lon: j.lon }
    mapa.easeTo({ center: [p.lon, p.lat], zoom: Math.max(mapa.getZoom(), 17.5), duration: duracionDeCamara(800) })
  }

  // Los textos de esta pantalla en el idioma de ahora (antes el aviso sin WebGL mezclaba castellano y gallego).
  const textosMapa = textosDePantallasDe(getLocale()).mapa

  return (
    <section className={['map-surface', className].filter(Boolean).join(' ')}>
      <div
        ref={contenedorRef}
        aria-label={textosMapa.aria}
        style={{ position: 'absolute', inset: 0 }}
      />
      {sinWebGL ? (
        <div
          role="alert"
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            top: '28%',
            margin: '0 auto',
            maxWidth: 360,
            padding: '14px 16px',
            borderRadius: 16,
            background: 'rgba(var(--theme-ink), .88)',
            color: '#ffffff',
            border: '1px solid rgba(255,255,255,.35)',
            font: '700 14px/1.35 system-ui, sans-serif',
            textAlign: 'center',
            zIndex: 5,
          }}
        >
          <div style={{ fontWeight: 900, marginBottom: 6 }}>{textosMapa.sinWebGLTitulo}</div>
          <div>{textosMapa.sinWebGL}</div>
          <div style={{ marginTop: 6, opacity: 0.85, fontSize: 13 }}>{textosMapa.sigueJugando}</div>
          {debugSimulation && onDebugSetPosition && currentStage?.lat != null && currentStage?.lon != null ? (
            <button
              type="button"
              onClick={() =>
                onDebugSetPosition({ lat: currentStage.lat as number, lon: currentStage.lon as number })
              }
              style={{
                marginTop: 10,
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,.5)',
                background: 'rgba(255,255,255,.14)',
                color: '#ffffff',
                font: '800 13px system-ui, sans-serif',
                cursor: 'pointer',
              }}
            >
              {textosMapa.colocarmeEnNodo}
            </button>
          ) : null}
        </div>
      ) : null}
      {!sinWebGL ? <AvisoPersonajes comp={obtenerAvatares} /> : null}
      {usuarioYo ? (
        // «¡Desbloqueado!» cuando se gana algo del vestuario, con el mapa libre.
        <AvisoDeDesbloqueo
          usuario={usuarioYo}
          nivel={currentLevel}
          alVerTienda={() => window.dispatchEvent(new CustomEvent(EVENTO_ELEGIR_PERSONAJE))}
        />
      ) : null}
      {fichaJugador ? (
        <Suspense fallback={null}>
          <FichaDeJugador
            key={fichaDe ?? ''}
            jugador={fichaJugador}
            esperaMs={encuadrandoRef.current ? ENCUADRE_MS : undefined}
            totalNodos={missionStages?.length || 0}
            sinCobertura={typeof navigator !== 'undefined' && navigator.onLine === false}
            alCerrar={() => setFichaDe(null)}
            alIrA={() => {
              setFichaDe(null)
              irAJugador(fichaJugador)
            }}
            alSaludar={() => {
              setFichaDe(null)
              // 5.59: antes saludaba tu muñeco con la cámara puesta en el otro y no veías nada. Ahora la cámara
              // vuelve a ti, saludas con «¡Hola!» encima y el otro lo ve en su mapa.
              const mapa = mapaRef.current
              const yo = yoRef.current.posicion(performance.now())
              if (mapa && yo) mapa.easeTo({ center: [yo.lon, yo.lat], duration: duracionDeCamara(700) })
              window.setTimeout(() => {
                window.dispatchEvent(new CustomEvent(EVENTO_GESTO, { detail: GESTO_SALUDAR }))
                window.dispatchEvent(new CustomEvent(EVENTO_MENSAJE, { detail: 'hola' }))
              }, 450)
              if (usuarioYo)
                void enviarReaccion({ user: usuarioYo, gesto: GESTO_SALUDAR, mensaje: 'hola' }).catch(() => undefined)
            }}
          />
        </Suspense>
      ) : null}
      {fueraDeTrazado !== null ? (
        /**
         * Aviso de fuera del trazado. Pequeño, en el centro, sin tapar la
         * barra de arriba ni la de abajo. Dice cuánto, porque no es lo
         * mismo 520 m que 3 km.
         */
        <div
          role="status"
          style={{
            // Centrado por márgenes, no por transform: el contenedor del
            // mapa lleva sus propias transformaciones y el `translateX`
            // se veía descentrado en el móvil.
            position: 'absolute',
            left: 0,
            right: 0,
            // 5.59: encima de la fila de botones redondos; en el 38 % caía justo sobre la cabeza de tu muñeco.
            bottom: '23%',
            width: 'fit-content',
            margin: '0 auto',
            padding: '8px 14px',
            borderRadius: 999,
            background: 'rgba(var(--theme-ink), .78)',
            color: '#ffffff',
            border: '1px solid rgba(255,255,255,.35)',
            font: '800 13px system-ui, sans-serif',
            letterSpacing: '.02em',
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            zIndex: 5,
          }}
        >
          {textosMapa.fueraDelTrazado}{' '}
          {fueraDeTrazado >= 1000
            ? `${(fueraDeTrazado / 1000).toFixed(1).replace('.', ',')} km`
            : `${fueraDeTrazado} m`}
          {sinCaminoConocido ? textosMapa.sinCaminoConocido : ''}
        </div>
      ) : null}

    </section>
  )
}

export default MapSurfaceGL
