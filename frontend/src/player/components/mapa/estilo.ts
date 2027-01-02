/**
 * El estilo base del mapa, declarado en crudo y NO por URL (sacado tal cual de MapSurfaceGL.tsx). Los conmutadores de
 * diagnóstico se aplican encima en MapSurfaceGL (`estiloDelMapa`).
 */
import type * as maplibregl from 'maplibre-gl'
import { CENTRO_HALO_3D_PX, DESPLAZAMIENTO_ANCLA_PX } from '../bolaRenderizada'
import { sufijoDelRelieve, urlDeEdificios, ZOOM_MAXIMO_INCLINADO, ZOOM_MAXIMO_SATELITE } from '../../offline/mapTileCache'
import { redPidePocosDatos } from '../../../admin/lib/pocosDatos'
import { PLANTILLA_CERCA } from './teselasDeCerca'
import { DESPLAZAMIENTO_PIES_PX } from '../../avatares/retratoDeMapa'
import { OPACIDAD_BASE_DEL_ARO } from './pulsoDelNodo'
import { ZOOM_FOTOS_SUELTAS } from './agruparFotos'
import { FUENTE_TESELAS, CAPA_TESELAS, FUENTE_TESELAS_CERCA, CAPA_TESELAS_CERCA, CAPA_FONDO, COLOR_FONDO_SIN_TESELA, FUENTE_RELIEVE, CAPA_SOMBRAS, FUENTE_RADIO, CAPA_RADIO_RELLENO, CAPA_RADIO_BORDE, FUENTE_RUTA, CAPA_RUTA, CAPA_RUTA_BORDE, FUENTE_NODOS_VOLUMEN, FUENTE_RELIEVE_SOMBRAS, FUENTE_EDIFICIOS, CAPA_EDIFICIOS, EDIFICIOS_EN_EL_MAPA, SIN_TRANSICION, FUENTE_NODOS_ICONOS, FUENTE_FOTOS, CAPA_RUTA_PULSO, FUENTE_JUGADOR, CAPA_JUGADOR, CAPA_AURA, CAPA_TU_SITIO_REAL, CAPA_SUELO_JUGADOR, CAPA_SUELO_OTROS, CAPA_RUTA_FLECHAS, ICONO_FLECHA_RUTA, CAPA_RUTA_FLECHAS_LEJOS, ICONO_FLECHA_LEJOS, CAPA_GUIA_FLECHAS, CAPA_GUIA_SIN_CAMINO, FUENTE_CELEBRACION, CAPA_CELEB_ONDA, CAPA_CELEB_BRILLO, CAPA_CELEB_CHISPAS, CAPA_CELEB_INSIGNIA, ICONO_CELEB_ONDA, ICONO_CELEB_BRILLO, ICONO_CELEB_CHISPA, ICONO_CELEB_INSIGNIA, FUENTE_OTROS, FUENTE_OTROS_LINEAS, CAPA_OTROS_LINEAS, CAPA_OTROS, FUENTE_GUIA, CAPA_GUIA, CAPA_GUIA_BORDE, CAPA_FOTOS, CAPA_FOTOS_NODO, CAPA_NODOS_ICONOS, CAPA_NODOS_HALO, CAPA_NODOS_MONEDA, CAPA_NODOS_MONEDAS_2D, OPACIDAD_DEL_HALO, ICONO_HALO, ALTURA_SIMBOLOS_M, ALTURA_JUGADORES_M, ALTURA_NODOS_M, CAPA_NODOS_SUELO, CAPA_NODO_ENTRADA, RADIO_ENTRADA_PX, TAMANO_NODOS, TAMANO_FOTOS, TAMANO_PRENDIDA, TAMANO_JUGADOR, TAMANO_CELEBRACION, TAMANO_CHISPAS, OPACIDAD_SIN_TRES_D, VISTO_SIN_CUERPO, CAPA_FOTOS_GRUPO, TAMANO_GRUPO, CAPA_NODOS_VOLUMEN, colorDeLaRuta, COLOR_RUTA_CONTORNO, COLOR_GUIA, COLOR_RADIO } from './capas'
import { COLECCION_VACIA } from './guia'
import { prefiereMenosMovimiento } from '../../avatares/celebracion'
import { CAPAS_HILOS, CAPAS_RADIOS_SUELO, FUENTE_HILOS_2D, FUENTE_RADIOS_2D } from './radiosDeEntrada'
import { tamanoDelHalo } from '../jugadoresEnMapa'
import { CENTRO_IMAGEN_PX, DESPLAZAMIENTO_DE_PRENDIDA } from './cartelDeFoto'

/**
 * 23/11: teselado de las fuentes del juego (puntos y trazados) sólo hasta z16 (antes z18, el valor por defecto). Con el
 * mapa inclinado y girando, cada fotograma nuevo sacaba a la vista ~3,5 teselas por segundo y fuente (medido: 28 cargas de
 * cada una en 8 s de giro), y cada tesela con símbolos sube su ATLAS de imágenes con el premultiplicado de alfa en la CPU
 * (el retrato a pixelRatio 3 de 15 jugadores): ~33 % del hilo principal. A z16 la tesela cubre 4 veces más y entran 4 veces
 * menos; el redondeo del teselado queda en ~7 cm (menos de 1 px incluso a z19,5): los puntos no se mueven a la vista.
 */
export const ZOOM_MAXIMO_GEOJSON = 16
/**
 * 29/12: el margen de las teselas de las fuentes que sólo llevan PUNTOS (2 px; de serie, 128). MapLibre no pinta los puntos de fuera de la tesela, pero sí mete sus
 * iconos en la lámina que sube a la gráfica: al ampliar, cada tesela llevaba los nodos de las vecinas. No puede ser 0: un punto justo en el borde se perdería al redondear.
 */
export const MARGEN_DE_PUNTOS_PX = 2

/**
 * 29/11 (poca cobertura: «el mapa aparecía sin cargar, después cargó, pero no se veía bien»): el MISMO satélite, hasta
 * z15, por debajo de todo, y MapLibre lo amplía. A z17 la vista pide unas diez teselas y, con la red lenta, la pantalla
 * quedaba lisa hasta que llegaban; ésta la cubre con una o dos (las primeras que salen: la cola del service worker va de
 * los zooms bajos a los altos), borrosa primero y nítida después, y donde una tesela falla se ve ésta y no un hueco. Es
 * la misma dirección que guarda la pantalla de carga: con el mapa bajado sale al instante. Sólo desde z16 (más lejos la
 * capa de siempre ya es de z15 o menos): no pide nada dos veces.
 */
export const FUENTE_TESELAS_BASE = 'saga-raster-base'
export const CAPA_TESELAS_BASE = 'saga-raster-base-capa'
export const ZOOM_TESELAS_BASE = 15
/**
 * 23/12 (el dueño: «cuando se desamplía mucho y cargan calidades diferentes»): por debajo de z16 no había nada bajo la foto y, al alejar deprisa, lo que
 * aún no había llegado salía como un cuadro oscuro. Una foto lejana (una o dos teselas para toda la pantalla, y van en el paquete sin cobertura) debajo de
 * todo: primero se ve borroso y se afina, nunca un hueco. Se carga desde z17, antes de hacer falta.
 */
