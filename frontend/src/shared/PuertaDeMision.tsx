import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { FalloDeEntrada, fetchPublicConfig, textoDeEspera, unlockMission } from './api'
import { getLocale, type Locale } from '../i18n'
import { useTeclado } from './useTeclado'
import { getCachedPublicConfig } from './offlinePublicConfig'
import { alPintarDeSeguido } from '../player/ui/movimiento'
import {
  codigoDeEnlace,
  direccionSinCodigo,
  leerCodigoDelPortapapeles,
  limpiarCodigoPegado,
  MAX_CLAVE,
  MIN_CLAVE,
  normalizarCodigo,
  normalizarTecleado,
  pistaDeClaveIncorrecta,
  variantesDeClave,
  type PistaDeFallo,
} from './pegarCodigo'
import { disposicion, MIN_CASILLAS, partir } from './casillasDeClave'
import { FronteraLocal } from './FronteraLocal'
import { TecladoDeClave } from './TecladoDeClave'
import {
  anadirLetra,
  fueraDelAlfabeto,
  guardarEleccionDeTeclado,
  leerEleccionDeTeclado,
  quitarUltima,
  tecladoInicial,
  type ModoDeTeclado,
} from './alfabetoDeClave'

/**
 * La pantalla previa de la clave de misión.
 *
 * Con la clave puesta en el panel, el servidor NO manda la lista de jugadores ni
 * sus fotos hasta que el móvil la teclea (`/api/mission/unlock` deja la cookie
 * `saga_mission`, que dura 180 días). Esta puerta envuelve la entrada de
 * jugadores (el login y el enlace directo `/player/NOMBRE`):
 *
 * - sin clave en la misión, o ya desbloqueada: deja pasar sin enseñar nada;
 * - sin cobertura (o si el servidor no contesta): también deja pasar. Quien ya
 *   cargó la misión juega entera sin red y NUNCA se le pide la clave a mitad de
 *   una partida sin cobertura; la cookie sólo se mira con red;
 * - bloqueada: pide el código, lo valida y recarga.
 *
 * 19/10/2026 («es súper feo... debe ser bonitísimo, tipo juego, no una web normal»): diseño A, «La torre», elegido
 * por el organizador entre tres maquetas. La foto de la portada, el emblema que late con su anillo girando y cada letra en su
 * ficha (caen al escribir; tiemblan si la clave no vale; se ponen verdes al acertar). Por debajo sigue habiendo un
 * campo de texto de verdad (invisible): el teclado del móvil, pegar y los lectores de pantalla funcionan igual.
 */

type Texto = {
  titulo: string
  campo: string
  pista: string
  revisa: string
  desdeEnlace: string
  pegado: (n: number) => string
  pegar: string
  pegarAMano: string
  borrar: string
  boton: string
  comprobando: string
  tardando: string
  dentro: string
  vacia: string
  larga: string
  mal: (pista: PistaDeFallo, n: number) => string
  muchos: string
  muchosEspera: (espera: string) => string
  red: string
  rechazada: string
  cookies: string
  socorro: string
  sencillaTitulo: string
  volver: string
  tecla: (c: string) => string
  teclaBorrar: string
  teclaPegar: string
  teclaMovil: string
  tecladoApp: string
  fueraDelAlfabeto: string
  pegarNoPropio: string
  anuncio: (c: string, n: number) => string
  grupo: (n: number) => string
  borrada: string
  teclado: string
  teclaAbc: string
}

