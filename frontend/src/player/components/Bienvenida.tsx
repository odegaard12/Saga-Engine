/**
 * La cabecera de la entrada: marca, tu cara y una línea («Hola, …»), con la foto del login de fondo.
 *
 * 11/12: hasta aquí había además una «bienvenida» (Seguir jugando / No soy yo) apilada ENCIMA de la pantalla de carga, con su
 * propia barra y su propio tiempo: dos pantallas a la vez con dos cifras distintas. Se quitó: la pantalla de carga
 * (PantallaDeCarga.tsx) es la única pantalla de la entrada, y «Cambiar de jugador» vive en ella. Queda lo que las dos
 * compartían: el nombre y la cara publicados por PlayerApp (`publicarBienvenida`), la foto del jugador y la cabecera.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { getCachedPublicConfig } from '../../shared/offlinePublicConfig'
import { getPlayerNameFromLocation } from '../../shared/playerRoute'
import { elegirFoto, esFotoDePerfil, leerMiFoto, recordarMiFoto } from '../../shared/miFoto'

type Datos = { nombre: string | null; cara: string | null }
let datos: Datos = { nombre: null, cara: null }

export function publicarBienvenida(p: Partial<Datos>): void {
  if ((Object.keys(p) as (keyof Datos)[]).every((k) => datos[k] === p[k])) return
  datos = { ...datos, ...p }
}
/** Lo último publicado: la pantalla de carga enseña el nombre y la foto del jugador (ver CabeceraDeBienvenida). */
export const datosDeBienvenida = (): Readonly<Datos> => datos

/**
 * 21/11 (el organizador: «el diseño de antes pero con MI FOTO del login»): la foto de perfil del jugador de la URL.
 * 23/11 («ahí pone foto avatar pero no la mía»): primero SU COPIA en este móvil (ver shared/miFoto.ts: instantánea y sin red,
 * hecha con la foto que ve en el login), y si no hay, la del servidor: `servidor` (la de la partida, cuando llega) o la de la
 * copia guardada de la configuración. Nunca otra imagen: sin foto, null y se ve su inicial.
 */
export function fotoDelJugador(servidor: string | null = null): string | null {
  try {
    const user = getPlayerNameFromLocation()
    const delServidor = servidor ?? fotoDePerfil(user ? getCachedPublicConfig()?.player_profiles?.find((p) => p.id === user) : null)
    return elegirFoto(leerMiFoto(user), delServidor)
  } catch {
    return null
  }
}

/** La foto de una ficha de jugador (la del login), o null si no tiene o no es una foto nuestra (JPEG/PNG/WebP o `/api/player-avatar/`). */
export function fotoDePerfil(perfil: { avatar_url?: string; avatar_ref?: string } | null | undefined): string | null {
  const url = String(perfil?.avatar_url || perfil?.avatar_ref || '').trim()
  return esFotoDePerfil(url) ? url : null
}

/**
 * El título y el subtítulo de la portada: lo que el organizador escribe en «Pantalla de inicio de sesión» (como en
 * LoginApp); si no hay nada, el nombre del sitio, y si tampoco, «SAGA».
 */
function textosDePortada(): { titulo: string; sub: string } {
  const c = getCachedPublicConfig()
  const vale = (v?: string) => {
    const t = String(v || '').trim()
    return t && !t.toUpperCase().startsWith('PUT ') ? t : ''
  }
  return {
    titulo: vale(c?.login_title) || vale(c?.site_name) || 'SAGA',
    sub: vale(c?.login_subtitle) || vale(c?.story_title),
  }
}

/** Fotos ya pintadas en esta sesión: al volver a montarse (la carga y el velo que la sigue) sale ya puesta. */
const fotosVistas = new Set<string>()

/**
 * Tu cara: la foto del login, que sólo se pone ya decodificada (nunca un círculo a medio bajar) y entra fundida la
 * primera vez; sin foto, o si no carga (sin red y sin guardar), tu inicial sobre el acento.
 */
