import { useEffect as useEffectRed, useRef as useRefRed, useState as useStateRed } from 'react'
type SettingsPanelProps = {
  missionDraft: Record<string, string>
  settingsSaveState: 'idle' | 'saving' | 'saved' | 'error'
  settingsSaveError: string | null
  onUpdateMissionDraft: (key: string, value: string) => void
  onSaveSettings: () => void
  missionPassEnabled: boolean
  /** Sección a la que bajar al abrir (Historia y textos → identidad; Ajustes → inicio). */
  seccion?: string
}

import { useI18n } from '../../i18n/useI18n'
import { TEMAS, TEMA_POR_DEFECTO } from '../../shared/tema'
import { httpErrorFrom } from '../lib/adminApi'
import { describeAdminError } from '../lib/adminErrors'
import { generarClave } from '../lib/generarClave'
import InvitarJugadores from './InvitarJugadores'
import { pinesAEnsenar } from '../lib/pinesDelPanel'
import { LIMITE_FOTOS, textoFotosGuardadas } from '../lib/fotosDelPanel'
import { fechaDelServidor } from '../lib/adminHelpers'
import { TEXTOS_POR_DEFECTO } from '../../shared/textosPorDefecto'
import PrecalentarMapa from './PrecalentarMapa'
import { TEXTO_EXIGIR_CERCA, encendidoApagado } from '../lib/textosDeAjustes'
import AccionesDeMision, { puertaDe } from './AccionesDeMision'
import CongelarMision from './CongelarMision'
import ContrasenaDelPanel from './ContrasenaDelPanel'
import { MOTIVO_CONGELADA, useCongelada } from '../lib/congelacion'
import '../styles/congelar.css'

const botonClave: React.CSSProperties = {
  minHeight: 44,
  padding: '6px 14px',
  borderRadius: 10,
  border: '1px solid rgba(148,163,184,.4)',
  background: 'rgba(148,163,184,.12)',
  color: '#e2e8f0',
  fontWeight: 700,
  fontSize: 13,
  cursor: 'pointer',
}

/**
 * Qué significa, para la partida, el valor que hay en «La misión empieza el».
 * Sin fecha no se anota ni el Registro de partida ni los rastros GPS (A13).
 */
function describeLaunchState(valor: string) {
  const texto = String(valor || '').trim()
  const instante = texto ? Date.parse(texto) : Number.NaN

  if (!texto || !Number.isFinite(instante)) {
    return {
      texto:
        'Sin fecha de inicio: el Registro de partida y los rastros GPS («Ver rastros») están APAGADOS y no se anota nada de lo que se juegue. Pon la hora de salida (vale una que ya haya pasado) para activarlos.',
      color: '#fde68a',
      fondo: 'rgba(250, 204, 21, 0.1)',
      borde: 'rgba(250, 204, 21, 0.45)',
    }
  }

  if (instante > Date.now()) {
    return {
      texto: `La misión queda bloqueada hasta el ${new Date(instante).toLocaleString('es-ES')}: hasta entonces nadie podrá completar ningún nodo. Se anota el Registro de partida desde esa hora.`,
      color: '#bae6fd',
      fondo: 'rgba(123, 227, 160, 0.1)',
      borde: 'rgba(123, 227, 160, 0.4)',
    }
  }

  return {
    texto: `✓ En marcha desde el ${new Date(instante).toLocaleString('es-ES')}: se anota el Registro de partida y los rastros GPS.`,
    color: '#86efac',
    fondo: 'rgba(34, 197, 94, 0.1)',
    borde: 'rgba(34, 197, 94, 0.4)',
  }
}

/**
 * Las secciones de Ajustes, en el orden en que salen (23/11): misión, mapa, acceso, fotos y datos. El menú de arriba
 * sale de esta lista y cada sección lleva su `data-seccion`: antes el menú iba por posición y se dejaba cinco fuera.
 */
export const SECCIONES: ReadonlyArray<readonly [id: string, etiqueta: string]> = [
  ['identidad', 'Identidad'],
  ['prologo', 'Prólogo'],
  ['inicio', 'Fecha de inicio'],
  ['proximidad', 'Exigir estar cerca'],
  ['mapa', 'Centro del mapa'],
  ['mapa3d', 'Mapa 3D'],
  ['red', 'Red de caminos'],
  ['precalentar', 'Precalentar mapa'],
  ['panel', 'Contraseña del panel'],
  ['clave', 'Clave de los jugadores'],
  ['acceso', 'Pantalla de acceso'],
  ['fotos', 'Fotos de las pruebas'],
]