const FUENTE_TESELAS_LEJOS = 'saga-raster-lejos'
const CAPA_TESELAS_LEJOS = 'saga-raster-lejos-capa'
const ZOOM_TESELAS_LEJOS = 11
/**
 * 25/12 (iPhone: el mapa a dos tonos con un corte recto): las teselas dobles son del IGN desde el nivel 10 y de Esri, más oscura y saturada, por debajo. Con el
 * mapa inclinado salen las dos a la vez. Los niveles de Esri van en su propia capa, al fondo, con el tono del IGN: las mismas direcciones, nada que volver a bajar.
 * Los valores, ajustados con 27 parejas de teselas de los dos orígenes: el error medio de color baja de 43 a 9 (de 255).
 */
const FUENTE_TESELAS_FONDO = 'saga-raster-fondo'
const CAPA_TESELAS_FONDO = 'saga-raster-fondo-capa'
const ZOOM_MINIMO_IGN = 10
const TONO_DEL_IGN = { 'raster-contrast': -0.1, 'raster-brightness-min': 0.18 }
/** La foto de cerca (otro vuelo) entra con el zoom. */
export const OPACIDAD_DE_CERCA = ['interpolate', ['linear'], ['zoom'], 18.5, 0, 19.3, 1] as unknown as maplibregl.ExpressionSpecification

/**
 * 07/12 (Óscar: «amplío y el terreno no está bien renderizado: se va renderizando»): con `raster-fade-duration: 0` cada
 * tesela nítida que llega sustituía de golpe a la borrosa de menor zoom y el terreno se pintaba «a trozos». Un fundido corto
 * (MapLibre lo hace contra la de menor zoom que sigue debajo) lo vuelve un enfoque suave; es sólo de las capas de teselas, no
 * de los símbolos (`fadeDuration: 0`, que sigue). Con «reducir movimiento», sin fundido. Se lee al montar el estilo: es
 * propiedad del estilo en crudo, sin ningún `setPaintProperty`.
 */
/**
 * 15/12 (la foto es un cartel, cartelDeFoto.ts): la capa de las fotos sin cuerpos a la vista (2D o de lejos): fotos de campo y montones de nodo,
 * MINIATURAS con marco blanco y un piquito cuya punta es su coordenada (el desplazamiento escala con el icono: la punta no se mueve), por
 * encima de los retratos. Con cuerpos, cada foto es un cartel 3D y su miniatura se esconde (`cartel`). 26/12: una por sitio, con cuántas hay. 07/12: las de un sitio que forma parte de un grupo (`agrupada`)
 * no se ven por debajo de ZOOM_FOTOS_SUELTAS.
 */
const CAPA_DE_FOTOS = {
  type: 'symbol' as const,
  source: FUENTE_FOTOS,
  layout: {
    // 15/12: la punta a la altura de los pies (no 3 m por encima) y la tarjeta de pie sobre ella.
    'symbol-height-offset': ALTURA_JUGADORES_M,
    'symbol-height-anchor': 'ground' as const,
    'icon-image': ['get', 'icono'],
    'icon-anchor': 'center' as const,
    'icon-allow-overlap': true,
    'icon-ignore-placement': true,
    'icon-pitch-alignment': 'viewport' as const,
    'icon-rotation-alignment': 'viewport' as const,
    'icon-size': TAMANO_FOTOS,
    // 23/12: `alza` = lo que sube la tarjeta para apoyarse en tu retrato si estás en su sitio (`alzaDeMiniaturaPx`).
    'icon-offset': ['interpolate', ['linear'], ['coalesce', ['get', 'alza'], 0], 0, ['literal', [0, CENTRO_IMAGEN_PX]], 200, ['literal', [0, CENTRO_IMAGEN_PX - 200]]],
    'symbol-sort-key': ['get', 'orden'],
  },
  paint: {
    // 16/12: siempre 100 % opaca: aparece y desaparece por TAMAÑO (`TAMANO_FOTOS`), no por opacidad. La opacidad sólo la baja un momento el fundido del cambio
    // 3D -> 2D (MapSurfaceGL, `fundirFotos2D`), con el cartel 3D saliendo a la vez.
    'icon-opacity': 1,
    'icon-opacity-transition': SIN_TRANSICION,
  },
} as unknown as Omit<maplibregl.SymbolLayerSpecification, 'id'>

// 16/12 (el dueño: «al ampliar el mapa recarga con más calidad, hay que fundirlo»; sigue de golpe en el 6.12.64): 450 ms (antes 300, y 180 antes): la tesela nítida entra de forma gradual sobre la
// borrosa de menor zoom que sigue debajo; y la capa de cerca (Esri) entra por opacidad de z18,5 a z19,3 en vez de aparecer de golpe al cruzar su `minzoom`.
export const FUNDIDO_TESELAS_MS = 450
/** 25/12: lo que baja la píldora de la gente de un nodo (px de su imagen, a escala con ella) para no pisar ni la moneda del grupo de nodos ni la peana. */
const BAJO_EL_NODO_PX = 40
const fundidoDeTeselas = () =>
  prefiereMenosMovimiento(typeof window !== 'undefined' ? window.matchMedia?.bind(window) : undefined) ? 0 : FUNDIDO_TESELAS_MS

