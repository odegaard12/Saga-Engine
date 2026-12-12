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
import { generateTiltMaze, nextTiltMazeCell, type TiltDirection } from '@frontend/shared/tiltMaze'
import etapas from './etapas.json'

declare global {
  interface Window {
    __victorias: number[]
    __comezar: number
    __evidencia: string
  }
}
// Resolutor del laberinto (para el banco de jugar-juegos): la ruta de teclas que recoge las llaves en orden y llega a
// la meta sin caer en agujeros. Usa el mismo generador que el juego.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(window as any).__resolverLaberinto = (cfg: Record<string, number | string>) => {
  const n = (v: unknown, d: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d))
  const topePasos = Math.max(1, Math.floor((n(cfg.time_limit_s, 75, 20, 180) - 20) / 1.3))
  const maze = generateTiltMaze({
    rows: n(cfg.grid_rows, 9, 5, 25),
    cols: n(cfg.grid_cols, 9, 5, 25),
    seed: String(cfg.maze_seed || 'saga-maze'),
    holeCount: n(cfg.hole_count, 4, 0, 18),
    collectibleCount: n(cfg.collectible_count, 2, 0, 6),
    maxPasos: topePasos,
  })
  const holes = new Set(maze.holes)
  const keys = maze.collectibles
  const dirs: TiltDirection[] = ['up', 'right', 'down', 'left']
  const clave = (c: number, k: number) => c * 10 + k
  const prev = new Map<number, [number, TiltDirection]>()
  const q: [number, number][] = [[maze.start, 0]]
  prev.set(clave(maze.start, 0), [-1, 'up'])
  while (q.length) {
    const [c, k] = q.shift()!
    if (c === maze.goal && k === keys.length) {
      const out: TiltDirection[] = []
      let cur = clave(c, k)
      while (prev.get(cur)![0] !== -1) {
        out.unshift(prev.get(cur)![1])
        cur = prev.get(cur)![0]
      }
      return out
    }
    for (const d of dirs) {
      const nx = nextTiltMazeCell(maze, c, d)
      if (nx === null || holes.has(nx)) continue
      const nk = nx === keys[k] ? k + 1 : k
      if (!prev.has(clave(nx, nk))) {
        prev.set(clave(nx, nk), [clave(c, k), d])
        q.push([nx, nk])
      }
    }
  }
  return null
}
window.__victorias = []
window.__comezar = 0
window.__evidencia = ''

const params = new URLSearchParams(location.hash.slice(1))
const id = params.get('juego') || 'logic_circuit'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const etapa = (etapas as any)[id]?.stage
// `&cfg={"nivel":4}`: se mezcla en la config del nodo (los niveles 1-5 y cualquier parámetro suelto).
const cfgExtra = params.get('cfg')
if (etapa && cfgExtra) {
  const extra = JSON.parse(cfgExtra)
  etapa.minigame.config = { ...etapa.minigame.config, ...extra }
  if (etapa.config) etapa.config = { ...etapa.config, ...extra }
}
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
