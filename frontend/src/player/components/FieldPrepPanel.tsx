import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { IconoBrujula, IconoCamara, IconoUbicacion } from './PlayerIcons'
import { useI18n } from '../../i18n/useI18n'
import type { PlayerGpsStatus } from '../../types/player'
import { esIos, formatearBytes } from '../offline/almacenamiento'
import type { ElementoDeLista } from '../offline/motorDeCarga'
import type { EstadoDeEspacio, FaseDePreparacion } from '../offline/usePreparacion'
import { BOTON_DEL_HUECO, SOBRE_LA_FOTO, TEXTO_DEL_HUECO, TITULO_DEL_HUECO } from './Bienvenida'
import { ESTILO_DE_ENLACE } from './OpcionesDeEntrada'

export type EstadoPermiso = 'idle' | 'pidiendo' | 'ok' | 'error'

/**
 * Lo que sólo tiene sentido en «Prepararse»: el micrófono, el espacio, la guía de
 * instalar y la lista final. Sin esto el panel es el de siempre (los permisos de
 * la entrada al juego); con ello es la parte de abajo de la pantalla de carga.
 */
export interface PropsDePreparacion {
  fase: FaseDePreparacion
  permisoMicrofono: EstadoPermiso
  /** Si la ruta tiene algún reto que escucha; sin él no se pide el micrófono. */
  microfonoNecesario?: boolean
  onRequestMicrophone: () => void
  espacio: EstadoDeEspacio
  /** La lista final: App, Misión, Mapa, Permisos, Espacio. */
  lista: ElementoDeLista[]
  /** Está abierta como aplicación instalada (pantalla de inicio). */
  instalada: boolean
  onRequestStorage: () => void
  /** Pide de una vez todos los permisos que falten. */
  onPedirTodos: () => void
  onReintentar: () => void
  onCerrar: () => void
}

interface FieldPrepPanelProps {
  /** Sólo en «Prepararse». */
  preparacion?: PropsDePreparacion
  visible: boolean
  /** Las filas que ya salieron por dar (las comparten la carga, el velo y la espera): se quedan con su ✓ al darlas. */
  vistas?: Set<string>
  hasBrowserGps: boolean
  browserGpsStatus: PlayerGpsStatus
  onRequestGps: () => void
  /** Pide de una vez los que falten, uno detrás de otro (en «Prepararse» manda `preparacion.onPedirTodos`). */
  onPedirTodos?: () => void
  /** Sin él no hay forma de cerrarla: es la de la espera de antes de la salida, donde no hay nada detrás. */
  onDismiss?: () => void
  /**
   * Cámara y movimiento van POR SEPARADO.
   *
   * Iban juntos en un solo estado y hacía falta que los dos saliesen bien para
   * darlo por hecho: conceder el movimiento no quitaba la fila, porque la cámara
   * había fallado, y no había forma de saber cuál faltaba.
   */
  permisoCamara: EstadoPermiso
  permisoMovimiento: EstadoPermiso
  /** Ya se dio otro día en este iPhone, que lo olvida al cerrar la app: se dice por qué vuelve a pedirse. */
  movimientoDeAntes?: boolean
  onRequestCamera: () => void
  onRequestMotion: () => void
}

/**
 * Los permisos que faltan, dentro de la pantalla de carga y de la espera de antes de la salida.
 *
 * 28/12 (el dueño: «¿no se pedían en la pantalla de carga, sin estar sobreelevado? ¿y por qué se piden siempre?»): sin tarjeta
 * ni copia flotante sobre el mapa. Una fila por permiso que FALTA (lo ya dado no sale), y un solo botón que los pide seguidos.
 */
/**
 * Los textos del panel, en los dos idiomas de las misiones.
 *
 * Estaban escritos a mano mezclados: unos en gallego ("Movemento", "Seguir
 * sen iso") y otros en castellano ("Lo denegaste. Ajustes del móvil ›
 * Safari"). El puente de idioma sólo pasa de gallego a castellano, así que en
 * una misión en gallego lo que estaba en castellano se quedaba así.
 */
