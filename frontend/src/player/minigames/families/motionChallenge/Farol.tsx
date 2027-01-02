import { useEffect, useRef } from 'react'
import apagado from '../../objetos3d/farol_apagado.webp'
import encendido from '../../objetos3d/farol_encendido.webp'
import manivela from '../../objetos3d/farol_manivela.webp'
import movil from '../../objetos3d/farol_movil.webp'
import './farol.css'

const VUELTA = 16 // fotogramas de la tira de la manivela (sim/playwright-bench/harness/juegos/blender/farol.py)

/**
 * El farol de manivela de Dinamo (01/01/2027), en Blender sobre la base de los nodos. `luz` (0-1) lo enciende y `ritmo`
 * hace girar la manivela: el mismo ritmo al que se agita el móvil. Con `demo` enseña el juego él solo antes de empezar.
 * Sin lienzo ni fotogramas de React: la tira se mueve con una animación del navegador y sólo se le cambia la velocidad.
 */
export function Farol({ luz, ritmo, demo = false, celebra = false, quieto = false, texto }: {
  luz: number
  ritmo: number
  demo?: boolean
  celebra?: boolean
  quieto?: boolean
  texto: string
}) {
  const tira = useRef<HTMLImageElement | null>(null)
  const giro = useRef<Animation | null>(null)
  useEffect(() => {
    if (quieto || !tira.current?.animate) return undefined
    const a = tira.current.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-100%)' }], {
      duration: 1000,
      iterations: Infinity,
      easing: `steps(${VUELTA})`,
    })
    giro.current = a
    return () => {
      giro.current = null
      a.cancel()
    }
  }, [quieto])
  // De octavo en octavo: cambiar la velocidad en cada lectura (20 por segundo) no se nota y cuesta.
  const velocidad = Math.round(Math.max(0, Math.min(2.4, ritmo)) * 8) / 8
  useEffect(() => {
    const a = giro.current
    if (!a) return
    if (velocidad > 0) {
      a.playbackRate = velocidad
      if (a.playState !== 'running') a.play()
    } else a.pause()
  }, [velocidad, quieto])

  return (
    <div className={`farol${demo && !quieto ? ' demo' : ''}${celebra ? ' celebra' : ''}`} role="img" aria-label={texto}>
      <img src={apagado} alt="" draggable={false} />
      <img className="farol-luz" src={encendido} alt="" draggable={false} style={demo ? undefined : { opacity: luz }} />
      <div className="farol-manivela">
        <img ref={tira} src={manivela} alt="" draggable={false} />
      </div>
      {demo ? <img className="farol-movil" src={movil} alt="" draggable={false} /> : null}
    </div>
  )
}
