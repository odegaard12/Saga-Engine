import { useCallback, useEffect, useRef, useState } from 'react'
import { getLocale } from '../../../i18n'
import { EnCarril } from '../../ui/CarrilDeAvisos'
import { PRIORIDAD_EN_CARRIL } from '../../ui/logicaCarrilDeAvisos'
import { IconoCamiseta } from '../../components/PlayerIcons'
import { mapaCubierto } from '../../hooks/useCubreElMapa'
import { sinCoberturaAhora } from '../../offline/redEstado'
import {
  EVENTO_DESBLOQUEOS,
  leerCopia,
  marcarVisto,
  nombreDeClave,
  pedirDesbloqueos,
  type Desbloqueos,
} from './desbloqueosTienda'
import './aviso.css'

/**
 * El aviso de «Desbloqueado» (y los de sustitución: «X ahora se gana en …»): una píldora en el carril de avisos del
 * mapa (como «Faltan personajes»), breve, que no tapa nada y se va sola.
 *
 * Mira el vestuario del jugador al arrancar, cada minuto, al volver la red y al pasar de nodo (lo que más
 * desbloquea). Si hay piezas nuevas que aún no se anunciaron, espera a que el mapa esté LIBRE —sin hojas, ni
 * tienda, ni ficha, ni minijuego encima— y lo enseña. «Nuevo» lo sigue marcando la tienda hasta
 * que se ve allí; aquí sólo se recuerda (en el móvil) qué se anunció, para no repetirlo.
 */

const TEXTOS = {
  es: {
    titulo: 'Desbloqueado',
    aviso: 'Cambio en el vestuario',
    ver: 'Ver en la tienda',
    piezas: (n: number) => `${n} piezas nuevas`,
  },
  gl: {
    titulo: 'Desbloqueado',
    aviso: 'Cambio no vestiario',
    ver: 'Ver na tenda',
    piezas: (n: number) => `${n} pezas novas`,
  },
} as const

/** Milisegundos que se queda a la vista (sólo cuenta con el mapa libre y la pantalla visible). */
const VISTO_MS = 9000

