/**
 * Arnés de juegos (auditoría 4/12): monta UN minijuego REAL (FamilyRuntimeHost) con el nodo tal y como lo proyecta
 * el servidor (`etapas.json`, generado desde shared/game_registry.json), dentro de un marco como la hoja compacta
 * del jugador. Sin servidor ni misión. `#juego=<id>&lang=es|gl`. `window.__victorias` cuenta los onWin.
 */
import { StrictMode, Suspense, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@frontend/styles/mobile-shell.css'
import '@frontend/mobile-themes.css'
import '@frontend/saga-lenguaje.css'
import '@frontend/player/components/minijuegos-hoja.css'
import { aplicarTema } from '@frontend/shared/tema'
import { FamilyRuntimeHost } from '@frontend/player/minigames/core/FamilyRuntimeHost'
import { resolveStageMinigame } from '@frontend/player/minigames/core/runtime-bridge'
import { construirEvidencia } from '@frontend/player/avance/evidencia'
import { CodigoDeRespaldo } from '@frontend/player/components/CodigoDeRespaldo'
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
;(window as any).__resolverLaberinto = (extra: Record<string, number | string>) => {
  // Misma config que ve el juego: la del nodo (con SU semilla, que la tabla de niveles no trae) más lo del nivel.
  // Con «uno nuevo cada partida» la semilla del juego es `<semilla>-<n.º de partida>`: la primera, 0.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cfg: Record<string, number | string> = { ...(etapa as any).minigame.config, ...extra }
  if (cfg.pattern_mode === 'random_each_game') cfg.maze_seed = `${String(cfg.maze_seed || 'saga-maze')}-0`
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
// `window.__etapa` (puesta antes de cargar): un nodo de una misión de verdad en vez del de serie.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const etapa = (window as any).__etapa || (etapas as any)[id]?.stage
// `&cfg={"nivel":4}`: se mezcla en la config del nodo (los niveles 1-5 y cualquier parámetro suelto).
const cfgExtra = params.get('cfg')
if (etapa && cfgExtra) {
  const extra = JSON.parse(cfgExtra)
  etapa.minigame.config = { ...etapa.minigame.config, ...extra }
  if (etapa.config) etapa.config = { ...etapa.config, ...extra }
}
const r = resolveStageMinigame(etapa)
aplicarTema(params.get('tema'))

// `#lejos=1`: el jugador empieza a ~1 km del nodo; `window.__ponerPos(lat, lon)` lo mueve. `#rechaza=1`: el servidor
// no acepta el primer aviso de «completado» (onWin devuelve false), como un nodo ya hecho o un desfase de reloj.
let rechazos = params.get('rechaza') === '1' ? 1 : 0

function Arnes() {
  const [pos, setPos] = useState({ lat: etapa?.lat, lon: etapa?.lon + (params.get('lejos') === '1' ? 0.012 : 0) })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(window as any).__ponerPos = (lat: number, lon: number) => setPos({ lat, lon })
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
                  if (rechazos > 0) {
                    rechazos -= 1
                    return false
                  }
                  window.__victorias.push(performance.now())
                  // Lo que viajaría al servidor con este avance (el cuerpo de /api/advance lleva además nodo y código).
                  window.__evidencia = JSON.stringify(construirEvidencia({ nodo: etapa.id, code: 'OK', aMano: false }))
                  return true
                }}
                onComezar={() => {
                  window.__comezar += 1
                }}
                onCerrar={() => undefined}
                appPosition={pos}
                appAccuracy={8}
                user={params.get('yo') || 'SIM_01'}
              />
            </Suspense>
          </div>
          <CodigoDeRespaldo className="mg-respaldo" abierto={false} alAlternar={() => undefined} valor="" alCambiar={() => undefined} alEnviar={() => undefined} penalizacionMs={60_000} />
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
