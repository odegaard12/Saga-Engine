/**
 * Auditoría de juegos (4/12): cada minijuego REAL montado solo (`harness/juegos`), sin servidor.
 *
 * Por juego y por pantalla (390×844 y 360×800), con la CPU ×4 (CDP):
 *   - bytes que pide al abrirse (paquete del juego) y durante la partida (debería ser 0);
 *   - botones visibles de menos de 48 px, desbordes horizontales y texto cortado;
 *   - animaciones que corren (document.getAnimations) y qué propiedades animan: fuera de transform/opacity, se anota;
 *   - fotogramas: p95 del intervalo entre rAF y tareas largas (>50 ms) durante ~6 s de toques al azar;
 *   - con «reducir movimiento»: animaciones que siguen corriendo;
 *   - fallos puntuales: doble toque en Comenzar, recargar a mitad, ocultar la pestaña, girar el móvil;
 *   - errores de JS. Sin permisos concedidos: brújula, movimiento, cámara y micro quedan denegados.
 *
 * Ojo: el rAF en Chromium sin ventana es irregular (ver `animaciones.mjs`): el p95 sirve para comparar juegos entre
 * sí en la misma máquina, no como cifra absoluta de un móvil.
 *
 * Uso: node run.mjs auditoria-juegos            (JUEGOS=balanza,mastermind para unos pocos; SHOT_DIR para capturas)
 */
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const BANCO = path.resolve(AQUI, '..')
const FRONTEND = path.resolve(BANCO, '../../frontend')
const SALIDA = path.join(BANCO, 'out', 'harness-juegos')
const CAPTURAS = process.env.SHOT_DIR || path.join(BANCO, 'out', 'juegos')
const ETAPAS = JSON.parse(readFileSync(path.join(BANCO, 'harness/juegos/etapas.json'), 'utf8'))
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

export function construir() {
  if (process.env.SALTAR_CONSTRUCCION === '1' && existsSync(path.join(SALIDA, 'index.html'))) return
  execFileSync(
    process.execPath,
    [path.join(FRONTEND, 'node_modules/vite/bin/vite.js'), 'build', '--config', path.join(BANCO, 'harness/juegos/vite.config.mjs')],
    { cwd: FRONTEND, stdio: 'pipe' }
  )
}

export function servir() {
  const s = createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    const ruta = path.join(SALIDA, url.pathname === '/' ? 'index.html' : url.pathname)
    if (!ruta.startsWith(SALIDA) || !existsSync(ruta)) return res.writeHead(404).end('no')
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(ruta)] || 'application/octet-stream' })
    res.end(readFileSync(ruta))
  })
  return new Promise((r) => s.listen(0, '127.0.0.1', () => r(s)))
}

/** En la página: medidor de fotogramas y tareas largas. */
function medidor() {
  window.__m = { deltas: [], largas: [], on: false }
  let prev = 0
  const paso = (t) => {
    if (window.__m.on && prev) window.__m.deltas.push(t - prev)
    prev = t
    requestAnimationFrame(paso)
  }
  requestAnimationFrame(paso)
  try {
    new PerformanceObserver((l) => {
      if (window.__m.on) for (const e of l.getEntries()) window.__m.largas.push(Math.round(e.duration))
    }).observe({ type: 'longtask' })
  } catch {
    /* sin longtask */
  }
}

const INICIO = /^(comenzar|comezar|empezar|jugar|xogar|listo|lista|vamos|abrir|empezamos|start)/i