export function Cara({ foto, nombre, alFallar }: { foto: string | null; nombre: string; alFallar?: (foto: string) => void }) {
  const [decodificada, setDecodificada] = useState<string | null>(null)
  const vista = foto && fotosVistas.has(foto) ? foto : decodificada
  const [alMontar] = useState(vista)
  useEffect(() => {
    if (!foto || fotosVistas.has(foto)) return undefined
    let vivo = true
    const img = new Image()
    img.src = foto
    img
      .decode()
      .then(() => {
        fotosVistas.add(foto)
        if (vivo) setDecodificada(foto)
        // 23/11: la que se ve del servidor se queda en este móvil (si ya hay copia de esa URL no hace nada).
        if (foto.startsWith('/api/')) void recordarMiFoto(getPlayerNameFromLocation() || '', foto)
      })
      .catch(() => vivo && alFallar?.(foto))
    return () => {
      vivo = false
    }
  }, [foto, alFallar])
  return (
    <div data-saga-logo data-saga-foto={vista ? '' : undefined} style={caraMarco} aria-hidden="true">
      <span style={inicial}>{nombre.trim().charAt(0).toUpperCase()}</span>
      {vista ? (
        <img
          src={vista}
          alt=""
          draggable={false}
          style={{ ...caraImg, animation: vista === alMontar ? undefined : ENTRADA_DE_LA_CARA }}
        />
      ) : null}
    </div>
  )
}

/** El nombre de la misión, siempre en el mismo sitio y con la misma letra: portada, carga y espera (28/12: la portada llevaba otra). */
export function MarcaDeBienvenida({ titulo, linea, como: Como = 'div' }: { titulo: string; linea?: string; como?: 'div' | 'h1' }) {
  return (
    // 21/12: por debajo de ~700 px de alto el aire de arriba se cede (en 667, 12 px): con las horas del tiempo, la tarjeta de permisos se salía 33 px
    <div style={{ marginTop: 'clamp(12px, 100vh - 655px, max(40px, 7vh))', textAlign: 'center' }}>
      <Como style={titulo.length > 8 ? { ...marca, fontSize: 30, letterSpacing: '.04em', paddingLeft: 0 } : marca}>{titulo}</Como>
      {linea ? <div style={sub}>{linea}</div> : null}
    </div>
  )
}

/**
 * 21/11 (C1, elegida por el organizador): la cabecera —marca, tu cara y una línea— de la pantalla de carga y del velo que la
 * sigue (mismo componente, misma columna): al pasar de una a otra la cabecera ya está en el mismo sitio.
 */
export function CabeceraDeBienvenida({
  nombre,
  foto,
  linea,
  alFallar,
}: {
  nombre: string
  foto: string | null
  linea: ReactNode
  alFallar?: (foto: string) => void
}) {
  const [portada] = useState(textosDePortada)
  return (
    <div style={cabeceraEstilo}>
      <MarcaDeBienvenida titulo={portada.titulo} linea={portada.sub} />
      <Cara foto={foto} nombre={nombre || portada.titulo} alFallar={alFallar} />
      {linea ? <div style={hola}>{linea}</div> : null}
    </div>
  )
}

const FOTO = '/login-fondo.jpg'
/** La cara, ya decodificada, entra fundiendo (sólo opacidad: igual con «reducir movimiento»). */
const ENTRADA_DE_LA_CARA = 'sagaCapaEntra var(--saga-dur-larga) var(--saga-curva-entra) both'
const foto: CSSProperties = { position: 'absolute', inset: 0, background: `#0b1622 url(${FOTO}) center 30% / cover` } // no-tema: sobre la foto del login
const velo: CSSProperties = { position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(6,19,15,.15) 0%, rgba(10,22,34,.55) 45%, rgba(8,16,26,.96) 80%)' } // no-tema: sobre la foto del login
/** El fondo de la entrada: la foto del login con su velo. */
export const FONDO_DE_BIENVENIDA = { foto, velo }
/** La columna de la entrada: mismos márgenes y anchura en la carga y en el velo → la cabecera no salta. */
export const COLUMNA_DE_BIENVENIDA: CSSProperties = {
  position: 'relative',
  minHeight: '100%',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  padding: '0 22px',
  paddingTop: 'env(safe-area-inset-top)',
  paddingBottom: 'max(14px, env(safe-area-inset-bottom))',
  maxWidth: 460,
  margin: '0 auto',
  boxSizing: 'border-box',
}
/**
 * Lo que va directamente sobre la foto (oscura en todos los temas) se lee en claro también en Día: los tokens de texto
 * se pisan SÓLO en ese bloque; las tarjetas (tiempo, permisos) siguen con los del tema.
 */
