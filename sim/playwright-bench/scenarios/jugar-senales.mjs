/**
 * Jugar de principio a fin Punto de control, Mapa mudo y Cuenta las señales (13/12), cada uno solo (`harness/juegos`),
 * con toques reales (`touchscreen.tap`) en 390×844 y 360×780. Por juego mira: lejos del nodo no deja avanzar, en el
 * nodo sí, doble toque = una sola victoria, un «no aceptado» del servidor deja volver a intentarlo, recargar a mitad,
 * girar el móvil, botones de menos de 44 px y texto cortado.
 *
 * Uso: node run.mjs jugar-senales   (JUEGOS=cuenta_senales  SHOT_DIR=…)
 */
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { construir, servir } from './auditoria-juegos.mjs'

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const ETAPAS = JSON.parse(readFileSync(path.join(AQUI, '../harness/juegos/etapas.json'), 'utf8'))
const CAPTURAS = process.env.SHOT_DIR || path.join(AQUI, '..', 'out', 'senales')
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const VISTAS = [{ width: 390, height: 844 }, { width: 360, height: 780 }]
const sha = (t) => createHash('sha256').update(t).digest('hex')

const victorias = (p) => p.evaluate(() => window.__victorias.length)
const texto = (p) => p.evaluate(() => document.querySelector('[data-testid="juego"]')?.innerText || '')
async function centro(p, sel) {
  const c = await p.locator(sel).first().boundingBox({ timeout: 2000 })
  if (!c) throw new Error(`sin caja ${sel}`)
  return [c.x + c.width / 2, c.y + c.height / 2]
}
const tocarSel = async (p, sel) => p.touchscreen.tap(...(await centro(p, sel)))
/** Botones visibles de menos de 44 px y textos cortados dentro del juego. */
const defectos = (p) =>
  p.evaluate(() => {
    const raiz = document.querySelector('[data-testid="juego"]')
    const out = []
    for (const b of raiz.querySelectorAll('button')) {
      const c = b.getBoundingClientRect()
      if (c.width && (c.height < 44 || c.width < 44)) out.push(`boton ${Math.round(c.width)}x${Math.round(c.height)} «${(b.innerText || b.getAttribute('aria-label') || '').slice(0, 20)}»`)
    }
    for (const e of raiz.querySelectorAll('*')) {
      if (e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push(`corta «${(e.innerText || '').slice(0, 30)}»`)
      const c = e.getBoundingClientRect()
      if (c.width && (c.right > innerWidth + 1 || c.left < -1)) out.push(`fuera ${e.className}`)
    }
    return out.slice(0, 8)
  })

/** Mapa mudo: el punto real se busca entre las celdas (8 m) que manda el servidor; devuelve el centro de su nube. */
function puntoRealDelMapaMudo(st) {
  const ll = ETAPAS.mapa_mudo.stage.minigame.config.arrival
  const buenas = new Set(ll.hashes)
  let n = 0, si = 0, sj = 0
  for (let i = -80; i <= 80; i++)
    for (let j = -80; j <= 80; j++)
      if (buenas.has(sha(`${ll.sal}:${i}:${j}`).slice(0, 16))) (n++, (si += i + 0.5), (sj += j + 0.5))
  if (!n) return null
  const dx = (si / n) * ll.celda_m, dy = (sj / n) * ll.celda_m
  return [st.lat + dy / 111320, st.lon + dx / (111320 * Math.max(0.2, Math.cos((st.lat * Math.PI) / 180)))]
}

async function abrir(browser, base, id, vista, extra = '') {
  const ctx = await browser.newContext({ viewport: vista, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  const errores = []
  page.on('pageerror', (e) => errores.push(`JS: ${String(e).slice(0, 120)}`))
  await page.goto(`${base}/#juego=${id}&lang=es${extra}`, { waitUntil: 'load' })
  await page.waitForFunction(() => (document.querySelector('[data-testid="juego"]')?.innerText || '').trim().length > 10, null, { timeout: 15000 })
  await esperar(400)
  return { ctx, page, errores }
}

async function responder(page, r) {
  const preguntas = ETAPAS.cuenta_senales.stage.minigame.config.preguntas
  for (let i = 0; i < 6 && !(await victorias(page)); i++) {
    const t = await texto(page)
    const q = preguntas.find((x) => t.includes(x.question))
    if (!q) throw new Error(`pregunta desconocida: ${t.slice(0, 60)}`)
    let n = 0
    while (n < 1000 && !q.answer_hashes.includes(sha(`${q.salt}:${n}`))) n++
    await tocarSel(page, '.csn-clear')
    for (const d of String(n)) await tocarSel(page, `.csn-key:text-is("${d}")`)
    await tocarSel(page, '.csn-btn')
    await esperar(700)
    r.preguntas = i + 1
  }
}

async function jugar(browser, base, id, vista, r) {
  const st = ETAPAS[id].stage
  const cuenta = id === 'cuenta_senales'
  const boton = cuenta ? '.csn-btn' : '.cp-btn'
  // 1) Lejos: no deja avanzar.
  let { ctx, page, errores } = await abrir(browser, base, id, vista, '&lejos=1')
  r.lejos = cuenta ? !(await page.locator('.csn-pad').count()) : await page.locator(boton).isDisabled()
  if (!cuenta) {
    await tocarSel(page, boton).catch(() => {})
    await esperar(200)
    if (await victorias(page)) r.fallos.push('lejos: el toque en el botón desactivado puntuó')
  }
  r.defectosLejos = await defectos(page)
  await page.screenshot({ path: path.join(CAPTURAS, `${id}-${vista.width}-lejos.png`) })
  // 2) Llega: la posición pasa al nodo.
  const meta = id === 'mapa_mudo' ? puntoRealDelMapaMudo(st) : [st.lat, st.lon]
  if (!meta) r.fallos.push('mapa_mudo: ninguna celda del arnés cae en la rejilla')
  await page.evaluate(([a, b]) => window.__ponerPos(a, b), meta)
  await esperar(500)
  r.defectos = await defectos(page)
  if (cuenta) {
    // Giro del móvil con la pregunta delante (y se conserva lo tecleado), y recarga a mitad.
    await tocarSel(page, '.csn-key:text-is("7")')
    await page.setViewportSize({ width: vista.height, height: vista.width })
    await esperar(300)
    r.girado = await defectos(page)
    await page.setViewportSize(vista)
    await esperar(300)
    r.tecleadoTrasGiro = await page.locator('.csn-display').getAttribute('data-valor')
    await page.reload({ waitUntil: 'load' })
    await page.evaluate(([a, b]) => window.__ponerPos(a, b), [st.lat, st.lon]).catch(() => {})
    await esperar(600)
    r.textoTrasRecarga = (await texto(page)).slice(0, 50).replace(/\n/g, ' | ')
    await responder(page, r)
  } else {
    r.habilitado = !(await page.locator(boton).isDisabled())
    const [x, y] = await centro(page, boton)
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    await esperar(600)
    r.victoriasTrasDobleToque = await victorias(page)
  }
  r.ganado = (await victorias(page)) >= 1
  r.errores = errores
  await page.screenshot({ path: path.join(CAPTURAS, `${id}-${vista.width}-fin.png`) })
  await ctx.close()

  // 3) El servidor no acepta el primer aviso: se puede volver a intentar.
  ;({ ctx, page, errores } = await abrir(browser, base, id, vista, '&rechaza=1'))
  if (cuenta) await responder(page, (r.rechazo = {}))
  else {
    if (id === 'mapa_mudo') await page.evaluate(([a, b]) => window.__ponerPos(a, b), puntoRealDelMapaMudo(ETAPAS.mapa_mudo.stage))
    await esperar(300)
    await tocarSel(page, boton)
    await esperar(500)
    if (!(await victorias(page))) await tocarSel(page, boton).catch(() => {})
  }
  await esperar(800)
  r.reintentoTrasRechazo = (await victorias(page)) === 1
  r.victoriasTrasRechazo = await victorias(page)
  if (cuenta) r.estadoTeclado = await page.evaluate(() => ({ btn: document.querySelector('.csn-btn')?.disabled, disp: document.querySelector('.csn-display')?.innerText, estado: document.querySelector('.csn-display')?.dataset.estado }))
  if (!r.reintentoTrasRechazo) r.finRechazo = (await texto(page)).slice(0, 160).replace(/\n/g, ' | ')
  r.errores.push(...errores)
  await ctx.close()
}

export async function run() {
  construir()
  mkdirSync(CAPTURAS, { recursive: true })
  const servidor = await servir()
  const base = `http://127.0.0.1:${servidor.address().port}`
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu', '--disable-dev-shm-usage'] })
  const filas = []
  try {
    for (const id of (process.env.JUEGOS || 'simple_checkpoint,mapa_mudo,cuenta_senales').split(',')) {
      for (const vista of VISTAS) {
        const r = { id, vista: `${vista.width}x${vista.height}`, fallos: [] }
        try {
          await jugar(browser, base, id, vista, r)
        } catch (e) {
          r.fallos.push(`escenario: ${String(e).slice(0, 200)}`)
        }
        console.log(JSON.stringify(r))
        filas.push(r)
      }
    }
  } finally {
    await browser.close()
    servidor.close()
  }
  return filas
}
