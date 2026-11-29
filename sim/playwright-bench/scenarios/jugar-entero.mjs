/**
 * Jugar la ruta ENTERA como un jugador (27/11): entrar, la carga, el mapa, cada nodo (con su código de respaldo: los
 * minijuegos por la interfaz son otro proyecto), Herramientas, mochila, tienda, clasificación, «atrás» del navegador y
 * mandar la app al fondo y volver. En cada paso: captura, la auditoría medible de `auditoria-interfaz.mjs` y la caza de
 * estados atascados (el botón grande no cambia en 20 s tras pulsarlo, una hoja que no se cierra, errores de JS).
 *
 * Un solo navegador, sin GPU (para no cargar la máquina). Contra el servidor del ensayo
 * (`sim/ensayo/servidor.py --tipica`), nunca contra el servidor.
 *
 *   SAGA_BASE_URL=http://127.0.0.1:8795 SAGA_ADMIN_PASS=... node run.mjs jugar-entero
 */
import { chromium } from 'playwright'
import { SagaClient } from '../lib/sagaClient.mjs'
import { auditar } from './auditoria-interfaz.mjs'

const BASE_URL = process.env.SAGA_BASE_URL
const OUT = new URL('../out/jugar/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const TOPE_MS = Number(process.env.TOPE_MS || 9.5 * 60 * 1000)

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a)

function coords(s) {
  const l = s.location && typeof s.location === 'object' ? s.location : s
  return { lat: Number(l.lat), lon: Number(l.lon) }
}

function respaldo(s) {
  const c = s?.success?.conditions
  const r = Array.isArray(c) ? c.find((x) => x && x.kind === 'answer' && x.value) : null
  return String(r?.value || s.answer || 'OK')
}

