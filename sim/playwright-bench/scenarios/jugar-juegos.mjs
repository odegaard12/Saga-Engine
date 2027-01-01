/**
 * Jugar los minijuegos de la ruta de principio a fin (12/12), cada uno solo (`harness/juegos`), en móvil 390×844 con
 * toques de verdad (`touchscreen.tap`, que pasa por la prueba de impacto: un botón tapado no se pulsa).
 *
 * Un jugador automático por juego: Matriz de circuitos (memoriza el destello y lo repite), Chispas (toca las verdes con
 * una reacción humana, por defecto 400 ms), Laberinto (resuelve el mismo laberinto y usa la cruceta) y Mosaico (ordena
 * las piezas leyendo su posición de fondo y contesta la pregunta). Dice si ganó, cuánto tardó y los fallos.
 *
 * Uso: node run.mjs jugar-juegos   (JUEGOS=spark_radar NIVELES=1,2,3,4,5 REACCION=400 SHOT_DIR=… )
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { construir, servir } from './auditoria-juegos.mjs'

const NIVELES_JSON = JSON.parse(readFileSync(fileURLToPath(new URL('../../../backend/app/runtime/niveles_minijuegos.json', import.meta.url)), 'utf8'))
/** Parámetros de la tabla para un juego y nivel (el servidor los vuelca en la config; el arnés no pasa por el servidor). */
const paramsDelNivel = (id, nivel) => ({ nivel: Number(nivel), ...(NIVELES_JSON[id]?.niveles?.[nivel]?.params || NIVELES_JSON.juegos?.[id]?.niveles?.[nivel]?.params || {}) })

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const CAPTURAS = process.env.SHOT_DIR || path.join(AQUI, '..', 'out', 'jugar')
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const REACCION = Number(process.env.REACCION || 400)
const VISTA = { width: 390, height: 844 }

async function tocar(page, selector, n = 0) {
  const caja = await page.locator(selector).nth(n).boundingBox({ timeout: 1500 })
  if (!caja) throw new Error(`sin caja: ${selector}`)
  await page.touchscreen.tap(caja.x + caja.width / 2, caja.y + caja.height / 2)
}
const ganado = (page) => page.evaluate(() => window.__victorias.length > 0)
const textoJuego = (page) => page.evaluate(() => document.querySelector('[data-testid="juego"]')?.innerText || '')

async function circuito(page, r) {
  // Memoriza: junta las celdas que se encienden (en orden de aparición) hasta que empieza «Tu turno» / «Al revés».
  const vistas = []
  const t0 = Date.now()
  while (Date.now() - t0 < 30000) {
    const t = await textoJuego(page)
    if (/tu turno|al rev[eé]s|ti|do [uú]ltimo/i.test(t) && !/memoriza|fíjate/i.test(t)) break
    const lit = await page.evaluate(() => [...document.querySelectorAll('.circuit-cell.preview')].map((b) => b.getAttribute('aria-label')))
    for (const l of lit) if (!vistas.includes(l)) vistas.push(l)
    await esperar(40)
  }
  r.camino = vistas.length
  const alReves = /rev[eé]s|[uú]ltimo/i.test(await textoJuego(page))
  const orden = alReves ? [...vistas].reverse() : vistas
  for (const l of orden) {
    await page.touchscreen.tap(...(await page.evaluate((a) => {
      const b = [...document.querySelectorAll('.circuit-cell')].find((x) => x.getAttribute('aria-label') === a)
      const c = b.getBoundingClientRect()
      return [c.x + c.width / 2, c.y + c.height / 2]
    }, l)))
    await esperar(190)
  }
  await esperar(900)
}

async function chispas(page, r) {
  const tapadas = new Set()
  const vistaEn = new Map()
  let aciertos = 0
  const t0 = Date.now()
  while (Date.now() - t0 < 70000 && !(await ganado(page))) {
    const ahora = Date.now()
    const sparks = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="juego"] button[aria-label]')]
        .filter((b) => b.style.left && b.style.top)
        .map((b) => {
          const c = b.getBoundingClientRect()
          return { x: c.x + c.width / 2, y: c.y + c.height / 2, etiqueta: b.getAttribute('aria-label'), clave: `${b.style.left}|${b.style.top}`, txt: b.textContent }
        })
    )
    for (const s of sparks) {
      if (/falsa|eco|echo|✖/i.test(s.etiqueta + s.txt)) continue
      if (!vistaEn.has(s.clave)) vistaEn.set(s.clave, ahora)
      if (!tapadas.has(s.clave) && ahora - vistaEn.get(s.clave) >= REACCION) {
        await page.touchscreen.tap(s.x, s.y)
        if (/2×/.test(s.txt)) {
          await esperar(120)
          await page.touchscreen.tap(s.x, s.y)
        }
        tapadas.add(s.clave)
        aciertos++
      }
    }
    // Reintentar si se acabó el tiempo.
    const t = await textoJuego(page)
    if (/tiempo agotado|se acabó|reintentar/i.test(t) && !(await ganado(page))) {
      r.intentos = (r.intentos || 1) + 1
      const b = page.locator('[data-testid="juego"] button', { hasText: /reintentar|volver|empezar|comenzar/i }).first()
      if (await b.count()) await b.tap().catch(() => {})
      tapadas.clear()
      vistaEn.clear()
    }
    await esperar(60)
  }
  r.toques = aciertos
}

