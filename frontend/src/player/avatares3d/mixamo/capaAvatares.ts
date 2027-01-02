import { anotarAndandoPropio, brujulaVigente, escucharBrujula, rumboDelCuerpo } from '../../avatares/rumboPropio'
import * as THREE from 'three'
import * as maplibregl from 'maplibre-gl'
import type { ComplementoDeCapa, ContextoDeFotograma, ZonaEnPantalla } from '../../components/nodosTresD'
import { cotaDelRelieve } from '../../components/mapa/cotaDelRelieve'
import { cajaTocaNodo, cuerpoRespetaAlNodo, fantasmasDe, marcarDelante, rectasDeNodos } from '../../components/ocultarTrasNodos'
import { ahorroActivo, ahorroEnAutomatico, anotarFpsBajos, avisarCambioDeAhorro, EVENTO_AHORRO } from '../../components/conmutadoresMapa'
import { VigilanteDeFps } from '../../components/ahorroPorFps'
import { congelarPose, crearAvatarMapa, dibujosDe, liberarAvatar, ponerMalla, type AvatarMotor } from './avatar'
import { olvidarFallos, resumenDeCarga, seIntentoCargar } from './cargador'
import { leerPersonaje, personajePreparado, ritmo } from './colaDePersonajes'
import { recordarPersonajes } from '../adelantar'
import { claveDeAspecto, GESTO_AL_TOCARLO, GESTOS_AL_PARARSE, GESTOS_CON, GESTOS_DE_FESTEJO, GESTOS_DE_RESPUESTA, GESTO_DE_HABLAR, gestoVigente, type Aspecto } from './catalogo'
import { motivoDeRetrato, type EstadoDelModelo, type MotivoDeRetrato } from './diagnosticoMapa'
import {
  cargarFotosGuardadas,
  geometriaFoto,
  guardarFotosHorneadas,
  hayFotoDe,
  hayFotoGuardada,
  liberarFotos,
  materialDeFoto,
} from './fotoDePersonaje'
import {
  alturaVirtualM,
  anadirMuestra,
  calidadInicial,
  entornoDelMovil,
  type CandidatoLod,
  elegirEnTresD,
  ordenDeCarga,
  tratoDelCuerpo,
  zonaDelCuerpo,
  ESTATURA_REAL_M,
  formaQuePermiteTresD,
  pasoDeMezcla,
  curvaDeMezcla,
  modelosDeLaVista,
  ensenarCuerpos,
  type ModeloEnLaVista,
  INCLINACION_MINIMA_GRADOS,
  TOPE_DE_AVATARES,
  TopePorTareasLargas,
  ZOOM_MINIMO_CUERPOS,
  ESPERA_MAXIMA_DE_MODELOS_MS,
  GobernadorDeCalidad,
  MS_ENTRE_FOTOGRAMAS,
  SE_ASIENTAN_MS,
  ritmoDeReposo,
  DT_MAXIMO_DEL_MOTOR_S,
  elegirTocado,
  elegirTocadoConPies,
  factorDeEntrada,
  factorDeSalida,
  SALIDA_MS,
  elegirMarcha,
  pasoDeMarcha,
  amplitudDelPaso,
  rumboConMargen,
  desfaseDeReposo,
  CHARLA_MS,
  aQueAtiende,
  turnosDeCharla,
  vistaViva,
  type Turno,
  ratoAlPararse,
  type SitioCercano,
  type RatosDelCuerpo,
  type MarchaDelCuerpo,
  giroDelMotor,
  estadoDeMarcha,
  orientacionDelCartel,
  RADIO_CUERPO_M,
  type Calidad,
  type MuestraDePosicion,
} from './lodAvatares'

/**
 * Los avatares 3D de los jugadores en el mapa.
 *
 * Es un COMPLEMENTO de la capa three.js de los nodos (`nodosTresD.ts`): comparte
 * con ella el renderizador, la escena, la proyección de MapLibre, el objetivo
 * multimuestreado y el ritmo de fotogramas. Cada avatar cuelga de un grupo que se
 * coloca igual que un nodo (metros sobre el terreno, espejado en y porque en
 * Mercator la y crece hacia el sur) y que crece con el zoom para conservar un
 * tamaño de pantalla razonable.
 *
 * Quién va en 3D y con cuánto detalle lo decide `lodAvatares.ts`. Los demás,
 * y todos cuando el zoom es lejano, el mapa está plano, falta el modelo en el
 * móvil o hay demasiada gente, siguen con su retrato redondo (`retratoDeMapa.ts`): la
 * capa avisa de quién va en 3D (`alCambiar`) para que el mapa deje de pintar su
 * retrato (y deje un hueco invisible tocable).
 */

export type JugadorAvatar = {
  clave: string
  lat: number
  lon: number
  /** Grados (0 = norte, horario) hacia donde camina, o null si no se sabe. */
  rumbo: number | null
  /** 20/11: su posición REAL (sin el apartado del reparto, que cambia con el zoom): de ella salen la velocidad y el andar. */
  real?: { lat: number; lon: number }
  aspecto: Aspecto
  esYo: boolean
  /** Color de su equipo (#rrggbb): el aro del suelo. */
  color: string
  /** 12/11: sin conexión (su última posición conocida): su aro va más tenue, como su retrato. */
  tenue?: boolean
  /** 24/11: su velocidad de VERDAD (m/s, `FuentePosicion.velocidadReal`): el clip anda a su paso aunque su punto se ponga al día. */
  velocidad?: number | null
  /** 27/11: su tamaño (1, o menos con mucha gente dentro del halo de un nodo). */
  escala?: number
}

type Entrada = {
  clave: string
  jugador: JugadorAvatar
  /** El aspecto con el que se construyó su cuerpo. */
  aspecto: Aspecto | null
  claveAspecto: string
  holder: THREE.Group
  /** El aro del equipo, tumbado EN el suelo bajo los pies (no flota a la cintura como lo hacía el símbolo del mapa). */
  aro: THREE.Group | null
  aroColor: string
  avatar: AvatarMotor | null
  muestras: MuestraDePosicion[]
  elevacion: number
  elevacionEn: number
  acumulado: number
  fotograma: number
  vistaEn: number
  /** 20/11: su último rumbo conocido (grados), para el cartel plano y para el cuerpo cuando no llega ninguno vigente. */
  ultimoRumbo: number | null
  /** Andaba en el fotograma anterior (histéresis de la velocidad). */
  andando: boolean
  /** 24/11: el clip que lleva (quieto/andar/correr) y desde cuándo va rápido (`elegirMarcha`). */
  marcha: MarchaDelCuerpo
  /** 24/12: cuándo le toca hacer algo por su cuenta (`ratoAlPararse`). */
  ratos: RatosDelCuerpo
  /** Se estaba pintando en el fotograma anterior, y desde cuándo (ms): la entrada crece en vez de saltar. */
  estabaVisible: boolean
  /** 16/12: true = el cuerpo entero queda detrás de los nodos que le tapan y respeta su profundidad (`cuerpoRespetaAlNodo`); false = va entero encima. */
  respetaNodo: boolean
  /** 16/12: la escala de entrada/salida con que se pinta ahora (0 = no se pinta, 1 = a tamaño entero), para medir que todos siguen la misma curva. */
  crece: number
  /** Con qué se aplicó el orden de pintado respecto a las siluetas de los nodos (`ordenarFrenteANodos`). */
  ordenNodo: string
  apareceEn: number
  /** Cuándo se creó (ms): sólo crece al aparecer quien acaba de llegar, no quien pasa de retrato a 3D. */
  creadaEn: number
  /** Su jugador ya no está: se encoge desde aquí (ms) y se quita. 0 = sigue. */
  saleEn: number
  /** 24/11: cuánto se ve su cuerpo (1) frente a su retrato (0) en el fundido al cambiar de vista (`pasoDeMezcla`). */
  mezcla: number
  /** 16/12: cuánto se ve el CUERPO (0-1, el mismo avance que `mezcla` pero sin saltarse el fundido en el cambio grupo -> cuerpos): crece y se encoge con la curva de siempre, igual para todos. */
  cuerpo: number
  /** Dónde está en pantalla (px CSS): los pies y la coronilla. Sirve para saber a quién se toca. */
  pantalla: { x: number; pies: number; cabeza: number; ancho: number } | null
  ultimoGesto: number
  /** Hasta cuándo mira a otro lado que el de su rumbo (ms, `performance.now()`), y hacia dónde: un rumbo, o `null` = a la cámara (lo tocaron). */
  mirarHasta: number
  mirarA: number | null
  /** 30/12: el gesto que hará cuando acabe de girarse (se habla de cara, no girando), y hasta cuándo lleva la vista en ello. */
  mirarDesde: number
  ojosHasta: number
  ojosA: number
  dice: Turno | null
  /** Milisegundos medios que cuesta animarlo (diagnóstico y presupuesto). */
  costeMs: number
  /** Por qué NO va en 3D en este fotograma (`null` = va en 3D). Sólo para `?depurar-mapa`. */
  motivo: MotivoDeRetrato | null
  /** Desde cuándo no se conoce la cota de su terreno (ms), para el plan B. */
  sinCotaDesde: number
  /** Desde cuándo el relieve da 0 en su sitio (ver `cotaDelRelieve`). */
  ceroDesde?: number
  /** Dónde se pinta (Mercator): a quién tiene al lado (`hacerAlgoSuyo`) y para medir (`diagnostico().suelo`). */
  dibujado: { x: number; y: number } | null
  /** 7/11: su imagen fija (fuera del tope de cuerpos animados), ver fotoDePersonaje.ts; y de qué aspecto es. */
  foto: THREE.Mesh | null
  /** 23/11: la malla que lleva ahora el cuerpo (ver `ponerMalla`). */
  malla: 'completa' | 'baja'
  /** Fotogramas seguidos con la misma colocación (para congelar a quien está quieto, ver `congelarPose`). */
  estable: number
  fotoAspecto: string
  /** Última vez que se pintó su CUERPO animado (ms): pasados 20 s como imagen fija, se suelta el modelo. */
  cuerpoEn: number
  /** 22/11 (r2): los materiales de su cuerpo recién montado que aún se compilan (ver `compilarEnSegundoPlano`). */
  compilando: { pendientes: Set<THREE.Material>; desde: number } | null
  /** 29/12: su cuerpo ya se dibujó una vez fuera de la vista (ver `objetivoDeEnsayo`). */
  ensayado: boolean
  /** 29/12: lleva el cuerpo de repuesto: lo conserva mientras se vuelve a intentar leer el suyo (si no, desaparecía y volvía a crecer cada vez). */
  conRepuesto: boolean
}

const _s = new THREE.Matrix4()
const _colocacion = new THREE.Matrix4()
const _r = new THREE.Matrix4().makeRotationX(Math.PI / 2)
const _v = new THREE.Vector4()
/** 05/12: metros desde los pies hasta donde puede llegar algo del cuerpo a lo ancho (aro de 0,52 m, brazos y objetos de mano). */
const LADOS_DEL_CUERPO = [
  [1.2, 0],
  [0, 1.2],
] as const
/** Sólo para `compilarEnSegundoPlano`: con la capa 0, la de la primera pasada (y sus luces). */
const camaraDeCompilar = new THREE.Camera()
/**
 * 20/12: un objetivo cualquiera (no XR) para compilar como pinta la capa, que pinta a su objetivo. three 0.187 mete en la clave
 * del programa el `outputColorSpace` del RENDERER además del del objetivo: cambiarlo para compilar (como se hacía) daba otra
 * clave, el programa no servía y se compilaba otra vez al pintar, con el mapa parado (~0,8 s por cuerpo en PC; en iPhone, bloqueo).
 */
let objetivoDeCompilar: THREE.WebGLRenderTarget | null = null
/**
 * 29/12 (el dueño: «aparecen todos de golpe», «no va bien el salto»): con todo montado y compilado, el mapa aún se paraba ~1,5 s al ampliar. Lo que un
 * cuerpo sube a la gráfica (texturas, geometría) y lo que ella prepara la primera vez que lo dibuja iba junto, los 14 en el fotograma del salto. Cada
 * cuerpo se dibuja ANTES una vez, de uno en uno, en un objetivo diminuto igual que el de la capa (`objetivoDe`, nodosTresD.ts): al salir no queda nada.
 */
let objetivoDeEnsayo: THREE.WebGLRenderTarget | null = null
const CAPA_DE_ENSAYO = 7
const camaraDeEnsayo = new THREE.Camera()
camaraDeEnsayo.layers.set(CAPA_DE_ENSAYO)
/**
 * Lo que espera como mucho un cuerpo a sus programas; luego se pinta como antes (compilándolos al pintarlo, con el mapa parado).
 * 28/12: de 2 a 6 s. Con el equipo cargado no llegaba y el primer cuerpo paraba el mapa 1,5 s; mientras espera se ve su retrato.
 */
const ESPERA_DE_COMPILAR_MS = 6000

/**
 * El aro del equipo: dos anillos planos (el del color y un canto blanco por dentro) en el plano del suelo del
 * avatar. Se mide en metros del propio avatar (1,75 m de alto), así que crece con él y apoya donde pisa.
 * Opaco y sin escribir profundidad: no tapa nada ni se ve a través de nada.
 */
