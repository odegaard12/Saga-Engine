// La capa de navegadores del ensayo general: N jugadores en Chromium sin ventana con la app de verdad, cada uno con
// sus averías (ver AVERIAS en run.py), y un navegador de organizador que hace acciones de campo. Lo lanza run.py:
//
//   node sim/ensayo/jugadores.mjs <plan.json>
//
// `plan.json` lo escribe run.py (jugadores, puertos, ruta, semilla, calendario). Todo lo que pasa va a
// <salida>/eventos.jsonl (una línea por evento) y el resumen de cada móvil a <salida>/moviles.json.
// Determinista con la semilla: el azar de cada jugador sale de `semilla-nombre`.
import fs from 'node:fs'
import path from 'node:path'
import { chromium, devices, request } from '../playwright-bench/node_modules/playwright/index.mjs'

const plan = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const SALIDA = plan.salida
fs.mkdirSync(path.join(SALIDA, 'capturas'), { recursive: true })
const T0 = Date.now()
const FIN = T0 + plan.duracion_ms
const quedan = () => FIN - Date.now()
const seg = () => Math.round((Date.now() - T0) / 1000)
const esperar = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)))
const flujo = fs.createWriteStream(path.join(SALIDA, 'eventos.jsonl'), { flags: 'a' })
function evento(jugador, tipo, datos = {}) {
  const linea = { t: seg(), jugador, tipo, ...datos }
  flujo.write(JSON.stringify(linea) + '\n')
  if (/fallo|atasc|error|aviso/.test(tipo) || process.env.ENSAYO_VERBOSO) console.log(`[${String(linea.t).padStart(5)} s] ${jugador} ${tipo} ${JSON.stringify(datos).slice(0, 220)}`)
}

// Azar con semilla (mulberry32 sobre un hash del texto): mismo plan, mismas decisiones.
function azar(texto) {
  let h = 1779033703 ^ texto.length
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19))
  let a = h >>> 0
  const f = () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  f.entre = (x, y) => x + f() * (y - x)
  f.elegir = (lista) => lista[Math.floor(f() * lista.length)]
  return f
}

const ETAPAS = plan.etapas
const N = ETAPAS.length
const PASO_MPS = 1.3

