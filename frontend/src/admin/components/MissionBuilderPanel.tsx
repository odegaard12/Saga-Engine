import { missionTemplates, type MissionTemplateId } from '../lib/gameCatalog'
import type { AdminReactOverviewStage } from '../lib/adminApi'

type MissionBuilderPanelProps = {
  stages: AdminReactOverviewStage[]
  onCreateNode: () => void
  onApplyTemplate: (templateId: MissionTemplateId) => void
}

export default function MissionBuilderPanel({
  stages,
  onCreateNode,
  onApplyTemplate,
}: MissionBuilderPanelProps) {
  return (
    <div className="admin-cms-local-panel saga-mission-builder-panel">
      <span>Empieza una ruta entera desde un modelo.</span>
      {/* 25/11: crear nodos tiene un solo nombre, «＋ Añadir nodo»; este botón hace lo mismo que el del menú. */}
      <button type="button" className="admin-inline-soft" onClick={onCreateNode}>
        ＋ Añadir nodo
      </button>

      {stages.length > 0 ? (
        <div className="saga-builder-warning">
          Usar una plantilla sustituye la ruta que ves ahora. Hasta que pulses Guardar no cambia nada para los jugadores.
        </div>
      ) : null}

      <div className="saga-template-grid">
        {missionTemplates.map((template) => (
          <article key={template.id} className="saga-template-card">
            <div className="saga-template-card-head">
              <span>{template.icon}</span>
              <div>
                <strong>{template.title}</strong>
                <small>{template.goodFor}</small>
              </div>
            </div>

            <p>{template.summary}</p>

            <ol>
              {template.stages.map((stage) => (
                <li key={`${template.id}-${stage.title}`}>{stage.title}</li>
              ))}
            </ol>

            <button type="button" onClick={() => onApplyTemplate(template.id)}>
              Usar plantilla
            </button>
          </article>
        ))}
      </div>
    </div>
  )
}
