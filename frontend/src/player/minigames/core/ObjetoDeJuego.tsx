import './objetoDeJuego.css'

/** 27/12: el objeto 3D de cada juego (Blender, WebP): recibe al jugador antes de empezar y cambia al ganar. Es adorno: el
 * texto de al lado ya dice lo mismo, así que el lector de pantalla no lo lee.
 * 02/01: con `anda` (WebP animado) hace el gesto del juego; quien pide menos movimiento ve `src`, quieto. */
export function ObjetoDeJuego({ src, anda, celebra = false }: { src: string; anda?: string; celebra?: boolean }) {
  return (
    <picture className="objeto-marco">
      {anda ? <source media="(prefers-reduced-motion: no-preference)" srcSet={anda} /> : null}
      <img className={`objeto-juego${celebra ? ' celebra' : ''}`} src={src} alt="" draggable={false} />
    </picture>
  )
}
