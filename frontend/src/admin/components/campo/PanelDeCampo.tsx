import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
// 28/12: si una pieza no se puede bajar (sin red), falla ella y no el panel entero.
import { lazySeguro as lazy } from '../../../shared/lazySeguro'
import { textoPorSubir } from '../../lib/porSubir'
import {
  fetchAntiCheatFlags,
  type AdminPerfilEnVivo,
  type AdminProfileAction,
  type AdminReactOverviewProfile,
  type AdminReactOverviewStage,
  type AntiCheatPlayerFlags,
  type AntiCheatSuspicion,
} from '../../lib/adminApi'
import { describeAdminError } from '../../lib/adminErrors'
import {
  colaNoSePuedeGuardar,
  descartarOperacion,
  estaRetenida,
  reanudarCola,
  useOperacionesPendientes,
} from '../../lib/accionesDeJugador'
import {
  agruparAvisos,
  avisosDeCampo,
  contarGrupos,
  filtrarGrupos,
  dosLetras,
  haceCuanto,
  jugadorDeCampo,
  tintaClara,
  type Grupo,
  type GrupoDeAvisos,
  type JugadorDeCampo,
} from '../../lib/campo'
import {
  antiguedadDeLaSenalS,
  datosViejosS,
  minutosEnElNodo,
  progresoMasFiable,
  refrescarEstadoEnVivo,
  textoDatosDeHace,
  textoDeAntiguedad,
  useEstadoEnVivo,
} from '../../lib/estadoEnVivo'
import { textoDeNodo } from '../../lib/estadoDeJugador'
import { usePocosDatos } from '../../lib/pocosDatos'
import { useCongelada } from '../../lib/congelacion'
import { fotoDePerfil } from '../../lib/fotoDePerfil'
import { fotoVigente, useFotosCambiadas } from '../../lib/fotosDeJugadores'
import { getStablePlayerColor } from '../../../shared/playerIdentity'
import AjusteDeTiempo from '../AjusteDeTiempo'
import Deshacer from '../Deshacer'
import FichaDeCampo, { type ExtraDeAccion, type ExtraDeAjuste } from '../FichaDeCampo'
import AvisosDeCampo from './AvisosDeCampo'
import type { PinDeCampo } from './MapaDeCampo'
import MasDeCampo, { type PanelDelEditor } from './MasDeCampo'
import '../../styles/admin-r8-ficha.css'
import '../../styles/admin-campo.css'

// 03/12: el mapa (Leaflet, ~150 KB) llega detrás de la lista de jugadores, que es lo que se usa al entrar. Lo baja ya la
// página del panel con prioridad baja (vite.config.ts, paginaDelPanel), así que con cobertura suele estar al llegar aquí;
// «¿Listo para salir?» se pide con el navegador libre: abierto el panel, los dos funcionan sin red.
const importarMapa = () => import('./MapaDeCampo')
const importarListos = () => import('../ListosParaSalirPanel')
const MapaDeCampo = lazy(importarMapa)
const ListosParaSalirPanel = lazy(importarListos)

type Props = {
  profiles: AdminReactOverviewProfile[]
  stages: AdminReactOverviewStage[]
  profileProgress: Record<string, { level: number | null; finished: boolean }>
  profileActionState: Record<string, string>
  profileActionError: Record<string, string>
  localNotice: string | null
  onProfileAction: (profileId: string, action: AdminProfileAction, extra?: ExtraDeAccion) => void
  onAjustarTiempo: (profileId: string, segundos: number, motivo: string, extra?: ExtraDeAjuste) => void
  onRevisarAviso: (profileId: string, aviso: AntiCheatSuspicion, como: 'revisado' | 'penalizado') => void
  missionDraft: Record<string, string>
  ajustesSinGuardar: boolean
  settingsSaveState: 'idle' | 'saving' | 'saved' | 'error'
  settingsSaveError: string | null
  onUpdateMissionDraft: (key: string, value: string) => void
  onSaveSettings: () => void
  onAbrirEditor: (panel: PanelDelEditor, seccion?: string) => void
  /** 7/12: pestaña con la que se abre (al volver de un panel del editor se vuelve a «Más»). */
  pestanaInicial?: 'mapa' | 'mas'
  /** «＋ Añadir nodo» desde «Más»: crea el nodo y abre el editor. */
  onAnadirNodo?: () => void
  onLogout: () => void
}

