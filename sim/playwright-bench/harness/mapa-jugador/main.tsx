/**
 * Arnés del mapa del jugador: el MapSurfaceGL REAL con nodos, compañeros y fotos inventados (ruta de 12 nodos, los de
 * antes del `nivel` hechos), sobre teselas inventadas (vite.config.mjs). Se maneja desde `window.__h`; el mapa, con
 * `?depurar-mapa=1`, en `window.__sagaMapa`. Parámetros: `tresd` (0/1), `nivel` (nodo en juego), `fotos` (0/1).
 */
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@frontend/styles/mobile-shell.css'
import '@frontend/mobile-themes.css'
import { MapSurfaceGL } from '@frontend/player/components/MapSurfaceGL'

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    __h: Record<string, (...args: any[]) => any>
  }
}
const q = new URLSearchParams(location.search)
const LAT = 42.6
const LON = -8.7
const tipos = ['checkpoint', 'qr', 'minijuego', 'coleccionable']
const etapas = Array.from({ length: 12 }, (_, i) => ({
  id: i + 1,
  title: `Nodo ${i + 1}`,
  lat: LAT + i * 0.00045 * (i % 2 ? 1 : 0.6) + 0.0002 * Math.sin(i),
  lon: LON + i * 0.0007,
  radius: 30,
  kind: tipos[i % 4],
  type: tipos[i % 4],
})) as any[]
const FOTO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150"><rect width="200" height="150" fill="#c2410c"/></svg>')
const mkFoto = (id: string, lat: number, lon: number) =>
  ({ id, user: 'u', display_name: 'U', stage_id: '1', lat, lon, image_url: FOTO, thumbnail_url: FOTO, created_at: Date.now(), visibility: 'team', status: 'ok' }) as any

function App() {
  const [tresD, setTresD] = useState(q.get('tresd') !== '0')
  const [nivel, setNivel] = useState(Number(q.get('nivel') || 4))
  const [yo, setYo] = useState({ lat: etapas[4].lat + 0.00008, lon: etapas[4].lon - 0.00008 })
  const fotos =
    q.get('fotos') === '1'
      ? [mkFoto('f1', yo.lat + 0.00002, yo.lon + 0.00001), mkFoto('f2', yo.lat, yo.lon), mkFoto('f3', etapas[2].lat, etapas[2].lon)]
      : []
  useEffect(() => {
    window.__h = { setTresD, setNivel, setYo, estado: () => ({ tresD, nivel }) }
  }, [tresD, nivel])
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <MapSurfaceGL
        currentStage={etapas[nivel]}
        missionStages={etapas}
        currentLevel={nivel}
        playerPosition={yo}
        initialCenter={yo}
        tresD={tresD}
        onTresD={setTresD}
        fieldProofs={fotos}
        selfProfile={{ user: 'yo', display_name: 'Yo' }}
        gpsAccuracy={8}
        otherPlayers={[]}
      />
    </div>
  )
}
createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