const TEXTOS: Record<Locale, Texto> = {
  es: {
    titulo: 'Tu clave',
    campo: 'Clave de la misión',
    // 2/12 («lo de meter el código es un poquito lioso»): una línea que dice de dónde sale y qué hacer.
    pista: 'Escríbela o pégala.',
    revisa: 'Compárala con tu mensaje.',
    desdeEnlace: 'Clave rellenada desde tu enlace. Toca la flecha.',
    pegado: (n) => `Pegada (${n}). Compárala con tu mensaje.`,
    // 27/11: vuelve el botón «Pegar» (en el iPhone no salía el «Pegar» de la pulsación larga: ver .puerta-campo).
    pegar: 'Pegar la clave',
    pegarAMano: 'No he podido pegar solo: mantén el dedo sobre las casillas y elige «Pegar».',
    borrar: 'Borrar',
    boton: 'Abrir la misión',
    comprobando: 'Comprobando…',
    tardando: 'Con poca cobertura esto tarda un poco. No cierres la pantalla…',
    dentro: '¡Misión abierta!',
    vacia: 'Pega o escribe primero la clave.',
    larga: 'Eso es demasiado largo para ser la clave. Pega solo la clave, sin el resto del mensaje.',
    mal: (pista, n) =>
      pista === 'corto'
        ? `Parece que falta ${n === MIN_CLAVE - 1 ? 'un carácter' : 'parte de la clave'}. Pega la clave completa.`
        : pista === 'espacios'
          ? 'Esa clave no es correcta. Tiene espacios en medio: comprueba que no sobren.'
          : pista === 'minusculas'
            ? 'Esa clave no es correcta: la has escrito en minúsculas. Prueba con MAYÚSCULAS.'
            : pista === 'ambiguos'
              ? 'Esa clave no es correcta. Ojo con el 0 (cero) y la O, y con el 1, la I y la l.'
              : 'Esa clave no es correcta. Distingue MAYÚSCULAS y minúsculas: compárala con el mensaje.',
    muchos: 'Demasiados intentos. Espera unos minutos y vuelve a probar.',
    muchosEspera: (espera) => `Demasiados intentos. Espera ${espera} y vuelve a probar.`,
    red: 'No se ha podido comprobar (poca cobertura). Tu clave sigue aquí: vuelve a pulsar «Abrir la misión».',
    rechazada: 'El servidor ha rechazado la petición (no es por la clave). Recarga la página y vuelve a probar.',
    cookies: 'Tu navegador no guarda la clave. Activa las cookies (en el iPhone: Ajustes > Safari > desactiva «Bloquear todas las cookies») y vuelve a probar.',
    socorro: '¿No te funciona? Escribe la clave aquí',
    sencillaTitulo: 'Escribe la clave',
    volver: 'Volver a las casillas',
    tecla: (c) => (/[0-9]/.test(c) ? `número ${c}` : `letra ${c}`),
    teclaBorrar: 'Borrar el último carácter',
    teclaPegar: 'Pegar la clave',
    teclaMovil: 'Usar el teclado del móvil',
    tecladoApp: 'Usar el teclado de la app',
    fueraDelAlfabeto: 'Esta clave lleva letras o signos que no están en nuestro teclado: escríbela con el del móvil.',
    pegarNoPropio: 'No he podido pegar solo. Escribe la clave con las teclas o usa el teclado del móvil (ABC).',
    anuncio: (c, n) => `${c}. ${n} caracteres`,
    grupo: (n) => `Clave de la misión, ${n} caracteres escritos`,
    borrada: 'Clave borrada.',
    teclado: 'Teclado',
    teclaAbc: 'ABC',
  },
  gl: {
    titulo: 'A túa clave',
    campo: 'Clave da misión',
    pista: 'Escríbea ou pégaa.',
    revisa: 'Compárala coa túa mensaxe.',
    desdeEnlace: 'Clave enchida desde o teu enlace. Toca a frecha.',
    pegado: (n) => `Pegada (${n}). Compárala coa túa mensaxe.`,
    pegar: 'Pegar a clave',
    pegarAMano: 'Non puiden pegar soa: mantén o dedo sobre as caselas e escolle «Pegar».',
    borrar: 'Borrar',
    boton: 'Abrir a misión',
    comprobando: 'Comprobando…',
    tardando: 'Con pouca cobertura isto tarda un pouco. Non peches a pantalla…',
    dentro: 'Misión aberta!',
    vacia: 'Pega ou escribe primeiro a clave.',
    larga: 'Iso é demasiado longo para ser a clave. Pega só a clave, sen o resto da mensaxe.',
    mal: (pista, n) =>
      pista === 'corto'
        ? `Semella que falta ${n === MIN_CLAVE - 1 ? 'un carácter' : 'parte da clave'}. Pega a clave completa.`
        : pista === 'espacios'
          ? 'Esa clave non é correcta. Ten espazos no medio: comproba que non sobren.'
          : pista === 'minusculas'
            ? 'Esa clave non é correcta: escribiches en minúsculas. Proba con MAIÚSCULAS.'
            : pista === 'ambiguos'
              ? 'Esa clave non é correcta. Ollo co 0 (cero) e a O, e co 1, a I e a l.'
              : 'Esa clave non é correcta. Distingue MAIÚSCULAS e minúsculas: compárala coa mensaxe.',
    muchos: 'Demasiados intentos. Agarda uns minutos e volve probar.',
    muchosEspera: (espera) => `Demasiados intentos. Agarda ${espera} e volve probar.`,
    red: 'Non se puido comprobar (pouca cobertura). A túa clave segue aquí: volve premer «Abrir a misión».',
    rechazada: 'O servidor rexeitou a petición (non é pola clave). Recarga a páxina e volve probar.',
    cookies: 'O teu navegador non garda a clave. Activa as cookies (no iPhone: Axustes > Safari > desactiva «Bloquear todas as cookies») e volve probar.',
    socorro: 'Non che funciona? Escribe aquí a clave',
    sencillaTitulo: 'Escribe a clave',
    volver: 'Volver ás caselas',
    tecla: (c) => (/[0-9]/.test(c) ? `número ${c}` : `letra ${c}`),
    teclaBorrar: 'Borrar o último carácter',
    teclaPegar: 'Pegar a clave',
    teclaMovil: 'Usar o teclado do móbil',
    tecladoApp: 'Usar o teclado da app',
    fueraDelAlfabeto: 'Esta clave leva letras ou signos que non están no noso teclado: escríbea co do móbil.',
    pegarNoPropio: 'Non puiden pegar soa. Escribe a clave coas teclas ou usa o teclado do móbil (ABC).',
    anuncio: (c, n) => `${c}. ${n} caracteres`,
    grupo: (n) => `Clave da misión, ${n} caracteres escritos`,
    borrada: 'Clave borrada.',
    teclado: 'Teclado',
    teclaAbc: 'ABC',
  },
}

type Estado = 'mirando' | 'abierta' | 'cerrada'

/** ¿La configuración dice que falta la clave? (`mission_unlocked` lo manda el servidor). */
export function claveHaceFalta(config: {
  mission_pass_required?: boolean
  mission_unlocked?: boolean
}): boolean {
  return config.mission_pass_required === true && config.mission_unlocked === false
}

/** Con la misión ya guardada en el móvil, lo que se espera a /api/config antes de abrir. */
export const ESPERA_DE_LA_PUERTA_CON_MISION_MS = 3000

/**
 * 23/11 («al abrir SAGA, 5 s en blanco y luego la bienvenida»): con la misión ya guardada Y sin clave que pedir, la puerta
 * abre YA y comprueba por detrás (si el servidor dijera que ahora hace falta, se cierra). Antes esperaba a /api/config
 * (hasta 3 s con la red dormida) delante de la bienvenida, y otra vez al pasar de la portada al jugador.
 */
export function estadoInicialDeLaPuerta(guardada: { mission_pass_required?: boolean; mission_unlocked?: boolean } | null): Estado {
  return guardada && !claveHaceFalta(guardada) ? 'abierta' : 'mirando'
}

export default function PuertaDeMision({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>(() => estadoInicialDeLaPuerta(getCachedPublicConfig()))

  useEffect(() => {
    let cancelado = false
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setEstado('abierta')
      return undefined
    }
    // 5/11 («se va la luz en casa»): en un móvil que ya tiene la misión, un servidor colgado dejaba la pantalla vacía
    // los 7 s del límite de /api/config antes de abrir. Con misión guardada se abre a los 3 s; el servidor sigue
    // pidiendo la clave en cada petición, así que no se salta nada.
    const conMisionGuardada = getCachedPublicConfig() !== null
    const abrirSiTarda = conMisionGuardada
      ? window.setTimeout(() => {
          if (!cancelado) setEstado((previo) => (previo === 'mirando' ? 'abierta' : previo))
        }, ESPERA_DE_LA_PUERTA_CON_MISION_MS)
      : 0
    fetchPublicConfig()
      .then((config) => {
        if (!cancelado) setEstado(claveHaceFalta(config) ? 'cerrada' : 'abierta')
      })
      .catch((fallo) => {
        // 15/10: con la clave puesta el servidor contesta 401 a TODA la API sin cookie: eso es «pide la clave».
        // Sin red a medias, en cambio, no se bloquea a nadie que ya tenga la misión cargada.
        const sinClave = fallo instanceof Error && /HTTP 401/.test(fallo.message)
        if (!cancelado) setEstado(sinClave ? 'cerrada' : 'abierta')
      })
    return () => {
      cancelado = true
      window.clearTimeout(abrirSiTarda)
    }
  }, [])

  // 20/11 (QA): mientras se mira, la MISMA portada de index.html (antes, un negro de 0,7 s a varios segundos); al
  // decidirse se queda encima y se funde sobre lo que toque (bienvenida, carga, login o clave), sin corte.
  const [portadaPuesta, setPortadaPuesta] = useState(true)
  const portada = portadaPuesta ? (
    <PortadaDeArranque saliendo={estado !== 'mirando'} alSalir={() => setPortadaPuesta(false)} />
  ) : null
  if (estado === 'mirando') return portada
  return (
    <>
      {estado === 'abierta' ? (
        children
      ) : (
        // Cualquier fallo al pintar la pantalla con casillas la cambia por el campo sencillo (y se avisa del error).
        <FronteraLocal
          zona="clave de misión"
          respaldo={() => <PantallaSencilla inicial={claveInicial()} alAbrir={() => window.location.reload()} />}
        >
          <PantallaDeClave alAbrir={() => window.location.reload()} />
        </FronteraLocal>
      )}
      {portada}
    </>
  )
}

