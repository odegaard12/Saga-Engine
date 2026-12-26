import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getLocale } from '../../../i18n'
import { EVENTO_HOJA_DE_GESTOS } from '../../avatares/GestorDePersonaje'
import { IconoCandado } from '../../components/PlayerIcons'
import { useAreaVisible } from './areaVisible'
import { GESTOS } from './catalogo'
import { claveGesto, estaBloqueada, pistaDe, ultimaConocida } from './desbloqueosTienda'
import { MENSAJES_RAPIDOS } from './reacciones'
import { idiomaDeTienda, TEXTOS_MENU_GESTOS } from './textosTienda'

/**
 * El menú que sale al tocar a tu avatar 3D en el mapa: los gestos para hacer
 * (saludar, aplaudir, asentir...) y un atajo a la tienda de ropa. Tocar fuera lo
 * cierra. Los gestos son los clips `ge__*` de Mixamo; no hay sentarse, saltar ni
 * bailar.
 *
 * 5.52: en tres grupos y con un icono cada uno, en una rejilla de tres columnas que se lee en el móvil. La vista
 * previa es TU muñeco: la hoja es baja y transparente arriba, y tocar un gesto ya no cierra el menú (el gesto suena
 * en el mapa y su ficha se marca mientras dura), así que se prueban uno tras otro. Los bloqueados dicen cómo se ganan.
 */

/** Grupo y trazo del icono de cada gesto (el orden de `GESTOS` es el del servidor: aquí sólo se agrupa al pintar). */
export const PRESENTACION_DE_GESTOS: Record<
  string,
  { grupo: 'saludar' | 'responder' | 'expresar'; icono: string }
> = {
  ge__salute: { grupo: 'saludar', icono: 'M12 8v7l-3 6M12 15l3 6M12 10l-4 3M12 10l5-2 1-5M20.5 3.5l1 2' },
  ge__clapping: { grupo: 'saludar', icono: 'M12 8v7l-3 6M12 15l3 6M12 10l-4 2.5 3.2 1M12 10l4 2.5-3.2 1M6 8L4.5 7M18 8l1.5-1' },
  ge__happy_hand_gesture: { grupo: 'responder', icono: 'M12 8v7l-3 6M12 15l3 6M12 10l-4 3M12 10l3.5 3 3.5-2.5V7.5M17.5 10.5h3' },
  ge__head_nod_yes: { grupo: 'responder', icono: 'M12 9v6l-3 6M12 15l3 6M12 11l-4 3M12 11l4 3M18.5 2v6M16.5 6l2 2 2-2' },
  ge__shaking_head_no: { grupo: 'responder', icono: 'M12 9v6l-3 6M12 15l3 6M12 11l-4 3M12 11l4 3M7.5 5.5h-5M4.5 3.5l-2 2 2 2M16.5 5.5h5M19.5 3.5l2 2-2 2' },
  ge__dismissing_gesture: { grupo: 'expresar', icono: 'M12 8v7l-3 6M12 15l3 6M12 10l-3 4M12 10h9M18.5 7.5L21 10l-2.5 2.5' },
  ge__being_cocky: { grupo: 'expresar', icono: 'M12 8v7l-3 6M12 15l3 6M12 10l-4 2.5L5 9.5H3M12 10l4 2.5 3-3h2' },
  ge__otear: { grupo: 'expresar', icono: 'M12 8v7l-3 6M12 15l3 6M12 10l-3 4M12 10l5 0-2.5-5.5h5' },
  ge__reloj: { grupo: 'expresar', icono: 'M12 8v7l-3 6M12 15l3 6M12 10l-3 4M12 10l3 3.5h2' },
  ge__pensar: { grupo: 'expresar', icono: 'M12 8v7l-3 6M12 15l3 6M12 10l-3 3h4M12 10l3.5 1.5-1-3M18.5 7V6c0-1 2-1.2 2-2.7a1.7 1.7 0 0 0-3.4 0M18.5 10v.1' },
  ge__festejo: { grupo: 'saludar', icono: 'M12 8v7l-3 6M12 15l3 6M12 10L7 7 6 2.5M12 10l5-3 1-4.5' },
  ge__ven: { grupo: 'saludar', icono: 'M12 8v7l-3 6M12 15l3 6M12 10l-3 4M12 10l4 3 4-1.5M21.5 5.5h-4.5M19 3.5l-2 2 2 2' },
  ge__reverencia: { grupo: 'saludar', icono: 'M7 21l1-8.5L14 9M11 21l-3-8.5M12.5 10l-.5 4.5' },
}
/** Un monigote de trazo haciendo el gesto (los emoji los rechazó el organizador: ver PlayerIcons). */
export function IconoDeGesto({ clip, size = 30 }: { clip: string; size?: number }) {
  const inclinado = clip === 'ge__reverencia'
  const reloj = clip === 'ge__reloj'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx={inclinado ? 17 : 12} cy={inclinado ? 9.5 : 5.5} r={2.5} />
      {reloj ? <circle cx={19} cy={13.5} r={2} /> : null}
      <path d={PRESENTACION_DE_GESTOS[clip]?.icono ?? 'M12 8v7l-3 6M12 15l3 6M12 10l-4 3M12 10l4 3'} />
    </svg>
  )
}
const GRUPOS = ['saludar', 'responder', 'expresar'] as const
/** Lo que se marca la ficha del gesto que suena (un gesto de Mixamo dura 2-4 s). */
export const MARCA_MS = 2600

