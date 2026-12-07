import { useRef, useState, type ChangeEvent } from 'react'
import { describeAdminError } from '../lib/adminErrors'
import { fileToAvatarDataUrl } from '../lib/avatarDeArchivo'
import { fotoDePerfil } from '../lib/fotoDePerfil'
import { fotoVigente, leerFotoActual, ponerFotoDeJugador, useFotosCambiadas } from '../lib/fotosDeJugadores'
import HojaDeConfirmacion from './HojaDeConfirmacion'

type Props = {
  profileId: string
  nombre: string
  /** La foto que trae la ficha del panel (URL `/api/admin/foto/…`), '' si no tiene. */
  foto: string
  /** Con la misión congelada no se toca (el servidor contesta 423). */
  bloqueada?: boolean
}

/**
 * 7/12: la foto de perfil del jugador en su ficha, la MISMA que ve él en el login y en la partida. El organizador puede
 * cambiarla (una foto del móvil, recortada a cuadrado de 384 px) o quitarla; quitar pregunta, y tras cualquier cambio
 * queda «Deshacer» con la foto anterior mientras no se abra otra ficha.
 */
export default function FotoDeJugador({ profileId, nombre, foto, bloqueada = false }: Props) {
  useFotosCambiadas()
  const actual = fotoDePerfil(fotoVigente(profileId, foto))
  const entrada = useRef<HTMLInputElement>(null)
  const [trabajando, setTrabajando] = useState(false)
  const [quitando, setQuitando] = useState(false)
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  // Lo anterior al último cambio, para devolverlo ('' = no tenía foto).
  const [anterior, setAnterior] = useState<string | null>(null)

  async function cambiar(nueva: string, texto: string) {
    setTrabajando(true)
    setAviso(null)
    try {
      const previa = await leerFotoActual(actual)
      await ponerFotoDeJugador(profileId, nueva)
      setAnterior(previa)
      setAviso({ tipo: 'ok', texto })
    } catch (error) {
      setAviso({ tipo: 'error', texto: describeAdminError(error, 'guardar') })
    } finally {
      setTrabajando(false)
    }
  }

  async function alElegir(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const archivo = input.files?.[0]
    if (!archivo) return
    try {
      const dataUrl = await fileToAvatarDataUrl(archivo)
      await cambiar(dataUrl, 'Foto cambiada. El jugador la verá al volver a abrir la app.')
    } catch (error) {
      setAviso({ tipo: 'error', texto: error instanceof Error ? error.message : 'No se pudo cargar la foto.' })
    } finally {
      input.value = ''
    }
  }

  async function deshacer() {
    if (anterior === null) return
    setTrabajando(true)
    setAviso(null)
    try {
      await ponerFotoDeJugador(profileId, anterior)
      setAnterior(null)
      setAviso({ tipo: 'ok', texto: 'Devuelta la foto de antes.' })
    } catch (error) {
      setAviso({ tipo: 'error', texto: describeAdminError(error, 'guardar') })
    } finally {
      setTrabajando(false)
    }
  }

  return (
    <section className="r8-seccion r8-foto" aria-label="Foto de perfil">
      <h4>Foto de perfil</h4>
      <div className="r8-foto-fila">
        <span className="r8-foto-imagen" aria-hidden="true">
          {actual ? <img src={actual} alt="" decoding="async" /> : <i>{nombre.slice(0, 2).toUpperCase()}</i>}
        </span>
        <p>{actual ? 'La que ve en el login y en la partida.' : 'Sin foto: ve sus iniciales.'}</p>
      </div>
      <div className="r8-fila-botones">
        <button type="button" className="r8-boton" disabled={trabajando || bloqueada} onClick={() => entrada.current?.click()}>
          <strong>{actual ? 'Cambiar foto' : 'Poner foto'}</strong>
          <small>de la galería o la cámara</small>
        </button>
        {actual ? (
          <button type="button" className="r8-boton peligro" disabled={trabajando || bloqueada} onClick={() => setQuitando(true)}>
            <strong>Quitar foto</strong>
            <small>vuelve a las iniciales</small>
          </button>
        ) : null}
      </div>
      <input ref={entrada} type="file" accept="image/*" hidden onChange={alElegir} />
      {aviso ? (
        <p className={`r8-estado ${aviso.tipo}`} role={aviso.tipo === 'error' ? 'alert' : 'status'}>
          {aviso.texto}
          {aviso.tipo === 'ok' && anterior !== null ? (
            <>
              {' '}
              <button type="button" className="r8-enlace" disabled={trabajando} onClick={() => void deshacer()}>
                Deshacer
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      {quitando ? (
        <HojaDeConfirmacion
          titulo={`Quitar la foto de ${nombre}`}
          intro="Dejará de verse en el login, la partida y el mapa; saldrán sus iniciales. Podrás deshacerlo justo después."
          textoConfirmar="Quitar foto"
          peligro
          onCancelar={() => setQuitando(false)}
          onConfirmar={() => {
            setQuitando(false)
            void cambiar('', 'Foto quitada.')
          }}
        />
      ) : null}
    </section>
  )
}
