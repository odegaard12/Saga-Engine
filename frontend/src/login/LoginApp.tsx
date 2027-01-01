import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { configDeApertura, entrarComoJugador, FalloDeEntrada, textoDeEspera } from '../shared/api'
import type { PlayerProfile, PublicConfig } from '../types/player'
import { getPlayerAvatarInitials, getPlayerAvatarUrl, getPlayerColor } from '../shared/playerIdentity'
import { cachePublicConfig, getCachedPublicConfig, TEXTO_DEL_RESPALDO } from '../shared/offlinePublicConfig'
import { aplicarTema } from '../shared/tema'
import { PortadaDeArranque } from '../shared/PuertaDeMision'
import { Cara, COLUMNA_DE_BIENVENIDA, fotoDePerfil, FONDO_DE_BIENVENIDA, MarcaDeBienvenida, SOBRE_LA_FOTO } from '../player/components/Bienvenida'
import { ESTILO_DE_ENLACE } from '../player/components/OpcionesDeEntrada'
import { IconoAdvertencia, IconoReloj } from '../player/components/PlayerIcons'
import { isLocale } from '../i18n'
import { registerPlayerServiceWorker } from '../player/offline/pwaShell'
import {
  RITMO_ENTRA,
  RITMO_SALE,
  usePrefiereMenosMovimiento,
  usePresencia,
  useValorCongelado,
} from '../player/ui/movimiento'
import { getOfflineVaultSummary, type OfflineVaultSummary } from '../shared/offlineVault'
import { useTeclado } from '../shared/useTeclado'
import { recordarMiFoto } from '../shared/miFoto'
import {
  comprobarSesionDelJugador,
  decidirEntrada,
  entradaDirectaPosible,
  leerJugadorRecordado,
  olvidarJugadorRecordado,
  tieneDatosSinRed,
} from '../shared/jugadorRecordado'

type LoadState =
  | { status: 'idle' | 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; config: PublicConfig }

type LoginLocale = 'gl' | 'es'

function getLoginLocale(config?: PublicConfig): LoginLocale {
  let stored = ''
  try {
    stored = String(window.localStorage.getItem('saga_locale') || '').toLowerCase()
    // 14/11: un idioma que ya no existe (el inglés que se retiró) se descarta y se limpia, como hace `getLocale`.
    if (stored && !isLocale(stored)) {
      window.localStorage.removeItem('saga_locale')
      stored = ''
    }
  } catch {
    stored = ''
  }

  const raw = stored || String(config?.ui_lang || 'es').toLowerCase()
  if (raw.startsWith('gl')) return 'gl'
  return 'es'
}

function loginText(locale: LoginLocale) {
  // O galego é o idioma da misión.
  if (locale === 'gl') {
    return {
      admin: 'Admin',
      bodyFallback: 'Escolle xogador para continuar.',
      intro:
        'Unha ruta a pé con probas en cada punto. Só fai falta o móbil, camiñar e mirar arredor.',
      enter: 'Entrar',
      solo: 'SÓ',
      team: 'EQUIPO',
      configError: 'Non se puido cargar a misión',
      cargaFallida: 'Comproba a cobertura e téntao de novo.',
      reintentar: 'Reintentar',
      pinTitle: 'O teu PIN',
      pinPegar: 'Pegar o PIN',
      noSoyYo: 'Non son eu',
      pinWrong: 'PIN incorrecto.',
      pinLocked: 'Demasiados intentos. Agarda uns minutos.',
      pinLockedEspera: (espera: string) => `Demasiados intentos. Agarda ${espera}.`,
      pinClave: 'A clave da misión caducou. Vólvea meter.',
      pinRechazado: 'Non se puido entrar (non é polo PIN). Recarga a páxina e volve probar.',
      inseguroTitulo: 'Contorno non seguro (HTTP nunha IP remota)',
      inseguroAntes:
        'O navegador desactiva o GPS e as descargas do mapa sen conexión. Para probar SAGA no teu móbil, entra en ',
      inseguroDespues: ', engade este URL e actívao.',
    }
  }

  return {
    admin: 'Admin',
    bodyFallback: 'Elige jugador para continuar.',
    intro:
      'Una ruta a pie con pruebas en cada punto. Solo hace falta el móvil, caminar y mirar alrededor.',
    enter: 'Entrar',
    solo: 'SOLO',
    team: 'EQUIPO',
    configError: 'No se ha podido cargar la misión',
    cargaFallida: 'Comprueba la cobertura e inténtalo de nuevo.',
    reintentar: 'Reintentar',
    pinTitle: 'Tu PIN',
    pinPegar: 'Pegar el PIN',
    noSoyYo: 'No soy yo',
    pinWrong: 'PIN incorrecto.',
    pinLocked: 'Demasiados intentos. Espera unos minutos.',
    pinLockedEspera: (espera: string) => `Demasiados intentos. Espera ${espera}.`,
    pinClave: 'La clave de la misión ha caducado. Vuelve a meterla.',
    pinRechazado: 'No se ha podido entrar (no es por el PIN). Recarga la página y vuelve a probar.',
    inseguroTitulo: 'Entorno no seguro (HTTP en IP remota)',
    inseguroAntes:
      'El GPS y las descargas de mapa offline están desactivados por el navegador. Para probar SAGA en tu móvil, entra en ',
    inseguroDespues: ', añade esta URL y actívalo.',
  }
}

