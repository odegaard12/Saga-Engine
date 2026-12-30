import { useCallback, useEffect, useRef, useState } from 'react'
import { descargarRutasDeAvatares } from '../../offline/pwaShell'
import type { ComplementoDeAvatares } from './capaAvatares'
import type { MxId } from './catalogo'
import { urlDeAgarre, urlDeAnimaciones, urlDeCara, urlDePersonaje } from './rutas'
import {
  bajarPersonajesQueFaltan,
  faseDelAviso,
  haceFaltaBoton,
  textoDelAviso,
} from './logicaAvisoPersonajes'
import { useI18n } from '../../../i18n/useI18n'
import { textosDePantallasDe } from '../../components/textosDePantallas'
import { cadaMientrasVisible } from '../../../shared/cadaMientrasVisible'
import { sinRedAhora, VENTANA_SIN_RED_LARGA_MS } from '../../offline/redEstado'
import { EnCarril } from '../../ui/CarrilDeAvisos'
import { GRUPO_SIN_RED, PRIORIDAD_EN_CARRIL } from '../../ui/logicaCarrilDeAvisos'

/**
 * «Faltan personajes por descargar · Descargar». Pequeño, sobre el mapa. Sólo sale si el mapa intentó leer el
 * modelo de un personaje de la caché del móvil y no estaba. Al tocarlo baja lo que falta con su barra (acción
 * visible y voluntaria; el mapa nunca pide modelos por su cuenta) y al terminar recoge los modelos.
 *
 * 30/11: va en el carril de avisos (ui/logicaCarrilDeAvisos.ts), el último. «Sin red» es también lo que dice el chip de
 * cobertura (las peticiones fallan aunque el navegador diga que hay red): entonces no ofrece «Descargar», que no
 * llegaría, y comparte grupo con el chip, así que sólo sale si el chip no está.
 */

const hayRed = () => (typeof navigator === 'undefined' || navigator.onLine !== false) && !sinRedAhora(VENTANA_SIN_RED_LARGA_MS)

const rutasDe = (mx: MxId): string[] => {
  const cara = urlDeCara(mx)
  return [urlDeAnimaciones(), urlDePersonaje(mx), urlDeAgarre(mx), ...(cara ? [cara] : [])]
}

export function AvisoPersonajes({ comp }: { comp: () => ComplementoDeAvatares | null }) {
  const { locale } = useI18n()
  const tx = textosDePantallasDe(locale).personajes
  const [faltan, setFaltan] = useState<MxId[]>([])
  const [bajando, setBajando] = useState(false)
  const [fallo, setFallo] = useState(false)
  const [enLinea, setEnLinea] = useState(hayRed)
  const [progreso, setProgreso] = useState({ hecho: 0, total: 0 })
  const vivo = useRef(true)

  useEffect(() => {
    vivo.current = true
    const alRed = () => setEnLinea(hayRed())
    const mirar = () => {
      alRed()
      setFaltan((antes) => {
        const ahora = comp()?.modelosPerdidos() ?? []
        return antes.length === ahora.length && antes.every((m, i) => m === ahora[i]) ? antes : ahora
      })
    }
    mirar()
    // 13/11: cada 5 s (era 1,5): el resultado casi nunca cambia y `mirar` no repinta si es igual.
    const parar = cadaMientrasVisible(mirar, 5000)
    window.addEventListener('online', alRed)
    window.addEventListener('offline', alRed)
    return () => {
      vivo.current = false
      parar()
      window.removeEventListener('online', alRed)
      window.removeEventListener('offline', alRed)
    }
  }, [comp])

  const descargar = useCallback(async () => {
    const c = comp()
    if (!c) return
    setBajando(true)
    setFallo(false)
    try {
      const r = await bajarPersonajesQueFaltan(
        c.modelosPerdidos(),
        { rutasDe, descargar: descargarRutasDeAvatares, alTerminar: () => c.alTerminarDeBajarModelos() },
        (hecho, total) => vivo.current && setProgreso({ hecho, total })
      )
      if (vivo.current) setFallo(r.fallo)
    } catch {
      if (vivo.current) setFallo(true)
    } finally {
      if (vivo.current) setBajando(false)
    }
  }, [comp])

  const fase = faseDelAviso({ faltan: faltan.length, bajando, enLinea, fallo })
  if (fase === 'oculto') return null
  const pct = progreso.total > 0 ? Math.round((progreso.hecho / progreso.total) * 100) : 0
  return (
    <EnCarril
      id="personajes"
      prioridad={PRIORIDAD_EN_CARRIL.personajes}
      grupo={fase === 'sinRed' ? GRUPO_SIN_RED : undefined}
    >
      <div
        role="status"
        data-saga-aviso-personajes={fase}
        style={{
          // En el carril: sin posición ni capa propias. La piel del chip de cobertura (pizarra translúcida).
          boxSizing: 'border-box',
          maxWidth: '100%',
          minHeight: 26,
          padding: haceFaltaBoton(fase) ? '3px 3px 3px 11px' : '5px 11px',
          borderRadius: 18,
          background: 'var(--saga-glass-bg, var(--theme-card))',
          color: 'var(--s-texto)', // 30/12: en Día era blanco sobre blanco
          border: '1px solid var(--saga-glass-border, var(--theme-hairline))',
          backdropFilter: 'var(--theme-blur)',
          WebkitBackdropFilter: 'var(--theme-blur)',
          boxShadow: 'var(--saga-sombra-1)',
          fontSize: 'var(--saga-texto-xs)',
          fontWeight: 700,
          lineHeight: 1.2,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          pointerEvents: 'auto',
        }}
      >
        <span>
          {textoDelAviso(fase, progreso, locale)}
          {fase === 'bajando' ? (
            <span
              aria-hidden="true"
              style={{ display: 'block', height: 3, marginTop: 4, borderRadius: 2, background: 'var(--s-borde)' }}
            >
              <span style={{ display: 'block', height: '100%', width: `${pct}%`, borderRadius: 2, background: 'var(--theme-primary)' }} />
            </span>
          ) : null}
        </span>
        {haceFaltaBoton(fase) ? (
          <button
            type="button"
            // 05/12: 36 px a la vista, 44 al dedo (capa invisible de `.saga-toque`): el chip no crece sobre el mapa.
            className="saga-toque"
            onClick={() => void descargar()}
            style={{
              flex: 'none',
              minHeight: 36,
              padding: '0 12px',
              borderRadius: 999,
              border: 0,
              background: 'var(--theme-primary)',
              color: 'var(--theme-on-primary)',
              fontSize: 'var(--saga-texto-xs)',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {fase === 'fallo' ? tx.reintentar : tx.descargar}
          </button>
        ) : null}
      </div>
    </EnCarril>
  )
}