export function estiloBase(): maplibregl.StyleSpecification {
  // Con el ahorro de datos del móvil (o 2G), sin el satélite de cerca: sólo lo que baja la pantalla de carga.
  const cerca = !redPidePocosDatos((navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection)
  const teselasDobles = [`${window.location.origin}/map-tiles/2x/{z}/{x}/{y}.png`]
  return {
    version: 8,
      sources: {
        [FUENTE_TESELAS_BASE]: {
          type: 'raster',
          tiles: teselasDobles,
          tileSize: 256,
          maxzoom: ZOOM_TESELAS_BASE,
        },
        [FUENTE_TESELAS_FONDO]: { type: 'raster', tiles: teselasDobles, tileSize: 256, maxzoom: ZOOM_MINIMO_IGN - 1 },
        [FUENTE_TESELAS_LEJOS]: { type: 'raster', tiles: teselasDobles, tileSize: 256, minzoom: ZOOM_MINIMO_IGN, maxzoom: ZOOM_TESELAS_LEJOS },
        /**
         * 28/11: teselas DOBLES (512 px en una tesela de 256: dos píxeles de foto por píxel de pantalla) de la PNOA
         * hasta z18, que lleva el detalle de z19. Un solo vuelo en todos los zooms: inclinado, la banda cercana y la
         * lejana son la misma foto (con la aérea de Esri sólo cerca había una costura de color).
         */
        [FUENTE_TESELAS]: {
          type: 'raster',
          tiles: teselasDobles,
          tileSize: 256,
          minzoom: ZOOM_MINIMO_IGN,
          maxzoom: ZOOM_MAXIMO_INCLINADO,
          attribution: 'Ortofoto PNOA &copy; IGN / Xunta (CC BY 4.0) · Imágenes &copy; Esri',
        },
        // 28/11: y de cerca, con el mapa plano, z19 doble: la ortofoto de Esri de z20 (ver CAPA_TESELAS_CERCA).
        // 30/11: sólo la que baja la pantalla de carga; la de fuera ni se pide (mapa/teselasDeCerca.ts).
        ...(cerca
          ? {
              [FUENTE_TESELAS_CERCA]: {
                type: 'raster' as const,
                tiles: [PLANTILLA_CERCA],
                tileSize: 256,
                minzoom: ZOOM_MAXIMO_SATELITE,
                maxzoom: ZOOM_MAXIMO_SATELITE,
              },
            }
          : {}),
        /**
         * Elevación del terreno. Esto es lo que hace que se vea el
         * DESNIVEL: inclinar la cámara sobre una foto plana no es 3D,
         * es la misma foto vista de lado.
         *
         * `maxzoom: 14`: Terrarium llega a 15, pero z15 sólo aporta detalle
         * que a pie no se aprecia y duplica el relieve del paquete offline
         * (90 KB por tesela). Con 14, al acercarse MapLibre amplía la de
         * z14, y el paquete cabe. Sin tope, pediría teselas que no existen
         * y el relieve desaparecería justo cuando más cerca estás.
         */
        /**
         * El radio y el trazado nacen aquí, vacíos.
         *
         * Declararlos en el estilo -y no añadirlos después- es lo que
         * mata de raíz el fallo que costó tres versiones: al añadirlos
         * al vuelo hay que esperar a que el estilo esté montado, y
         * ninguna de las dos señales de MapLibre sirve a ciegas. El
         * evento `style.load` YA ha ocurrido cuando enganchas el
         * escuchador, porque el estilo va en línea y se monta dentro del
         * constructor; e `isStyleLoaded()` es más estricto que el
         * evento, porque exige además que carguen todas las fuentes.
         * Entre las dos, el código se quedaba en tierra de nadie.
         *
         * Naciendo con el estilo, existen desde el primer fotograma.
         */
        [FUENTE_RADIO]: { type: 'geojson', data: COLECCION_VACIA, maxzoom: ZOOM_MAXIMO_GEOJSON },
        [FUENTE_RUTA]: { type: 'geojson', data: COLECCION_VACIA, maxzoom: ZOOM_MAXIMO_GEOJSON },
        [FUENTE_NODOS_VOLUMEN]: { type: 'geojson', data: COLECCION_VACIA, maxzoom: ZOOM_MAXIMO_GEOJSON },
        [FUENTE_NODOS_ICONOS]: { type: 'geojson', data: COLECCION_VACIA, buffer: MARGEN_DE_PUNTOS_PX, maxzoom: ZOOM_MAXIMO_GEOJSON },
        [FUENTE_FOTOS]: { type: 'geojson', data: COLECCION_VACIA, buffer: MARGEN_DE_PUNTOS_PX, maxzoom: ZOOM_MAXIMO_GEOJSON },
        // `fid` = la clave del jugador: su estado `tresD` (feature-state) enciende y apaga su retrato, su aro y su
        // aura SIN rehacer los datos (eso va por el worker y llegaba fotogramas tarde: el halo sin jugador).
        [FUENTE_JUGADOR]: { type: 'geojson', data: COLECCION_VACIA, promoteId: 'fid', buffer: MARGEN_DE_PUNTOS_PX, maxzoom: ZOOM_MAXIMO_GEOJSON },
        [FUENTE_OTROS]: { type: 'geojson', data: COLECCION_VACIA, promoteId: 'fid', buffer: MARGEN_DE_PUNTOS_PX, maxzoom: ZOOM_MAXIMO_GEOJSON },
        [FUENTE_OTROS_LINEAS]: { type: 'geojson', data: COLECCION_VACIA, maxzoom: ZOOM_MAXIMO_GEOJSON },
        [FUENTE_CELEBRACION]: { type: 'geojson', data: COLECCION_VACIA, buffer: MARGEN_DE_PUNTOS_PX, maxzoom: ZOOM_MAXIMO_GEOJSON },
        [FUENTE_GUIA]: { type: 'geojson', data: COLECCION_VACIA, maxzoom: ZOOM_MAXIMO_GEOJSON },
        // 29/11: el radio de entrada real y los hilos de las estaciones apartadas, en 2D (radiosDeEntrada.ts).
        [FUENTE_RADIOS_2D]: { type: 'geojson', data: COLECCION_VACIA, maxzoom: ZOOM_MAXIMO_GEOJSON },
        [FUENTE_HILOS_2D]: { type: 'geojson', data: COLECCION_VACIA, maxzoom: ZOOM_MAXIMO_GEOJSON },
        [FUENTE_RELIEVE]: {
          type: 'raster-dem',
          attribution:
            'Relieve: MDT05 &copy; IGN (CC BY 4.0) · Terrain Tiles (Mapzen, AWS Open Data)',
          tiles: [`${window.location.origin}/dem-tiles/{z}/{x}/{y}.png${sufijoDelRelieve()}`],
          tileSize: 256,
          /**
           * La FORMA del terreno, otra vez sólo hasta z12, como en 5.51.1. 5.52
           * la subió a z14 (MDT05: taludes, el cauce) y desde entonces el iPhone
           * del organizador ve el mapa borroso de cerca, «otro mapa». En WebKit de
           * escritorio no se reproduce (r20: misma nitidez que 5.51.1, quieto y
           * siguiendo al jugador), así que se vuelve a lo que se veía bien en el
           * iPhone. El detalle del MDT05 sigue en el sombreado (z14, abajo):
           * los taludes se leen, sólo que la malla no los levanta.
           */
          maxzoom: 12,
          // 31/10: el paquete offline no lleva relieve por debajo de z8 (ZOOMS_RELIEVE): al alejarse lo pedía y fallaba.
          minzoom: 8,
          encoding: 'terrarium',
        },
        [FUENTE_RELIEVE_SOMBRAS]: {
          type: 'raster-dem',
          tiles: [`${window.location.origin}/dem-tiles/{z}/{x}/{y}.png${sufijoDelRelieve()}`],
          tileSize: 256,
          // Hasta z14, como la forma: z15 (5.52) sumaba ~100 teselas al paquete y sin cobertura las pedía igual.
          maxzoom: 14,
          minzoom: 8,
          encoding: 'terrarium',
        },
        /**
         * Casas del Catastro (`/api/edificios`, recortadas a la zona de la
         * misión y sin ninguna encima de un nodo). Teselado del worker sólo
         * hasta z16: más allá MapLibre reescala, y una esquina de casa no
         * necesita más precisión que esa (centímetros).
         */
        ...(EDIFICIOS_EN_EL_MAPA
          ? {
              [FUENTE_EDIFICIOS]: {
                type: 'geojson' as const,
                data: `${window.location.origin}${urlDeEdificios()}`,
                maxzoom: 16,
                tolerance: 0.5,
                buffer: 32,
                attribution: 'Edificios &copy; Dirección General del Catastro',
              },
            }
          : {}),
      },
      layers: [
        { id: CAPA_FONDO, type: 'background', paint: { 'background-color': COLOR_FONDO_SIN_TESELA } },
        { id: CAPA_TESELAS_FONDO, type: 'raster', source: FUENTE_TESELAS_FONDO, paint: { 'raster-fade-duration': 0, ...TONO_DEL_IGN } },
        {
          id: CAPA_TESELAS_LEJOS,
          type: 'raster',
          source: FUENTE_TESELAS_LEJOS,
          maxzoom: 17,
          paint: { 'raster-fade-duration': 0, 'raster-saturation': 0.12 },
        },
        {
          id: CAPA_TESELAS_BASE,
          type: 'raster',
          source: FUENTE_TESELAS_BASE,
          minzoom: ZOOM_TESELAS_BASE + 1,
          // 16/12: también la base (z15 ampliada, debajo de la nítida) se funde: cuando llega tarde ya no aparece de golpe bajo la nítida.
          paint: { 'raster-fade-duration': fundidoDeTeselas(), 'raster-saturation': 0.12 },
        },
        // Sin fundido: las teselas salen de la caché al instante, y el
        // fundido de 300 ms era lo que hacía parecer que el mapa cargaba.
        {
          id: CAPA_TESELAS,
          type: 'raster',
          source: FUENTE_TESELAS,
          paint: {
            'raster-fade-duration': fundidoDeTeselas(),
            // La PNOA sale algo más gris que Esri: un punto de color.
            'raster-saturation': 0.12,
          },
        },
        /**
         * 28/11: el satélite de cerca, encima, desde el zoom 18,5 y sólo con el mapa PLANO (MapSurfaceGL la enciende
         * con las monedas y la apaga al inclinar: inclinado, la banda cercana sería otro vuelo). Debajo queda la PNOA
         * de z18, que se ve mientras carga o sin red.
         */
        ...(cerca
          ? [
              {
                id: CAPA_TESELAS_CERCA,
                type: 'raster' as const,
                source: FUENTE_TESELAS_CERCA,
                minzoom: 18.4,
                layout: { visibility: 'none' as const },
                paint: { 'raster-fade-duration': fundidoDeTeselas(), 'raster-opacity': OPACIDAD_DE_CERCA, 'raster-opacity-transition': { duration: FUNDIDO_TESELAS_MS } },
              },
            ]
          : []),
        // Sombreado de laderas: marca el relieve aunque la foto satélite
        // sea plana. Sin esto el monte está ahí pero no se lee.
        {
          id: CAPA_SOMBRAS,
          type: 'hillshade',
          source: FUENTE_RELIEVE_SOMBRAS,
          /**
         * Sombreado fuerte a propósito.
         *
         * A la altura a la que se juega -zoom 17-18, unos cientos de
         * metros de ancho- el desnivel REAL de un valle son unos pocos
         * metros: geométricamente correcto e invisible. El sombreado de
         * laderas es lo que hace legible la forma del terreno a esa
         * escala, más que la propia malla.
         */
        paint: {
          /**
           * Luz de varias direcciones (`multidirectional`) en vez de una sola
           * a 315°: con una única luz, las laderas que miran a ella se
           * aplanan y las opuestas se ennegrecen; con cuatro, TODA ladera
           * tiene forma y las sombras son más suaves. Mismo coste: es un
           * paso de la GPU sobre la misma fuente de elevación.
           */
          'hillshade-method': 'multidirectional',
          // 0,55 (era 0,8 con Terrarium): el MDT05 trae diez veces más ribazos y, a 0,8, todo era sombra.
          // 28/11: más suave al alejarse (era 0,8 en todos): a z13 oscurecía medio mapa y marcaba los escalones
          // del relieve («pixelado y no más claro»). Donde se juega (17+) sigue fuerte.
          'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 12, 0.3, 15, 0.5, 17, 0.8],
          'hillshade-illumination-direction': [315, 45, 270, 0],
          'hillshade-illumination-altitude': [38, 30, 30, 26],
          /**
           * Sombra azulada y luz cálida, como en los mapas de montaña.
           *
           * Con los colores por defecto (gris sobre gris) el sombreado se
           * funde con la foto satélite y el monte se lee plano aunque la
           * malla esté levantada. El contraste de color es lo que hace
           * que una ladera "se vea" desde arriba.
           */
          // Sombras del TERRENO, no del tema: una ladera a la sombra es
          // azul oscura con cualquier piel de la app. (no-tema)
          'hillshade-shadow-color': ['#0d1b33', '#16223a', '#1a2540', '#0f172a'], // no-tema
          'hillshade-highlight-color': ['#fff1cf', '#ffe2a8', '#fdebc4', '#fff6dc'],
          'hillshade-accent-color': '#1e293b', // no-tema
        },
        },
        /**
         * Las casas, en volumen. De cerca el mapa se veía plano: el terreno
         * a esa escala son pocos metros, las casas no. Desde z15, por DEBAJO
         * de todo lo del juego (radio, ruta, nodos, fotos, jugadores van
         * después) y sin casas encima de los nodos (las quita el servidor).
         * Color teja suave y algo translúcidas: tapan el tejado de la foto,
         * y en beis parecían SimCity. Más claras cuanto más altas.
         */
        ...(EDIFICIOS_EN_EL_MAPA
          ? [
              {
                id: CAPA_EDIFICIOS,
                type: 'fill-extrusion' as const,
                source: FUENTE_EDIFICIOS,
                // Desde z14 (antes z15) y apareciendo poco a poco: al alejarse ya no desaparecen de golpe.
                minzoom: 14,
                paint: {
                  'fill-extrusion-color': [
                    'step',
                    ['get', 'h'],
                    '#c39a82',
                    7,
                    '#cdb8a6',
                    13,
                    '#d6d0c8',
                  ], // no-tema
                  'fill-extrusion-height': ['get', 'h'],
                  'fill-extrusion-base': 0,
                  'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 0.9],
                  'fill-extrusion-vertical-gradient': true,
                },
              } as maplibregl.LayerSpecification,
            ]
          : []),
        /**
         * Sin círculo del radio de entrada. El organizador: "cutre". La fuente
         * sigue existiendo por si vuelve a hacer falta; lo que marca el
         * nodo en juego es el brillo en el suelo del propio nodo.
         *
         * EXCEPCIÓN: mapa mudo. Ahí SÍ hace falta un círculo -es la única
         * pista visual que tiene el jugador, a propósito no hay pin-, así
         * que estas dos capas se reutilizan (rellenas y visibles) solo
         * mientras el nodo en juego es de kind 'mapa_mudo' (ver el efecto
         * "Radio del nodo actual" más abajo, que las enciende/apaga).
         */
        {
        id: CAPA_RADIO_RELLENO,
        type: 'fill',
        source: FUENTE_RADIO,
        layout: { visibility: 'none' },
        paint: {
          'fill-color': COLOR_RADIO,
          'fill-opacity': 0.14,
        },
        },
        {
        id: CAPA_RADIO_BORDE,
        type: 'line',
        source: FUENTE_RADIO,
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#ffffff',
          'line-opacity': 0,
          'line-width': 0,
          // Sin trazos: las líneas a trazos tienen historial de no pintarse
          // bien sobre relieve en MapLibre, y aquí lo primero es que se vea.
        },
        },
        ...CAPAS_RADIOS_SUELO,
      {
        id: CAPA_RUTA_BORDE,
        type: 'line',
        source: FUENTE_RUTA,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': COLOR_RUTA_CONTORNO,
          'line-opacity': 0.62,
          // Contorno generoso y con un punto de desenfoque: la traza se lee
          // sobre asfalto claro, arena y monte oscuro por igual.
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 7, 16, 12, 19, 19],
          'line-blur': 0.9,
        },
        },
        {
        /**
         * ESTO es 3D de verdad, y no un dibujo que lo imita.
         *
         * Los alfileres del DOM son calcomanías pegadas a la pantalla: no
         * se inclinan con la cámara, no los tapa una loma y al girar el
         * mapa siguen mirando de frente. Da igual cuánta sombra se les
         * pinte, nunca van a parecer parte del terreno.
         *
         * Un volumen extruido sí es geometría dentro del mapa: se levanta
         * del suelo, se inclina con la vista, lo esconde el monte que
         * tiene delante y crece en perspectiva al acercarse. El alfiler
         * con el número se queda encima, legible, que para leer un número
         * una calcomanía es justo lo que hace falta.
         */
        id: CAPA_NODOS_VOLUMEN,
        type: 'fill-extrusion',
        source: FUENTE_NODOS_VOLUMEN,
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-height': ['get', 'altura'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-opacity': 0.92,
        },
      },
      {
        id: CAPA_RUTA,
        type: 'line',
        source: FUENTE_RUTA,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        /**
         * Grosor por zoom y no fijo.
         *
         * La ruta se dibuja sobre FOTO SATÉLITE: sobre asfalto claro o
         * sobre arena, un hilo blanco translúcido desaparece. De ahí que
         * antes "no se viera el trazado" aunque estuviera pintado.
         *
         * Va acompañada de una línea oscura por debajo (CAPA_RUTA_BORDE)
         * que hace de contorno; es el mismo truco que usan las apps de
         * senderismo para que la traza se lea sobre cualquier fondo.
         */
        paint: {
          /**
           * El color cuenta la partida: verde lo andado, azul el tramo
           * en juego, claro y apagado lo que queda. Cada tramo lleva el
           * estado del nodo al que llega.
           */
          'line-color': colorDeLaRuta(),
          'line-opacity': ['match', ['get', 'estado'], 'pendiente', 0.6, 'andado', 0.8, 'hecho', 0.8, 1],
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 4, 16, 7, 19, 12],
        },
      },
      {
        /**
         * Dirección: chevrones blancos que se repiten a lo largo de lo que
         * queda por andar, apuntando en el sentido de la marcha. Es una
         * línea con `line-pattern`, como el resto del trazado: va pegada al
         * terreno y no la entierra el relieve (un símbolo sobre la línea,
         * sí). Sólo de cerca: de lejos no caben.
         */
        id: CAPA_RUTA_FLECHAS,
        type: 'line',
        source: FUENTE_RUTA,
        minzoom: 16,
        filter: ['match', ['get', 'estado'], ['actual', 'pendiente'], true, false],
        layout: { 'line-cap': 'butt' },
        paint: {
          'line-pattern': ICONO_FLECHA_RUTA,
          'line-width': 12,
          'line-opacity': 0.92,
        },
      },
      {
        // 5/11: de lejos también hay sentido, pero una flecha cada tanto (de cerca, CAPA_RUTA_FLECHAS).
        id: CAPA_RUTA_FLECHAS_LEJOS,
        type: 'line',
        source: FUENTE_RUTA,
        minzoom: 13,
        maxzoom: 16,
        filter: ['match', ['get', 'estado'], ['actual', 'pendiente'], true, false],
        layout: { 'line-cap': 'butt' },
        paint: { 'line-pattern': ICONO_FLECHA_LEJOS, 'line-width': 10, 'line-opacity': 0.9 },
      },
      {
        /**
         * Pulso sobre el tramo en juego: una línea blanca más ancha cuya
         * opacidad respira (ver el bucle en el montaje). Es lo que dice
         * "por aquí, ahora" sin leer nada.
         */
        id: CAPA_RUTA_PULSO,
        type: 'line',
        source: FUENTE_RUTA,
        filter: ['==', ['get', 'estado'], 'actual'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff',
          // 30/11: fija, la del reposo del antiguo latido (0,12 + 0,5 × 0,75): ya no late (cada cambio repintaba el mapa entero).
          'line-opacity': 0.495,
          'line-opacity-transition': SIN_TRANSICION,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 6, 16, 11, 19, 18],
          'line-blur': 3,
        },
      },
      {
        /**
         * 27/11: halo blanco y continuo bajo la guía. Sólo los trazos azules de 2-3,5 px se perdían de lejos sobre la
         * foto (y en 3D, donde la línea se pinta en la textura del relieve, aún más finos y borrosos).
         */
        id: CAPA_GUIA_BORDE,
        type: 'line',
        source: FUENTE_GUIA,
        // 28/11: también bajo el tramo «sin camino»: un solo halo de punta a punta, y encima puntos (de ti al camino
        // más cercano) y luego trazos (por caminos). La unión es limpia y el cambio se lee como hecho a propósito.
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff', // no-tema: halo de contraste sobre la foto, con cualquier piel
          'line-opacity': 0.85,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 6, 16, 8.5, 19, 11],
        },
      },
      {
        /**
         * La guía: una línea a trazos de ti al nodo que toca, con los
         * trazos avanzando hacia él (ver el bucle del pulso). Es la
         * animación "entre el jugador y el nodo" que había en el motor de
         * siempre y que aquí faltaba. Recta a propósito: no dice por
         * dónde ir -eso lo dice el trazado-, dice hacia dónde.
         */
        id: CAPA_GUIA,
        type: 'line',
        source: FUENTE_GUIA,
        filter: ['!=', ['get', 'tipo'], 'sin_camino'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': COLOR_GUIA,
          // 30/11: fija, la del reposo del antiguo latido (0,8 + 0,2 × 0,75).
          'line-opacity': 0.95,
          'line-opacity-transition': SIN_TRANSICION,
          // 27/11: más gruesa (era 2 → 3,5 → 5): el trazo se mide en anchos de línea y a 2 px eran rayas de 4 px.
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3.5, 16, 5, 19, 7],
          // 22/11 (el organizador): vuelve la guía de trazos de siempre; la continua con degradado de 6.12.4 «quedó fatal».
          // Trazo fijo: cambiarlo al vuelo recarga la fuente entera (ver `latir`).
          'line-dasharray': [2, 1.2],
        },
      },
      {
        // 5/11: chevrones espaciados sobre la guía a trazos: el sentido se lee también en una imagen quieta.
        id: CAPA_GUIA_FLECHAS,
        type: 'line',
        source: FUENTE_GUIA,
        minzoom: 13,
        filter: ['!=', ['get', 'tipo'], 'sin_camino'],
        layout: { 'line-cap': 'butt' },
        paint: { 'line-pattern': ICONO_FLECHA_LEJOS, 'line-width': 10, 'line-opacity': 0.9 },
      },
      {
        // 5/11: de ti a la red de caminos, cuando no hay camino conocido: punteado fino, no parece una calle más.
        id: CAPA_GUIA_SIN_CAMINO,
        type: 'line',
        source: FUENTE_GUIA,
        filter: ['==', ['get', 'tipo'], 'sin_camino'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': COLOR_GUIA,
          'line-opacity': 1,
          // 27/11: puntos más grandes (eran de 1,5-3,5 px): de lejos no se veían.
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3.5, 16, 4.5, 19, 6],
          'line-dasharray': [0.1, 2],
        },
      },
      {
        /**
         * El radio de entrada del nodo en juego, a su tamaño REAL, tumbado
         * en el mapa. El halo que marcaba el nodo en juego medía lo mismo en
         * pantalla a cualquier zoom: de lejos era "enorme, más grande que el
         * trazado". Éste es el círculo donde el juego te deja entrar.
         */
        id: CAPA_NODO_ENTRADA,
        type: 'symbol',
        source: FUENTE_NODOS_ICONOS,
        // Mapa mudo: nunca el aro de entrada exacto, solo el círculo difuso
        // (CAPA_RADIO_RELLENO/CAPA_RADIO_BORDE) mientras kind === 'mapa_mudo'.
        // 7/11: sólo el rasgo `entrada`, que va en el punto real del nodo (la moneda puede ir apartada en arco).
        filter: ['all', ['==', ['get', 'entrada'], true], ['!=', ['get', 'mapaMudo'], true]],
        layout: {
          'symbol-height-offset': ALTURA_NODOS_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ['get', 'iconoEntrada'],
          'icon-anchor': 'center',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'map',
          'icon-rotation-alignment': 'map',
          // 25/11: el radio real de entrada, nunca más pequeño que la peana o la moneda más un jugador (`tamanoDelHalo`).
          'icon-size': tamanoDelHalo(RADIO_ENTRADA_PX),
        },
        // 30/11: fija (la del reposo); el brillo que respira dentro lo pone un marcador del DOM (mapa/pulsoDelNodo.ts).
        paint: { 'icon-opacity': OPACIDAD_BASE_DEL_ARO, 'icon-opacity-transition': SIN_TRANSICION },
      },
      {
        /**
         * El suelo de cada nodo: sombra y halo del color del tipo, TUMBADOS
         * sobre el mapa. Con la perspectiva real, en cualquier punto de la
         * pantalla y con cualquier inclinación, el nodo queda asentado.
         * Mismo ancla y mismo tamaño que el nodo: el poste cae en el centro.
         */
        id: CAPA_NODOS_SUELO,
        type: 'symbol',
        source: FUENTE_NODOS_ICONOS,
        // Mismo motivo que CAPA_NODO_ENTRADA: sin pin/halo sobre el nodo
        // mudo, ni siquiera el del suelo -solo el círculo difuso lo marca-.
        filter: ['all', ['!=', ['get', 'mapaMudo'], true], ['!=', ['get', 'entrada'], true]],
        layout: {
          'symbol-height-offset': ALTURA_NODOS_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ['get', 'iconoSuelo'],
          'icon-anchor': 'center',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'map',
          'icon-rotation-alignment': 'map',
          'icon-size': TAMANO_NODOS,
          'symbol-sort-key': ['get', 'orden'],
          visibility: 'none',
        },
        paint: { 'icon-opacity': 1, 'icon-opacity-transition': SIN_TRANSICION },
      },
      {
        // Resplandor del nodo en juego: late por icon-opacity (ver `latir`).
        id: CAPA_NODOS_HALO,
        type: 'symbol',
        source: FUENTE_NODOS_ICONOS,
        // Mapa mudo: sin resplandor -marcaría el punto exacto igual que la
        // chincheta que este halo acompaña-. Se apaga con el mismo filtro
        // que CAPA_NODOS_ICONOS.
        filter: ['all', ['==', ['get', 'estado'], 'actual'], ['!=', ['get', 'mapaMudo'], true], ['!=', ['get', 'entrada'], true]],
        layout: {
          'symbol-height-offset': ALTURA_NODOS_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ICONO_HALO,
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-size': TAMANO_NODOS,
        },
        paint: {
          'icon-opacity': OPACIDAD_DEL_HALO,
          'icon-opacity-transition': SIN_TRANSICION,
          'icon-translate-transition': SIN_TRANSICION,
        },
      },
      {
        // 07/12: el grupo («×N») de los sitios que de lejos se pisan; `maxzoom` lo quita al abrirse en pilas.
        id: CAPA_FOTOS_GRUPO,
        type: 'symbol',
        source: FUENTE_FOTOS,
        maxzoom: ZOOM_FOTOS_SUELTAS,
        filter: ['==', ['get', 'tipo'], 'grupo'],
        layout: {
          'symbol-height-offset': ALTURA_SIMBOLOS_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ['get', 'icono'],
          // 07/12: bajo los pies, como las fotos sueltas: el marcador ×N no tapa a quien esté en ese punto.
          'icon-anchor': 'top',
          'icon-offset': [0, 6],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-size': TAMANO_GRUPO,
        },
      },
      {
        /**
         * Los nodos como SÍMBOLOS del mapa, no como marcadores del DOM.
         *
         * Un marcador del DOM se coloca desde JavaScript, un fotograma
         * después de que el mapa se haya dibujado: con relieve y zoom, va
         * siempre por detrás del terreno -"se quedan mal y al soltar se
         * recolocan"-. Un símbolo lo pinta el propio motor, en el mismo
         * fotograma y sobre la altura correcta del terreno.
         *
         * La imagen de cada chincheta se dibuja en un canvas al vuelo, con
         * el número horneado dentro (ver `styleimagemissing`): así no hace
         * falta ninguna fuente de letras externa, que sería una petición
         * más que falla sin cobertura.
         */
        id: CAPA_NODOS_ICONOS,
        type: 'symbol',
        source: FUENTE_NODOS_ICONOS,
        // Mapa mudo: sin chincheta -ni 2D ni 3D- mientras kind === 'mapa_mudo'.
        // Es la pieza principal que había que ocultar: sin este filtro el
        // pin marcaba el punto exacto encima del círculo difuso, delatándolo.
        filter: ['all', ['!=', ['get', 'mapaMudo'], true], ['!=', ['get', 'entrada'], true]],
        layout: {
          'symbol-height-offset': ALTURA_NODOS_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ['get', 'icono'],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          // Billboard: siempre de frente, como una chincheta clavada que
          // miras desde cualquier lado. Pegarla al plano del mapa la
          // aplastaría con la inclinación.
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          /**
           * Crecen con el mapa al acercarse, como cualquier cosa del mundo.
           * Con una escala casi fija en píxeles, al ampliar el nodo parecía
           * cada vez más pequeño frente a las casas y los caminos, que sí
           * crecen: "cuanto más me acerco más pequeños se hacen". Base 1,5
           * por nivel de zoom: la mitad que el terreno (que dobla), para que
           * de cerca no tapen el mapa.
           */
          'icon-size': TAMANO_NODOS,
          // El nodo en juego se pinta el último: queda encima si se solapan.
          'symbol-sort-key': ['get', 'orden'],
        },
        paint: { 'icon-opacity': 1, 'icon-opacity-transition': SIN_TRANSICION },
      },
      ...CAPAS_HILOS,
      {
        /**
         * La moneda de la poképarada, encima de su base. Mismo encuadre,
         * mismo ancla y mismo tamaño que la base, así que encajan exactas;
         * va aparte para que suba y baje sola (`icon-translate`, ver
         * `latir`). Sólo en 3D.
         */
        id: CAPA_NODOS_MONEDA,
        type: 'symbol',
        source: FUENTE_NODOS_ICONOS,
        // Mapa mudo: sin moneda flotante -es el marcador 3D que delataría el
        // punto exacto en modo 3D-, mismo filtro que CAPA_NODOS_ICONOS.
        filter: ['all', ['!=', ['get', 'mapaMudo'], true], ['!=', ['get', 'entrada'], true]],
        layout: {
          'symbol-height-offset': ALTURA_NODOS_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ['get', 'icono3dm'],
          'icon-anchor': 'bottom',
          'icon-offset': [0, DESPLAZAMIENTO_ANCLA_PX],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-size': TAMANO_NODOS,
          'symbol-sort-key': ['get', 'orden'],
          visibility: 'none',
        },
        paint: {
          'icon-translate': [0, 0],
          'icon-translate-transition': SIN_TRANSICION,
          'icon-translate-anchor': 'viewport',
          'icon-opacity': 1,
          'icon-opacity-transition': SIN_TRANSICION,
        },
      },
      {
        // 7/11: de cada retrato apartado en corona, una línea fina hasta donde está de verdad.
        id: CAPA_OTROS_LINEAS,
        type: 'line',
        source: FUENTE_OTROS_LINEAS,
        // 22/11: sólo hay líneas desde el zoom 19 (MapSurfaceGL): por debajo, la fuente vacía calculaba sus teselas en cada
        // fotograma igual que una llena (era la más cara de todas las fuentes). Oculta, MapLibre no la usa.
        minzoom: 19,
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-opacity': 0.8, 'line-width': 1.5 },
      },
      {
        // El suelo de cada compañero: aro del color de su equipo y flecha de rumbo, tumbados.
        id: CAPA_SUELO_OTROS,
        type: 'symbol',
        source: FUENTE_OTROS,
        filter: ['has', 'suelo'],
        layout: {
          'symbol-height-offset': ALTURA_JUGADORES_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ['get', 'suelo'],
          'icon-rotate': ['number', ['get', 'rumbo'], 0],
          'icon-anchor': 'center',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'map',
          'icon-rotation-alignment': 'map',
          'icon-size': TAMANO_JUGADOR,
        },
        paint: { 'icon-opacity': OPACIDAD_SIN_TRES_D },
      },
      {
        /**
         * Los RETRATOS de los compañeros (su círculo con su foto), como símbolos
         * del mapa y no como marcadores del DOM.
         *
         * Los marcadores del DOM (5.42-5.43) se colocan desde JavaScript un
         * fotograma después del terreno y, con relieve y zoom, "se iban a otras
         * zonas de Galicia". Un símbolo lo coloca el motor, en la posición REAL,
         * a cualquier zoom y a la altura del suelo, igual que los nodos. Mismo
         * ancla, misma altura y mismo tamaño compuesto que tu retrato.
         *
         * Los que se taparían van en racimo: su punto ya llega apartado (el
         * `corro` de `planDeJugadores`, en metros del suelo, medido en pantalla
         * contigo dentro). Va ANTES de tu capa: tú siempre quedas encima. Los
         * datos van por `pintarFuente` (sin `setData` repetido) y la opacidad por
         * presencia es un dato del punto, no un `setPaintProperty` (que repinta
         * el terreno entero).
         */
        id: CAPA_OTROS,
        type: 'symbol',
        source: FUENTE_OTROS,
        layout: {
          'symbol-height-offset': ALTURA_JUGADORES_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ['get', 'icono'],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-size': TAMANO_JUGADOR,
          // Lo que hay que bajar la imagen para que el CENTRO del círculo caiga en la coordenada (11/11: sin punta).
          // 25/12 (iPhone: la píldora «6» encima del número del nodo): la de la gente de un nodo (`alPie`), justo debajo de él. Fijo en la pantalla: no salta.
          'icon-offset': ['case', ['has', 'alPie'], ['literal', [0, DESPLAZAMIENTO_PIES_PX + BAJO_EL_NODO_PX]], ['literal', [0, DESPLAZAMIENTO_PIES_PX]]],
          'symbol-sort-key': ['get', 'orden'],
        },
        paint: { 'icon-opacity': OPACIDAD_SIN_TRES_D },
      },
      {
        // Tu suelo: aro del color de tu equipo y flecha hacia donde caminas.
        id: CAPA_SUELO_JUGADOR,
        type: 'symbol',
        source: FUENTE_JUGADOR,
        filter: ['has', 'suelo'],
        layout: {
          'symbol-height-offset': ALTURA_JUGADORES_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ['get', 'suelo'],
          'icon-rotate': ['number', ['get', 'rumbo'], 0],
          'icon-anchor': 'center',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'map',
          'icon-rotation-alignment': 'map',
          'icon-size': TAMANO_JUGADOR,
        },
        paint: { 'icon-opacity': OPACIDAD_SIN_TRES_D },
      },
      {
        /**
         * Aura alrededor de ti: cian con GPS (`gps`), naranja en modo prueba
         * (`debug`). Radio fijo en píxeles, como en el mapa antiguo; no es la
         * precisión real en metros.
         */
        id: CAPA_AURA,
        type: 'circle',
        source: FUENTE_JUGADOR,
        // 11/11 (el organizador: «sin pico o halo»): con GPS ya no hay aura; sólo la naranja del modo prueba.
        filter: ['==', ['get', 'aura'], 'debug'],
        paint: {
          // Crece con el avatar (TAMANO_JUGADOR: 0,8 a 1,9): fijo en 27 px a zoom 12 se comía el muñeco.
          'circle-radius': ['interpolate', ['exponential', 1.25], ['zoom'], 12, 16, 20, 38],
          // Tumbada en el suelo, alrededor de los pies (ahora el muñeco apoya en el punto).
          'circle-pitch-alignment': 'map',
          'circle-color': ['match', ['get', 'aura'], 'debug', '#fb923c', '#22d3ee'],
          // En 3D no hay aura (lo dice el estado `tresD`, 0-1, que se funde con el cuerpo).
          'circle-opacity': ['*', 0.14, VISTO_SIN_CUERPO],
          'circle-stroke-width': 2,
          'circle-stroke-color': ['match', ['get', 'aura'], 'debug', '#c2410c', '#0891b2'],
          'circle-stroke-opacity': ['*', 0.6, VISTO_SIN_CUERPO],
        },
      },
      {
        // 24/11: tu sitio real (punto pequeño de tu color) cuando tu retrato 2D sale de la moneda; bajo tu retrato.
        id: CAPA_TU_SITIO_REAL,
        type: 'circle',
        source: FUENTE_JUGADOR,
        filter: ['has', 'sitioReal'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 3, 19, 4.5],
          'circle-pitch-alignment': 'map',
          'circle-color': ['get', 'color'],
          'circle-opacity': ['number', ['get', 'o'], 1],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#ffffff', // no-tema: el canto blanco del punto, como el de los retratos
          'circle-stroke-opacity': ['number', ['get', 'o'], 1],
        },
      },
      {
        /**
         * TÚ, como símbolo del mapa y no como marcador del DOM.
         *
         * El avatar era el último marcador del DOM que quedaba, y por eso
         * era el único que seguía saltando con el relieve al hacer zoom.
         * La foto se enmarca en un canvas con tu color (ver
         * `styleimagemissing`) y el motor la coloca en el mismo fotograma
         * que el terreno, igual que los nodos y las fotos.
         */
        id: CAPA_JUGADOR,
        type: 'symbol',
        source: FUENTE_JUGADOR,
        filter: ['has', 'icono'],
        layout: {
          'symbol-height-offset': ALTURA_JUGADORES_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ['get', 'icono'],
          'icon-anchor': 'bottom',
          'icon-offset': [0, DESPLAZAMIENTO_PIES_PX],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-size': TAMANO_JUGADOR,
        },
        paint: { 'icon-opacity': OPACIDAD_SIN_TRES_D },
      },
      {
        // 20/11: la moneda 2D, con diseño FIJO (ver `aplicarModo`). Mismo filtro, tamaño y orden que el poste.
        // 15/12 (iPhone, 13 a 4-12 m del nodo: «los retratos tapan el nodo, muy complicado jugar»): por ENCIMA de los retratos (también
        // del tuyo): el nodo siempre se ve y se toca. Los jugadores no se apartan de él (el dueño: eso crea problemas con más gente).
        id: CAPA_NODOS_MONEDAS_2D,
        type: 'symbol',
        source: FUENTE_NODOS_ICONOS,
        filter: ['all', ['!=', ['get', 'mapaMudo'], true], ['!=', ['get', 'entrada'], true]],
        layout: {
          'symbol-height-offset': ALTURA_NODOS_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ['get', 'icono'],
          'icon-anchor': 'center',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-size': TAMANO_NODOS,
          'symbol-sort-key': ['get', 'orden'],
        },
        paint: { 'icon-opacity': 1, 'icon-opacity-transition': SIN_TRANSICION },
      },
      /**
       * La celebración de un nodo completado (ver avatares/celebracion.ts).
       * Sólo símbolos: no los «dibuja» el terreno, así que animarlos cambiando
       * los datos no repinta el relieve. `s` y `o` (escala y opacidad) son datos
       * del punto: un `icon-size` que depende de un dato NO tiene el tope de
       * zoom de las teselas, igual que los nodos.
       */
      {
        id: CAPA_CELEB_ONDA,
        type: 'symbol',
        source: FUENTE_CELEBRACION,
        filter: ['==', ['get', 'tipo'], 'onda'],
        layout: {
          'symbol-height-offset': ALTURA_NODOS_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ICONO_CELEB_ONDA,
          'icon-anchor': 'center',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'map',
          'icon-rotation-alignment': 'map',
          'icon-size': TAMANO_CELEBRACION,
        },
        paint: { 'icon-opacity': ['number', ['get', 'o'], 0] },
      },
      {
        id: CAPA_CELEB_BRILLO,
        type: 'symbol',
        source: FUENTE_CELEBRACION,
        filter: ['==', ['get', 'tipo'], 'brillo'],
        layout: {
          'symbol-height-offset': ALTURA_NODOS_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ICONO_CELEB_BRILLO,
          'icon-anchor': 'bottom',
          'icon-offset': [0, DESPLAZAMIENTO_ANCLA_PX],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-size': TAMANO_CELEBRACION,
        },
        paint: { 'icon-opacity': ['number', ['get', 'o'], 0] },
      },
      {
        id: CAPA_CELEB_CHISPAS,
        type: 'symbol',
        source: FUENTE_CELEBRACION,
        filter: ['==', ['get', 'tipo'], 'chispa'],
        layout: {
          'symbol-height-offset': ALTURA_SIMBOLOS_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ICONO_CELEB_CHISPA,
          'icon-anchor': 'center',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-size': TAMANO_CHISPAS,
        },
        paint: { 'icon-opacity': ['number', ['get', 'o'], 0] },
      },
      {
        id: CAPA_CELEB_INSIGNIA,
        type: 'symbol',
        source: FUENTE_CELEBRACION,
        filter: ['==', ['get', 'tipo'], 'insignia'],
        layout: {
          'symbol-height-offset': ALTURA_NODOS_M,
          'symbol-height-anchor': 'ground' as const,
          'icon-image': ICONO_CELEB_INSIGNIA,
          'icon-anchor': 'bottom',
          // Encima de la moneda del nodo (la imagen del nodo mide ALTO_BOLA_PX y la moneda va arriba).
          'icon-offset': [0, DESPLAZAMIENTO_ANCLA_PX - CENTRO_HALO_3D_PX - 6],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-pitch-alignment': 'viewport',
          'icon-rotation-alignment': 'viewport',
          'icon-size': TAMANO_CELEBRACION,
        },
        paint: { 'icon-opacity': ['number', ['get', 'o'], 0] },
      },
      {
        /**
         * Fotos de campo como símbolos del mapa, por lo mismo que los nodos: un marcador del DOM va un fotograma por detrás del terreno y
         * "no se queda en su sitio" con relieve y zoom. La miniatura se carga y se enmarca en un canvas bajo demanda (`styleimagemissing`).
         * 15/12 (la foto es un cartel): sólo sin cuerpos a la vista (con ellos, `cartel`: la foto es un cartel 3D), y ENCIMA de los
         * retratos y de la celebración: ningún retrato la tapa, tampoco el tuyo justo después de hacerla.
         */
        // 29/12: prendida en la moneda de su nodo: su misma altura y su mismo tamaño; lo que baja desde el centro de la moneda lo pone asientoDeSimbolos.ts.
        id: CAPA_FOTOS_NODO,
        ...CAPA_DE_FOTOS,
        filter: ['all', ['==', ['get', 'tipo'], 'pila'], ['!=', ['get', 'cartel'], true]],
        layout: { ...CAPA_DE_FOTOS.layout, 'symbol-height-offset': ALTURA_NODOS_M, 'icon-size': TAMANO_PRENDIDA, 'icon-anchor': 'top', 'icon-offset': DESPLAZAMIENTO_DE_PRENDIDA },
      },
      {
        id: CAPA_FOTOS,
        ...CAPA_DE_FOTOS,
        filter: ['all', ['==', ['get', 'tipo'], 'foto'], ['!=', ['get', 'cartel'], true]],
      },
    ],
      /**
       * Exageración 1.5: el desnivel real de la ruta es suave y a escala
       * exacta, desde el aire, casi no se aprecia. Subirlo más convierte
       * el monte en una sierra que no existe.
       */
      /**
       * Exageración 1,5 (era 2,2). Con 2,2, cerca de un monte la cámara -que
       * va unos 470 m por detrás de ti a zoom 17- quedaba DENTRO del relieve
       * y MapLibre le bajaba a la fuerza la inclinación y el zoom (medido: de
       * 55° a 15°), con saltos al ampliar y el centrado descolocado.
       */
      terrain: { source: FUENTE_RELIEVE, exaggeration: 1.5 },
      // 10/12: fundido de entrada de los nodos (mapa/entradaDeNodos.ts); 1 = sin fundido.
      state: { entradaNodos: { default: 1 }, salidaNodos: { default: 0 }, entradaSuelo: { default: 1 } },
      /**
       * Cielo y niebla del horizonte. Con la cámara inclinada el borde del
       * mapa era un corte seco contra el fondo; con esto el terreno lejano se
       * funde con el aire y el horizonte da profundidad. Es una sola pasada
       * en la parte alta de la pantalla y no toca las teselas.
       */
      sky: {
        'sky-color': '#5b9bd5', // no-tema: cielo del mapa
        'sky-horizon-blend': 0.55,
        'horizon-color': '#dbe8f3', // no-tema: cielo del mapa
        'horizon-fog-blend': 0.6,
        'fog-color': '#c7d6e3', // no-tema: cielo del mapa
        // 5.59: 1 (antes 0,22): la niebla empezaba a media pantalla y lavaba de azul todo el tercio de arriba
        // del mapa inclinado («ese degradado tiene que ser mapa»). Ahora sólo toca la línea del horizonte.
        'fog-ground-blend': 1,
      },
  }
}