const TEXTOS_PANEL = {
  es: {
    titulo: 'Permisos para jugar',
    ubicacion: 'Ubicación',
    paraUbicacion: 'Tu posición y la línea al siguiente nodo',
    buscando: 'Buscando…',
    permitir: 'Permitir',
    darPermisos: 'Dar permisos',
    permisoDe: 'Permiso de ',
    nombres: { gps: 'ubicación', movimiento: 'movimiento', camara: 'cámara' } as Record<string, string>,
    y: ' y ',
    teLoPregunta: 'Tu móvil te lo pregunta ahora. Di que sí a todo.',
    movimiento: 'Movimiento',
    paraMovimiento: 'La brújula y el laberinto',
    movimientoCadaVez: 'El iPhone lo pregunta cada vez que abres la app',
    esperando: 'Esperando…',
    camara: 'Cámara',
    paraCamara: 'Escanear las pegatinas QR',
    listo: 'Listo',
    denegadoIos: 'Lo denegaste. Ajustes › Safari › permisos del sitio.',
    denegadoOtro: 'Lo denegaste. Toca el candado de la barra de direcciones › Permisos.',
    seguirSinEso: 'Seguir sin eso',
    todoDado: 'Permisos dados',
    microfono: 'Micrófono',
    paraMicrofono: 'Los retos que escuchan',
    microfonoNoHaceFalta: 'No hace falta en esta ruta',
    espacio: 'Espacio',
    paraEspacio: 'Que el navegador no borre lo descargado',
    proteger: 'Proteger',
    protegido: (uso: string, cuota: string) => `Datos protegidos · ${uso} de ${cuota}`,
    sinProteger: 'El navegador podría borrar los datos si va justo de espacio.',
    pocoEspacio: (libre: string) => `Queda poco espacio libre (${libre}). Libera espacio.`,
    instalarTitulo: 'Añádela a la pantalla de inicio',
    instalarCuerpo:
      'En iPhone, Safari borra los datos de una web que no está instalada si pasan 7 días sin abrirla. Toca Compartir › Añadir a pantalla de inicio y ábrela desde su icono. Prepárate desde el icono: lo bajado en Safari no lo ve la app del icono (cada una guarda lo suyo).',
    listaFinal: 'Lista final',
    lista: {
      app: 'App',
      mision: 'Misión',
      mapa: 'Mapa',
      permisos: 'Permisos',
      espacio: 'Espacio',
    },
    pedirTodos: 'Pedir todos los permisos',
    reintentarDescarga: 'Reintentar la descarga',
    todoListoCerrar: 'Listo',
  },
  gl: {
    titulo: 'Permisos para xogar',
    ubicacion: 'Localización',
    paraUbicacion: 'A túa posición e a liña ao seguinte nodo',
    buscando: 'Buscando…',
    permitir: 'Permitir',
    darPermisos: 'Dar permisos',
    permisoDe: 'Permiso de ',
    nombres: { gps: 'localización', movimiento: 'movemento', camara: 'cámara' } as Record<string, string>,
    y: ' e ',
    teLoPregunta: 'O teu móbil pregúntacho agora. Di que si a todo.',
    movimiento: 'Movemento',
    paraMovimiento: 'A brúxula e o labirinto',
    movimientoCadaVez: 'O iPhone pregúntao cada vez que abres a app',
    esperando: 'Agardando…',
    camara: 'Cámara',
    paraCamara: 'Escanear as pegatinas QR',
    listo: 'Listo',
    denegadoIos: 'Denegáchelo. Axustes › Safari › permisos do sitio.',
    denegadoOtro: 'Denegáchelo. Toca o cadeado da barra de enderezos › Permisos.',
    seguirSinEso: 'Seguir sen iso',
    todoDado: 'Permisos dados',
    microfono: 'Micrófono',
    paraMicrofono: 'Os retos que escoitan',
    microfonoNoHaceFalta: 'Non fai falta nesta ruta',
    espacio: 'Espazo',
    paraEspacio: 'Que o navegador non borre o descargado',
    proteger: 'Protexer',
    protegido: (uso: string, cuota: string) => `Datos protexidos · ${uso} de ${cuota}`,
    sinProteger: 'O navegador podería borrar os datos se vai xusto de espazo.',
    pocoEspacio: (libre: string) => `Queda pouco espazo libre (${libre}). Libera espazo.`,
    instalarTitulo: 'Engádea á pantalla de inicio',
    instalarCuerpo:
      'No iPhone, Safari borra os datos dunha web que non está instalada se pasan 7 días sen abrila. Toca Compartir › Engadir á pantalla de inicio e ábrea desde a súa icona. Prepárate desde a icona: o baixado en Safari non o ve a app da icona (cada unha garda o seu).',
    listaFinal: 'Lista final',
    lista: {
      app: 'App',
      mision: 'Misión',
      mapa: 'Mapa',
      permisos: 'Permisos',
      espacio: 'Espazo',
    },
    pedirTodos: 'Pedir todos os permisos',
    reintentarDescarga: 'Tentar de novo a descarga',
    todoListoCerrar: 'Listo',
  },
}

