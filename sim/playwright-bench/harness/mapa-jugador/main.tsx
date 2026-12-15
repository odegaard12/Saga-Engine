/**
 * Arnés del mapa del jugador: el MapSurfaceGL REAL con nodos, compañeros y fotos inventados (ruta de 12 nodos, los de
 * antes del `nivel` hechos), sobre teselas inventadas (vite.config.mjs). Se maneja desde `window.__h`; el mapa, con
 * `?depurar-mapa=1`, en `window.__sagaMapa`. Parámetros: `tresd` (0/1), `nivel` (nodo en juego), `fotos` (0/1; 2 = UNA foto de campo en tu sitio; 3 = `nf` fotos en el mismo punto; 4 = 3 fotos en el nodo) y `campo` (1 = en campo abierto).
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

// Escenarios de jugadores (m este, m norte desde TU posicion): `esc=5|6|10` = tu + 4/5/9 compañeros; unos juntos y otros dispersos.
const ESCENARIOS: Record<string, [number, number][]> = {
  '1': [[3, 2]],
  '7': [[3, 2], [-2, 4], [6, -3], [-5, -5], [8, 6]],
  '5': [[3, 2], [-2, 4], [70, 35], [-90, -45]],
  '6': [[2, 3], [-3, 1], [4, -2], [55, -65], [-75, 55]],
  '10': [[2, 3], [-3, 1], [4, -2], [-4, -5], [9, 8], [60, -70], [-80, 60], [140, 20], [-30, -130]],
}
// 14/12: `esc=c2|c5|c10|c15` = N jugadores contigo, todos a 0-10 m de ti (deterministas).
for (const n of [2, 5, 10, 15]) {
  let s = 12345 + n
  const azar = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
  ESCENARIOS['c' + n] = Array.from({ length: n - 1 }, () => {
    const r = 10 * Math.sqrt(azar())
    const a = 2 * Math.PI * azar()
    return [r * Math.cos(a), r * Math.sin(a)] as [number, number]
  })
}
// 14/12 (tarde): con 2, el caso del iPhone: la otra jugadora a 2 m de ti (al noreste).
ESCENARIOS.c2 = [[Math.SQRT2, Math.SQRT2]]
// 15/12: `esc=p05`: uno a 0,5 m de ti y dos a 0,5 m entre sí (cuerpos que no deben meterse uno en otro).
ESCENARIOS.p05 = [[0.5, 0], [3, 3], [3.5, 3]]
const mkOtro =(i: number, lat: number, lon: number) =>
  ({
    user: `otro${i}`,
    display_name: `Otro ${i}`,
    lat,
    lon,
    // 15/12: `ausentes=N`, los N primeros sin señal hace una hora (su última posición).
    presence: i <= Number(q.get('ausentes') || 0) ? 'offline' : 'online',
    status: i <= Number(q.get('ausentes') || 0) ? 'offline' : 'online',
    last_seen: Date.now() / 1000 - (i <= Number(q.get('ausentes') || 0) ? 3600 : 0),
    gps_status: 'ok',
    avatar_url: `/api/player-avatar/otro${i}.svg`,
    character: 'Ch0' + ((i % 4) + 1),
    // 15/12: `mx=1`, todos con su personaje 3D elegido (`parts.mx`); sin él, el de serie por su id (sin elegir).
    ...(q.get('mx') === '1' ? { avatar: { parts: { mx: MX[i % MX.length], top: i % 5, pants: i % 3 } } } : {}),
  }) as any
const MX = ['Ch02', 'Ch08', 'Ch21', 'Ch22', 'Ch26', 'Ch28', 'Ch31', 'Ch37', 'Ch01', 'Ch23']

function App() {
  const [tresD, setTresD] = useState(q.get('tresd') !== '0')
  const [nivel, setNivel] = useState(Number(q.get('nivel') || 4))
  // `campo=1`: en campo abierto, a >100 m de todo nodo (las fotos de campo van sueltas, no en la pila de un nodo).
  const [yo, setYo] = useState(q.get('campo') === '1' ? { lat: LAT - 0.003, lon: LON - 0.003 } : { lat: etapas[4].lat + 0.00008, lon: etapas[4].lon - 0.00008 })
  const esc = ESCENARIOS[q.get('esc') || '']
  const kLon = 111320 * Math.cos((LAT * Math.PI) / 180)
  const otros = (esc || []).map(([e, n], i) => mkOtro(i + 1, yo.lat + n / 111320, yo.lon + e / kLon))
  const fotos =
    q.get('fotos') === '2'
      ? [mkFoto('f1', yo.lat, yo.lon)]
      : q.get('fotos') === '3'
      ? // `fotos=3&nf=N`: N fotos de campo en el MISMO punto (tu sitio): el abanico de `huecoDeFoto`.
        Array.from({ length: Number(q.get('nf') || 6) }, (_, i) => mkFoto(`f${i + 1}`, yo.lat, yo.lon))
      : q.get('fotos') === '4'
      ? // `fotos=4`: 3 fotos en el nodo en juego: la pila de ese nodo (CAPA_FOTOS_PILA).
        [1, 2, 3].map((i) => mkFoto(`f${i}`, etapas[nivel].lat, etapas[nivel].lon))
      : q.get('fotos') === '1'
      ? [mkFoto('f1', yo.lat + 0.00002, yo.lon + 0.00001), mkFoto('f2', yo.lat, yo.lon), mkFoto('f3', etapas[2].lat, etapas[2].lon)]
      : []
  useEffect(() => {
    window.__h = {
      setTresD,
      setNivel,
      setYo,
      estado: () => ({ tresD, nivel }),
      yo: () => yo,
      otros: () => otros.map((o) => ({ user: o.user, lat: o.lat, lon: o.lon })),
      nodos: () => etapas.map((e) => ({ lat: e.lat, lon: e.lon })),
      fotos: () => fotos.map((f) => ({ lat: f.lat, lon: f.lon })),
    }
  }, [tresD, nivel, yo, otros.length])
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
        selfProfile={q.get('yofoto') === '0' ? { user: 'yo', display_name: 'Yo' } : ({ user: 'yo', display_name: 'Yo', avatar_url: '/api/player-avatar/yo.svg' } as any)}
        gpsAccuracy={8}
        otherPlayers={otros}
      />
    </div>
  )
}
createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