async function inspeccionar(page) {
  return page.evaluate(() => {
    const raiz = document.querySelector('[data-testid="juego"]')
    const hoja = document.querySelector('[data-testid="hoja"]')
    if (!raiz) return null
    const W = window.innerWidth
    const visible = (el) => {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05
    }
    const pequenos = []
    const menos44 = []
    for (const b of hoja.querySelectorAll('button, [role="button"], input, select, a[href]')) {
      if (!visible(b)) continue
      const r = b.getBoundingClientRect()
      // .saga-toque agranda el área de toque hasta 44 con una capa invisible (mobile-themes.css).
      const ext = b.classList.contains('saga-toque') ? 44 : 0
      const w = Math.max(r.width, ext)
      const h = Math.max(r.height, ext)
      if (w < 43.5 || h < 43.5) menos44.push(`${(b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 20)} ${Math.round(w)}×${Math.round(h)}`)
      if (w < 47.5 || h < 47.5) {
        const txt = (b.getAttribute('aria-label') || b.textContent || b.className || b.tagName).trim().slice(0, 30)
        pequenos.push(`${txt} ${Math.round(r.width)}×${Math.round(r.height)}`)
      }
    }
    const desbordes = []
    const cortes = []
    for (const el of raiz.querySelectorAll('*')) {
      if (!visible(el)) continue
      const r = el.getBoundingClientRect()
      if (r.right > W + 1 || r.left < -1) desbordes.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.left)}-${Math.round(r.right)}`)
      const cs = getComputedStyle(el)
      if ((cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 2 && el.children.length === 0 && el.textContent.trim())
        cortes.push(el.textContent.trim().slice(0, 30))
    }
    const anims = document.getAnimations().map((a) => {
      const kf = a.effect?.getKeyframes?.() || []
      const props = new Set()
      for (const k of kf) for (const p of Object.keys(k)) if (!['offset', 'easing', 'composite', 'computedOffset'].includes(p)) props.add(p)
      if (a.transitionProperty) props.add(a.transitionProperty)
      const t = a.effect?.getTiming?.() || {}
      return { nombre: a.animationName || a.transitionProperty || '?', props: [...props], infinita: t.iterations === Infinity }
    })
    return { menos44: [...new Set(menos44)].slice(0, 12), pequenos: [...new Set(pequenos)].slice(0, 12), desbordes: desbordes.slice(0, 6), cortes: cortes.slice(0, 6), anims, texto: raiz.innerText.slice(0, 400) }
  })
}

async function tocarAlAzar(page, n, ms) {
  for (let i = 0; i < n; i++) {
    await page.evaluate(() => {
      const raiz = document.querySelector('[data-testid="juego"]')
      const bs = [...raiz.querySelectorAll('button:not([disabled]), [role="button"]')].filter((b) => {
        const r = b.getBoundingClientRect()
        return r.width > 0 && r.height > 0 && !/respaldo|salir|cerrar|pechar|saltar/i.test(b.textContent || '')
      })
      if (bs.length) bs[Math.floor(Math.random() * bs.length)].click()
    })
    await esperar(ms)
  }
}

const p95 = (xs) => {
  if (!xs.length) return null
  const o = [...xs].sort((a, b) => a - b)
  return Math.round(o[Math.min(o.length - 1, Math.floor(o.length * 0.95))] * 10) / 10
}

async function pulsarInicio(page) {
  const b = page.locator('[data-testid="juego"] button', { hasText: INICIO }).first()
  if (!(await b.count())) return false
  // Doble toque: el juego no debe arrancar dos veces.
  await b.dblclick({ timeout: 2000 }).catch(() => {})
  await esperar(500)
  return true
}

async function auditarJuego(browser, base, id, vista) {
  const r = { id, vista: `${vista.width}×${vista.height}`, errores: [] }
  const ctx = await browser.newContext({ viewport: vista, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => r.errores.push(`JS: ${String(e).slice(0, 140)}`))
  page.on('console', (m) => {
    if (m.type() === 'error') r.errores.push(`consola: ${m.text().slice(0, 140)}`)
  })
  let fase = 'carga'
  const red = { carga: 0, partida: 0, peticionesPartida: [] }
  page.on('response', async (resp) => {
    const u = new URL(resp.url())
    if (u.pathname === '/' || u.pathname.endsWith('index.html')) return
    let bytes = 0
    try {
      const f = path.join(SALIDA, u.pathname)
      bytes = existsSync(f) ? statSync(f).size : 0
    } catch {
      /* nada */
    }
    if (fase === 'carga') red.carga += bytes
    else if (fase === 'partida') {
      red.partida += bytes
      red.peticionesPartida.push(u.pathname)
    }
  })
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.addInitScript(medidor)
  // Base: lo que pide el arnés sin juego (React, estilos). Lo que pase de eso es el paquete del juego.
  await page.goto(`${base}/#juego=${id}&lang=es`, { waitUntil: 'load' })
  await page.waitForFunction(() => (document.querySelector('[data-testid="juego"]')?.innerText || '').trim().length > 10, null, { timeout: 15000 }).catch(() => r.errores.push('no carga'))
  await esperar(900)
  fase = 'partida'
  const nombre = (etapa) => path.join(CAPTURAS, `${id}-${vista.width}-${etapa}.png`)
  await page.screenshot({ path: nombre('1-reglas') })
  r.reglas = await inspeccionar(page)
  r.textoReglas = r.reglas?.texto
  const habiaInicio = await pulsarInicio(page)
  r.comezar = await page.evaluate(() => window.__comezar)
  r.dobleToque = habiaInicio && r.comezar > 1 ? `onComezar ×${r.comezar}` : 'ok'
  await page.evaluate(() => {
    window.__m.on = true
  })
  await tocarAlAzar(page, 18, 320)
  await page.evaluate(() => {
    window.__m.on = false
  })
  const m = await page.evaluate(() => window.__m)
  r.p95 = p95(m.deltas)
  r.fotogramas = m.deltas.length
  r.largas = m.largas.length
  r.largaMax = m.largas.length ? Math.max(...m.largas) : 0
  r.juego = await inspeccionar(page)
  await page.screenshot({ path: nombre('2-partida') })
  r.victorias = await page.evaluate(() => window.__victorias.length)
  r.evidenciaBytes = await page.evaluate(() => window.__evidencia.length)

  // Ocultar la pestaña (bloquear el móvil) y volver.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await esperar(400)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await esperar(400)
  // Girar el móvil.
  await page.setViewportSize({ width: vista.height, height: vista.width })
  await esperar(600)
  const girado = await inspeccionar(page)
  r.girado = girado ? { pequenos: girado.pequenos.length, desbordes: girado.desbordes } : null
  if (vista.width === 390) await page.screenshot({ path: nombre('3-girado') })
  await page.setViewportSize(vista)
  // Recargar a mitad: tiene que volver a montar sin errores.
  fase = 'recarga'
  await page.reload({ waitUntil: 'load' })
  await page.waitForFunction(() => (document.querySelector('[data-testid="juego"]')?.innerText || '').trim().length > 10, null, { timeout: 15000 }).catch(() => r.errores.push('no vuelve tras recargar'))
  await esperar(600)
  r.trasRecargar = (await page.evaluate(() => document.querySelector('[data-testid="juego"]')?.innerText || '')).slice(0, 120)
  if (vista.width === 390) await page.screenshot({ path: nombre('4-recargado') })
  r.red = red
  await ctx.close()

  // Reducir movimiento: qué sigue corriendo.
  const ctx2 = await browser.newContext({ viewport: vista, reducedMotion: 'reduce', isMobile: true, hasTouch: true })
  const p2 = await ctx2.newPage()
  await p2.goto(`${base}/#juego=${id}&lang=gl`, { waitUntil: 'load' })
  await p2.waitForFunction(() => (document.querySelector('[data-testid="juego"]')?.innerText || '').trim().length > 10, null, { timeout: 15000 }).catch(() => {})
  await esperar(600)
  if (vista.width === 390) await p2.screenshot({ path: nombre('5-gl-reducido') })
  r.textoGl = (await p2.evaluate(() => document.querySelector('[data-testid="juego"]')?.innerText || '')).slice(0, 400)
  await pulsarInicio(p2)
  await tocarAlAzar(p2, 6, 250)
  r.reducido = (await inspeccionar(p2))?.anims.filter((a) => a.infinita || a.props.some((p) => p !== 'opacity')) ?? []
  await ctx2.close()
  return r
}

export async function run() {
  construir()
  mkdirSync(CAPTURAS, { recursive: true })
  const servidor = await servir()
  const base = `http://127.0.0.1:${servidor.address().port}`
  const ids = (process.env.JUEGOS || Object.keys(ETAPAS).join(',')).split(',').filter(Boolean)
  const vistas = [{ width: 390, height: 844 }, { width: 360, height: 800 }]
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-gpu', '--disable-dev-shm-usage', '--renderer-process-limit=1'],
  })
  const resultados = []
  try {
    for (const id of ids) {
      for (const v of vistas) {
        const r = await auditarJuego(browser, base, id, v).catch((e) => ({ id, vista: `${v.width}`, errores: [`escenario: ${e}`] }))
        resultados.push(r)
        console.log(
          `${id} ${r.vista} p95=${r.p95}ms largas=${r.largas}(max ${r.largaMax}) paquete=${r.red?.carga} partida=${r.red?.partida} ` +
            `<44=${r.juego?.menos44?.length ?? '?'} <48=${r.juego?.pequenos?.length ?? '?'}/${r.reglas?.pequenos?.length ?? '?'} desbordes=${r.juego?.desbordes?.length ?? '?'} errores=${r.errores.length}`
        )
      }
    }
  } finally {
    await browser.close()
    servidor.close()
    writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify(resultados, null, 1))
  }
}