// Iconos de trazo, como los de PlayerIcons: aquí solo hacen falta dos más.
const trazo = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

function IconoMicro() {
  return (
    <svg width={20} height={20} {...trazo} aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
      <path d="M12 18v3" />
    </svg>
  )
}

function IconoEspacio() {
  return (
    <svg width={20} height={20} {...trazo} aria-hidden="true">
      <ellipse cx="12" cy="6" rx="8" ry="3" />
      <path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6" />
      <path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
    </svg>
  )
}

export function FieldPrepPanel({
  visible,
  vistas,
  preparacion,
  hasBrowserGps,
  browserGpsStatus,
  onRequestGps,
  onPedirTodos,
  onDismiss,
  permisoCamara,
  permisoMovimiento,
  movimientoDeAntes = false,
  onRequestCamera,
  onRequestMotion,
}: FieldPrepPanelProps) {
  const { locale } = useI18n()
  const tx = locale === 'gl' ? TEXTOS_PANEL.gl : TEXTOS_PANEL.es
  const [montado, setMontado] = useState(visible)
  const [saliendo, setSaliendo] = useState(false)

  useEffect(() => {
    if (visible) {
      setMontado(true)
      setSaliendo(false)
      return undefined
    }
    if (!montado) return undefined
    setSaliendo(true)
    // Red de seguridad, no reloj: ver la nota larga en SwipeableSheet. Un
    // temporizador que dura lo mismo que la transicion la corta siempre,
    // porque la transicion arranca un fotograma mas tarde. Quien avisa del
    // final es `onTransitionEnd`.
    const id = window.setTimeout(() => {
      setMontado(false)
      setSaliendo(false)
    }, 700)
    return () => window.clearTimeout(id)
  }, [visible, montado])


  const vistasAqui = useRef(new Set<string>())
  if (!montado) return null

  type Fila = {
    clave: string
    icono: ReactNode
    que: string
    para: string
    etiqueta: string
    accion: () => void
    ocupado: boolean
    fallo: boolean
    hecho: boolean
    /** Lo que se lee cuando está hecha, si no es el «Listo» de siempre. */
    textoHecho?: string
    /** Lo que se lee cuando falló, si no es el «lo denegaste» de los permisos. */
    textoFallo?: string
  }

  const filas: Fila[] = []

  {
    filas.push({
      hecho: hasBrowserGps,
      clave: 'gps',
      icono: <IconoUbicacion />,
      que: tx.ubicacion,
      para: tx.paraUbicacion,
      etiqueta: browserGpsStatus === 'searching' ? tx.buscando : tx.permitir,
      accion: onRequestGps,
      ocupado: browserGpsStatus === 'searching',
      fallo: browserGpsStatus === 'error',
    })
  }

  /**
   * Cámara y movimiento, cada uno con su fila y su botón.
   *
   * Se probó a juntarlos en un botón y salió mal: como el estado de fallo miraba
   * los dos a la vez, conceder uno y que fallase el otro dejaba la fila diciendo
   * "lo denegaste" encima de un permiso que acababas de dar. Son dos avisos
   * distintos del sistema y tienen que verse como dos cosas distintas.
   */
  {
    filas.push({
      hecho: permisoMovimiento === 'ok',
      clave: 'movimiento',
      icono: <IconoBrujula />,
      que: tx.movimiento,
      para: movimientoDeAntes ? tx.movimientoCadaVez : tx.paraMovimiento,
      etiqueta: permisoMovimiento === 'pidiendo' ? tx.esperando : tx.permitir,
      accion: onRequestMotion,
      ocupado: permisoMovimiento === 'pidiendo',
      fallo: permisoMovimiento === 'error',
    })
  }

  {
    filas.push({
      hecho: permisoCamara === 'ok',
      clave: 'camara',
      icono: <IconoCamara />,
      que: tx.camara,
      para: tx.paraCamara,
      etiqueta: permisoCamara === 'pidiendo' ? tx.esperando : tx.permitir,
      accion: onRequestCamera,
      ocupado: permisoCamara === 'pidiendo',
      fallo: permisoCamara === 'error',
    })
  }

  /**
   * Micrófono y espacio: SÓLO en «Prepararse».
   *
   * El micrófono no se pedía en ningún sitio antes de salir — el reto que escucha
   * lo pedía en pleno nodo, con el cronómetro corriendo—. Y el espacio persistente
   * es lo que evita que el navegador borre lo descargado si va justo, que en
   * iPhone pasa a los siete días sin abrir una web que no esté instalada.
   */
  if (preparacion) {
    const microNecesario = preparacion.microfonoNecesario !== false
    filas.push({
      // Sin retos que escuchen no hay nada que pedir: se ve la fila, marcada, con el motivo.
      hecho: !microNecesario || preparacion.permisoMicrofono === 'ok',
      textoHecho: microNecesario ? undefined : tx.microfonoNoHaceFalta,
      clave: 'microfono',
      icono: <IconoMicro />,
      que: tx.microfono,
      para: tx.paraMicrofono,
      etiqueta: preparacion.permisoMicrofono === 'pidiendo' ? tx.esperando : tx.permitir,
      accion: preparacion.onRequestMicrophone,
      ocupado: preparacion.permisoMicrofono === 'pidiendo',
      fallo: preparacion.permisoMicrofono === 'error',
    })

    const espacio = preparacion.espacio
    const protegido = espacio.persistente === true
    const poco = espacio.nivel === 'justo'
    filas.push({
      // Protegido, o el navegador no sabe protegerlo y hay sitio de sobra.
      hecho: espacio.fase === 'hecho' && !poco && (protegido || espacio.resultado === 'no_soportado'),
      clave: 'espacio',
      icono: <IconoEspacio />,
      que: tx.espacio,
      para: poco
        ? tx.pocoEspacio(formatearBytes(espacio.libreBytes))
        : espacio.fase === 'hecho' && !protegido && espacio.resultado !== 'no_soportado'
          ? tx.sinProteger
          : tx.paraEspacio,
      etiqueta: espacio.fase === 'pidiendo' ? tx.esperando : tx.proteger,
      accion: preparacion.onRequestStorage,
      ocupado: espacio.fase === 'pidiendo',
      fallo: (espacio.fase === 'hecho' && !protegido && espacio.resultado !== 'no_soportado') || poco,
      textoHecho: tx.protegido(formatearBytes(espacio.usoBytes), formatearBytes(espacio.cuotaBytes)),
      textoFallo: poco
        ? tx.pocoEspacio(formatearBytes(espacio.libreBytes))
        : tx.sinProteger,
    })
  }

  // En «Prepararse» es una lista de comprobación y van todas. En la entrada, sólo lo que falta: lo que ya estaba dado al abrir no
  // sale, y lo que se da aquí se queda con su ✓ (la lista no encoge bajo el dedo: «primero salen 4 pero luego quedan 2»).
  const salidas = vistas ?? vistasAqui.current
  for (const f of filas) if (!f.hecho) salidas.add(f.clave)
  const aLaVista = preparacion ? filas : filas.filter((f) => salidas.has(f.clave))
  const pendientes = filas.filter((f) => !f.hecho)
  // 08/12: un solo aviso del sistema a la vez. 28/12: la ubicación ya dada que aún busca satélites no es un aviso: no bloquea.
  const algunoOcupado = pendientes.some((f) => f.ocupado)

  // El consejo de instalar sólo importa en iPhone y sólo si aún no está instalada.
  const aconsejarInstalar = Boolean(preparacion) && !preparacion?.instalada && esIos()

  const pedir = pendientes.length === 1 ? pendientes[0].accion : preparacion ? preparacion.onPedirTodos : onPedirTodos

  // 01/01 (el dueño: «muy sobrecargada, ¿cómo la harías más fácil?»): en la entrada no hay lista: una frase con lo que hace falta
  // (lo que se va dando no se cae de ella), otra con qué va a pasar, y un botón. La lista, sólo en «Prepararse».
  const denegados = pendientes.filter((f) => f.fallo)
  const nombrados = denegados.length ? denegados : aLaVista
  const simple = preparacion ? null : !pendientes.length ? (
    <div style={todoDado} role="status" data-saga-prep-todo-dado>
      {tx.todoDado}
    </div>
  ) : (
    <>
      <strong style={TITULO_DEL_HUECO}>
        {tx.permisoDe}
        {nombrados.map((f, i) => (
          <span key={f.clave} data-saga-permiso={f.clave}>
            {i === 0 ? '' : i === nombrados.length - 1 ? tx.y : ', '}
            {tx.nombres[f.clave]}
          </span>
        ))}
      </strong>
      <span style={denegados.length ? { ...TEXTO_DEL_HUECO, color: 'var(--s-aviso)' } : TEXTO_DEL_HUECO} role={denegados.length ? 'alert' : undefined}>
        {denegados.length
          ? esIos()
            ? tx.denegadoIos
            : tx.denegadoOtro
          : movimientoDeAntes && pendientes.every((f) => f.clave === 'movimiento')
            ? tx.movimientoCadaVez
            : tx.teLoPregunta}
      </span>
      <div style={filaDeBotones}>
        <button type="button" className="saga-btn-primary" style={BOTON_DEL_HUECO} disabled={algunoOcupado} onClick={pedir}>
          {algunoOcupado ? tx.esperando : tx.darPermisos}
        </button>
        {/* En la espera de antes de la salida (sin `onDismiss`) no hay nada detrás a lo que seguir. */}
        {onDismiss ? (
          <button type="button" style={{ ...ESTILO_DE_ENLACE, textDecoration: 'none' }} onClick={onDismiss}>
            {tx.seguirSinEso}
          </button>
        ) : null}
      </div>
    </>
  )

  const cuerpo = simple ?? (
    <>
        <strong style={titulo}>{tx.titulo}</strong>
        {aLaVista.map((f) => (
          <div key={f.clave} style={fila} data-saga-permiso={f.clave}>
            <span style={{ ...icono, color: f.hecho ? 'var(--s-ok)' : 'var(--s-texto)' }}>{f.icono}</span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={queEs}>{f.que}</div>
              {f.hecho && !f.textoHecho ? null : (
                <div style={f.fallo && !f.hecho ? { ...paraQue, color: 'var(--s-aviso)' } : paraQue}>
                  {f.hecho ? f.textoHecho : f.fallo ? (f.textoFallo ?? (esIos() ? tx.denegadoIos : tx.denegadoOtro)) : f.para}
                </div>
              )}
            </div>
            {f.hecho ? (
              <span style={vistoFila} aria-label={tx.listo}>
                ✓
              </span>
            ) : f.ocupado ? (
              <span style={enMarchaFila}>{f.etiqueta}</span>
            ) : null}
          </div>
        ))}

        {/* Guía de instalar, sólo iPhone sin instalar: sin ello Safari borra los
            datos a los siete días sin abrir la web. */}
        {aconsejarInstalar ? (
          <div style={consejoInstalar} role="note">
            <strong style={consejoTitulo}>{tx.instalarTitulo}</strong>
            <span>{tx.instalarCuerpo}</span>
          </div>
        ) : null}

        {/* La lista final: un sí o un no por cosa. */}
        {preparacion ? (
          <div style={listaFinalEstilo} aria-label={tx.listaFinal}>
            {preparacion.lista.map((elemento) => (
              <span
                key={elemento.id}
                data-saga-lista={elemento.id}
                style={{
                  ...chipLista,
                  color:
                    elemento.ok === true
                      ? 'var(--s-ok)'
                      : elemento.ok === false
                        ? 'var(--s-aviso)'
                        : 'var(--s-texto-3)',
                }}
              >
                {tx.lista[elemento.id]} {elemento.ok === true ? '✓' : elemento.ok === false ? '✗' : '·'}
              </span>
            ))}
          </div>
        ) : null}

        {/* Un solo botón: pide lo que falta, un aviso del sistema detrás de otro. Con todo dado, su hueco dice que ya está (nada salta). */}
        {preparacion?.fase === 'fallo' ? (
          <button type="button" className="saga-btn-primary" style={botonAncho} onClick={preparacion.onReintentar}>
            {tx.reintentarDescarga}
          </button>
        ) : pendientes.length ? (
          <button
            type="button"
            className="saga-btn-primary"
            style={botonAncho}
            disabled={algunoOcupado}
            onClick={pedir}
          >
            {algunoOcupado
              ? tx.esperando
              : pendientes.length > 1
                ? tx.pedirTodos
                : pendientes[0].clave === 'espacio'
                  ? tx.proteger
                  : `${tx.permitir} ${pendientes[0].que.toLowerCase()}`}
          </button>
        ) : preparacion?.fase === 'listo' ? (
          <button type="button" className="saga-btn-primary" style={botonAncho} onClick={preparacion.onCerrar}>
            {tx.todoListoCerrar}
          </button>
        ) : null}
        {onDismiss ? (
          <button type="button" style={{ ...ESTILO_DE_ENLACE, justifySelf: 'center' }} onClick={preparacion?.onCerrar}>
            {tx.seguirSinEso}
          </button>
        ) : null}
    </>
  )

  return (
    <section
      data-saga-anim="prep-tarjeta"
      style={{
        ...lista,
        gap: simple ? 4 : undefined,
        opacity: saliendo ? 0 : 1,
        transition: saliendo ? 'opacity var(--saga-motion-sale) var(--saga-curva-sale)' : undefined,
        animation: saliendo ? 'none' : 'sagaPanelEntra var(--saga-dur-larga) var(--saga-curva-entra) both',
      }}
      onTransitionEnd={(event) => {
        if (event.target !== event.currentTarget || event.propertyName !== 'opacity' || !saliendo) return
        setMontado(false)
        setSaliendo(false)
      }}
    >
      {cuerpo}
    </section>
  )
}