export async function run() {
  const fs = await import('node:fs')
  fs.mkdirSync(OUT, { recursive: true })
  const t0 = Date.now()
  const client = new SagaClient(BASE_URL)
  await client.login(process.env.SAGA_ADMIN_PASS)
  const stages = await client.getStages()
  const sesion = await client.startBrowserSession(1)
  const jugador = sesion.players[0]
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-gpu', '--disable-dev-shm-usage', '--renderer-process-limit=1'],
  })
  const fallos = []
  const errores = []
  const pasos = []
  let n = 0
  try {
    const primero = coords(stages[0])
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      geolocation: { latitude: primero.lat, longitude: primero.lon, accuracy: 8 },
      permissions: ['geolocation'],
    })
    await ctx.addCookies([{ name: sesion.cookie_name, value: jugador.token, url: BASE_URL }])
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errores.push(`pageerror: ${String(e).slice(0, 200)}`))
    page.on('console', (m) => {
      if (m.type() === 'error') errores.push(`consola: ${m.text().slice(0, 200)}`)
    })
    const cdp = await ctx.newCDPSession(page)

    const foto = async (nombre) => {
      n += 1
      const ruta = `${OUT}${String(n).padStart(2, '0')}-${nombre}.png`
      await page.screenshot({ path: ruta }).catch(() => {})
      return ruta
    }
    const mirar = async (pantalla) => {
      const f = await auditar(page, pantalla).catch((e) => [{ pantalla, tipo: 'auditoria-rota', detalle: String(e) }])
      const graves = f.filter((x) => !x.tipo.startsWith('aviso-'))
      if (graves.length) fallos.push(...graves.map((x) => ({ ...x, captura: null })))
      const captura = await foto(pantalla.replace(/[^a-z0-9]+/gi, '-'))
      for (const g of graves) g.captura = captura
      pasos.push({ pantalla, graves: graves.length })
    }
    const texto = () => page.evaluate(() => document.body.innerText || '')
    const pulsar = async (re, ms = 1200) => {
      const b = page.locator('button', { hasText: re }).first()
      if (!(await b.count())) return false
      await b.click({ timeout: 4000 }).catch(() => {})
      await esperar(ms)
      return true
    }
    const botonGrande = page.locator('[data-saga-player-hud="bottom"] button').first()
    const textoBotonGrande = async () => (await botonGrande.textContent({ timeout: 2000 }).catch(() => '')) || ''

    // ---- Entrar y la carga
    await page.goto(`${BASE_URL}/player/${encodeURIComponent(jugador.name)}`, { waitUntil: 'load' })
    for (let i = 0; i < 60; i++) {
      await esperar(2000)
      const t = await texto()
      if (!/Preparando|Calculando|Descargando/.test(t)) break
    }
    await mirar('entrada')
    await pulsar(/seguir sin eso|seguir sen iso/i, 1500)
    await mirar('prologo')
    await pulsar(/empezar la travesía|comezar a travesía/i, 3000)
    await mirar('mapa')

    // ---- Cada nodo
    for (let i = 0; i < stages.length && Date.now() - t0 < TOPE_MS; i++) {
      const s = stages[i]
      const c = coords(s)
      await ctx.setGeolocation({ latitude: c.lat, longitude: c.lon, accuracy: 6 })
      await esperar(2500)
      const antes = await textoBotonGrande()
      await botonGrande.click({ timeout: 4000 }).catch(() => fallos.push({ pantalla: `nodo ${i + 1}`, tipo: 'boton-muerto', detalle: `el botón grande no se pudo pulsar («${antes.trim().slice(0, 40)}»)` }))
      await esperar(1500)
      await pulsar(/Continuar|Rexistrar|Comenzar|Empezar/i, 900)
      await mirar(`nodo ${i + 1} abierto`)
      if (i === 2) {
        // A mitad de un nodo, la app al fondo y de vuelta (pantalla apagada): CDP congela la página como el móvil.
        await cdp.send('Page.setWebLifecycleState', { state: 'frozen' }).catch(() => {})
        await esperar(4000)
        await cdp.send('Page.setWebLifecycleState', { state: 'active' }).catch(() => {})
        await esperar(2000)
        await mirar(`nodo ${i + 1} al volver del fondo`)
      }
      const atascado = page.locator('button', { hasText: /Atascado|Atascad|código de respaldo|código/i }).first()
      if (await atascado.count()) {
        await atascado.click({ timeout: 3000 }).catch(() => {})
        await esperar(600)
        const input = page.locator('input[type="text"], input:not([type])').last()
        if (await input.count()) {
          await input.fill(respaldo(s)).catch(() => {})
          await input.press('Enter').catch(() => {})
        }
      }
      await esperar(3500)
      await pulsar(/^Seguir$|Continuar|Cerrar|Pechar|Entendido|Genial/i, 1500)
      await mirar(`nodo ${i + 1} hecho`)
      // ¿Avanzó? El botón grande tiene que hablar del siguiente; 20 s iguales tras pulsar = atascado.
      let despues = await textoBotonGrande()
      for (let k = 0; k < 8 && despues === antes; k++) {
        await esperar(2500)
        despues = await textoBotonGrande()
      }
      if (despues === antes && i < stages.length - 1) {
        fallos.push({ pantalla: `nodo ${i + 1}`, tipo: 'atascado', detalle: `el botón grande sigue igual 20 s después («${antes.trim().slice(0, 60)}»)`, captura: await foto(`atascado-${i + 1}`) })
      }
      if (i === 4) {
        await page.goBack().catch(() => {})
        await esperar(2500)
        await mirar('tras atrás del navegador')
        if (!page.url().includes('/player/')) {
          await page.goForward().catch(() => {})
          await esperar(2500)
        }
      }
    }

    // ---- Las hojas
    for (const [re, nombre] of [[/^Mochila$/, 'mochila'], [/Herramientas|Ferramentas/, 'herramientas'], [/Tienda|Tenda|Ropa|Roupa/, 'tienda']]) {
      if (await pulsar(re, 1500)) {
        await mirar(nombre)
        await page.keyboard.press('Escape').catch(() => {})
        await esperar(800)
        const sigue = await page.evaluate(() => Boolean(document.querySelector('.saga-hoja')))
        if (sigue) {
          const cerrar = page.locator('.saga-hoja button[aria-label*="errar"], .saga-hoja button[aria-label*="echar"]').first()
          if (await cerrar.count()) await cerrar.click({ timeout: 2000 }).catch(() => {})
          await esperar(1200)
          if (await page.evaluate(() => Boolean(document.querySelector('.saga-hoja')))) {
            fallos.push({ pantalla: nombre, tipo: 'sin-salida', detalle: 'la hoja no se cierra ni con Escape ni con su botón', captura: await foto(`${nombre}-no-cierra`) })
          }
        }
      }
    }
    const trofeo = page.locator('[aria-label="Trofeo"]').first()
    if (await trofeo.count()) {
      await trofeo.click({ force: true }).catch(() => {})
      await esperar(1500)
    }
    await mirar('clasificacion')
    await ctx.close()
  } finally {
    await browser.close()
    await client.stopBrowserSession().catch(() => {})
    await client.cleanupTrace().catch(() => {})
  }
  return {
    duracion_s: Math.round((Date.now() - t0) / 1000),
    pasos,
    fallos: fallos.slice(0, 60),
    errores: [...new Set(errores)].slice(0, 30),
  }
}