/**
 * 12/11 (el organizador: «que no quede forzado»): el aro era ancho, opaco y con canto blanco, y competía con los nodos. Ahora es
 * un anillo fino y semitransparente, sin canto (una malla menos por jugador); el tuyo, algo más ancho y casi opaco, y
 * el de quien está sin conexión, más tenue.
 */
const R_ARO_M = { dentro: 0.4, fuera: 0.47, fueraYo: 0.52 }
const OPACIDAD_ARO = { otros: 0.55, yo: 0.9, tenue: 0.22 }
const geometriaAroColor = new THREE.RingGeometry(R_ARO_M.dentro, R_ARO_M.fuera, 40).rotateX(-Math.PI / 2)
const geometriaAroYo = new THREE.PlaneGeometry(2 * R_ARO_M.fueraYo, 2 * R_ARO_M.fueraYo).rotateX(-Math.PI / 2)

/** Un degradado redondo en blanco o negro (`paradas`: [radio 0-1, opacidad, tono si es otro]), para tumbarlo en el suelo. */
function manchaRedonda(px: number, tono: 0 | 255, paradas: readonly (readonly [number, number, number?])[]): THREE.CanvasTexture {
  const cv = document.createElement('canvas')
  cv.width = cv.height = px
  const g = cv.getContext('2d')
  if (g) {
    const c = px / 2
    const d = g.createRadialGradient(c, c, 0, c, c, c)
    for (const [r, a, t = tono] of paradas) d.addColorStop(r, `rgba(${t},${t},${t},${a})`) // no-tema: máscara
    g.fillStyle = d
    g.fillRect(0, 0, px, px)
  }
  return new THREE.CanvasTexture(cv)
}
/**
 * 22/12 (el dueño: «nuestro halo queda un poquito raro»): el tuyo era un anillo ancho, plano y de borde duro. Ahora, un borde fino y suavizado con
 * su color cayendo hacia dentro: se lee como luz en el suelo y deja ver el mapa bajo los pies. Mismo radio y una sola malla.
 * Lo de dentro aclara el suelo (`BRILLO_DEL_ARO` veces su color, sin taparlo más: por eso va premultiplicado); el borde, con su color de verdad.
 */
const BRILLO_DEL_ARO = 2.8
let mascaraDelAro: THREE.CanvasTexture | null = null
const elAroSuave = () =>
  (mascaraDelAro ??= manchaRedonda(256, 255, [[0, 0], [0.45, 0.12], [0.84, 0.42], [0.87, 1, 255 / BRILLO_DEL_ARO], [0.94, 1, 255 / BRILLO_DEL_ARO], [0.97, 0.3], [1, 0]]))

/**
 * 22/12: la sombra bajo los pies, de cuerpo y de imagen fija. La del motor (`blob`) nunca se vio en el mapa: es de una cara y aquí todo va
 * en espejo, así que se descartaba, y los personajes parecían pegados encima (el nodo y la foto sí la tienen). Una malla y un material para todos.
 */
let mallaDeSombra: THREE.Mesh | null = null
function crearSombra(): THREE.Mesh {
  if (!mallaDeSombra) {
    mallaDeSombra = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: manchaRedonda(64, 0, [[0, 0.6], [0.25, 0.46], [0.5, 0.2], [0.75, 0.06], [1, 0]]),
        side: THREE.DoubleSide,
        forceSinglePass: true,
        transparent: true,
        depthWrite: false,
      })
    )
  }
  const m = mallaDeSombra.clone()
  m.name = 'sombra-suelo'
  m.position.y = 0.01
  m.renderOrder = -3 // debajo del aro
  return m
}

/** El de su equipo, aclarado a propósito: se escribe como si fuera lineal y en pantalla sale más vivo, que sobre el satélite se lee mejor. */
function colorDeAro(hex: string, esYo = false): THREE.Color {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  const n = m ? parseInt(m[1], 16) : 0x3b82f6
  return new THREE.Color().setRGB(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, THREE.LinearSRGBColorSpace).multiplyScalar(esYo ? BRILLO_DEL_ARO : 1)
}

function crearAro(hex: string, esYo = false): THREE.Group {
  const g = new THREE.Group()
  g.name = 'aro-equipo'
  const color = new THREE.Mesh(
    esYo ? geometriaAroYo : geometriaAroColor,
    new THREE.MeshBasicMaterial({
      color: colorDeAro(hex, esYo),
      premultipliedAlpha: true,
      map: esYo ? elAroSuave() : null,
      side: THREE.DoubleSide,
      depthWrite: false,
      transparent: true,
      // 22/11: un anillo plano se ve igual en una pasada: con las dos de three.js (transparente y de doble cara), cada aro
      // marcaba su material como cambiado dos veces por fotograma y three.js volvía a buscar su programa (getProgram).
      forceSinglePass: true,
      opacity: esYo ? OPACIDAD_ARO.yo : OPACIDAD_ARO.otros,
    })
  )
  // Pegado al suelo y por debajo de los pies en el orden de pintado (los pies siempre ganan).
  color.position.y = 0.012
  color.renderOrder = -2
  g.add(color)
  return g
}

export type OpcionesDeAvatares = {
  /** Los jugadores de ahora mismo con su posición deslizada. Se llama en cada fotograma. */
  proveedor: () => readonly JugadorAvatar[]
  /** 28/12: los nodos y las fotos del mapa, donde se dibujan: a quien se para al lado le da por mirarlos. Sólo se pide en ese momento. */
  sitios?: () => readonly { tipo: 'nodo' | 'foto'; lat: number; lon: number }[]
  /** Cambió la lista de los que van en 3D (el mapa decide qué retrato pintar). */
  alCambiar: (tresD: ReadonlySet<string>) => void
  /** Pide un fotograma al mapa (un modelo acaba de cargarse). */
  pedirFotograma: () => void
  calidad?: Calidad
  /**
   * 7/11: los que el mapa ha recogido en el abanico (no caben sin tapar un nodo u otro jugador). Siguen contando como
   * personaje (no vuelven a retrato) pero no se pintan: los enseña el abanico. Tú nunca.
   */
  ocultos?: () => ReadonlySet<string>
  /** 24/11: la vista que eligió el jugador (true = 3D). Si la da, manda ella y no la inclinación (`formaQuePermiteTresD`). */
  vista3D?: () => boolean
  /** 24/11: cambió la mezcla cuerpo/retrato de alguien (fundido de `FUNDIDO_VISTA_MS`): el mapa ajusta sus retratos (`mezcla`). */
  alMezclar?: () => void
  /** 21/12: ¿el mapa enseña ahora el icono de grupo en vez de los retratos? Sólo entonces el cambio a cuerpos va sin fundido con el retrato. */
  conGrupo?: () => boolean
  /** 21/12 (iPhone: «no puede ser que el mío aparezca antes que ellos»): hay un grupo «+N» en tu retrato: tu cuerpo espera y salís todos a la vez. */
  conGrupoContigo?: () => boolean
}

export interface ComplementoDeAvatares extends ComplementoDeCapa {
  /** Los que se están pintando ahora en 3D. */
  enTresD(): ReadonlySet<string>
  /** 24/11: cuánto se ve su cuerpo (0-1) en el fundido con su retrato; el retrato se pinta con `1 - mezcla`. */
  mezcla(clave: string): number
  /**
   * 16/12 (el dueño: «salen en 2D y un segundo después pasan a 3D, eso no puede ser»): ¿ya se enseñan los cuerpos de la vista? Hasta entonces
   * (cargando o montando modelos, máx. `ESPERA_MAXIMA_DE_MODELOS_MS`) el mapa mantiene el icono de grupo: de él, directo a los cuerpos.
   */
  cuerposEnsenados(): boolean
  /** 25/12: ¿hay cuerpos que van a salir (cargando o montándose)? Con todos los modelos fallidos no: el mapa no espera más de lo justo. */
  cuerposEnCamino(): boolean
  /** 15/12 (banco): radio horizontal (m del modelo, con su pose de ahora) de cada cuerpo pintado, desde sus pies. */
  radiosDeCuerpo(): Record<string, number>
  /** Un gesto del clip `ge__*` (parte alta del cuerpo; se puede andar mientras). */
  gesto(clave: string, clip: string): boolean
  /**
   * Festejar un nodo completado: un gesto alegre, rotando; o `clip` (el saludo al llegar). No con «reducir
   * movimiento»: es adorno, no lo ha pedido el jugador.
   */
  festejar(clave: string, clip?: string): boolean
  /** 24/10: tocas a otro jugador y su muñeco se gira hacia ti (la cámara) y hace un gesto alegre. */
  reaccionarAlToque(clave: string): boolean
  /**
   * A quién se toca en este punto de pantalla (px CSS), o `null`. Por proyección, no por `queryRenderedFeatures`
   * (que no vale en algunos móviles con relieve) ni por el hueco del símbolo (que MapLibre alza 3 m: con el cuerpo
   * más pequeño, tocar el cuerpo no daba en él).
   */
  tocado(x: number, y: number): string | null
  /** Como `tocado`, con dónde apoya los pies en pantalla (px CSS): para decidir frente a una foto. */
  tocadoConPies(x: number, y: number): { clave: string; pies: number } | null
  /** Encima de su cabeza en pantalla (px CSS) si va en 3D y se ve; si no, null (5.59: los bocadillos). */
  cabeza(clave: string): { x: number; y: number } | null
  /** Vuelve a intentar los modelos que fallaron (volvió la red, terminó de bajarse la caché). */
  reintentarCarga(): void
  calidad(): Calidad
  fijarCalidad(c: Calidad): void
  estadisticas(): Record<string, unknown>
  /** Para `?depurar-mapa`: la calidad, el tope, los fps y el motivo de cada jugador que NO va en 3D. */
  diagnostico(): {
    calidad: Calidad
    tope: number
    fps: number
    motivos: ReadonlyMap<string, MotivoDeRetrato | null>
    tresD: ReadonlySet<string>
    /** 16/12: true = el cuerpo respeta la profundidad de los nodos (queda detrás); false = va entero encima (cruza o está sobre un nodo). */
    respetaNodo: Record<string, boolean>
    /** 16/12: la escala con que se pinta cada cuerpo (0-1) y su mezcla con el retrato: la misma curva para todos. */
    crece: Record<string, number>
    /** 29/12: dónde se le ha dicho a la capa que está cada uno: [lat, lon, cota del suelo o null, 1 si se está yendo]. */
    sitios: Record<string, (number | null)[]>
    /** 16/12: lo que mira el cambio único a cuerpos (candidatos a la vista, cuerpos listos, figuras por hornear). */
    espera: Record<string, number>
  }
  /** Los personajes de los jugadores a la vista cuyo modelo aún no está en memoria (para el botón del panel de depuración). */
  modelosQueFaltan(): Aspecto['mx'][]
  /** Los que ya se intentaron leer de la caché del móvil y NO están (ni se están cargando): lo que enseña el aviso del mapa. */
  modelosPerdidos(): Aspecto['mx'][]
  /** Tras bajar modelos desde el panel: olvida los fallos y pide un fotograma (la capa los vuelve a pedir, por la cola de siempre). */
  alTerminarDeBajarModelos(): Promise<void>
  /** Suelta materiales, esqueletos y aros de todos (al quitar la capa: revisión 19/10 de batería, era una fuga). */
  liberar(): void
}

/** Lo que mira a la cámara quien tocas: lo que dura su gesto (unos 2 s); luego vuelve a su rumbo y el mapa se queda quieto. */
const MIRAR_AL_TOQUE_MS = 2200
/** 28/12: lo que mira al nodo, a la foto o a quien le hizo un gesto suelto. */
const ATENDER_MS = 9000
/** 02/01: por debajo de este giro (rad) el cuerpo no se mueve: el motor lo haría resbalando, sin pasos. Lo pone el cuello, que llega a 0,9. */
const GIRO_CON_PASOS = 0.35
/** Hasta dónde (en altos del cuerpo) se vuelve la cabeza de los de al lado hacia quien habla. */
const OYE_LA_CHARLA = 5
/** Hasta aquí (rad) no hace falta volver el cuerpo hacia quien se mira: basta la cabeza. */
const GIRO_DE_CABEZA = 0.45
/** Lo que tarda en darse por aludido quien oye que le hablan. */
const REACCION_MS = 350
/** 16/12: cada cuánto se vuelve a pedir la cota del terreno a quien ya tiene una, se pinte o no (ver `cotaDelRelieve`). */
const COTA_LEJANA_MS = 2000
/** 29/12: cuántos cuerpos se tienen montados aunque no se vean (los más cercanos). Una partida son 8-15 móviles. */
const CUERPOS_MONTADOS = 16
/** 29/12: un modelo que lleva esto leyéndose se da por perdido: esa persona sale con el cuerpo de repuesto en vez de no salir (si llega, se rehace con el suyo). */
const LECTURA_ETERNA_MS = 8000
/** 24/11: lo más que avanza el fundido cuerpo/retrato en un fotograma (ver `pasoDeMezcla`): ~6 fotogramas como poco. */
const MS_MAX_POR_FOTOGRAMA_DE_FUNDIDO = 40