function normalizeProfiles(config: PublicConfig): PlayerProfile[] {
  if (Array.isArray(config.player_profiles) && config.player_profiles.length > 0) {
    return config.player_profiles
  }

  return (config.players || []).map((player) => ({
    id: player,
    display_name: player,
    mode: 'solo',
    members: [player],
    status: 'active',
  }))
}

function looksPlaceholder(value?: string) {
  const text = String(value || '').trim()
  if (!text) return true
  // 12/12: la frase de la config de respaldo está en castellano: en galego salía así en la portada. No es de la misión.
  if (text === TEXTO_DEL_RESPALDO) return true
  return text.toUpperCase().startsWith('PUT ')
}

function resolveLoginCopy(config: PublicConfig, locale: LoginLocale) {
  const copy = loginText(locale)
  // 14/11: lo que el organizador escribe en «Pantalla de inicio de sesión» manda; el nombre de la misión y la historia, de respaldo.
  const title = !looksPlaceholder(config.login_title)
    ? config.login_title!
    : !looksPlaceholder(config.site_name)
      ? config.site_name!
      : 'SAGA'
  const subtitle = !looksPlaceholder(config.login_subtitle)
    ? config.login_subtitle!
    : !looksPlaceholder(config.story_title)
      ? config.story_title!
      : ''
  // El login es una lista de jugadores, no una pantalla de lectura: aquí sólo
  // cabe una frase. Si la configuración trae un texto largo (el prólogo entero,
  // por ejemplo) se corta en el primer punto y aparte y se limita el largo, que
  // si no empuja la lista de jugadores fuera de la pantalla.
  const crudo = !looksPlaceholder(config.login_instructions)
    ? config.login_instructions!
    : !looksPlaceholder(config.story_text)
      ? config.story_text!
      : copy.bodyFallback
  const primeraLinea = String(crudo).split(/\n\s*\n/)[0].trim()
  const body = primeraLinea.length > 240 ? primeraLinea.slice(0, 237).trimEnd() + '…' : primeraLinea

  /**
   * Segunda línea, la de la propia pantalla.
   *
   * El texto de la misión son dos frases y la portada quedaba vacía. Esto no
   * cuenta nada de la historia: dice qué es esto y qué hace falta para salir.
   * Si la misión ya trae un texto largo no se añade nada, que entonces sobra.
   */
  const intro = primeraLinea.length > 150 ? '' : copy.intro

  return { title, subtitle, body, intro }
}

function getMeta(profile: PlayerProfile) {
  if (profile.mode === 'team') {
    const members = profile.members || [profile.display_name]
    return members.join(' · ')
  }
  return ''
}

function buildConfigFromOfflineVault(summary: OfflineVaultSummary): PublicConfig | null {
  const players = summary.players.filter((player) => player.ok)

  if (players.length === 0) return null

  return {
    site_name: 'SAGA',
    players: players.map((player) => player.id),
    player_profiles: players.map((player) => ({
      id: player.id,
      display_name: player.display_name || player.id,
      mode: player.mode === 'team' ? 'team' : 'solo',
      members: [player.id],
      status: 'active',
    })),
  }
}

/*
 * Aquí había `warmOfflineProfiles`: en CADA carga del login bajaba las catorce
 * misiones (unos 214 KB cada una, con las fotos dentro del JSON), el equipo y las
 * fotos de campo de todos los perfiles, y la aplicación entera, aunque el móvil
 * fuese a usar uno solo. Eran ~90 peticiones y unos 3 MB en segundo plano
 * cada vez que se abría el login.
 *
 * Ya no se baja nada desde aquí. La misión de cada jugador (y su app y su mapa)
 * se baja en la pantalla de carga al entrar como él, y «Prepararse» la revisa;
 * los otros jugadores que hayan usado este móvil se refrescan allí mismo, sólo
 * los que ya tienen paquete en él.
 */

/**
 * 21/11: de la portada a la partida se FUNDE (transición de vista del navegador) en vez de cortar en seco a la portada
 * de arranque. `flushSync`: el cambio de pantalla tiene que estar pintado cuando la transición toma la foto de después.
 * Sin soporte, al momento como siempre.
 */
function navegarFundido(cambio: () => void): void {
  const doc = document as Document & { startViewTransition?: (cambio: () => void) => unknown }
  if (doc.startViewTransition) doc.startViewTransition(() => flushSync(cambio))
  else cambio()
}

// Encima de la portada (1000010), abajo y a los 1,6 s (la comprobación se corta a 1,5 s): la comprobación suele acabar antes y no se llega a ver.
const noSoyYoSitio: CSSProperties = {
  position: 'fixed',
  left: 0,
  right: 0,
  bottom: 'max(32px, env(safe-area-inset-bottom))',
  zIndex: 1000011,
  display: 'grid',
  justifyItems: 'center',
  animation: 'sagaNoSoyYo 300ms ease-out 1600ms both',
}