function metros(a, b) {
  const R = 6371000, rad = (x) => (x * Math.PI) / 180
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

// Contadores dentro de la página: temporizadores, cuadros, contextos WebGL vivos y el reloj desfasado si toca.
const SCRIPT_DE_PAGINA = (desfaseMs) => `(() => {
  const D = Date
  if (${desfaseMs}) {
    const ahora = D.now.bind(D)
    function F(...a) { if (!(this instanceof F)) return D(); return a.length ? new D(...a) : new D(ahora() + ${desfaseMs}) }
    F.prototype = D.prototype; F.now = () => ahora() + ${desfaseMs}; F.parse = D.parse; F.UTC = D.UTC
    window.Date = F
  }
  const c = (window.__ensayo = { timeouts: 0, intervals: 0, raf: 0, webglCreados: 0, lienzos: [] })
  const st = window.setTimeout, si = window.setInterval, ra = window.requestAnimationFrame
  window.setTimeout = function (...a) { c.timeouts++; return st.apply(this, a) }
  window.setInterval = function (...a) { c.intervals++; return si.apply(this, a) }
  window.requestAnimationFrame = function (...a) { c.raf++; return ra.apply(this, a) }
  const gc = HTMLCanvasElement.prototype.getContext
  const vistos = new WeakSet()
  HTMLCanvasElement.prototype.getContext = function (tipo, ...r) {
    const x = gc.call(this, tipo, ...r)
    if (x && /webgl/i.test(String(tipo)) && !vistos.has(x)) { vistos.add(x); c.webglCreados++; c.lienzos.push(new WeakRef(x)) }
    return x
  }
  c.webglVivos = () => c.lienzos.filter((r) => { const x = r.deref(); return x && x.canvas && x.canvas.isConnected && !x.isContextLost() }).length
})()`

// ---------------------------------------------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------------------------------------------
async function pulsar(page, fuente, excepto = null) {
  return page
    .evaluate(
      ([f, x]) => {
        const r = new RegExp(f, 'i'), no = x ? new RegExp(x, 'i') : null
        const b = [...document.querySelectorAll('button, [role="button"]')].find((el) => {
          const t = (el.innerText || el.getAttribute('aria-label') || '').trim()
          return el.offsetParent !== null && !el.disabled && r.test(t) && !(no && no.test(t))
        })
        if (b) b.click()
        return b ? (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 40) : null
      },
      [fuente, excepto]
    )
    .catch(() => null)
}

const leerPantalla = (page) =>
  page
    .evaluate(() => {
      const hud = document.querySelector('[data-saga-player-hud="bottom"]')?.innerText || ''
      const texto = document.body?.innerText || ''
      const m = texto.match(/Ensayo (\d+) ·/)
      return { hud, texto: texto.slice(0, 1500), nodo: m ? Number(m[1]) - 1 : null }
    })
    .catch(() => ({ hud: '', texto: '', nodo: null }))

const ONBOARDING = '^(✓ )?Listo$|Seguir sin eso|^Empezar|^Comezar|Entendido|^Siguiente|^Vamos|^Jugar|^Entrar ya$|^Cerrar$|^Vale$|^Saltar'

async function entrar(j, page) {
  await page.goto(`${j.base}/player/${j.nombre}`, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch((e) => evento(j.nombre, 'aviso_carga', { e: String(e.message).slice(0, 120) }))
  const limite = Date.now() + 12 * 60000
  const paciencia = Date.now() + 6 * 60000 // como haría alguien con poca cobertura: a los 6 min, «Entrar igualmente»
  let entrarIgual = 0
  while (Date.now() < limite) {
    const p = await leerPantalla(page)
    if (p.nodo !== null && /Abrir nodo|Acércate|Ya estás|m\b|Herramientas/.test(p.hud + p.texto) && !/Bajando el mapa|Preparando tu partida/.test(p.texto)) return true
    if (/Completada|completada|¡Lo has logrado|Has terminado/.test(p.texto) || new RegExp(`${N}/${N}`).test(p.texto)) return true
    if (Date.now() > paciencia && /Entrar igualmente/.test(p.texto) && !entrar.avisado?.[j.nombre]) {
      entrar.avisado = { ...(entrar.avisado || {}), [j.nombre]: true }
      evento(j.nombre, 'aviso_carga_lenta', { texto: p.texto.slice(0, 160) })
      await pulsar(page, '^Entrar igualmente')
    }
    if (/No se ha podido completar/.test(p.texto) && ++entrarIgual > 3) {
      evento(j.nombre, 'aviso_carga_incompleta', { texto: p.texto.slice(0, 200) })
      await pulsar(page, '^Entrar igualmente')
    }
    await pulsar(page, ONBOARDING)
    await esperar(2500)
  }
  return false
}

async function cerrarHojas(page) {
  for (let i = 0; i < 3; i++) {
    const c = await pulsar(page, '^Cerrar$|^✕$|^×$|^Volver$|^Listo$|^Continuar$|^Seguir$|Entendido|^Vale$|^OK$')
    await page.keyboard.press('Escape').catch(() => {})
    if (!c) break
    await esperar(400)
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Un jugador
// ---------------------------------------------------------------------------------------------------------------
class Movil {
  constructor(browser, j) {
    this.browser = browser
    this.j = j
    this.rnd = azar(`${plan.semilla}-${j.nombre}`)
    this.averias = new Set(j.averias)
    this.pos = { lat: ETAPAS[0].lat - 0.0006, lon: ETAPAS[0].lon - 0.0004 }
    this.gpsCongelado = false
    this.sinRed = false
    this.consola = []
    this.errores = []
    this.muestras = []
    this.nodos = []
    this.acciones = []
    this.resultado = { jugador: j.nombre, averias: j.averias }
  }

  log(tipo, datos) {
    evento(this.j.nombre, tipo, datos)
  }

  async abrirContexto() {
    const disp = this.rnd() < 0.5 ? devices['iPhone 14'] : devices['Pixel 7']
    this.ctx = await this.browser.newContext({
      ...disp,
      // A 1x: el iPhone 14 son 3x (1170x2532 píxeles) y el mapa 3D por software se come la CPU; con diez navegadores
      // no entraba ni el segundo. Mismo teléfono (táctil, móvil, agente), un noveno de los píxeles.
      deviceScaleFactor: plan.escala_pantalla ?? 1,
      viewport: { width: 360, height: 640 }, // 640x360 de pantalla, en vertical (en horizontal sale «gira el móvil»)
      geolocation: { latitude: this.pos.lat, longitude: this.pos.lon, accuracy: 8 },
      // El tramposo no da permiso de cámara (como quien lo deniega): tira del código de respaldo.
      permissions: plan.camara && !this.averias.has('tramposo') ? ['geolocation', 'camera'] : ['geolocation'],
      locale: 'es-ES',
      timezoneId: 'Europe/Madrid',
    })
    const desfase = this.averias.has('reloj') ? 7 * 60000 : this.averias.has('reloj_atras') ? -4 * 60000 : 0
    await this.ctx.addInitScript(SCRIPT_DE_PAGINA(desfase))
    await this.ctx.addCookies([{ name: plan.cookie, value: this.j.token, url: this.j.base }])
    await this.nuevaPagina()
  }

  async nuevaPagina() {
    this.page = await this.ctx.newPage()
    const yo = this.j.nombre
    this.page.on('console', (m) => {
      if (m.type() !== 'error') return
      const t = m.text().slice(0, 300)
      this.consola.push({ t: seg(), texto: t, offline: this.sinRed })
    })
    this.page.on('pageerror', (e) => {
      this.errores.push({ t: seg(), texto: String(e.message).slice(0, 300) })
      evento(yo, 'error_js', { e: String(e.message).slice(0, 200) })
    })
    this.page.on('crash', () => evento(yo, 'fallo_pestana_rota', {}))
    this.cdp = await this.ctx.newCDPSession(this.page)
    await this.cdp.send('Performance.enable').catch(() => {})
  }

  async ponerGps(lat, lon, precision = 8) {
    if (this.gpsCongelado) return
    const p = this.averias.has('tramposo') ? 60 : precision
    const jit = this.rnd.entre(3, 15)
    const ang = this.rnd() * 2 * Math.PI
    const dLat = (jit * Math.cos(ang)) / 111320, dLon = (jit * Math.sin(ang)) / (111320 * Math.cos((lat * Math.PI) / 180))
    await this.ctx.setGeolocation({ latitude: lat + dLat, longitude: lon + dLon, accuracy: p }).catch(() => {})
  }

  async red(offline, motivo) {
    if (this.sinRed === offline) return
    this.sinRed = offline
    await this.ctx.setOffline(offline).catch(() => {})
    this.log(offline ? 'sin_red' : 'con_red', { motivo })
  }

  async muestra() {
    try {
      const { metrics } = await this.cdp.send('Performance.getMetrics')
      const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]))
      const pag = await this.page.evaluate(async () => {
        const c = window.__ensayo || {}
        let ls = 0
        try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); ls += k.length + (localStorage.getItem(k) || '').length } } catch {}
        let est = {}
        try { est = await navigator.storage.estimate() } catch {}
        return { timeouts: c.timeouts, intervals: c.intervals, raf: c.raf, webglCreados: c.webglCreados, webglVivos: c.webglVivos ? c.webglVivos() : null, ls, almacen: est.usage || 0 }
      })
      this.muestras.push({
        t: seg(), heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(1), nodosDom: m.Nodes, oyentes: m.JSEventListeners,
        cpuS: +(m.TaskDuration || 0).toFixed(1), scriptS: +(m.ScriptDuration || 0).toFixed(1), ...pag, sinRed: this.sinRed,
      })
    } catch {
      /* página recargándose o congelada */
    }
  }

  async andarHasta(destino, ritmo) {
    const d = metros(this.pos, destino)
    const v = PASO_MPS * this.rnd.entre(0.85, 1.25) * ritmo
    const pasos = Math.max(1, Math.round(d / v / 2)) // un fix cada ~2 s
    const proxy = this.averias.has('proxy') && this.rnd() < 0.35 ? Math.floor(pasos * this.rnd.entre(0.2, 0.6)) : -1
    const desde = { ...this.pos }
    for (let i = 1; i <= pasos; i++) {
      if (quedan() < 0) return
      const f = i / pasos
      this.pos = { lat: desde.lat + (destino.lat - desde.lat) * f, lon: desde.lon + (destino.lon - desde.lon) * f }
      if (i === proxy) {
        this.gpsCongelado = true
        this.log('tunel_sin_gps', { pasos: Math.round(pasos * 0.3) })
      }
      if (this.gpsCongelado && i >= proxy + Math.round(pasos * 0.3)) this.gpsCongelado = false
      await this.ponerGps(this.pos.lat, this.pos.lon)
      await esperar(2000 / ritmo)
    }
    this.gpsCongelado = false
    // Ya en el sitio, cerca del centro (como quien busca el poste).
    this.pos = { lat: destino.lat, lon: destino.lon }
    await this.ponerGps(destino.lat, destino.lon, 6)
  }

  async nodoEnPantalla() {
    return (await leerPantalla(this.page)).nodo
  }

  // ---- un nodo -----------------------------------------------------------------------------------------------
  async resolver(i) {
    const e = ETAPAS[i]
    const page = this.page
    const inicio = Date.now()
    const juego = e.game_id
    let abierto = null
    for (let k = 0; k < 40 && !abierto; k++) {
      abierto = await pulsar(page, '^Abrir nodo|^Escanear la pegatina|^Escanear')
      if (!abierto) {
        await this.ponerGps(e.lat, e.lon, 5)
        await pulsar(page, ONBOARDING)
        await esperar(1500)
        const ahora = await this.nodoEnPantalla()
        if (ahora !== null && ahora !== i) return { cambio: ahora }
      }
    }
    if (!abierto) return { fallo: 'no se pudo abrir el nodo (sin «Abrir nodo»)' }
    // La historia del nodo: «Registrar el paso» (punto de control, sin tiempo) o «Continuar a la prueba».
    for (let k = 0; k < 6; k++) {
      if (await pulsar(page, '^Registrar el paso|^Continuar a la prueba|^Rexistrar o paso|^Continuar á proba')) break
      await esperar(700)
    }
    const avionAqui = this.averias.has('avion_minijuego') && /circuit|word|motion|bearing|count|cuenta|trampa|logic|sequence|mosaic|maze|radar|mastermind|balanza|interrog/.test(juego) && this.rnd() < 0.5
    if (avionAqui) await this.red(true, 'modo avión en pleno minijuego')
    if (this.averias.has('recargas') && this.rnd() < 0.25) {
      this.log('recarga_en_nodo', { nodo: i })
      await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {})
      await entrar(this.j, page)
      await pulsar(page, '^Abrir nodo')
    }
    // Rato «jugando»: toques sobre la hoja para que el minijuego se dibuje, anime y escuche.
    const jugar = this.ritmoNodo()
    const hastaJugar = Date.now() + jugar
    let modo = 'respaldo'
    // Pegatina: el escáner lee la de la cámara de mentira (si la hay) y el nodo avanza solo.
    if (e.qr_payload && plan.camara && !this.averias.has('tramposo')) {
      const hasta = Date.now() + 40000
      while (Date.now() < hasta) {
        const ahora = await this.nodoEnPantalla()
        if (ahora !== null && ahora !== i) return { hecho: true, modo: 'qr_camara', ms: Date.now() - inicio }
        // La hoja primero dice «He llegado · Continuar»; después viene el escáner.
        await pulsar(page, '^(✅\s*)?He llegado|^Escanear|^Abrir (la )?cámara|^Leer|^Usar la cámara|^Abrir nodo|^Continuar$')
        await esperar(1500)
      }
      this.log('aviso_qr_no_leido', { nodo: i + 1, texto: (await leerPantalla(page)).texto.slice(0, 300) })
      await this.captura(`qr-${i + 1}`)
    }
    while (Date.now() < hastaJugar && quedan() > 0) {
      // Nodos de llegada (mapa mudo, pegatina sin cámara que ya marca «Has llegado»): el botón de la propia hoja.
      if (await pulsar(page, '^(✅\s*)?He llegado|^(✅\s*)?Cheguei')) {
        modo = 'llegada'
        await esperar(2500)
        const ya = await this.nodoEnPantalla()
        if (ya !== null && ya !== i) break
      }
      const recogido = await pulsar(page, '^Recoger')
      if (recogido) {
        modo = 'recoger'
        break
      }
      if (juego === 'cuenta_senales' && (await this.cuentaSenales(e))) {
        modo = 'resuelto'
        break
      }
      const ahora = await this.nodoEnPantalla()
      if (ahora !== null && ahora !== i) return { hecho: true, modo: 'solo', ms: Date.now() - inicio }
      const caja = await page.locator('.saga-sheet, [role="dialog"]').first().boundingBox().catch(() => null)
      if (caja) await page.mouse.click(caja.x + caja.width * this.rnd.entre(0.2, 0.8), caja.y + caja.height * this.rnd.entre(0.25, 0.6)).catch(() => {})
      await esperar(this.rnd.entre(1500, 4000))
    }
    if (modo === 'llegada' && (await this.nodoEnPantalla()) !== i) modo = 'llegada'
    else if (modo === 'llegada') modo = 'respaldo'
    if (modo === 'respaldo' && e.qr_payload) {
      // Pegatina que la cámara no leyó: el código impreso en la casilla del propio escáner (como quien no tiene cámara).
      await pulsar(page, '^Escanear la pegatina|^Escanear')
      await esperar(1500)
      const casilla = page.locator('input[placeholder^="Ej. "], input[placeholder^="Ex. "]').first()
      if (await casilla.isVisible().catch(() => false)) {
        await casilla.fill(e.qr_payload).catch(() => {})
        await casilla.press('Enter').catch(() => {})
        modo = 'qr_a_mano'
      }
    }
    if (modo === 'respaldo') {
      const codigo = e.qr_payload || e.answer
      const ok = await this.escribirRespaldo(codigo, e.answer)
      if (!ok) modo = 'herramientas'
    }
    if (modo === 'herramientas') await this.herramientas(e.answer)
    if (avionAqui) {
      await esperar(this.rnd.entre(20000, 60000))
      await this.red(false, 'fin del modo avión')
    }
    // ¿Avanzó? Lo dice la pantalla (el móvil avanza solo aunque no haya red).
    const limite = Date.now() + 90000
    while (Date.now() < limite) {
      const ahora = await this.nodoEnPantalla()
      const p = await leerPantalla(page)
      if ((ahora !== null && ahora !== i) || new RegExp(`${N}/${N}`).test(p.texto) && i === N - 1) return { hecho: true, modo, ms: Date.now() - inicio }
      await pulsar(page, '^Continuar|^Seguir|^Siguiente|^Vale$|^OK$|Entendido|^Cerrar$')
      await esperar(1500)
    }
    if (quedan() < 0) return { agotado: true }
    await this.captura(`no-avanza-${i + 1}`)
    return { fallo: `tras ${modo} el nodo no avanzó`, texto: (await leerPantalla(page)).texto.slice(0, 300) }
  }

  ritmoNodo() {
    return this.rnd.entre(plan.nodo_ms[0], plan.nodo_ms[1])
  }

  async cuentaSenales(e) {
    const respuestas = (e.config?.questions || []).map((q) => String(q.answer))
    const campos = this.page.locator('input[inputmode="numeric"], input[type="number"]')
    const n = await campos.count().catch(() => 0)
    if (!n) return false
    for (let k = 0; k < n && k < respuestas.length; k++) await campos.nth(k).fill(respuestas[k]).catch(() => {})
    await pulsar(this.page, '^Comprobar|^Responder|^Enviar|^Siguiente|^Validar|^Hecho')
    await esperar(1500)
    // Un formulario por pregunta: rellenar la siguiente si aparece.
    const n2 = await campos.count().catch(() => 0)
    if (n2) {
      await campos.first().fill(respuestas[respuestas.length - 1]).catch(() => {})
      await pulsar(this.page, '^Comprobar|^Responder|^Enviar|^Siguiente|^Validar|^Hecho')
    }
    return true
  }

  async escribirRespaldo(codigo, alternativo) {
    const page = this.page
    for (let k = 0; k < 8; k++) {
      if (await page.locator('.mg-respaldo-campo').first().isVisible().catch(() => false)) break
      await page.locator('.mg-respaldo-boton').first().click({ timeout: 2000 }).catch(() => {})
      await esperar(700)
    }
    const campo = page.locator('.mg-respaldo-campo').first()
    if (!(await campo.isVisible().catch(() => false))) {
      this.log('aviso_sin_casilla_de_respaldo', {})
      return false
    }
    for (const c of [codigo, alternativo]) {
      if (!c) continue
      await campo.fill(c).catch(() => {})
      await page.locator('.mg-respaldo-validar').first().click({ timeout: 3000 }).catch(() => {})
      await esperar(2500)
      if (!(await campo.isVisible().catch(() => false))) return true
    }
    return true
  }

  async herramientas(codigo) {
    this.log('rescate_herramientas', {})
    await cerrarHojas(this.page)
    await pulsar(this.page, '^Herramientas')
    await esperar(800)
    const campo = this.page.locator('input[placeholder]').filter({ hasNot: this.page.locator('.mg-respaldo-campo') }).last()
    await campo.fill(codigo).catch(() => {})
    await campo.press('Enter').catch(() => {})
    await esperar(2000)
    await cerrarHojas(this.page)
  }

  async ladoB() {
    // Lo que hace la gente entre nodos sin que el juego lo pida: mochila, tienda, clasificación, ayuda.
    const que = this.rnd.elegir(['Mochila', 'Tienda de ropa', 'Trofeo', '\\?', 'Ver todos los nodos', '2D|3D'])
    const ok = await pulsar(this.page, `^(${que})$`)
    if (ok) {
      this.acciones.push({ t: seg(), que: ok })
      await esperar(this.rnd.entre(2000, 6000))
      if (/Tienda/.test(ok)) await pulsar(this.page, '^Comprar|^Probar|^Ponerme')
      await cerrarHojas(this.page)
    }
  }

  async fondo(ms, motivo) {
    // Al bolsillo: otra pestaña delante (la del juego queda oculta) y la página congelada, como hace el móvil.
    this.log('al_bolsillo', { s: Math.round(ms / 1000), motivo })
    const otra = await this.ctx.newPage().catch(() => null)
    await otra?.bringToFront().catch(() => {})
    await esperar(1500)
    await this.cdp.send('Page.setWebLifecycleState', { state: 'frozen' }).catch(() => {})
    const hasta = Date.now() + ms
    // Sigue andando con el móvil en el bolsillo.
    while (Date.now() < hasta && quedan() > 0) await esperar(2000)
    await this.cdp.send('Page.setWebLifecycleState', { state: 'active' }).catch(() => {})
    await this.page.bringToFront().catch(() => {})
    await otra?.close().catch(() => {})
    this.log('del_bolsillo', {})
  }

  async matar() {
    this.log('app_cerrada', { sinRed: this.sinRed })
    await this.page.close().catch(() => {})
    await esperar(3000)
    await this.nuevaPagina()
    const ok = await entrar(this.j, this.page)
    this.log(ok ? 'app_reabierta' : 'fallo_app_no_vuelve', { sinRed: this.sinRed })
  }

  async segundoMovil() {
    this.log('segundo_movil', {})
    const ctx2 = await this.browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, geolocation: { latitude: this.pos.lat, longitude: this.pos.lon, accuracy: 10 }, permissions: ['geolocation'] })
    await ctx2.addCookies([{ name: plan.cookie, value: this.j.token, url: this.j.base }])
    const p2 = await ctx2.newPage()
    p2.on('pageerror', (e) => this.errores.push({ t: seg(), texto: 'segundo móvil: ' + String(e.message).slice(0, 200) }))
    await entrar(this.j, p2)
    this.otro = { ctx2, p2, hasta: Date.now() + Math.min(5 * 60000, quedan() / 3) }
  }

  // ---- la ruta -----------------------------------------------------------------------------------------------
  async cortesDeRed() {
    if (!this.averias.has('a_saltos')) return
    const escala = plan.duracion_ms / 1800000 // los cortes de 30-300 s son de una ruta de 30 min
    while (quedan() > 0 && !this.terminado) {
      await esperar(this.rnd.entre(60000, 240000) * Math.max(0.5, escala))
      if (this.terminado || quedan() < 0) break
      await this.red(true, 'cobertura a saltos')
      await esperar(this.rnd.entre(30000, 300000) * Math.min(1, Math.max(0.3, escala)))
      await this.red(false, 'vuelve la cobertura')
    }
  }

  async run() {
    await this.abrirContexto()
    this.muestreo = setInterval(() => this.muestra(), plan.muestra_ms)
    const cortes = this.cortesDeRed()
    if (!(await entrar(this.j, this.page))) {
      this.resultado.fallo = 'no llegó al mapa'
      this.log('fallo_no_entra', { texto: (await leerPantalla(this.page)).texto.slice(0, 300) })
      await this.captura('no-entra')
      return this.cerrar(cortes)
    }
    this.log('en_el_mapa', {})
    const ritmo = plan.ritmo
    const planB = new Set([2, 6, 11, 15].map((x) => (x + Math.floor(this.rnd() * 3)) % N))
    let atascos = 0
    let ultimo = -1
    let espera = 0
    while (quedan() > 0) {
      let i = await this.nodoEnPantalla()
      const p = await leerPantalla(this.page)
      if (i === null) {
        if (/¡?Misión completada|Has completado|terminad/i.test(p.texto) || new RegExp(`${N}/${N}`).test(p.texto)) break
        if (++espera > 20) {
          this.resultado.fallo = 'la pantalla no enseña ningún nodo'
          await this.captura('sin-nodo')
          break
        }
        await pulsar(this.page, ONBOARDING)
        await esperar(3000)
        continue
      }
      espera = 0
      if (i === ultimo) atascos++
      else atascos = 0
      ultimo = i
      if (atascos >= 3) {
        this.resultado.fallo = `atascado en el nodo ${i + 1} (${ETAPAS[i].game_id})`
        this.log('fallo_atascado', { nodo: i + 1, texto: p.texto.slice(0, 300) })
        await this.captura(`atasco-${i + 1}`)
        break
      }
      await this.andarHasta(ETAPAS[i], ritmo)
      if (this.averias.has('tramposo') && i === 4 && !this.trampaHecha) {
        this.trampaHecha = true
        this.log('trampa_salto_gps', {})
        await this.ctx.setGeolocation({ latitude: ETAPAS[Math.min(N - 1, i + 3)].lat, longitude: ETAPAS[Math.min(N - 1, i + 3)].lon, accuracy: 5 })
        await esperar(4000)
        await this.ponerGps(ETAPAS[i].lat, ETAPAS[i].lon)
      }
      const r = await this.resolver(i)
      if (r.agotado || quedan() < 0) {
        this.resultado.agotado = `se acabó el tiempo de la prueba en el nodo ${i + 1}`
        break
      }
      if (r.cambio !== undefined) {
        this.log('el_nodo_cambio_solo', { de: i + 1, a: r.cambio + 1 })
        continue
      }
      this.nodos.push({ nodo: i + 1, juego: ETAPAS[i].game_id, ...r, t: seg(), sinRed: this.sinRed })
      this.log(r.hecho ? 'nodo_hecho' : 'fallo_nodo', { nodo: i + 1, juego: ETAPAS[i].game_id, modo: r.modo, s: Math.round((r.ms || 0) / 1000), fallo: r.fallo })
      if (!r.hecho) {
        await this.captura(`nodo-${i + 1}`)
        await cerrarHojas(this.page)
        await this.herramientas(ETAPAS[i].answer)
        continue
      }
      await cerrarHojas(this.page)
      if (i === N - 1) break
      // Entre nodos: lo que hace la gente y las averías de este jugador.
      if (planB.has(i)) await this.ladoB()
      if (this.averias.has('recargas') && this.rnd() < 0.3) {
        this.log('recarga', { nodo: i + 1 })
        await this.page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {})
        await entrar(this.j, this.page)
      }
      if (this.averias.has('recargas') && i === 8) {
        await this.red(true, 'matar la app sin red')
        await this.matar()
        await this.red(false, 'tras reabrir')
      }
      if (this.averias.has('bolsillo') && this.rnd() < 0.4) await this.fondo(this.rnd.entre(45000, 150000), 'pantalla apagada')
      if (this.averias.has('dos_moviles') && i === 5) await this.segundoMovil()
      if (this.otro && Date.now() > this.otro.hasta) {
        await this.otro.ctx2.close().catch(() => {})
        this.otro = null
        this.log('segundo_movil_fuera', {})
      }
    }
    this.terminado = true
    await this.final()
    return this.cerrar(cortes)
  }

  async final() {
    await this.red(false, 'fin: con red para que suba todo')
    await esperar(plan.espera_final_ms)
    await cerrarHojas(this.page)
    const p = await leerPantalla(this.page)
    this.resultado.texto_final = p.texto.slice(0, 1200)
    // La cola del móvil: lo que quede sin subir.
    this.resultado.cola = await this.page
      .evaluate(
        () =>
          new Promise((ok) => {
            const r = indexedDB.open('saga-engine-offline-v1')
            r.onerror = () => ok({ error: 'idb' })
            r.onsuccess = () => {
              try {
                const db = r.result
                if (!db.objectStoreNames.contains('event_queue')) return ok({ pendientes: 0, total: 0 })
                const q = db.transaction('event_queue').objectStore('event_queue').getAll()
                q.onsuccess = () => {
                  const todos = q.result || []
                  ok({ total: todos.length, pendientes: todos.filter((e) => !['synced', 'accepted', 'done'].includes(String(e.status || e.sync_status || ''))).length, tipos: todos.slice(0, 20).map((e) => [e.type || e.event_type, e.status || e.sync_status, e.payload?.level_before, e.last_error || e.motivo || '', e.retry_count]) })
                }
                q.onerror = () => ok({ error: 'getAll' })
              } catch (err) {
                ok({ error: String(err) })
              }
            }
          })
      )
      .catch((e) => ({ error: String(e.message) }))
    // La clasificación que ENSEÑA este móvil.
    await pulsar(this.page, '^Trofeo$')
    await esperar(2500)
    this.resultado.clasificacion = await this.page
      .evaluate(() => [...document.querySelectorAll('.saga-rk-fila[data-user]')].map((f) => ({ user: f.getAttribute('data-user'), texto: f.innerText.replace(/\s+/g, ' ').trim() })))
      .catch(() => [])
    await this.captura('final')
    await cerrarHojas(this.page)
  }

  async captura(nombre) {
    await this.page.screenshot({ path: path.join(SALIDA, 'capturas', `${this.j.nombre}-${nombre}.png`) }).catch(() => {})
  }

  async cerrar(cortes) {
    this.terminado = true
    clearInterval(this.muestreo)
    await this.muestra()
    await this.otro?.ctx2.close().catch(() => {})
    await this.ctx.setOffline(false).catch(() => {})
    await Promise.race([cortes, esperar(1000)])
    Object.assign(this.resultado, { nodos: this.nodos, consola: this.consola, errores: this.errores, muestras: this.muestras, acciones: this.acciones })
    await this.ctx.close().catch(() => {})
    return this.resultado
  }
}

