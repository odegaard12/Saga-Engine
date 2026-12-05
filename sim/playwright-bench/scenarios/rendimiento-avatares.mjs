// Rendimiento de los avatares 3D del mapa con un móvil simulado (CPU ×4, 412×860 a densidad 2, GPU de verdad).
//
//   node scenarios/rendimiento-avatares.mjs            # 1, 5 y 15 jugadores, andando y quietos
//   CASOS=15:andando SEGUNDOS=6 node scenarios/rendimiento-avatares.mjs
//   FOTOS=1 ...                                         # deja la imagen del lienzo de cada caso en out/
//
// Construye `harness/mapa-avatares` (la capa REAL de nodosTresD + capaAvatares sobre un MapLibre sin teselas), la sirve
// con `vite preview` y, por cada caso, mide durante SEGUNDOS: fotogramas por segundo del mapa, milisegundos por
// fotograma de la capa (colocar, animar y pintar con three.js), tiempo de CPU del hilo principal, llamadas de dibujo y
// memoria. Después, lo que pasa sin que nadie se mueva y con la pestaña oculta: lo ideal es que deje de pintar.
// Los modelos salen de SAGA_AVATAR_DIR (ver el vite.config.mjs del arnés). Un solo navegador, y se cierra al acabar.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const banco = path.resolve(aqui, '..')
const frontend = path.resolve(banco, '../../frontend')
const require = createRequire(pathToFileURL(path.join(frontend, 'package.json')))
const vite = await import(pathToFileURL(require.resolve('vite')).href)
const config = path.join(banco, 'harness/mapa-avatares/vite.config.mjs')
const SEGUNDOS = Number(process.env.SEGUNDOS || 8)
const CPU = Number(process.env.CPU || 4)
const CASOS = (process.env.CASOS || '1:andando,5:andando,15:andando,15:quietos').split(',').map((c) => {
  const [n, modo] = c.split(':')
  return { n: Number(n), modo: modo || 'andando' }
})
const salida = path.join(banco, 'out/rendimiento-avatares')
fs.mkdirSync(salida, { recursive: true })
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms))
// Nunca más de 10 minutos con el navegador abierto (PC compartido).
const tope = setTimeout(() => {
  console.error('TIEMPO AGOTADO')
  process.exit(2)
}, 10 * 60 * 1000)

await vite.build({ configFile: config, logLevel: 'warn' })
const servidor = await vite.preview({ configFile: config, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'warn' })
const base = servidor.resolvedUrls.local[0]

const navegador = await chromium.launch({
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info'],
})
const resultados = []
try {
  for (const caso of CASOS) {
    const ctx = await navegador.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const p = await ctx.newPage()
    const errores = []
    p.on('pageerror', (e) => errores.push(e.message.slice(0, 160)))
    let bytes = 0
    p.on('response', async (r) => {
      if (!r.url().includes('/assets/avatares/')) return
      bytes += Number(r.headers()['content-length'] || 0) || (await r.body().catch(() => Buffer.alloc(0))).length
    })
    const cdp = await ctx.newCDPSession(p)
    await cdp.send('Performance.enable')
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
    await p.goto(`${base}?n=${caso.n}&modo=${caso.modo}`)
    await p.waitForFunction((n) => window.__h?.listo() && window.__h.visibles() >= n, caso.n, { timeout: 180000 })
    await esperar(4000)
    const cpu = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
    // Con todos quietos la capa se para enseguida: para medir su coste por fotograma, que anden primero.
    if (caso.modo === 'quietos') await p.evaluate(() => window.__h.modo('andando'))
    await esperar(1500)
    const c0 = await cpu()
    await p.evaluate(() => window.__h.reiniciar())
    await esperar(SEGUNDOS * 1000)
    const activo = await p.evaluate(() => window.__h.leer())
    const c1 = await cpu()
    activo.cpuHiloPrincipal = (c1.TaskDuration - c0.TaskDuration) / (c1.Timestamp - c0.Timestamp)
    activo.cpuScript = (c1.ScriptDuration - c0.ScriptDuration) / (c1.Timestamp - c0.Timestamp)
    const r = { caso: `${caso.n}:${caso.modo}`, bytesAvatares: bytes, cargasMs: await p.evaluate(() => window.__h.cargas()), calidad: await p.evaluate(() => window.__h.comp.calidad()), activo }
    if (process.env.FOTOS) {
      const datos = await p.evaluate(() => window.__h.foto())
      fs.writeFileSync(path.join(salida, `${caso.n}-${caso.modo}.png`), Buffer.from(datos.split(',')[1], 'base64'))
    }
    if (caso.modo === 'quietos') {
      // Se paran todos: los primeros 6 s puede seguir a ritmo bajo (fundidos, el último paso); después, nada.
      await p.evaluate(() => window.__h.modo('quietos'))
      await esperar(6000)
      const q0 = await cpu()
      await p.evaluate(() => window.__h.reiniciar())
      await esperar(SEGUNDOS * 1000)
      r.quietos = await p.evaluate(() => window.__h.leer())
      const q1 = await cpu()
      r.quietos.cpuHiloPrincipal = (q1.TaskDuration - q0.TaskDuration) / (q1.Timestamp - q0.Timestamp)
    } else {
      // Pestaña oculta (pantalla apagada) con todos andando: no debería pintarse nada.
      await p.evaluate(() => window.__h.ocultar(true))
      await esperar(1000)
      const o0 = await cpu()
      await p.evaluate(() => window.__h.reiniciar())
      await esperar(5000)
      r.oculta = await p.evaluate(() => window.__h.leer())
      const o1 = await cpu()
      r.oculta.cpuHiloPrincipal = (o1.TaskDuration - o0.TaskDuration) / (o1.Timestamp - o0.Timestamp)
      // Y al volver, que siga sola.
      await p.evaluate(() => window.__h.ocultar(false))
      await esperar(1500)
      await p.evaluate(() => window.__h.reiniciar())
      await esperar(3000)
      r.vuelta = { fps: (await p.evaluate(() => window.__h.leer())).fps }
    }
    r.errores = errores
    resultados.push(r)
    console.log(JSON.stringify(r))
    await ctx.close()
  }
} finally {
  await navegador.close()
  await servidor.close()
  clearTimeout(tope)
}
fs.writeFileSync(path.join(salida, `resultado-${process.env.ETIQUETA || 'x'}.json`), JSON.stringify(resultados, null, 2))
