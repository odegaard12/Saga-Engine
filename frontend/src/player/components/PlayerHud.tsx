import { EVENTO_ELEGIR_PERSONAJE } from '../avatares/GestorDePersonaje'
import { Suspense, startTransition, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import type { PlayerGamePayload, PlayerStage } from '../../types/player'
import type { PrimaryActionTone, StageRuntimeState } from '../runtime'
import { SwipeableSheet } from './SwipeableSheet'
import { setLocale, t, type Locale } from '../../i18n'
import { useI18n } from '../../i18n/useI18n'
import { BuildInfoBadge } from '../../shared/BuildInfoBadge'
import { usePlayerStore } from '../store/usePlayerStore'
import { IconoDescarga, IconoLlave, IconoMapa, IconoProbeta } from './PlayerIcons'
import { pizarra } from './pizarra'
import { penalizacionDeRespaldo } from '../avance/decisiones'
import { avisarCambioDeAhorro, CLAVE_AHORRO } from './conmutadoresMapa'
import { activarOrganizador, contarToque, organizadorActivo, salirDelOrganizador } from '../utils/modoOrganizador'
import { TEMAS, elegirTemaDelJugador, temaDelJugador, TEMAS_DEL_JUGADOR } from '../../shared/tema'
import { textoDeLaGuia, type EntradaGuia } from '../guia/guia'
import { PistaDeCalor, type BandaDeCalor } from './PistaDeCalor'
import { textosDePantallasDe } from './textosDePantallas'
import { olvidarJugadorRecordado } from '../../shared/jugadorRecordado'
import {
  CraftingPanel,
  InventoryPanel,
  MissionPackPanel,
  RequirementPreviewPanel,
  precargarPanelesDeHoja,
} from './panelesDiferidos'
import { botonCerrarHoja } from '../ui/estilos'

type BackpackTab = 'requirements' | 'inventory' | 'crafting'

interface PlayerHudProps {
  user: string
  missionPayload: PlayerGamePayload
  currentStage: PlayerStage | null
  level: number
  finished: boolean
  gpsState: string
  distanceMeters: number | null
  inRange: boolean
  debugEnabled: boolean
  toolsOpen: boolean
  playerHref: string
  adminHref: string
  primaryLabel: string
  primaryTone: PrimaryActionTone
  primaryDisabled: boolean
  /** Motivo por el que el nodo no se puede abrir, para elegir qué texto mostrar. */
  primaryReason?: StageRuntimeState['reason']
  helperText: string
  /** El GPS da una posición pero imprecisa: manda su aviso (helperText) sobre la Guía. */
  avisoGps?: boolean
  /** 5/11: pista frío/caliente de mapa mudo calculada en el móvil con el GPS (ver calorDelMapaMudo). */
  calorMapaMudo?: string | null
  /** Lo que sabe la Guía del jugador (guia/guia.ts): la línea bajo el botón dice su «Ahora». */
  entradaGuia?: EntradaGuia
  detailsOpen: boolean
  onPrimaryAction: () => void
  onToggleDetails: () => void
  onOpenTools: () => void
  onCloseTools: () => void
  onToggleDebug: () => void
  onDownloadFieldProofs?: () => void
  /**
   * Volver a bajar el mapa. Vive AQUI y no en "antes de salir": este es el
   * grupo de "Operacion sen conexion", donde ya esta todo lo del mapa
   * guardado. Alli era el boton mas grande de la tarjeta para algo que casi
   * nunca se usa, y ademas duplicaba lo que ya habia en esta hoja.
   */
  onRedownloadMap?: () => void
  /**
   * Abre «Prepararse»: la comprobación y descarga completa (app, misión, mapa) y
   * los permisos, en la misma pantalla que la carga de la entrada.
   */
  onPrepareOffline?: () => void
  fieldPhotoCount?: number
  pendingFieldPhotoCount?: number
  submitting?: boolean
  errorMessage?: string | null
  onSubmitCode?: (
    code: string,
    timeSpentMs?: number,
    penaltyMs?: number,
    aMano?: boolean
  ) => Promise<boolean>
}

function getGpsDisplay(gpsState: string, locale: string): string {
  const value = String(gpsState || 'unknown').toLowerCase()
  const gps = textosDePantallasDe(locale).hud.gps
  if (value === 'ready' || value === 'stale' || value === 'searching' || value === 'error') return gps[value]
  return gps.ninguno
}

function getRangeDisplay(
  finished: boolean,
  distanceMeters: number | null,
  inRange: boolean
): string {
  if (finished) return 'COMPLETADO'
  if (distanceMeters === null) return 'SIN DISTANCIA'
  if (inRange) return `${distanceMeters} M DENTRO`
  return `${distanceMeters} M`
}

export function PlayerHud({
  user,
  missionPayload,
  currentStage,
  finished,
  gpsState,
  distanceMeters,
  inRange,
  debugEnabled,
  toolsOpen,
  adminHref,
  primaryLabel,
  primaryTone,
  primaryDisabled,
  primaryReason,
  helperText,
  avisoGps = false,
  calorMapaMudo = null,
  entradaGuia,
  detailsOpen,
  onPrimaryAction,
  onToggleDetails,
  onOpenTools,
  onCloseTools,
  onToggleDebug,
  onDownloadFieldProofs,
  onRedownloadMap,
  onPrepareOffline,
  fieldPhotoCount = 0,
  pendingFieldPhotoCount = 0,
  submitting = false,
  errorMessage = null,
  onSubmitCode,
}: PlayerHudProps) {
  const { locale } = useI18n()
  const [backpackTab, setBackpackTab] = useState<BackpackTab>('requirements')
  // 21/11: en transición, la pestaña de antes se queda hasta que la nueva está lista: la Mesa (paquete aparte) ya no
  // deja un fotograma con la hoja vacía y encogida antes de pintarse (medido: CLS 0,09 al pulsar «Mesa»).
  const cambiarPestana = (pestana: BackpackTab) => startTransition(() => setBackpackTab(pestana))
  const [toolsFallbackOpen, setToolsFallbackOpen] = useState(false)
  // 27/11: «Cambiar de jugador» pide confirmación; al cerrar la hoja se olvida la pregunta.
  const [confirmarCambio, setConfirmarCambio] = useState(false)
  useEffect(() => {
    if (!toolsOpen) setConfirmarCambio(false)
  }, [toolsOpen])
  const [organizador, setOrganizador] = useState(() => organizadorActivo())
  const toquesVersion = useRef<{ n: number; t: number } | null>(null)
  const [ahorroManual, setAhorroManual] = useState(() => {
    try {
      // 14/11: un valor guardado que no es '1' ni '0' (viejo o inventado) cuenta como «automático», no gasta un toque.
      const guardado = window.localStorage.getItem(CLAVE_AHORRO)
      return guardado === '1' || guardado === '0' ? guardado : ''
    } catch {
      return ''
    }
  })
  // 14/11: Safari (iPhone) no tiene la API de batería; 20/11: el «Auto» se apoya entonces en los fps (ahorroPorFps.ts).
  const hayBateria =
    typeof navigator !== 'undefined' &&
    typeof (navigator as Navigator & { getBattery?: unknown }).getBattery === 'function'
  const [ahorroNoSeGuarda, setAhorroNoSeGuarda] = useState(false)
  const [toolsFallbackCode, setToolsFallbackCode] = useState('')
  const gpsAccuracy = usePlayerStore((s) => s.gpsAccuracy)
  const [temaJugador, setTemaJugador] = useState<string | null>(() => temaDelJugador())

  function getGpsAccuracyColor(acc: number | null) {
    if (!acc) return 'rgba(255, 255, 255, 0.4)'
    if (acc <= 10) return '#4ade80' // Excellent (Green)
    if (acc <= 25) return '#facc15' // Good (Yellow)
    if (acc <= 50) return '#fb923c' // Fair (Orange)
    return '#f87171' // Poor (Red)
  }

  function getGpsAccuracyBars(acc: number | null) {
    if (!acc) return 0
    if (acc <= 10) return 4
    if (acc <= 25) return 3
    if (acc <= 50) return 2
    return 1
  }

  function chooseLocale(nextLocale: Locale) {
    setLocale(nextLocale)
  }

  // Los paquetes de lo que llena Mochila y Herramientas, ya descargados cuando
  // se abra la hoja (ver `precargarPanelesDeHoja`): sin ellos la hoja subia
  // vacia y crecia al llegar el contenido.
  useEffect(() => {
    const id = window.setTimeout(precargarPanelesDeHoja, 1200)
    return () => window.clearTimeout(id)
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined') return

    const panelOpen = detailsOpen || toolsOpen
    document.body.classList.toggle('saga-player-panel-open', panelOpen)

    return () => {
      document.body.classList.remove('saga-player-panel-open')
    }
  }, [detailsOpen, toolsOpen])

  useEffect(() => {
    if (typeof document === 'undefined') return

    const panelOpen = detailsOpen || toolsOpen
    document.body.classList.toggle('saga-player-panel-open', panelOpen)

    const hiddenElements: HTMLElement[] = []

    function hideElement(element: HTMLElement) {
      if (element.dataset.sagaPanelHidden === '1') return
      element.dataset.sagaPanelHidden = '1'
      element.dataset.sagaPanelPrevTransition = element.style.transition || ''
      element.dataset.sagaPanelPrevPointerEvents = element.style.pointerEvents || ''
      element.dataset.sagaPanelPrevOpacity = element.style.opacity || ''
      /**
       * Se atenuan, NO se quitan de la maquetacion.
       *
       * Antes `display: none`: al abrir o cerrar una hoja los mandos del mapa
       * desaparecian en seco y, peor, al volver tras cerrarla la franja de
       * abajo crecia 52 px de golpe (el banco lo midio: desplazamiento de
       * diseño en cada cierre). Con opacidad y sin eventos ocupan el mismo
       * sitio y se funden con las mismas fichas de tiempo que la hoja.
       */
      element.style.transition = 'opacity var(--saga-dur-rapida) var(--saga-curva-entra)'
      element.style.pointerEvents = 'none'
      element.style.opacity = '0'
      hiddenElements.push(element)
    }

    /**
     * Compara sin acentos: `Ubicacion`, `ubicacion` y `UBICACION` son lo mismo.
     *
     * Aqui habia dos listas, una con tilde y otra sin. La de con tilde estaba
     * rota —alguna herramienta convirtio lo no-ASCII en interrogantes— y no
     * casaba con nada, asi que los botones con tilde en la etiqueta no se
     * escondian y se quedaban encima del panel. Quitando el acento hace falta
     * una sola lista.
     */
    function sinAcentos(valor: string) {
      return (
        valor
          .trim()
          .toLowerCase()
          .normalize('NFD')
          // Con escapes a proposito: poner aqui las marcas de acento literales es
          // volver a meter no-ASCII en el sitio donde ya se rompio una vez.
          .replace(/[\u0300-\u036f]/g, '')
      )
    }

    /**
     * Una etiqueta de un solo caracter que no es letra ni numero.
     *
     * Antes esto eran cuatro comparaciones identicas contra un interrogante:
     * eran cuatro simbolos distintos y la misma herramienta se los comio a los
     * cuatro. Los originales no estan en ninguna parte de la historia -el dano
     * viene del commit raiz-, asi que se reconocen por su forma en vez de por
     * una lista que ya no existe. Y asi vale para cualquier boton de simbolo,
     * no solo para aquellos cuatro.
     */
    function esSimbolo(valor: string) {
      return valor.length > 0 && valor.length <= 2 && !/[\p{L}\p{N}]/u.test(valor)
    }

    function shouldHideButton(button: HTMLButtonElement) {
      const text = sinAcentos(button.textContent || '')
      const label = sinAcentos(button.getAttribute('aria-label') || '')
      const title = sinAcentos(button.getAttribute('title') || '')
      const combined = `${text} ${label} ${title}`

      if (esSimbolo(text)) return true

      return ['ampliar', 'expand', 'centrar', 'ubicacion', 'mi posicion'].some((aguja) =>
        combined.includes(aguja)
      )
    }

    function hideMapControls() {
      if (!panelOpen) return

      document
        .querySelectorAll<HTMLElement>(
          '.leaflet-control-container, .saga-map-control, .saga-map-controls, .saga-map-action, .saga-map-actions, .saga-map-floating-action, .saga-map-floating-actions, [data-saga-map-control]'
        )
        .forEach(hideElement)

      /**
       * TODO MENOS LO QUE HAY DENTRO DE LA HOJA.
       *
       * Este barrido esconde los mandos del mapa para que no se queden por
       * encima del panel abierto, y decide por el texto del boton: si es un
       * simbolo de uno o dos caracteres, fuera.
       *
       * El boton de cerrar la hoja dice "×". Un simbolo de un caracter. Asi
       * que la hoja SE ESCONDIA SU PROPIA X nada mas abrirse, y Ferramentas
       * y Mochila se quedaban sin forma visible de cerrarse: solo arrastrando
       * o tocando fuera, y eso no lo adivina nadie.
       *
       * Lo de dentro de la hoja no puede estorbar a la hoja, asi que no se
       * toca. El barrido sigue valiendo para lo de fuera, que es su trabajo.
       *
       * 10/12: de TODAS las hojas, no de la primera. Con `querySelector` sólo se respetaba la de Mochila (la primera del
       * documento, esté abierta o no): la «×» de Herramientas se escondía (opacidad 0) y quedaba, como único «cerrar»
       * a la vista, el botón de la barra de abajo cambiado a «Pechar ferramentas», fuera de sitio y a medias tapado.
       */
      const hojas = Array.from(document.querySelectorAll('.saga-hoja'))

      document.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
        if (hojas.some((hoja) => hoja.contains(button))) return
        if (button.dataset.sagaPanelHidden) return
        if (shouldHideButton(button)) hideElement(button)
      })
    }

    function restoreHidden() {
      hiddenElements.forEach((element) => {
        element.style.pointerEvents = element.dataset.sagaPanelPrevPointerEvents || ''
        element.style.opacity = element.dataset.sagaPanelPrevOpacity || ''
        // La transicion de antes se devuelve cuando ya se ha fundido de vuelta.
        const transicionPrevia = element.dataset.sagaPanelPrevTransition || ''
        window.setTimeout(() => {
          element.style.transition = transicionPrevia
        }, 240)
        delete element.dataset.sagaPanelHidden
        delete element.dataset.sagaPanelPrevTransition
        delete element.dataset.sagaPanelPrevPointerEvents
        delete element.dataset.sagaPanelPrevOpacity
      })
      hiddenElements.length = 0
    }

    hideMapControls()

    // 20/11 (QA: tirones de hasta 2 s al abrir Mochila nada más entrar): el barrido recorría TODOS los botones en cada
    // cambio del DOM (y al entrar hay cientos). Ahora, como mucho uno por fotograma, y lo ya escondido no se repasa.
    let barridoPendiente = 0
    const programarBarrido = () => {
      if (barridoPendiente) return
      barridoPendiente = window.requestAnimationFrame(() => {
        barridoPendiente = 0
        hideMapControls()
      })
    }
    const observer = new MutationObserver(programarBarrido)
    if (panelOpen) {
      observer.observe(document.body, { childList: true, subtree: true })
    }

    return () => {
      observer.disconnect()
      if (barridoPendiente) window.cancelAnimationFrame(barridoPendiente)
      restoreHidden()
      document.body.classList.remove('saga-player-panel-open')
    }
  }, [detailsOpen, toolsOpen]) // saga-panel-control-hider-v3

  const compact = typeof window !== 'undefined' ? window.innerWidth <= 560 : false
  const gpsDisplay = getGpsDisplay(gpsState, locale)
  const rangeDisplay = getRangeDisplay(finished, distanceMeters, inRange)
  // Kilómetros cuando toca: viniendo de casa salía "ACHÉGATE MÁIS · 25412 m",
  // que es un número que no dice nada de un vistazo.
  const distanceLabel =
    distanceMeters === null
      ? null
      : distanceMeters < 1000
        ? `${distanceMeters} m`
        : `${(distanceMeters / 1000).toFixed(1).replace('.', ',')} km`
  // 31/10: hay una posición, pero vieja (el GPS no manda una nueva): se está buscando señal, no falta el GPS.
  const buscandoSenal = !finished && primaryReason === 'gps_unavailable' && distanceMeters !== null
  const TX = textosDePantallasDe(locale).hud
  const etiqueta = buscandoSenal ? TX.buscandoSenal : primaryLabel
  // 5/11 (Guía, versión C): la línea dice lo que toca AHORA según el estado; el «?» de al lado abre la Guía.
  const guia = entradaGuia ? textoDeLaGuia(entradaGuia, locale) : null
  const TH = textosDePantallasDe(locale).ui.mochila
  const helperCopy = avisoGps || !guia ? helperText : guia.ahora
  function abrirGuia() {
    setBackpackTab('requirements')
    if (!detailsOpen) onToggleDetails()
  }
  // 7/11: la Mochila (Objetos | Mesa) y la Guía comparten hoja, pero no pestañas: el «?» abre sólo la Guía y
  // «Mochila» abre sus objetos.
  function abrirMochila() {
    if (!detailsOpen) setBackpackTab('inventory')
    onToggleDetails()
  }
  const esGuia = backpackTab === 'requirements'

  /**
   * "Mapa mudo": tarjeta de pista + chip frío/templado/caliente.
   *
   * Mientras el nodo está activo y sin completar, `currentStage.kind` sigue
   * siendo 'mapa_mudo' (el servidor lo revierte a 'checkpoint' al superarlo,
   * ver `project_stage_for_player`), así que esta tarjeta desaparece sola en
   * cuanto se completa -no hace falta ningún estado propio aquí-.
   *
   * `clue_text`/`image_data_url` vienen en `currentStage.config` (mismo
   * campo de foto que cualquier otro minijuego, ver `_minigame_con_url_de_foto`
   * en el backend); `hot_cold` sólo aparece si el admin activó la pista de
   * calor Y hay una posición reciente del jugador (ver game.py) -si no hay
   * ninguna todavía, no se pinta ningún chip, en vez de uno falso.
   */
  const esMapaMudo = String(currentStage?.kind || '') === 'mapa_mudo'
  const configMapaMudo = (currentStage?.config || {}) as Record<string, unknown>
  const pistaTexto =
    typeof configMapaMudo.clue_text === 'string' ? configMapaMudo.clue_text.trim() : ''
  const pistaFoto =
    typeof configMapaMudo.image_data_url === 'string' &&
    configMapaMudo.image_data_url.startsWith('data:')
      ? configMapaMudo.image_data_url
      : ''
  const hotCold = calorMapaMudo || (typeof configMapaMudo.hot_cold === 'string' ? configMapaMudo.hot_cold : '')
  // Sólo mientras se busca: dentro del sitio («Abrir nodo») la pista ya no dice nada.
  const mostrarCalor =
    esMapaMudo &&
    !finished &&
    (hotCold === 'frio' || hotCold === 'templado' || hotCold === 'caliente') &&
    !inRange &&
    primaryReason !== 'within_radius'

  async function handleToolsFallbackSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const clean = toolsFallbackCode.trim().toUpperCase()
    if (!clean || !onSubmitCode || submitting) return

    // Si usan el código manual de respaldo (saltar nodo), se cobra lo que cuesta ESE nodo (1-3 min; lo pone el servidor).
    // Sólo se cierra si se aceptó, como en la hoja y en el lector: con una errata se perdía lo escrito y el aviso.
    if (!(await onSubmitCode(clean, 0, penalizacionDeRespaldo(currentStage), true))) return
    setToolsFallbackCode('')
    setToolsFallbackOpen(false)
  }

  return (
    <>
      <section
        data-saga-player-hud="bottom"
        style={{
          ...card,
          // Ver la nota de PlayerShell.tsx: a 720px el boton "Abrir nodo"
          // media medio metro de ancho. Ancho de telefono tambien aqui.
          width: compact ? '100%' : 'min(100%, 420px)',
          /**
           * En movil se apoya en el borde: esquinas redondeadas SOLO arriba.
           * Redondear las cuatro cuando el borde de abajo esta pegado a la
           * pantalla deja dos muescas de fondo en las esquinas inferiores.
           */
          borderRadius: compact ? '20px 20px 0 0' : 20,
          // Mas apretada: 140px de alto para un boton, una linea de ayuda y
          // dos palabras era demasiada tarjeta comiendose el mapa.
          //
          // El relleno de abajo se lleva el area segura: la barra llega hasta
          // el borde de la pantalla -que es lo pedido- pero su contenido no
          // se mete debajo de la raya del indicador de inicio del iPhone.
          // "Bajar algo la altura: mucho espacio entre Mochila/Ferramentas y
          // el final de la pantalla". El hueco no eran los 9px que se leen
          // aqui: en el iPhone `env(safe-area-inset-bottom)` son 34px MAS, o
          // sea 43px de aire bajo dos palabras. Se respeta media area segura
          // -bastante para no meter el texto debajo de la raya del indicador
          // de inicio- en vez de la entera: 22px en el telefono, 5 en el resto.
          // Cuarta vez que se reporta este hueco: la mitad del area segura
          // seguia siendo demasiado en un iPhone con Face ID (17px de mas).
          // Cambiado a "el area segura menos 24px, y nunca negativo": en un
          // iPhone (34px de area segura) quedan 10px de aire extra -lo
          // justo para no tapar la raya del indicador de inicio-, y en un
          // telefono sin area segura (Android, iPhone con boton fisico) no
          // añade nada de mas.
          padding: compact
            ? '10px 13px calc(5px + max(0px, env(safe-area-inset-bottom, 0px) - 24px))'
            : '13px 15px 11px',
        }}
      >
        {esMapaMudo && !finished && (pistaTexto || pistaFoto) ? (
          <div
            data-saga-mapa-mudo-pista
            style={{
              display: 'flex',
              gap: 10,
              alignItems: 'flex-start',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 12,
              padding: '8px 10px',
              marginBottom: 8,
            }}
          >
            {pistaFoto ? (
              <img
                src={pistaFoto}
                alt={t('player.mapaMudo.cluePhotoAlt', locale)}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 8,
                  objectFit: 'cover',
                  flexShrink: 0,
                }}
              />
            ) : null}
            {pistaTexto ? (
              <span style={{ fontSize: 13, lineHeight: 1.35, color: '#f1f5f9', minWidth: 0 }}>
                <strong>{t('player.mapaMudo.clueTitle', locale)}: </strong>
                {pistaTexto}
              </span>
            ) : null}
          </div>
        ) : null}
        {/* 6/11: frío/templado/caliente fuera de la caja, sólo mientras se busca (con «Abrir nodo» sobra). */}
        {mostrarCalor ? <PistaDeCalor banda={hotCold as BandaDeCalor} locale={locale} /> : null}

        {/**
         * La ayuda va DENTRO del boton, como segunda linea.
         *
         * Estaba debajo, en su propia fila: una linea entera de tarjeta para
         * una frase que solo tiene sentido junto al boton que describe
         * -"Radio 50 m. Ya puedes abrir este nodo" habla del boton de abrir-.
         * Metida dentro se ahorra la fila y se lee donde importa.
         */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            style={{ ...getPrimaryStyle(primaryTone, primaryDisabled), paddingInline: 40 }}
            disabled={primaryDisabled}
            onClick={onPrimaryAction}
            data-saga-guia-estado={guia?.estado}
          >
            {/* 14/11: `key={locale}` vuelve a montar el texto al cambiar de idioma (22/11: ya sale del catálogo en su idioma). */}
            <span key={locale} style={primaryTitulo}>
              {!finished && !inRange && distanceLabel ? `${etiqueta} · ${distanceLabel}` : etiqueta}
            </span>
            {helperCopy ? <span style={primaryAyuda}>{helperCopy}</span> : null}
          </button>
          {/* Fuera del botón grande (un botón no puede ir dentro de otro), encima de su borde derecho. */}
          <button
            type="button"
            className="saga-toque"
            data-saga-abrir-guia=""
            aria-label={TX.abrirGuia}
            style={botonGuia}
            onClick={abrirGuia}
          >
            <span aria-hidden="true" style={botonGuiaCirculo}>
              ?
            </span>
          </button>
        </div>

        {/* 10/12: el texto de cada botón NO cambia al abrir su hoja («Pechar ferramentas» salía en la barra, junto a la «×»
            de la propia hoja): la hoja abierta se marca con el estilo activo y se cierra con su «×», arrastrando o tocando fuera. */}
        {/* Version aprobada tras varias rondas de maquetas: sueltos, no en
            caja -sin fondo ni borde propio, solo la linea fina del medio-,
            centrados y juntos, y SIN icono: solo texto. Un icono al lado de
            "Mochila" y otro al lado de "Ferramentas" eran ruido repetido,
            no informacion -el texto ya dice que es cada uno-. */}
        <div className="saga-hud-dock" style={dock}>
          <button
            type="button"
            style={dockButton}
            aria-expanded={detailsOpen}
            onClick={abrirMochila}
          >
            {t('player.backpack.button', locale)}
          </button>

          <span style={dockDivisor} aria-hidden="true" />

          <button
            type="button"
            style={dockButton}
            aria-expanded={toolsOpen}
            onClick={onOpenTools}
          >
            {t('player.tools.button', locale)}
          </button>
        </div>
      </section>

      <SwipeableSheet
        open={detailsOpen}
        onClose={onToggleDetails}
        ariaLabel={t('player.backpack.button', locale)}
        sheetStyle={getSheetStyle(compact)}
      >
        {/* La cabecera «MOCHILA / Guia, objetos y respaldo» se fue.
            Ocupaba dos lineas para decir lo que las pestanias ya dicen, y en
            una hoja de movil eso es sitio que le quitas al contenido. El boton
            de cerrar se queda, en la misma linea que las pestanias.
            "La X en Mochila fatal": iba DENTRO del mismo flex de las tres
            pestañas, con `align-items: stretch` y sin hueco propio -pegada a
            "Mesa", sin aire-. Ahora las pestañas viven en su propio grupo y
            la X en el suyo, con margen y centrada aparte. */}
        <div style={tabsFila}>
          <div style={tabsGrupo}>
            {esGuia ? (
              <span style={tabActive}>{TH.tabGuia}</span>
            ) : (
              <>
                <button
                  type="button"
                  className="saga-toque"
                  style={backpackTab === 'inventory' ? tabActive : tabButton}
                  onClick={() => cambiarPestana('inventory')}
                >
                  {TH.tabObjetos}
                </button>
                <button
                  type="button"
                  className="saga-toque"
                  style={backpackTab === 'crafting' ? tabActive : tabButton}
                  onClick={() => cambiarPestana('crafting')}
                >
                  {TH.tabMesa}
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            aria-label={TH.cerrar}
            className="saga-toque saga-toque-cierre"
            style={closeButton}
            onClick={onToggleDetails}
          >
            ×
          </button>
        </div>

        {/* La fila de estado se fue: ponia ".ıl 0 M PRETO 0 · RAIO 50 M."
            y parece telemetria de depuracion. En el monte no le dice nada
            a nadie, y el radio del nodo ya lo cuenta el boton de abajo. */}

        <div style={tabPanel}>
          <Suspense fallback={null}>
            {backpackTab === 'requirements' ? (
              <RequirementPreviewPanel user={user} stage={currentStage} entrada={entradaGuia} />
            ) : null}

            {backpackTab === 'inventory' ? <InventoryPanel user={user} /> : null}

            {backpackTab === 'crafting' ? (
              <CraftingPanel user={user} stages={missionPayload?.stages} />
            ) : null}
          </Suspense>
        </div>
      </SwipeableSheet>

      <SwipeableSheet
        open={toolsOpen}
        onClose={onCloseTools}
        ariaLabel={t('player.tools.title', locale)}
        sheetStyle={getToolsSheetStyle(compact)}
      >
        <div style={toolsHeader}>
          <div style={toolsHeaderCopy}>
            <div style={toolsTitle}>{t('player.tools.title', locale)}</div>
            <div style={toolsSubtitle}>{t('player.tools.subtitle', locale)}</div>
          </div>

          <button
            type="button"
            aria-label={t('player.tools.close', locale)}
            className="saga-toque saga-toque-cierre"
            style={closeButton}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              onCloseTools()
            }}
          >
            ×
          </button>
        </div>

        {/* CARD 1: OPERACIÓN OFFLINE */}
        {/* 05/12: sin etiqueta de grupo: la tarjeta ya se titula «Jugar sin cobertura» y salía dos veces seguidas. */}
        <section style={toolsCardGroup}>
          {/* 4/11: el hueco del bloque reservado mientras se carga: Herramientas no salta al abrirse. 20/11: 151 px, lo que
              mide hoy medido en el navegador (con 139 el bloque llegaba y empujaba todo 12 px hacia abajo). */}
          <Suspense fallback={<div style={{ minHeight: 151 }} aria-hidden="true" />}>
            <MissionPackPanel
              user={user}
              payload={missionPayload}
              onPrepararTodo={onPrepareOffline}
            />
          </Suspense>
          {onRedownloadMap ? (
            <button type="button" style={toolsGreenButton} onClick={onRedownloadMap}>
              <IconoMapa size={17} /> {TX.volverABajarMapa}
            </button>
          ) : null}
        </section>

        {/* CARD 2: ACCIONES DE CAMPO */}
        <section style={toolsCardGroup}>
          <div style={toolsCardGroupLabel}>{t('player.tools.fieldActions', locale)}</div>

          <div style={toolsActionGrid}>
            {onDownloadFieldProofs ? (
              <button
                type="button"
                style={fieldPhotoCount > 0 ? toolsGreenActiveButton : toolsGreenDisabledButton}
                disabled={fieldPhotoCount <= 0}
                onClick={fieldPhotoCount > 0 ? onDownloadFieldProofs : undefined}
              >
                <IconoDescarga size={17} />
                {fieldPhotoCount > 0
                  ? `${t('player.tools.downloadPhotos', locale)} (${fieldPhotoCount})`
                  : t('player.tools.noPhotos', locale)}
              </button>
            ) : null}
            {pendingFieldPhotoCount > 0 ? (
              <div style={pendingPhotosBadge}>
                {pendingFieldPhotoCount} {t('player.tools.photosPending', locale)}
              </div>
            ) : null}
          </div>

          {onSubmitCode && currentStage && !finished ? (
            <div style={{ marginTop: 12 }}>
              {/* Fallback de nodo CÓDIGO FALLBACK */}
              <div style={fallbackToolHead}>
                <strong
                  style={{ color: '#fbbf24', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <IconoLlave size={15} /> {t('player.tools.altCode', locale)}
                </strong>
                {/* 11.5, no 10: explica cuando usar el codigo a mano, que es
                    justo lo que se lee cuando el QR no escanea y hay prisa. */}
                <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)' }}>
                  {t('player.tools.altCodeHelp', locale)}
                </span>
              </div>

              <button
                type="button"
                style={toolsFallbackOpen ? fallbackToolButtonActive : fallbackToolButton}
                onClick={() => setToolsFallbackOpen((value) => !value)}
                disabled={submitting}
              >
                {toolsFallbackOpen
                  ? t('player.tools.hideForm', locale)
                  : t('player.tools.manualCode', locale)}
              </button>

              {toolsFallbackOpen ? (
                <form style={fallbackToolForm} onSubmit={handleToolsFallbackSubmit}>
                  <div
                    style={{
                      padding: '0.1rem 0.5rem',
                      borderRadius: 'var(--theme-radius-pill)',
                      fontSize: '0.65rem',
                      fontWeight: '700',
                      letterSpacing: '0.05em',
                      background: 'rgba(0, 0, 0, 0.5)',
                      color: 'white',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                    }}
                  >
                    <span style={{ fontWeight: 'bold' }}>{getGpsDisplay(gpsState, locale)}</span>
                  </div>
                  <input
                    value={toolsFallbackCode}
                    onChange={(event) => setToolsFallbackCode(event.target.value.toUpperCase())}
                    placeholder={t('player.tools.codePlaceholder', locale)}
                    style={fallbackToolInput}
                    disabled={submitting}
                    autoFocus
                  />

                  <button
                    type="submit"
                    style={fallbackToolSubmit}
                    disabled={submitting || !toolsFallbackCode.trim()}
                  >
                    {submitting
                      ? t('player.tools.verifying', locale)
                      : t('player.tools.completeNode', locale)}
                  </button>

                  {errorMessage ? <div style={fallbackToolError}>{errorMessage}</div> : null}
                </form>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* CARD 3: AJUSTES Y DESARROLLO */}
        <section style={toolsCardGroup}>
          <div style={toolsCardGroupLabel}>{t('player.tools.deviceSettings', locale)}</div>

          {/* Aquí había un enlace al panel de administración pegado encima del
              botón de modo prueba. En el móvil se tocaba sin querer y sacaba al
              jugador de la partida al control de misión, que además no es una
              pantalla que deba tener a mano en plena ruta. El modo prueba se
              queda solo y a lo ancho, que es lo que se usa cuando falla el GPS. */}
          {/* 20/11: el modo prueba es el respaldo cuando falla el GPS: visible para todos, como un botón normal. (El 2/11 se
              había plegado en «Avanzado»; el organizador lo quiere a mano.) */}
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              data-saga-modo-prueba
              style={{
                ...(debugEnabled ? toolsButtonDangerActive : toolsQuietButton),
                width: '100%',
                minHeight: 44,
              }}
              onClick={() => {
                onToggleDebug()
                onCloseTools()
              }}
            >
              <IconoProbeta size={17} />
              {debugEnabled ? t('player.tools.exitDebug', locale) : t('player.tools.debugMode', locale)}
            </button>
            <div style={{ ...toolsSubtitle, marginTop: 4 }}>
              {TX.ayudaModoPrueba}
            </div>
          </div>

          {/* 20/11: SÓLO el panel de desarrollador del mapa depende del modo organizador (7 toques en la versión, abajo). */}
          {organizador ? (
            <div style={{ marginTop: 8 }} data-saga-organizador>
              <div style={{ ...toolsSubtitle, marginBottom: 6 }}>{TX.modoOrganizador}</div>
              <button
                type="button"
                style={{ ...toolsQuietButton, width: '100%', minHeight: 44 }}
                onClick={() => {
                  salirDelOrganizador()
                  setOrganizador(false)
                }}
              >
                {TX.salirOrganizador}
              </button>
            </div>
          ) : null}

          {/* 6/11: el tema de la pantalla, sólo en este móvil (si no se elige, el de la misión). */}
          <div style={{ marginTop: 8 }} role="group" aria-label={TX.tema} data-saga-tema-jugador>
            <div style={{ ...toolsSubtitle, marginBottom: 6 }}>
              {TX.temaDeLaPantalla}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
              {[null, ...TEMAS_DEL_JUGADOR].map((id) => (
                <button
                  key={id ?? 'mision'}
                  type="button"
                  aria-pressed={temaJugador === id}
                  style={{
                    ...toolsQuietButton,
                    minWidth: 0,
                    minHeight: 44,
                    padding: '8px 6px',
                    whiteSpace: 'normal',
                    lineHeight: 1.2,
                    overflowWrap: 'anywhere',
                    outline: temaJugador === id ? '2px solid var(--theme-primary)' : undefined,
                    outlineOffset: -2,
                  }}
                  onClick={() => {
                    elegirTemaDelJugador(id)
                    setTemaJugador(id)
                  }}
                >
                  {id === null
                    ? TX.temaDeLaMision
                    : (TEMAS.find((tema) => tema.id === id)?.etiqueta || id).split(' (')[0]}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              style={{ ...toolsQuietButton, width: '100%' }}
              onClick={() => {
                onCloseTools()
                window.dispatchEvent(new CustomEvent(EVENTO_ELEGIR_PERSONAJE))
              }}
            >
              {/* 7/11: el personaje se cambia sólo en la tienda; aquí, el acceso a ella. */}
              {TX.abrirTienda}
            </button>
          </div>

          <div style={{ marginTop: 8 }}>
            {/* 30/10: modo ahorro de batería (conmutadoresMapa.ts): Auto → Sí → No. Se aplica al volver a abrir el mapa. */}
            <button
              type="button"
              style={{ ...toolsQuietButton, width: '100%' }}
              onClick={() => {
                // 20/11: «Auto» existe en todos los móviles: con batería donde se puede leer y, siempre, por rendimiento (fps bajos).
                const orden = ['', '1', '0']
                const actual = ahorroManual
                const siguiente = orden[(orden.indexOf(actual) + 1) % orden.length]
                try {
                  if (siguiente) window.localStorage.setItem(CLAVE_AHORRO, siguiente)
                  else window.localStorage.removeItem(CLAVE_AHORRO)
                } catch {
                  // 14/11: sin almacenamiento (modo privado o lleno) el botón NO miente: no cambia y lo dice.
                  setAhorroNoSeGuarda(true)
                  return
                }
                setAhorroNoSeGuarda(false)
                setAhorroManual(siguiente)
                avisarCambioDeAhorro()
              }}
            >
              {TX.ahorro +
                ': ' +
                (ahorroManual === '1'
                  ? TX.ahorroSi
                  : ahorroManual === '0'
                    ? TX.ahorroNo
                    : hayBateria
                      ? TX.ahorroAutoConBateria
                      : TX.ahorroAutoSinBateria)}
            </button>
            {/* 11/11: el botón no decía cuándo se nota. */}
            <div
              style={{
                marginTop: 4,
                fontSize: 11.5,
                color: 'rgba(var(--a-texto-rgb, 226, 238, 255), 0.78)',
                textAlign: 'center',
              }}
            >
              {ahorroNoSeGuarda ? TX.ahorroNoSeGuarda : TX.ahorroCuando}
              {/* 20/11: Safari (iPhone) no da la batería: ahí el automático sólo mira los fotogramas (30 s seguidos por debajo de 14 fps). */}
              {!hayBateria ? TX.ahorroSinBateria : null}
            </div>
          </div>

          {/**
           * Selector de idioma: UN control, no dos botones sueltos.
           *
           * Lo de antes tenia tres cosas mal, y ninguna era de gusto:
           * - El activo cambiaba de COLOR segun el idioma -verde para
           *   español, azul para galego-. El color decia "que idioma es",
           *   que no significa nada, en vez de "cual esta puesto".
           * - Usaba 🟦 como bandera de Galicia. Es un cuadrado azul.
           * - Y la marca de puesto era un ✓ metido dentro del texto, asi
           *   que los dos botones cambiaban de ancho al cambiar de idioma.
           *
           * Ahora es un selector de dos tramos sobre un carril: el puesto
           * se enciende con el color del tema, el otro queda apagado. Se
           * ve cual esta activo sin leer nada.
           */}
          <div style={idiomaBloque}>
            <div style={idiomaEtiqueta}>{t('player.tools.language', locale)}</div>
            <div style={idiomaCarril}>
              <button
                type="button"
                style={locale === 'es' ? idiomaTramoActivo : idiomaTramo}
                onClick={() => chooseLocale('es')}
                aria-pressed={locale === 'es'}
              >
                Español
              </button>
              <button
                type="button"
                style={locale === 'gl' ? idiomaTramoActivo : idiomaTramo}
                onClick={() => chooseLocale('gl')}
                aria-pressed={locale === 'gl'}
              >
                Galego
              </button>
            </div>
          </div>
        </section>

        {/* 27/11: SESIÓN, aparte y al final: salir de la partida en este móvil no es un ajuste más. Antes iba como texto
            suelto entre el ahorro de batería y el idioma, y se tocaba sin querer. Ahora pide confirmación. */}
        <section style={toolsCardGroupSeparado} data-saga-sesion>
          <div style={toolsCardGroupLabel}>{TX.sesion}</div>
          {confirmarCambio ? (
            <div style={confirmarCambioCaja} role="group" aria-label={TX.cambiarJugador}>
              <div style={confirmarCambioTexto}>{TX.cambiarJugadorPregunta}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className="saga-toque"
                  style={{ ...toolsQuietButton, width: '100%' }}
                  onClick={() => setConfirmarCambio(false)}
                  autoFocus
                >
                  {TX.cancelar}
                </button>
                <button
                  type="button"
                  className="saga-toque"
                  data-saga-cambiar-jugador-si
                  style={{ ...toolsQuietButton, ...cambiarJugadorBoton, width: '100%' }}
                  onClick={() => {
                    // 14/11: abrir la app entra directo en el jugador recordado; cambiar de jugador lo olvida. NO se cierra
                    // la hoja antes de navegar: su cierre deja un `history.go(-1)` (useAtrasCierra) que cancelaba la
                    // navegación y devolvía al mismo jugador. Al salir de la página la hoja desaparece sola.
                    olvidarJugadorRecordado()
                    window.location.assign('/player/?cambiar=1')
                  }}
                >
                  {TX.cambiarJugadorSi}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="saga-toque"
              data-saga-cambiar-jugador
              style={{ ...toolsQuietButton, ...cambiarJugadorBoton, width: '100%' }}
              onClick={() => setConfirmarCambio(true)}
            >
              {/* Estaba fijo en galego: en castellano salía «xogador». */}
              {TX.cambiarJugador}
            </button>
          )}
          {/* 24/11 (organizador): la entrada al panel, siempre visible y discreta. Va a `/admin-react` (no a `/admin`, que manda
              Clear-Site-Data) en la misma pestaña; el panel pide su usuario y contraseña como siempre. Un enlace y no un
              botón que cierre la hoja: el cierre deja un `history.go(-1)` que cancelaría la navegación (ver arriba). */}
          <a href={adminHref} data-saga-panel-admin className="saga-toque" style={panelAdminEnlace}>
            {t('player.tools.adminPanel', locale)}
          </a>
        </section>

        <div
          style={toolsBuildRow}
          onClick={() => {
            // 20/11: 7 toques seguidos (< 1,5 s entre cada uno) desbloquean el modo organizador; un toque suelto no hace nada.
            const r = contarToque(toquesVersion.current, performance.now())
            toquesVersion.current = { n: r.n, t: r.t }
            if (r.activar) {
              activarOrganizador()
              setOrganizador(true)
            }
          }}
        >
          <BuildInfoBadge mode="inline" />
        </div>
      </SwipeableSheet>
    </>
  )
}

function getPrimaryStyle(tone: PrimaryActionTone, disabled: boolean): CSSProperties {
  if (disabled || tone === 'locked') {
    return {
      ...primaryBase,
      background: 'rgba(var(--theme-line), .22)',
      border: '1px solid rgba(255,255,255,.12)',
      color: 'rgba(255,255,255,.72)',
    }
  }

  if (tone === 'gps') {
    return {
      ...primaryBase,
      background: 'rgba(var(--theme-pin), .18)',
      border: '1px solid rgba(96,165,250,.26)',
      color: '#dbeafe',
    }
  }

  if (tone === 'done') {
    return {
      ...primaryBase,
      background: 'rgba(168,85,247,.18)',
      border: '1px solid rgba(196,181,253,.24)',
      color: '#f3e8ff',
    }
  }

  if (tone === 'warn') {
    return {
      ...primaryBase,
      background: 'rgba(127,29,29,.22)',
      border: '1px solid rgba(248,113,113,.28)',
      color: '#fee2e2',
      boxShadow: '0 10px 24px rgba(127,29,29,.12)',
    }
  }

  // Naranja PLANO y texto oscuro encima -maqueta aprobada-. El degradado con
  // glow y texto blanco se leia apagado sobre la tarjeta; el color plano con
  // texto oscuro es el contraste mas alto posible y es la unica accion
  // primaria de la pantalla: tiene que cantar.
  return {
    ...primaryBase,
    background: 'var(--theme-primary)',
    border: 0,
    color: 'var(--theme-on-primary)',
  }
}

/**
 * Sin caja: velo, no tarjeta.
 *
 * Version final tras varias rondas de maquetas -"mas fluido, mas como el
 * login"-: nada de panel de cristal con borde y sombra propia. Un degradado
 * que se apaga hacia arriba, igual que el `fondoVelo` del login, para que el
 * boton y el dock floten sobre el mapa en vez de vivir dentro de una tarjeta.
 */
// Tarjeta flotante DE CRISTAL, como la de arriba -misma receta, ver la nota
// larga en PlayerShell.tsx-: backdrop-filter primero, tinte encima. El velo
// de degradado SIN desenfoque que dio barro era otra receta, no esta.
const card: CSSProperties = {
  pointerEvents: 'auto',
  margin: '0 auto',
  display: 'grid',
  gap: 0,
  /**
   * Cristal, pero legible: velo de tinta DEBAJO del tinte.
   *
   * Solo con `--saga-glass-bg` el tramo de abajo del degradado va a .52 de
   * opacidad, y visto en el móvil sobre satélite claro el texto se lavaba:
   * "Activar GPS" parecía un botón desactivado y Mochila/Ferramentas se
   * leían a medias. Es regresión del paso a cristal (5.6.0) -contra el
   * azul noche de antes no se notaba, contra una foto aérea con sol sí-.
   *
   * Dos capas apiladas: el velo de tinta asegura el contraste del texto, y
   * el tinte de cristal encima conserva el aspecto. Ninguna es opaca, así
   * que el desenfoque del mapa detrás se sigue viendo.
   */
  // 24/10 «pizarra unificada»: el mismo material que la barra de arriba y el reloj (ver `pizarra` en PlayerShell).
  ...pizarra,
  // 20, no 15: "no se redondea bien con la pantalla". La tarjeta flota
  // pegada casi al borde inferior curvo del movil, y una esquina de 15px se
  // ve angulosa al lado de la curva mucho mas cerrada de la pantalla. 20
  // acompaña mejor esa curva sin llegar a verse una pildora.
  borderRadius: 20,
}

const chipBase: CSSProperties = {
  minHeight: 28,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '0 10px',
  borderRadius: 'var(--theme-radius-pill)',
  border: '1px solid rgba(255,255,255,.12)',
  fontSize: 10,
  fontWeight: 900,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
}

/**
 * Pildora, no la esquina cortada del tema -a proposito, aprobado en maqueta.
 *
 * El resto de la interfaz de fuego corta esquinas (theme-radius-card = 2px);
 * este boton es la UNICA accion primaria de toda la pantalla de jugador y
 * el propio organizador pidio "mas fluido, mas como el login" y aprobo la version
 * en pildora tras varias rondas -misma logica que ya se aplico al avatar,
 * que tampoco seguia el radio del tema por ser la cara de una persona-.
 */
const primaryBase: CSSProperties = {
  width: '100%',
  minHeight: 48,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 2,
  padding: '9px 12px',
  // 14px, no pildora: dentro de una tarjeta de esquina 20 una pildora
  // completa desentona. Era 11; 24/10 (pizarra unificada) algo más redonda.
  borderRadius: 14,
  fontSize: 13,
  fontWeight: 900,
  letterSpacing: '0.03em',
}

/** El «?» de la Guía: 44 px de toque (23/11: eran 40), 24 de círculo, en el borde derecho del botón grande. */
const botonGuia: CSSProperties = {
  position: 'absolute',
  top: '50%',
  right: 0,
  transform: 'translateY(-50%)',
  width: 44,
  height: 44,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'transparent',
  border: 0,
  padding: 0,
  color: 'inherit',
}

const botonGuiaCirculo: CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: 999,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: 13,
  fontWeight: 900,
  color: '#f8fafc',
  background: 'rgba(var(--theme-ink), .55)',
  border: '1px solid rgba(255,255,255,.28)',
}

const primaryTitulo: CSSProperties = {
  fontSize: 13,
  fontWeight: 900,
  letterSpacing: '0.03em',
}

// Hereda el color del boton y baja la opacidad: sobre el naranja lleno un
// gris fijo se ensuciaria, y sobre el boton apagado un blanco no se leeria.
const primaryAyuda: CSSProperties = {
  // 11.5, no 10.5: lo caza la auditoria de interfaz del banco, y con razon.
  // Esta frase se lee de pie, al sol, con el movil en la mano -no es una
  // etiqueta decorativa, dice si puedes abrir el nodo o no-.
  fontSize: 11.5,
  fontWeight: 700,
  opacity: 0.92,
  lineHeight: 1.3,
  textAlign: 'center',
}
/**
 * Sueltos, no en caja -version final tras varias rondas de maquetas-.
 *
 * Ni fondo ni borde propios: Mochila y Ferramentas flotan sobre el mismo
 * velo oscuro que ya lleva la barra inferior entera, centrados y juntos
 * -no repartidos a todo el ancho-, separados solo por una linea fina.
 * Mismo idioma que la fila de iconos de la camara/historial/ranking/brujula
 * sobre el mapa: nada de tarjetas, todo flotando sobre el velo.
 */
const dock: CSSProperties = {
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  gap: 22,
  marginTop: 6,
}

const dockDivisor: CSSProperties = {
  width: 1,
  height: 13,
  background: 'var(--theme-hairline)',
}

// 27/11: «Cambiar de jugador», un botón de verdad (44 px) con el borde del aviso: saca de la partida en este móvil.
const cambiarJugadorBoton: CSSProperties = {
  border: '1px solid rgba(var(--a-aviso-rgb, 251, 191, 36), .55)',
  color: 'var(--a-texto, #ffffff)',
}

const confirmarCambioCaja: CSSProperties = {
  display: 'grid',
  gap: 10,
  padding: 12,
  borderRadius: 12,
  border: '1px solid rgba(var(--a-aviso-rgb, 251, 191, 36), .55)',
  background: 'rgba(var(--a-aviso-rgb, 251, 191, 36), .10)',
}

const confirmarCambioTexto: CSSProperties = {
  fontSize: 13,
  fontWeight: 700,
  lineHeight: 1.35,
  color: 'var(--a-texto, #ffffff)',
}

// 24/11: el enlace al panel, discreto (texto, sin caja) pero con sus 44 px de toque.
const panelAdminEnlace: CSSProperties = {
  width: '100%',
  minHeight: 44,
  background: 'transparent',
  color: 'rgba(var(--a-texto-rgb, 255, 255, 255), .78)',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  textDecoration: 'none',
}

const idiomaBloque: CSSProperties = {
  marginTop: 14,
  paddingTop: 14,
  borderTop: `1px solid var(--theme-hairline)`,
}

const idiomaEtiqueta: CSSProperties = {
  fontSize: 11.5,
  fontWeight: 700,
  color: 'rgba(255,255,255,.6)',
  marginBottom: 9,
}

// El carril: un solo bloque partido en dos, no dos botones con hueco.
const idiomaCarril: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 3,
  padding: 3,
  borderRadius: 12,
  background: 'var(--theme-card-inset)',
}

const idiomaTramo: CSSProperties = {
  minHeight: 44,
  border: 0,
  borderRadius: 9,
  background: 'transparent',
  color: 'rgba(var(--a-texto-rgb, 255, 255, 255), .78)',
  fontSize: 12.5,
  fontWeight: 800,
  cursor: 'pointer',
}

const idiomaTramoActivo: CSSProperties = {
  ...idiomaTramo,
  background: 'var(--theme-primary)',
  // 14/11: el texto PENSADO para ir sobre el acento (--s-acento-texto: oscuro en Pizarra, blanco en Día), no la tarjeta (2,9:1).
  color: 'var(--theme-on-primary)',
}

const dockButton: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: 0,
  background: 'transparent',
  color: '#ffffff',
  // 14, no 12.5: "hay que aumentar el tamaño de esos textos". Son las dos
  // palabras que mas se leen de la pantalla, en marcha y a contraluz.
  fontSize: 14,
  fontWeight: 800,
  /**
   * 44 de zona pulsable, 28 de sitio ocupado.
   *
   * Median 72x28 y 110x28: por debajo de lo que piden Apple y Google, y son
   * los dos botones que mas se pulsan de la aplicacion -en marcha, con el
   * telefono en una mano-. Subirlos a 44 de alto de verdad engordaba la
   * barra justo despues de bajarla, que era lo pedido. Con relleno y margen
   * negativo el dedo tiene sus 44 y la maquetacion sigue viendo 28.
   */
  minHeight: 44,
  paddingTop: 8,
  paddingBottom: 8,
  marginTop: -8,
  marginBottom: -8,
}

// 12/12: Mochila y Ferramentas NO cambian de color al tocarlos ni con su hoja abierta (se ponian azules en el iPhone):
// la hoja abierta ya lo dice sola y el toque se nota con `.saga-hud-dock button:active` (mobile-themes.css), sin color.

function getSheetStyle(compact: boolean): CSSProperties {
  return {
    position: 'relative',
    zIndex: 1,
    /**
     * `flex column`, NO `grid`.
     *
     * "En herramientas no puedo desplazar hacia abajo" -y con razon: no
     * podia nadie-. El hijo que rueda (en SwipeableSheet.tsx) trae `flex:
     * 1`, pero `flex` no hace nada dentro de un contenedor `grid` -es una
     * propiedad de flexbox-. En un grid de una sola fila `auto`, la fila
     * crece para caber TODO el contenido -sin limite-, y como esta hoja
     * ademas tiene `maxHeight` y `overflow: hidden`, lo que sobraba no se
     * volvia deslizable: se CORTABA en seco. Ferramentas es la unica hoja
     * con contenido suficiente para notarlo -Mochila y Clasificacion caben
     * sin desplazar-, por eso solo alli faltaban botones de golpe.
     *
     * Con `flex column`, `flex: 1` si limita al hijo a lo que sobra DESPUES
     * de la cabecera, y ahi `overflowY: auto` puede hacer su trabajo.
     */
    display: 'flex',
    flexDirection: 'column',
    // Sin hueco: los dos hijos son el tirador y el contenido, y el tirador ya
    // se pone su propio aire. El hueco solo lo duplicaba.
    gap: 0,
    width: compact ? '100%' : 'min(100%, 480px)',
    /**
     * Alto ACOTADO, ni fijo ni libre.
     *
     * Fijo en 78dvh igualaba las tres pestañas -que era lo pedido- pero
     * dejaba un pedazo de tarjeta vacia debajo del contenido corto: "en
     * guia hay muchisimo espacio vacio, se ve todo pegado hacia arriba".
     * Libre del todo devuelve el estiron al cambiar de pestaña, que es lo
     * que se corrigio antes.
     *
     * Entre un minimo y un maximo se cumplen las dos cosas: Guia y Obxectos
     * llegan al minimo sin hueco muerto, la Mesa crece hasta donde le haga
     * falta, y la diferencia entre unas y otras se queda en un escalon
     * pequeño en vez de media pantalla. Y como la hoja esta anclada abajo,
     * lo que crece lo hace hacia arriba, que es de donde se espera.
     */
    height: 'auto',
    minHeight: compact ? '54dvh' : '42vh',
    maxHeight: compact ? '86dvh' : 'min(66vh, 590px)',
    // El que rueda es el hijo de dentro (SwipeableSheet le pone `flex: 1`),
    // no la hoja: asi la cabecera pegajosa se queda pegada a ALGO que rueda.
    overflow: 'hidden',
    overscrollBehavior: 'contain',
    // Tarjeta SOLIDA, no cristal -diseno "B", aprobado-. Ver la nota larga
    // de PlayerShell.tsx: los translucidos sobre el mapa daban barro.
    // 20, el mismo par que la barra de abajo: las dos se apoyan en el mismo
    // borde de pantalla y con 18 contra 20 se notaba el desajuste al abrir.
    borderRadius: compact ? '20px 20px 0 0' : 18,
    border: 0,
    background: 'var(--theme-card)',
    color: '#f8fafc',
    boxShadow: 'var(--theme-card-shadow)',
    // Sin relleno abajo: lo pone el contenedor que rueda (ver SwipeableSheet).
    padding: '0 18px 0',
    // Sin `animation` propia: la entrada y la salida las hace SwipeableSheet
    // con una `transform`, y una animacion de fotogramas clave le gana a esa
    // propiedad mientras corre. Habia dos movimientos peleando por la misma
    // hoja, y el resultado era que al cerrar no se veia ninguno.
  }
}

const sheetHeader: CSSProperties = {
  position: 'sticky',
  top: 0,
  zIndex: 4,
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  gap: 12,
  /**
   * "En Ferramentas el titulo queda casi cortado arriba del todo".
   *
   * Literal: la hoja tiene `padding: '0 18px'` -relleno ARRIBA cero- y esta
   * cabecera tampoco ponia nada, asi que el titulo de 21px arrancaba en el
   * pixel 0 de la tarjeta, pegado al borde curvo. Las 14 de arriba son el
   * aire que faltaba, y van en la cabecera y no en la hoja para que sigan
   * ahi cuando la cabecera se queda pegada al rodar.
   */
  padding: '14px 0 12px 0',
  background: 'var(--theme-card)',
  borderBottom: `1px solid var(--theme-hairline)`,
}

const sheetTitle: CSSProperties = {
  marginTop: 4,
  color: '#ffffff',
  fontSize: 20,
  fontWeight: 900,
  lineHeight: 1,
  letterSpacing: '-0.03em',
}

// Cintas, no cajas.
//
// Eran tres cajas dentro de otra caja con su propio fondo y borde: cuatro
// marcos para elegir entre tres cosas. Ahora son texto, y la activa se marca
// con un subrayado encendido. Se lee igual de rapido y no gasta altura.
// El grupo entero (pestañas + X): centrado en cruz, no estirado. Con
// `stretch` la X se deformaba a la altura de las pestañas en vez de quedar
// el cuadrado de 36x36 que es.
const tabsFila: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  // Misma cabecera que Ferramentas: aire arriba y se queda pegada al rodar.
  // Antes las tres pestañas y la X nacian pegadas al borde curvo de la hoja,
  // y al bajar por la Mesa de trabajo se perdian de vista.
  position: 'sticky',
  top: 0,
  zIndex: 4,
  // 10 y no 14: las pestañas crecieron de 35 a 44 de alto (ver tabButton) y
  // el aire que ya traen dentro compensa lo que se quita aquí; así la cabecera
  // apenas engorda y el contenido no baja.
  paddingTop: 10,
  background: 'var(--theme-card)',
}

// Las tres pestañas, en su propio flex: se llevan el ancho sobrante y la
// linea de abajo, sin arrastrar a la X con ellas.
const tabsGrupo: CSSProperties = {
  flex: 1,
  minWidth: 0,
  display: 'flex',
  alignItems: 'stretch',
  gap: 0,
  borderBottom: '1px solid rgba(var(--theme-line), .18)',
}

// Cada pestania se lleva su tercio del ancho.
//
// Alineadas a la izquierda dejaban medio ancho muerto: tres palabras cortas y
// un vacio hasta el boton de cerrar. Repartidas, el subrayado ocupa su tramo y
// se leen como pestanias, no como tres enlaces sueltos.
const tabButton: CSSProperties = {
  flex: 1,
  border: 'none',
  background: 'transparent',
  padding: '9px 0 7px',
  // 44 de alto DE VERDAD, no sólo la capa invisible de `.saga-toque`: medían
  // 103x35 y un toque cerca del subrayado caía en el contenido de debajo.
  minHeight: 44,
  color: 'var(--s-texto-2)', // 23/11: antes línea-suave al 55 % (3,6:1); el token del tema da ≥ 4,5:1
  fontSize: 13,
  fontWeight: 800,
  letterSpacing: '.01em',
  cursor: 'pointer',
  borderBottom: '2px solid transparent',
  marginBottom: -1,
}

const tabActive: CSSProperties = {
  ...tabButton,
  color: '#ffffff',
  borderBottom: '2px solid var(--theme-primary)',
}

const statusRow: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  // Sin pastilla: era un bloque blanco del ancho entero para dos datos de
  // servicio, justo debajo de las pestanias. Ahora es una linea y ya.
  background: 'transparent',
  color: 'rgba(var(--theme-line-soft), .6)',
  padding: '7px 2px 2px',
  fontSize: 10,
  fontWeight: 950,
  letterSpacing: '0.02em',
  textTransform: 'uppercase',
}

const tabPanel: CSSProperties = {
  display: 'grid',
  gap: 10,
  minHeight: 0,
  // Se queda con el sitio sobrante en vez de dejarlo como tarjeta desnuda
  // debajo: asi el relleno de abajo de la hoja se lee como margen y no como
  // hueco olvidado. El contenido sigue arrancando arriba.
  flex: 1,
  alignContent: 'start',
  paddingTop: 12,
}

function getToolsSheetStyle(compact: boolean): CSSProperties {
  return {
    ...getSheetStyle(compact),
    width: compact ? '100%' : 'min(100%, 460px)',
    // Ferramentas trae siempre lo mismo, asi que no necesita minimo: lo que
    // necesita es no pasarse.
    minHeight: 0,
    maxHeight: compact ? '86dvh' : 'min(76dvh, 680px)',
    gap: 0,
    // Hereda la tarjeta solida de getSheetStyle: aqui solo el ancho y el alto.
  }
}

const toolsHeader: CSSProperties = {
  ...sheetHeader,
  alignItems: 'center',
}

const toolsHeaderCopy: CSSProperties = {
  display: 'grid',
  gap: 3,
  minWidth: 0,
}

const toolsTitle: CSSProperties = {
  ...sheetTitle,
  marginTop: 0,
  fontSize: 21,
}

const toolsSubtitle: CSSProperties = {
  color: 'rgba(255,255,255,.6)',
  fontSize: 11.5,
  lineHeight: 1.35,
}

const toolsActionGrid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
  gap: 10,
}

