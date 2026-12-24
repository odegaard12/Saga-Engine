// Arnés de la tienda de ropa real. Los modelos de Mixamo no están en el repo: se sirven en `/assets/avatares/` desde
// `SAGA_AVATAR_DIR` (por defecto `assets_privados/avatares/` de la raíz del repo).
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
const nm = (p) => path.join(frontend, 'node_modules', p)
// `?antes=1`: sin el detalle de cerca (realismo.ts), para comparar.
const antes = {
  name: 'antes',
  enforce: 'pre',
  transform: (codigo, id) =>
    /escenaTienda\.ts/.test(id)
      ? codigo.replace(/^( *)(detalleDeCerca\(|sombraDeEstudio\()/gm, "$1if (!/antes=1/.test(location.search)) $2")
      : null,
}
export default {
  root: aqui,
  base: './',
  plugins: [antes, { name: 'avatares-privados', configureServer: (s) => void s.middlewares.use('/assets/avatares', servirAvatares) }],
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: { '@frontend': path.join(frontend, 'src'), react: nm('react'), 'react-dom': nm('react-dom') },
    dedupe: ['react', 'react-dom', 'three'],
  },
  server: { fs: { allow: [raiz, process.env.SAGA_FRONTEND_RAIZ || raiz] }, port: 8771, strictPort: true },
}