/** Sin caja: filas entre líneas finas sobre la foto de la entrada, al ancho de la barra. Los colores, los de `SOBRE_LA_FOTO`. */
const lista: CSSProperties = {
  ...SOBRE_LA_FOTO,
  width: 'min(100%, 420px)',
  display: 'grid',
  // 15/12: sin esto, el «para qué» de una línea (sin cortes) ensanchaba la columna.
  gridTemplateColumns: 'minmax(0, 1fr)',
  color: 'var(--s-texto)',
}

const titulo: CSSProperties = { fontSize: 16, fontWeight: 800, paddingBottom: 8 }

const fila: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  minHeight: 48,
  padding: '4px 0',
  borderTop: '1px solid var(--s-borde)',
}

const icono: CSSProperties = { flex: '0 0 auto', width: 26, display: 'inline-flex', justifyContent: 'center' }

const queEs: CSSProperties = { fontSize: 15, fontWeight: 700, lineHeight: 1.25 }

// Esto se lee de pie, en la calle, antes de salir a andar.
const paraQue: CSSProperties = { fontSize: 13, lineHeight: 1.35, color: 'var(--s-texto-2)' }

/** En la entrada, el botón y «Seguir sin eso» en la misma línea: debajo va el tiempo. */
const filaDeBotones: CSSProperties = { display: 'grid', gridAutoFlow: 'column', gridTemplateColumns: 'minmax(0, 1fr)', alignItems: 'center', gap: 10, marginTop: 4 }

