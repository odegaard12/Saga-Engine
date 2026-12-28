import { useState } from 'react'
import { Buscador, Cuenta, Fila, Grupo } from './Fila'
import { familyCards } from '../lib/familyConfigs'
import { adminGameCatalog, sortedByCategoryForDisplay } from '../lib/gameCatalog'
import { displayFamilyCards, getDisplayFamily } from '../lib/displayFamilies'
import { coincide } from '../lib/filtrarTexto'

// Los retirados (Audio, Caza de rumbo) no se anuncian: sólo siguen vivos en los nodos que ya los tienen.
const juegosOrdenados = sortedByCategoryForDisplay(adminGameCatalog.filter((game) => !game.retiredFor))
const familias = displayFamilyCards.filter((f) => juegosOrdenados.some((g) => getDisplayFamily(g.id) === f.id))

const tituloDeFamilia = (id: string) => familias.find((f) => f.id === getDisplayFamily(id))?.title

/** Catálogo de minijuegos por familia, sólo para consultarlo: la descripción sale al abrir cada juego. */
export default function FamiliesPanel() {
  const [busqueda, setBusqueda] = useState('')
  const vistos = juegosOrdenados.filter((g) => 
    coincide(busqueda, g.title, g.summary, g.difficulty, g.duration, tituloDeFamilia(g.id))
  )
  return (
    <div className="fl-panel">
      <Cuenta>{juegosOrdenados.length}</Cuenta>
      <Buscador valor={busqueda} onCambiar={setBusqueda} texto="Buscar por nombre o dificultad" etiqueta="Buscar juegos" />
      {vistos.length === 0 ? (
        <p className="fl-suelta" role="status">
          Ningún juego coincide con «{busqueda.trim()}».
        </p>
      ) : null}

      {familias.map((familia) => {
        const juegos = vistos.filter((game) => getDisplayFamily(game.id) === familia.id)
        if (juegos.length === 0) return null
        return (
          <section key={familia.id} aria-label={familia.title}>
            <Grupo>
              {familia.title} · {juegos.length}
            </Grupo>
            {juegos.map((game) => (
              <Fila
                key={game.id}
                titulo={game.title}
                valor={
                  <>
                    <span className="fl-columna">{game.difficulty}</span>
                    <span className="fl-columna">{game.duration}</span>
                  </>
                }
              >
                <p>{game.summary}</p>
              </Fila>
            ))}
          </section>
        )
      })}

      <p className="fl-nota fl-suelta">Para poner uno, elige el juego en el editor del nodo.</p>

      {busqueda ? null : (
        <Fila titulo="Motores internos" nota="Lo que ejecuta el móvil">
          <dl className="fl-definiciones">
            {familyCards.map((family) => (
              <div key={family.id}>
                <dt>
                  {family.title} <small>{family.id}</small>
                </dt>
                <dd>{family.detail}</dd>
              </div>
            ))}
          </dl>
        </Fila>
      )}
    </div>
  )
}