const toolsButton: CSSProperties = {
  minHeight: 44, // 22/11: 42 -> 44 (zona de toque)
  // 05/12: icono y texto en la misma línea (el SVG quedaba en la línea base, más alto que el texto y pegado a él).
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  padding: '0 12px',
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid rgba(255,255,255,.12)',
  background:
    'linear-gradient(180deg, rgba(var(--theme-sheen-a), calc(.54 * var(--theme-solid))), rgba(var(--theme-sheen-b), calc(.54 * var(--theme-solid))))',
  color: '#f8fafc',
  fontSize: 11,
  fontWeight: 900,
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,.05)',
}

const toolsButtonDangerActive: CSSProperties = {
  ...toolsButton,
  minHeight: 44, // 22/11: 36 -> 44 (zona de toque)
  background: 'rgba(220,38,38,.18)',
  border: '1px solid rgba(248,113,113,.22)',
  color: '#fee2e2',
  fontSize: 10,
}

const toolsLoginLink: CSSProperties = {
  minWidth: 84,
  minHeight: 44, // 22/11: 42 -> 44 (zona de toque)
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '0 14px',
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid rgba(187,247,208,.18)',
  background: 'var(--theme-tint)',
  color: '#dcfce7',
  fontSize: 11,
  fontWeight: 900,
  textDecoration: 'none',
}