const botonAncho: CSSProperties = { width: '100%', marginTop: 10 }

// La guía de instalar (iPhone): una nota, no una fila. Sin botón — no hay nada
// que pulsar, hay que hacerlo en el menú del navegador.
const consejoInstalar: CSSProperties = {
  display: 'grid',
  gap: 4,
  margin: '12px 0 0',
  padding: '10px 12px',
  borderRadius: 10,
  fontSize: 12,
  lineHeight: 1.45,
  background: 'color-mix(in srgb, var(--s-aviso) 12%, transparent)',
  border: '1px solid color-mix(in srgb, var(--s-aviso) 40%, transparent)',
  color: 'var(--s-texto-2)',
}

const consejoTitulo: CSSProperties = { fontSize: 12.5, color: 'var(--s-aviso)' }

// La lista final: App ✓ Misión ✓ Mapa ✓ Permisos ✓ Espacio ✓
const listaFinalEstilo: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: '6px 14px',
  justifyContent: 'center',
  margin: '14px 0 12px',
}

const chipLista: CSSProperties = { fontSize: 12.5, fontWeight: 900, letterSpacing: '.01em' }

/** En el sitio del ✓, mientras el sistema pregunta o el GPS busca. */
const enMarchaFila: CSSProperties = { flex: '0 0 auto', fontSize: 13, color: 'var(--s-texto-2)' }

// Del alto del botón al que sustituye: conceder el último permiso no mueve nada.
const todoDado: CSSProperties = { minHeight: 46, marginTop: 10, display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 700, color: 'var(--s-ok)' }

const vistoFila: CSSProperties = { flex: '0 0 auto', width: 26, textAlign: 'center', fontSize: 16, fontWeight: 900, color: 'var(--s-ok)' }
