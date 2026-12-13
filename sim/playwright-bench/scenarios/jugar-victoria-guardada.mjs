/**
 * Faros / Rumbo doble y Dinamo (13/12): ganar -> el servidor no acepta (`#rechaza=1`) -> cerrar (recargar la página, que
 * suelta la hoja) -> reabrir: el juego manda la victoria SIN volver a jugar y, aceptada, borra la partida guardada.
 * Los sensores se simulan con eventos `deviceorientation` / `devicemotion` y la config acorta el juego.
 *
 * Uso: node run.mjs jugar-victoria-guardada   (JUEGOS=bearing_hunt,shake_charge)
 */
import { chromium } from 'playwright'
import { construir, servir } from './auditoria-juegos.mjs'

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const CFG = {
  bearing_hunt: { faros: 3, senuelos: 0, hold_ms: 300, tolerance_deg: 40 },
  rumbo_doble: { faros: 3, senuelos: 0, hold_ms: 300, tolerance_deg: 40 },
  shake_charge: { dinamo_fases: 1, dinamo_segundos: 5, dinamo_ancho: 0.8 },
}
const victorias = (p) => p.evaluate(() => window.__victorias.length)
const guardadas = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('saga:partida:')))
const url = (base, id, extra = '') => `${base}/#juego=${id}&lang=es&cfg=${encodeURIComponent(JSON.stringify(CFG[id]))}${extra}`

async function abrir(browser, base, id, extra) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  // Chromium trae `requestPermission` y en headless no concede: se da el permiso, como en un iPhone que acepta.
  await ctx.addInitScript(() => {
    for (const C of [window.DeviceMotionEvent, window.DeviceOrientationEvent]) if (C) C.requestPermission = async () => 'granted'
  })
  const page = await ctx.newPage()
  const errores = []
  page.on('pageerror', (e) => errores.push(String(e).slice(0, 120)))
  await page.goto(url(base, id, extra), { waitUntil: 'load' })
  await page.reload({ waitUntil: 'load' }) // el hash nuevo sólo se lee al cargar
  await page.waitForFunction(() => (document.querySelector('[data-testid="juego"]')?.innerText || '').trim().length > 10, null, { timeout: 15000 })
  await esperar(300)
  return { ctx, page, errores }
}

/** Juega con sensores falsos hasta ganar o hasta `max` ms. */
async function jugar(page, id, max = 40000) {
  await page.locator(id === 'shake_charge' ? '.dn-boton' : '.faros-boton').first().click()
  await page.evaluate(
    ([dinamo]) => {
      const t0 = performance.now()
      window.__sensor = setInterval(() => {
        const t = performance.now() - t0
        if (dinamo) {
          const x = t < 3600 ? 1.2 : 0.84 // calibra a 1,2 y luego va al ritmo lento de la fase
          window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x, y: 0, z: 0 }, interval: 50 }))
        } else {
          // gira 100°/s y repite vueltas: pasa por cada faro el rato que pide `hold_ms`
          window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 360 - ((t / 1000) * 100) % 360 }))
        }
      }, 50)
    },
    [id === 'shake_charge']
  )
  const fin = Date.now() + max
  while (Date.now() < fin && !(await page.evaluate(() => window.__ganado || false))) {
    if (await page.evaluate(() => /Llegaste|a salvo/i.test(document.querySelector('[data-testid="juego"]')?.innerText || ''))) break
    await esperar(300)
  }
  await esperar(500)
  await page.evaluate(() => clearInterval(window.__sensor))
}

async function caso(browser, base, id) {
  const r = { id, fallos: [] }
  // 1) Gana, el servidor rechaza, queda guardada.
  let { ctx, page, errores } = await abrir(browser, base, id, '&rechaza=1')
  await jugar(page, id)
  r.victoriasRechazada = await victorias(page)
  r.guardadaTrasRechazo = (await guardadas(page)).length
  if (r.victoriasRechazada !== 0) r.fallos.push('el arnés debía rechazar')
  if (r.guardadaTrasRechazo < 1) r.fallos.push('rechazado: la victoria no se guardó')
  await page.close() // «cerrar la hoja»; localStorage se conserva en el contexto
  // 2) Reabre (mismo contexto): sin tocar nada manda la victoria y la borra.
  page = await ctx.newPage()
  page.on('pageerror', (e) => errores.push(String(e).slice(0, 120)))
  await page.goto(url(base, id), { waitUntil: 'load' })
  await page.reload({ waitUntil: 'load' })
  await esperar(1500)
  r.victoriasAlReabrir = await victorias(page)
  r.guardadaTrasReabrir = (await guardadas(page)).length
  r.textoAlReabrir = (await page.evaluate(() => document.querySelector('[data-testid="juego"]')?.innerText || '')).slice(0, 60).replace(/\n/g, ' | ')
  if (r.victoriasAlReabrir !== 1) r.fallos.push(`reabrir no mandó la victoria (${r.victoriasAlReabrir})`)
  if (r.guardadaTrasReabrir !== 0) r.fallos.push('aceptada: la partida no se borró')
  await ctx.close()
  // 3) Con aceptación a la primera: se borra.
  ;({ ctx, page } = await abrir(browser, base, id, ''))
  await jugar(page, id)
  r.victoriasAceptada = await victorias(page)
  r.guardadaTrasAceptar = (await guardadas(page)).length
  if (r.victoriasAceptada !== 1) r.fallos.push(`aceptada a la primera: ${r.victoriasAceptada} victorias`)
  if (r.guardadaTrasAceptar !== 0) r.fallos.push('aceptada a la primera: quedó partida guardada')
  r.errores = errores
  await ctx.close()
  return r
}

export async function run() {
  construir()
  const servidor = await servir()
  const base = `http://127.0.0.1:${servidor.address().port}`
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu', '--disable-dev-shm-usage'] })
  const filas = []
  try {
    for (const id of (process.env.JUEGOS || 'bearing_hunt,rumbo_doble,shake_charge').split(',')) {
      let r
      try {
        r = await caso(browser, base, id)
      } catch (e) {
        r = { id, fallos: [`escenario: ${String(e).slice(0, 200)}`] }
      }
      console.log(JSON.stringify(r))
      filas.push(r)
    }
  } finally {
    await browser.close()
    servidor.close()
  }
  return filas
}
