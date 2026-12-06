/**
 * ¿Hay red ahora mismo? Lo que dicen las últimas peticiones, no el icono.
 *
 * `navigator.onLine` sólo sabe si hay una interfaz de red: con una barra de
 * cobertura dice «online» y las peticiones se cuelgan ocho segundos cada una.
 * Sin esto, cada nodo completado en un tramo malo empezaba por esperar ese
 * corte antes de guardarse en el móvil, y cinco nodos seguidos eran casi un
 * minuto de pantalla congelada.
 *
 * Aquí sólo se apunta qué pasó con la última petición de verdad. Quien decide
 * qué hacer con ello es quien pregunta.
 */

let ultimoFallo = 0
let ultimoExito = 0
let ultimaLenta = 0
/** 06/12: cortes por tiempo seguidos, sin ningún éxito en medio, y cuándo empezó la racha. */
let lentasSeguidas = 0
let inicioDeLentas = 0

/**
 * 06/12: cuánto tiene que durar una racha de cortes por tiempo para que se ENSEÑE «sin servidor». Con el servidor
 * inalcanzable (el bloqueo de IPs en días de partido, 05-06/12) nada contesta: no hay TypeError ni 5xx, sólo cortes por
 * tiempo, y el chip decía «Sincronizando… N» durante horas. Dos cortes separados al menos esto ya no son un arranque
 * con la CPU ocupada (22/11: dos peticiones a la vez que se cortan juntas no cuentan).
 */
export const RACHA_DE_CORTES_MS = 20_000

/** Una petición no llegó: el navegador dice que no hay red (TypeError de `fetch`), o la pasarela. NO vale para un 4xx. */
export function notarFalloDeRed(): void {
  ultimoFallo = Date.now()
}

/**
 * 22/11: una petición se cortó por NUESTRO límite de tiempo. Eso es red lenta (o el móvil ocupado al abrir), no «sin
 * cobertura»: con la red perfecta, 3 de 3 arranques templados decían «Sin cobertura» 90 s porque la partida no llegó
 * en 6 s con la CPU ocupada. Vale para ir directo al almacén local (`sinCoberturaAhora`), no para el aviso (`sinRedAhora`).
 */
export function notarRedLenta(): void {
  ultimaLenta = Date.now()
  if (lentasSeguidas === 0) inicioDeLentas = ultimaLenta
  lentasSeguidas += 1
}

/** 06/12: ¿una racha de cortes por tiempo lo bastante larga para decir que el servidor no contesta? */
function servidorSinContestar(ventanaMs: number): boolean {
  return (
    lentasSeguidas >= 2 &&
    ultimaLenta > ultimoExito &&
    ultimaLenta - inicioDeLentas >= RACHA_DE_CORTES_MS &&
    Date.now() - ultimaLenta < ventanaMs
  )
}

/** Lo que apunta un error de petición sin código HTTP: un TypeError es la red; un corte por tiempo (u otro), lentitud. */
export function notarFalloDePeticion(error: unknown): void {
  if (!esFalloDeRed(error)) return
  if (error instanceof TypeError) notarFalloDeRed()
  else notarRedLenta()
}

/**
 * Volvió la red tras un fallo, aunque el navegador no lo anunciase: iOS a menudo no dispara 'online' al recuperar la
 * cobertura, y sin eso 'saga:red-ok' (PlayerApp) no salía nunca y lo que espera a la red esperaba para siempre.
 */
let redRecuperada = false

/** Una petición llegó y el servidor contestó, con el código que fuera. */
export function notarRedOk(): void {
  if (Math.max(ultimoFallo, ultimaLenta) > ultimoExito) redRecuperada = true
  ultimoExito = Date.now()
  lentasSeguidas = 0
}

/**
 * Lo que contestó el servidor, por su código. 502-504 y los 52x son la pasarela (Cloudflare) diciendo que no llega a
 * el servidor: para el jugador eso es «sin cobertura», no «hay red». 5/11: con los servidores caídos la app decía
 * «Sincronizando…» para siempre en vez de «Sin cobertura · todo se guarda».
 */
export function notarRespuesta(estado: number): void {
  if (estado >= 502 && estado <= 599) {
    notarFalloDeRed()
    return
  }
  notarRedOk()
  // 13/11: un 401 es la clave de la misión que caducó (30 días) o que se cambió: toda la API contesta igual, y la cola
  // se queda guardada pero no sube. Un éxito lo desmiente. (Un 403 lo apunta quien sabe que es de sesión: la cola.)
  if (estado === 401) notarAccesoCaducado()
  else if (estado >= 200 && estado < 300) notarAccesoValido()
}

let accesoCaducado = false

/** El servidor rechaza el acceso (clave de misión o sesión caducadas), aunque haya red. */
export function notarAccesoCaducado(): void {
  accesoCaducado = true
}

/** Algo se aceptó: el acceso vale. */
export function notarAccesoValido(): void {
  accesoCaducado = false
  perfilInexistente = false
}