export const SOBRE_LA_FOTO = {
  '--s-texto': '#ffffff', // no-tema: sobre la foto del login
  '--s-texto-2': 'rgba(255,255,255,.82)', // no-tema: sobre la foto del login
  '--s-texto-3': 'rgba(255,255,255,.62)', // no-tema: sobre la foto del login
  '--s-borde': 'rgba(255,255,255,.28)', // no-tema: sobre la foto del login
  '--s-aviso': '#fbbf24', // no-tema: sobre la foto del login
  '--s-ok': '#86efac', // no-tema: sobre la foto del login
  '--s-error': '#fca5a5', // no-tema: sobre la foto del login
  color: 'var(--s-texto)',
} as CSSProperties
/** 01/01: lo que se pide en la entrada tiene una sola forma (permisos, «Entrar ya», un fallo): frase grande, frase pequeña y un botón. */
export const TITULO_DEL_HUECO: CSSProperties = { fontSize: 21, fontWeight: 800, lineHeight: 1.25, textWrap: 'balance', textShadow: '0 2px 12px rgba(0,0,0,.5)' } // no-tema: sobre la foto del login
export const TEXTO_DEL_HUECO: CSSProperties = { fontSize: 14, lineHeight: 1.45, color: 'var(--s-texto-2)' }
export const BOTON_DEL_HUECO: CSSProperties = { width: '100%', minHeight: 52, marginTop: 10, fontSize: 16 }
/** Lo que se despliega sobre la foto (el menú del nombre, los créditos): oscuro en los tres temas. */
export const CAJA_SOBRE_LA_FOTO: CSSProperties = {
  background: '#141d33', // no-tema: sobre la foto del login
  color: 'rgba(255,255,255,.9)', // no-tema: sobre la foto del login
  boxShadow: '0 12px 32px rgba(0,0,0,.45)', // no-tema: sobre la foto del login
}
const cabeceraEstilo: CSSProperties = { width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }
const marca: CSSProperties = { margin: 0, fontWeight: 900, letterSpacing: '.18em', fontSize: 42, textShadow: '0 2px 18px rgba(0,0,0,.5)', paddingLeft: '.18em' } // no-tema: sobre la foto del login
const caraMarco: CSSProperties = { flexShrink: 0, marginTop: 'max(22px, 5vh)', width: 92, height: 92, borderRadius: '50%', background: 'linear-gradient(145deg, var(--s-acento), color-mix(in srgb, var(--s-acento) 55%, black))', border: '3px solid var(--s-acento, #38bdf8)', overflow: 'hidden', display: 'grid', placeItems: 'center', position: 'relative', boxShadow: '0 8px 28px rgba(0,0,0,.45)' } // no-tema: sobre la foto del login
const caraImg: CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
}
const inicial: CSSProperties = { fontSize: 40, fontWeight: 900, color: '#fff', textShadow: '0 2px 8px rgba(0,0,0,.25)' } // no-tema: sobre el acento
const sub: CSSProperties = { fontSize: 15, opacity: 0.9, marginTop: 4, textShadow: '0 1px 10px rgba(0,0,0,.6)' } // no-tema
export const hola: CSSProperties = { fontSize: 26, fontWeight: 800, marginTop: 10, textAlign: 'center', textShadow: '0 2px 12px rgba(0,0,0,.5)' } // no-tema: sobre la foto del login
