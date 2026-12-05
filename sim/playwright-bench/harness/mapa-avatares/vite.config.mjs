// Construye el arnés de rendimiento de los avatares del mapa: la capa three.js REAL (nodosTresD + capaAvatares) sobre
// un mapa MapLibre sin teselas, con N jugadores inventados. Se lanza desde `scenarios/rendimiento-avatares.mjs`.
// Los modelos de Mixamo NO están en el repo: se sirven en `/assets/avatares/` desde `SAGA_AVATAR_DIR` (por defecto
// `assets_privados/avatares/` en la raíz del repo), igual que el servidor.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const raiz = path.resolve(aqui, '../../../..')
const frontend = path.join(raiz, 'frontend')
const avatares = process.env.SAGA_AVATAR_DIR || path.join(raiz, 'assets_privados', 'avatares')

const TIPOS = { '.glb': 'model/gltf-binary', '.webp': 'image/webp' }
function servirAvatares(peticion, respuesta, siguiente) {
  const nombre = decodeURIComponent((peticion.url || '').split('?')[0]).replace(/^\/+/, '')
  const fichero = path.join(avatares, path.basename(nombre))
  if (!nombre || !fs.existsSync(fichero)) return siguiente()
  respuesta.setHeader('Content-Type', TIPOS[path.extname(fichero)] || 'application/octet-stream')
  respuesta.setHeader('Cache-Control', 'no-store')
  fs.createReadStream(fichero).pipe(respuesta)
}

export default {
  root: aqui,
  base: './',
  plugins: [
    {
      name: 'avatares-privados',
      configureServer: (s) => void s.middlewares.use('/assets/avatares', servirAvatares),
      configurePreviewServer: (s) => void s.middlewares.use('/assets/avatares', servirAvatares),
    },
  ],
  resolve: {
    alias: {
      '@frontend': path.join(frontend, 'src'),
      // El arnés no tiene node_modules propios: MapLibre sale del de frontend/ (three lo encuentran solos sus módulos).
      'maplibre-gl': path.join(frontend, 'node_modules', 'maplibre-gl'),
    },
  },
  server: { fs: { allow: [raiz] } },
  build: {
    outDir: path.resolve(aqui, '../../out/harness-mapa-avatares'),
    emptyOutDir: true,
  },
}