/**
 * 14/11: el servidor contesta 403 «unknown player»: el jugador ya no existe (lo quitaron del panel o lo renombraron).
 * No es un acceso caducado —entrar de nuevo desde la portada no lo arregla—: hay que avisar a la organización.
 */
let perfilInexistente = false

export function notarPerfilNoExiste(): void {
  perfilInexistente = true
  accesoCaducado = false
}

export function perfilNoExiste(): boolean {
  return perfilInexistente
}

export function accesoHaCaducado(): boolean {
  return accesoCaducado
}

/** ¿Llegó algo después de un fallo de red desde la última vez que se preguntó? Contesta `true` una sola vez. */
export function consumirRedRecuperada(): boolean {
  const habia = redRecuperada
  redRecuperada = false
  return habia
}

/** Un error de `fetch` sin respuesta HTTP es la red; con `status`, es el servidor. */
export function esFalloDeRed(error: unknown): boolean {
  const estado = (error as { status?: number } | null)?.status
  return typeof estado !== 'number'
}

/**
 * ¿Conviene ir directo al almacén local, sin gastar un corte de red antes?
 *
 * Sí si el navegador sabe que no hay red, o si lo último que pasó fue un fallo
 * y fue hace poco. Pasada la ventana se vuelve a intentar: la cobertura vuelve.
 */
export function sinCoberturaAhora(ventanaMs = 45_000): boolean {
  if (sinRedAhora(ventanaMs)) return true
  // 06/12: con el servidor caído el latido reintenta cada ~55 s: con la ventana corta, un nodo ganado en ese hueco
  // esperaba otra vez el corte entero (8 s de «Avanzando…») antes de guardarse en el móvil.
  if (servidorSinContestar(VENTANA_SIN_RED_LARGA_MS)) return true
  return ultimaLenta > ultimoExito && Date.now() - ultimaLenta < ventanaMs
}

/**
 * Lo que se MUESTRA («Sin cobertura»): un fallo de red de verdad o el navegador sin red; un corte por tiempo suelto no.
 * 06/12: una racha de cortes (`servidorSinContestar`) sí: es el servidor inalcanzable. Y por defecto la ventana larga:
 * con la corta, entre dos reintentos (hasta 60 s) la pantalla final y la clasificación pasaban de «sin red» a
 * «subiendo» y vuelta en cada ciclo.
 */
export function sinRedAhora(ventanaMs = VENTANA_SIN_RED_LARGA_MS): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  return (ultimoFallo > ultimoExito && Date.now() - ultimoFallo < ventanaMs) || servidorSinContestar(ventanaMs)
}

/**
 * Ventana para lo que se MUESTRA o se REPORTA (chip de cobertura, reporte de errores de red): más larga que el mayor
 * reintento de la cola (60 s). Con 45 s, tras 45 s sin reintento el chip se escondía hasta ~20 s por ciclo y parecía
 * que volvía la cobertura, y cada reintento fallido se reportaba como un fallo nuevo (14/11, prueba con la red muerta).
 */
export const VENTANA_SIN_RED_LARGA_MS = 90_000

/**
 * ¿Conexión lenta o «ahorro de datos» activado? (Network Information API: Chrome/Android; Safari no la da.)
 * Vivía en PlayerApp; aquí la usan también las fotos de la cola (revisión 19/10).
 */
export function conexionAhorradora(): boolean {
  if (typeof navigator === 'undefined') return false
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  return Boolean(c?.saveData) || /(^|-)2g$/.test(String(c?.effectiveType || ''))
}

/**
 * ¿Con datos móviles (o «ahorro de datos»)? Sólo Chrome/Android da `connection.type`; Safari no, y allí no se avisa.
 * La primera descarga de la ruta (mapa + modelos) ronda los 300 MB.
 */
export function conDatosMoviles(): boolean {
  if (typeof navigator === 'undefined') return false
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string } }).connection
  return Boolean(c?.saveData) || c?.type === 'cellular'
}

/**
 * ¿Red para subir la foto ORIGINAL (3-8 MB desde el 7/12)? Más exigente que `conexionAhorradora`: tampoco 3G, ni una conexión que
 * el navegador mida por debajo de 1 Mbit/s. Safari no da esta información: allí se sube y, si se corta, se reintenta
 * con espera creciente (la subida de la ligera, que es lo que importa con mala cobertura, ya se hizo).
 */
export function redBuenaParaOriginales(): boolean {
  if (typeof navigator === 'undefined') return true
  if (conexionAhorradora()) return false
  const c = (navigator as Navigator & { connection?: { effectiveType?: string; downlink?: number } }).connection
  if (/^(slow-2g|2g|3g)$/.test(String(c?.effectiveType || ''))) return false
  return !(typeof c?.downlink === 'number' && c.downlink > 0 && c.downlink < 1)
}

/** Sólo para pruebas. */
export function olvidarEstadoDeRed(): void {
  ultimoFallo = 0
  ultimoExito = 0
  ultimaLenta = 0
  lentasSeguidas = 0
  inicioDeLentas = 0
  redRecuperada = false
  accesoCaducado = false
  perfilInexistente = false
}
