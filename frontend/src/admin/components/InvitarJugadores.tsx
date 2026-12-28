import { Suspense, useEffect, useState, useSyncExternalStore } from 'react'
// 28/12: si una pieza no se puede bajar (sin red), falla ella y no el panel entero.
import { lazySeguro as lazy } from '../../shared/lazySeguro'
import {
  EVENTO_INVITACION,
  enlaceDeInvitacion,
  estadoDeLaClave,
  instantaneaDeInvitacion,
  leerPuerta,
  olvidarClave,
  recordarClave,
  textoDeInvitacion,
  viajaBien,
} from '../lib/invitacion'
import { MIN_CLAVE } from '../../shared/pegarCodigo'
import '../styles/invitar.css'

/**
 * 04/12: «Invitar jugadores»: el enlace con la clave (`/#clave=…`), para copiar, compartir o enseñar en QR, y el mensaje
 * listo para mandar. Va en Ajustes (junto a la clave) y en «¿Listo para salir?». Todo se hace en el móvil: sin red
 * también sale (con lo último que se supo del servidor).
 */
const importarQr = () => import('../../shared/qrCard')
const SagaQrCode = lazy(() => importarQr().then((m) => ({ default: m.SagaQrCode })))

const suscribir = (aviso: () => void) => {
  window.addEventListener(EVENTO_INVITACION, aviso)
  window.addEventListener('storage', aviso)
  return () => {
    window.removeEventListener(EVENTO_INVITACION, aviso)
    window.removeEventListener('storage', aviso)
  }
}

type Props = {
  /** Clave nueva escrita en Ajustes y aún sin guardar: el enlace saldría con la vieja. */
  borrador?: string
  /** Rellena una clave nueva con el generador de siempre (sólo en Ajustes, donde se guarda). */
  onGenerarClave?: () => void
}