const claveAnunciados = (u: string) => `saga:desbloqueos-anunciados:${u}`
function leerAnunciados(u: string): Set<string> {
  try {
    const v = JSON.parse(window.localStorage.getItem(claveAnunciados(u)) || '[]')
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}
function guardarAnunciados(u: string, s: Set<string>) {
  try {
    window.localStorage.setItem(claveAnunciados(u), JSON.stringify([...s].slice(-300)))
  } catch {
    // Sin almacenamiento: como mucho se anuncia otra vez.
  }
}

/** Qué hay que anunciar: piezas nuevas no anunciadas y avisos pendientes. Pura (para las pruebas). */
export function pendienteDeAnunciar(
  d: Desbloqueos | null,
  anunciados: ReadonlySet<string>
): { claves: string[]; avisos: Desbloqueos['avisos'] } {
  if (!d || !d.activos) return { claves: [], avisos: [] }
  return { claves: d.nuevos.filter((k) => !anunciados.has(k)), avisos: d.avisos }
}

/** El mapa está libre: nada lo tapa (hojas, minijuego, cámara) ni hay un diálogo abierto encima. */
export function mapaLibre(): boolean {
  if (mapaCubierto()) return false
  return !document.querySelector(
    '.saga-tienda, .saga-gestos, .saga-ficha, [role="dialog"], [aria-modal="true"]'
  )
}

export function AvisoDeDesbloqueo({
  usuario,
  nivel,
  alVerTienda,
}: {
  usuario: string
  /** El nodo en juego: al cambiar se mira si se ganó algo. */
  nivel: number
  alVerTienda: () => void
}) {
  const idioma = getLocale() === 'gl' ? 'gl' : 'es'
  const t = TEXTOS[idioma]
  const [datos, setDatos] = useState<Desbloqueos | null>(() =>
    usuario ? leerCopia(usuario) : null
  )
  const [mostrando, setMostrando] = useState<{
    claves: string[]
    avisos: Desbloqueos['avisos']
  } | null>(null)
  const [saliendo, setSaliendo] = useState(false)
  const anunciadosRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    anunciadosRef.current = leerAnunciados(usuario)
  }, [usuario])

  // Pedirlo: al arrancar, cada cinco minutos, al volver la red y al cambiar de nodo.
  useEffect(() => {
    if (!usuario) return undefined
    let vivo = true
    const pedir = () => {
      if (document.visibilityState !== 'visible' || navigator.onLine === false) return
      void pedirDesbloqueos(usuario).then((d) => vivo && d && setDatos(d))
    }
    const primero = window.setTimeout(pedir, 4000)
    // 19/10: era cada minuto. Lo que se gana avanzando ya se pide al cambiar de nodo (efecto de abajo); esto
    // sólo recoge lo que dé el organizador, y no merece una petición por minuto con poca cobertura.
    const reloj = window.setInterval(pedir, 5 * 60000)
    const alLlegar = (ev: Event) => {
      const d = (ev as CustomEvent<Desbloqueos>).detail
      if (d) setDatos(d)
    }
    // 'saga:red-ok' y no 'online' (revisión 19/10): lo emite PlayerApp cuando la cola de avances ya subió, para no
    // competir con ella por la primera barra que aparece.
    window.addEventListener('saga:red-ok', pedir)
    window.addEventListener(EVENTO_DESBLOQUEOS, alLlegar)
    return () => {
      vivo = false
      window.clearTimeout(primero)
      window.clearInterval(reloj)
      window.removeEventListener('saga:red-ok', pedir)
      window.removeEventListener(EVENTO_DESBLOQUEOS, alLlegar)
    }
  }, [usuario])
  useEffect(() => {
    if (!usuario || nivel <= 0) return undefined
    // Sólo con red (revisión 19/10): sin cobertura era un corte de red seguro tras cada nodo hecho en el monte; lo
    // que se ganó se recoge en 'saga:red-ok'.
    const reloj = window.setTimeout(() => {
      if (navigator.onLine === false || sinCoberturaAhora()) return
      void pedirDesbloqueos(usuario, 4000, true).then((d) => d && setDatos(d))
    }, 2500)
    return () => window.clearTimeout(reloj)
  }, [usuario, nivel])

  // Esperar a que el mapa esté libre para enseñarlo.
  useEffect(() => {
    if (mostrando) return undefined
    const p = pendienteDeAnunciar(datos, anunciadosRef.current)
    if (!p.claves.length && !p.avisos.length) return undefined
    const mirar = () => {
      if (document.visibilityState === 'visible' && mapaLibre()) {
        setSaliendo(false)
        setMostrando(p)
        return true
      }
      return false
    }
    if (mirar()) return undefined
    const reloj = window.setInterval(() => {
      if (mirar()) window.clearInterval(reloj)
    }, 1000)
    return () => window.clearInterval(reloj)
  }, [datos, mostrando])

  const cerrar = useCallback(
    (verTienda: boolean) => {
      if (!mostrando || saliendo) return
      for (const k of mostrando.claves) anunciadosRef.current.add(k)
      guardarAnunciados(usuario, anunciadosRef.current)
      if (mostrando.avisos.length)
        void marcarVisto(usuario, { avisos: mostrando.avisos.map((a) => a.id) })
      setSaliendo(true)
      window.setTimeout(() => {
        setMostrando(null)
        setDatos((d) =>
          d
            ? { ...d, avisos: d.avisos.filter((a) => !mostrando.avisos.some((m) => m.id === a.id)) }
            : d
        )
        if (verTienda) alVerTienda()
      }, 220)
    },
    [mostrando, saliendo, usuario, alVerTienda]
  )

  // Se va sola, pero sólo cuenta el tiempo en que se ve: con una hoja encima o la pantalla apagada espera.
  useEffect(() => {
    if (!mostrando || saliendo) return undefined
    let visto = 0
    const reloj = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || mapaCubierto()) return
      visto += 500
      if (visto >= VISTO_MS) cerrar(false)
    }, 500)
    return () => window.clearInterval(reloj)
  }, [mostrando, saliendo, cerrar])

  if (!mostrando) return null
  const nombres = mostrando.claves.map((k) => nombreDeClave(k, idioma === 'gl' ? 'gl' : 'es'))
  const linea = nombres.length > 1 ? t.piezas(nombres.length) : nombres[0]
  return (
    <EnCarril id="desbloqueos" prioridad={PRIORIDAD_EN_CARRIL.desbloqueos}>
      <div
        role="status"
        className={`saga-aviso-desbloqueo${saliendo ? ' saga-aviso-desbloqueo-sale' : ''}`}
      >
        <button
          type="button"
          className="saga-aviso-desbloqueo-texto saga-toque"
          onClick={() => cerrar(false)}
        >
          <IconoCamiseta size={18} />
          <span>
            <b>{mostrando.claves.length ? t.titulo : t.aviso}</b>
            {mostrando.claves.length ? <span>{linea}</span> : null}
            {mostrando.avisos.map((a) => (
              <span key={a.id}>{a.texto}</span>
            ))}
          </span>
        </button>
        {mostrando.claves.length ? (
          <button
            type="button"
            className="saga-aviso-desbloqueo-ver saga-toque"
            onClick={() => cerrar(true)}
          >
            {t.ver}
          </button>
        ) : null}
      </div>
    </EnCarril>
  )
}

export default AvisoDeDesbloqueo