/**
 * El fundido con el que la portada deja ver lo que hay debajo. 20/11 (QA, grabación fotograma a fotograma): con los
 * 320 ms del token se pasaba de la portada a la bienvenida en UN fotograma (corría dentro de la tarea larga de montar lo
 * de debajo). Ahora empieza cuando el navegador ya pinta de seguido (`alPintarDeSeguido`) y dura 1,5 veces el token
 * (480 ms). Con «reducir movimiento» el token ya vale la duración reducida.
 */
const FACTOR_DE_LA_SALIDA = 1.5
const SALIDA_DE_LA_PORTADA = `sagaPortadaSale calc(var(--saga-dur-larga) * ${FACTOR_DE_LA_SALIDA}) var(--saga-curva-sale) forwards`

/**
 * La portada mínima de `index.html` («SAGA» y su barrita sobre el fondo del tema), en React. Va idéntica a propósito:
 * si se cambia una, cambiar la otra. Encima de todo (también de la bienvenida) hasta terminar de fundirse.
 */
export function PortadaDeArranque({
  saliendo = false,
  alSalir,
}: {
  saliendo?: boolean
  alSalir?: () => void
}) {
  const [fundiendo, setFundiendo] = useState(false)
  useEffect(() => (saliendo ? alPintarDeSeguido(() => setFundiendo(true)) : undefined), [saliendo])
  return (
    <div
      aria-busy={saliendo ? undefined : true}
      aria-hidden={saliendo || undefined}
      data-saga-portada
      style={{ ...portadaFondo, animation: saliendo && fundiendo ? SALIDA_DE_LA_PORTADA : undefined }}
      onAnimationEnd={(evento) => {
        if (evento.animationName === 'sagaPortadaSale') alSalir?.()
      }}
    >
      <div style={{ textAlign: 'center' }}>
        <div style={portadaMarca}>SAGA</div>
        <div style={portadaPista}>
          <div style={portadaRelleno} />
        </div>
      </div>
      <style>
        {'@keyframes sagaArranque{0%{transform:translateX(-100%)}100%{transform:translateX(280%)}}' +
          '@keyframes sagaPortadaSale{from{opacity:1}to{opacity:0}}'}
      </style>
    </div>
  )
}

// Los mismos valores que la portada de index.html (que no puede leer este archivo).
const portadaFondo: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1000010,
  display: 'grid',
  placeItems: 'center',
  background: 'var(--theme-bg,#020617)', // no-tema: copia de la portada de index.html
  color: '#fff', // no-tema: copia de la portada de index.html
  fontFamily: 'system-ui,sans-serif',
}
const portadaMarca: CSSProperties = {
  fontWeight: 900,
  letterSpacing: '.18em',
  fontSize: 40,
  paddingLeft: '.18em',
}
const portadaPista: CSSProperties = {
  width: 180,
  height: 5,
  borderRadius: 3,
  background: 'rgba(255,255,255,.15)', // no-tema: copia de la portada de index.html
  margin: '18px auto 0',
  overflow: 'hidden',
}
const portadaRelleno: CSSProperties = {
  width: '38%',
  height: '100%',
  borderRadius: 3,
  background: '#38bdf8', // no-tema: copia de la portada de index.html
  animation: 'sagaArranque 1.4s ease-in-out infinite',
}

/**
 * Lo escrito, tal cual (mayúsculas y minúsculas incluidas: el servidor las distingue), en monoespaciada para que 0/O y
 * 1/I/l no se confundan. Hasta 19 caracteres, casillas con raya: 10 siempre (el vacío se entiende solo) y una más que
 * la última escrita, en filas de dos grupos de 5. Con más, grupos de 5 en texto que baja de línea (casillas de 15 px no
 * se leen). Decorativo (`aria-hidden`): el campo de verdad está debajo.
 */