// Mismo arreglo que `secondary` en MissionPackPanel.tsx: el borde estaba
// pintado del mismo color que el fondo que lo rodea -invisible por
// construccion, no por descuido-. `--theme-hairline` es la linea que si se
// ve en el resto de la aplicacion.
const toolsQuietButton: CSSProperties = {
  ...toolsButton,
  minHeight: 44,
  borderRadius: 12,
  background: 'var(--theme-card)',
  border: `1px solid var(--theme-hairline)`,
  color: 'rgba(255,255,255,.85)',
  fontSize: 12.5,
  fontWeight: 800,
}

const closeButton: CSSProperties = botonCerrarHoja

const fallbackToolHead: CSSProperties = {
  display: 'grid',
  gap: 4,
  color: '#f8fafc',
  fontSize: 12,
  lineHeight: 1.35,
}

// Mismo arreglo que toolsQuietButton/secondary: borde del mismo color que
// su fondo, invisible por construccion. Esta es "Introducir codigo manual",
// que se habia quedado fuera de la ronda anterior.
const fallbackToolButton: CSSProperties = {
  minHeight: 44,
  width: '100%',
  borderRadius: 12,
  border: `1px solid var(--theme-hairline)`,
  background: 'var(--theme-card)',
  color: 'rgba(255,255,255,.85)',
  fontSize: 12.5,
  fontWeight: 800,
  marginTop: 8,
}

