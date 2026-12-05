// Batería del jugador: cuánto trabaja la app en las cuatro situaciones de una ruta larga con el móvil en el bolsillo.
//
//   node scenarios/bateria.mjs <base> <cookie> <token> <jugador> <lat> <lon>
//
// Un solo Chromium, perfil de móvil, CPU ×4. Por fase (parado en el mapa, andando, minijuego abierto, pestaña oculta)
// mide: % del hilo principal ocupado (TaskDuration de CDP), despertares por minuto (llamadas de setTimeout,
// setInterval y requestAnimationFrame que llegan a ejecutarse), commits de React por minuto, escrituras a
// localStorage y JSON.parse por minuto, repintados WebGL (`clear` de cualquier lienzo: mapa y capas 3D) y animaciones
// CSS en marcha (infinitas y fuera de pantalla). `top` dice de dónde sale cada despertar (trozo:línea:columna del
// código compilado; PROFUNDO=N para ver N marcos de la pila) y cada escritura (por clave).
// «Oculta» se finge (document.hidden y visibilitychange): headless no oculta la pestaña de verdad, así que mide lo que
// la app hace por su cuenta; el navegador real además para los cuadros. «parado» arranca 8 s tras entrar: todavía
// recoge restos de la carga (teselas, primer encuadre); el reposo de verdad se ve mejor en la fase del minijuego si el
// jugador no está en un nodo con reto («minijuego_sin_abrir»).
// Variables: FASE_MS (45 s), FASES=parado,andando,…, RENDERS=1 (qué componentes se repintan; pesa), TOP, PROFUNDO.
// Servidor de prueba: sim/ensayo/servidor.py (teselas falsas, nada sale a internet).
import { chromium, devices } from '../node_modules/playwright/index.mjs'

const [base, cookie, token, jugador, lat0, lon0] = process.argv.slice(2)
const FASE_MS = Number(process.env.FASE_MS || 45000)
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

const CONTADORES = `(() => {
  const c = (window.__bat = { t: 0, i: 0, raf: 0, commits: 0, ls: 0, json: 0, gl: 0, porOrigen: {} })
  for (const G of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) { if (!G) continue; const cl = G.prototype.clear; G.prototype.clear = function (...a) { c.gl++; return cl.apply(this, a) } }
  const marco = (s) => { const m = (s || '').match(/([\\w.-]+?)(-[\\w-]{8})?\\.js:(\\d+):(\\d+)/); return m ? m[1] + ':' + m[3] + ':' + m[4] : '?' }
  const PROFUNDO = ${Number(process.env.PROFUNDO || 1)}
  const origen = () => (new Error().stack || '').split('\\n').slice(3, 3 + PROFUNDO).map(marco).join('<')
  const apunta = (k) => { c.porOrigen[k] = (c.porOrigen[k] || 0) + 1 }
  const st = window.setTimeout, si = window.setInterval, ra = window.requestAnimationFrame
  window.setTimeout = function (f, ...a) { const o = 't ' + origen(); return st.call(this, typeof f === 'function' ? function (...x) { c.t++; apunta(o); return f.apply(this, x) } : f, ...a) }
  window.setInterval = function (f, ...a) { const o = 'i ' + origen(); return si.call(this, typeof f === 'function' ? function (...x) { c.i++; apunta(o); return f.apply(this, x) } : f, ...a) }
  window.requestAnimationFrame = function (f) { const o = 'r ' + origen(); return ra.call(this, function (x) { c.raf++; apunta(o); return f(x) }) }
  const si2 = Storage.prototype.setItem
  Storage.prototype.setItem = function (...a) { if (this === window.localStorage) { c.ls++; apunta('ls ' + a[0]) } return si2.apply(this, a) }
  window.addEventListener('saga:vista', (e) => apunta('vista ' + e.detail?.fase + ' ' + e.detail?.motivo))
  const jp = JSON.parse
  JSON.parse = function (...a) { c.json++; return jp.apply(this, a) }
  const quien = (f) => { const pila = [f]; while (pila.length) { const x = pila.pop(); if ((x.flags & 1) && [0, 1, 11, 14, 15].includes(x.tag)) { const t = x.elementType || x.type; const n = (t && (t.displayName || t.name)) || '?'; const k = 'R ' + n + ' ' + String(t && t.render ? t.render : t).slice(0, 50).replace(/\\s+/g, ' '); c.porOrigen[k] = (c.porOrigen[k] || 0) + 1 } if (x.sibling) pila.push(x.sibling); if (x.child) pila.push(x.child) } }
  window.__batRenders = ${process.env.RENDERS === '1'}
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { renderers: new Map(), supportsFiber: true, isDisabled: false,
    inject(r) { this.renderers.set(1, r); return 1 }, onCommitFiberRoot(_, root) { c.commits++; if (window.__batRenders) quien(root.current) }, onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {}, onScheduleFiberRoot() {}, checkDCE() {} }
})()`

const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({
  ...devices['Pixel 7'],
  deviceScaleFactor: 1,
  viewport: { width: 360, height: 640 },
  geolocation: { latitude: Number(lat0), longitude: Number(lon0), accuracy: 8 },
  permissions: ['geolocation'],
  locale: 'es-ES',
  timezoneId: 'Europe/Madrid',
})
await ctx.addInitScript(CONTADORES)
await ctx.addCookies([{ name: cookie, value: token, url: base }])
const page = await ctx.newPage()
const cdp = await ctx.newCDPSession(page)
await cdp.send('Performance.enable')
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
page.on('pageerror', (e) => console.log('pageerror', String(e.message).slice(0, 160)))