// ---------------------------------------------------------------------------------------------------------------
// El organizador: el panel abierto toda la ruta y acciones de campo en el calendario
// ---------------------------------------------------------------------------------------------------------------
async function organizador() {
  // Sin navegador (25/11): las acciones de campo por la API con la sesión del panel, como las
  // manda su cola (mismo op_id en cada reintento). El panel en sí lo prueba su propio banco.
  const res = { acciones: [], errores: [], consola: [], muestras: [] }
  const base = plan.admin_base
  const api0 = await request.newContext({ baseURL: base, extraHTTPHeaders: { Origin: base } })
  const r = await api0.post('/api/admin/login', { data: { password: plan.clave_admin } })
  evento('ADMIN', r.ok() ? 'admin_dentro' : 'fallo_admin_login', { estado: r.status() })
  const api = async (ruta, cuerpo) => {
    try {
      const x = await api0.post(ruta, { data: cuerpo, timeout: 30000 })
      let j = null
      try { j = await x.json() } catch {}
      return { estado: x.status(), j }
    } catch (e) {
      return { estado: 0, j: { error: String(e.message).slice(0, 120) } }
    }
  }
  for (const a of plan.acciones_admin) {
    await esperar(T0 + a.t_ms - Date.now())
    if (quedan() < 0) break
    let cuerpo, ruta
    const opId = `ensayo-${plan.semilla}-${a.que}-${a.jugador}-${a.t_ms}`
    if (a.que === 'mas_minuto' || a.que === 'penalizar') {
      ruta = '/api/admin/jugador/tiempo'
      cuerpo = { profile_id: a.jugador, segundos: a.que === 'mas_minuto' ? 60 : 120, motivo: `ensayo ${a.que}`, op_id: opId }
    } else {
      ruta = '/api/admin/profile-action'
      cuerpo = { profile_id: a.jugador, action: a.que === 'retroceder' ? 'level_prev' : 'level_next', op_id: opId }
      if (a.que === 'mas_nodo') Object.assign(cuerpo, { tiempo_modo: 'cifra', tiempo_ms: 90000 })
    }
    // Como la cola del panel: con 502 (servidor reiniciando, conmutación por fallo) se reintenta lo mismo con el mismo op_id.
    let out = await api(ruta, cuerpo)
    for (let k = 0; k < 24 && ![200, 400, 403, 404].includes(out.estado); k++) {
      await esperar(5000)
      out = await api(ruta, cuerpo)
    }
    // Con mala cobertura el panel reintenta lo mismo (mismo op_id): no debe aplicarse dos veces.
    const repetida = await api(ruta, cuerpo)
    res.acciones.push({ t: seg(), ...a, estado: out.estado, respuesta: out.j, repeticion: { estado: repetida.estado, repetida: repetida.j?.repetida } })
    evento('ADMIN', out.estado === 200 ? 'accion_admin' : 'fallo_accion_admin', { que: a.que, jugador: a.jugador, estado: out.estado, detalle: JSON.stringify(out.j).slice(0, 160) })
  }
  await api0.dispose().catch(() => {})
  return res
}