async function laberinto(page, r, cfg) {
  const ruta = await page.evaluate((c) => window.__resolverLaberinto(c), cfg)
  r.pasos = ruta?.length
  if (!ruta) throw new Error('sin ruta')
  // La cruceta sólo aparece si el sensor no manda nada (modo alternativo): se espera a que salga.
  await page.locator('.tilt-pad-toggle:not([disabled])').tap({ timeout: 15000 })
  await page.waitForSelector('.tilt-pad button', { timeout: 5000 })
  let n = 0
  for (const d of ruta) {
    await page.locator(`.tilt-pad button.${d}`).tap()
    await esperar(30)
    if (++n % 50 === 0 && (await ganado(page))) break
  }
  await esperar(500)
}

async function mosaico(page, r) {
  const n = await page.evaluate(() => Math.round(Math.sqrt(document.querySelectorAll('.mosaic-tile').length)))
  r.rejilla = n
  const original = () =>
    page.evaluate((n) => [...document.querySelectorAll('.mosaic-tile')].map((b) => {
      const [x, y] = getComputedStyle(b).backgroundPosition.split(' ').map((v) => parseFloat(v))
      return Math.round((y / 100) * (n - 1)) * n + Math.round((x / 100) * (n - 1))
    }), n)
  for (let i = 0; i < n * n; i++) {
    if (!(await page.locator('.mosaic-tile').count())) break
    const o = await original()
    if (o[i] === i) continue
    const j = o.indexOf(i)
    try {
      await tocar(page, '.mosaic-tile', i)
      await esperar(60)
      await tocar(page, '.mosaic-tile', j)
    } catch {
      break // el mosaico se completó y la pantalla ya es otra
    }
    await esperar(120)
  }
  await esperar(800)
  r.pantallaTrasOrdenar = (await textoJuego(page)).slice(0, 80).replace(/\n/g, ' | ')
  // «Imagen completada» → pregunta (se prueban las opciones hasta acertar) → Comprobar.
  await esperar(1000)
  await page.locator('[data-testid="juego"] button.primary').first().tap()
  await esperar(800)
  for (let k = 0; k < 4 && !(await ganado(page)); k++) {
    if (!(await page.locator('.mosaic-choice').count())) break
    await page.locator('.mosaic-choice').nth(k).tap()
    await page.locator('[data-testid="juego"] button.primary').first().tap()
    r.intentosPregunta = k + 1
    await esperar(900)
  }
  await esperar(600)
}

export async function run() {
  construir()
  mkdirSync(CAPTURAS, { recursive: true })
  const servidor = await servir()
  const base = `http://127.0.0.1:${servidor.address().port}`
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu', '--disable-dev-shm-usage'] })
  const juegos = (process.env.JUEGOS || 'logic_circuit,spark_radar,tilt_maze,place_mosaic').split(',')
  const niveles = (process.env.NIVELES || '2').split(',')
  const filas = []
  try {
    for (const id of juegos) {
      for (const nivel of niveles) {
        const r = { id, nivel, errores: [] }
        const ctx = await browser.newContext({ viewport: VISTA, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
        const page = await ctx.newPage()
        page.on('pageerror', (e) => r.errores.push(`JS: ${String(e).slice(0, 120)}`))
        const cfg = nivel === 'x' ? {} : paramsDelNivel(id, nivel)
        await page.goto(`${base}/#juego=${id}&lang=es&cfg=${encodeURIComponent(JSON.stringify(cfg))}`, { waitUntil: 'load' })
        await page.waitForFunction(() => (document.querySelector('[data-testid="juego"]')?.innerText || '').trim().length > 10, null, { timeout: 15000 })
        await esperar(500)
        const ini = Date.now()
        try {
          if (id === 'logic_circuit') {
            await page.locator('[data-testid="juego"] button', { hasText: /empezar|comenzar/i }).first().tap()
            await circuito(page, r)
          }
          if (id === 'spark_radar') {
            await page.locator('[data-testid="juego"] button', { hasText: /comenzar|empezar|listo|jugar/i }).first().tap()
            await chispas(page, r)
          }
          if (id === 'tilt_maze') {
            await page.locator('[data-testid="juego"] button', { hasText: /comenzar|empezar|iniciar|jugar/i }).first().tap()
            // Los parámetros del nivel (o los de serie): el resolutor usa el mismo generador que el juego.
            await laberinto(page, r, nivel === 'x' ? { grid_rows: 21, grid_cols: 21, hole_count: 14, collectible_count: 2, time_limit_s: 150 } : cfg)
          }
          if (id === 'place_mosaic') {
            await page.locator('[data-testid="juego"] button', { hasText: /empezar|comenzar|jugar/i }).first().tap()
            await page.waitForSelector('.mosaic-tile', { timeout: 15000 })
            await mosaico(page, r)
          }
        } catch (e) {
          r.errores.push(`escenario: ${String(e).slice(0, 160)}`)
        }
        r.ganado = await ganado(page)
        r.ms = Date.now() - ini
        r.final = (await textoJuego(page)).slice(0, 90).replace(/\n/g, ' | ')
        await page.screenshot({ path: path.join(CAPTURAS, `${id}-n${nivel}.png`) })
        console.log(JSON.stringify(r))
        filas.push(r)
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
    servidor.close()
  }
  return filas
}