const fallbackToolButtonActive: CSSProperties = {
  ...fallbackToolButton,
  background: 'rgba(251,191,36,.20)',
}

const fallbackToolForm: CSSProperties = {
  display: 'grid',
  gap: 8,
  marginTop: 8,
}

const fallbackToolInput: CSSProperties = {
  width: '100%',
  minHeight: 42,
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid rgba(255,255,255,.16)',
  background: 'rgba(var(--theme-ink), .52)',
  color: '#ffffff',
  padding: '0 12px',
  fontSize: 16,
  fontWeight: 900,
  outline: 'none',
}

const fallbackToolSubmit: CSSProperties = {
  minHeight: 44,
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid var(--theme-primary-border)',
  background: 'var(--theme-primary)',
  color: 'var(--theme-on-primary)',
  fontSize: 11,
  fontWeight: 950,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
}

const fallbackToolError: CSSProperties = {
  color: '#fecaca',
  fontSize: 11,
  fontWeight: 850,
  lineHeight: 1.35,
}

// New premium tools styling variables
const toolsCardGroup: CSSProperties = {
  display: 'grid',
  gap: 8,
  padding: '16px 0 4px',
}

// 27/11: el grupo de Sesión, separado del resto por una raya y más aire: no se toca por error al bajar.
const toolsCardGroupSeparado: CSSProperties = {
  ...toolsCardGroup,
  gap: 10,
  marginTop: 14,
  paddingTop: 18,
  borderTop: '1px solid var(--theme-hairline)',
}

