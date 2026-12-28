import { missionTemplates, type MissionTemplateId } from '../lib/gameCatalog'
import type { AdminReactOverviewStage } from '../lib/adminApi'
import { Cuenta, Fila } from './Fila'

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
    <div className="fl-panel">
      <Cuenta>{missionTemplates.length}</Cuenta>
      {stages.length > 0 ? (
        <p className="fl-suelta" data-tono="aviso">
          Usar una plantilla sustituye la ruta que ves ahora. Hasta que pulses Guardar no cambia nada para los jugadores.
        </p>
      ) : null}

      {missionTemplates.map((template) => (
        <Fila key={template.id} titulo={template.title} nota={template.goodFor} valor={`${template.stages.length} nodos`}>
          <p>{template.summary}</p>
          <ol className="fl-orden">
            {template.stages.map((stage) => (
              <li key={`${template.id}-${stage.title}`}>{stage.title}</li>
            ))}
          </ol>
          <div className="fl-acciones">
            <button type="button" className="fl-accion verde" onClick={() => onApplyTemplate(template.id)}>
              Usar plantilla
            </button>
          </div>
        </Fila>
      ))}

      <div className="fl-pie">
        <button type="button" className="fl-accion" onClick={onCreateNode}>
          Añadir nodo
        </button>
      </div>
    </div>
  )
}