export default function SettingsPanel({
  missionDraft,
  settingsSaveState,
  settingsSaveError,
  onUpdateMissionDraft,
  onSaveSettings,
  missionPassEnabled,
  seccion,
}: SettingsPanelProps) {
  // 03/12: la entrada y la salida para AccionesDeMision (quitar la clave y dar la salida, con cobertura mínima).
  const puerta = puertaDe(
    missionPassEnabled,
    Boolean(missionDraft.mission_pass_from_env),
    missionDraft.mission_launch_at || '',
    missionDraft.salida_codigo || ''
  )
  const { t } = useI18n()
  const [verClave, setVerClave] = useStateRed(false)
  const [copiada, setCopiada] = useStateRed(false)

  // Buscador de ajustes: oculta las secciones cuyo título, ayuda o etiquetas no
  // contienen lo escrito (sólo mira textos, nunca valores de los campos).
  const [buscar, setBuscar] = useStateRed('')
  const [ningunaCoincide, setNingunaCoincide] = useStateRed(false)
  const raizRef = useRefRed<HTMLDivElement>(null)
  useEffectRed(() => {
    const raiz = raizRef.current
    if (!raiz) return
    const consulta = buscar.trim().toLowerCase()
    const secciones = Array.from(raiz.querySelectorAll<HTMLElement>('.admin-settings-section-modern'))
    let visibles = 0
    secciones.forEach((seccion) => {
      const textos = Array.from(
        seccion.querySelectorAll('strong, h3, label, small, span, p')
      )
        .map((nodo) => {
          // Sólo el texto propio de la etiqueta, no lo que haya en sus campos.
          return Array.from(nodo.childNodes)
            .filter((hijo) => hijo.nodeType === 3)
            .map((hijo) => hijo.textContent || '')
            .join(' ')
        })
        .join(' ')
        .toLowerCase()
      const coincide = !consulta || textos.includes(consulta)
      seccion.hidden = !coincide
      if (coincide) visibles += 1
    })
    setNingunaCoincide(Boolean(consulta) && visibles === 0)
  }, [buscar])

  function irASeccion(id: string) {
    const destino = raizRef.current?.querySelector<HTMLElement>(`[data-seccion="${id}"]`)
    if (destino) {
      destino.hidden = false
      destino.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  // 25/11: Historia y textos y Ajustes abren este panel cada uno por su sitio.
  useEffectRed(() => {
    if (seccion) irASeccion(seccion)
  }, [seccion])

  const congelada = useCongelada()
  return (
    <div ref={raizRef} className="admin-cms-local-panel admin-settings-panel admin-panel-modern r7-panel">
      <div className="admin-panel-hero">
        <div>
          <h2>{t('admin.settingsPanel.title')}</h2>
          <p>{t('admin.settingsPanel.subtitle')}</p>
        </div>

        <div className="admin-panel-count admin-settings-tema">
          <span>{t('admin.settingsPanel.themeLabel')}</span>
          <select
            aria-label="Tema de los jugadores"
            value={missionDraft.player_theme || TEMA_POR_DEFECTO}
            onChange={(event) => onUpdateMissionDraft('player_theme', event.target.value)}
          >
            {/* De la lista canonica: escritas a mano se quedaban atras. */}
            {TEMAS.map((tema) => (
              <option key={tema.id} value={tema.id}>
                {tema.etiqueta}
              </option>
            ))}
          </select>
          <small>Se aplica al recargar la app.</small>
        </div>
      </div>

      <div className="r7-barra-filtros" role="search">
        <input
          type="search"
          value={buscar}
          onChange={(event) => setBuscar(event.target.value)}
          placeholder="Buscar un ajuste…"
          aria-label="Buscar ajustes"
        />
        {!buscar ? (
          <div className="r7-filtros" role="group" aria-label="Ir a una sección">
            {SECCIONES.map(([id, etiqueta]) => (
              <button key={id} type="button" onClick={() => irASeccion(id)}>
                {etiqueta}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {ningunaCoincide ? (
        <div className="r7-vacio">
          <strong>Ningún ajuste coincide con «{buscar}»</strong>
          <span>Prueba con otra palabra.</span>
          <button type="button" className="r7-btn" onClick={() => setBuscar('')}>Quitar la búsqueda</button>
        </div>
      ) : null}

      {!buscar ? <h3 className="admin-settings-grupo">Misión</h3> : null}

      <section className="admin-settings-section-modern" data-seccion="identidad">
        <div className="admin-settings-section-head">
          <strong>{t('admin.settingsPanel.identity')}</strong>
          <span>{t('admin.settingsPanel.identitySubtitle')}</span>
        </div>

        <div className="admin-settings-grid-modern">
          <label>
            {t('admin.settingsPanel.siteName')}
            <input
              value={missionDraft.site_name || ''}
              placeholder="SAGA Engine"
              onChange={(event) => onUpdateMissionDraft('site_name', event.target.value)}
            />
          </label>

          <label>
            {t('admin.settingsPanel.adminTitle')}
            <input
              value={missionDraft.admin_title || ''}
              placeholder={TEXTOS_POR_DEFECTO.admin_title}
              onChange={(event) => onUpdateMissionDraft('admin_title', event.target.value)}
            />
          </label>

          <label>
            {t('admin.settingsPanel.adminSubtitle')}
            <input
              value={missionDraft.admin_subtitle || ''}
              placeholder={TEXTOS_POR_DEFECTO.admin_subtitle}
              onChange={(event) => onUpdateMissionDraft('admin_subtitle', event.target.value)}
            />
          </label>

          <label>
            Idioma de la misión
            <select
              value={missionDraft.ui_lang === 'gl' ? 'gl' : 'es'}
              onChange={(event) => onUpdateMissionDraft('ui_lang', event.target.value)}
            >
              <option value="es">Castellano</option>
              <option value="gl">Galego</option>
            </select>
            <small>Es el idioma de quien no ha elegido otro. Se aplica al recargar la app.</small>
          </label>
        </div>
      </section>

      <section className="admin-settings-section-modern" data-seccion="prologo">
        <div className="admin-settings-section-head">
          <strong>Prólogo e historia inicial</strong>
          <span>
            Configura el título, subtítulo e historia del prólogo que ven los jugadores al iniciar
            la misión
          </span>
        </div>

        <div className="admin-settings-grid-modern">
          <label>
            Título del prólogo
            <input
              value={missionDraft.prologue_title || ''}
              placeholder="Ej: Título de la misión"
              onChange={(event) => onUpdateMissionDraft('prologue_title', event.target.value)}
            />
          </label>

          <label>
            Subtítulo del prólogo
            <input
              value={missionDraft.prologue_subtitle || ''}
              placeholder="Ej: Una ruta a pie entre faros"
              onChange={(event) => onUpdateMissionDraft('prologue_subtitle', event.target.value)}
            />
          </label>

          <label className="admin-wide-field">
            Historia del prólogo
            <textarea
              rows={6}
              value={missionDraft.prologue_body || ''}
              onChange={(event) => onUpdateMissionDraft('prologue_body', event.target.value)}
              placeholder="Escribe aquí la historia inicial. Puedes usar Markdown para dar formato: **texto en negrita**, *cursiva*, o imágenes ![Descripción](https://url-de-la-imagen.jpg)..."
              style={{
                minHeight: '120px',
                fontFamily: 'inherit',
                fontSize: '13px',
                lineHeight: '1.5',
              }}
            />
          </label>
        </div>
      </section>

      <section className="admin-settings-section-modern" data-seccion="inicio">
        <div className="admin-settings-section-head">
          <strong>Fecha y hora de inicio</strong>
          <span>
            Deja que la gente descargue la misión y conceda permisos con días de antelación, pero no
            dejes que se complete ningún nodo hasta esta fecha. Sin fecha, la misión se puede jugar
            en cuanto se entra, y además NO se anota el Registro de partida ni los rastros GPS de
            los jugadores. Si ya hay gente jugando, una fecha futura los bloquea a todos hasta esa
            hora.
          </span>
        </div>

        <div className="admin-settings-grid-modern">
          <label>
            La misión empieza el
            <input
              type="datetime-local"
              value={missionDraft.mission_launch_at || ''}
              onChange={(event) => onUpdateMissionDraft('mission_launch_at', event.target.value)}
            />
            <small>El servidor la aplica al momento; a quien ya está jugando le llega al recargar la app.</small>
          </label>
        </div>

        {(() => {
          const estado = describeLaunchState(missionDraft.mission_launch_at || '')
          return (
            <div
              role="status"
              style={{
                margin: '10px 0 0',
                padding: '10px 14px',
                borderRadius: 8,
                fontSize: 13,
                lineHeight: 1.5,
                color: estado.color,
                background: estado.fondo,
                border: `1px solid ${estado.borde}`,
              }}
            >
              {estado.texto}
            </div>
          )
        })()}
        <div style={{ marginTop: 10 }}>
          <AccionesDeMision puerta={puerta} mostrar="salida" />
        </div>
      </section>

      <section className="admin-settings-section-modern" data-seccion="proximidad">
        <div className="admin-settings-section-head">
          <strong>Exigir estar cerca</strong>
          <span>{TEXTO_EXIGIR_CERCA}</span>
        </div>
        <label style={{ display: 'flex', gap: 12, alignItems: 'center', minHeight: 44 }}>
          <input
            type="checkbox"
            style={{ width: 22, height: 22 }}
            aria-label="Exigir estar cerca"
            checked={missionDraft.require_server_proximity === 'true'}
            onChange={(event) =>
              onUpdateMissionDraft(
                'require_server_proximity',
                event.target.checked ? 'true' : 'false'
              )
            }
          />
          <span style={{ fontSize: 15 }}>{encendidoApagado(missionDraft.require_server_proximity === 'true')}</span>
        </label>
      </section>

      {!buscar ? <h3 className="admin-settings-grupo">Mapa</h3> : null}

      <section className="admin-settings-section-modern" data-seccion="mapa">
        <div className="admin-settings-section-head">
          <strong>{t('admin.settingsPanel.mapDefaults')}</strong>
          <span>{t('admin.settingsPanel.mapDefaultsSubtitle')}</span>
        </div>

        <div className="admin-settings-map-grid">
          <label>
            {t('admin.settingsPanel.latitude')}
            <input
              value={missionDraft.map_center_lat || ''}
              onChange={(event) => onUpdateMissionDraft('map_center_lat', event.target.value)}
            />
          </label>

          <label>
            {t('admin.settingsPanel.longitude')}
            <input
              value={missionDraft.map_center_lon || ''}
              onChange={(event) => onUpdateMissionDraft('map_center_lon', event.target.value)}
            />
          </label>

        </div>
      </section>

      <MapaTresDeLaZona />

      <RedDeCaminos />

      <PrecalentarMapa />

      {!buscar ? <h3 className="admin-settings-grupo">Acceso</h3> : null}

      {/* 04/12: congelar la misión (bloquea la edición, también en el servidor). */}
      <CongelarMision />

      <ContrasenaDelPanel />

      <section className="admin-settings-section-modern" data-seccion="clave">
        <div className="admin-settings-section-head">
          <strong>Contraseña de misión</strong>
          <span>
            Una sola clave para todo el grupo. Cierra la entrada: sin ella, saber un nombre bastaba
            para colarse y ver el mapa y las fotos del grupo.
          </span>
        </div>

        <div className="admin-settings-grid-modern" style={{ gridTemplateColumns: '1fr' }}>
          <div
            style={{
              padding: '10px 14px',
              borderRadius: '8px',
              background: missionPassEnabled
                ? 'rgba(34, 197, 94, 0.12)'
                : 'rgba(148, 163, 184, 0.12)',
              border: `1px solid ${
                missionPassEnabled ? 'rgba(34,197,94,0.35)' : 'rgba(148,163,184,0.3)'
              }`,
              color: missionPassEnabled ? '#4ade80' : '#cbd5e1',
              fontSize: '13px',
              fontWeight: 600,
            }}
          >
            {missionPassEnabled
              ? '● Activa — los jugadores tienen que teclear la clave para entrar.'
              : '○ Desactivada — cualquiera con un nombre puede entrar.'}
          </div>
          {missionDraft.mission_pass_from_env ? (
            <div role="note" style={{ fontSize: 13, opacity: 0.85 }}>
              La clave la fija el servidor por entorno (SAGA_CLAVE_TEMPORAL): si la cambias o la quitas aquí, se vuelve a la
              del entorno en el próximo reinicio del servidor.
            </div>
          ) : null}

          <label className="admin-wide-field">
            {missionPassEnabled
              ? 'Nueva clave (deja en blanco para no cambiarla)'
              : 'Clave de misión'}
            <input
              type={verClave ? 'text' : 'password'}
              value={missionDraft.mission_pass || ''}
              placeholder={missionPassEnabled ? '••••••••' : 'Escribe una clave para activar'}
              autoComplete="new-password"
              autoCapitalize="characters"
              spellCheck={false}
              style={verClave ? { fontFamily: 'ui-monospace, monospace', letterSpacing: '.15em' } : undefined}
              onChange={(event) => onUpdateMissionDraft('mission_pass', event.target.value)}
            />
          </label>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              style={botonClave}
              onClick={() => {
                onUpdateMissionDraft('mission_pass', generarClave(10))
                setVerClave(true)
                setCopiada(false)
              }}
            >
              Generar clave
            </button>
            <button
              type="button"
              style={botonClave}
              aria-pressed={verClave}
              onClick={() => setVerClave((valor) => !valor)}
            >
              {verClave ? 'Ocultar' : 'Mostrar'}
            </button>
            <button
              type="button"
              style={botonClave}
              disabled={!missionDraft.mission_pass}
              onClick={() => {
                const texto = missionDraft.mission_pass || ''
                void navigator.clipboard
                  ?.writeText(texto)
                  .then(() => setCopiada(true))
                  .catch(() => setCopiada(false))
              }}
            >
              {copiada ? '✓ Copiada' : 'Copiar'}
            </button>
          </div>
          {missionDraft.mission_pass ? (
            <div style={{ fontSize: 12, color: '#fde68a' }} role="note">
              Los jugadores tendrán que escribir esta clave para entrar. Anótala ahora: no se puede
              volver a ver una vez guardada.
            </div>
          ) : null}
          {missionDraft.mission_pass && missionDraft.mission_pass.trim().length < 10 ? (
            <div style={{ fontSize: 12, color: '#fca5a5' }} role="alert">
              La clave tiene que tener al menos 10 caracteres: con menos, el servidor no la guarda.
            </div>
          ) : null}

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', color: '#94a3b8' }}>
              Mínimo 10 caracteres. Se guarda cifrada, nunca viaja de vuelta. Al cambiarla, las sesiones
              abiertas caducan y hay que volver a teclearla.
            </span>
          </div>
          {/* 03/12: el botón de quitar la clave es ahora la salida de emergencia, con cobertura mínima (ver AccionesDeMision). */}
          {/* Siempre: tras quitarla se queda el «Confirmado…» a la vista. */}
          <InvitarJugadores
            borrador={missionDraft.mission_pass || ''}
            onGenerarClave={() => {
              onUpdateMissionDraft('mission_pass', generarClave(10))
              setVerClave(true)
              setCopiada(false)
            }}
          />
          <AccionesDeMision puerta={puerta} mostrar="clave" />
          <PinesDeJugador />
        </div>
      </section>

      <section className="admin-settings-section-modern" data-seccion="acceso">
        <div className="admin-settings-section-head">
          <strong>Pantalla de acceso del jugador</strong>
          <span>
            Personaliza el texto de bienvenida, subtítulo e instrucciones que ven los jugadores al
            entrar
          </span>
        </div>

        <div className="admin-settings-grid-modern">
          <label>
            Título de bienvenida
            <input
              value={missionDraft.login_title || ''}
              placeholder="Ej: Bienvenidos a la ruta (vacío = el nombre de la misión)"
              onChange={(event) => onUpdateMissionDraft('login_title', event.target.value)}
            />
          </label>

          <label>
            Subtítulo
            <input
              value={missionDraft.login_subtitle || ''}
              placeholder="Ej: Elige tu nombre para entrar (vacío = el título de la historia)"
              onChange={(event) => onUpdateMissionDraft('login_subtitle', event.target.value)}
            />
          </label>

          <label className="admin-wide-field">
            Instrucciones o mensaje
            <textarea
              rows={3}
              value={missionDraft.login_instructions || ''}
              onChange={(event) => onUpdateMissionDraft('login_instructions', event.target.value)}
              placeholder="Mensaje corto para los jugadores al iniciar sesión (vacío = el texto de la historia)"
              style={{ minHeight: '80px', fontFamily: 'inherit', fontSize: '13px' }}
            />
          </label>
        </div>
      </section>

      {!buscar ? <h3 className="admin-settings-grupo">Fotos y datos</h3> : null}

      <section className="admin-settings-section-modern" data-seccion="fotos">
        <div className="admin-settings-section-head">
          <strong>Fotos de las pruebas</strong>
          <span>
            Las fotos, con dónde se hicieron y su nota, se borran solas pasados estos días (0 = no se
            borran). Con menores, 7 días. La posición en vivo de quien termina la ruta se borra al
            terminar.{' '}
            {missionDraft.position_expiry_active
              ? 'Los rastros GPS del Registro de partida caducan en el servidor con este mismo plazo (activo).'
              : 'Los rastros GPS del Registro de partida solo caducan si el servidor lo activa por entorno (ahora está apagado).'}{' '}
            Se activa en el servidor, no desde este panel.
          </span>
        </div>
        <label style={{ display: 'flex', gap: 12, alignItems: 'center', minHeight: 44 }}>
          <input
            type="number"
            min={0}
            max={365}
            style={{ width: 90 }}
            value={missionDraft.field_proof_retention_days ?? '30'}
            onChange={(event) => onUpdateMissionDraft('field_proof_retention_days', event.target.value)}
          />
          <span>días (se aplica al guardar los ajustes)</span>
        </label>
        <FotosDeLasPruebas />
      </section>

      {settingsSaveState === 'error' && settingsSaveError ? (
        <div className="admin-save-error">
          <strong>{t('admin.settingsPanel.saveFailed')}</strong>
          <span>{settingsSaveError}</span>
        </div>
      ) : null}

      <p className="admin-settings-ayuda-guardar">Esto guarda solo los ajustes de la misión (historia inicial, fecha, mapa, contraseña). La ruta y los nodos se guardan con «Guardar», abajo.</p>
      <div className="admin-local-actions admin-panel-sticky-actions">
        <button
          type="button"
          className="admin-cms-side-action admin-cms-side-action--save"
          onClick={onSaveSettings}
          disabled={settingsSaveState === 'saving' || Boolean(congelada)}
          title={congelada ? MOTIVO_CONGELADA : undefined}
        >
          {settingsSaveState === 'saving'
            ? t('admin.settingsPanel.saving')
            : settingsSaveState === 'saved'
              ? t('admin.settingsPanel.saved')
              : t('admin.settingsPanel.save')}
        </button>
      </div>
    </div>
  )
}

type EstadoRed = {
  hay: boolean
  built_at?: string
  nodos?: number
  tramos?: number
  bytes?: number
  margen_km?: number
  construccion?: {
    en_curso: boolean
    hechas: number
    total: number
    error: string
    margen_km?: number
    fase?: string
  }
}

/**
 * La red de caminos de la zona, descargada de OpenStreetMap.
 *
 * El mapa de este panel DIBUJA las carreteras, pero no las tiene como datos.
 * Para que la guía del jugador redirija por carreteras y caminos cuando se
 * sale del trazado, hace falta la red como grafo. Se descarga aquí, una
 * vez por ruta, y viaja en el paquete offline de cada móvil.
 */
function RedDeCaminos() {
  const [estado, setEstado] = useStateRed<EstadoRed | null>(null)
  const [ocupado, setOcupado] = useStateRed(false)
  const [aviso, setAviso] = useStateRed<string | null>(null)
  const [margen, setMargen] = useStateRed(40)

  async function pedir(ruta: string, cuerpo: Record<string, unknown> = {}) {
    const res = await fetch(ruta, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    })
    // 13/11: un 403 de sesión caducada vuelve al login (y guarda los borradores) y los errores salen en castellano.
    if (!res.ok) throw await httpErrorFrom(res)
    const datos = (await res.json().catch(() => ({}))) as EstadoRed & {
      status?: string
      detail?: string
    }
    if (datos.status === 'error') throw new Error(datos.detail || `HTTP ${res.status}`)
    return datos
  }

  useEffectRed(() => {
    let vivo = true
    pedir('/api/admin/road-graph/status')
      .then((datos) => {
        if (vivo) setEstado(datos)
      })
      .catch(() => {
        if (vivo) setEstado({ hay: false })
      })
    return () => {
      vivo = false
    }
  }, [])

  // Mientras construye en el servidor, se pregunta cada 5 s por el progreso.
  const enCurso = Boolean(estado?.construccion?.en_curso)
  useEffectRed(() => {
    if (!enCurso) return
    const reloj = window.setInterval(() => {
      pedir('/api/admin/road-graph/status')
        .then((datos) => {
          setEstado(datos)
          if (!datos.construccion?.en_curso) {
            setOcupado(false)
            setAviso(
              datos.construccion?.error
                ? `No se pudo preparar: ${datos.construccion.error}`
                : 'Red de caminos preparada. Los móviles la bajarán con el paquete offline en la próxima entrada.'
            )
          }
        })
        .catch(() => {})
    }, 5000)
    return () => window.clearInterval(reloj)
  }, [enCurso])

  async function preparar() {
    setOcupado(true)
    setAviso(null)
    try {
      const datos = await pedir('/api/admin/road-graph/build', { margen_km: margen })
      setEstado(datos)
      setAviso(
        'Descargando de OpenStreetMap en el servidor, por baldosas. Puedes salir de aquí; sigue sola.'
      )
    } catch (fallo) {
      setOcupado(false)
      setAviso(`No se pudo arrancar: ${describeAdminError(fallo)}`)
    }
  }

  const mb = estado?.bytes ? (estado.bytes / 1024 / 1024).toFixed(1) : null

  return (
    <section className="admin-settings-section-modern" data-seccion="red">
      <div className="admin-settings-section-head">
        <strong>Red de caminos (para redirigir fuera del trazado)</strong>
        <span>
          Baja el extracto de OpenStreetMap de Galicia (Geofabrik, una vez, ~250 MB en el servidor),
          recorta las carreteras y caminos alrededor de la ruta y los guarda como grafo. Con esto,
          si un jugador se sale del trazado, la guía le lleva de vuelta por caminos reales, sin
          cobertura. Se prepara una vez por ruta; la primera vez tarda unos minutos (descarga +
          lectura). El margen debe cubrir desde donde la gente llega a la ruta: 40 km suelen bastar
          (unos 15-20 MB en el paquete de cada móvil).
        </span>
      </div>

      <div className="admin-settings-grid-modern">
        <label>
          Margen alrededor de la ruta (km)
          <input
            type="number"
            min={3}
            max={45}
            value={margen}
            onChange={(event) => setMargen(Number(event.target.value) || 12)}
          />
        </label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, justifyContent: 'end' }}>
          <button
            type="button"
            className="admin-btn-modern"
            disabled={ocupado || enCurso}
            onClick={preparar}
          >
            {ocupado || enCurso
              ? `${estado?.construccion?.fase || 'Preparando'}${
                  estado?.construccion?.total
                    ? ` · ${Math.round(((estado.construccion.hechas || 0) / estado.construccion.total) * 100)} %`
                    : ''
                }…`
              : estado?.hay
                ? 'Volver a preparar'
                : 'Preparar red de caminos'}
          </button>
          <span style={{ fontSize: 12, opacity: 0.8 }}>
            {estado === null
              ? 'Comprobando…'
              : estado.hay
                ? `Preparada el ${fechaDelServidor(estado.built_at) || '?'} · ${estado.tramos ?? '?'} tramos · ${estado.nodos ?? '?'} cruces · ${mb ?? '?'} MB · margen ${estado.margen_km ?? '?'} km`
                : 'Sin preparar: fuera del trazado la guía irá en línea recta.'}
          </span>
          {aviso ? <span style={{ fontSize: 12 }}>{aviso}</span> : null}
        </div>
      </div>
    </section>
  )
}

type EstadoMapaTresD = {
  hay: boolean
  built_at?: string
  relieve?: { teselas?: number; bytes?: number }
  edificios?: { edificios?: number; municipios?: string[] }
  avisos?: string[]
  construccion?: {
    en_curso: boolean
    fase?: string
    hechas?: number
    total?: number
    error?: string
    avisos?: string[]
  }
}

/**
 * El mapa 3D de la zona: relieve del IGN (MDT05) y edificios del Catastro.
 *
 * Se prepara en el servidor, en un proceso aparte, para la caja de la misión
 * guardada: unos minutos (el IGN tarda ~25 s por petición). Hay que hacerlo
 * ANTES de que los jugadores bajen el paquete offline: lo que ya tengan en el
 * móvil no se vuelve a bajar.
 */
function MapaTresDeLaZona() {
  const [estado, setEstado] = useStateRed<EstadoMapaTresD | null>(null)
  const [aviso, setAviso] = useStateRed<string | null>(null)

  async function pedir(ruta: string) {
    const res = await fetch(ruta, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: '{}',
    })
    if (!res.ok) throw await httpErrorFrom(res)
    const datos = (await res.json().catch(() => ({}))) as EstadoMapaTresD & {
      status?: string
      detail?: string
    }
    if (datos.status === 'error') throw new Error(datos.detail || `HTTP ${res.status}`)
    return datos
  }

  useEffectRed(() => {
    let vivo = true
    pedir('/api/admin/mapa3d/status')
      .then((datos) => vivo && setEstado(datos))
      .catch(() => vivo && setEstado({ hay: false }))
    return () => {
      vivo = false
    }
  }, [])

  const enCurso = Boolean(estado?.construccion?.en_curso)
  useEffectRed(() => {
    if (!enCurso) return
    const reloj = window.setInterval(() => {
      pedir('/api/admin/mapa3d/status')
        .then((datos) => {
          setEstado(datos)
          if (!datos.construccion?.en_curso) {
            setAviso(
              datos.construccion?.error
                ? `No se pudo preparar: ${datos.construccion.error}`
                : 'Mapa 3D preparado. Los móviles lo bajarán con el paquete offline.'
            )
          }
        })
        .catch(() => {})
    }, 4000)
    return () => window.clearInterval(reloj)
  }, [enCurso])

  async function preparar() {
    setAviso(null)
    try {
      setEstado(await pedir('/api/admin/mapa3d/build'))
      setAviso('Preparando en el servidor. Puedes salir de aquí; sigue solo.')
    } catch (fallo) {
      setAviso(`No se pudo arrancar: ${describeAdminError(fallo)}`)
    }
  }

  const c = estado?.construccion
  const mb = estado?.relieve?.bytes ? (estado.relieve.bytes / 1048576).toFixed(1) : null
  const avisos = estado?.avisos?.length ? ` · avisos: ${estado.avisos.join('; ')}` : ''

  return (
    <section className="admin-settings-section-modern" data-seccion="mapa3d">
      <div className="admin-settings-section-head">
        <strong>Mapa 3D de la zona (relieve IGN y casas del Catastro)</strong>
        <span>
          Baja el relieve de 5 m del IGN (MDT05) y los edificios del Catastro de la zona de la
          misión, y deja en el servidor la foto aérea que bajará cada móvil (así la primera carga no
          espera al IGN tesela a tesela). Se prepara una vez por misión,
          con los nodos ya colocados y ANTES de que los jugadores bajen el mapa. Tarda unos minutos.
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <button type="button" className="admin-btn-modern" disabled={enCurso} onClick={preparar}>
          {enCurso
            ? `${c?.fase || 'Preparando'}${c?.total ? ` · ${Math.round(((c.hechas || 0) / c.total) * 100)} %` : ''}…`
            : estado?.hay
              ? 'Volver a preparar el mapa 3D de la zona'
              : 'Preparar mapa 3D de la zona'}
        </button>
        <span style={{ fontSize: 12, opacity: 0.8 }}>
          {estado === null
            ? 'Comprobando…'
            : estado.hay
              ? `Preparado el ${fechaDelServidor(estado.built_at) || '?'} · relieve ${estado.relieve?.teselas ?? 0} teselas (${mb ?? '?'} MB) · ${estado.edificios?.edificios ?? 0} edificios (${(estado.edificios?.municipios || []).join(', ') || '—'})${avisos}`
              : 'Sin preparar: el mapa usa el relieve de 30 m de Terrarium y no tiene casas.'}
        </span>
        {aviso ? <span style={{ fontSize: 12 }}>{aviso}</span> : null}
      </div>
    </section>
  )
}

/**
 * PIN por jugador (fase 2 de la auditoría del 15/10/2026).
 *
 * Con PINs puestos, tocar un nombre en la portada ya no basta: cada uno entra con el suyo. Los PIN se ven UNA vez,
 * al generarlos, para repartirlos; el servidor sólo guarda su hash. Generar sólo da PIN a quien no lo tiene;
 * "Rehacer todos" cambia los de todos y cierra sus sesiones.
 */
function PinesDeJugador() {
  const [estado, setEstado] = useStateRed<{ activos: boolean; con_pin: string[]; sin_pin: string[] } | null>(null)
  const [nuevos, setNuevos] = useStateRed<Record<string, string>>({})
  const [aviso, setAviso] = useStateRed<string | null>(null)
  // Una acción a la vez: el ref corta el doble toque antes de que React repinte los botones apagados.
  const ocupadoRef = useRefRed(false)
  const [ocupado, setOcupado] = useStateRed(false)
  const [pinDeUno, setPinDeUno] = useStateRed('')

  async function pedir(cuerpo: Record<string, unknown>) {
    const res = await fetch('/api/admin/player-pins', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    })
    if (!res.ok) throw await httpErrorFrom(res)
    const datos = (await res.json().catch(() => ({}))) as {
      activos?: boolean
      con_pin?: string[]
      sin_pin?: string[]
      nuevos?: Record<string, string>
      detail?: string
    }
    setEstado({ activos: Boolean(datos.activos), con_pin: datos.con_pin || [], sin_pin: datos.sin_pin || [] })
    return datos
  }

  useEffectRed(() => {
    // Revisión 24/10: el fallo se decía en ningún sitio y el panel se quedaba en «Apagado» aunque hubiera PIN.
    pedir({ accion: 'estado' }).catch((error) => {
      setEstado(null)
      setAviso(`No se pudo saber si hay PIN: ${describeAdminError(error, 'cargar')}`)
    })
  }, [])

  async function accion(cuerpo: Record<string, unknown>, confirmar?: string) {
    if (ocupadoRef.current) return
    if (confirmar && !window.confirm(confirmar)) return
    ocupadoRef.current = true
    setOcupado(true)
    setAviso(null)
    try {
      const datos = await pedir(cuerpo)
      // Una respuesta vacía ya no borra los PIN que se están enseñando (ver pinesDelPanel.ts).
      setNuevos((actuales) => pinesAEnsenar(actuales, String(cuerpo.accion), datos.nuevos))
      if (cuerpo.accion === 'generar' && !Object.keys(datos.nuevos || {}).length) setAviso('Todos tienen ya su PIN.')
    } catch (error) {
      setAviso(`No se pudo: ${describeAdminError(error)}`)
    } finally {
      ocupadoRef.current = false
      setOcupado(false)
    }
  }

  const boton = {
    padding: '6px 12px',
    borderRadius: '6px',
    border: '1px solid rgba(148,163,184,0.35)',
    background: 'rgba(148,163,184,0.12)',
    color: 'inherit',
    fontWeight: 700,
    fontSize: '12px',
    cursor: 'pointer',
  } as const

  return (
    <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
      <div style={{ fontWeight: 800, fontSize: 13 }}>PIN por jugador</div>
      <span style={{ fontSize: '12px', color: '#94a3b8' }}>
        {estado?.activos
          ? `Activo: ${estado.con_pin.length} jugadores con PIN. Sin el suyo no se entra.`
          : 'Apagado: se entra tocando el nombre. Con PIN, cada uno necesita el suyo (se entra una vez con red y luego se juega sin cobertura).'}
      </span>
      {estado?.activos && estado.sin_pin.length ? (
        <span role="alert" style={{ fontSize: '12px', color: '#fde68a' }}>
          Sin PIN (no pueden entrar): {estado.sin_pin.join(', ')}. Pulsa «Generar PIN para los que faltan».
        </span>
      ) : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" style={boton} disabled={ocupado} onClick={() => void accion({ accion: 'generar' })}>
          Generar PIN para los que faltan
        </button>
        {estado?.activos ? (
          <>
            <button
              type="button"
              style={boton}
              disabled={ocupado}
              onClick={() =>
                void accion({ accion: 'generar', todos: true }, 'Cambiar el PIN de TODOS cierra sus sesiones. ¿Seguro?')
              }
            >
              Rehacer todos
            </button>
            {/* 4/12: móvil perdido o PIN olvidado: uno nuevo sólo para ese jugador (los demás siguen dentro). */}
            <select
              aria-label="Jugador para un PIN nuevo"
              value={pinDeUno}
              onChange={(ev) => setPinDeUno(ev.target.value)}
              style={{ ...boton, fontWeight: 600 }}
            >
              <option value="">PIN nuevo para…</option>
              {estado.con_pin.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
            <button
              type="button"
              style={boton}
              disabled={ocupado || !pinDeUno}
              onClick={() =>
                void accion(
                  { accion: 'generar', ids: [pinDeUno] },
                  `PIN nuevo para ${pinDeUno}: su PIN viejo deja de valer y su sesión en el otro móvil se cierra. ¿Seguro?`
                )
              }
            >
              Cambiar su PIN
            </button>
            <button
              type="button"
              style={{ ...boton, color: '#fca5a5', borderColor: 'rgba(248,113,113,0.4)' }}
              disabled={ocupado}
              onClick={() => void accion({ accion: 'quitar' }, 'Quitar los PIN: se volverá a entrar sólo con el nombre. ¿Seguro?')}
            >
              Quitar PINs
            </button>
          </>
        ) : null}
      </div>
      {Object.keys(nuevos).length ? (
        <div role="note" style={{ fontSize: 13, color: '#fde68a', display: 'grid', gap: 2 }}>
          <div>Anótalos ahora: no se pueden volver a ver.</div>
          {Object.entries(nuevos).map(([jugador, pin]) => (
            <div key={jugador} style={{ fontFamily: 'monospace' }}>
              {jugador}: <b>{pin}</b>
            </div>
          ))}
        </div>
      ) : null}
      {aviso ? <div style={{ fontSize: 12, color: '#94a3b8' }}>{aviso}</div> : null}
    </div>
  )
}

/** Las fotos de las pruebas, con un botón para borrar cada una (fase 3 de la auditoría del 15/10/2026). */
function FotosDeLasPruebas() {
  type Prueba = { id: string; display_name?: string; stage_title?: string; created_at?: number; thumbnail_url?: string }
  const [pruebas, setPruebas] = useStateRed<Prueba[] | null>(null)
  const [aviso, setAviso] = useStateRed<string | null>(null)

  async function cargar() {
    try {
      const res = await fetch(`/api/field-proofs?limit=${LIMITE_FOTOS}`, { credentials: 'same-origin', cache: 'no-store' })
      if (!res.ok) throw await httpErrorFrom(res)
      const datos = (await res.json().catch(() => ({}))) as { proofs?: Prueba[] }
      setPruebas(datos.proofs || [])
    } catch (error) {
      setAviso(`No se pudieron cargar: ${describeAdminError(error, 'cargar')}`)
    }
  }

  const [borrando, setBorrando] = useStateRed<string | null>(null)

  async function borrar(p: Prueba) {
    if (borrando) return
    if (!window.confirm(`¿Borrar la foto de ${p.display_name || 'este jugador'} en «${p.stage_title || 'su nodo'}»? No se puede deshacer.`))
      return
    // Revisión 23/10: sin red, el `fetch` lanzaba y el fallo se perdía (botón sin respuesta ni aviso); y un 404 es
    // que ya estaba borrada (doble toque, otra pestaña o el propio jugador): se quita de la lista, no es un error.
    setBorrando(p.id)
    setAviso(null)
    try {
      const res = await fetch('/api/admin/field-proofs/delete', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.id }),
      })
      if (!res.ok && res.status !== 404) throw await httpErrorFrom(res)
      setPruebas((lista) => (lista || []).filter((x) => x.id !== p.id))
    } catch (error) {
      setAviso(`No se pudo borrar: ${describeAdminError(error)}`)
    } finally {
      setBorrando(null)
    }
  }

  if (pruebas === null)
    return (
      <div style={{ display: 'grid', gap: 6 }}>
        <button type="button" className="admin-btn-modern" onClick={() => void cargar()} style={{ justifySelf: 'start' }}>
          Ver las fotos guardadas
        </button>
        {aviso ? <span style={{ fontSize: 12, color: '#94a3b8' }}>{aviso}</span> : null}
      </div>
    )

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <span style={{ fontSize: 12, color: '#94a3b8' }}>
        {textoFotosGuardadas(pruebas.length)}
      </span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8 }}>
        {pruebas.map((p) => (
          <div key={p.id} style={{ display: 'grid', gap: 4, fontSize: 12 }}>
            {p.thumbnail_url ? (
              <img src={p.thumbnail_url} alt="" loading="lazy" decoding="async" style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 6 }} />
            ) : null}
            <span>
              {p.display_name} · {p.stage_title}
              {p.created_at ? ` · ${new Date(p.created_at * 1000).toLocaleDateString()}` : ''}
            </span>
            <button type="button" className="admin-inline-danger" disabled={borrando !== null} onClick={() => void borrar(p)}>
              {borrando === p.id ? 'Borrando…' : 'Borrar'}
            </button>
          </div>
        ))}
      </div>
      {aviso ? <span style={{ fontSize: 12, color: '#94a3b8' }}>{aviso}</span> : null}
    </div>
  )
}