// La etiqueta de grupo, en el color del tema: es lo que ordena esta hoja de
// arriba abajo -"Operacion offline", "Acciones de campo", "Ajustes"- y en
// gris se perdia contra el resto del texto.
const toolsCardGroupLabel: CSSProperties = {
  color: 'var(--theme-primary)',
  fontSize: 9,
  fontWeight: 900,
  letterSpacing: '0.14em',
  textTransform: 'uppercase',
  marginBottom: 6,
}

// Contorno neutro, no verde: en esta hoja hay tres botones seguidos y cada
// uno tiraba de un color distinto -verde, ambar, rojo-. Con el mismo
// contorno se leen como lo que son, una lista de acciones; el color queda
// para lo que de verdad es una señal.
const toolsGreenButton: CSSProperties = {
  minHeight: 44,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  padding: '0 12px',
  borderRadius: 12,
  border: `1px solid var(--theme-card-inset)`,
  background: 'transparent',
  color: 'rgba(255,255,255,.78)',
  fontSize: 12.5,
  fontWeight: 800,
}

const toolsGreenActiveButton: CSSProperties = {
  ...toolsGreenButton,
  color: '#ffffff',
}

const toolsGreenDisabledButton: CSSProperties = {
  ...toolsGreenButton,
  // 14/11: .3 dejaba «Sin fotos en ruta» en 2,3:1 (Pizarra y Solpor); apagado pero legible, con el color del tema.
  color: 'rgba(var(--a-texto-rgb, 255, 255, 255), .66)',
  cursor: 'not-allowed',
}

const pendingPhotosBadge: CSSProperties = {
  gridColumn: '1 / -1',
  marginTop: 2,
  padding: '0.35rem 0.6rem',
  borderRadius: 'var(--theme-radius-card)',
  border: '1px solid rgba(251, 191, 36, 0.35)',
  background: 'rgba(251, 191, 36, 0.1)',
  color: '#fbbf24',
  fontSize: '0.72rem',
  fontWeight: 700,
  textAlign: 'center',
}

const toolsBuildRow: CSSProperties = {
  display: 'flex',
  justifyContent: 'center',
  paddingTop: 8,
  paddingBottom: 24,
  borderTop: '1px solid rgba(255, 255, 255, 0.05)',
}
