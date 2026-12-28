import { useEffect, useRef, useState } from 'react'
import type { AdminReactOverviewStage } from '../lib/adminApi'
import GuidedNodeEditorFlow from './GuidedNodeEditorFlow'
import type { EstadoGuardado } from './editor/NodeEditorFrame'
import { applyDraftPatch, sameGeometry, withMapGeometry } from '../lib/adminStageDraft'

type NodeDetailDrawerProps = {
  stage: AdminReactOverviewStage
  stages?: AdminReactOverviewStage[]
  onClose: () => void
  onApplyLocal: (stage: AdminReactOverviewStage) => void
  onDeleteLocal: (stage: AdminReactOverviewStage) => void
  onRequestChangeType?: () => void
  estadoGuardado?: EstadoGuardado
  onGuardar?: () => void
}

export default function NodeDetailDrawer({
  stage,
  stages = [],
  onClose,
  onApplyLocal,
  onDeleteLocal,
  onRequestChangeType,
  estadoGuardado,
  onGuardar,
}: NodeDetailDrawerProps) {
  const [draft, setDraft] = useState<AdminReactOverviewStage>(stage)

  // El borrador vive TAMBIÉN en un ref: dos cambios seguidos (antes de que React
  // vuelva a pintar) tienen que partir del último, no de lo que se pintó. Antes
  // cada cambio partía del `draft` capturado al pintar y el segundo pisaba al
  // primero. `liveRef` es el nodo tal y como está AHORA en la vista general, con
  // lo que el mapa haya movido mientras el cajón estaba abierto.
  const draftRef = useRef<AdminReactOverviewStage>(stage)
  const liveRef = useRef<AdminReactOverviewStage>(stage)
  liveRef.current = stage

  function commitDraft(next: AdminReactOverviewStage) {
    draftRef.current = next
    setDraft(next)
  }

  function patchGuidedV3Stage(patch: Record<string, unknown>) {
    // La geometría (lat/lon, moldeado) se toma de la vista viva: si se arrastró
    // el nodo con el cajón abierto, el cambio NO devuelve las coordenadas viejas.
    const next = applyDraftPatch(
      draftRef.current as unknown as Record<string, unknown>,
      liveRef.current as unknown as Record<string, unknown>,
      patch
    ) as unknown as AdminReactOverviewStage

    commitDraft(next)
    onApplyLocal(next)
  }

  // Otro nodo (o el mismo con otro id: al guardar, `local-...` pasa a su id
  // numérico): el borrador empieza de cero desde la vista viva.
  useEffect(() => {
    commitDraft(stage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage.id, stage.index])

  // El mapa movió el nodo o le moldeó el tramo con el cajón abierto: se resincroniza.
  useEffect(() => {
    const actual = draftRef.current as unknown as Record<string, unknown>
    const viva = stage as unknown as Record<string, unknown>
    if (sameGeometry(actual, viva)) return
    commitDraft(withMapGeometry(actual, viva) as unknown as AdminReactOverviewStage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage.lat, stage.lon, stage.route_via, stage.route_track])

  return (
    <div className="admin-drawer-overlay admin-drawer-overlay--nonblocking" role="region">
      <aside
        className="admin-drawer admin-drawer-editable admin-node-editor-redesign admin-node-editor-large-modal admin-guided-v4-shell"
        role="dialog"
        aria-label={`Editor del nodo ${draft.title}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="admin-drawer-body admin-drawer-body--modern admin-guided-v4-body-host">
          <GuidedNodeEditorFlow
            stage={draft}
            onPatch={patchGuidedV3Stage}
            onClose={onClose}
            stages={stages}
            onRequestChangeType={onRequestChangeType}
            estadoGuardado={estadoGuardado}
            onGuardar={onGuardar}
            onDelete={() => {
              if (
                window.confirm(
                  `Eliminar nodo "${draft.title || 'Sin título'}"? Pulsa Guardar después para persistir.`
                )
              ) {
                onDeleteLocal(draft)
              }
            }}
          />
        </div>
      </aside>
    </div>
  )
}
