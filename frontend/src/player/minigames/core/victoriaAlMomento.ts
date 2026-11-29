import { useEffect, useRef, useState } from 'react'

/**
 * 29/11: la victoria se envía (o va a la cola sin red) EN EL MOMENTO de ganar, no al pulsar «Continuar». Antes, cerrar
 * la hoja con la X o recargar en la pantalla de resultado obligaba a repetir el juego entero. «Continuar» ya sólo
 * cierra; si el envío no se aceptó, vuelve a mandarlo (una sola vez a la vez).
 */
export type EstadoDeVictoria = 'sin_enviar' | 'enviando' | 'enviada' | 'rechazada'

/** Sin React, para probarlo: `mandar` nunca envía dos veces a la vez ni otra vez tras aceptarse. */
export function crearVictoria(alCambiar: (estado: EstadoDeVictoria) => void) {
  let estado: EstadoDeVictoria = 'sin_enviar'
  const poner = (nuevo: EstadoDeVictoria) => {
    estado = nuevo
    alCambiar(nuevo)
  }
  return {
    estado: () => estado,
    async mandar(enviar: () => Promise<void | boolean>) {
      if (estado === 'enviando' || estado === 'enviada') return
      poner('enviando')
      try {
        // `undefined` = había otro envío en marcha: la hoja guarda ésta y la manda al terminar aquél.
        poner((await enviar()) === false ? 'rechazada' : 'enviada')
      } catch {
        poner('rechazada')
      }
    },
  }
}

/**
 * `ganado` pasa a cierto al ganar: se envía una vez. `continuar` cierra la hoja si ya se envió y reintenta si no.
 */
export function useVictoriaAlMomento(
  ganado: boolean,
  enviar: () => Promise<void | boolean>,
  cerrar?: () => void
) {
  const [estado, setEstado] = useState<EstadoDeVictoria>('sin_enviar')
  const [victoria] = useState(() => crearVictoria(setEstado))
  const enviarRef = useRef(enviar)
  enviarRef.current = enviar

  useEffect(() => {
    if (ganado) void victoria.mandar(() => enviarRef.current())
  }, [ganado, victoria])

  const continuar = () => {
    if (victoria.estado() === 'enviada') cerrar?.()
    else void victoria.mandar(() => enviarRef.current())
  }

  return { estado, continuar }
}
