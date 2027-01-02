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
import { CENTRO_TARJETA_PX } from '@frontend/player/components/mapa/cartelDeFoto'
import { tamanoFoto } from '@frontend/player/components/mapa/capas'
import { rectasDeNodos, siluetasDeNodos } from '@frontend/player/components/ocultarTrasNodos'
import { huellasDelHaloM, radioDePeanaM } from '@frontend/player/components/jugadoresEnMapa'
import { alturaVirtualM, ESTATURA_REAL_M, RADIO_CUERPO_M } from '@frontend/player/avatares3d/mixamo/lodAvatares'

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    __h: Record<string, (...args: any[]) => any>
  }
}
const q = new URLSearchParams(location.search)
const LAT = 42.6
const LON = -3.7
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
// 16/12: `vecino=M`: el nodo anterior al nodo en juego, a M metros al este de él (el reparto aparta monedas que se tapan).
if (q.get('vecino') !== null) {
  const ne = Number(q.get('nivel') || 4)
  etapas[ne - 1].lat = etapas[ne].lat
  etapas[ne - 1].lon = etapas[ne].lon + Number(q.get('vecino')) / (111320 * Math.cos((LAT * Math.PI) / 180))
}
// 30/12: `rnodos=e,n;e,n…`: los nodos donde se diga (m desde LAT/LON): para repetir el reparto de una ruta de verdad sin escribirlo aquí.
const pares = (v: string | null): [number, number][] => (v ? v.split(';').map((p) => p.split(',').map(Number) as [number, number]) : [])
const enM = ([e, n]: [number, number]) => ({ lat: LAT + n / 111320, lon: LON + e / (111320 * Math.cos((LAT * Math.PI) / 180)) })
const RNODOS = pares(q.get('rnodos'))
if (RNODOS.length) {
  etapas.length = RNODOS.length
  RNODOS.forEach((p, i) => Object.assign(etapas[i], enM(p)))
}
// 15/12: un paisaje que parezca foto (cielo, sol, montes, ría, orilla y un árbol), no un color plano.
const FOTO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
<defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b8fc9"/><stop offset="0.6" stop-color="#c9dcec"/><stop offset="1" stop-color="#f3e3c4"/></linearGradient>
<linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f7fa6"/><stop offset="1" stop-color="#27506e"/></linearGradient>
<radialGradient id="s"><stop offset="0" stop-color="#fffbe8"/><stop offset="1" stop-color="#fffbe8" stop-opacity="0"/></radialGradient></defs>
<rect width="400" height="300" fill="url(#c)"/><circle cx="300" cy="90" r="60" fill="url(#s)"/><circle cx="300" cy="90" r="16" fill="#fffdf2"/>
<path d="M0 170 L60 128 L120 150 L190 105 L260 145 L330 118 L400 150 L400 190 L0 190Z" fill="#6f8796"/>
<path d="M0 185 L80 150 L150 172 L230 140 L310 170 L400 158 L400 205 L0 205Z" fill="#3f6150"/>
<rect y="200" width="400" height="45" fill="url(#a)"/>
<path d="M0 238 C90 228 170 246 260 236 C320 230 360 240 400 236 L400 300 L0 300Z" fill="#5d7a3a"/>
<path d="M0 262 C120 250 220 272 400 258 L400 300 L0 300Z" fill="#46622b"/>
<rect x="72" y="196" width="7" height="58" fill="#4a3424"/><circle cx="75" cy="186" r="26" fill="#2f4f2a"/><circle cx="60" cy="200" r="16" fill="#355a2f"/><circle cx="92" cy="198" r="17" fill="#2c4a27"/>
<path d="M210 214 l26 0 -4 6 -18 0z" fill="#e9e2d2"/><rect x="221" y="198" width="2" height="16" fill="#e9e2d2"/>
</svg>`)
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
// 15/12 (noche): `esc=fila5` (en fila hacia el norte a 1 m, tú el segundo, el último 0,1 m al este) y `esc=q15` (15 en 2 m).
ESCENARIOS.fila5 = [[0, -1], [0, 1], [0, 2], [0.1, 3]]
ESCENARIOS.q15 = Array.from({ length: 14 }, (_, i) => [Math.cos(i) * 2, Math.sin(i * 1.7) * 2] as [number, number])
// 15/12 (iPhone, 6.12.58): `esc=nodo13&yonodo=1`: tú en el nodo en juego y 13 a 4-12 m alrededor (la siembra de la prueba real).
ESCENARIOS.nodo13 = Array.from({ length: 13 }, (_, i) => {
  const r = 4 + ((i * 5) % 13) * (8 / 12)
  const a = i * 2.39996
  return [r * Math.cos(a), r * Math.sin(a)] as [number, number]
})
ESCENARIOS.nodo4 = ESCENARIOS.nodo13.slice(0, 4)
// 21/12: `esc=siembra7`: la siembra de la prueba real (semilla 21) a 2-12 m de ti; 3 de ellos al sur (iPhone: «todos hacia el norte»).
ESCENARIOS.siembra7 = [[7.7, 4.5], [-5.1, -4.5], [9.7, 2.1], [-6.7, 2.5], [-0.1, -4.4], [0.1, 5.7], [-1.4, -2.3]]
// 16/12: `esc=nodo0`: ajenos a 0-3 m del nodo en juego (con tú en él): dos EXACTAMENTE en su punto y uno a 1 mm; ninguno debe quedar sobre la peana.
ESCENARIOS.nodo0 = [[0, 0], [0, 0], [0.001, 0], [1, 0], [0, -1.5], [-2, 1], [2.5, 2], [-1, -3], [0.5, 0.5]]
// 23/12: `esc=seis&campo=1`: tú en el campo, 4 en el nodo en juego y 2 en el siguiente (iPhone: «un +6 grandísimo, se dividen en 4 y 2»).
{
  const n = Number(q.get('nivel') || 4)
  const k = 111320 * Math.cos((LAT * Math.PI) / 180)
  const en = (i: number, e: number, m: number): [number, number] => [(etapas[i].lon - (LON - 0.003)) * k + e, (etapas[i].lat - (LAT - 0.003)) * 111320 + m]
  ESCENARIOS.seis = [en(n, 5, 3), en(n, -4, 6), en(n, 2, -7), en(n, -8, -3), en(n + 1, 4, 4), en(n + 1, -6, 2)]
}
// 02/01: `mover=4`: todos andando juntos por un camino con curvas (`vel` m/s, `n` personas, un punto de cada compañero cada `cada` s y tú cada uno, con un GPS
// que falla unos metros); los tres primeros se paran entre los segundos 40 y 75. El camino es el trazado del segundo nodo: el mapa los lleva por él.
const EN_GRUPO = q.get('mover') === '4'
// `llega=<m>`: el nodo está a esos metros y todos se van parando en él. `desvia=<m>`: a esos metros tú coges mal el cruce y te vas hacia el sur.
const LLEGA = Number(q.get('llega') || 300)
const caminoDeGrupo = (s: number): [number, number] => [s, 25 * Math.sin(s / 40)]
if (EN_GRUPO) {
  etapas[0] = { ...etapas[0], ...enM(caminoDeGrupo(-60)) }
  etapas[1] = { ...etapas[1], ...enM(caminoDeGrupo(LLEGA)), route_track: Array.from({ length: 121 }, (_, i) => { const p = enM(caminoDeGrupo(-60 + i * 3)); return [p.lat, p.lon] }) }
  etapas.length = 2
}
const puestoEnGrupo = (i: number, t: number) => {
  const v = Number(q.get('vel') || 1.1), cada = i ? Number(q.get('cada') || 30) : 1
  const visto = i ? Math.max(0, Math.floor((t + (i * 7.3) % cada) / cada) * cada - ((i * 7.3) % cada)) : Math.floor(t)
  const anda = i >= 1 && i <= 3 ? Math.min(visto, 40) + Math.max(0, visto - 75) : visto
  const c = caminoDeGrupo(Math.min(v * anda - i * 1.5, LLEGA - 5 + ((i * 3) % 8)))
  const fuera = i ? 0 : Math.max(0, v * anda - Number(q.get('desvia') || Infinity))
  const azar = (k: number) => { const x = Math.sin(k * 127.1 + i * 311.7) * 43758.5453; return (x - Math.floor(x) - 0.5) * 6 }
  return enM([c[0] - fuera + azar(visto), c[1] - fuera + (i % 3) - 1 + azar(visto + 0.5)])
}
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
    // 23/12: `mxs=Ch08,Ch37`: sólo esos cuerpos, cada uno de un color; `orig=1`: con su ropa de serie; `puesto=espalda:coroza,manoD:sacho`: con eso puesto.
    ...(q.get('mxs') ? { avatar: { parts: { mx: q.get('mxs')!.split(',')[i % q.get('mxs')!.split(',').length], top: [9, 18, 3, 19, 12, 17, 4, 1][i % 8], pants: [10, 6, 2, 11][i % 4], hair: [0, 1, 0, 3][i % 4], ...(q.get('orig') === '1' ? { top: 21, pants: 21, hair: 8 } : {}), ...(q.get('puesto') ? Object.fromEntries(q.get('puesto')!.split(',').map((x) => x.split(':'))) : {}), ...(q.get('est') ? { est: Number(q.get('est')) } : {}) } } } : q.get('mx') === '1' ? { avatar: { parts: { mx: MX[i % MX.length], top: i % 5, pants: i % 3 } } } : {}),
  }) as any
const MX = ['Ch02', 'Ch08', 'Ch21', 'Ch22', 'Ch26', 'Ch28', 'Ch31', 'Ch37', 'Ch01', 'Ch23']

/**
 * 14/12: `cuerpos=1`: CUERPOS SUSTITUTOS. Los GLB de Mixamo no están en git (assets_privados/avatares vacío), así que el banco no pinta cuerpos 3D.
 * Esta capa pinta, en el MISMO hueco que la capa three.js (justo debajo de la celebración, encima de los símbolos de jugador) y sólo donde la vista
 * enseña cuerpos (vista 3D y z >= ZOOM_MINIMO_AVATARES), una caja de pie con la medida de un Mixamo (1,75 m de alto normalizado en motor/stage.ts,
 * ~0,6 m de ancho con los brazos, ~0,35 m de fondo) escalada a `alturaVirtualM` como el cuerpo real, y su aro (radio 0,52 m del tuyo, capaAvatares).
 * Va en cada jugador pintado (retrato o el tuyo; no en los grupos «×N», que no llevan cuerpo). Opaca y sin profundidad: la real se vuelca igual.
 */
function cuerposSustitutos(mapa: any, alturaVirtualM: (z: number, lat: number) => number, MercatorCoordinate: any) {
  let prog: WebGLProgram | null = null
  let buf: WebGLBuffer | null = null
  let sitios: [number, number][] = []
  const leer = () => {
    try {
      sitios = mapa
        .queryRenderedFeatures({ layers: ['saga-jugador-capa', 'saga-otros-capa'].filter((l) => mapa.getLayer(l)) })
        .filter((f: any) => !String(f.properties?.icono || '').startsWith('otros-grupo'))
        .map((f: any) => f.geometry.coordinates as [number, number])
    } catch {
      sitios = []
    }
  }
  const reloj = window.setInterval(() => (leer(), mapa.triggerRepaint()), 150)
  return {
    id: 'banco-cuerpos',
    type: 'custom',
    renderingMode: '2d',
    onAdd(_m: any, gl: WebGL2RenderingContext) {
      const sh = (t: number, src: string) => {
        const s = gl.createShader(t)!
        gl.shaderSource(s, src)
        gl.compileShader(s)
        return s
      }
      prog = gl.createProgram()!
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec4 p; attribute vec4 c; varying vec4 v; void main(){ gl_Position = p; v = c; }'))
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec4 v; void main(){ gl_FragColor = v; }'))
      gl.linkProgram(prog)
      buf = gl.createBuffer()
    },
    onRemove() {
      window.clearInterval(reloj)
    },
    render(gl: WebGL2RenderingContext, args: any) {
      const z = mapa.getZoom()
      const tresD = (window as any).__h?.estado?.().tresD
      if (!prog || !tresD || z < 16 || !sitios.length) return
      const M: ArrayLike<number> = args?.defaultProjectionData?.mainMatrix ?? args
      const H = alturaVirtualM(z, 42.6)
      const datos: number[] = []
      const v = (x: number, y: number, zz: number, col: number[]) => {
        const cx = M[0] * x + M[4] * y + M[8] * zz + M[12]
        const cy = M[1] * x + M[5] * y + M[9] * zz + M[13]
        const cz = M[2] * x + M[6] * y + M[10] * zz + M[14]
        const cw = M[3] * x + M[7] * y + M[11] * zz + M[15]
        datos.push(cx, cy, cz, cw, ...col)
      }
      const cuerpo = [0.18, 0.2, 0.55, 1]
      const aro = [0.1, 0.45, 0.95, 0.75]
      for (const [lon, lat] of sitios) {
        const c = MercatorCoordinate.fromLngLat([lon, lat], 0)
        const u = c.meterInMercatorCoordinateUnits() * (H / 1.75)
        const [w, d, h] = [0.3 * u, 0.175 * u, 1.75 * u]
        // El suelo con el relieve del banco (como capaAvatares: `queryTerrainElevation`).
        const z0 = (Number(mapa.queryTerrainElevation?.([lon, lat])) || 0) * c.meterInMercatorCoordinateUnits()
        // El aro (anillo de 0,40 a 0,52 m) en el suelo.
        for (let i = 0; i < 32; i++) {
          const a0 = (i / 32) * 2 * Math.PI
          const a1 = ((i + 1) / 32) * 2 * Math.PI
          const P = (a: number, r: number): [number, number] => [c.x + Math.cos(a) * r * u, c.y + Math.sin(a) * r * u]
          const q = [P(a0, 0.4), P(a0, 0.52), P(a1, 0.52), P(a1, 0.4)]
          for (const k of [0, 1, 2, 0, 2, 3]) v(q[k][0], q[k][1], z0, aro)
        }
        // La caja de pie (6 caras).
        const X = [c.x - w, c.x + w]
        const Y = [c.y - d, c.y + d]
        const Z = [z0, z0 + h]
        const esq = (i: number, j: number, k: number) => [X[i], Y[j], Z[k]] as const
        const caras = [
          [esq(0, 0, 0), esq(1, 0, 0), esq(1, 0, 1), esq(0, 0, 1)],
          [esq(0, 1, 0), esq(1, 1, 0), esq(1, 1, 1), esq(0, 1, 1)],
          [esq(0, 0, 0), esq(0, 1, 0), esq(0, 1, 1), esq(0, 0, 1)],
          [esq(1, 0, 0), esq(1, 1, 0), esq(1, 1, 1), esq(1, 0, 1)],
          [esq(0, 0, 1), esq(1, 0, 1), esq(1, 1, 1), esq(0, 1, 1)],
          [esq(0, 0, 0), esq(1, 0, 0), esq(1, 1, 0), esq(0, 1, 0)],
        ]
        for (const q of caras) for (const k of [0, 1, 2, 0, 2, 3]) v(q[k][0], q[k][1], q[k][2], cuerpo)
      }
      gl.bindVertexArray(null)
      gl.useProgram(prog)
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.disable(gl.STENCIL_TEST)
      gl.disable(gl.SCISSOR_TEST)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(datos), gl.STREAM_DRAW)
      const lp = gl.getAttribLocation(prog, 'p')
      const lc = gl.getAttribLocation(prog, 'c')
      gl.enableVertexAttribArray(lp)
      gl.enableVertexAttribArray(lc)
      gl.vertexAttribPointer(lp, 4, gl.FLOAT, false, 32, 0)
      gl.vertexAttribPointer(lc, 4, gl.FLOAT, false, 32, 16)
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.CULL_FACE)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      gl.drawArrays(gl.TRIANGLES, 0, datos.length / 8)
    },
  }
}
if (q.get('cuerpos') === '1') {
  void Promise.all([import('@frontend/player/avatares3d/mixamo/lodAvatares'), import('maplibre-gl')]).then(([L, ml]) => {
    // Si el estilo se rehace, la capa se va con él: se repone (como `aplicarCapaAvatares`).
    window.setInterval(() => {
      const mapa = (window as any).__sagaMapa
      if (!mapa || !mapa.getLayer('saga-celebracion-onda') || mapa.getLayer('banco-cuerpos')) return
      try {
        mapa.addLayer(cuerposSustitutos(mapa, L.alturaVirtualM, (ml as any).MercatorCoordinate ?? (ml as any).default.MercatorCoordinate), 'saga-celebracion-onda')
      } catch (e) {
        console.error('banco-cuerpos', String(e))
      }
    }, 300)
  }).catch((e) => console.error('banco-cuerpos', String(e)))
}

let guardadas: typeof siluetasDeNodos = []
function App() {
  const [tresD, setTresD] = useState(q.get('tresd') !== '0')
  const [nivel, setNivel] = useState(Number(q.get('nivel') || 4))
  // `campo=1`: en campo abierto, a >100 m de todo nodo (las fotos de campo van sueltas, no en la pila de un nodo).
  // 16/12: `dentro=M`: tú a M metros al sudoeste del nodo en juego (dentro de su radio de 30 m; 0 = encima de su coordenada).
  const dentro = q.get('dentro')
  const [yo, setYo] = useState(
    dentro !== null
      ? { lat: etapas[nivel].lat - (Number(dentro) * 0.7071) / 111320, lon: etapas[nivel].lon - (Number(dentro) * 0.7071) / (111320 * Math.cos((LAT * Math.PI) / 180)) }
      : q.get('ryo')
      ? enM(pares(q.get('ryo'))[0]) // 30/12: `ryo=e,n`: tú, y `rgente=e,n;…` los demás (m desde LAT/LON)
      : q.get('campo') === '1'
        ? { lat: LAT - 0.003, lon: LON - 0.003 }
        : q.get('yonodo') === '1'
          ? { lat: etapas[nivel].lat, lon: etapas[nivel].lon }
          : { lat: etapas[Math.min(4, etapas.length - 1)].lat + 0.00008, lon: etapas[Math.min(4, etapas.length - 1)].lon - 0.00008 }
  )
  const esc = (ESCENARIOS[q.get('esc') || ''] || []).slice(0, Number(q.get('n') || 99))
  const kLon = 111320 * Math.cos((LAT * Math.PI) / 180)
  // 15/12: `mover=1`: cada uno anda a 0,5 m/s (ida y vuelta de ±5 m en su propio rumbo), con la posición nueva cada 250 ms (como el GPS).
  const [t, setT] = useState(0)
  // 16/12: los botones de cámara del juego (centrar en mí / ver la ruta) y «seguirme», para medir la trayectoria de la cámara.
  const [seguir, setSeguir] = useState(q.get('seguir') !== '0')
  const [foco, setFoco] = useState<{ target: 'player' | 'route'; token: number } | null>(null)
  useEffect(() => {
    if (!q.get('mover')) return
    const t0 = performance.now()
    // `mover=2`: el reloj empieza cuando el guion pone `window.__anda` (la carga tarda lo que quiere).
    const desde = () => (Number(q.get('mover')) >= 2 ? ((window as any).__anda ?? performance.now()) : t0)
    const reloj = window.setInterval(() => setT((performance.now() - desde()) / 1000), 250)
    return () => window.clearInterval(reloj)
  }, [])
  // 01/01: cuántos nodos llevan los demás (`__h.setHechos(n)`): al subir uno, sus personajes lo festejan.
  const [hechos, setHechos] = useState(4)
  const rgente = pares(q.get('rgente')).map((p, i) => { const s = enM(p), d = q.get('mover') === '3' ? Math.min(0, 1.7 * t - 30) : 0, r = (i * 2.4) % (2 * Math.PI); return mkOtro(i + 1, s.lat + (d * Math.cos(r)) / 111320, s.lon + (d * Math.sin(r)) / kLon) })
  const yoAhora = EN_GRUPO ? puestoEnGrupo(0, t) : yo
  const enGrupo = EN_GRUPO ? Array.from({ length: Number(q.get('n') || 8) - 1 }, (_, i) => { const p = puestoEnGrupo(i + 1, t); return mkOtro(i + 1, p.lat, p.lon) }) : []
  const otros = (enGrupo.length ? enGrupo : rgente.length ? rgente : esc.map(([e, n], i) => {
    const rumbo = (i * 2.4) % (2 * Math.PI)
    // 5 m x 0,1 rad/s = 0,5 m/s de pico. 24/12, `mover=2`: andan 30 m (más que los 12 de la banda muerta) y se paran, para ver los gestos de al pararse. 28/12, `mover=3`: al revés, vienen de 30 m y se paran en su sitio, juntos.
    const d = q.get('mover') === '2' ? Math.min(30, Math.max(0, 1.7 * t)) : q.get('mover') === '3' ? Math.min(0, 1.7 * t - 30) : 5 * Math.sin(0.1 * t + i)
    return mkOtro(i + 1, yo.lat + (n + d * Math.cos(rumbo)) / 111320, yo.lon + (e + d * Math.sin(rumbo)) / kLon)
  })).map((o) => ({ ...o, level: hechos }))
  const fotos =
    q.get('fotos') === '2'
      ? // n=M: la foto M metros al norte de ti (0 = en tu sitio exacto).
        [mkFoto('f1', yo.lat + Number(q.get('fn') || 0) / 111320, yo.lon)]
      : q.get('fotos') === '5'
      ? // 14/12: `fotos=5`: UNA foto de campo a 500 m al este de ti, sin nadie cerca.
        [mkFoto('f1', yo.lat, yo.lon + 500 / kLon)]
      : q.get('fotos') === '3'
      ? // `fotos=3&nf=N`: N fotos de campo en el MISMO punto (tu sitio): el abanico de `huecoDeFoto`.
        Array.from({ length: Number(q.get('nf') || 6) }, (_, i) => mkFoto(`f${i + 1}`, yo.lat, yo.lon))
      : q.get('fotos') === '4'
      ? // `fotos=4`: 3 fotos en el nodo en juego: la pila de ese nodo (una chincheta más en CAPA_FOTOS).
        [1, 2, 3].map((i) => mkFoto(`f${i}`, etapas[nivel].lat, etapas[nivel].lon))
      : q.get('fotos') === '1'
      ? [mkFoto('f1', yo.lat + 0.00002, yo.lon + 0.00001), mkFoto('f2', yo.lat, yo.lon), mkFoto('f3', etapas[2].lat, etapas[2].lon)]
      : []
  useEffect(() => {
    window.__h = {
      setTresD,
      setNivel,
      setHechos,
      setYo,
      setSeguir,
      centrar: () => { setSeguir(true); setFoco({ target: 'player', token: Date.now() }) },
      verRuta: () => { setSeguir(false); setFoco({ target: 'route', token: Date.now() }) },
      estado: () => ({ tresD, nivel }),
      yo: () => yoAhora,
      otros: () => otros.map((o) => ({ user: o.user, lat: o.lat, lon: o.lon })),
      nodos: () => etapas.map((e) => ({ lat: e.lat, lon: e.lon })),
      fotos: () => fotos.map((f) => ({ lat: f.lat, lon: f.lon })),
      foto: () => (fotos[0] ? { lat: fotos[0].lat, lon: fotos[0].lon } : null),
      // 15/12: el centro de la tarjeta respecto a su punta con el tallo de `largo` (px a tamaño 1) y su tamaño por zoom.
      // 16/12: el banco de la silueta del nodo en la profundidad: quitarla/ponerla y las medidas del cuerpo (altura virtual, radio).
      // uno vacío: con la lista vacía la capa no avisa a las siluetas y las mallas se quedan como estaban
      rectas: () => rectasDeNodos.map((r) => ({ ...r })),
      quitarSiluetas: () => { guardadas = siluetasDeNodos.splice(0, siluetasDeNodos.length, { lat: 0, lon: 0, props: {} }); return guardadas.length },
      ponerSiluetas: () => { siluetasDeNodos.splice(0, siluetasDeNodos.length, ...guardadas); return siluetasDeNodos.length },
      medidasCuerpo: (z: number, lat: number) => ({ alto: alturaVirtualM(z, lat), estatura: ESTATURA_REAL_M, radio: RADIO_CUERPO_M }),
      // 16/12: la peana del nodo a este zoom (m del suelo: `podio`), el aro de un cuerpo y lo que pisan sus pies.
      medidasPeana: (z: number, lat: number) => ({ ...huellasDelHaloM(z, lat), peana: radioDePeanaM(z, lat) }),
      centroTarjeta: () => CENTRO_TARJETA_PX,
      tamanoFoto,
    }
  }, [tresD, nivel, yo, otros.length, t])
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <MapSurfaceGL
        currentStage={etapas[q.get('ajeno') === '1' ? nivel + 1 : nivel]}
        missionStages={etapas}
        currentLevel={nivel}
        playerPosition={yoAhora}
        followPlayer={seguir}
        focusRequest={foco}
        onUserMapMove={() => setSeguir(false)}
        initialCenter={yo}
        tresD={tresD}
        onTresD={setTresD}
        fieldProofs={fotos}
        onOpenFieldProofs={(abiertas) => Object.assign(window, { __fotosAbiertas: abiertas.map((f) => f.id) })}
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