export function MenuDeGestos({
  alGesto,
  alMensaje,
  alTienda,
  alCerrar,
}: {
  alGesto: (clip: string) => void
  /** Un mensaje rápido (5.59): sale en un bocadillo sobre tu muñeco y lo ven los demás. */
  alMensaje: (id: string) => void
  alTienda: () => void
  alCerrar: () => void
}) {
  useAreaVisible()
  const locale = getLocale()
  const idioma = idiomaDeTienda(locale)
  const t = TEXTOS_MENU_GESTOS[idioma]
  // Los gestos que aún no son tuyos salen con candado y su pista; en la tienda se pueden probar.
  const d = ultimaConocida()
  const [sonando, setSonando] = useState<string | null>(null)
  const reloj = useRef(0)
  useEffect(() => () => window.clearTimeout(reloj.current), [])
  useEffect(() => {
    const alTecla = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') alCerrar()
    }
    window.addEventListener('keydown', alTecla)
    return () => window.removeEventListener('keydown', alTecla)
  }, [alCerrar])
  // El mapa sube lo que mide la hoja (MapSurfaceGL): tu muñeco queda a la vista encima mientras eliges.
  const hojaRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const hoja = hojaRef.current
    const avisar = (alto: number) => {
      window.dispatchEvent(new CustomEvent(EVENTO_HOJA_DE_GESTOS, { detail: { alto } }))
    }
    // offsetHeight y no la caja en pantalla: la hoja entra deslizándose y al montarse aún está abajo.
    if (hoja) avisar(hoja.offsetHeight + 24)
    return () => avisar(0)
  }, [])
  const hacer = (clip: string) => {
    alGesto(clip)
    setSonando(clip)
    window.clearTimeout(reloj.current)
    reloj.current = window.setTimeout(() => setSonando(null), MARCA_MS)
  }
  return createPortal(
    // 5.59.3: no es modal ni se cierra tocando fuera: con él abierto se mueve el mapa (lo pidió el organizador).
    <div className="saga-gestos" role="dialog" aria-label={t.titulo}>
      <div ref={hojaRef} className="saga-gestos-hoja">
        <button type="button" className="saga-gestos-x" aria-label={t.cerrar} onClick={alCerrar}>
          ×
        </button>
        <div className="saga-gestos-titulo">{t.ayuda}</div>
        {/* 5.59: dos filas que se deslizan en horizontal: los gestos y los mensajes rápidos (bocadillo encima de
            tu muñeco, que también ven los demás). 5.58 ya la había bajado del 60 % de la pantalla. */}
        <div className="saga-gestos-fila-nombre">{t.filaGestos}</div>
        <div className="saga-gestos-rejilla saga-gestos-fila" aria-label={t.subtitulo}>
          {GRUPOS.flatMap((grupo) =>
            GESTOS.filter((g) => (PRESENTACION_DE_GESTOS[g.clip]?.grupo ?? 'expresar') === grupo)
          ).map((g) => {
            const bloqueado = estaBloqueada(d, claveGesto(g.clip))
            const pista = bloqueado ? pistaDe(d, claveGesto(g.clip), idioma) : ''
            return (
              <button
                key={g.clip}
                type="button"
                className={`saga-gestos-ficha${bloqueado ? ' saga-gestos-ficha-bloqueada' : ''}${sonando === g.clip ? ' saga-gestos-ficha-sonando' : ''}`}
                disabled={bloqueado}
                aria-pressed={sonando === g.clip}
                title={pista || undefined}
                onClick={() => hacer(g.clip)}
              >
                <span className="saga-gestos-icono" aria-hidden="true">
                  {bloqueado ? <IconoCandado size={26} /> : <IconoDeGesto clip={g.clip} />}
                </span>
                <span className="saga-gestos-nombre">{idioma === 'gl' ? g.gl : g.es}</span>
                {pista ? <span className="saga-gestos-pista">{pista}</span> : null}
              </button>
            )
          })}
        </div>
        <div className="saga-gestos-fila-nombre">{t.filaMensajes}</div>
        <div className="saga-gestos-fila saga-gestos-mensajes" aria-label={t.filaMensajes}>
          {MENSAJES_RAPIDOS.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`saga-gestos-mensaje${sonando === m.id ? ' saga-gestos-ficha-sonando' : ''}`}
              onClick={() => {
                alMensaje(m.id)
                setSonando(m.id)
                window.clearTimeout(reloj.current)
                reloj.current = window.setTimeout(() => setSonando(null), MARCA_MS)
              }}
            >
              <span aria-hidden="true">{m.icono}</span> {locale === 'gl' ? m.gl : m.es}
            </button>
          ))}
        </div>
        <div className="saga-gestos-botones">
          <button type="button" className="saga-gestos-tienda" onClick={alTienda}>
            {t.tienda}
          </button>
          <button type="button" className="saga-gestos-cerrar" onClick={alCerrar}>
            {t.cerrar}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default MenuDeGestos
