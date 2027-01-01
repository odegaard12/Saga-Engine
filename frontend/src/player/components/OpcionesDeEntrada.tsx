/**
 * 11/12: las opciones de la entrada (antes vivían en una «bienvenida» aparte, apilada encima de la carga): «Cambiar de jugador»,
 * «Poner mi foto» (sólo si no hay ninguna) y el panel.
 * 01/01 (el dueño: «la veo muy sobrecargada de cosas»): casi nunca se usan, así que van guardadas: se toca «Hola, …» y salen.
 *
 * «Cambiar de jugador» son dos toques sin ventana: el primero pide confirmar en el mismo botón (4 s), el segundo olvida al
 * jugador recordado de este móvil y vuelve a la lista.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { configDeApertura } from '../../shared/api'
import { cachePublicConfig } from '../../shared/offlinePublicConfig'
import { olvidarJugadorRecordado } from '../../shared/jugadorRecordado'
import { fotoDeArchivo, guardarMiFoto, leerMiFoto, recordarMiFoto } from '../../shared/miFoto'
import { CAJA_SOBRE_LA_FOTO, fotoDePerfil, hola } from './Bienvenida'

const TX = {
  es: { cambiar: 'Cambiar de jugador', seguro: 'Toca otra vez para cambiar', ponerFoto: 'Poner mi foto', admin: 'Panel del organizador' },
  gl: { cambiar: 'Cambiar de xogador', seguro: 'Toca outra vez para cambiar', ponerFoto: 'Poñer a miña foto', admin: 'Panel do organizador' },
}

/** La carga cambia de pantalla por dentro (comprobar, bajar, el velo): el menú abierto sigue abierto en la siguiente. */
let menuAbierto = false

export function OpcionesDeEntrada({
  linea,
  usuario,
  locale,
  hayFoto,
  cara,
  alCambiarFoto,
}: {
  /** «Hola, …»: es el botón que abre el menú. */
  linea: ReactNode
  usuario: string
  locale: string
  /** Ya hay una foto a la vista (la copia del móvil o la del servidor). */
  hayFoto: boolean
  /** La foto que trae la partida (la del panel): si es otra que la copia del móvil, se renueva la copia. */
  cara: string | null
  /** Se guardó o se renovó una foto: la pantalla vuelve a mirar cuál enseñar. */
  alCambiarFoto: () => void
}) {
  const tx = locale === 'gl' ? TX.gl : TX.es
  // 30/12: en un ref: la espera de la salida se repinta cada segundo con otra función, y con ella en las dependencias se volvía a
  // pedir la configuración al servidor una vez por segundo.
  const avisar = useRef(alCambiarFoto)
  avisar.current = alCambiarFoto
  const [pedido, setPedido] = useState(false)
  const [abierto, setAbierto] = useState(menuAbierto)
  menuAbierto = abierto
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return undefined
    const fuera = (e: Event) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false)
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setAbierto(false)
      caja.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [abierto])
  useEffect(() => {
    if (!pedido) return undefined
    const id = window.setTimeout(() => setPedido(false), 4000)
    return () => window.clearTimeout(id)
  }, [pedido])

  // 23/11: sin foto en ningún sitio se pregunta al servidor y, si tampoco la tiene, se ofrece ponerla.
  const [sinFoto, setSinFoto] = useState(false)
  useEffect(() => {
    if (hayFoto) return undefined
    let vivo = true
    configDeApertura()
      .then(({ config }) => {
        cachePublicConfig(config)
        const perfil = config.player_profiles?.find((p) => p.id === usuario)
        if (!vivo || !perfil) return
        if (fotoDePerfil(perfil)) avisar.current()
        else setSinFoto(true)
      })
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [hayFoto, usuario])
  // La copia del móvil se ve al instante; si la partida trae OTRA foto (se cambió en el panel), se renueva.
  useEffect(() => {
    if (!cara || !leerMiFoto(usuario)) return
    void recordarMiFoto(usuario, cara).then((hecho) => hecho && avisar.current())
  }, [cara, usuario])

  const entrada = useRef<HTMLInputElement>(null)
  const alElegirFoto = (archivo: File | undefined) => {
    if (!archivo) return
    fotoDeArchivo(archivo)
      .then((d64) => {
        if (guardarMiFoto(usuario, { u: '', d: d64 })) {
          setSinFoto(false)
          avisar.current()
        }
      })
      .catch(() => undefined)
  }
  const ofrecerFoto = sinFoto && !hayFoto && (typeof navigator === 'undefined' || navigator.onLine !== false)

  return (
    <div ref={caja} style={marco} data-saga-entrada-opciones>
      <button type="button" className="saga-toque" style={nombreEstilo} aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
        {linea}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={abierto ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
        </svg>
      </button>
      {/* Siempre montado: el selector de fotos del móvil vuelve con el menú ya cerrado. */}
      <input ref={entrada} type="file" accept="image/*" capture="user" hidden onChange={(e) => alElegirFoto(e.target.files?.[0])} />
      {abierto ? (
      <div style={menu}>
      {ofrecerFoto ? (
        <button
          type="button"
          className="saga-toque"
          style={opcion}
          onClick={() => {
            entrada.current?.click()
            setAbierto(false)
          }}
        >
          {tx.ponerFoto}
        </button>
      ) : null}
      <button
        type="button"
        className="saga-toque"
        style={ofrecerFoto ? { ...opcion, borderTop: RAYA } : opcion}
        data-saga-cambiar-jugador
        onClick={() => {
          if (!pedido) {
            setPedido(true)
            return
          }
          olvidarJugadorRecordado()
          window.location.assign('/?cambiar=1')
        }}
      >
        {pedido ? tx.seguro : tx.cambiar}
      </button>
      {/* 24/11 (organizador): la entrada al panel siempre a mano; el panel pide su usuario y contraseña. */}
      <a href="/admin-react" data-saga-panel-admin className="saga-toque" style={{ ...opcion, borderTop: RAYA }}>
        {tx.admin}
      </a>
      </div>
      ) : null}
    </div>
  )
}

/** El menú flota por encima: abrirlo no mueve nada. */
const marco: CSSProperties = { position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'center', width: '100%' }
const nombreEstilo: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 44,
  marginTop: 0,
  maxWidth: '100%',
  padding: '0 12px',
  border: 0,
  background: 'transparent',
  color: 'inherit',
  fontFamily: 'inherit',
  fontSize: 20,
  fontWeight: 700,
  textShadow: hola.textShadow,
  cursor: 'pointer',
}
const RAYA = '1px solid var(--s-borde)'
const menu: CSSProperties = {
  ...CAJA_SOBRE_LA_FOTO,
  position: 'absolute',
  top: '100%',
  width: 'min(270px, 100%)',
  padding: '4px 18px',
  borderRadius: 14,
  boxSizing: 'border-box',
  textAlign: 'left',
}
const opcion: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  width: '100%',
  minHeight: 50,
  padding: 0,
  border: 0,
  background: 'transparent',
  color: 'inherit',
  fontFamily: 'inherit',
  fontSize: 16,
  fontWeight: 650,
  textDecoration: 'none',
  cursor: 'pointer',
}

/** Enlaces discretos: se leen como texto, se tocan como botones (44 px). */
export const ESTILO_DE_ENLACE: CSSProperties = {
  minHeight: 44,
  padding: '0 10px',
  border: 0,
  background: 'transparent',
  color: 'var(--s-texto-2)',
  fontSize: 13,
  fontWeight: 700,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
}
