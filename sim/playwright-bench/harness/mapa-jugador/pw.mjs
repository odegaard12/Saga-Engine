// Utilidad de los guiones del arnés del mapa del jugador: UN Chromium con perfil iPhone 14 y CPU x4.
// Uso: SALIDA=carpeta node guion.mjs  (el arnés lo sirve vite: ver vite.config.mjs)
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
import fs from 'node:fs'

export const SALIDA = (process.env.SALIDA || 'out/mapa-jugador').replace(/\\/g, '/').replace(/\/?$/, '/')
fs.mkdirSync(SALIDA, { recursive: true })
export const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
export const URL_BASE = process.env.ARNES || 'http://127.0.0.1:18795/index.html?depurar-mapa=1'

export async function abrir(url, guion, { cpu = 4 } = {}) {
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const t0 = Date.now()
  try {
    const context = await browser.newContext({ ...devices['iPhone 14'], serviceWorkers: 'block' })
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
    page.on('console', (m) => {
      if (['error'].includes(m.type())) console.log('[consola]', m.type(), m.text().slice(0, 200))
    })
    page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
    await page.goto(url, { waitUntil: 'load' })
    await page.waitForFunction(() => window.__sagaMapa && window.__h, null, { timeout: 60000 })
    await guion(page, cdp)
  } finally {
    await browser.close()
    console.log('duración', Math.round((Date.now() - t0) / 1000), 's')
  }
}
export const foto = (page, nombre) => page.screenshot({ path: SALIDA + nombre + '.png' })
