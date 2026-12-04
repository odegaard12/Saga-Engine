/**
 * Arnés de juegos (auditoría 4/12): monta UN minijuego REAL (FamilyRuntimeHost) con el nodo tal y como lo proyecta
 * el servidor (`etapas.json`, generado desde shared/game_registry.json), dentro de un marco como la hoja compacta
 * del jugador. Sin servidor ni misión. `#juego=<id>&lang=es|gl`. `window.__victorias` cuenta los onWin.
 */
import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@frontend/styles/mobile-shell.css'
import '@frontend/mobile-themes.css'
import '@frontend/saga-lenguaje.css'
import '@frontend/player/components/minijuegos-hoja.css'
import { aplicarTema } from '@frontend/shared/tema'
import { FamilyRuntimeHost } from '@frontend/player/minigames/core/FamilyRuntimeHost'
import { resolveStageMinigame } from '@frontend/player/minigames/core/runtime-bridge'
import { construirEvidencia } from '@frontend/player/avance/evidencia'
import etapas from './etapas.json'

declare global {
  interface Window {
    __victorias: number[]
    __comezar: number
    __evidencia: string
  }
}
window.__victorias = []
window.__comezar = 0
window.__evidencia = ''

const params = new URLSearchParams(location.hash.slice(1))
const id = params.get('juego') || 'logic_circuit'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const etapa = (etapas as any)[id]?.stage
const r = resolveStageMinigame(etapa)
aplicarTema(null)

function Arnes() {
  if (!r) return <p style={{ color: '#fff' }}>sin juego: {id}</p>
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'linear-gradient(#16304f,#0b1324)' }}>
      {/* Mismas clases que InteractionSheet en modo juego: minijuegos-hoja.css las retoca (hoja inferior C). */}
      <div
        className="mg-capa"
        data-hoja=""
        style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 10 }}
      >
        <div data-saga-anim="interaccion-fondo" style={{ position: 'absolute', inset: 0, background: 'rgba(var(--theme-ink-deep), .8)' }} />
        <section
          className="mg-hoja"
          data-testid="hoja"
          style={{
            position: 'relative',
            width: 'min(100%, 1080px)',
            maxHeight: 'calc(100dvh - 20px)',
            overflowX: 'hidden',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            borderRadius: 'var(--theme-radius-panel)',
            color: 'var(--a-texto, #f8fafc)',
          }}
        >
          <div className="mg-barra" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, padding: '0 2px 8px' }}>
            <div className="mg-reloj" style={{ marginRight: 'auto', display: 'flex', alignItems: 'center', height: 38 }}>
              00:00
            </div>
            <button type="button" className="mg-btn saga-toque" style={{ width: 38, height: 38 }} aria-label="guía">
              ?
            </button>
            <button type="button" className="mg-btn saga-toque saga-toque-cierre" style={{ width: 38, height: 38 }} aria-label="cerrar">
              ×
            </button>
          </div>
          <div className="mg-juego" data-testid="juego" style={{ position: 'relative' }}>
            <Suspense fallback={null}>
              <FamilyRuntimeHost
                resolved={r.resolved}
                stage={etapa}
                helperText=""
                submitting={false}
                onWin={async () => {
                  window.__victorias.push(performance.now())
                  // Lo que viajaría al servidor con este avance (el cuerpo de /api/advance lleva además nodo y código).
                  window.__evidencia = JSON.stringify(construirEvidencia({ nodo: etapa.id, code: 'OK', aMano: false }))
                  return true
                }}
                onComezar={() => {
                  window.__comezar += 1
                }}
                onCerrar={() => undefined}
                appPosition={{ lat: etapa.lat, lon: etapa.lon }}
                appAccuracy={8}
                user="SIM_01"
              />
            </Suspense>
          </div>
        </section>
      </div>
    </div>
  )
}

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <Arnes />
  </StrictMode>
)
