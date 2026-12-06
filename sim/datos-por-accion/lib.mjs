// Utilidades comunes de la medición de datos por acción (ver medir.mjs).
import fs from 'node:fs'
import { chromium, devices } from '../playwright-bench/node_modules/playwright/index.mjs'

export const BASE = 'http://127.0.0.1:18791'
export const espera = (ms) => new Promise((r) => setTimeout(r, ms))
export const etiqueta = (x) => fetch(`${BASE}/__etiqueta?x=${encodeURIComponent(x)}`).catch(() => {})
export const registro = async () => (await fetch(`${BASE}/__registro`)).json()
export const vaciar = () => fetch(`${BASE}/__vaciar`).catch(() => {})

export async function abrir(datosDir, perfilDir, user = 'ENS01') {
  const ens = JSON.parse(fs.readFileSync(`${datosDir}/ensayo.json`, 'utf8'))
  const e0 = ens.etapas[0]
  const ctx = await chromium.launchPersistentContext(perfilDir, {
    headless: true,
    ...devices['iPhone 14'],
    geolocation: { latitude: e0.lat, longitude: e0.lon },
    permissions: ['geolocation'],
  })
  await ctx.addCookies([{ name: ens.cookie, value: ens.tokens[user], url: BASE }])
  const page = ctx.pages()[0] || (await ctx.newPage())
  return { ens, ctx, page, e0 }
}

/** Entra hasta ver el HUD (elige personaje y «Entrar igualmente» si hace falta). */
export async function entrar(page, user = 'ENS01', consulta = '') {
  await page.goto(`${BASE}/player/${user}${consulta}`, { waitUntil: 'domcontentloaded' })
  // El panel de depuración del mapa (?depurar-mapa) tapa los botones: fuera.
  await page.addStyleTag({ content: '[data-saga-depurar-mapa]{display:none!important}' }).catch(() => {})
  for (let i = 0; i < 80; i++) {
    await page.waitForTimeout(2500)
    const t = await page.evaluate(() => document.body.innerText.slice(0, 400))
    if (/Mochila/.test(t) && /Herramientas/.test(t) && !/Elige tu personaje/.test(t)) return true
    if (/Elige tu personaje/.test(t)) {
      await etiqueta('elegir personaje')
      await page.getByText('Xoán', { exact: true }).first().click().catch(() => {})
      await page.waitForTimeout(1200)
      await page.getByText('✓ Listo').first().click().catch(() => {})
    }
    const b = page.getByRole('button', { name: /Entrar igualmente|Empezar|Comezar|Entendido|Seguir sin|Siguiente|Vamos|Jugar|Entrar ya/ }).first()
    if (await b.count()) await b.click().catch(() => {})
  }
  return false
}

export function resumir(reg) {
  const por = {}
  for (const r of reg) {
    const k = r.etiqueta
    por[k] ||= { n: 0, subida: 0, bajada: 0, rutas: {} }
    por[k].n++
    por[k].subida += r.subida
    por[k].bajada += r.bajada
    const ruta = r.ruta.split('?')[0].replace(/\/[0-9a-f]{8,}.*/, '/…')
    por[k].rutas[`${r.metodo} ${ruta} ${r.estado}`] = (por[k].rutas[`${r.metodo} ${ruta} ${r.estado}`] || 0) + 1
  }
  return por
}

/** Espera a que no entre ninguna petición nueva durante `calmaMs` (o hasta `maxMs`). */
export async function esperarCalma(calmaMs = 25000, maxMs = 300000) {
  const t0 = Date.now()
  let ultimo = (await registro()).length
  let desde = Date.now()
  while (Date.now() - t0 < maxMs) {
    await espera(2000)
    const n = (await registro()).filter((r) => !/\/api\/(heartbeat|jugador\/cambios|tiempo)|sw\.js/.test(r.ruta)).length
    if (n !== ultimo) { ultimo = n; desde = Date.now() }
    if (Date.now() - desde > calmaMs) return true
  }
  return false
}