async function pulsar(fuente) {
  return page.evaluate((f) => {
    const r = new RegExp(f, 'i')
    const b = [...document.querySelectorAll('button, [role="button"]')].find((el) => {
      const t = (el.innerText || el.getAttribute('aria-label') || '').trim()
      return el.offsetParent !== null && !el.disabled && r.test(t)
    })
    if (b) b.click()
    return b ? (b.innerText || '').trim().slice(0, 40) : null
  }, fuente).catch(() => null)
}

await page.goto(`${base}/player/${jugador}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
const limite = Date.now() + 240000
while (Date.now() < limite) {
  const t = await page.evaluate(() => document.querySelector('[data-saga-player-hud="bottom"]')?.innerText || '').catch(() => '')
  if (/Abrir nodo|Acércate|Ya estás|Herramientas|\bm\b/.test(t)) break
  await pulsar('^(✓ )?Listo$|Seguir sin eso|^Empezar|^Comezar|Entendido|^Siguiente|^Vamos|^Jugar|^Entrar ya$|^Cerrar$|^Vale$|^Saltar|^Entrar igualmente')
  await esperar(2500)
}
await esperar(8000) // que se asiente la carga

async function metricas() {
  const { metrics } = await cdp.send('Performance.getMetrics')
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]))
  const p = await page.evaluate(() => {
    const anims = document.getAnimations().filter((a) => a.playState === 'running')
    const fuera = anims.filter((a) => {
      const el = a.effect?.target
      if (!el || !el.getBoundingClientRect) return false
      const r = el.getBoundingClientRect()
      return r.width === 0 || r.height === 0 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth
    })
    const inf = anims.filter((a) => a.effect?.getTiming?.().iterations === Infinity)
    const nombres = [...new Set(inf.map((a) => a.animationName || a.id || '?'))].slice(0, 12)
    return { ...window.__bat, porOrigen: { ...window.__bat.porOrigen }, anim: anims.length, animInf: inf.length, animFuera: fuera.length, nombres }
  })
  return { task: m.TaskDuration, script: m.ScriptDuration, layout: m.LayoutCount, recalc: m.RecalcStyleCount, ...p }
}

function delta(a, b, ms) {
  const min = ms / 60000
  const origenes = Object.entries(b.porOrigen).map(([k, v]) => [k, v - (a.porOrigen[k] || 0)]).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]).slice(0, Number(process.env.TOP || 10))
  return {
    ocupado: ((b.task - a.task) / (ms / 1000) * 100).toFixed(1) + ' %',
    script: ((b.script - a.script) / (ms / 1000) * 100).toFixed(1) + ' %',
    despertares_min: Math.round((b.t + b.i + b.raf - a.t - a.i - a.raf) / min),
    timeouts_min: Math.round((b.t - a.t) / min), intervals_min: Math.round((b.i - a.i) / min), raf_min: Math.round((b.raf - a.raf) / min),
    commits_min: Math.round((b.commits - a.commits) / min),
    gl_clear_min: Math.round((b.gl - a.gl) / min),
    localStorage_min: Math.round((b.ls - a.ls) / min), json_min: Math.round((b.json - a.json) / min),
    layouts_min: Math.round((b.layout - a.layout) / min), estilos_min: Math.round((b.recalc - a.recalc) / min),
    anim: b.anim, animInf: b.animInf, animFuera: b.animFuera, nombres: b.nombres.join(','),
    top: origenes.map(([k, v]) => `${k}=${Math.round(v / min)}`).join(' | '),
  }
}

const FASES = (process.env.FASES || 'parado,andando,minijuego,oculta').split(',')
async function fase(nombre, durante) {
  if (!FASES.some((f) => nombre.startsWith(f))) return
  const a = await metricas()
  const t0 = Date.now()
  await durante?.()
  const resto = FASE_MS - (Date.now() - t0)
  if (resto > 0) await esperar(resto)
  const b = await metricas()
  const r = delta(a, b, Date.now() - t0)
  console.log(JSON.stringify({ fase: nombre, ...r }))
}

await fase('parado_mapa')

// Andando: 1 lectura por segundo a 1,3 m/s hacia el norte (lejos del nodo y de vuelta no importa: se mide el coste).
await fase('andando', async () => {
  let lat = Number(lat0)
  const fin = Date.now() + FASE_MS
  while (Date.now() < fin - 1000) {
    lat += 1.3 / 111320
    await ctx.setGeolocation({ latitude: lat, longitude: Number(lon0), accuracy: 6 + Math.random() * 4 })
    await esperar(1000)
  }
})
await ctx.setGeolocation({ latitude: Number(lat0), longitude: Number(lon0), accuracy: 8 })
await esperar(4000)

// Minijuego: abrir el nodo (si el jugador está en él) y medir con la hoja abierta.
const abierto = await pulsar('Abrir nodo|^Abrir$|Empezar reto|^Jugar')
await esperar(3000)
await pulsar('^Empezar|^Jugar|^Comenzar')
await fase('minijuego' + (abierto ? '' : '_sin_abrir'))
await page.keyboard.press('Escape').catch(() => {})
await pulsar('^Cerrar$|^✕$|^×$|^Volver$')
await esperar(3000)

await page.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
  document.dispatchEvent(new Event('visibilitychange'))
})
await esperar(3000)
await fase('oculta')

await browser.close()