export function crearComplementoDeAvatares(opciones: OpcionesDeAvatares): ComplementoDeAvatares {
  const grupo = new THREE.Group()
  grupo.name = 'avatares'
  const entradas = new Map<string, Entrada>()
  let enTresD: Set<string> = new Set()
  /** 23/11: quiénes van con cuerpo completo (los demás son 3D baratos: ver `tratoDelCuerpo`). */
  let completos: Set<string> = new Set()
  /** 14/12: desde cuándo la vista pide cuerpos sin enseñarlos aún (esperando modelos o montándolos: ver `modelosDeLaVista`); NaN = no espera. */
  let esperaDesde = Number.NaN
  // 05/11: en modo ahorro de batería, calidad baja (20 fotogramas/s andando en vez de 30) y sin que el medidor la suba.
  let enAhorro = typeof window !== 'undefined' && ahorroActivo(window.localStorage)
  let calidad: Calidad = opciones.calidad ?? (enAhorro ? 'baja' : calidadInicial(entornoDelMovil()))
  // El medidor guarda la calidad de este móvil SIN ahorro: a esa se vuelve cuando el ahorro se quita.
  const gobernador = new GobernadorDeCalidad(opciones.calidad ?? calidadInicial(entornoDelMovil()))
  const vigilanteDeFps = new VigilanteDeFps()
  // 27/12: si el ahorro cambia con el mapa abierto, se nota ya; al quitarlo, vuelve la del medidor.
  const alCambiarElAhorro = () => {
    enAhorro = ahorroActivo(window.localStorage)
    calidad = enAhorro ? 'baja' : gobernador.calidad
    opciones.pedirFotograma()
  }
  if (typeof window !== 'undefined') window.addEventListener(EVENTO_AHORRO, alCambiarElAhorro)
  // 22/11: menos cuerpos animados mientras el hilo principal vaya ahogado (ver `TopePorTareasLargas`).
  const topePorLargas = new TopePorTareasLargas()
  let observadorDeLargas: PerformanceObserver | null = null
  try {
    observadorDeLargas = new PerformanceObserver((l) => {
      for (const t of l.getEntries()) topePorLargas.anotar(t.duration)
    })
    observadorDeLargas.observe({ type: 'longtask' })
  } catch {
    observadorDeLargas = null
  }
  // Las imágenes fijas de otra apertura: con ellas no hace falta montar a nadie para su foto.
  void cargarFotosGuardadas()
  let hayAlgunoVisible = false
  /** Se horneó una imagen fija en este fotograma: la capa tiene que pintar (y dejar el contexto como lo espera MapLibre). */
  let hornoEnEsteFotograma = false
  let hayMovimiento = false
  let construcciones = 0
  let ultimaConstruccion = 0
  let ultimoCosteMs = 0
  let fotogramas = 0
  let indiceFestejo = 0
  /** Lo que se le pidió esperar al mapa antes de este fotograma (el medidor mide el exceso sobre esto). */
  const TIC_DE_PANTALLA_MS = 17
  let esperaPedida = 0
  /** Desde cuándo nadie anda ni hace un gesto (revisión 19/10 de batería: ver `esperaHastaElSiguiente`). */
  let quietoDesde = 0
  const intentando = new Set<string>()
  /** Último error de carga por personaje y desde cuándo se está cargando (diagnóstico). */
  const ultimoError = new Map<string, string>()
  const cargandoDesde = new Map<string, number>()
  /** FPS suavizados (diagnóstico). */
  let fpsMedios = 0
  const reducido = (() => {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch {
      return false
    }
  })()

  /** El modelo de este personaje: en memoria, o se pide a la caché del móvil (nunca a la red). */
  function disponible(mx: Aspecto['mx']): boolean {
    if (personajePreparado(mx)) return true
    if (!intentando.has(mx) && !seIntentoCargar(mx)) {
      intentando.add(mx)
      cargandoDesde.set(mx, performance.now())
      ultimoError.delete(mx)
      leerPersonaje(mx)
        .catch((e) => {
          // Sin el modelo en el móvil el jugador se queda con su retrato; el motivo queda en la consola.
          ultimoError.set(mx, e instanceof Error ? e.message : String(e))
          console.warn('avatares:', e instanceof Error ? e.message : e)
        })
        .finally(() => {
          intentando.delete(mx)
          cargandoDesde.delete(mx)
          // Los demás esperaban turno: su reloj, desde ahora.
          for (const k of cargandoDesde.keys()) cargandoDesde.set(k, performance.now())
          // Ya está (o ya no hay remedio): que el siguiente fotograma lo recoja.
          opciones.pedirFotograma()
        })
    }
    return false
  }
  let pendienteConstruir = false
  /** Hasta que están montados los primeros: bajo la pantalla de carga el mapa está en pausa y se quedaban a medias. */
  let primeraTanda = true

  function crearEntrada(j: JugadorAvatar): Entrada {
    const holder = new THREE.Group()
    holder.matrixAutoUpdate = false
    holder.visible = false
    holder.add(crearSombra())
    grupo.add(holder)
    return {
      clave: j.clave,
      jugador: j,
      aspecto: null,
      claveAspecto: '',
      holder,
      aro: null,
      aroColor: '',
      avatar: null,
      muestras: [],
      elevacion: Number.NaN,
      elevacionEn: 0,
      acumulado: 0,
      fotograma: 0,
      vistaEn: 0,
      ultimoRumbo: null,
      andando: false,
      marcha: { marcha: 'quieto', rapidaDesde: Number.NaN },
      ratos: { andaDesde: Number.NaN, en: 0, vez: 0, alPararse: false },
      estabaVisible: false,
      respetaNodo: true,
      crece: 0,
      ordenNodo: '',
      apareceEn: 0,
      creadaEn: performance.now(),
      saleEn: 0,
      mezcla: 0,
      cuerpo: 0,
      pantalla: null,
      ultimoGesto: 0,
      dibujado: null,
      mirarHasta: 0, mirarA: null, mirarDesde: 0, ojosHasta: 0, ojosA: 0, dice: null,
      costeMs: 0,
      motivo: null,
      sinCotaDesde: 0,
      foto: null,
      malla: 'completa',
      estable: 0,
      fotoAspecto: '',
      cuerpoEn: 0,
      compilando: null,
      ensayado: false,
      conRepuesto: false,
    }
  }

  /**
   * 22/11 (r2): los programas de un cuerpo recién montado, pedidos al momento y compilados en segundo plano
   * (KHR_parallel_shader_compile): antes se compilaban al pintarlo por primera vez, con el mapa parado ese fotograma.
   * Igual que los pinta la capa: a su objetivo (sin pasar a sRGB, como decide `getParameters` de three.js) y con las
   * luces de su escena. Hasta que estén, se sigue viendo lo que había (su imagen fija o su retrato). Sin la extensión no
   * se sabe cuándo terminan: como antes.
   */
  function compilarEnSegundoPlano(renderer: THREE.WebGLRenderer, raiz: THREE.Object3D): Entrada['compilando'] {
    const escena = grupo.parent
    if (!(escena instanceof THREE.Scene) || !renderer.extensions.has('KHR_parallel_shader_compile')) return null
    const previo = renderer.getRenderTarget()
    objetivoDeCompilar ??= new THREE.WebGLRenderTarget(1, 1)
    renderer.setRenderTarget(objetivoDeCompilar)
    try {
      return { pendientes: renderer.compile(raiz, camaraDeCompilar, escena), desde: performance.now() }
    } catch {
      return null
    } finally {
      renderer.setRenderTarget(previo)
    }
  }

  /** Los programas de un cuerpo que aún no se ve (three compila sólo lo visible: lo está un instante), y su ensayo cuando estén. */
  function pedirSusProgramas(e: Entrada, renderer: THREE.WebGLRenderer): void {
    const visible = e.holder.visible
    e.holder.visible = true
    e.compilando = compilarEnSegundoPlano(renderer, e.holder)
    e.holder.visible = visible
    e.ensayado = false
  }

  /** ¿Ya tiene su cuerpo todos sus programas (o se cansó de esperar)? */
  function cuerpoCompilado(e: Entrada, renderer: THREE.WebGLRenderer, ahora: number): boolean {
    const c = e.compilando
    if (!c) return true
    for (const m of c.pendientes) {
      const programa = (renderer.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram
      if (!programa || programa.isReady()) c.pendientes.delete(m)
    }
    if (c.pendientes.size === 0 || ahora - c.desde > ESPERA_DE_COMPILAR_MS) e.compilando = null
    return e.compilando === null
  }

  /** 29/12: dibuja su cuerpo una vez donde no se ve (ver `objetivoDeEnsayo`). La capa pinta en este fotograma y deja el contexto como lo espera MapLibre. */
  function ensayar(e: Entrada, renderer: THREE.WebGLRenderer): void {
    e.ensayado = true
    const escena = grupo.parent
    if (!(escena instanceof THREE.Scene)) return
    for (const o of escena.children) if ((o as THREE.Light).isLight) o.layers.enable(CAPA_DE_ENSAYO)
    const fantasmas = e.avatar ? fantasmasDe(e.avatar.root) : []
    const antes = { visible: e.holder.visible, fantasmas: fantasmas.map((f) => f.visible) }
    e.holder.visible = true
    for (const f of fantasmas) f.visible = true
    e.holder.traverse((o) => o.layers.enable(CAPA_DE_ENSAYO))
    objetivoDeEnsayo ??= new THREE.WebGLRenderTarget(4, 4, { samples: 4, depthBuffer: true, stencilBuffer: true, colorSpace: THREE.SRGBColorSpace })
    renderer.resetState()
    const previo = renderer.getRenderTarget()
    renderer.setRenderTarget(objetivoDeEnsayo)
    try {
      renderer.render(escena, camaraDeEnsayo)
    } finally {
      renderer.setRenderTarget(previo)
      e.holder.visible = antes.visible
      fantasmas.forEach((f, i) => (f.visible = antes.fantasmas[i]))
      e.holder.traverse((o) => o.layers.disable(CAPA_DE_ENSAYO))
    }
    hornoEnEsteFotograma = true
  }

  /**
   * Su imagen fija lista para pintar (la hornea si hace falta y `puedeHornear`: como mucho una por fotograma).
   * Devuelve false si aún no está.
   */
  function prepararFoto(e: Entrada, renderer: THREE.WebGLRenderer, puedeHornear: boolean): boolean {
    const clave = claveDeAspecto(e.jugador.aspecto)
    if (e.foto && e.fotoAspecto === clave && hayFotoDe(renderer, e.jugador.aspecto)) return true
    if (!hayFotoDe(renderer, e.jugador.aspecto) && !hayFotoGuardada(e.jugador.aspecto) && !puedeHornear) return false
    const material = materialDeFoto(renderer, e.jugador.aspecto)
    if (!e.foto) {
      e.foto = new THREE.Mesh(geometriaFoto, material)
      e.foto.name = 'foto-personaje'
      e.foto.visible = false
      e.holder.add(e.foto)
    } else e.foto.material = material
    e.fotoAspecto = clave
    // 25/11 (el organizador): el aro sólo bajo TU cuerpo (para saber cuál eres); los demás, sólo el cuerpo.
    if (!e.aro && e.jugador.esYo) {
      e.aro = crearAro(e.jugador.color, true)
      e.aroColor = e.jugador.color
      e.holder.add(e.aro)
    }
    return true
  }

  function quitarModelo(e: Entrada) {
    if (!e.avatar) return
    liberarAvatar(e.avatar)
    e.avatar = null
    e.claveAspecto = ''
  }

  function descartar(e: Entrada) {
    quitarModelo(e)
    e.foto?.removeFromParent()
    e.foto = null
    if (e.aro) {
      ;((e.aro.children[0] as THREE.Mesh).material as THREE.Material).dispose()
      e.aro.removeFromParent()
      e.aro = null
    }
    grupo.remove(e.holder)
    entradas.delete(e.clave)
  }

  function construir(e: Entrada) {
    quitarModelo(e)
    const av = crearAvatarMapa(e.jugador.aspecto)
    av.desfasarReposo(desfaseDeReposo(e.clave))
    // 25/10: tú también en la primera pasada, con profundidad. En la segunda (encima de todo) se te veía de pie
    // sobre el cubo o el poste de un nodo que tenías DELANTE (el organizador: «personajes encima de nodo... mal»).
    if (av.blob) av.blob.visible = false // la del mapa es la de `crearSombra`
    e.holder.add(av.root)
    if (!e.aro && e.jugador.esYo) {
      e.aro = crearAro(e.jugador.color, true)
      e.aroColor = e.jugador.color
      e.holder.add(e.aro)
    }
    e.avatar = av
    // sus fantasmas ya, para que sus programas se compilen con los del cuerpo
    fantasmasDe(av.root)
    e.ensayado = false
    e.malla = 'completa'
    e.estable = 0
    e.aspecto = e.jugador.aspecto
    e.claveAspecto = claveDeAspecto(e.jugador.aspecto)
    construcciones += 1
    ultimaConstruccion = performance.now()
  }

  /**
   * 16/12: `encima` = pintar ANTES de las siluetas de los nodos (renderOrder -100, ver ocultarTrasNodos.ts): el cuerpo no las respeta y va entero encima (y deja su marca).
   * Si no, después: el nodo le tapa por profundidad. Sólo se toca el árbol al cambiar de lado o de modelo.
   */
  function ordenarFrenteANodos(e: Entrada, encima: boolean) {
    const firma = `${encima ? 1 : 0}|${e.avatar?.root.uuid ?? ''}|${e.malla}|${e.foto ? 1 : 0}|${e.aro ? 1 : 0}`
    if (e.ordenNodo === firma) return
    e.ordenNodo = firma
    e.holder.traverse((o) => {
      if (o.userData.esFantasma) return
      o.userData.ordenBase ??= o.renderOrder
      o.renderOrder = (o.userData.ordenBase as number) + (encima ? -1000 : 0)
      // lo transparente (la sombra del suelo, el aro, los brillos) se pinta al final y no tapa a nadie
      const m = (o as THREE.Mesh).material as THREE.Material | undefined
      if (m && !m.transparent) marcarDelante(o, encima)
    })
  }

  /** No se pinta este fotograma. `mezcla`: cuánto se apaga además su retrato (ver `sinRetrato` en `alRenderizar`). */
  function ocultar(e: Entrada, mezcla = 0) {
    e.crece = 0
    e.holder.visible = false
    // 22/11 (r2): oculto, three.js no tiene por qué rehacer las matrices de su esqueleto (lo hace aunque no se pinte).
    e.holder.matrixWorldAutoUpdate = false
    e.estable = 0
    e.estabaVisible = false
    e.cuerpo = 0
    if (e.mezcla !== mezcla) {
      e.mezcla = mezcla
      mezclaCambio = true
    }
  }

  let ultimoCtx: ContextoDeFotograma | null = null
  /** Cuándo se pintó el último fotograma (`performance.now()`): un hueco largo es la app en segundo plano. */
  let fotogramaEn = 0
  /** 24/11: alguna mezcla cuerpo/retrato cambió en este fotograma (se avisa al mapa con `alMezclar`). */
  let mezclaCambio = false
  let sinFundidoHastaFotograma = 0
  let esperaConGrupo = true
  let cuerposEnsenados = false
  let cuerposEnCamino = false
  let primerCuerpoEn = Number.NaN
  let listoDesde = Number.NaN
  let espera: Record<string, number> = {}
  const MARGEN_DE_MONTAJE_MS = 500 // tras el primero listo, el resto entra a lo sumo en este tiempo (con el número del grupo a la vista, el doble)
  function alRenderizar(ctx: ContextoDeFotograma) {
    // El sistema se llevó la gráfica y la ha devuelto (volver de la cámara): los cuerpos, a compilar y ensayar otra vez, de uno en uno.
    if (ultimoCtx && ultimoCtx.renderer !== ctx.renderer) {
      for (const e of entradas.values()) if (e.avatar) pedirSusProgramas(e, ctx.renderer)
    }
    ultimoCtx = ctx
    ritmo.enMovimiento = ctx.enMovimiento
    mezclaCambio = false
    const t0 = performance.now()
    // Con lecturas en marcha se pinta varias veces por segundo: si falta un rato, ese rato no cuenta como lectura (`LECTURA_ETERNA_MS`).
    // La que ya se dio por perdida no vuelve a empezar: el grupo entero la esperaría otra vez.
    if (t0 - fotogramaEn > 1000) for (const [mx, d] of cargandoDesde) if (fotogramaEn - d < LECTURA_ETERNA_MS) cargandoDesde.set(mx, t0)
    fotogramaEn = t0
    fotogramas += 1
    // Leer una imagen fija toca el contexto como hornearla: la capa pinta y lo deja como lo espera MapLibre.
    hornoEnEsteFotograma = guardarFotosHorneadas(ctx.renderer, t0)
    // 30/12: si un compañero se cambia de personaje, sigue con el de antes hasta tener leído el nuevo (se quedaba sin cuerpo mientras).
    const lista = opciones.proveedor().map((j) => {
      const e = entradas.get(j.clave)
      const espera = !j.esYo && e?.avatar && e.aspecto && !disponible(j.aspecto.mx) && !seIntentoCargar(j.aspecto.mx)
      return espera && e.aspecto ? { ...j, aspecto: e.aspecto } : j
    })

    // --- altas y bajas ---
    const vivos = new Set<string>()
    let hayAltas = false
    for (const j of lista) {
      vivos.add(j.clave)
      let e = entradas.get(j.clave)
      if (!e) {
        e = crearEntrada(j)
        entradas.set(j.clave, e)
        hayAltas = true
      }
      e.jugador = j
      e.saleEn = 0
    }
    // 29/12: para leerlos ya en la pantalla de carga la próxima vez que se abra la app.
    if (hayAltas) recordarPersonajes([...lista].sort((a, b) => Number(b.esYo) - Number(a.esYo)).map((j) => j.aspecto.mx))
    // Quien deja de estar: si se veía en 3D se encoge (~0,2 s) y luego se quita; si no, se quita ya.
    for (const e of [...entradas.values()]) {
      if (vivos.has(e.clave)) continue
      if (e.saleEn === 0 && e.avatar && e.holder.visible && !reducido) e.saleEn = ctx.ahora
      if (e.saleEn === 0 || ctx.ahora - e.saleEn >= SALIDA_MS) descartar(e)
    }

    // --- quién va en 3D ---
    const permitido = formaQuePermiteTresD(ctx.zoom, (ctx.inclinacion * 180) / Math.PI, opciones.vista3D?.())
    const centro = ctx.mapa.getCenter()
    const vista = ctx.conTerreno ? ctx.mapa.getBounds() : null
    // Dónde cae cada uno en pantalla: lo que se sale del mapa no ocupa plaza, y quien caería
    // encima de otro cuerpo se queda en retrato (ver `elegirEnTresD`).
    const lienzo = ctx.mapa.getCanvas()
    const ancho = lienzo.clientWidth
    const alto = lienzo.clientHeight
    // 11/11: los del abanico no se pintan: que no gasten plaza de cuerpo animado (van los últimos del orden). Siguen
    // contando como personaje para el mapa, que los sigue midiendo en el reparto.
    const ocultos = opciones.ocultos?.() ?? new Set<string>()
    const cands: CandidatoLod[] = []
    const porCargar: { mx: Aspecto['mx']; distancia: number; esYo: boolean }[] = []
    const dentro = new Set<string>()
    const modelos: ModeloEnLaVista[] = []
    const incl = (ctx.inclinacion * 180) / Math.PI
    if (permitido) {
      for (const j of lista) {
        const e = entradas.get(j.clave)
        /**
         * 15/12 (banco con los cuerpos reales y relieve a 300 m): la cota ANTES de mirar si cae en pantalla. Antes se proyectaba a 0 m
         * quien aún no la tenía, caía fuera (a z19 inclinado, 300 m de desnivel son miles de px) y se saltaba antes de pedírsela: se
         * quedaba en retrato para siempre («fuera de pantalla») junto a tu cuerpo. Sin la suya, la del centro del mapa.
         */
        // 16/12: el 0 de MapLibre sin tesela de relieve no es cota (`cotaDelRelieve`), y también a quien no se pinta se le vuelve a
        // pedir cada `COTA_LEJANA_MS`: un jugador lejano se quedaba a 0 m para siempre (sin pintarse, nadie se la volvía a pedir).
        if (e && ctx.conTerreno && ctx.ahora - e.elevacionEn > (Number.isFinite(e.elevacion) ? COTA_LEJANA_MS : 250)) {
          e.elevacionEn = ctx.ahora
          const el = cotaDelRelieve(ctx.mapa, j.lon, j.lat, e, ctx.ahora, vista)
          if (el !== null) {
            e.elevacion = el
            e.sinCotaDesde = 0
          }
        }
        const cotaProvisional = ctx.conTerreno && e && !Number.isFinite(e.elevacion) ? ctx.mapa.queryTerrainElevation(centro) : null
        /**
         * 22/11: en pantalla con la matriz de la capa y la cota ya guardada (0 si aún no se sabe), no con `map.project`:
         * con relieve, cada `project` consulta la cota del terreno (~3 % del hilo principal con 15 jugadores, CPU ×4).
         */
        const sitio = maplibregl.MercatorCoordinate.fromLngLat(
          [j.lon, j.lat],
          ctx.conTerreno && e && Number.isFinite(e.elevacion) ? e.elevacion : typeof cotaProvisional === 'number' && Number.isFinite(cotaProvisional) ? cotaProvisional : 0
        )
        _v.set(sitio.x - ctx.origen.x, sitio.y - ctx.origen.y, sitio.z, 1).applyMatrix4(ctx.proyeccion)
        const p =
          _v.w > 0
            ? { x: (0.5 + _v.x / _v.w / 2) * ancho, y: (0.5 - _v.y / _v.w / 2) * alto }
            : { x: Number.NEGATIVE_INFINITY, y: Number.NEGATIVE_INFINITY }
        const enPantalla = !(p.x < -0.1 * ancho || p.x > 1.1 * ancho || p.y < -0.1 * alto || p.y > 1.2 * alto)
        if (!j.esYo && !enPantalla) continue
        dentro.add(j.clave)
        // La cota del terreno ya aquí: quien no la tiene no puede pintarse y NO debe gastar una plaza del tope
        // (antes se quedaba su retrato, sin cuerpo, y además ocupaba hueco). Pasado un segundo sin cota (el relieve
        // de ese punto no está cargado) se usa la del centro del mapa, y se corrige sola cuando llegue la buena.
        let cota = true
        if (e && ctx.conTerreno && !Number.isFinite(e.elevacion)) {
          const el = cotaDelRelieve(ctx.mapa, j.lon, j.lat, e, ctx.ahora, vista)
          if (el !== null) {
            e.elevacion = el
            e.elevacionEn = ctx.ahora
            e.sinCotaDesde = 0
          } else {
            if (e.sinCotaDesde === 0) e.sinCotaDesde = ctx.ahora
            const repuesto = ctx.mapa.queryTerrainElevation(centro)
            if (ctx.ahora - e.sinCotaDesde > 1000 && !j.esYo) {
              e.elevacion = typeof repuesto === 'number' && Number.isFinite(repuesto) ? repuesto : 0
              e.elevacionEn = ctx.ahora
            } else cota = false
          }
        }
        // Distancia en PANTALLA al centro del mapa (a quien se mira): la misma para todos.
        const distancia = !j.esYo && ocultos.has(j.clave) ? Infinity : Math.hypot(p.x - ancho / 2, p.y - alto / 2)
        // 12/12: los modelos que faltan se piden después, por orden de cercanía (`ordenDeCarga`), no por el de la lista.
        const cargado = cota && personajePreparado(j.aspecto.mx)
        const mx = j.aspecto.mx
        if (cota && !cargado) porCargar.push({ mx, distancia, esYo: j.esYo })
        if (e && cargado) e.conRepuesto = false
        const perdido = e?.conRepuesto || t0 - (cargandoDesde.get(mx) ?? Number.NaN) > LECTURA_ETERNA_MS || (cota && !intentando.has(mx) && seIntentoCargar(mx))
        // Mirando a otros lejos de ti, tu modelo no les hace esperar.
        if (cargado || enPantalla) modelos.push({ clave: j.clave, esYo: j.esYo, mx, estado: cargado ? 'listo' : perdido ? 'fallo' : 'cargando' })
        cands.push({
          clave: j.clave,
          esYo: j.esYo,
          distancia,
          disponible: cargado,
          // 23/11: la histéresis ahora es la de cuerpo COMPLETO (todos van en 3D): que no parpadeen al cruzarse dos distancias.
          yaEnTresD: completos.has(j.clave),
          seMueve: e?.andando === true,
        })
      }
    }
    for (const mx of ordenDeCarga(porCargar) as Aspecto['mx'][]) disponible(mx)
    /**
     * 14/12 (iPhone: «si pongo 3D, el suyo sigue en 2D»): UN modo para toda la vista (`modelosDeLaVista`): nadie cede su cuerpo, quien no
     * tiene su modelo lleva el de repuesto con su ropa, y al entrar se espera a tener los cuerpos de todos (`ensenarCuerpos`).
     */
    const yaConCuerpos = enTresD.size > 0
    cuerposEnCamino = permitido && modelos.some((m) => m.estado !== 'fallo')
    if (!permitido || yaConCuerpos) esperaDesde = Number.NaN
    else if (Number.isNaN(esperaDesde)) esperaDesde = ctx.ahora
    const esperaMs = Number.isNaN(esperaDesde) ? 0 : ctx.ahora - esperaDesde
    const vistaDeModelos = modelosDeLaVista({ permitido, jugadores: modelos, esperaMs, yaConCuerpos, conGrupo: opciones.conGrupo?.() })
    for (let i = 0; i < cands.length; i += 1) {
      const mx = vistaDeModelos.repuesto.get(cands[i].clave)
      cands[i] = { ...cands[i], disponible: vistaDeModelos.construir && (cands[i].disponible || mx !== undefined) }
      const e = mx !== undefined ? entradas.get(cands[i].clave) : undefined
      if (e) {
        e.jugador = { ...e.jugador, aspecto: { ...e.jugador.aspecto, mx: mx as Aspecto['mx'] } }
        e.conRepuesto = true
      }
    }
    // Sin su modelo y sin ninguno que prestarle: su retrato es lo único que hay de él.
    const sinRemedio = new Set(modelos.filter((m) => m.estado === 'fallo' && !vistaDeModelos.repuesto.has(m.clave)).map((m) => m.clave))
    // 20/11: el ahorro de batería baja los fotogramas, NO cuántos cuerpos (con el tope de 3 de 'baja' el 4.º compañero pasaba a
    // cartel que mira siempre a la cámara y giraba con la vista): el tope en ahorro es el de 'media'.
    const calidadDelTope = enAhorro && calidad === 'baja' ? 'media' : calidad
    const sel = elegirEnTresD(cands, calidadDelTope, topePorLargas.tope(TOPE_DE_AVATARES[calidadDelTope], ctx.ahora))
    const porTope = new Set(sel.porTope)
    const baratos = new Set(sel.baratos)
    completos = new Set(sel.tresD.filter((c) => !baratos.has(c)))
    // --- diagnóstico: por qué cada uno va o no en 3D (sólo se lee con `?depurar-mapa`) ---
    for (const j of lista) {
      const e = entradas.get(j.clave)
      if (!e) continue
      const mx = j.aspecto.mx
      const modelo: EstadoDelModelo = personajePreparado(mx)
        ? 'listo'
        : intentando.has(mx)
          ? 'cargando'
          : seIntentoCargar(mx)
            ? (ultimoError.get(mx) ?? '').includes('no está en el móvil')
              ? 'no_esta'
              : 'fallo'
            : 'pendiente'
      e.motivo = motivoDeRetrato({
        tienePosicion: true,
        presencia: 'live',
        agrupado: false,
        zoomAlto: ctx.zoom >= ZOOM_MINIMO_CUERPOS,
        inclinado: incl >= INCLINACION_MINIMA_GRADOS,
        dentroDePantalla: dentro.has(j.clave),
        modelo,
        elegido: !porTope.has(j.clave),
        cotaConocida: !ctx.conTerreno || Number.isFinite(e.elevacion),
      })
    }
    const rango = new Map(sel.tresD.map((c, i) => [c, i]))

    // --- construir lo que falte (uno por fotograma, sin atropellar un gesto del mapa) ---
    let construido = false
    if (construcciones > 0 && !pendienteConstruir && intentando.size === 0 && entradas.size > 1) primeraTanda = false
    pendienteConstruir = false
    for (const clave of sel.tresD) {
      const e = entradas.get(clave) as Entrada
      const hayQueRehacer = !e.avatar || e.claveAspecto !== claveDeAspecto(e.jugador.aspecto)
      if (!hayQueRehacer) continue
      if (construido || (!e.jugador.esYo && e.avatar && ctx.ahora - ultimaConstruccion < 250)) {
        pendienteConstruir = true
        continue
      }
      // Quien ya se ve con su cuerpo (lo rehace un cambio de aspecto) no espera: un retrato en medio sería un parpadeo.
      const yaConCuerpo = enTresD.has(e.clave) && e.estabaVisible && !e.foto?.visible
      construir(e)
      e.ensayado = yaConCuerpo
      e.compilando = yaConCuerpo ? null : compilarEnSegundoPlano(ctx.renderer, e.holder)
      construido = true
    }
    // 21/12 (el dueño, iPhone: «de 2D a 3D aparecen de golpe»): los cuerpos se montan ANTES de verse, sin pintarlos y con sus programas en segundo plano.
    // 29/12 («tardan 10-15 segundos y aparecen todos de golpe»): TODOS, en cualquier vista, a cualquier zoom y también con el ahorro (es trabajo de una
    // vez); el tuyo primero y los demás por cercanía. Antes sólo los seis más cercanos, desde z14, y los modelos en el orden de la lista.
    {
      const kLon = Math.cos((centro.lat * Math.PI) / 180)
      const lejania = (j: JugadorAvatar) => (j.esYo ? -1 : Math.hypot((j.lon - centro.lng) * kLon, j.lat - centro.lat))
      const cerca = lista.filter((j) => !ocultos.has(j.clave)).sort((a, b) => lejania(a) - lejania(b)).slice(0, CUERPOS_MONTADOS)
      let falta = false
      for (const j of cerca) {
        const e = entradas.get(j.clave)
        if (!e) continue
        e.vistaEn = ctx.ahora
        // (de quien la vista ya pide el cuerpo se ocupa el bucle de arriba)
        if (rango.has(j.clave) || (e.avatar && e.claveAspecto === claveDeAspecto(j.aspecto))) continue
        if (!disponible(j.aspecto.mx)) continue
        falta = true
        if (construido || ctx.ahora - ultimaConstruccion < (ctx.enMovimiento ? 400 : 120)) continue
        construir(e)
        pedirSusProgramas(e, ctx.renderer)
        construido = true
      }
      if (falta) pendienteConstruir = true
    }
    // 7/11: las imágenes fijas de los que se quedan fuera del tope (una horneada por fotograma, y no a la vez que un cuerpo).
    let horneada = construido
    for (const clave of sel.porTope) {
      const e = entradas.get(clave)
      if (!e) continue
      const yaEstaba = hayFotoDe(ctx.renderer, e.jugador.aspecto) || hayFotoGuardada(e.jugador.aspecto)
      if (prepararFoto(e, ctx.renderer, !horneada)) {
        if (!yaEstaba) horneada = hornoEnEsteFotograma = true
      } else pendienteConstruir = true
    }
    // 14/12: los cuerpos se enseñan todos a la vez, cuando están montados y compilados (o pasada la espera).
    const montados = sel.tresD.every((clave) => {
      const e = entradas.get(clave)
      return Boolean(e?.avatar && e.compilando === null && e.ensayado && e.claveAspecto === claveDeAspecto(e.jugador.aspecto))
    })
    // 16/12 (iPhone 6.12.61: «el 13 no pasa a cuerpos»): una vez dado el cambio, se queda dado (si no, al caer la calidad o desmontar uno, volvía a «esperar»)
    const ensena = ensenarCuerpos({ ...vistaDeModelos, yaConCuerpos, montados, esperaMs, conGrupo: opciones.conGrupo?.() }) || (permitido && cuerposEnsenados && vistaDeModelos.construir)
    if (vistaDeModelos.construir && !ensena) pendienteConstruir = true

    // --- colocar y animar ---
    /**
     * Todo lo de un jugador cambia JUNTO y en el mismo fotograma: su cuerpo 3D (con su aro y su sombra) aquí, y su
     * retrato, su aro de símbolo y su aura en el mapa (estado `tresD` de su punto, ver `alCambiar`). El mapa aplica
     * ese estado en su SIGUIENTE fotograma, así que aquí el cuerpo sigue lo que ya se publicó: quien entra en 3D
     * aparece un fotograma después de pedirlo, y quien sale se sigue pintando ese fotograma. Así nunca queda un
     * halo sin jugador ni un jugador repetido.
     */
    const ahoraEn3D = new Set<string>()
    /**
     * 29/12 (el dueño: «se veían 2 personajes en 2D y de repente aparecieron todos»): con los cuerpos ya puestos, en la vista 3D NADIE sale en plano. Quien aún
     * no tiene el suyo (se lee, se monta) no se ve y entra creciendo en cuanto está; quien queda fuera de la pantalla sigue siendo cuerpo, y al mover el mapa
     * está donde estaba. TÚ sí: tu retrato sigue hasta tener tu cuerpo.
     */
    const vistaDeCuerpos = permitido && cuerposEnsenados
    /** Cuántos cuerpos se piden y ya están en su sitio (los que cuentan para dar el cambio por hecho), y cuántos caen fuera de la pantalla (no se esperan). */
    let colocados = 0
    let fueraDeVista = 0
    const sinRetrato = (e: Entrada, conCuerpo: boolean) => {
      ahoraEn3D.add(e.clave)
      ocultar(e, conCuerpo ? 1 : pasoDeMezcla(e.mezcla, 1, Math.min(MS_MAX_POR_FOTOGRAMA_DE_FUNDIDO, ctx.dt * 1000), reducido || fotogramas < sinFundidoHastaFotograma))
      if (conCuerpo) e.cuerpo = 1
      if (e.mezcla < 1) hayMovimiento = true
    }
    let esperaFoto = 0
    let ensayos = 0
    hayAlgunoVisible = false
    const despierto = hayMovimiento || ctx.enMovimiento
    hayMovimiento = false
    const escalaZoom = alturaVirtualM(ctx.zoom, centro.lat) / ESTATURA_REAL_M
    for (const e of entradas.values()) {
      const i = rango.get(e.clave)
      const j = e.jugador
      const saliendo = e.saleEn > 0
      // 7/11: fuera del tope, su imagen fija (en cuanto está horneada; mientras, su retrato).
      const comoFoto =
        i === undefined && porTope.has(e.clave) && !saliendo && e.foto !== null && e.fotoAspecto === claveDeAspecto(j.aspecto)
      const quiere = (i !== undefined || comoFoto) && !saliendo && ensena
      // 24/11: quien deja de ir en 3D sigue pintándose mientras se funde con su retrato (`mezcla` > 0), en el mismo sitio.
      const fundiendose = !quiere && !saliendo && (e.mezcla > 0 || e.cuerpo > 0)
      const pinta = quiere || saliendo || fundiendose || enTresD.has(e.clave)
      // 22/11 (r2): su cuerpo recién montado, sin sus programas todavía: sigue como estaba (ver `compilarEnSegundoPlano`).
      let cuerpoListo = cuerpoCompilado(e, ctx.renderer, ctx.ahora)
      if (cuerpoListo && e.avatar && !e.ensayado) {
        // uno por fotograma y, si aún no hace falta, con el mapa quieto
        if (ensayos === 0 && (permitido || !ctx.enMovimiento)) {
          ensayos += 1
          ensayar(e, ctx.renderer)
        } else cuerpoListo = false
      }
      if (!cuerpoListo) pendienteConstruir = true
      // Quien sale (o deja de ir en 3D) se pinta un fotograma más como estaba.
      const usaFoto = comoFoto || ((!quiere || !cuerpoListo) && e.foto !== null && e.foto.visible)
      const sinCuerpo = usaFoto ? !e.foto : !e.avatar || !cuerpoListo
      if (vistaDeCuerpos && !saliendo && !j.esYo && !ocultos.has(e.clave) && !sinRemedio.has(e.clave) && (!quiere || sinCuerpo)) {
        sinRetrato(e, !sinCuerpo && !dentro.has(e.clave))
        continue
      }
      if (!pinta || sinCuerpo) {
        ocultar(e)
        continue
      }
      if (e.avatar) e.avatar.root.visible = !usaFoto
      if (e.foto) e.foto.visible = usaFoto
      // La cota del terreno, como los nodos: al instante si no se conoce, y quieto cada medio segundo.
      if (
        ctx.conTerreno &&
        (!Number.isFinite(e.elevacion) || (!ctx.enMovimiento && ctx.ahora - e.elevacionEn > 500))
      ) {
        const el = cotaDelRelieve(ctx.mapa, j.lon, j.lat, e, ctx.ahora, vista)
        if (el !== null) e.elevacion = el
        e.elevacionEn = ctx.ahora
      }
      if (ctx.conTerreno && !Number.isFinite(e.elevacion)) {
        ocultar(e)
        continue
      }
      if (e.aro) {
        const material = (e.aro.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial
        if (e.aroColor !== j.color) {
          e.aroColor = j.color
          material.color.copy(colorDeAro(j.color, j.esYo))
        }
        const opacidad = j.esYo ? OPACIDAD_ARO.yo : j.tenue ? OPACIDAD_ARO.tenue : OPACIDAD_ARO.otros
        if (material.opacity !== opacidad) material.opacity = opacidad
      }
      const k = escalaZoom
      const real = maplibregl.MercatorCoordinate.fromLngLat([j.lon, j.lat], ctx.conTerreno ? e.elevacion : 0)
      const m = real.meterInMercatorCoordinateUnits()
      // Fuera de la pantalla: ni se anima ni se pinta (lo decide su punto real, como su retrato).
      _v.set(real.x - ctx.origen.x, real.y - ctx.origen.y, real.z, 1).applyMatrix4(ctx.proyeccion)
      const fuera = _v.w <= 0 || Math.abs(_v.x / _v.w) > 1.5 || Math.abs(_v.y / _v.w) > 1.6
      if (fuera) {
        if (quiere) fueraDeVista += 1
        if (vistaDeCuerpos && quiere) sinRetrato(e, true)
        else ocultar(e)
        e.acumulado = 0
        continue
      }
      if (quiere) {
        ahoraEn3D.add(e.clave)
        colocados += 1
      }
      // 16/12: fuera del tope y con su figura aún sin hornear: sale como retrato; el cambio único espera a que estén todos (sin retratos mezclados).
      else if (ensena && i === undefined && porTope.has(e.clave) && !saliendo && !comoFoto) esperaFoto += 1
      // En el abanico: sigue siendo personaje para el mapa, pero no se pinta.
      if (!j.esYo && ocultos.has(e.clave)) {
        ocultar(e)
        continue
      }
      // Quien entra en 3D se pinta cuando el mapa ya ha quitado su retrato (siguiente fotograma).
      if (!saliendo && !fundiendose && !enTresD.has(e.clave)) {
        ocultar(e)
        continue
      }
      // 16/12 (el dueño: «mi jugador aparece de golpe cuando amplío de vuelta»): el cambio de una vez (`sinFundidoHasta`) vale para los demás; TÚ siempre
      // entras y sales con el fundido (misma curva y duración), y con tu cuerpo entra y sale el cartel de foto.
      // 24/11: el fundido con su retrato: el cuerpo crece desde sus pies (o encoge hacia ellos) en `FUNDIDO_VISTA_MS`.
      // Avanza con el fotograma, como mucho 40 ms por fotograma: si el móvil se atasca al cambiar de vista (el mapa monta los
      // retratos), el fundido sigue después del atasco en vez de acabarse de golpe durante él.
      const hacia = saliendo || (quiere && !(j.esYo && opciones.conGrupoContigo?.())) ? 1 : 0
      const mezcla = saliendo ? 1 : pasoDeMezcla(e.mezcla, hacia, Math.min(MS_MAX_POR_FOTOGRAMA_DE_FUNDIDO, ctx.dt * 1000), reducido || (fotogramas < sinFundidoHastaFotograma && !j.esYo))
      if (mezcla !== e.mezcla) {
        e.mezcla = mezcla
        mezclaCambio = true
      }
      // 16/12 (el dueño: «al ampliar aparecen todos de golpe»): el cambio grupo -> cuerpos no salta el fundido del CUERPO (sí el del retrato: nunca se ve uno
      // en medio): todos crecen desde sus pies con la misma curva a la vez que el icono del grupo se desvanece, y al revés al alejar.
      const cuerpo = saliendo ? 1 : pasoDeMezcla(e.cuerpo, hacia, Math.min(MS_MAX_POR_FOTOGRAMA_DE_FUNDIDO, ctx.dt * 1000), reducido)
      e.cuerpo = cuerpo
      if (mezcla <= 0 && cuerpo <= 0 && hacia === 0) {
        ocultar(e)
        continue
      }
      if (mezcla < 1 || cuerpo < 1) hayMovimiento = true
      e.holder.visible = true
      e.holder.matrixWorldAutoUpdate = true
      // Sólo crece quien ACABA de llegar (no quien pasa de retrato a 3D al hacer zoom: ese ya se veía, y del
      // mismo tamaño). Quien se va, se encoge.
      const reaparece = !e.estabaVisible
      if (reaparece) e.apareceEn = ctx.ahora - e.creadaEn < 1500 && !reducido ? ctx.ahora : -1e9
      e.estabaVisible = true
      // 16/12 (el dueño, 6.12.63: «los de detrás del nodo deben quedar por detrás, aunque se vea sólo un pie»): el cuerpo NUNCA se oculta por un nodo.
      // Entero detrás de los planos que le tapan, respeta su profundidad (el nodo le tapa píxel a píxel); si algún plano le cruza, va entero encima.
      {
        const tam0 = m * k * (j.escala ?? 1)
        const px0 = real.x - ctx.origen.x
        const py0 = real.y - ctx.origen.y
        _v.set(px0, py0, real.z + ESTATURA_REAL_M * tam0, 1).applyMatrix4(ctx.proyeccion)
        const hy = _v.w > 0 ? (0.5 - _v.y / _v.w / 2) * alto : Number.NaN
        _v.set(px0, py0, real.z, 1).applyMatrix4(ctx.proyeccion)
        let respeta = true
        let tocaNodo = false
        if (rectasDeNodos.length && _v.w > 0 && Number.isFinite(hy)) {
          const fx = (0.5 + _v.x / _v.w / 2) * ancho
          const fy = (0.5 - _v.y / _v.w / 2) * alto
          const semi = 0.5 * Math.abs(fy - hy)
          // 30/12: con el pelo, el sombrero y los tacones pasa de su estatura: sin este margen, al que sólo asomaba por ahí le cortaba la foto sin dejar sombra.
          const caja = { x0: fx - semi, x1: fx + semi, y0: Math.min(hy, fy) - 0.4 * semi, y1: Math.max(hy, fy) }
          respeta = cuerpoRespetaAlNodo(caja, real.x, real.y, Math.sin(ctx.rumbo), -Math.cos(ctx.rumbo), rectasDeNodos, RADIO_CUERPO_M * tam0, e.respetaNodo)
          tocaNodo = cajaTocaNodo(caja, rectasDeNodos)
        }
        e.respetaNodo = respeta
        ordenarFrenteANodos(e, !respeta)
        // 20/12: el fantasma (lo tapado por el nodo, como sombra), sólo si se solapa con un nodo y le queda detrás.
        if (e.avatar) for (const f of fantasmasDe(e.avatar.root)) f.visible = tocaNodo && respeta
      }
      const crece = (saliendo ? factorDeSalida(ctx.ahora - e.saleEn) : factorDeEntrada(ctx.ahora - e.apareceEn)) * Math.max(0.02, curvaDeMezcla(cuerpo))
      e.crece = crece
      if (crece < 1) hayMovimiento = true
      hayAlgunoVisible = true

      // 23/11: el cuerpo va EXACTAMENTE en `dibujo` (j.lat/j.lon, de la fuente de posición: real + apartado del poste, y tú
      // siempre en tu real): esta capa no suma nada y la cámara sólo proyecta. La velocidad se mide con `j.real`.
      const mc = real
      e.dibujado = mc
      const rx = mc.x - ctx.origen.x
      const ry = mc.y - ctx.origen.y

      // Pies y coronilla en pantalla (para saber a quién se toca).
      const tam = m * k * crece * (j.escala ?? 1)
      _v.set(rx, ry, mc.z + ESTATURA_REAL_M * tam, 1).applyMatrix4(ctx.proyeccion)
      const cabezaY = _v.w > 0 ? (0.5 - _v.y / _v.w / 2) * alto : Number.NaN
      _v.set(rx, ry, mc.z, 1).applyMatrix4(ctx.proyeccion)
      const piesX = (0.5 + _v.x / _v.w / 2) * ancho
      const piesY = (0.5 - _v.y / _v.w / 2) * alto
      const delante = _v.w > 0
      // 05/12: y lo que ocupa a lo ancho (brazos, aro del suelo, objetos de mano): con el mapa poco inclinado el aro es más
      // ancho que el cuerpo alto. Con esto la capa pinta sólo el trozo de pantalla donde hay alguien (`zonaEnPantalla`).
      let anchoPx = 0
      if (delante) {
        for (const [dx, dy] of LADOS_DEL_CUERPO) {
          _v.set(rx + dx * tam, ry + dy * tam, mc.z, 1).applyMatrix4(ctx.proyeccion)
          if (_v.w > 0) anchoPx = Math.max(anchoPx, Math.hypot((0.5 + _v.x / _v.w / 2) * ancho - piesX, (0.5 - _v.y / _v.w / 2) * alto - piesY))
          else anchoPx = Number.POSITIVE_INFINITY
        }
      }
      e.pantalla = delante ? { x: piesX, pies: piesY, cabeza: cabezaY, ancho: anchoPx } : null

      _s.makeScale(tam, -tam, tam)
      _colocacion.makeTranslation(rx, ry, mc.z).multiply(_s).multiply(_r)
      // 23/11: quieto y barato (pose congelada) con la MISMA colocación que el fotograma anterior (orbitar, inclinar, mover el mapa
      // no la cambia): ni se rehacen sus 65 huesos ni se suben a la GPU. Se descongela en cuanto algo cambia.
      const igual = _colocacion.equals(e.holder.matrix)
      e.estable = igual ? e.estable + 1 : 0
      if (!igual) {
        e.holder.matrix.copy(_colocacion)
        e.holder.matrixWorldNeedsUpdate = true
      }
      if (usaFoto && e.foto) {
        // 20/11: la imagen fija con el rumbo del MUNDO de su jugador (brújula/GPS, el mismo que el cuerpo), no «de cara a la
        // cámara»: se ve según (rumbo − bearing), limitado, y en espejo si mira de espaldas. No anda ni gesticula.
        const rb = j.esYo ? rumboDelCuerpo({ brujula: brujulaVigente(ctx.ahora), gps: j.rumbo, andando: false, ultimo: e.ultimoRumbo }) : (j.rumbo ?? e.ultimoRumbo)
        if (rb !== null) e.ultimoRumbo = rb
        const cartel = orientacionDelCartel(rb, ctx.rumbo)
        e.foto.rotation.y = cartel.rotY
        e.foto.scale.x = cartel.espejo ? -1 : 1
        continue
      }
      e.cuerpoEn = ctx.ahora

      // Velocidad por desplazamiento neto en la ventana (metros de su punto real).
      // 20/11: con la posición REAL (no la apartada: el apartado se reescala con el zoom y parecía que andaba).
      const sitioReal = j.real ? maplibregl.MercatorCoordinate.fromLngLat([j.real.lon, j.real.lat]) : real
      // (y con SU escala: dividir por la `m` del punto apartado inventaba metros al cambiar el apartado de latitud)
      const mReal = sitioReal.meterInMercatorCoordinateUnits()
      anadirMuestra(e.muestras, { t: ctx.ahora, x: sitioReal.x / mReal, y: sitioReal.y / mReal })
      const v = saliendo ? 0 : estadoDeMarcha(e.muestras, ctx.ahora, e.andando).velocidadMps
      e.andando = v > 0.05
      // 24/11: si su punto se mueve, el clip va con la velocidad de VERDAD (la de su filtro o su último tramo), no con la del
      // deslizamiento: tu GPS con ruido o un compañero que se pone al día tras un corte andan a su paso, sin acelerones.
      const vm = v > 0.05 && typeof j.velocidad === 'number' && j.velocidad > 0.05 ? j.velocidad : v
      const marcha = elegirMarcha(e.marcha, vm, ctx.ahora, reducido)
      const av = e.avatar as AvatarMotor
      // El clip, por la velocidad REAL con histéresis (24/11, `elegirMarcha`: correr sólo sostenido); el ritmo del paso, por la
      // que se VE (el muñeco va mucho más grande que una persona).
      // 27/11: con el tamaño al que se dibuja de verdad (encogido con mucha gente en el halo), y la zancada recortada a lo que
      // cubre el suelo (`amplitudDelPaso`): el pie apoyado patina mucho menos.
      const kVisto = k * (j.escala ?? 1)
      const paso = pasoDeMarcha(marcha, vm, kVisto)
      av.setSpeed(vm, paso)
      av.amplitud = marcha === 'andar' ? amplitudDelPaso(vm, kVisto, paso) : 1
      // Girar en el sitio también es movimiento: con los fotogramas de reposo (uno cada 250 ms) se vería a saltos.
      // `vi`: el ritmo de los pies, que corriendo frena después que el cuerpo (si no, se congelaba a media zancada).
      const andaAun = Math.max(v, av.v, av.vi) > 0.05
      if (andaAun || av.turn) hayMovimiento = true
      // 20/11: hacia dónde mira en el MUNDO (brújula del móvil quieto, rumbo GPS andando), nunca según la cámara.
      // 24/11: el rumbo es del JUGADOR, no del cuerpo: si no llega ninguno vigente vale el último, también para un cuerpo rehecho
      // (cambio de calidad, zoom, memoria), que antes nacía mirando a 0 rad (el sur) y se quedaba así: 90° de golpe sin moverse.
      if (j.rumbo !== null) e.ultimoRumbo = j.rumbo
      let rumboCuerpo = e.ultimoRumbo
      if (j.esYo) {
        anotarAndandoPropio(e.andando)
        rumboCuerpo = rumboDelCuerpo({ brujula: brujulaVigente(ctx.ahora), gps: j.rumbo, andando: e.andando, ultimo: e.ultimoRumbo })
        if (rumboCuerpo !== null) e.ultimoRumbo = rumboCuerpo
      }
      // 30/12 (iPhone: «hablan y luego pegan un giro y miran de vuelta hacia delante, no es fluido»): quien se vuelve hacia alguien se queda así hasta echar a andar.
      if (e.andando) {
        if (e.mirarA !== null) e.mirarHasta = 0
        e.dice = null
        e.ojosHasta = 0
      }
      av.mirar(ctx.ahora < e.ojosHasta ? e.ojosA + vistaViva(ctx.ahora, desfaseDeReposo(e.clave)) : null)
      if (ctx.ahora < e.mirarHasta) {
        // Lo acaban de tocar: de cara a quien mira el mapa mientras dura el gesto; después, a su rumbo. O atiende a lo que tiene al lado.
        if (e.mirarA === null) av.goal = -ctx.rumbo
        else if (ctx.ahora >= e.mirarDesde) av.goal = e.mirarA
      } else {
        // Sin rumbo conocido: el de reposo FIJO en el mundo (nunca el de la cámara: girar el mapa no lo gira).
        // 27/11: quieto, el ruido del rumbo (menos de 12°) no le hace pivotar.
        av.goal = rumboConMargen(giroDelMotor(rumboCuerpo), av.goal, e.andando)
      }
      // Recién llegado: ya mirando hacia donde toca, sin girar delante de todos.
      // 24/11: y aplicado ya al cuerpo: uno rehecho quieto y barato (pose congelada) no pasa por `update` y se quedaba a 0 rad.
      if (av.time < 0.3 || reaparece) av.root.rotation.y = av.heading = av.goal
      // Con el giro a medias no es «parado»: un cuerpo barato congelado no llegaba nunca a su rumbo y giraba de golpe al cambiar de trato.
      const girando = Math.abs(Math.atan2(Math.sin(av.goal - av.heading), Math.cos(av.goal - av.heading))) > 1e-3
      if (girando || av.mirando || e.dice) hayMovimiento = true
      if (e.dice && ctx.ahora >= e.dice.en) {
        // Si aquel con quien habla echó a andar (o ya no está), no sigue él solo.
        const solo = e.dice.con !== undefined && entradas.get(e.dice.con)?.andando !== false
        if (!solo) complemento.gesto(e.clave, e.dice.clip)
        e.dice = solo ? null : (e.dice.luego ?? null)
      }

      // 24/12: al pararse, algo suyo (otear, mirar la hora, pensar). Sólo cuerpos completos, dos a la vez como mucho y nunca en la calidad baja.
      const rato =
        reducido || calidad === 'baja'
          ? null
          : ratoAlPararse(e.ratos, { clave: e.clave, esYo: j.esYo, andando: e.andando, despierto, ahora: ctx.ahora })
      if (rato !== null && !baratos.has(e.clave) && ctx.ahora - e.ultimoGesto > 6000) {
        const ocupados = [...entradas.values()].filter((x) => x.holder.visible && x.avatar && (x.avatar.gest.length > 0 || x.dice)).length
        if (ocupados < 2) hacerAlgoSuyo(e, rato, ESTATURA_REAL_M * tam, ctx.ahora)
      }
      // 02/01: hasta ese primer rato (unos segundos) sigue vivo: dormido no le llegaba la hora, y si otro despertaba el mapa arrancaba de golpe.
      if (!reducido && calidad !== 'baja' && e.ratos.alPararse && !baratos.has(e.clave)) hayMovimiento = true

      e.fotograma += 1
      /**
       * Revisión 19/10 de batería: el mixer de quien está parado y sin gesto (sólo respira) se avanza uno de
       * cada 2 fotogramas como poco, con el tiempo acumulado, así que no va más lento, sólo a menos saltos.
       * El propio, siempre.
       */
      const parado = !girando && !av.mirando && !e.dice && !andaAun && !av.turn && av.gest.length === 0 && ctx.ahora - e.ultimoGesto > 600
      e.acumulado += ctx.dt * (parado && !ctx.enMovimiento ? ritmoDeReposo(ctx.ahora - quietoDesde) : 1)
      const trato = tratoDelCuerpo({
        esYo: e.jugador.esYo,
        barato: baratos.has(e.clave),
        parado,
        rango: i ?? 99,
        calidad,
      })
      // Misma malla en otra versión (mismos vértices, hueso y textura): ni se mueve ni cambia de luz, sólo tiene menos triángulos.
      if (e.malla !== trato.malla) {
        ponerMalla(av, trato.malla)
        e.malla = trato.malla
      }
      const congelado = trato.cada === null && e.estable >= 3
      congelarPose(av, congelado)
      e.holder.matrixWorldAutoUpdate = !congelado
      if (trato.cada === null) {
        // Quieto y barato: pose congelada (sin avanzar su mixer ni subir sus huesos).
        e.acumulado = 0
      } else if (e.fotograma % trato.cada === 0 && e.acumulado > 0) {
        const t1 = performance.now()
        av.update(Math.min(DT_MAXIMO_DEL_MOTOR_S, e.acumulado))
        e.costeMs += (performance.now() - t1 - e.costeMs) * 0.1
        e.acumulado = 0
      }
    }
    // 16/12: «ensenados» = TODOS los que se piden ya están montados (o pasó un margen desde el primero): hasta entonces el mapa mantiene el
    // icono de grupo y el cambio a cuerpos es de una vez (un cuerpo por fotograma + retratos de los demás eran el «2D intermedio»).
    if (colocados === 0) primerCuerpoEn = Number.NaN
    else if (Number.isNaN(primerCuerpoEn)) primerCuerpoEn = ctx.ahora
    // 16/12: «todos» sólo cuenta si lleva un cuarto de segundo seguido (las entradas de los demás se crean de una en una: en el primer fotograma
    // los candidatos podían ser sólo tú y bastaba contigo para dar el cambio por hecho).
    const cumple = colocados > 0 && ((colocados + fueraDeVista >= sel.tresD.length && esperaFoto === 0) || ctx.ahora - primerCuerpoEn > (opciones.conGrupo?.() ? 2 : 1) * MARGEN_DE_MONTAJE_MS)
    if (!cumple) listoDesde = Number.NaN
    else if (Number.isNaN(listoDesde)) listoDesde = ctx.ahora
    const todosListos = permitido && ((cuerposEnsenados && enTresD.size > 0 && ahoraEn3D.size > 0) || (cumple && ctx.ahora - listoDesde >= 100))
    espera = { candidatos: cands.length, entradas: entradas.size, listos: [...entradas.values()].filter((e) => e.avatar && e.ensayado).length, colocados, enTresD: ahoraEn3D.size, esperaFoto, tope: TOPE_DE_AVATARES[calidad], publicados: enTresD.size, ensenados: cuerposEnsenados ? 1 : 0, edadMs: Math.round(ctx.ahora - primerCuerpoEn), permitido: permitido ? 1 : 0, ensena: ensena ? 1 : 0, seleccionados: sel.tresD.length, montados: montados ? 1 : 0, esperaMs: Math.round(esperaMs) }
    // 21/12: si mientras se esperaba el mapa enseñaba el grupo (se mira durante la espera: al darse el cambio el mapa ya lo puede haber abierto)
    if (!todosListos) esperaConGrupo = opciones.conGrupo?.() ?? true
    if (cuerposEnsenados !== todosListos) {
      cuerposEnsenados = todosListos
      // 16/12: el cambio grupo -> cuerpos es de una vez y sin retratos a medias: en ese momento no hay fundido cuerpo/retrato
      // 21/12: sólo si el mapa enseñaba el grupo; desde retratos sueltos (2D -> 3D de cerca) cada retrato se funde con su cuerpo
      // en fotogramas, no en ms: un atasco del móvil al ampliar (hasta 2 s en el banco) se comía la ventana y el grupo se abría en retratos
      if (todosListos && esperaConGrupo) sinFundidoHastaFotograma = fotogramas + 30
      mezclaCambio = true
      hayMovimiento = true
    }
    // aún no están todos: no se publica ninguno (el mapa sigue con el icono de grupo); una vez publicados, quien llega después entra solo
    if (!todosListos && ahoraEn3D.size > 0) {
      hayMovimiento = true
      pendienteConstruir = true
      ahoraEn3D.clear()
    }
    if (ahoraEn3D.size !== enTresD.size || [...ahoraEn3D].some((c) => !enTresD.has(c))) {
      enTresD = ahoraEn3D
      opciones.alCambiar(enTresD)
      // El cambio se ve en el siguiente fotograma (a la vez en el mapa y aquí): que lo haya.
      hayMovimiento = true
      opciones.pedirFotograma()
    }
    if (mezclaCambio) opciones.alMezclar?.()

    // --- tirar lo que lleva tiempo sin verse (memoria) ---
    for (const e of entradas.values()) {
      if (e.holder.visible) e.vistaEn = ctx.ahora
      else if (e.avatar && ctx.ahora - e.vistaEn > 20000 && !rango.has(e.clave)) quitarModelo(e)
      // Como imagen fija desde hace 20 s: su cuerpo animado sobra en memoria.
      if (e.avatar && e.foto?.visible && !rango.has(e.clave) && ctx.ahora - e.cuerpoEn > 20000) quitarModelo(e)
    }

    // --- medir el ritmo y, si no llega, bajar la calidad ---
    ultimoCosteMs = performance.now() - t0
    if (ctx.dt > 0 && ctx.dt < 0.4) fpsMedios = fpsMedios ? fpsMedios * 0.9 + (1 / ctx.dt) * 0.1 : 1 / ctx.dt
    if (hayAlgunoVisible && ctx.dt > 0) {
      // El fotograma sale en el tic de pantalla siguiente a la espera (hasta 17 ms más): eso no es lentitud. Sin espera
      // pedida, el mapa estaba parado y `dt` es el rato dormido: tampoco cuenta.
      const dtMs = ctx.dt * 1000
      const nueva = gobernador.muestra(dtMs, ctx.ahora, esperaPedida > 0 ? esperaPedida + TIC_DE_PANTALLA_MS : dtMs)
      if (nueva && !enAhorro) calidad = nueva
    }
    // 20/11: ahorro «Auto» por RENDIMIENTO (Safari no da la batería): sólo en Auto, sin ahorro ya puesto, con algo moviéndose
    // (quieto, el mapa repinta a 4 fps a propósito), en la calidad más baja y 30 s seguidos por debajo de 14 fps.
    if (
      !enAhorro &&
      (hayMovimiento || ctx.enMovimiento) &&
      vigilanteDeFps.muestra(ctx.dt * 1000, fpsMedios, calidad === 'baja') &&
      ahorroEnAutomatico(window.localStorage)
    ) {
      anotarFpsBajos(window.localStorage)
      avisarCambioDeAhorro()
    }
  }

  escucharBrujula(() => opciones.pedirFotograma())
  const complemento: ComplementoDeAvatares = {
    grupo,
    // 22/11: `entradas` primero: el proveedor rehace la lista entera (posiciones deslizadas) y esto se pregunta 3 veces por fotograma.
    activo: () => entradas.size > 0 || opciones.proveedor().length > 0,
    hayQueDibujar: () => hayAlgunoVisible || hornoEnEsteFotograma,
    zonaEnPantalla: () => {
      let zona: ZonaEnPantalla | null = null
      for (const e of entradas.values()) {
        if (!e.holder.visible || !(e.avatar?.root.visible || e.foto?.visible)) continue
        const p = e.pantalla
        if (!p || !Number.isFinite(p.cabeza) || !Number.isFinite(p.ancho)) return 'todo'
        const z = zonaDelCuerpo(p)
        zona = zona ? { x0: Math.min(zona.x0, z.x0), y0: Math.min(zona.y0, z.y0), x1: Math.max(zona.x1, z.x1), y1: Math.max(zona.y1, z.y1) } : z
      }
      // Ensayando un cuerpo no hay nada que enseñar: un rincón de un píxel, y no la pantalla entera a cuatro muestras (~60 MB en un iPhone).
      return zona ?? (hornoEnEsteFotograma ? { x0: 0, y0: 0, x1: 1, y1: 1 } : null)
    },
    alRenderizar,
    esperaHastaElSiguiente: () => {
      let e: number | null
      // 29/12: montando cuerpos, fotogramas seguidos (son un par de segundos); leyendo modelos, basta con mirar de vez en cuando.
      // 30/12: hasta que una lectura se da por perdida, sin parar: con todos quietos nadie repintaba y no se llegaba a dar.
      const leyendo = [...cargandoDesde.values()].some((d) => performance.now() - d < LECTURA_ETERNA_MS + 500)
      if (!hayAlgunoVisible) e = pendienteConstruir ? 33 : leyendo ? 120 : null
      else {
        /**
         * Revisión 19/10 de batería: con todos quietos se pedían 12-20 fotogramas por segundo sólo para que
         * respiraran. Quietos, los de asentarse (`ritmoDeReposo`) y después ninguno: el mapa repinta igual cuando
         * alguien se mueve (setData de su punto) o hace un gesto (`gesto` pide fotograma), y entonces se
         * vuelve a la cadencia normal. Una pausa larga no baja la calidad: el medidor ignora dt > 400 ms.
         */
        const ahora = performance.now()
        if (hayMovimiento || hayGestoEnCurso() || pendienteConstruir || ritmo.enMovimiento) quietoDesde = ahora
        const quietos = ahora - quietoDesde
        e = quietos < SE_ASIENTAN_MS ? MS_ENTRE_FOTOGRAMAS[calidad] : leyendo ? 250 : null
      }
      esperaPedida = e ?? 0
      return e
    },
    montando: () => primeraTanda && pendienteConstruir,
    enTresD: () => enTresD,
    mezcla: (clave) => curvaDeMezcla(entradas.get(clave)?.mezcla ?? 0),
    cuerposEnsenados: () => cuerposEnsenados,
    cuerposEnCamino: () => cuerposEnCamino,
    radiosDeCuerpo() {
      const r: Record<string, number> = {}
      const v = new THREE.Vector3()
      const o = new THREE.Vector3()
      for (const e of entradas.values()) {
        if (!e.avatar || !e.holder.visible) continue
        e.holder.updateMatrixWorld(true)
        o.setFromMatrixPosition(e.holder.matrixWorld)
        const tam = new THREE.Vector3().setFromMatrixScale(e.holder.matrixWorld).x
        let max = 0
        e.avatar.root.traverse((m) => {
          const malla = m as THREE.Mesh
          // sin la sombra del suelo ni los brillos (transparentes que no escriben profundidad)
          const mat = malla.material as THREE.Material
          if (!malla.isMesh || !m.visible || (mat && !Array.isArray(mat) && mat.transparent && !mat.depthWrite)) return
          const pos = malla.geometry.getAttribute('position')
          for (let i = 0; i < pos.count; i += 3) {
            malla.getVertexPosition(i, v)
            v.applyMatrix4(malla.matrixWorld)
            max = Math.max(max, Math.hypot(v.x - o.x, v.y - o.y))
          }
        })
        r[e.clave] = Math.round((max / tam) * 1000) / 1000
      }
      return r
    },
    gesto(clave, clip) {
      const e = entradas.get(clave)
      // Un gesto quitado (r16) hace el que lo sustituye; uno desconocido, nada.
      const vigente = gestoVigente(clip)
      if (!e?.avatar || !e.holder.visible || !e.avatar.root.visible || !vigente) return false
      e.avatar.gesture(vigente)
      e.ultimoGesto = performance.now()
      // Con todos quietos la capa puede llevar rato sin pedir fotogramas: el gesto la despierta.
      opciones.pedirFotograma()
      return true
    },
    festejar(clave, clip) {
      if (reducido) return false
      if (!clip) {
        clip = GESTOS_DE_FESTEJO[indiceFestejo % GESTOS_DE_FESTEJO.length]
        indiceFestejo += 1
      }
      return complemento.gesto(clave, clip)
    },
    reaccionarAlToque(clave) {
      const e = entradas.get(clave)
      if (reducido || !e?.avatar || !e.holder.visible) return false
      e.mirarHasta = performance.now() + MIRAR_AL_TOQUE_MS
      e.mirarA = null
      e.dice = null
      return complemento.gesto(clave, GESTO_AL_TOCARLO)
    },
    tocado(x, y) {
      return elegirTocado(sitiosTocables(), x, y)
    },
    tocadoConPies(x, y) {
      return elegirTocadoConPies(sitiosTocables(), x, y)
    },
    cabeza(clave) {
      const e = entradas.get(clave)
      if (!e || !(e.avatar || e.foto?.visible) || !e.holder.visible || !e.pantalla || !Number.isFinite(e.pantalla.cabeza)) return null
      return { x: e.pantalla.x, y: e.pantalla.cabeza - 8 }
    },
    reintentarCarga() {
      if (Object.keys(resumenDeCarga().fallos).length === 0) return
      olvidarFallos()
      opciones.pedirFotograma()
    },
    calidad: () => calidad,
    diagnostico: () => ({
      calidad,
      tope: TOPE_DE_AVATARES[calidad],
      fps: fpsMedios,
      motivos: new Map([...entradas.values()].map((e) => [e.clave, e.motivo])),
      tresD: enTresD,
      espera,
      respetaNodo: Object.fromEntries([...entradas.values()].map((e) => [e.clave, e.respetaNodo])),
      crece: Object.fromEntries([...entradas.values()].map((e) => [e.clave, e.crece])),
      sitios: Object.fromEntries([...entradas.values()].map((e) => [e.clave, [e.jugador.lat, e.jugador.lon, Number.isFinite(e.elevacion) ? e.elevacion : null, e.saleEn > 0 ? 1 : 0]])),
    }),
    modelosQueFaltan: () => [...new Set([...entradas.values()].map((e) => e.jugador.aspecto.mx))].filter((mx) => !personajePreparado(mx)),
    modelosPerdidos: () =>
      [...new Set([...entradas.values()].map((e) => e.jugador.aspecto.mx))].filter(
        (mx) => !personajePreparado(mx) && !intentando.has(mx) && seIntentoCargar(mx)
      ),
    async alTerminarDeBajarModelos() {
      olvidarFallos()
      opciones.pedirFotograma()
    },
    fijarCalidad(c) {
      calidad = c
      gobernador.calidad = c
      // Fijada a mano (pruebas, panel de depuración): no vuelve a subir por encima.
      gobernador.techo = c
    },
    liberar() {
      window.removeEventListener(EVENTO_AHORRO, alCambiarElAhorro)
      ritmo.enMovimiento = false
      for (const e of [...entradas.values()]) descartar(e)
      enTresD = new Set()
      liberarFotos()
      observadorDeLargas?.disconnect()
    },
    estadisticas: () => ({
      calidad,
      entradas: entradas.size,
      enTresD: [...enTresD],
      visibles: [...entradas.values()].filter((e) => e.holder.visible && e.avatar).length,
      // 7/11: los que se pintan con su imagen fija (fuera del tope de cuerpos animados).
      // 23/11: dónde apoya cada cuerpo (mercator, para comprobar que NADIE se mueve al orbitar ni al cambiar de trato) y su malla.
      suelo: Object.fromEntries([...entradas.values()].filter((e) => e.avatar && e.holder.visible && e.dibujado).map((e) => [e.clave, [e.dibujado?.x, e.dibujado?.y, e.avatar?.root.rotation.y, e.holder.matrix.elements[0]]])),
      mallas: Object.fromEntries([...entradas.values()].filter((e) => e.avatar && e.holder.visible).map((e) => [e.clave, e.malla])),
      completos: [...completos],
      fotos: [...entradas.values()].filter((e) => e.holder.visible && e.foto?.visible).map((e) => e.clave),
      construcciones,
      // 23/11: llamadas de dibujo de cada cuerpo y de todo el último fotograma de la capa (cuerpos + nodos 3D).
      dibujosPorCuerpo: Object.fromEntries([...entradas.values()].filter((e) => e.avatar && e.holder.visible).map((e) => [e.clave, dibujosDe(e.avatar as AvatarMotor)])),
      llamadas: ultimoCtx?.renderer.info.render.calls ?? null,
      costeMs: Math.round(ultimoCosteMs * 100) / 100,
      fotogramas,
      carga: resumenDeCarga(),
      objetosDeMano: Object.fromEntries([...entradas.values()].filter((e) => e.avatar).map((e) => [e.clave, Object.keys(e.avatar?.items ?? {})])),
      costePorAvatarMs: Object.fromEntries([...entradas.values()].filter((e) => e.avatar).map((e) => [e.clave, Math.round(e.costeMs * 10) / 10])),
      // Dónde se pinta cada cuerpo (pies, px CSS) y el punto que lo coloca: para medir que nadie se mueve por la cámara.
      // Diagnóstico: orientación RENDERIZADA = pies y un punto 1 unidad delante de la malla (frente local +z), en px de pantalla.
      frente: Object.fromEntries(
        [...entradas.values()]
          .filter((e) => e.avatar && e.holder.visible && ultimoCtx)
          .map((e) => {
            const c = ultimoCtx as ContextoDeFotograma
            e.holder.updateMatrixWorld(true)
            const a = (e.avatar as AvatarMotor).root
            const px = (v: THREE.Vector3) => {
              const q = maplibregl.MercatorCoordinate.fromLngLat([0, 0])
              q.x = v.x + c.origen.x
              q.y = v.y + c.origen.y
              q.z = 0
              const ll = q.toLngLat()
              const r = c.mapa.project(ll)
              return [r.x, r.y]
            }
            return [e.clave, { pies: px(a.localToWorld(new THREE.Vector3(0, 0, 0))), frente: px(a.localToWorld(new THREE.Vector3(0, 0, 1))) }]
          })
      ),
      marcha: Object.fromEntries([...entradas.values()].filter((e) => e.avatar).map((e) => { const a = e.avatar as AvatarMotor; return [e.clave, { v: a.v, heading: a.heading, goal: a.goal, andando: e.andando, giro: Boolean(a.turn), gestos: (a.gest as { n: string }[]).map((g) => g.n) }] })),
      pantalla: Object.fromEntries([...entradas.values()].filter((e) => e.holder.visible && e.pantalla).map((e) => [e.clave, { ...e.pantalla, lat: e.jugador.lat, lon: e.jugador.lon, real: e.jugador.real }])),
    }),
  }

  /** Los cuerpos a la vista, con dónde caen en pantalla (para los toques). */
  function sitiosTocables() {
    return [...entradas.values()]
      .filter((e) => e.holder.visible && (e.avatar || e.foto?.visible) && e.pantalla)
      .map((e) => ({ clave: e.clave, esYo: e.jugador.esYo, ...(e.pantalla as NonNullable<Entrada['pantalla']>) }))
  }
  /**
   * 28/12: lo que hace quien se para: habla con el compañero que tiene al lado (que se gira y le contesta), mira el nodo o la foto que
   * tiene cerca, o lo de siempre. TÚ haces el gesto pero no te giras: tu cuerpo dice hacia dónde apunta tu móvil.
   */
  function hacerAlgoSuyo(e: Entrada, rato: number, alto: number, ahora: number) {
    const quien = (x: Entrada) => x !== e && x.avatar && x.holder.visible && x.dibujado && !x.andando && !x.dice && x.avatar.gest.length === 0 && completos.has(x.clave)
    const sitios: SitioCercano[] = []
    for (const x of entradas.values()) if (quien(x)) sitios.push({ tipo: 'companero', clave: x.clave, x: x.dibujado!.x, y: x.dibujado!.y })
    for (const s of opciones.sitios?.() ?? []) {
      const mc = maplibregl.MercatorCoordinate.fromLngLat([s.lon, s.lat])
      sitios.push({ tipo: s.tipo, clave: '', x: mc.x, y: mc.y })
    }
    const foco = e.dibujado && aQueAtiende({ ...e.dibujado, alto }, sitios)
    const gestos = foco ? GESTOS_CON[foco.tipo] : GESTOS_AL_PARARSE
    const clip = gestos[rato % gestos.length]
    const charla = foco?.tipo === 'companero' && clip === GESTO_DE_HABLAR
    const dura = charla ? CHARLA_MS + 1500 : ATENDER_MS
    if (!foco) {
      complemento.gesto(e.clave, clip)
      return
    }
    // Primero la vista, luego el cuerpo (sólo lo que no alcanza la cabeza) y, ya de cara, el gesto. Devuelve lo que tarda en estarlo.
    const mirar = (x: Entrada, rumbo: number, espera: number): number => {
      const av = x.avatar as AvatarMotor
      const h = giroDelMotor(rumbo)
      const d = Math.atan2(Math.sin(h - av.heading), Math.cos(h - av.heading))
      const sobra = Math.abs(d) - GIRO_DE_CABEZA
      const falta = sobra < GIRO_CON_PASOS ? 0 : sobra
      // Tú no te giras (tu rumbo es el de tu móvil): sólo la cabeza, y nada si lo tienes detrás.
      if (x.jugador.esYo && Math.abs(d) > 1.9) return espera
      x.ojosA = h
      x.ojosHasta = ahora + dura
      if (x.jugador.esYo) return espera
      x.mirarA = av.heading + Math.sign(d) * falta
      x.mirarDesde = ahora + espera
      x.mirarHasta = Number.POSITIVE_INFINITY
      return espera + (falta > 0 ? 600 + 450 * falta : 250)
    }
    const listo = mirar(e, foco.rumbo, 0)
    const otro = foco.tipo === 'companero' ? entradas.get(foco.clave) : undefined
    const atento = otro ? mirar(otro, (foco.rumbo + 180) % 360, REACCION_MS) : 0
    const en = ahora + Math.max(listo, atento)
    if (otro) [e.dice, otro.dice] = turnosDeCharla(e.clave, otro.clave, clip, GESTOS_DE_RESPUESTA[rato % GESTOS_DE_RESPUESTA.length], en, charla)
    else e.dice = { clip, en }
    // 02/01: los que están al lado escuchan: vuelven la cabeza (nunca el cuerpo) hacia los dos que hablan.
    if (!charla || !e.dibujado || !otro?.dibujado) return
    const medio = { x: (e.dibujado.x + otro.dibujado.x) / 2, y: (e.dibujado.y + otro.dibujado.y) / 2 }
    for (const x of entradas.values()) {
      if (x === otro || !quien(x)) continue
      const dx = medio.x - x.dibujado!.x
      const dy = medio.y - x.dibujado!.y
      const h = giroDelMotor((Math.atan2(dx, -dy) * 180) / Math.PI)
      const av = x.avatar as AvatarMotor
      if (Math.hypot(dx, dy) > OYE_LA_CHARLA * alto || Math.abs(Math.atan2(Math.sin(h - av.heading), Math.cos(h - av.heading))) > 1.3) continue
      x.ojosA = h
      x.ojosHasta = ahora + CHARLA_MS - 2500 * desfaseDeReposo(x.clave)
    }
  }
  function hayGestoEnCurso() {
    const ahora = performance.now()
    for (const e of entradas.values()) {
      // Fuera de la pantalla no se le mueve: su gesto a medias no acabaría nunca y tendría el mapa pintando sin fin.
      if (e.holder.visible && e.avatar && e.avatar.gest.length > 0) return true
      if (ahora - e.ultimoGesto < 600) return true
    }
    return false
  }

  return complemento
}
