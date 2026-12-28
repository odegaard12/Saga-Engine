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
import { Fila, Grupo, type TonoDeFila } from './Fila'
import '../styles/congelar.css'

/**
 * Qué significa, para la partida, el valor que hay en «La misión empieza el».
 * Sin fecha no se anota ni el Registro de partida ni los rastros GPS (A13).
 */
function describeLaunchState(valor: string): { valor: string; texto: string; tono?: TonoDeFila } {
  const texto = String(valor || '').trim()
  const instante = texto ? Date.parse(texto) : Number.NaN

  if (!texto || !Number.isFinite(instante)) {
    return {
      valor: 'Sin fecha',
      tono: 'aviso',
      texto:
        'Sin fecha de inicio: el Registro de partida y los rastros GPS («Ver rastros») están APAGADOS y no se anota nada de lo que se juegue. Pon la hora de salida (vale una que ya haya pasado) para activarlos.',
    }
  }

  const cuando = new Date(instante).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })
  if (instante > Date.now()) {
    return {
      valor: cuando,
      texto: `La misión queda bloqueada hasta el ${cuando}: hasta entonces nadie podrá completar ningún nodo. Se anota el Registro de partida desde esa hora.`,
    }
  }

  return {
    valor: 'En marcha',
    texto: `En marcha desde el ${cuando}: se anota el Registro de partida y los rastros GPS.`,
  }
}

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

  const raizRef = useRefRed<HTMLDivElement>(null)
  function irASeccion(id: string) {
    const destino = raizRef.current?.querySelector<HTMLDetailsElement>(`[data-seccion="${id}"]`)
    if (destino) {
      destino.open = true
      destino.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  // 25/11: Historia y textos y Ajustes abren este panel cada uno por su sitio.
  useEffectRed(() => {
    if (seccion) irASeccion(seccion)
  }, [seccion])

  const congelada = useCongelada()
  const salida = describeLaunchState(missionDraft.mission_launch_at || '')
  const exigirCerca = missionDraft.require_server_proximity === 'true'
  const conCentro = missionDraft.map_center_lat && missionDraft.map_center_lon
  const generar = () => {
    onUpdateMissionDraft('mission_pass', generarClave(10))
    setVerClave(true)
    setCopiada(false)
  }
  return (
    <div ref={raizRef} className="fl-panel">
      <Grupo>Misión</Grupo>

      <Fila titulo="Nombre e idioma" valor={missionDraft.ui_lang === 'gl' ? 'Galego' : 'Castellano'} seccion="identidad">
        <div className="fl-campos">
          <label>
            {t('admin.settingsPanel.siteName')}
            <input
              value={missionDraft.site_name || ''}
              placeholder="SAGA Engine"
              onChange={(event) => onUpdateMissionDraft('site_name', event.target.value)}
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
        </div>
        <p className="fl-nota">El idioma es el de quien no ha elegido otro. Se aplica al recargar la app.</p>
      </Fila>

      <Fila
        titulo={t('admin.settingsPanel.themeLabel')}
        nota="Se aplica al recargar la app"
        accion={
          <select
            className="fl-corto"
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
        }
      />

      <Fila titulo="Prólogo" valor={missionDraft.prologue_body?.trim() ? 'Escrito' : 'Sin escribir'} seccion="prologo">
        <p>Lo primero que leen los jugadores al empezar la misión.</p>
        <div className="fl-campos">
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

          <label className="fl-ancho">
            Historia del prólogo
            <textarea
              rows={6}
              value={missionDraft.prologue_body || ''}
              onChange={(event) => onUpdateMissionDraft('prologue_body', event.target.value)}
              placeholder="Escribe aquí la historia inicial. Puedes usar Markdown para dar formato: **texto en negrita**, *cursiva*, o imágenes ![Descripción](https://url-de-la-imagen.jpg)..."
            />
          </label>
        </div>
      </Fila>

      <Fila titulo="Fecha de inicio" valor={salida.valor} tono={salida.tono} seccion="inicio">
        <div className="fl-acciones">
          <input
            className="fl-corto"
            type="datetime-local"
            aria-label="La misión empieza el"
            value={missionDraft.mission_launch_at || ''}
            onChange={(event) => onUpdateMissionDraft('mission_launch_at', event.target.value)}
          />
          {missionDraft.mission_launch_at ? (
            <button type="button" className="fl-accion verde" onClick={() => onUpdateMissionDraft('mission_launch_at', '')}>
              Quitar fecha
            </button>
          ) : null}
        </div>
        <p role="status">{salida.texto}</p>
        <p className="fl-nota">
          Antes de esa hora la misión se descarga y se dan los permisos, pero no se juega. El servidor la aplica al guardar; a
          quien ya está jugando le llega al recargar la app.
        </p>
        <AccionesDeMision puerta={puerta} mostrar="salida" />
      </Fila>

      <Fila titulo="Exigir estar cerca" valor={encendidoApagado(exigirCerca)} seccion="proximidad">
        <label className="fl-casilla">
          <input
            type="checkbox"
            aria-label="Exigir estar cerca"
            checked={exigirCerca}
            onChange={(event) => onUpdateMissionDraft('require_server_proximity', event.target.checked ? 'true' : 'false')}
          />
          Comprobar que el jugador está en el nodo
        </label>
        <p>{TEXTO_EXIGIR_CERCA}</p>
      </Fila>

      {/* 04/12: congelar la misión (bloquea la edición, también en el servidor). */}
      <Fila titulo="Congelar la misión" valor={congelada ? 'Congelada' : 'Se puede editar'} seccion="congelar">
        <CongelarMision />
      </Fila>

      <Grupo>Mapa</Grupo>

      <Fila
        titulo={t('admin.settingsPanel.mapDefaults')}
        valor={conCentro ? `${missionDraft.map_center_lat}, ${missionDraft.map_center_lon}` : 'Sin poner'}
        seccion="mapa"
      >
        <p>{t('admin.settingsPanel.mapDefaultsSubtitle')}</p>
        <div className="fl-campos">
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
      </Fila>

      <MapaTresDeLaZona />

      <RedDeCaminos />

      <PrecalentarMapa />

      <Grupo>Acceso</Grupo>

      <Fila
        titulo="Clave de los jugadores"
        valor={missionPassEnabled ? 'Con clave' : 'Sin clave'}
        tono={missionPassEnabled ? undefined : 'aviso'}
        seccion="clave"
      >
        <p>
          {missionPassEnabled
            ? 'Los jugadores tienen que teclear la clave para entrar.'
            : 'Una sola clave para todo el grupo. Sin ella, cualquiera que sepa un nombre puede entrar y ver el mapa y las fotos.'}
        </p>
        {missionDraft.mission_pass_from_env ? (
          <p role="note" data-tono="aviso">
            La clave la fija el servidor por entorno (SAGA_CLAVE_TEMPORAL): si la cambias o la quitas aquí, se vuelve a la del
            entorno en el próximo reinicio del servidor.
          </p>
        ) : null}

        <label>
          {missionPassEnabled ? 'Nueva clave (deja en blanco para no cambiarla)' : 'Clave de misión'}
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

        <div className="fl-acciones">
          <button type="button" className="fl-accion verde" onClick={generar}>
            Generar clave
          </button>
          <button type="button" className="fl-accion" aria-pressed={verClave} onClick={() => setVerClave((valor) => !valor)}>
            {verClave ? 'Ocultar' : 'Mostrar'}
          </button>
          <button
            type="button"
            className="fl-accion"
            disabled={!missionDraft.mission_pass}
            onClick={() => {
              const texto = missionDraft.mission_pass || ''
              void navigator.clipboard
                ?.writeText(texto)
                .then(() => setCopiada(true))
                .catch(() => setCopiada(false))
            }}
          >
            {copiada ? 'Copiada' : 'Copiar'}
          </button>
        </div>
        {missionDraft.mission_pass && missionDraft.mission_pass.trim().length < 10 ? (
          <p data-tono="error" role="alert">
            La clave tiene que tener al menos 10 caracteres: con menos, el servidor no la guarda.
          </p>
        ) : missionDraft.mission_pass ? (
          <p data-tono="aviso" role="note">
            Anótala ahora y guarda los ajustes: una vez guardada no se puede volver a ver.
          </p>
        ) : null}
        <p className="fl-nota">
          Mínimo 10 caracteres. Se guarda cifrada. Al cambiarla, las sesiones abiertas caducan y hay que volver a teclearla.
        </p>
        {/* 03/12: el botón de quitar la clave es ahora la salida de emergencia, con cobertura mínima (ver AccionesDeMision). */}
        {/* Siempre: tras quitarla se queda el «Confirmado…» a la vista. */}
        <AccionesDeMision puerta={puerta} mostrar="clave" />
      </Fila>

      <Fila titulo="Invitar jugadores" nota="Enlace y QR para entrar" seccion="invitar">
        <InvitarJugadores borrador={missionDraft.mission_pass || ''} onGenerarClave={generar} />
      </Fila>

      <PinesDeJugador />

      <Fila titulo="Pantalla de acceso" nota="Lo que se lee al entrar" seccion="acceso">
        <div className="fl-campos">
          <label>
            Título de bienvenida
            <input
              value={missionDraft.login_title || ''}
              placeholder="Vacío: el nombre de la misión"
              onChange={(event) => onUpdateMissionDraft('login_title', event.target.value)}
            />
          </label>

          <label>
            Subtítulo
            <input
              value={missionDraft.login_subtitle || ''}
              placeholder="Vacío: el título de la historia"
              onChange={(event) => onUpdateMissionDraft('login_subtitle', event.target.value)}
            />
          </label>

          <label className="fl-ancho">
            Instrucciones o mensaje
            <textarea
              rows={3}
              value={missionDraft.login_instructions || ''}
              onChange={(event) => onUpdateMissionDraft('login_instructions', event.target.value)}
              placeholder="Vacío: el texto de la historia"
            />
          </label>
        </div>
      </Fila>

      <ContrasenaDelPanel />

      <Grupo>Fotos y datos</Grupo>

      <Fila
        titulo="Fotos de las pruebas"
        valor={Number(missionDraft.field_proof_retention_days ?? '30') === 0 ? 'No se borran' : `${missionDraft.field_proof_retention_days ?? '30'} días`}
        seccion="fotos"
      >
        <label className="fl-casilla">
          Se borran solas a los
          <input
            type="number"
            min={0}
            max={365}
            className="fl-numero"
            value={missionDraft.field_proof_retention_days ?? '30'}
            onChange={(event) => onUpdateMissionDraft('field_proof_retention_days', event.target.value)}
          />
          días
        </label>
        <p>
          Con ellas se borra dónde se hicieron y su nota (0 = no se borran). Con menores, 7 días. La posición en vivo de quien
          termina la ruta se borra al terminar.{' '}
          {missionDraft.position_expiry_active
            ? 'Los rastros GPS del Registro de partida caducan en el servidor con este mismo plazo (activo).'
            : 'Los rastros GPS del Registro de partida solo caducan si el servidor lo activa por entorno (ahora está apagado).'}{' '}
          Se activa en el servidor, no desde este panel.
        </p>
        <FotosDeLasPruebas />
      </Fila>

      <div className="fl-pie">
        {settingsSaveState === 'error' && settingsSaveError ? (
          <p data-tono="error" role="alert">
            {t('admin.settingsPanel.saveFailed')}. {settingsSaveError}
          </p>
        ) : null}
        <button
          type="button"
          className="fl-guardar"
          onClick={onSaveSettings}
          disabled={settingsSaveState === 'saving' || Boolean(congelada)}
          title={congelada ? MOTIVO_CONGELADA : 'La ruta y los nodos se guardan aparte, con su propio «Guardar».'}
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
  const c = estado?.construccion
  const avance = `${c?.fase || 'Preparando'}${c?.total ? ` · ${Math.round(((c.hechas || 0) / c.total) * 100)} %` : ''}…`

  return (
    <Fila
      titulo="Red de caminos"
      valor={ocupado || enCurso ? avance : estado === null ? 'Comprobando…' : estado.hay ? 'Preparada' : 'Sin preparar'}
      tono={estado && !estado.hay && !enCurso ? 'aviso' : undefined}
      seccion="red"
    >
      <p>
        Si un jugador se sale del trazado, la guía le lleva de vuelta por caminos reales, también sin cobertura. Se prepara una
        vez por ruta y tarda unos minutos.
      </p>
      <label className="fl-casilla">
        Margen alrededor de la ruta
        <input
          type="number"
          min={3}
          max={45}
          className="fl-numero"
          value={margen}
          onChange={(event) => setMargen(Number(event.target.value) || 12)}
        />
        km
      </label>
      <div className="fl-acciones">
        <button type="button" className="fl-accion verde" disabled={ocupado || enCurso} onClick={preparar}>
          {ocupado || enCurso ? avance : estado?.hay ? 'Volver a preparar' : 'Preparar red de caminos'}
        </button>
      </div>
      <p className="fl-nota">
        {estado?.hay
          ? `Preparada el ${fechaDelServidor(estado.built_at) || '?'} · ${estado.tramos ?? '?'} tramos · ${estado.nodos ?? '?'} cruces · ${mb ?? '?'} MB · margen ${estado.margen_km ?? '?'} km`
          : 'Sin preparar, fuera del trazado la guía irá en línea recta.'}{' '}
        El margen debe cubrir desde donde la gente llega a la ruta: 40 km suelen bastar (15-20 MB en cada móvil).
      </p>
      {aviso ? <p role="status">{aviso}</p> : null}
    </Fila>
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
  const avance = `${c?.fase || 'Preparando'}${c?.total ? ` · ${Math.round(((c.hechas || 0) / c.total) * 100)} %` : ''}…`
  const mb = estado?.relieve?.bytes ? (estado.relieve.bytes / 1048576).toFixed(1) : null
  const avisos = estado?.avisos?.length ? ` · avisos: ${estado.avisos.join('; ')}` : ''

  return (
    <Fila
      titulo="Mapa 3D de la zona"
      valor={enCurso ? avance : estado === null ? 'Comprobando…' : estado.hay ? 'Preparado' : 'Sin preparar'}
      tono={estado && !estado.hay && !enCurso ? 'aviso' : undefined}
      seccion="mapa3d"
    >
      <p>
        El relieve del IGN, los edificios del Catastro y la foto aérea que bajará cada móvil. Se prepara una vez por misión, con
        los nodos ya colocados y ANTES de que los jugadores bajen el mapa. Tarda unos minutos.
      </p>
      <div className="fl-acciones">
        <button type="button" className="fl-accion verde" disabled={enCurso} onClick={preparar}>
          {enCurso ? avance : estado?.hay ? 'Volver a preparar el mapa 3D de la zona' : 'Preparar mapa 3D de la zona'}
        </button>
      </div>
      <p className="fl-nota">
        {estado?.hay
          ? `Preparado el ${fechaDelServidor(estado.built_at) || '?'} · relieve ${estado.relieve?.teselas ?? 0} teselas (${mb ?? '?'} MB) · ${estado.edificios?.edificios ?? 0} edificios (${(estado.edificios?.municipios || []).join(', ') || '—'})${avisos}`
          : 'Sin preparar, el mapa usa el relieve de 30 m de Terrarium y no tiene casas.'}
      </p>
      {aviso ? <p role="status">{aviso}</p> : null}
    </Fila>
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

  return (
    <Fila
      titulo="PIN por jugador"
      valor={estado === null ? undefined : estado.activos ? `${estado.con_pin.length} con PIN` : 'Apagado'}
      tono={estado?.activos && estado.sin_pin.length ? 'aviso' : undefined}
      seccion="pin"
    >
      <p>
        {estado?.activos
          ? `Activo: ${estado.con_pin.length} jugadores con PIN. Sin el suyo no se entra.`
          : 'Apagado: se entra tocando el nombre. Con PIN, cada uno necesita el suyo (se entra una vez con red y luego se juega sin cobertura).'}
      </p>
      {estado?.activos && estado.sin_pin.length ? (
        <p role="alert" data-tono="aviso">
          Sin PIN (no pueden entrar): {estado.sin_pin.join(', ')}. Pulsa «Generar PIN para los que faltan».
        </p>
      ) : null}
      <div className="fl-acciones">
        <button type="button" className="fl-accion verde" disabled={ocupado} onClick={() => void accion({ accion: 'generar' })}>
          Generar PIN para los que faltan
        </button>
        {estado?.activos ? (
          <>
            <button
              type="button"
              className="fl-accion"
              disabled={ocupado}
              onClick={() =>
                void accion({ accion: 'generar', todos: true }, 'Cambiar el PIN de TODOS cierra sus sesiones. ¿Seguro?')
              }
            >
              Rehacer todos
            </button>
            <button
              type="button"
              className="fl-accion peligro"
              disabled={ocupado}
              onClick={() => void accion({ accion: 'quitar' }, 'Quitar los PIN: se volverá a entrar sólo con el nombre. ¿Seguro?')}
            >
              Quitar PINs
            </button>
          </>
        ) : null}
      </div>
      {estado?.activos ? (
        <div className="fl-acciones">
          {/* 4/12: móvil perdido o PIN olvidado: uno nuevo sólo para ese jugador (los demás siguen dentro). */}
          <select
            className="fl-corto"
            aria-label="Jugador para un PIN nuevo"
            value={pinDeUno}
            onChange={(ev) => setPinDeUno(ev.target.value)}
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
            className="fl-accion"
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
        </div>
      ) : null}
      {Object.keys(nuevos).length ? (
        <div role="note">
          <p data-tono="aviso">Anótalos ahora: no se pueden volver a ver.</p>
          {Object.entries(nuevos).map(([jugador, pin]) => (
            <Fila key={jugador} titulo={jugador} valor={<b className="fl-codigo">{pin}</b>} />
          ))}
        </div>
      ) : null}
      {aviso ? <p role="status">{aviso}</p> : null}
    </Fila>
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
      <>
        <div className="fl-acciones">
          <button type="button" className="fl-accion verde" onClick={() => void cargar()}>
            Ver las fotos guardadas
          </button>
        </div>
        {aviso ? <p role="status">{aviso}</p> : null}
      </>
    )

  return (
    <>
      <p className="fl-nota">{textoFotosGuardadas(pruebas.length)}</p>
      <div className="fl-fotos">
        {pruebas.map((p) => (
          <figure key={p.id}>
            {p.thumbnail_url ? <img src={p.thumbnail_url} alt="" loading="lazy" decoding="async" /> : null}
            <figcaption>
              {p.display_name} · {p.stage_title}
              {p.created_at ? ` · ${new Date(p.created_at * 1000).toLocaleDateString()}` : ''}
            </figcaption>
            <button type="button" className="fl-accion peligro" disabled={borrando !== null} onClick={() => void borrar(p)}>
              {borrando === p.id ? 'Borrando…' : 'Borrar'}
            </button>
          </figure>
        ))}
      </div>
      {aviso ? <p role="status">{aviso}</p> : null}
    </>
  )
}
