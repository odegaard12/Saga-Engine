import { useState } from 'react'
import { IconoAdmin } from './IconosAdmin'
import { familyCards } from '../lib/familyConfigs'
import { adminGameCatalog, sortedByCategoryForDisplay } from '../lib/gameCatalog'
import { displayFamilyCards, getDisplayFamily } from '../lib/displayFamilies'
import { coincide } from '../lib/filtrarTexto'

// Los retirados (Audio, Caza de rumbo) no se anuncian: sólo siguen vivos en los nodos que ya los tienen.
const juegosOrdenados = sortedByCategoryForDisplay(adminGameCatalog.filter((game) => !game.retiredFor))
const familias = displayFamilyCards.filter((f) => juegosOrdenados.some((g) => getDisplayFamily(g.id) === f.id))

const tituloDeFamilia = (id: string) => familias.find((f) => f.id === getDisplayFamily(id))?.title

/**
 * Catálogo de minijuegos por familia (ronda 7): cada familia es una sección con
 * su icono y su descripción corta, y cada juego una tarjeta con dificultad,
 * duración y resumen. Es sólo consulta: no cambia ningún id guardado en la misión.
 */
export default function FamiliesPanel() {
  const [busqueda, setBusqueda] = useState('')
  const vistos = juegosOrdenados.filter((g) => 
    coincide(busqueda, g.title, g.summary, g.difficulty, g.duration, tituloDeFamilia(g.id))
  )
  return (
    <div className="admin-cms-local-panel r7-panel">
      <div className="r7-panel-cabeza">
        <div>
          <h2 className="saga-oculto-visual">Juegos</h2>
          <p>
            {juegosOrdenados.length} plantillas editables, agrupadas en {familias.length}{' '}
            familias. Para usar una, elige el tipo del nodo en su editor. Esta vista es sólo de
            consulta: no cambia ningún juego guardado en la misión.
          </p>
        </div>
        <div className="r7-contador">
          <strong>{juegosOrdenados.length}</strong>
          <span>juegos</span>
        </div>
      </div>

      <div className="r7-barra-filtros" role="search">
        <input
          type="search"
          value={busqueda}
          onChange={(event) => setBusqueda(event.target.value)}
          placeholder="Nombre, familia o dificultad…"
          aria-label="Buscar juegos"
        />
        <span role="status">{busqueda.trim() ? `${vistos.length} de ${juegosOrdenados.length}` : ''}</span>
      </div>
      {vistos.length === 0 ? <p>Ningún juego coincide con «{busqueda.trim()}».</p> : null}

      {familias.map((familyCard) => {
        const games = vistos.filter((game) => getDisplayFamily(game.id) === familyCard.id)
        if (games.length === 0) return null
        return (
          <section key={familyCard.id} className="r7-familia" aria-label={familyCard.title}>
            <header className="r7-familia-cabeza">
              <span className="r7-familia-icono" aria-hidden="true">
                <IconoAdmin id={familyCard.id} />
              </span>
              <div>
                <h3>
                  {familyCard.title} <small>({games.length})</small>
                </h3>
                <p>{familyCard.description}</p>
              </div>
            </header>
            <ul className="r7-rejilla-juegos">
              {games.map((game) => (
                <li key={game.id} className="r7-tarjeta-juego">
                  <div>
                    <strong>{game.title}</strong>
                    <p>{game.summary}</p>
                    <span className="r7-etiquetas">
                      {game.difficulty ? <span className="r7-chip">{game.difficulty}</span> : null}
                      {game.duration ? (
                        <span className="r7-chip suave">{game.duration}</span>
                      ) : null}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )
      })}

      <details className="r7-detalle">
        <summary>Motores internos (lo que ejecuta el móvil)</summary>
        <ul className="r7-rejilla-juegos">
          {familyCards.map((family) => (
            <li key={family.id} className="r7-tarjeta-juego">
              <span className="r7-tarjeta-juego-icono" aria-hidden="true">
                {family.icon}
              </span>
              <div>
                <strong>{family.title}</strong>
                <p>
                  {family.id} · {family.detail}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </details>
    </div>
  )
}
