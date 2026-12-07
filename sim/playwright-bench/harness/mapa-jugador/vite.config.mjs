// Arnés del MAPA DEL JUGADOR (MapSurfaceGL real) con teselas y relieve inventados y con retardo, para ver cómo se
// pinta el terreno al ampliar. Entorno: RETARDO_TESELAS (ms por tesela). Nada sale a internet.
import { createRequire } from 'node:module'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath, pathToFileURL } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const frontend = path.resolve(aqui, '../../../../frontend')
const require = createRequire(pathToFileURL(path.join(frontend, 'package.json')))
const react = require('@vitejs/plugin-react')

const TABLA = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (b) => {
  let c = 0xffffffff
  for (const x of b) c = TABLA[(c ^ x) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function trozo(tipo, datos) {
  const t = Buffer.from(tipo)
  const l = Buffer.alloc(4)
  l.writeUInt32BE(datos.length)
  const c = Buffer.alloc(4)
  c.writeUInt32BE(crc(Buffer.concat([t, datos])))
  return Buffer.concat([l, t, datos, c])
}
function png(lado, pixel) {
  const cab = Buffer.alloc(13)
  cab.writeUInt32BE(lado, 0)
  cab.writeUInt32BE(lado, 4)
  cab[8] = 8
  cab[9] = 2
  const crudo = Buffer.alloc(lado * (lado * 3 + 1))
  for (let y = 0; y < lado; y++) {
    const o = y * (lado * 3 + 1)
    for (let x = 0; x < lado; x++) {
      const [r, g, b] = pixel(x, y)
      crudo[o + 1 + x * 3] = r
      crudo[o + 2 + x * 3] = g
      crudo[o + 3 + x * 3] = b
    }
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', cab), trozo('IDAT', zlib.deflateSync(crudo, { level: 1 })), trozo('IEND', Buffer.alloc(0))])
}
// Un «satélite» inventado: campo con parcelas y caminos (determinista por coordenada del mundo) y un tono distinto por
// nivel de zoom, para ver de qué nivel es cada trozo (una tesela de menor zoom estirada se nota).
function satelite(z, x, y) {
  const lado = 256
  return png(lado, (px, py) => {
    const mundo = ((x * lado + px) / 2 ** z) * 4
    const mundoY = ((y * lado + py) / 2 ** z) * 4
    const parcela = Math.floor(mundo / 6) * 7 + Math.floor(mundoY / 6) * 13
    const v = Math.abs((Math.sin(parcela * 12.9898) * 43758.5453) % 1)
    const base = 90 + v * 60
    const camino = Math.abs(((mundo + mundoY * 0.3) % 40) - 20) < 0.35
    const fino = Math.abs((Math.sin(mundo * 3.1) * Math.cos(mundoY * 2.7) * 12345.6) % 1) * 14
    const tono = (z % 4) * 10
    return camino ? [200, 190, 160] : [Math.max(0, base * 0.55 - tono + fino), Math.min(255, base + tono + fino), Math.max(0, base * 0.4 + fino)]
  })
}
function relieve(z, x, y) {
  const lado = 256
  return png(lado, (px, py) => {
    const wx = (x + px / lado) / 2 ** z
    const wy = (y + py / lado) / 2 ** z
    const h = 300 + 120 * Math.sin(wx * 9000) * Math.cos(wy * 7000) + 60 * Math.sin(wx * 25000 + wy * 18000)
    const t = h + 32768
    return [Math.floor(t / 256), Math.floor(t % 256), Math.floor((t * 256) % 256)]
  })
}

const retardo = Number(process.env.RETARDO_TESELAS || 0)
function teselas(peticion, respuesta, siguiente) {
  const m = /^\/(map-tiles\/2x|dem-tiles)\/(\d+)\/(\d+)\/(\d+)\.png/.exec(peticion.url || '')
  if (!m) return siguiente()
  const [, tipo, z, x, y] = m
  const cuerpo = tipo === 'dem-tiles' ? relieve(+z, +x, +y) : satelite(+z, +x, +y)
  setTimeout(() => {
    respuesta.setHeader('Content-Type', 'image/png')
    respuesta.setHeader('Cache-Control', 'no-store')
    respuesta.end(cuerpo)
  }, retardo)
}

export default {
  root: aqui,
  base: './',
  plugins: [
    (react.default || react)(),
    { name: 'teselas-falsas', configureServer: (s) => void s.middlewares.use(teselas), configurePreviewServer: (s) => void s.middlewares.use(teselas) },
  ],
  resolve: {
    alias: {
      '@frontend': path.join(frontend, 'src'),
      react: path.join(frontend, 'node_modules/react'),
      'react-dom': path.join(frontend, 'node_modules/react-dom'),
      'maplibre-gl': path.join(frontend, 'node_modules', 'maplibre-gl'),
    },
  },
  server: { fs: { allow: [path.resolve(aqui, '../../../..')] } },
  // `vite build` + `vite preview`: el arnés sirve el paquete de producción (el dev de Vite trocea MapLibre distinto y rompe su worker).
  define: { __SAGA_VERSION__: JSON.stringify('arnes') },
  build: { outDir: path.resolve(aqui, '../../out/harness-mapa-jugador'), emptyOutDir: true, minify: false },
}