type Pestana = 'mapa' | 'avisos' | 'mas' | 'listos'
/** 27/11 (móvil): plegada (cabecera y acciones, el mapa entero a la vista; así abre), a media altura o entera. */
type AlturaDeFicha = 'tira' | 'media' | 'alta'

const TITULO_DE_GRUPO: Record<Grupo, string> = { ruta: 'En ruta', atencion: 'Necesitan atención', fin: 'Terminaron' }

/** Igual que en la lista de Jugadores: lo «en curso» bloquea los botones; lo que espera cobertura, no. */
function enCurso(raw: string) {
  return Boolean(raw) && raw !== 'error' && !raw.startsWith('saved') && !raw.startsWith('pendiente')
}

const CLAVE_DOS_COLUMNAS = 'saga:admin:dos-columnas'
const MEDIA_ANCHA = '(min-width: 1280px)'

/**
 * Pantalla ancha (≥ 1280 px, 24/11 panel 2): con una ficha abierta se ven a la vez la lista y la ficha, en dos columnas
 * junto al mapa. Se apaga en «Más» (queda en este navegador) por si estorba: entonces es como antes, una columna.
 */
function useDosColumnas(): { ancha: boolean; activa: boolean; fijar: (v: boolean) => void } {
  const consulta = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(MEDIA_ANCHA).matches
  const [ancha, setAncha] = useState(consulta)
  const [apagada, setApagada] = useState(() => {
    try {
      return globalThis.localStorage?.getItem(CLAVE_DOS_COLUMNAS) === '0'
    } catch {
      return false
    }
  })
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const mq = window.matchMedia(MEDIA_ANCHA)
    const alCambiar = () => setAncha(mq.matches)
    mq.addEventListener?.('change', alCambiar)
    return () => mq.removeEventListener?.('change', alCambiar)
  }, [])
  const fijar = (v: boolean) => {
    setApagada(!v)
    try {
      globalThis.localStorage?.setItem(CLAVE_DOS_COLUMNAS, v ? '1' : '0')
    } catch {
      // modo privado: vale para esta pestaña
    }
  }
  return { ancha, activa: ancha && !apagada, fijar }
}

/** Reloj de pocos segundos para «hace 6 s» (sin pedir nada). */
function useAhora(cadaMs: number): number {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    const r = setInterval(() => setAhora(Date.now()), cadaMs)
    return () => clearInterval(r)
  }, [cadaMs])
  return ahora
}

const ICONO = {
  mapa: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" />
      <path d="M9 4v14M15 6v14" />
    </svg>
  ),
  avisos: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3l9 16H3z" />
      <path d="M12 10v4M12 17v.5" />
    </svg>
  ),
  mas: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  ),
}

/**
 * El panel de campo (24/11, dirección B elegida por el organizador): el mapa ES la pantalla. Arriba, tres cifras que
 * filtran (en ruta, atención, terminó); abajo, una hoja con quien necesita atención y el botón «+1 min» a mano; tocar a
 * alguien (en el mapa o en la lista) abre su ficha en esa misma hoja. «Avisos» y «Más» completan lo del día de partida;
 * todo lo demás del panel sigue en el editor, a un toque desde «Más».
 *
 * Los colores salen del tema de la misión: oscuro con Pizarra y Solpor, papel claro con Día (bordes de tinta para el sol).
 * Los datos: el sondeo compartido (`estadoEnVivo.ts`) y, sólo al mirar avisos, la lista del antitrampa.
 */