export default function LoginApp() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [playerInput, setPlayerInput] = useState('')
  const [loggingInId, setLoggingInId] = useState<string | null>(null)
  // Fase 2 (auditoría 15/10): con PIN por jugador, tocar el nombre abre esto en vez de entrar.
  const [pinPara, setPinPara] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('pin')
  )
  const [pin, setPin] = useState('')
  // Un intento a la vez (revisión 23/10): Intro y el botón, o dos toques, mandaban el PIN dos veces y un PIN mal
  // escrito gastaba dos de los cinco intentos antes del bloqueo. El ref corta antes de que React repinte.
  const enviandoPinRef = useRef(false)
  const [enviandoPin, setEnviandoPin] = useState(false)
  const teclado = useTeclado()
  const [pinError, setPinError] = useState('')
  // 21/11: la hoja del PIN entra y sale fundida (antes aparecía y se iba en seco); mientras sale, de quién era.
  const pinPresencia = usePresencia(pinPara !== null)
  const pinVisto = useValorCongelado(pinPara, pinPara !== null)
  const pinErrorVisto = useValorCongelado(pinError, Boolean(pinError))
  const menosMovimiento = usePrefiereMenosMovimiento()
  const [mapboxDrawerOpen, setMapboxDrawerOpen] = useState(false)
  const isSecure = typeof window !== 'undefined' ? window.isSecureContext : true

  // 14/11 (decisión del organizador): abrir la PWA instalada entra directo en tu perfil si el servidor dice que este móvil tiene
  // sesión como el jugador recordado. Mientras se comprueba (1,5 s como mucho; 23/11: antes 3 s) no se pinta la lista: ningún nombre ajeno.
  const [recordado] = useState(() => (typeof window === 'undefined' ? null : leerJugadorRecordado()))
  const [entrandoDirecto, setEntrandoDirecto] = useState(
    () => typeof window !== 'undefined' && entradaDirectaPosible(window.location.pathname, window.location.search, recordado)
  )
  useEffect(() => {
    if (!entrandoDirecto || !recordado) return undefined
    let cancelado = false
    void (async () => {
      const estado = await comprobarSesionDelJugador(recordado)
      if (cancelado) return
      const datos = estado === 'sin-red' ? await tieneDatosSinRed(recordado) : false
      if (decidirEntrada(estado, datos) === 'entrar') {
        // replaceState: «atrás» no vuelve a una portada vacía.
        // 11/12: sin bienvenida aparte: el jugador abre directamente su pantalla de carga (con «Cambiar de jugador»).
        navegarFundido(() => {
          window.history.replaceState(null, '', `/player/${encodeURIComponent(recordado)}?login=${Date.now()}`)
          window.dispatchEvent(new CustomEvent('saga:navigate'))
        })
        return
      }
      setEntrandoDirecto(false)
    })()
    return () => {
      cancelado = true
    }
  }, [entrandoDirecto, recordado])

  useEffect(() => {
    let cancelled = false

    async function run() {
      setState({ status: 'loading' })
      // Registrar el worker no baja nada: la instalación es mínima.
      void registerPlayerServiceWorker()

      const vaultSummary = getOfflineVaultSummary()

      const cachedConfig = getCachedPublicConfig()
      const cachedProfiles = cachedConfig
        ? normalizeProfiles(cachedConfig).filter((profile) => profile.status !== 'disabled')
        : []
      const vaultConfig = buildConfigFromOfflineVault(vaultSummary)
      const firstConfig = cachedProfiles.length > 0 ? cachedConfig : vaultConfig

      if (firstConfig && !cancelled) {
        setState({ status: 'ready', config: firstConfig })
      }

      try {
        const { config } = await configDeApertura()
        cachePublicConfig(config)
        // 23/11: la copia de SU foto en este móvil (la bienvenida la pinta al instante y sin red): la del jugador recordado.
        const mio = leerJugadorRecordado()
        if (mio) void recordarMiFoto(mio, getPlayerAvatarUrl(normalizeProfiles(config).find((p) => p.id === mio)))

        if (!cancelled) {
          setState({ status: 'ready', config })
        }

      } catch (error) {
        if (firstConfig) return

        const message =
          error instanceof Error
            ? error.message
            : 'Sin conexión y sin jugadores preparados offline.'

        if (!cancelled) {
          setState({ status: 'error', message })
        }
      }
    }

    run()

    return () => {
      cancelled = true
    }
  }, [])

  const profiles = useMemo(() => {
    if (state.status !== 'ready') return []
    return normalizeProfiles(state.config)
  }, [state])

  useEffect(() => {
    aplicarTema(state.status === 'ready' ? state.config.player_theme : null)
  }, [state])

  const cieloDeLaFoto = useColorDeArribaDeLaFoto(state.status === 'ready')

  const mobile = typeof window !== 'undefined' ? window.innerWidth <= 560 : false

  if (entrandoDirecto || state.status === 'idle' || state.status === 'loading') {
    // 11/12: la MISMA portada de arranque (la de index.html y la del Suspense de App): antes salía aquí otra «SAGA» con
    // «Entrando como…», y entre la portada y la carga se veían dos veces. «No soy yo» sólo asoma si la comprobación se alarga.
    return (
      <>
        <PortadaDeArranque />
        {entrandoDirecto && recordado ? (
          <div data-saga-no-soy-yo style={noSoyYoSitio}>
            <style>{'@keyframes sagaNoSoyYo{from{opacity:0}to{opacity:1}}'}</style>
            <button
              type="button"
              className="saga-btn-secondary"
              onClick={() => {
                olvidarJugadorRecordado()
                setEntrandoDirecto(false)
              }}
            >
              {loginText(getLoginLocale()).noSoyYo}
            </button>
          </div>
        ) : null}
      </>
    )
  }

  if (state.status === 'error') {
    // 28/12: la misma foto y la misma columna que la carga y la espera (era otra pantalla, con «Error de configuración»).
    return (
      <main style={{ ...FONDO_DE_BIENVENIDA.foto, position: 'fixed' }}>
        <div style={FONDO_DE_BIENVENIDA.velo} />
        <div style={{ ...COLUMNA_DE_BIENVENIDA, ...SOBRE_LA_FOTO, justifyContent: 'center', gap: 12, textAlign: 'center' }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>{loginText(getLoginLocale()).configError}</h1>
          {/* 13/11: el texto técnico (HTTP 502, Failed to fetch…) ya no se le enseña al jugador. */}
          <p style={{ margin: '0 0 8px', fontSize: 15, lineHeight: 1.45 }}>{loginText(getLoginLocale()).cargaFallida}</p>
          <button type="button" className="saga-btn-primary" data-grande style={{ width: '100%' }} onClick={() => window.location.reload()}>
            {loginText(getLoginLocale()).reintentar}
          </button>
        </div>
      </main>
    )
  }

  if (state.status !== 'ready') return null

  const locale = getLoginLocale(state.config)
  const copy = loginText(locale)
  const { title, subtitle, body, intro } = resolveLoginCopy(state.config, locale)

  function irAJugador(id: string) {
    setLoggingInId(id)
    // 23/11: la foto que se ve aquí es la que la bienvenida enseñará: se queda copiada en este móvil.
    void recordarMiFoto(id, getPlayerAvatarUrl(profiles.find((p) => p.id === id)))
    const loginId = Date.now()
    const href = `/player/${encodeURIComponent(id)}?login=${loginId}`

    /**
     * SE ENTRA YA, y aquí NO se pide ningún permiso.
     *
     * 08/12: esto pedía la ubicación al pulsar tu nombre: en el iPhone salía el aviso de ubicación del sistema
     * SOBRE la portada, antes de ver nada de la app, y la pantalla de carga lo volvía a pedir en su tarjeta (dos peticiones
     * de lo mismo, la primera sin contexto). Los permisos se piden UNA vez, en la pantalla de carga (usePermisos).
     */
    navegarFundido(() => {
      window.history.pushState(null, '', href)
      window.dispatchEvent(new CustomEvent('saga:navigate'))
    })
  }

  /**
   * Cierra la hoja del PIN y quita `?pin=` de la dirección (revisión 23/10). Si se quedaba, recargar la portada,
   * o volver a ella con «atrás» desde la partida, abría otra vez el PIN de alguien que ya había cancelado o entrado.
   */
  function cerrarPin() {
    setPinPara(null)
    const params = new URLSearchParams(window.location.search)
    if (!params.has('pin')) return
    params.delete('pin')
    const resto = params.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${resto ? `?${resto}` : ''}`)
  }

  async function entrarConPin() {
    if (!pinPara || pin.length < 4 || enviandoPinRef.current) return
    enviandoPinRef.current = true
    setEnviandoPin(true)
    setPinError('')
    try {
      await entrarComoJugador(pinPara, pin)
    } catch (error) {
      // 11/11 («crítico»): «PIN incorrecto» SÓLO si el servidor dice que el PIN no es ese. Sin red, tiempo agotado
      // o servidor caído (5xx): se entra igual (la sesión y el paquete que ya tenga el móvil sirven offline).
      const f = error instanceof FalloDeEntrada ? error : null
      const fallo =
        f?.motivo === 'incorrecto' ? copy.pinWrong
        : f?.motivo === 'demasiados' ? (f.esperaS ? copy.pinLockedEspera(textoDeEspera(f.esperaS)) : copy.pinLocked)
        : f?.motivo === 'clave-de-mision' ? copy.pinClave
        : f?.motivo === 'sin-red' ? ''
        : copy.pinRechazado
      if (fallo) {
        enviandoPinRef.current = false
        setEnviandoPin(false)
        // Sin la clave de misión no hay nada que hacer aquí: al recargar, la puerta la vuelve a pedir.
        if (f?.motivo === 'clave-de-mision') window.setTimeout(() => window.location.reload(), 2200)
        return setPinError(fallo)
      }
    }
    const id = pinPara
    cerrarPin()
    irAJugador(id)
  }

  const perfilDelPin = profiles.find((p) => p.id === pinVisto)
  const nombreDelPin = perfilDelPin?.display_name || pinVisto || ''

  return (
    <main style={pageWrap}>
      <style>{loginAnimations}</style>
      <div style={cieloDeLaFoto ? { ...fondoFoto, backgroundColor: cieloDeLaFoto } : fondoFoto} />
      <div style={fondoVelo} />

      <div
        style={{
          ...shellWrap,
          padding: mobile
            ? 'env(safe-area-inset-top, 0px) 14px calc(env(safe-area-inset-bottom, 0px) + 24px)'
            : '32px 20px 40px',
        }}
      >
        <section style={heroCard}>
          <a href="/admin-react" style={enlaceAdmin} data-saga-panel-admin>
            {copy.admin}
          </a>
          {/* 28/12: la misma marca, en el mismo sitio, que la carga y la espera: al elegir tu nombre no salta. */}
          <MarcaDeBienvenida como="h1" titulo={title} linea={subtitle} />

          <div style={heroExplainerBox}>
            <p style={heroBody}>{body}</p>
            {intro ? <p style={heroIntro}>{intro}</p> : null}
          </div>
        </section>

        {!isSecure ? (
          <div style={insecureLoginBanner}>
            <IconoAdvertencia size={18} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 800, fontSize: 12 }}>
                {loginText(getLoginLocale()).inseguroTitulo}
              </div>
              <div style={{ fontSize: 11, opacity: 0.85, marginTop: 2, lineHeight: 1.35 }}>
                {loginText(getLoginLocale()).inseguroAntes}
                <code
                  style={{ background: 'rgba(0,0,0,0.3)', padding: '2px 4px', borderRadius: 4 }}
                >
                  chrome://flags/#unsafely-treat-insecure-origin-as-secure
                </code>
                {loginText(getLoginLocale()).inseguroDespues}
              </div>
            </div>
          </div>
        ) : null}

        <section style={listBlock}>
          {profiles.map((profile, index) => {
            const isTeam = profile.mode === 'team'
            const meta = getMeta(profile)
            const profileColor = getPlayerColor(profile)
            const avatarUrl = getPlayerAvatarUrl(profile)
            const avatarInitials = getPlayerAvatarInitials(profile)

            return (
              /**
               * La tarjeta ENTERA es el botón, no un botón "ENTRAR" dentro de
               * ella. Catorce botones repetidos con la misma palabra era la
               * mitad del ruido de esta pantalla, y encima dejaba el área de
               * toque pequeña: ahora se pulsa la foto, el nombre o cualquier
               * hueco de la tarjeta.
               */
              <button
                type="button"
                key={profile.id}
                disabled={loggingInId !== null}
                style={{
                  ...playerCard,
                  // 55, no 35: con catorce jugadores, 35ms los enciende todos
                  // en menos de medio segundo y no da tiempo a leer la caida.
                  animationDelay: `${index * 55}ms`,
                  ...(loggingInId === profile.id
                    ? {
                        animation: 'sagaFilaEntrando 900ms ease-in-out infinite',
                        animationDelay: '0ms',
                        background: 'rgba(255,255,255,.07)',
                      }
                    : null),
                  // La que no es no se apaga del todo: apagarlas todas menos
                  // una hace parecer que la pantalla se ha colgado.
                  opacity: loggingInId && loggingInId !== profile.id ? 0.4 : 1,
                }}
                onClick={() => {
                  if (state.config.player_pins_required) {
                    setPin('')
                    setPinError('')
                    enviandoPinRef.current = false
                    setEnviandoPin(false)
                    setPinPara(profile.id)
                    return
                  }
                  irAJugador(profile.id)
                }}
              >
                <div
                  style={{
                    ...avatar,
                    background: profileColor,
                    borderColor: `${profileColor}66`,
                    color: '#ffffff',
                  }}
                >
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt=""
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        borderRadius: 'var(--theme-radius-avatar)',
                        display: 'block',
                      }}
                    />
                  ) : (
                    avatarInitials
                  )}
                </div>

                <div style={identity}>
                  <div style={playerName}>
                    {loggingInId === profile.id ? <IconoReloj size={22} /> : profile.display_name}
                  </div>
                  {/* La etiqueta sólo cuando dice algo: con catorce jugadores
                      en solo, catorce "SÓ" idénticos son ruido puro. En
                      equipo sí importa, porque cambia cómo se juega. */}
                  {isTeam ? (
                    <div style={identityBottom}>
                      <span style={modePill}>{copy.team}</span>
                      {meta ? <span style={playerMetaInline}>{meta}</span> : null}
                    </div>
                  ) : null}
                </div>

                <span style={chevron} aria-hidden="true">
                  ›
                </span>
              </button>
            )
          })}
        </section>
      </div>
      {pinPresencia.montada && pinVisto ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.pinTitle}
          style={{
            ...pinPantalla,
            opacity: pinPresencia.estado === 'abierta' ? 1 : 0,
            transition: `opacity ${pinPresencia.estado === 'saliendo' ? RITMO_SALE : RITMO_ENTRA}`,
            pointerEvents: pinPresencia.estado === 'saliendo' ? 'none' : undefined,
          }}
          onTransitionEnd={pinPresencia.alTerminar}
          onKeyDown={(e) => e.key === 'Escape' && cerrarPin()}
        >
          <div style={FONDO_DE_BIENVENIDA.velo} />
          <form
            style={{
              ...pinColumna,
              // Con el teclado abierto, centrada en lo que queda a la vista.
              ...(teclado ? { top: teclado.arriba, height: teclado.alto, bottom: 'auto' } : null),
              // Sube un palmo mientras funde; con «reducir movimiento», sólo el fundido.
              transform:
                pinPresencia.estado === 'abierta' || menosMovimiento ? 'none' : 'translate3d(0, 12px, 0) scale(.97)',
              transition: `transform ${pinPresencia.estado === 'saliendo' ? RITMO_SALE : RITMO_ENTRA}`,
            }}
            onSubmit={(e) => {
              e.preventDefault()
              void entrarConPin()
            }}
          >
            {/* 28/12 (el dueño, del cuadro flotante: «el panel es feo»): a pantalla completa, con tu cara y el fondo de la carga que viene. */}
            <Cara foto={fotoDePerfil(perfilDelPin)} nombre={nombreDelPin} />
            <div style={{ fontSize: 26, fontWeight: 800 }}>{nombreDelPin}</div>
            <label htmlFor="saga-pin" style={{ fontSize: 15, marginBottom: 6 }}>
              {copy.pinTitle}
            </label>
            <input
              id="saga-pin"
              autoFocus
              type="password"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              enterKeyHint="go"
              autoCorrect="off"
              maxLength={6}
              value={pin}
              onChange={(e) => {
                const limpio = e.target.value.replace(/[^0-9]/g, '')
                setPin(limpio)
                // Campo vacío: se empieza otra vez; el «PIN incorrecto» de antes ya no dice nada.
                if (!limpio) setPinError('')
              }}
              style={pinCampo}
              aria-invalid={pinError && pin ? true : undefined}
            />
            {/* 31/10: en el móvil cuesta sacar el «Pegar» del campo de PIN; botón propio. Si el navegador no deja leer
                el portapapeles, sólo enfoca el campo (ahí sigue funcionando la pulsación larga).
                21/11: «Pegar» y el error comparten un hueco fijo y se funden: al escribir el primer número o al fallar
                el PIN, los botones de abajo ya no saltan. */}
            <div style={pinHueco}>
              <button
                type="button"
                tabIndex={pin ? -1 : undefined}
                aria-hidden={pin ? true : undefined}
                style={{
                  ...ESTILO_DE_ENLACE,
                  gridArea: '1 / 1',
                  opacity: pin ? 0 : 1,
                  visibility: pin ? 'hidden' : 'visible',
                  transition: `opacity ${RITMO_ENTRA}, visibility ${RITMO_ENTRA}`,
                }}
                onClick={async (evento) => {
                  const campo = evento.currentTarget.form?.querySelector('input')
                  try {
                    const pegado = (await navigator.clipboard.readText()).replace(/[^0-9]/g, '').slice(0, 6)
                    if (pegado) {
                      setPin(pegado)
                      return
                    }
                  } catch {
                    // sin permiso: queda la pulsación larga en el campo
                  }
                  // Sin permiso o sin números en el portapapeles: al campo, como dice el aviso de arriba.
                  campo?.focus()
                }}
              >
                {copy.pinPegar}
              </button>
              <div
                role="alert"
                style={{
                  gridArea: '1 / 1',
                  fontSize: 13,
                  color: 'var(--s-error)',
                  opacity: pinError && pin ? 1 : 0,
                  transition: `opacity ${RITMO_ENTRA}`,
                }}
              >
                {pinErrorVisto}
              </div>
            </div>
            <button type="submit" className="saga-btn-primary" data-grande style={{ width: '100%' }} disabled={pin.length < 4 || enviandoPin}>
              {copy.enter}
            </button>
            <button type="button" className="saga-toque" style={ESTILO_DE_ENLACE} onClick={cerrarPin}>
              {copy.noSoyYo}
            </button>
          </form>
        </div>
      ) : null}
    </main>
  )
}

const pageWrap: CSSProperties = {
  // ALTURA FIJA, no minHeight: hay un `body { overflow: hidden }` global (para
  // el mapa del jugador) que recorta cualquier contenido que sobresalga. Con
  // minHeight el contenedor crecía y la lista de jugadores quedaba cortada sin
  // poder deslizarse. Con altura fija el scroll ocurre DENTRO de este
  // contenedor, que sí puede desplazarse.
  height: '100dvh',
  maxHeight: '100dvh',
  position: 'relative',
  overflowX: 'hidden',
  overflowY: 'auto',
  WebkitOverflowScrolling: 'touch',
  overscrollBehavior: 'contain',
  background:
    'radial-gradient(circle at 50% 0%, var(--theme-tint-strong), transparent 34%), linear-gradient(180deg, var(--theme-bg) 0%, var(--theme-surface) 45%, var(--theme-bg) 100%)',
  color: '#ffffff',
  fontFamily: 'Inter, Segoe UI, system-ui, sans-serif',
}

const shellWrap: CSSProperties = {
  position: 'relative',
  zIndex: 1,
  width: 'min(100%, 390px)',
  margin: '0 auto',
  padding: 'calc(32px + env(safe-area-inset-top)) 20px calc(40px + env(safe-area-inset-bottom))',
  display: 'grid',
  gap: 14,
}

/**
 * "Brasa": la portada NO es una tarjeta de cristal flotando sobre la foto.
 *
 * Antes el rótulo vivía dentro de un panel translúcido con borde, encima de
 * un velo que oscurecía la foto entera por igual: la foto no se veía y el
 * panel parecía un cuadro pegado. Ahora el título se apoya directamente
 * sobre la franja de foto de arriba -sin caja, sin borde, sin desenfoque- y
 * el velo (ver `fondoVelo`) deja esa franja clara y oscurece de la mitad
 * para abajo, que es donde va la lista y donde el texto tiene que leerse.
 */
const heroCard: CSSProperties = {
  // En pantallas bajas el título sube (ver MarcaDeBienvenida) y chocaría con «Admin»: baja una línea.
  padding: 'clamp(0px, 700px - 100vh, 34px) 4px 18px',
  background: 'transparent',
  animation: 'sagaFadeIn 260ms ease-out',
}

/** El mismo enlace que en la pantalla de carga, con la sombra que lo separa del cielo de la foto. */
const enlaceAdmin: CSSProperties = {
  ...ESTILO_DE_ENLACE,
  position: 'absolute',
  top: 'env(safe-area-inset-top, 0px)',
  right: 14,
  display: 'inline-flex',
  alignItems: 'center',
  color: 'var(--s-texto)',
  textShadow: '0 1px 4px rgba(0,0,0,.6)',
}

// Sin caja (competía con las filas de jugador) y, desde el 17/10, sin filete a la izquierda: lo separa del
// título el espacio, no una raya.
const heroExplainerBox: CSSProperties = {
  marginTop: 22,
  width: '100%',
  maxWidth: 440,
  display: 'grid',
  gap: 6,
  textAlign: 'left',
}

// 17/10: la descripción iba a 12,5 px y en gris sobre la foto; en el móvil no se leía. A tamaño de texto y en
// blanco casi pleno.
const heroBody: CSSProperties = {
  margin: 0,
  color: '#ffffff',
  fontSize: 16,
  fontWeight: 700,
  lineHeight: 1.4,
  textShadow: '0 1px 10px rgba(0,0,0,.6)',
}

const heroIntro: CSSProperties = {
  margin: 0,
  color: 'rgba(255,255,255,.9)',
  fontSize: 15,
  lineHeight: 1.45,
  textShadow: '0 1px 10px rgba(0,0,0,.6)',
}

/**
 * El color del cielo de la foto (su franja de arriba), para la barra de estado del iPhone.
 *
 * 18/10/2026 (captura del organizador): en la portada quedaba una franja de azul liso junto a la isla dinámica, encima
 * de la foto. Safari pinta esa zona con un color liso: el de `theme-color` o el del fondo que encuentra arriba, y
 * la foto (una imagen, sin color propio) no se lo daba, así que salía el azul del tema. Ahora se mide la foto al
 * cargar y su color de arriba va a `theme-color`, al fondo de la página y al de la capa de la foto: la barra se
 * funde con el cielo. Al salir de la portada se deja todo como estaba.
 */
function useColorDeArribaDeLaFoto(activo: boolean): string | null {
  const [color, setColor] = useState<string | null>(null)
  useEffect(() => {
    if (!activo) return undefined
    let vivo = true
    const img = new Image()
    img.onload = () => {
      if (!vivo || !img.naturalWidth) return
      try {
        const lienzo = document.createElement('canvas')
        lienzo.width = 32
        lienzo.height = 4
        const ctx = lienzo.getContext('2d')
        if (!ctx) return
        // La franja de arriba del recorte que se ve (la foto va centrada al 32 %; arriba del todo vale).
        ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight * 0.06, 0, 0, 32, 4)
        const px = ctx.getImageData(0, 0, 32, 4).data
        let r = 0
        let g = 0
        let b = 0
        for (let i = 0; i < px.length; i += 4) {
          r += px[i]
          g += px[i + 1]
          b += px[i + 2]
        }
        const n = px.length / 4
        // Con el velo de arriba (10 % del tono oscuro del tema) que lleva la foto encima: un pelín más oscuro.
        const k = 0.92
        setColor(`rgb(${Math.round((r / n) * k)}, ${Math.round((g / n) * k)}, ${Math.round((b / n) * k)})`)
      } catch {
        // Sin poder leerla: se queda como estaba.
      }
    }
    img.src = '/login-fondo.jpg'
    return () => {
      vivo = false
    }
  }, [activo])

  useEffect(() => {
    if (!color) return undefined
    const metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
    const antes = metas.map((m) => m.content)
    metas.forEach((m) => (m.content = color))
    const html = document.documentElement.style.backgroundColor
    const body = document.body.style.backgroundColor
    document.documentElement.style.backgroundColor = color
    document.body.style.backgroundColor = color
    return () => {
      metas.forEach((m, i) => (m.content = antes[i]))
      document.documentElement.style.backgroundColor = html
      document.body.style.backgroundColor = body
    }
  }, [color])
  return color
}

/**
 * Foto de fondo de la portada.
 *
 * Va como capa fija por detrás de todo. Si el archivo no está, esto no se ve y
 * queda el degradado de siempre: la pantalla nunca depende de la foto.
 */
const fondoFoto: CSSProperties = {
  position: 'fixed',
  inset: 0,
  backgroundImage: 'url(/login-fondo.jpg)',
  backgroundSize: 'cover',
  backgroundPosition: 'center 32%',
  pointerEvents: 'none',
}

/**
 * Velo sobre la foto: franja de arriba clara, resto casi opaco.
 *
 * Antes el velo era parejo -0.62 arriba, 0.44 al 30 %-: oscurecía la foto
 * entera lo justo para que no se viese bien, y aun así el texto de abajo
 * caía sobre trozos de cielo claro. Ahora la foto SE VE de verdad en la
 * franja de arriba, que es donde va el rótulo (texto blanco grande, se lee
 * igual), y de ahí para abajo cierra a casi negro para que la lista de
 * jugadores tenga fondo estable. Es lo que hace que la portada parezca una
 * cabecera con foto y no un cristal empañado.
 */
const fondoVelo: CSSProperties = {
  position: 'fixed',
  inset: 0,
  // Suave arriba (si algún día HAY foto, se ve) y opaco de la mitad para
  // abajo. Sin foto -que es el caso hoy: /login-fondo.jpg da 404- esto sólo
  // matiza el degradado de `pageWrap` y no deja ningún hueco raro.
  // 5.59: del color del tema y mucho más suave. Cerraba a negro al 95 % para una foto que no existe y dejaba la
  // lista de jugadores casi negra en todos los temas («es muy oscuro el diseño»).
  background:
    'linear-gradient(180deg, rgba(var(--theme-ink-deep), .10) 0%, rgba(var(--theme-ink-deep), .22) 40%, rgba(var(--theme-ink-deep), .40) 100%)',
  pointerEvents: 'none',
}















const insecureLoginBanner: CSSProperties = {
  display: 'flex',
  gap: 10,
  alignItems: 'start',
  padding: 12,
  borderRadius: 'var(--theme-radius-card)',
  background: 'rgba(239, 68, 68, 0.15)',
  border: '1px solid rgba(239, 68, 68, 0.3)',
  color: '#fca5a5',
  marginBottom: 16,
}

// Una columna. La rejilla de dos venía de cuando cada jugador era una
// tarjeta con caja: catorce cajas en vertical eran demasiado scroll. Sin
// cajas, una fila ocupa 58px y catorce caben en pantalla y media, leyéndose
// mucho mejor -y con la foto al tamaño en que se distingue una cara-.
const listBlock: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 0,
  marginTop: 4,
}

/**
 * Fila, no tarjeta: se acabó el recuadro dentro del recuadro.
 *
 * Una foto ya es un rectángulo con su forma; meterla en una tarjeta con
 * borde y fondo propio la encierra en un segundo marco y ensucia toda la
 * pantalla -catorce veces-. Aquí no hay caja ninguna: foto, nombre, y una
 * línea finísima de separación. La fila entera sigue siendo el botón.
 */
const playerCard: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  width: '100%',
  // Sin raya entre filas (17/10): las separa el aire.
  padding: '8px 2px',
  border: 0,
  borderRadius: 0,
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  textAlign: 'left',
  cursor: 'pointer',
  /**
   * Caen, no aparecen.
   *
   * Ya habia escalonado (`animationDelay` por indice), pero la animacion era
   * `sagaFadeIn`: solo opacidad. Catorce nombres encendiendose casi a la vez
   * se leen como "salieron todos de golpe", que es justo lo que se veia. Con
   * un palmo de recorrido hacia abajo y el paso un poco mas largo, la lista
   * se lee CAYENDO: primero el de arriba, luego el siguiente.
   */
  animation: 'sagaFilaCae 320ms cubic-bezier(0.22, 1, 0.36, 1)',
  animationFillMode: 'both',
  // La respuesta al dedo tiene que ser instantanea aunque lo que venga
  // detras tarde: es lo unico que dice "te he oido".
  transition: 'transform 120ms ease-out, background 120ms ease-out',
}

// Sin borde: el aro alrededor de la foto era otro marco más. La foto se
// sostiene sola.
const avatar: CSSProperties = {
  width: 60,
  height: 60,
  borderRadius: 'var(--theme-radius-avatar)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'rgba(219,234,254,.92)',
  border: 0,
  color: '#ffffff',
  fontSize: 15,
  fontWeight: 900,
  overflow: 'hidden',
  flex: '0 0 auto',
}

// Sin `flex: 1`: eso estiraba el bloque del nombre hasta el borde y empujaba
// la flecha al extremo, dejando un vacío enorme entre las dos cosas. Ahora el
// nombre ocupa lo que mide y la flecha va justo detrás; el hueco sobrante
// queda a la derecha de la fila, donde no molesta.
const identity: CSSProperties = {
  display: 'grid',
  gap: 4,
  minWidth: 0,
}

// La flecha dice "esto se pulsa" sin gastar una palabra ni una caja.
const chevron: CSSProperties = {
  color: 'rgba(255,255,255,.30)',
  fontSize: 22,
  lineHeight: 1,
  flex: '0 0 auto',
}

const playerName: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  maxWidth: '100%',
  color: '#ffffff',
  fontSize: 20,
  lineHeight: 1.15,
  fontWeight: 900,
  letterSpacing: '-0.02em',
}

const identityBottom: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  minWidth: 0,
}

const modePill: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 18,
  padding: '0 7px',
  borderRadius: 'var(--theme-radius-pill)',
  background: 'rgba(255,255,255,.14)',
  color: 'rgba(255,255,255,.92)',
  fontSize: 11.5,
  fontWeight: 800,
}

const playerMetaInline: CSSProperties = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  color: 'rgba(255,255,255,.85)',
  fontSize: 13,
  fontWeight: 700,
}

const loginAnimations = `
  @keyframes sagaSpin {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes sagaFadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  @keyframes sagaFilaCae {
    from { opacity: 0; transform: translateY(-12px); }
    to { opacity: 1; transform: translateY(0); }
  }
  /* Mientras se entra: la fila elegida late despacio, para que se vea que
     algo esta pasando aunque el mapa tarde en montarse. */
  @keyframes sagaFilaEntrando {
    0%, 100% { opacity: .58; }
    50% { opacity: .9; }
  }
  /* 05/12: con «reducir movimiento», las filas aparecen sin caer y la elegida no late (queda a media luz fija). */
  @media (prefers-reduced-motion: reduce) {
    @keyframes sagaFilaCae {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    @keyframes sagaFilaEntrando {
      0%, 100% { opacity: .75; }
    }
  }
`

const pinPantalla: CSSProperties = { ...FONDO_DE_BIENVENIDA.foto, position: 'fixed', zIndex: 50 }

// Sin `inset`: al cerrarse el teclado React quita top/height/bottom y con la abreviatura la columna se quedaba sin arriba ni abajo.
const pinColumna: CSSProperties = {
  ...SOBRE_LA_FOTO,
  position: 'absolute',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  display: 'grid',
  alignContent: 'center',
  justifyItems: 'center',
  gap: 6,
  maxWidth: 380,
  margin: '0 auto',
  padding: '12px 22px',
  overflowY: 'auto',
  textAlign: 'center',
}

/** El hueco de «Pegar» y del error: siempre igual de alto, para que nada salte debajo. */
const pinHueco: CSSProperties = {
  display: 'grid',
  placeItems: 'center',
  minHeight: 44,
}

/** Los puntos grandes y separados; `textIndent` compensa el hueco de la última cifra. */
const pinCampo: CSSProperties = {
  width: '100%',
  height: 56,
  boxSizing: 'border-box',
  fontSize: 32,
  letterSpacing: '.45em',
  textIndent: '.45em',
  textAlign: 'center',
  padding: 0,
  border: '1px solid var(--s-borde)',
  borderRadius: 'var(--saga-radio-control)',
  background: 'rgba(0, 0, 0, .25)', // no-tema: sobre la foto
  color: 'var(--s-texto)',
}