export default function InvitarJugadores({ borrador = '', onGenerarClave }: Props) {
  // Se vuelve a pintar cuando cambia lo guardado (aquí, en otra pestaña o al releer el servidor); leerlo es barato.
  useSyncExternalStore(suscribir, instantaneaDeInvitacion, () => '|')
  const puerta = leerPuerta()
  const estado = puerta ? estadoDeLaClave(puerta.activa, puerta.huella) : null
  const [escrita, setEscrita] = useState('')
  const [cambiando, setCambiando] = useState(false)
  const [hecho, setHecho] = useState('')
  const [qr, setQr] = useState(false)

  // El QR va en su propio trozo: se pide con el panel ya quieto, para que también salga sin red.
  useEffect(() => {
    const t = setTimeout(() => void importarQr().catch(() => undefined), 3000)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    if (!hecho) return undefined
    const t = setTimeout(() => setHecho(''), 2500)
    return () => clearTimeout(t)
  }, [hecho])

  const origen = typeof window === 'undefined' ? '' : window.location.origin
  const clave = estado?.estado === 'vale' && !cambiando ? estado.clave : ''
  const enlace = enlaceDeInvitacion(origen, clave)
  const sinClave = estado?.estado === 'sin-clave'
  const listo = Boolean(clave) || sinClave
  const mensaje = textoDeInvitacion(enlace, clave, puerta?.nombre ?? '')
  const puedeCompartir = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const copiar = (texto: string, que: string) => {
    void navigator.clipboard
      ?.writeText(texto)
      .then(() => setHecho(que))
      .catch(() => setHecho('No se pudo copiar: mantén pulsado el texto para copiarlo.'))
  }
  const compartir = () => {
    void navigator.share({ title: 'Invitación', text: mensaje }).catch(() => undefined)
  }
  const usarEscrita = () => {
    if (!puerta || escrita.trim().length < MIN_CLAVE) return
    recordarClave(escrita, puerta.huella || 'sin-huella', false)
    setEscrita('')
    setCambiando(false)
  }

  if (!puerta || !estado) {
    return (
      <section className="invitar" aria-label="Invitar jugadores">
        <p className="invitar-suave">
          Aún no se ha leído la configuración de la misión. Vuelve a abrir esto con cobertura.
        </p>
      </section>
    )
  }

  const pedirClave = estado.estado === 'desconocida' || estado.estado === 'cambiada' || cambiando

  return (
    <section className="invitar" aria-label="Invitar jugadores">

      {borrador.trim() ? (
        <p className="invitar-aviso" role="note">
          Has escrito una clave nueva: guarda los ajustes primero. Hasta entonces el enlace sería el
          de la clave vieja.
        </p>
      ) : null}

      {sinClave ? (
        <div className="invitar-aviso" role="note">
          La misión no pide clave: el enlace es la dirección de entrada y cualquiera que la tenga
          puede entrar.
          {onGenerarClave ? (
            <button type="button" className="invitar-boton" onClick={onGenerarClave}>
              Generar clave
            </button>
          ) : (
            <> Para cerrarla, ponla en Ajustes → Contraseña de misión («Generar clave»).</>
          )}
        </div>
      ) : null}

      {estado.estado === 'cambiada' && !cambiando ? (
        <p className="invitar-error" role="alert">
          La clave ha cambiado desde que se hizo el enlace: el enlace viejo ya NO vale. Escribe la
          clave nueva para hacer otro.
        </p>
      ) : null}

      {pedirClave && !sinClave ? (
        <form
          className="invitar-fila"
          onSubmit={(e) => {
            e.preventDefault()
            usarEscrita()
          }}
        >
          <label className="invitar-campo">
            {estado.estado === 'desconocida'
              ? 'El servidor no deja volver a ver la clave. Escríbela para hacer el enlace:'
              : 'Clave de ahora:'}
            <input
              value={escrita}
              onChange={(e) => setEscrita(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="Clave de la misión"
            />
          </label>
          <button
            type="submit"
            className="invitar-boton"
            disabled={escrita.trim().length < MIN_CLAVE}
          >
            Usar esta clave
          </button>
          {cambiando ? (
            <button type="button" className="invitar-boton" onClick={() => setCambiando(false)}>
              Cancelar
            </button>
          ) : null}
        </form>
      ) : null}

      {listo ? (
        <>
          <output className="invitar-enlace" aria-label="Enlace de invitación">
            {enlace}
          </output>
          {clave && !viajaBien(clave, enlace) ? (
            <p className="invitar-error" role="alert">
              Esta clave no llega entera por un enlace (lleva comillas, paréntesis o espacios en los
              bordes): manda la clave aparte o genera otra.
            </p>
          ) : null}
          {estado.estado === 'vale' && !estado.comprobada && clave ? (
            <p className="invitar-suave">
              Clave escrita a mano: el panel no puede comprobarla. Si no entra, revísala en Ajustes.
            </p>
          ) : null}
          <div className="invitar-fila">
            <button
              type="button"
              className="invitar-boton invitar-principal"
              onClick={() => copiar(enlace, 'Enlace copiado')}
            >
              Copiar enlace
            </button>
            {puedeCompartir ? (
              <button type="button" className="invitar-boton" onClick={compartir}>
                Compartir
              </button>
            ) : null}
            <button
              type="button"
              className="invitar-boton"
              onClick={() => copiar(mensaje, 'Mensaje copiado')}
            >
              Copiar mensaje
            </button>
            <button
              type="button"
              className="invitar-boton"
              aria-pressed={qr}
              onClick={() => setQr((v) => !v)}
            >
              {qr ? 'Ocultar QR' : 'Enseñar QR'}
            </button>
            {clave ? (
              <button
                type="button"
                className="invitar-boton"
                onClick={() => {
                  setCambiando(true)
                  setEscrita('')
                }}
              >
                Otra clave
              </button>
            ) : null}
          </div>
          {hecho ? (
            <p className="invitar-suave" role="status">
              {hecho}
            </p>
          ) : null}
          {qr ? (
            <div className="invitar-qr">
              <Suspense fallback={<p className="invitar-suave">Cargando el QR…</p>}>
                <SagaQrCode payload={enlace} estirar title="QR de la invitación" />
              </Suspense>
            </div>
          ) : null}
          <details className="invitar-mensaje">
            <summary>El mensaje que se manda</summary>
            <pre>{mensaje}</pre>
          </details>
        </>
      ) : null}

      {estado.estado === 'vale' && clave ? (
        <button type="button" className="invitar-enlace-boton" onClick={() => olvidarClave()}>
          Olvidar la clave en este dispositivo
        </button>
      ) : null}
    </section>
  )
}
