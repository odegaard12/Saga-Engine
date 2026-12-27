import './objetoDeJuego.css'

/** 27/12: el objeto 3D de cada juego (Blender, WebP): recibe al jugador antes de empezar y cambia al ganar. Es adorno: el
 * texto de al lado ya dice lo mismo, así que el lector de pantalla no lo lee. */
export function ObjetoDeJuego({ src, celebra = false }: { src: string; celebra?: boolean }) {
  return <img className={`objeto-juego${celebra ? ' celebra' : ''}`} src={src} alt="" draggable={false} />
}