// ---------------------------------------------------------------------------------------------------------------
// Fotos: todos a la vez, con la subida limitada en el proxy
// ---------------------------------------------------------------------------------------------------------------
async function rafagaDeFotos(moviles) {
  await esperar(T0 + plan.fotos_t_ms - Date.now())
  if (quedan() < 0) return
  evento('TODOS', 'rafaga_de_fotos', { n: moviles.length })
  await Promise.all(
    moviles.map(async (m) => {
      if (m.terminado || !m.page) return
      const r = await m.page
        .evaluate(
          async ([user, stage, base, lat, lon]) => {
            const lienzo = document.createElement('canvas')
            lienzo.width = 1280
            lienzo.height = 960
            const c = lienzo.getContext('2d')
            for (let i = 0; i < 400; i++) {
              c.fillStyle = `hsl(${(i * 37) % 360},60%,${30 + (i % 40)}%)`
              c.fillRect(Math.random() * 1280, Math.random() * 960, 90, 90)
            }
            const blob = await new Promise((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.8))
            const id = `ensayo-foto-${user}`
            const q = new URLSearchParams({ user, stage_id: String(stage), client_proof_id: id, calidad: 'ligera', lat: String(lat), lon: String(lon) })
            const intentos = []
            for (let k = 0; k < 3; k++) {
              try {
                const r = await fetch(`${base}/api/field-proofs?${q}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob, credentials: 'same-origin' })
                intentos.push(r.status)
                if (r.status === 200) break
              } catch (e) {
                intentos.push(String(e).slice(0, 40))
              }
            }
            return { bytes: blob.size, intentos }
          },
          [m.j.nombre, ETAPAS[Math.floor(N / 2)].id, '', m.pos.lat, m.pos.lon]
        )
        .catch((e) => ({ error: String(e.message).slice(0, 100) }))
      m.resultado.foto = r
      evento(m.j.nombre, r.intentos?.includes(200) ? 'foto_subida' : 'aviso_foto_no_subida', r)
    })
  )
}

// ---------------------------------------------------------------------------------------------------------------
// Un Chromium cada pocos jugadores: el mapa 3D va por software (SwiftShader) en el proceso GPU, que es UNO por navegador.
// Con los quince en el mismo, ese proceso se comía un núcleo entero y nadie terminaba de bajar el mapa.
// Con límite de carga (25/11): UN Chromium para todos (1-2 jugadores), sin GPU, un solo proceso de render,
// pantalla pequeña. Node lo lanza run.py con prioridad baja y 2 hilos, y Chromium lo hereda.
const browser = await chromium.launch({
  headless: plan.headless,
  args: [
    '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--mute-audio', '--renderer-process-limit=1',
    '--js-flags=--max-old-space-size=256',
    // La cámara: el vídeo con las pegatinas de la ruta (run.py), para que el escáner de QR lea de verdad.
    ...(plan.camara ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${plan.camara}`] : []),
  ],
})
const navegadores = [browser]
const moviles = plan.jugadores.map((j) => new Movil(browser, j))
const promesaAdmin = organizador().catch((e) => ({ fallo: String(e.message) }))
const escalonado = moviles.map((m, i) => esperar(i * plan.escalon_ms).then(() => m.run()).catch((e) => {
  evento(m.j.nombre, 'fallo_excepcion', { e: String(e.stack || e).slice(0, 400) })
  return { ...m.resultado, fallo: `excepción: ${String(e.message).slice(0, 200)}`, nodos: m.nodos, consola: m.consola, errores: m.errores, muestras: m.muestras }
}))
const fotos = rafagaDeFotos(moviles)
const resultados = await Promise.all(escalonado)
await fotos
organizador.parar = true
const admin = await promesaAdmin
await Promise.all(navegadores.map((n) => n.close().catch(() => {})))
fs.writeFileSync(path.join(SALIDA, 'moviles.json'), JSON.stringify({ jugadores: resultados, admin, duracion_s: seg() }, null, 1))
flujo.end()
console.log(`ensayo: ${resultados.length} móviles en ${seg()} s`)