function Casillas({ letras, acertada }: { letras: string[]; acertada: boolean }) {
  const d = disposicion(letras.length, acertada || letras.length === MIN_CASILLAS)
  if (d.modo === 'texto') {
    const grupos = partir(letras, 5)
    return (
      <div className="puerta-texto" data-modo="texto">
        {grupos.map((g, i) => (
          <span key={i} className="puerta-grupo-texto">
            {g.map((l, j) => (
              <span key={j}>{l === ' ' ? '·' : l}</span>
            ))}
            {i === grupos.length - 1 && !acertada ? <i className="puerta-cursor" /> : null}
          </span>
        ))}
      </div>
    )
  }
  const casillas = Array.from({ length: d.total }, (_, i) => letras[i] ?? '')
  return (
    <div className="puerta-casillas" data-modo="casillas">
      {partir(partir(casillas, 5), 2).map((fila, f) => (
        <div className="puerta-fila" key={f}>
          {fila.map((grupo, g) => (
            <div className="puerta-grupo" key={g}>
              {grupo.map((l, k) => {
                const i = f * 10 + g * 5 + k
                return (
                  <span
                    key={i}
                    className={`puerta-casilla${l ? ' puerta-casilla-llena' : ''}${i === letras.length && !acertada ? ' puerta-casilla-activa' : ''}`}
                  >
                    {l === ' ' ? '·' : l}
                  </span>
                )
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

const ICONOS = {
  pegar: (
    <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="4.5" width="14" height="17" rx="2.5" />
      <rect x="8.5" y="2.5" width="7" height="4" rx="1.5" fill="currentColor" />
    </svg>
  ),
  abrir: (
    <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12h15M13 6l6 6-6 6" />
    </svg>
  ),
  dentro: (
    <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ),
  comprobando: (
    <svg className="puerta-giro" viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" strokeDasharray="38 16" />
    </svg>
  ),
}

/** La clave de un enlace de invitación o la escrita antes de que el móvil recargara la página (sólo esta pestaña). */
const BORRADOR = 'saga:clave-borrador'
function leerBorrador(): string {
  try {
    return window.sessionStorage.getItem(BORRADOR) ?? ''
  } catch {
    return ''
  }
}
function guardarBorrador(valor: string): void {
  try {
    if (valor) window.sessionStorage.setItem(BORRADOR, valor)
    else window.sessionStorage.removeItem(BORRADOR)
  } catch {
    // sin almacenamiento (ventana privada, bloqueado): se sigue sin borrador
  }
}

/**
 * Lo que se hace al pulsar «Abrir la misión», en la pantalla con casillas y en el campo sencillo: manda la clave y, si el
 * servidor la acepta, comprueba que el navegador GUARDÓ la cookie (con «bloquear todas las cookies» el servidor dice ok y
 * la puerta volvía a pedir la clave sin decir nada). `codigo` ya viene normalizado y validado.
 */
async function abrirConClave(codigo: string, t: Texto): Promise<{ ok: true } | { ok: false; error: string }> {
  let ultimo: unknown = null
  // La clave tal cual y, sólo si «incorrecta» y lleva espacios dentro, sin ellos (un código copiado por grupos).
  for (const intento of variantesDeClave(codigo)) {
    try {
      await unlockMission(intento)
      ultimo = null
      break
    } catch (fallo) {
      ultimo = fallo
      if (!(fallo instanceof FalloDeEntrada && fallo.motivo === 'incorrecto')) break
    }
  }
  if (ultimo === null) {
    try {
      await fetchPublicConfig()
    } catch (fallo) {
      // 401 con la clave recién aceptada: la cookie no se ha guardado. Cualquier otro fallo (sin red) no impide entrar.
      if (fallo instanceof Error && /HTTP 401/.test(fallo.message)) return { ok: false, error: t.cookies }
    }
    return { ok: true }
  }
  // Sólo un 403 «wrong …» es «esa clave no abre»; sin red o servidor caído no se culpa a la clave, y un rechazo
  // (401, filtro de origen…) tampoco se disfraza de falta de cobertura.
  const f = ultimo instanceof FalloDeEntrada ? ultimo : null
  return {
    ok: false,
    error:
      f?.motivo === 'incorrecto'
        ? t.mal(pistaDeClaveIncorrecta(codigo), codigo.length)
        : f?.motivo === 'demasiados'
          ? f.esperaS
            ? t.muchosEspera(textoDeEspera(f.esperaS))
            : t.muchos
          : f?.motivo === 'rechazada' || f?.motivo === 'clave-de-mision'
            ? t.rechazada
            : t.red,
  }
}

/** La clave con la que arranca la pantalla: la del enlace, o la escrita antes de recargar. Nunca lanza. */
function claveInicial(): string {
  try {
    return codigoDeEnlace(window.location.hash, window.location.search) || leerBorrador()
  } catch {
    return ''
  }
}

/**
 * El campo sencillo: un `<input>` de texto normal, visible, sin casillas ni transparencias ni API del diseño (ni
 * portapapeles, ni `visualViewport`), con el botón de siempre. Es la salida de emergencia: se llega a él con el enlace
 * «¿No te funciona?», o solo si la pantalla con casillas falla al pintarse. Lo único que usa es lo mínimo para entrar.
 */
function PantallaSencilla({ inicial, alAbrir, alVolver }: { inicial: string; alAbrir: () => void; alVolver?: () => void }) {
  const t = TEXTOS[getLocale()] ?? TEXTOS.es
  const [clave, setClave] = useState(inicial)
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    if (trabajando) return
    const codigo = normalizarCodigo(clave)
    if (!codigo) return setError(t.vacia)
    if (codigo.length > MAX_CLAVE) return setError(t.larga)
    setTrabajando(true)
    setError('')
    const r = await abrirConClave(codigo, t)
    if (r.ok) {
      guardarBorrador('')
      window.setTimeout(alAbrir, 300)
      return
    }
    setError(r.error)
    setTrabajando(false)
  }

  return (
    <main className="puerta-pantalla puerta-simple" style={fondo}>
      <style>{ESTILO}</style>
      <form className="puerta-simple-forma" onSubmit={enviar} noValidate>
        <h1 className="puerta-simple-titulo">{t.sencillaTitulo}</h1>
        <label htmlFor="puerta-clave-simple" className="puerta-simple-etiqueta">
          {t.campo}
        </label>
        <input
          id="puerta-clave-simple"
          className="puerta-simple-campo"
          type="text"
          name="clave-mision"
          value={clave}
          onChange={(evento) => {
            setClave(normalizarTecleado(evento.target.value).slice(0, MAX_CLAVE))
            if (error) setError('')
          }}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          inputMode="text"
          maxLength={MAX_CLAVE}
          data-1p-ignore
          data-lpignore="true"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'puerta-error-simple' : undefined}
        />
        {error ? (
          <p id="puerta-error-simple" role="alert" className="puerta-simple-error">
            {error}
          </p>
        ) : null}
        <button type="submit" className="puerta-simple-boton" disabled={trabajando}>
          {trabajando ? t.comprobando : t.boton}
        </button>
        {alVolver ? (
          <button type="button" className="puerta-socorro" onClick={alVolver}>
            {t.volver}
          </button>
        ) : null}
      </form>
    </main>
  )
}

function PantallaDeClave({ alAbrir }: { alAbrir: () => void }) {
  const t = TEXTOS[getLocale()] ?? TEXTOS.es
  // Un enlace de invitación con la clave (`/#clave=…`) la deja puesta; NO entra solo (un fallo gastaría un intento).
  const [desdeEnlace] = useState(() =>
    typeof window === 'undefined' ? '' : codigoDeEnlace(window.location.hash, window.location.search)
  )
  const [claveIni] = useState(() => claveInicial())
  const [clave, setClave] = useState(claveIni)
  const claveRef = useRef(claveIni)
  // El teclado propio es el de siempre; el del móvil, si se elige (se recuerda) o si la clave lleva algo que el propio no escribe.
  const [modo, setModo] = useState<ModoDeTeclado>(() => tecladoInicial(claveIni, leerEleccionDeTeclado()))
  const [anuncio, setAnuncio] = useState('')
  const pulsacionLarga = useRef(0)
  // Con el teclado propio, un primer toque en «Abrir» con la clave a medias avisa en vez de gastar un intento.
  const avisadoCorto = useRef(false)
  const fuera = fueraDelAlfabeto(clave)
  const propio = modo === 'propio' && !fuera
  const teclado = useTeclado()
  // La página de detrás, oscura como la pantalla: sin franja clara abajo si el área visible no llega al borde.
  useEffect(() => {
    document.documentElement.classList.add('saga-puerta-abierta')
    return () => document.documentElement.classList.remove('saga-puerta-abierta')
  }, [])
  // La clave sale de la dirección en cuanto se ha leído: no se queda en el historial ni en lo que se comparta.
  useEffect(() => {
    if (!desdeEnlace) return
    const { pathname, search, hash } = window.location
    window.history.replaceState(window.history.state, '', direccionSinCodigo(pathname, search, hash))
    guardarBorrador(desdeEnlace) // si el móvil recarga antes de entrar, la clave sigue ahí
  }, [desdeEnlace])
  const [trabajando, setTrabajando] = useState(false)
  const [tardando, setTardando] = useState(false)
  const [acertada, setAcertada] = useState(false)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState(() => (desdeEnlace ? (fueraDelAlfabeto(claveIni) ? t.fueraDelAlfabeto : t.desdeEnlace) : ''))
  // Salida de emergencia: el enlace «¿No te funciona?» se ve siempre y cobra relieve tras 2 fallos o 20 s sin entrar.
  const [fallos, setFallos] = useState(0)
  const [veinteSegundos, setVeinteSegundos] = useState(false)
  const [sencillo, setSencillo] = useState(false)
  const campo = useRef<HTMLInputElement | null>(null)
  const fichas = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const id = window.setTimeout(() => setVeinteSegundos(true), 20000)
    return () => window.clearTimeout(id)
  }, [])
  // Con poca cobertura la comprobación tarda: que se vea que sigue y no se cierre.
  useEffect(() => {
    if (!trabajando) {
      setTardando(false)
      return undefined
    }
    const id = window.setTimeout(() => setTardando(true), 3000)
    return () => window.clearTimeout(id)
  }, [trabajando])

  function poner(valor: string) {
    claveRef.current = valor
    avisadoCorto.current = false
    setClave(valor)
    guardarBorrador(valor)
  }

  // Teclas del teclado propio: sobre la última clave (no la de la pantalla), por si se tocan dos seguidas.
  function escribir(c: string) {
    const nueva = anadirLetra(claveRef.current, c, MAX_CLAVE)
    poner(nueva)
    setError('')
    setAviso('')
    setAnuncio(t.anuncio(c, [...nueva].length))
  }

  function borrarUna() {
    const nueva = quitarUltima(claveRef.current)
    poner(nueva)
    setError('')
    setAviso('')
    setAnuncio(t.anuncio(t.teclaBorrar, [...nueva].length))
  }

  function borrarTodo() {
    poner('')
    setError('')
    setAviso(t.borrada)
    setAnuncio(t.borrada)
  }

  function cambiarTeclado(nuevo: ModoDeTeclado) {
    guardarEleccionDeTeclado(nuevo)
    // Pintado ya, y luego el foco: dentro del mismo toque, que es lo que pide iOS para sacar el teclado.
    flushSync(() => setModo(nuevo))
    if (nuevo === 'movil') campo.current?.focus()
  }

  // Lo pegado (portapapeles o botón): normalizado y enseñado antes de entrar. Más largo que cualquier clave: se avisa.
  function aplicarPegado(pegado: string) {
    if (pegado.length > MAX_CLAVE) {
      poner(pegado.slice(0, MAX_CLAVE))
      setError(t.larga)
      setAviso('')
      return
    }
    poner(pegado)
    setError('')
    setAviso(modo === 'propio' && fueraDelAlfabeto(pegado) ? t.fueraDelAlfabeto : t.pegado(pegado.length))
  }

  async function enviar(evento?: React.FormEvent) {
    evento?.preventDefault()
    if (trabajando) return
    const codigo = normalizarCodigo(clave)
    if (!codigo) {
      setError(t.vacia)
      if (!propio) campo.current?.focus()
      return
    }
    if (codigo.length > MAX_CLAVE) {
      setError(t.larga)
      return
    }
    // Clave a medias con el teclado propio: se dice y no se gasta un intento; si se insiste, se prueba (puede haber claves cortas).
    if (propio && [...codigo].length < MIN_CLAVE && !avisadoCorto.current) {
      avisadoCorto.current = true
      setError(t.mal('corto', [...codigo].length))
      return
    }
    setTrabajando(true)
    setError('')
    setAviso('')
    const r = await abrirConClave(codigo, t)
    if (r.ok) {
      guardarBorrador('')
      setAcertada(true)
      // Un instante para ver las casillas en verde antes de entrar.
      window.setTimeout(alAbrir, 650)
      return
    }
    setError(r.error)
    setFallos((n) => n + 1)
    // Que tiemblen sin volver a crearlas (si se recrean, repiten la caída y desaparecen un instante).
    try {
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
        fichas.current?.animate(
          [
            { transform: 'translateX(0)' },
            { transform: 'translateX(-8px)' },
            { transform: 'translateX(8px)' },
            { transform: 'translateX(-6px)' },
            { transform: 'translateX(0)' },
          ],
          { duration: 420, easing: 'ease-in-out' }
        )
    } catch {
      // un navegador sin animaciones web: la pantalla sigue igual, sin temblor
    }
    setTrabajando(false)
    if (!propio) campo.current?.focus()
  }

  // El botón «Pegar» (con el campo vacío): si el navegador no deja leer el portapapeles, al campo y que se pegue con
  // la pulsación larga. Con el portapapeles leído NO se enfoca el campo: no hay que sacar el teclado para nada.
  async function pegar() {
    const pegado = await leerCodigoDelPortapapeles(MAX_CLAVE + 1)
    if (pegado) {
      aplicarPegado(pegado)
      return
    }
    // Con el teclado propio no se saca el del móvil por esto: se dice cómo seguir.
    if (propio) {
      setAviso(t.pegarNoPropio)
      return
    }
    setAviso(t.pegarAMano)
    campo.current?.focus()
  }

  if (sencillo) return <PantallaSencilla inicial={clave} alAbrir={alAbrir} alVolver={() => setSencillo(false)} />

  const letras = [...clave]
  const hayCodigo = letras.length > 0
  const urgente = fallos >= 2 || veinteSegundos
  // Con el teclado propio, Pegar es una tecla y el botón redondo es siempre «Abrir»; con el del móvil, como siempre.
  const etiqueta = acertada ? t.dentro : trabajando ? t.comprobando : hayCodigo || propio ? t.boton : t.pegar
  const icono = acertada ? ICONOS.dentro : trabajando ? ICONOS.comprobando : hayCodigo || propio ? ICONOS.abrir : ICONOS.pegar

  return (
    // Con el teclado abierto la pantalla ocupa SÓLO lo que se ve: las casillas y el botón quedan justo encima del
    // teclado (antes quedaban debajo, en iPhone sin poder desplazarse) y lo de arriba se pliega (revisión 20/10).
    <main
      style={
        teclado ? { ...fondo, top: teclado.arriba, height: teclado.alto, bottom: 'auto' } : fondo
      }
      className={`puerta-pantalla${teclado ? ' puerta-con-teclado' : ''}${propio ? ' puerta-propio' : ''}`}
    >
      <style>{ESTILO}</style>
      <div className="puerta-foto" aria-hidden="true" />
      <div className="puerta-velo" aria-hidden="true" />
      <form
        onSubmit={enviar}
        className="puerta-forma"
        aria-labelledby="puerta-titulo"
        data-estado={acertada ? 'ok' : error ? 'error' : undefined}
        noValidate
      >
        <section className="puerta-arriba" aria-hidden="true">
          <div className="puerta-emblema">
            <img src="/saga-app-icon.svg" alt="" width={88} height={88} />
          </div>
        </section>
        <section className="puerta-abajo">
          <h1 id="puerta-titulo" className="puerta-titulo">
            {t.titulo}
          </h1>
          <label htmlFor="puerta-clave" className="puerta-oculto">
            {t.campo}
          </label>
          {/* El campo de verdad, encima de las casillas y a todo su tamaño: tocar una casilla es tocar el campo. */}
          <div className="puerta-mesa" role="group" aria-label={t.grupo(letras.length)}>
            <input
              id="puerta-clave"
              ref={campo}
              className={`puerta-campo${propio ? ' puerta-campo-propio' : ''}`}
              readOnly={propio}
              tabIndex={propio ? -1 : undefined}
              aria-hidden={propio ? true : undefined}
              type="text"
              name="clave-mision"
              value={clave}
              onChange={(evento) => {
                poner(normalizarTecleado(evento.target.value).slice(0, MAX_CLAVE))
                if (error) setError('')
                if (aviso) setAviso('')
              }}
              // 27/11: lo pegado llega sin espacios ni saltos de línea en los bordes (copiado de un mensaje).
              // 2/12: y sin comillas, «Clave:», guiones largos ni caracteres invisibles; se enseña antes de entrar.
              onPaste={(evento) => {
                const pegado = limpiarCodigoPegado(evento.clipboardData.getData('text'), MAX_CLAVE + 1)
                if (!pegado) return
                evento.preventDefault()
                aplicarPegado(pegado)
              }}
              // 30/10: el cursor es invisible; al volver a tocar se quedaba donde caía el dedo (a menudo al principio)
              // y lo nuevo se escribía delante. Siempre al final, tras la última letra. 27/11: sólo el cursor suelto; una
              // selección (la de la pulsación larga del iPhone) se respeta, o se cerraba su menú «Pegar» al momento.
              onSelect={(evento) => {
                const c = evento.currentTarget
                const fin = c.value.length
                if (c.selectionStart === c.selectionEnd && c.selectionStart !== fin) c.setSelectionRange(fin, fin)
              }}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              inputMode={propio ? 'none' : 'text'}
              maxLength={MAX_CLAVE}
              data-1p-ignore
              data-lpignore="true"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'puerta-error' : 'puerta-pista'}
            />
            <div ref={fichas} className="puerta-fichas" aria-hidden="true">
              <Casillas letras={letras} acertada={acertada} />
            </div>
            {propio ? (
              // Pulsación larga sobre las casillas = Pegar (con el teclado propio el campo de verdad no se toca).
              <div
                className="puerta-pulsar"
                aria-hidden="true"
                onPointerDown={() => {
                  window.clearTimeout(pulsacionLarga.current)
                  pulsacionLarga.current = window.setTimeout(() => void pegar(), 550)
                }}
                onPointerUp={() => window.clearTimeout(pulsacionLarga.current)}
                onPointerCancel={() => window.clearTimeout(pulsacionLarga.current)}
                onPointerLeave={() => window.clearTimeout(pulsacionLarga.current)}
                onContextMenu={(evento) => evento.preventDefault()}
              />
            ) : null}
          </div>
          {error ? (
            <p id="puerta-error" role="alert" className="puerta-error">
              {error}
            </p>
          ) : (
            <p id="puerta-pista" className={`puerta-ayuda${aviso || (trabajando && tardando) ? '' : ' puerta-pista-fija'}`} aria-live="polite">
              {trabajando && tardando ? t.tardando : hayCodigo ? aviso || t.revisa : aviso || t.pista}
            </p>
          )}
          <p className="puerta-oculto" aria-live="polite">
            {anuncio}
          </p>
          <div className="puerta-pie">
            <span aria-hidden="true" />
            <button
              type="button"
              className={`puerta-redondo${acertada ? ' puerta-redondo-ok' : ''}${propio && letras.length < MIN_CLAVE ? ' puerta-redondo-vacio' : ''}`}
              aria-label={etiqueta}
              disabled={trabajando || acertada}
              data-puerta-pegar={hayCodigo || propio ? undefined : ''}
              onClick={() => (hayCodigo || propio ? void enviar() : void pegar())}
            >
              {icono}
            </button>
            {hayCodigo && !trabajando && !acertada && !propio ? (
              <button
                type="button"
                className="puerta-borrar"
                data-puerta-borrar
                onClick={() => {
                  poner('')
                  setError('')
                  setAviso('')
                }}
              >
                {t.borrar}
              </button>
            ) : (
              <span aria-hidden="true" />
            )}
          </div>
          <p className="puerta-etiqueta" aria-hidden="true">
            {etiqueta}
          </p>
          {propio && !acertada ? (
            <TecladoDeClave
              textos={{ tecla: t.tecla, borrar: t.teclaBorrar, pegar: t.teclaPegar, movil: t.teclaMovil, teclado: t.teclado, abc: t.teclaAbc }}
              onLetra={escribir}
              onBorrar={borrarUna}
              onBorrarTodo={borrarTodo}
              onPegar={() => void pegar()}
              onMovil={() => cambiarTeclado('movil')}
              deshabilitado={trabajando}
            />
          ) : null}
          {!propio && !fuera && !acertada ? (
            <button type="button" className="puerta-socorro" data-puerta-teclado-app onClick={() => cambiarTeclado('propio')}>
              {t.tecladoApp}
            </button>
          ) : null}
          {!acertada ? (
            <button
              type="button"
              className={`puerta-socorro${urgente ? ' puerta-socorro-grande' : ''}`}
              data-puerta-socorro
              onClick={() => setSencillo(true)}
            >
              {t.socorro}
            </button>
          ) : null}
        </section>
      </form>
    </main>
  )
}

// Sin la abreviatura `inset`: al cerrarse el teclado React quita `top`/`height`/`bottom` y, con `inset`, la pantalla se
// quedaba sin arriba ni abajo (del alto de su contenido, con el fondo oscuro debajo).
const fondo: CSSProperties = {
  position: 'fixed',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  background: '#050c16',
  color: '#f8fafc',
  fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif',
  overflow: 'hidden',
}

const ESTILO = `
html.saga-puerta-abierta, html.saga-puerta-abierta body, html.saga-puerta-abierta #root { background: #050c16; }
.puerta-pantalla {
  --pu-azul: 56,189,248;
  --pu-tinta: 6,32,51;
  --pu-blanco: 255,255,255;
  --pu-negro: 14,11,9;
  --pu-coral: 255,128,114;
  --pu-verde: 74,222,128;
  --pu-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, "Roboto Mono", "Cousine", monospace;
  --pu-ancho: min(34px, calc((100vw - 112px) / 10));
}
.puerta-foto { position: absolute; inset: 0; background: rgb(var(--pu-negro)) url(/login-fondo.jpg) center 24% / cover; }
.puerta-velo { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(var(--pu-negro), .5) 0%, rgba(var(--pu-negro), 0) 18%, rgba(var(--pu-negro), 0) 38%, rgba(var(--pu-negro), .93) 66%, rgb(var(--pu-negro)) 100%); }
.puerta-forma { position: relative; height: 100%; display: grid; grid-template-rows: 1fr auto; max-width: 460px; margin: 0 auto; padding: calc(env(safe-area-inset-top, 0px) + 18px) 22px calc(max(env(safe-area-inset-bottom, 0px), 10px) + 20px); overflow-y: auto; overscroll-behavior: contain; }
.puerta-arriba { display: grid; place-items: center; align-content: center; min-height: 0; }
.puerta-emblema img { display: block; width: 88px; height: 88px; border-radius: 50%; box-shadow: 0 8px 30px rgba(var(--pu-negro), .5); }
.puerta-abajo { grid-row: 2; display: grid; gap: 10px; justify-items: stretch; }
.puerta-titulo { margin: 0; text-align: center; font-size: 32px; line-height: 1.1; font-weight: 900; letter-spacing: -.01em; text-shadow: 0 2px 16px rgba(var(--pu-negro), .6); }
.puerta-oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.puerta-mesa { position: relative; display: grid; place-items: center; min-height: 72px; padding: 12px 0; }
/* 27/11: SIN opacity: 0. Safari (iPhone) no saca el menú «Pegar» ni la selección en un campo transparente del todo: el
   campo se ve (opacidad 1) pero su texto, fondo y cursor no; lo que se ve son las casillas de debajo. */
.puerta-campo { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 1; font-size: 16px; border: 0; background: transparent; color: transparent; caret-color: transparent; cursor: text; z-index: 1; -webkit-user-select: text; user-select: text; -webkit-touch-callout: default; -webkit-tap-highlight-color: transparent; border-radius: 12px; }
.puerta-campo:focus { outline: none; }
.puerta-fichas { width: 100%; pointer-events: none; }
.puerta-casillas { display: grid; gap: 14px; justify-items: center; }
.puerta-fila { display: flex; gap: 20px; justify-content: flex-start; width: calc(var(--pu-ancho) * 10 + 68px); }
.puerta-grupo { display: flex; gap: 6px; }
.puerta-casilla { position: relative; display: grid; place-items: center; box-sizing: border-box; width: var(--pu-ancho); height: calc(var(--pu-ancho) * 1.55); border-bottom: 3px solid rgba(var(--pu-blanco), .32); font-family: var(--pu-mono); font-weight: 800; font-size: calc(var(--pu-ancho) * 1.05); line-height: 1; color: rgb(var(--pu-blanco)); transition: border-color .2s; }
.puerta-casilla-llena { border-bottom-color: rgb(var(--pu-blanco)); }
.puerta-casilla-activa::after { content: ''; position: absolute; left: 50%; top: 18%; bottom: 14%; width: 3px; margin-left: -1.5px; border-radius: 2px; background: rgb(var(--pu-azul)); animation: puerta-late 1.1s steps(2, start) infinite; }
.puerta-campo:not(:focus) + .puerta-fichas .puerta-casilla-activa::after { animation: none; opacity: .55; }
.puerta-texto { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px 18px; padding: 4px 0 10px; border-bottom: 3px solid rgba(var(--pu-blanco), .32); font-family: var(--pu-mono); font-weight: 800; font-size: clamp(20px, 6.2vw, 26px); line-height: 1.2; letter-spacing: .06em; color: rgb(var(--pu-blanco)); overflow-wrap: anywhere; }
.puerta-grupo-texto { display: inline-flex; align-items: center; }
.puerta-cursor { display: inline-block; width: 3px; height: 1.1em; margin-left: 3px; border-radius: 2px; background: rgb(var(--pu-azul)); animation: puerta-late 1.1s steps(2, start) infinite; }
.puerta-forma[data-estado="error"] .puerta-casilla, .puerta-forma[data-estado="error"] .puerta-texto { color: rgb(var(--pu-coral)); }
.puerta-forma[data-estado="error"] .puerta-casilla, .puerta-forma[data-estado="error"] .puerta-casilla-llena, .puerta-forma[data-estado="error"] .puerta-texto { border-bottom-color: rgb(var(--pu-coral)); }
.puerta-forma[data-estado="ok"] .puerta-casilla, .puerta-forma[data-estado="ok"] .puerta-texto { color: rgb(var(--pu-verde)); border-bottom-color: rgb(var(--pu-verde)); }
.puerta-ayuda, .puerta-error { margin: 0; text-align: center; font-size: 15px; line-height: 1.35; min-height: 2.7em; }
.puerta-ayuda { color: rgba(var(--pu-blanco), .8); }
.puerta-error { font-weight: 700; color: rgb(var(--pu-coral)); }
.puerta-pie { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; justify-items: center; margin-top: 6px; }
.puerta-redondo { width: 72px; height: 72px; padding: 0; border: 0; border-radius: 50%; display: grid; place-items: center; background: rgb(var(--pu-azul)); color: rgb(var(--pu-tinta)); box-shadow: 0 10px 28px rgba(var(--pu-azul), .35); cursor: pointer; -webkit-tap-highlight-color: transparent; transition: transform .12s, background .25s; }
.puerta-redondo:active:not(:disabled) { transform: scale(.94); }
.puerta-redondo:disabled { cursor: default; }
.puerta-redondo-ok { background: rgb(var(--pu-verde)); box-shadow: 0 10px 28px rgba(var(--pu-verde), .35); }
.puerta-redondo:focus-visible, .puerta-borrar:focus-visible { outline: 3px solid rgb(var(--pu-blanco)); outline-offset: 3px; }
.puerta-borrar { justify-self: start; min-width: 48px; min-height: 48px; padding: 0 12px; border: 0; background: none; color: rgba(var(--pu-blanco), .88); font: 700 15px Inter, "Segoe UI", system-ui, sans-serif; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.puerta-etiqueta { margin: 0; text-align: center; font-size: 16px; font-weight: 800; min-height: 1.3em; }
.puerta-giro { animation: puerta-gira .9s linear infinite; }
.puerta-campo-propio { pointer-events: none; }
.puerta-pulsar { position: absolute; inset: 0; z-index: 2; touch-action: manipulation; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
.puerta-redondo-vacio { opacity: .55; }
.puerta-teclas { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 3px; margin: 4px -14px 0; touch-action: manipulation; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.puerta-tecla { min-width: 0; min-height: 50px; padding: 0; border: 0; border-radius: 10px; display: grid; place-items: center; background: rgba(var(--pu-blanco), .14); color: rgb(var(--pu-blanco)); font: 800 22px var(--pu-mono); touch-action: manipulation; -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; cursor: pointer; }
.puerta-tecla-especial { background: rgba(var(--pu-blanco), .07); font: 700 15px Inter, "Segoe UI", system-ui, sans-serif; }
.puerta-tecla-activa { background: rgba(var(--pu-azul), .6); }
.puerta-tecla:focus-visible { outline: 3px solid rgb(var(--pu-blanco)); outline-offset: 2px; }
.puerta-tecla:disabled { opacity: .5; cursor: default; }
.puerta-propio .puerta-casilla-activa::after { animation: puerta-late 1.1s steps(2, start) infinite; opacity: 1; }
.puerta-propio .puerta-forma { padding-bottom: calc(max(env(safe-area-inset-bottom, 0px), 6px) + 8px); }
.puerta-propio .puerta-abajo { gap: 6px; }
.puerta-propio .puerta-titulo { font-size: 26px; }
.puerta-propio .puerta-mesa { min-height: 60px; padding: 6px 0; }
.puerta-propio .puerta-redondo { width: 60px; height: 60px; }
.puerta-propio .puerta-pie { margin-top: 0; }
.puerta-propio .puerta-ayuda, .puerta-propio .puerta-error { min-height: 1.35em; }
.puerta-propio .puerta-error { min-height: 2.7em; }
.puerta-propio .puerta-socorro { min-height: 44px; }
.puerta-propio .puerta-arriba { display: none; }
@media (min-height: 800px) {
.puerta-propio .puerta-arriba { display: grid; }
.puerta-propio .puerta-tecla { min-height: 54px; }
}
@media (max-height: 700px) {
.puerta-propio .puerta-etiqueta { display: none; }
.puerta-propio .puerta-titulo { font-size: 22px; }
}
@media (max-height: 640px) and (orientation: portrait) {
.puerta-propio .puerta-pista-fija { display: none; }
}
@media (orientation: landscape) and (max-height: 560px) {
.puerta-propio .puerta-arriba { display: none; }
.puerta-propio .puerta-titulo { font-size: 20px; }
.puerta-propio .puerta-etiqueta { display: none; }
.puerta-propio .puerta-forma { padding-top: calc(env(safe-area-inset-top, 0px) + 8px); padding-left: max(env(safe-area-inset-left, 0px), 16px); padding-right: max(env(safe-area-inset-right, 0px), 16px); }
}
@media (orientation: landscape) and (max-height: 560px) and (min-width: 700px) {
.puerta-propio { --pu-ancho: clamp(18px, calc(((100vw - 50px) * .465 - 68px) / 10), 34px); }
.puerta-propio .puerta-forma { max-width: 960px; }
.puerta-propio .puerta-abajo { grid-row: 1 / span 2; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); column-gap: 18px; row-gap: 4px; align-content: center; align-items: center; }
.puerta-propio .puerta-abajo > * { grid-column: 1; }
.puerta-propio .puerta-abajo > .puerta-teclas { grid-column: 2; grid-row: 1 / span 6; margin: 0; }
}
.puerta-socorro { justify-self: center; min-height: 48px; padding: 0 14px; border: 0; background: none; color: rgba(var(--pu-blanco), .85); font: 600 14px Inter, "Segoe UI", system-ui, sans-serif; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.puerta-socorro-grande { font-size: 17px; font-weight: 800; color: rgb(var(--pu-azul)); }
.puerta-simple { overflow-y: auto; background: rgb(var(--pu-negro)); }
.puerta-simple-forma { box-sizing: border-box; max-width: 460px; min-height: 100%; margin: 0 auto; padding: calc(env(safe-area-inset-top, 0px) + 28px) 22px calc(env(safe-area-inset-bottom, 0px) + 28px); display: flex; flex-direction: column; justify-content: center; gap: 14px; }
.puerta-simple-titulo { margin: 0; font-size: 28px; line-height: 1.15; font-weight: 900; }
.puerta-simple-etiqueta { font-size: 16px; font-weight: 700; }
.puerta-simple-campo { box-sizing: border-box; width: 100%; min-height: 60px; padding: 0 14px; border: 2px solid rgb(var(--pu-blanco)); border-radius: 12px; background: rgb(var(--pu-blanco)); color: rgb(var(--pu-negro)); font: 800 22px var(--pu-mono); letter-spacing: .04em; }
.puerta-simple-error { margin: 0; font-size: 16px; line-height: 1.35; font-weight: 700; color: rgb(var(--pu-coral)); }
.puerta-simple-boton { min-height: 60px; border: 0; border-radius: 14px; background: rgb(var(--pu-azul)); color: rgb(var(--pu-tinta)); font: 800 19px Inter, "Segoe UI", system-ui, sans-serif; cursor: pointer; }
.puerta-simple-boton:disabled { opacity: .7; }
.puerta-con-teclado .puerta-arriba { display: none; }
.puerta-con-teclado .puerta-forma { padding-top: 10px; padding-bottom: 10px; }
.puerta-con-teclado .puerta-titulo { font-size: 22px; }
.puerta-con-teclado .puerta-abajo { gap: 6px; }
.puerta-con-teclado .puerta-redondo { width: 60px; height: 60px; }
.puerta-con-teclado .puerta-mesa { min-height: 64px; padding: 6px 0; }
@media (max-height: 620px) {
.puerta-arriba { display: none; }
.puerta-forma { padding-top: 10px; padding-bottom: 12px; }
.puerta-titulo { font-size: 24px; }
.puerta-abajo { gap: 6px; }
.puerta-redondo { width: 60px; height: 60px; }
}
@media (max-height: 460px) {
.puerta-etiqueta, .puerta-titulo { display: none; }
}
@keyframes puerta-gira { to { transform: rotate(360deg); } }
@keyframes puerta-late { 50% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
.puerta-casilla, .puerta-redondo { transition: none; }
.puerta-casilla-activa::after, .puerta-cursor, .puerta-propio .puerta-casilla-activa::after { animation: none; }
}
`