export default function PanelDeCampo(props: Props) {
  const { profiles, stages, profileProgress, profileActionState, profileActionError, localNotice } = props
  const [pestana, setPestana] = useState<Pestana>(props.pestanaInicial ?? 'mapa')
  const [elegido, setElegido] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<Grupo | null>(null)
  // 8/12 (Cobertura A): además del grupo, «Sin señal» y «Por subir» filtran por cómo está de cobertura cada móvil.
  const [cobertura, setCobertura] = useState<'sin_senal' | 'por_subir' | null>(null)
  const [hojaAlta, setHojaAlta] = useState(false)
  const [alturaFicha, setAlturaFicha] = useState<AlturaDeFicha>('tira')
  const [avisosDe, setAvisosDe] = useState<{ id: string; nombre: string } | null>(null)
  const enVivo = useEstadoEnVivo()
  const [pocos, fijarPocos] = usePocosDatos()
  const congelada = useCongelada()
  useFotosCambiadas() // repinta los discos cuando se cambia una foto desde una ficha
  const pendientes = useOperacionesPendientes()
  const ahora = useAhora(5000)
  const columnas = useDosColumnas()
  useEffect(() => {
    // Un fallo (sin red) no rompe nada: se vuelve a pedir al abrirlo.
    const t = setTimeout(() => void importarListos().catch(() => undefined), 3000)
    return () => clearTimeout(t)
  }, [])
  // La nota de lo que acaba de pasar («Garza pasa al nodo 5…») se va sola a los 6 s: no tapa el mapa.
  const [nota, setNota] = useState<string | null>(localNotice)
  useEffect(() => {
    setNota(localNotice)
    if (!localNotice) return undefined
    const t = setTimeout(() => setNota(null), 6000)
    return () => clearTimeout(t)
  }, [localNotice])

  // --- quién va por dónde (lo mismo que la lista de Jugadores) -----------------------------------------------------
  const enVivoPorId = useMemo(() => new Map((enVivo.perfiles || []).map((p) => [String(p.user), p])), [enVivo.perfiles])
  const accionHastaRef = useRef<Record<string, number>>({})
  useEffect(() => {
    let acabo = false
    for (const [id, raw] of Object.entries(profileActionState)) {
      if (enCurso(raw)) accionHastaRef.current[id] = Infinity
      else if (accionHastaRef.current[id] === Infinity) {
        accionHastaRef.current[id] = Date.now()
        acabo = true
      }
    }
    if (acabo) refrescarEstadoEnVivo()
  }, [profileActionState])

  const progresoDe = useCallback(
    (id: string) =>
      enCurso(profileActionState[id] || '')
        ? profileProgress[id]
        : progresoMasFiable(enVivoPorId.get(id), enVivo.pedidoMs, accionHastaRef.current[id], profileProgress[id]),
    [profileActionState, profileProgress, enVivoPorId, enVivo.pedidoMs]
  )

  const vivoDe = useCallback(
    (perfil: AdminReactOverviewProfile): AdminPerfilEnVivo | undefined => {
      const sondeo = enVivoPorId.get(String(perfil.id))
      if (sondeo) return sondeo
      if (!perfil.presence) return undefined
      return { user: String(perfil.id), presence: perfil.presence, last_seen: Number(perfil.last_seen) || null, gps_status: perfil.gps_status }
    },
    [enVivoPorId]
  )

  const jugadores: JugadorDeCampo[] = useMemo(
    () =>
      profiles
        .filter((p) => String(p.id || '').trim())
        .map((p) => {
          const id = String(p.id)
          const progreso = progresoDe(id)
          const nombre = p.display_name || id
          return jugadorDeCampo({
            id,
            nombre,
            iniciales: dosLetras(nombre, p.avatar_initials),
            color: p.color || getStablePlayerColor(id || nombre),
            nivel: progreso?.level ?? Number(p.level ?? 0),
            terminado: Boolean(progreso?.finished ?? p.finished),
            vivo: vivoDe(p),
            serverTs: enVivo.serverTs,
          })
        }),
    [profiles, progresoDe, vivoDe, enVivo.serverTs]
  )
  const porId = useMemo(() => new Map(jugadores.map((j) => [j.id, j])), [jugadores])
  const cuenta = contarGrupos(jugadores)
  const viejosS = datosViejosS(enVivo, ahora)

  // --- avisos del antitrampa: sólo al mirarlos (o al abrir una ficha), y otra vez si cambia la cifra del sondeo ------
  const [flags, setFlags] = useState<AntiCheatPlayerFlags[] | null>(null)
  const [cargandoAvisos, setCargandoAvisos] = useState(false)
  const [errorAvisos, setErrorAvisos] = useState<string | null>(null)
  const [revisadosAqui, setRevisadosAqui] = useState<Set<string>>(() => new Set())
  const cifraPedida = useRef<number | null | undefined>(undefined)
  // La huella de la lista que ya tenemos: si no cambió, el servidor contesta «sin cambios» en unas decenas de bytes.
  const huellaAvisos = useRef<string | undefined>(undefined)
  const necesitaAvisos = pestana === 'avisos' || elegido !== null
  const cargarAvisos = useCallback(async () => {
    setCargandoAvisos(true)
    try {
      const r = await fetchAntiCheatFlags(undefined, huellaAvisos.current)
      if (r.status === 'sin_cambios') {
        setErrorAvisos(null)
        return
      }
      if (r.status !== 'ok') throw new Error(r.detail || 'el servidor no los dio')
      huellaAvisos.current = r.etag
      setFlags(r.players || [])
      setErrorAvisos(null)
    } catch (e) {
      setErrorAvisos(describeAdminError(e, 'cargar'))
    } finally {
      setCargandoAvisos(false)
    }
  }, [])
  useEffect(() => {
    if (!necesitaAvisos) return
    if (flags !== null && cifraPedida.current === enVivo.avisos) return
    cifraPedida.current = enVivo.avisos
    void cargarAvisos()
  }, [necesitaAvisos, enVivo.avisos, flags, cargarAvisos])
  const avisos = useMemo(() => (flags ? avisosDeCampo(flags, revisadosAqui) : null), [flags, revisadosAqui])
  // La cifra del botón: la del sondeo (todos los móviles la ven igual), menos lo marcado aquí que aún no ha vuelto.
  // Las dos cuentan TARJETAS (una por jugador y motivo), no anotaciones sueltas: el botón y la lista dicen lo mismo.
  const sinRevisar =
    typeof enVivo.avisos === 'number' ? enVivo.avisos : avisos ? filtrarGrupos(agruparAvisos(avisos), 'revisar').length : 0

  function revisar(g: GrupoDeAvisos, como: 'revisado' | 'penalizado') {
    const pendientes = g.avisos.filter((a) => !a.revisado)
    setRevisadosAqui((s) => {
      const n = new Set(s)
      pendientes.forEach((a) => n.add(a.clave))
      return n
    })
    pendientes.forEach((a) => props.onRevisarAviso(a.profileId, a.s, como))
  }

  // --- piezas ----------------------------------------------------------------------------------------------------
  const disco = (id: string, lado?: 'chico' | 'grande') => {
    const j = porId.get(id)
    const color = j?.color || getStablePlayerColor(id)
    // 7/12: la misma foto que ve el jugador en el login (su ficha `avatar_url`); sin foto o con pocos datos, las iniciales.
    const foto = pocos ? '' : fotoDePerfil(fotoVigente(id, profiles.find((p) => String(p.id) === id)?.avatar_url))
    return (
      <span
        className={`campo-disco${lado ? ` ${lado}` : ''} ${tintaClara(color) ? 'tinta-clara' : 'tinta-oscura'}`}
        style={{ '--pin': color } as React.CSSProperties}
        aria-hidden="true"
      >
        {foto ? <img src={foto} alt="" loading="lazy" decoding="async" /> : j?.iniciales || id.slice(0, 2).toUpperCase()}
      </span>
    )
  }

  const estadoDeLaRed = (
    <span className={`campo-red${viejosS !== null ? ' viejo' : enVivo.fallos > 0 ? ' fallo' : ''}`} role="status">
      <i aria-hidden="true" />
      {viejosS !== null
        ? textoDatosDeHace(viejosS)
        : enVivo.pedidoMs
          ? haceCuanto((ahora - enVivo.pedidoMs) / 1000)
          : 'conectando…'}
      {pocos ? ' · pocos datos' : ''}
    </span>
  )

  // 06/12: con avances sin subir en su móvil (tras una caída) se dice detrás de lo demás, como aviso.
  function lineaDeEstado(j: JugadorDeCampo): { texto: string; tono: '' | 'aviso' | 'error' } {
    const base = lineaBase(j)
    const pendientes = textoPorSubir(j.vivo?.por_subir)
    if (!pendientes) return base
    return { texto: `${base.texto} · ${pendientes}`, tono: base.tono || 'aviso' }
  }

  function lineaBase(j: JugadorDeCampo): { texto: string; tono: '' | 'aviso' | 'error' } {
    const nodo = `Nodo ${j.nivel + 1}`
    const edad = textoDeAntiguedad(antiguedadDeLaSenalS(j.vivo?.pos_at ?? j.vivo?.last_seen ?? null, enVivo.serverTs))
    if (j.atencion === 'terminado') return { texto: 'Terminó la ruta', tono: '' }
    if (j.atencion === 'sin_conexion') return { texto: `Sin señal${edad ? ` · ${edad}` : ''}`, tono: 'error' }
    if (j.atencion === 'atascado') return { texto: `${minutosEnElNodo(j.vivo, enVivo.serverTs)} min en el nodo ${j.nivel + 1}`, tono: 'aviso' }
    if (j.atencion === 'senal_floja') return { texto: `${nodo} · señal de ${edad || 'hace rato'}`, tono: 'aviso' }
    return { texto: `${nodo} · ${viejosS !== null ? 'sin datos nuevos' : edad === 'ahora' || !edad ? 'en vivo' : edad}`, tono: '' }
  }

  // La lista de abajo: la del filtro elegido; sin filtro, todos por grupos y primero quien necesita atención (con la hoja
  // baja se ven los tres primeros; subiéndola, el resto).
  const pasaCobertura = (j: JugadorDeCampo) =>
    !cobertura || (cobertura === 'sin_senal' ? j.atencion === 'sin_conexion' : Boolean(textoPorSubir(j.vivo?.por_subir)))
  const nSinSenal = jugadores.filter((j) => j.atencion === 'sin_conexion').length
  const nPorSubir = jugadores.filter((j) => Boolean(textoPorSubir(j.vivo?.por_subir))).length
  const secciones: Grupo[] = filtro
    ? [filtro]
    : (['atencion', 'ruta', 'fin'] as Grupo[]).filter((g) => jugadores.some((j) => j.grupo === g && pasaCobertura(j)))
  const grupoDeLaLista: Grupo = secciones[0] ?? 'ruta'

  const pines: PinDeCampo[] = jugadores
    .filter((j) => (!filtro || j.grupo === filtro || j.id === elegido) && pasaCobertura(j) && typeof j.vivo?.lat === 'number' && typeof j.vivo?.lon === 'number')
    .map((j) => ({
      id: j.id,
      lat: j.vivo!.lat as number,
      lon: j.vivo!.lon as number,
      nivel: j.nivel,
      terminado: j.terminado,
      atencion: j.atencion,
      iniciales: j.iniciales,
      nombre: j.nombre,
      color: j.color,
      minutos: j.atencion === 'atascado' ? minutosEnElNodo(j.vivo, enVivo.serverTs) : null,
    }))

  const sinEnviar = pendientes.filter((o) => o.enCola && !estaRetenida(o))
  const nombreDe = (id: string) => porId.get(id)?.nombre || id

  function abrirFicha(id: string) {
    setElegido(id)
    setPestana('mapa')
    setHojaAlta(false)
    setAlturaFicha('tira')
  }

  // Escape: cierra la ficha (o vuelve al mapa desde Avisos/Más). Dentro de una hoja de confirmación manda ella.
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return
      if (elegido) setElegido(null)
      else if (pestana !== 'mapa') setPestana('mapa')
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [elegido, pestana])

  const fichaJugador = elegido ? porId.get(elegido) : null
  const fichaPerfil = elegido ? profiles.find((p) => String(p.id) === elegido) : undefined
  const raw = elegido ? profileActionState[elegido] || '' : ''
  const avisosDelElegido =
    elegido && avisos ? filtrarGrupos(agruparAvisos(avisos.filter((a) => a.profileId === elegido), stages), 'revisar') : []

  return (
    <main className="campo" aria-label="Panel de campo">
      <Suspense fallback={<div className="campo-mapa" aria-label="Mapa de la partida" aria-busy="true" />}>
        <MapaDeCampo
          stages={stages}
          pines={pines}
          elegido={elegido}
          pocos={pocos}
          onElegir={abrirFicha}
          recentrar={pestana === 'mapa' && fichaJugador ? alturaFicha : ''}
        />
      </Suspense>

      <header className="campo-arriba">
        <div className="campo-arriba-linea">
          <strong>En directo</strong>
          {estadoDeLaRed}
          <button type="button" className="campo-editor" onClick={() => props.onAbrirEditor('none')}>
            Editor
          </button>
        </div>
        <div className="campo-franja">
        <div className="campo-contadores" role="group" aria-label="Filtrar jugadores">
          {(['ruta', 'atencion', 'fin'] as Grupo[]).map((g) => (
            <button
              key={g}
              type="button"
              className={`campo-contador${g === 'atencion' && cuenta.atencion > 0 ? ' alerta' : ''}`}
              aria-pressed={filtro === g}
              onClick={() => {
                setFiltro(filtro === g ? null : g)
                setElegido(null)
                setPestana('mapa')
              }}
            >
              <strong className="campo-num">{cuenta[g]}</strong>
              <small>{g === 'ruta' ? 'en ruta' : g === 'atencion' ? 'atención' : 'terminó'}</small>
            </button>
          ))}
        </div>
        <div className="campo-contadores" role="group" aria-label="Filtrar por cobertura">
          {(
            [
              ['sin_senal', 'sin señal', nSinSenal],
              ['por_subir', 'por subir', nPorSubir],
            ] as const
          ).map(([clave, texto, n]) => (
            <button
              key={clave}
              type="button"
              className={`campo-contador${clave === 'sin_senal' && n > 0 ? ' alerta' : ''}`}
              aria-pressed={cobertura === clave}
              onClick={() => {
                setCobertura(cobertura === clave ? null : clave)
                setElegido(null)
                setPestana('mapa')
              }}
            >
              <strong className="campo-num">{n}</strong>
              <small>{texto}</small>
            </button>
          ))}
        </div>
        </div>
      </header>

      <div
        className={`campo-lateral${columnas.activa && pestana === 'mapa' && fichaJugador ? ' doble' : ''}${
          sinEnviar.length > 0 ? ' con-pendientes' : ''
        }`}
      >
        {pestana === 'mapa' && fichaJugador ? (
          <section
            className={`campo-hoja campo-ficha alta ficha-${alturaFicha}`}
            aria-label={`Ficha de ${fichaJugador.nombre}`}
            data-altura={alturaFicha}
          >
            {/* 27/11 (móvil): el asa sube la ficha (plegada → media → entera) y desde entera la vuelve a plegar. */}
            <button
              type="button"
              className="campo-asa campo-ficha-asa"
              aria-expanded={alturaFicha === 'alta'}
              aria-label={alturaFicha === 'alta' ? 'Plegar la ficha' : 'Subir la ficha'}
              onClick={() => setAlturaFicha(alturaFicha === 'tira' ? 'media' : alturaFicha === 'media' ? 'alta' : 'tira')}
            >
              <i aria-hidden="true" />
            </button>
            <header className="campo-ficha-cabeza">
              {disco(fichaJugador.id, 'grande')}
              <div>
                <h2>{fichaJugador.nombre}</h2>
                <p className="campo-num">
                  {textoDeNodo(fichaJugador.nivel, stages.length, null, fichaJugador.terminado)}
                  {!fichaJugador.terminado && minutosEnElNodo(fichaJugador.vivo, enVivo.serverTs) !== null
                    ? ` · lleva ${minutosEnElNodo(fichaJugador.vivo, enVivo.serverTs)} min`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                className="campo-boton campo-ver-mapa"
                data-campo-ver-mapa
                aria-pressed={alturaFicha === 'tira'}
                onClick={() => setAlturaFicha(alturaFicha === 'tira' ? 'media' : 'tira')}
              >
                {alturaFicha === 'tira' ? 'Ficha' : 'Mapa'}
              </button>
              <button type="button" className="campo-boton" onClick={() => setElegido(null)}>
                {columnas.activa ? 'Cerrar' : 'Lista'}
              </button>
            </header>
            <div className="campo-hoja-cuerpo">
              <FichaDeCampo
                foto={String(fichaPerfil?.avatar_url || '')}
                fotoBloqueada={Boolean(congelada)}
                profileId={fichaJugador.id}
                nombre={fichaJugador.nombre}
                nivel={fichaJugador.nivel}
                total={stages.length}
                terminado={fichaJugador.terminado}
                stages={stages}
                vivo={fichaJugador.vivo}
                serverTs={enVivo.serverTs}
                datosViejosS={viejosS}
                tiempoTotalMs={fichaPerfil?.tiempo?.total_time_ms ?? fichaJugador.vivo?.total_time_ms ?? null}
                inventario={fichaPerfil?.inventory_snapshot?.items || []}
                ocupado={enCurso(raw)}
                aviso={
                  profileActionError[fichaJugador.id]
                    ? { tipo: 'error', texto: profileActionError[fichaJugador.id] }
                    : raw.startsWith('pendiente')
                      ? { tipo: 'espera', texto: 'Sin enviar: se enviará solo cuando haya cobertura.' }
                      : raw.startsWith('saved')
                        ? { tipo: 'ok', texto: 'Guardado. Su móvil lo aplicará en su próxima conexión.' }
                        : null
                }
                pendientes={pendientes}
                onAccion={(accion, extra) => props.onProfileAction(fichaJugador.id, accion as AdminProfileAction, extra)}
                onAjustar={(segundos, motivo, extra) => props.onAjustarTiempo(fichaJugador.id, segundos, motivo, extra)}
                trasAcciones={
                  avisosDelElegido.length > 0 ? (
                    <button
                      type="button"
                      className="campo-enlace-fila alerta"
                      onClick={() => {
                        setAvisosDe({ id: fichaJugador.id, nombre: fichaJugador.nombre })
                        setPestana('avisos')
                      }}
                    >
                      <span>
                        <strong>
                          {avisosDelElegido.length === 1 ? '1 aviso del antitrampa' : `${avisosDelElegido.length} avisos del antitrampa`}
                        </strong>
                        <small>Ver y decidir: revisado o penalizar</small>
                      </span>
                      <span className="campo-flecha" aria-hidden="true">›</span>
                    </button>
                  ) : null
                }
                ajusteLibre={
                  <AjusteDeTiempo
                    nombre={fichaJugador.nombre}
                    tiempo={fichaPerfil?.tiempo}
                    ocupado={enCurso(raw)}
                    onAjustar={(segundos, motivo) => props.onAjustarTiempo(fichaJugador.id, segundos, motivo)}
                  />
                }
              />
            </div>
          </section>
        ) : null}

        {pestana === 'mapa' && (!fichaJugador || columnas.activa) ? (
          <section className={`campo-hoja${hojaAlta ? ' alta' : ''}`} aria-label={TITULO_DE_GRUPO[grupoDeLaLista]}>
            <button
              type="button"
              className="campo-asa"
              aria-expanded={hojaAlta}
              aria-label={hojaAlta ? 'Bajar la lista' : 'Subir la lista'}
              onClick={() => setHojaAlta(!hojaAlta)}
            >
              <i aria-hidden="true" />
            </button>
            <header className="campo-hoja-titulo">
              <h2>{TITULO_DE_GRUPO[grupoDeLaLista]}</h2>
              <span className="campo-num">
                {cuenta[grupoDeLaLista]} de {jugadores.length}
              </span>
            </header>
            <Deshacer pendientes={pendientes} nombreDe={nombreDe} />
            <div className="campo-hoja-cuerpo">
              {!jugadores.some((j) => j.grupo === grupoDeLaLista && pasaCobertura(j)) ? (
                <p className="campo-vacio">
                  {cobertura ? 'Nadie en este grupo ahora mismo.' : grupoDeLaLista === 'fin' ? 'Nadie ha terminado todavía.' : 'Nadie en este grupo ahora mismo.'}
                </p>
              ) : (
                secciones.map((g, i) => (
                <div key={g}>
                {i > 0 ? (
                  <h3 className="campo-subtitulo">
                    {TITULO_DE_GRUPO[g]} <span className="campo-num">{cuenta[g]}</span>
                  </h3>
                ) : null}
                <ul className="campo-filas">
                  {jugadores.filter((j) => j.grupo === g && pasaCobertura(j)).map((j) => {
                    const linea = lineaDeEstado(j)
                    return (
                      <li key={j.id} className={`campo-fila${j.id === elegido ? ' elegida' : ''}`}>
                        <button
                          type="button"
                          className="campo-fila-principal"
                          onClick={() => abrirFicha(j.id)}
                          aria-label={`Abrir la ficha de ${j.nombre}`}
                          aria-current={j.id === elegido ? 'true' : undefined}
                        >
                          {disco(j.id)}
                          <span className="campo-fila-texto">
                            <strong>{j.nombre}</strong>
                            <small className={`campo-num ${linea.tono}`}>{linea.texto}</small>
                          </span>
                        </button>
                        {!j.terminado ? (
                          <button
                            type="button"
                            className="campo-boton"
                            disabled={enCurso(profileActionState[j.id] || '')}
                            aria-label={`Sumar 1 minuto a ${j.nombre}`}
                            onClick={() => props.onAjustarTiempo(j.id, 60, '', { confirmado: true, retenerMs: 6000 })}
                          >
                            +1 min
                          </button>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
                </div>
                ))
              )}
            </div>
          </section>
        ) : null}

        {pestana === 'avisos' ? (
          <AvisosDeCampo
            avisos={avisos}
            cargando={cargandoAvisos}
            error={errorAvisos}
            stages={stages}
            soloDe={avisosDe}
            estado={estadoDeLaRed}
            disco={(id) => disco(id, 'chico')}
            onFicha={abrirFicha}
            onRevisado={(a) => revisar(a, 'revisado')}
            onPenalizar={(g, segundos) => {
              props.onAjustarTiempo(g.profileId, segundos, `Aviso del antitrampa: ${g.reason}`, { confirmado: true })
              revisar(g, 'penalizado')
            }}
            onQuitarFiltro={() => setAvisosDe(null)}
            onRecargar={() => void cargarAvisos()}
          />
        ) : null}

        {pestana === 'listos' ? (
          <section className="campo-panel campo-mas" aria-label="¿Listo para salir?">
            <header className="campo-panel-cabeza">
              <div className="campo-panel-titulo">
                <button type="button" className="campo-volver" onClick={() => setPestana('mas')}>
                  ‹ Más
                </button>
                <h2>¿Listo para salir?</h2>
              </div>
            </header>
            <div className="campo-panel-cuerpo campo-listos">
              <Suspense fallback={<p role="status">Cargando…</p>}>
                <ListosParaSalirPanel />
              </Suspense>
            </div>
          </section>
        ) : null}

        {pestana === 'mas' ? (
          <MasDeCampo
            pocos={pocos}
            onPocos={fijarPocos}
            exigirCerca={props.missionDraft.require_server_proximity === 'true'}
            onExigirCerca={(v) => props.onUpdateMissionDraft('require_server_proximity', v ? 'true' : 'false')}
            ajustesSinGuardar={props.ajustesSinGuardar}
            guardandoAjustes={props.settingsSaveState === 'saving'}
            errorAjustes={props.settingsSaveState === 'error' ? props.settingsSaveError : null}
            onGuardarAjustes={props.onSaveSettings}
            onAbrirEditor={props.onAbrirEditor}
            onAbrirListos={() => setPestana('listos')}
            onAnadirNodo={props.onAnadirNodo}
            onSalir={props.onLogout}
            dosColumnas={columnas.ancha ? { activa: columnas.activa, onCambio: columnas.fijar } : undefined}
          />
        ) : null}

        {sinEnviar.length > 0 ? (
          <div className="campo-pendientes" role="status" data-pendientes>
            <span>
              <strong>{sinEnviar.length === 1 ? '1 cambio sin enviar' : `${sinEnviar.length} cambios sin enviar`}</strong>
              <small>
                {sinEnviar.map((o) => `${nombreDe(o.profileId)}: ${o.etiqueta}`).join(' · ')}
                {colaNoSePuedeGuardar() ? ' · no cierres esta pestaña' : ''}
              </small>
            </span>
            <button type="button" className="campo-boton" onClick={() => reanudarCola()}>
              Reintentar
            </button>
            <button
              type="button"
              className="campo-boton"
              onClick={() => {
                if (window.confirm('¿Descartar los cambios sin enviar? No se enviarán.')) sinEnviar.forEach((o) => descartarOperacion(o.opId))
              }}
            >
              Descartar
            </button>
          </div>
        ) : null}

        <nav className="campo-pestanas" aria-label="Panel de campo">
          {(
            [
              ['mapa', 'Mapa'],
              ['avisos', 'Avisos'],
              ['mas', 'Más'],
            ] as const
          ).map(([clave, texto]) => (
            <button
              key={clave}
              type="button"
              aria-current={pestana === clave || (clave === 'mas' && pestana === 'listos') ? 'page' : undefined}
              onClick={() => {
                setPestana(clave)
                if (clave === 'mapa') setElegido(null)
                if (clave === 'avisos' && pestana !== 'avisos') setAvisosDe(null)
              }}
            >
              {ICONO[clave]}
              <span>{texto}</span>
              {clave === 'avisos' && sinRevisar > 0 ? <b className="campo-insignia campo-num">{sinRevisar}</b> : null}
            </button>
          ))}
        </nav>
      </div>

      {nota ? (
        <div className={`campo-nota${pestana === 'mapa' ? '' : ' abajo'}`} role="status">
          {nota}
        </div>
      ) : null}
    </main>
  )
}
