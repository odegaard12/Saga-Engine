/**
 * 11/12: las opciones de la entrada, en UNA fila bajo «Hola, …» de la pantalla de carga (antes vivían en una «bienvenida» aparte,
 * apilada encima de la carga): «Cambiar de jugador», «Poner mi foto» (sólo si no hay ninguna) y «Admin». Discretas y de 44 px
 * de alto; la fila tiene siempre la misma altura (lo que aparece después no empuja nada).
 *
 * «Cambiar de jugador» son dos toques sin ventana: el primero pide confirmar en el mismo botón (4 s; mientras, las demás
 * opciones se apartan), el segundo olvida al jugador recordado de este móvil y vuelve a la lista.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { fetchPublicConfig } from '../../shared/api'
import { cachePublicConfig } from '../../shared/offlinePublicConfig'
import { olvidarJugadorRecordado } from '../../shared/jugadorRecordado'
import { fotoDeArchivo, guardarMiFoto, leerMiFoto, recordarMiFoto } from '../../shared/miFoto'
import { fotoDePerfil } from './Bienvenida'

const TX = {
  es: { cambiar: 'Cambiar de jugador', seguro: 'Toca otra vez para cambiar', ponerFoto: 'Poner mi foto', admin: 'Admin' },
  gl: { cambiar: 'Cambiar de xogador', seguro: 'Toca outra vez para cambiar', ponerFoto: 'Poñer a miña foto', admin: 'Admin' },
}

export function OpcionesDeEntrada({
  usuario,
  locale,
  hayFoto,
  cara,
  alCambiarFoto,
}: {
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
    fetchPublicConfig()
      .then((config) => {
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
    <div style={fila} data-saga-entrada-opciones>
      <button
        type="button"
        className="saga-toque"
        style={ESTILO_DE_ENLACE}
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
      {!pedido && ofrecerFoto ? (
        <>
          <input ref={entrada} type="file" accept="image/*" capture="user" hidden onChange={(e) => alElegirFoto(e.target.files?.[0])} />
          <button type="button" className="saga-toque" style={ESTILO_DE_ENLACE} onClick={() => entrada.current?.click()}>
            {tx.ponerFoto}
          </button>
        </>
      ) : null}
      {/* 24/11 (organizador): la entrada al panel siempre a mano; el panel pide su usuario y contraseña. */}
      {pedido ? null : (
        <a href="/admin-react" data-saga-panel-admin className="saga-toque" style={{ ...ESTILO_DE_ENLACE, display: 'inline-grid', placeItems: 'center' }}>
          {tx.admin}
        </a>
      )}
    </div>
  )
}

/** Una sola línea siempre: lo que se añade o se aparta no la hace crecer. */
const fila: CSSProperties = { display: 'flex', flexWrap: 'nowrap', justifyContent: 'center', alignItems: 'center', minHeight: 44, marginTop: -8, width: '100%' }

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
