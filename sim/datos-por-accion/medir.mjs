// Mide los datos de cada ACCIÓN del jugador (ver docs/DATOS-POR-ACCION.md).
//
//   node sim/datos-por-accion/medir.mjs <carpeta de datos> <carpeta del perfil> <salida.json> [pasos...]
//
// Hace falta: el servidor de sim/ensayo/servidor.py en 18790, el contador (contador.py) en 18791 y el perfil ya
// «calentado» (calentar.mjs: la ruta entera bajada, como un móvil que salió de casa listo). Un solo Chromium.
import fs from 'node:fs'
import { abrir, entrar, etiqueta, espera, registro, vaciar, resumir, BASE } from './lib.mjs'

const [datos, perfil, salida, ...solo] = process.argv.slice(2)
const { ens, ctx, page, e0 } = await abrir(datos, perfil)
const ORIGEN = 'http://127.0.0.1:18790'
const quieroPaso = (n) => !solo.length || solo.includes(n)

// Los compañeros: latidos desde fuera del contador (no cuentan) para que haya a quién tocar.
const compas = ['ENS02', 'ENS03', 'ENS04']
const latir = () =>
  Promise.all(
    compas.map((u, i) =>
      fetch(`${ORIGEN}/api/heartbeat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `${ens.cookie}=${ens.tokens[u]}` },
        body: JSON.stringify({ user: u, lat: e0.lat + 0.00008 * (i + 1), lon: e0.lon + 0.00006 * (i + 1), accuracy: 8, gps_status: 'ok', equipo: false }),
      }).catch(() => {})
    )
  )
const lat = setInterval(latir, 5000)
await latir()

const pasos = []
async function paso(nombre, quieto, accion) {
  if (!quieroPaso(nombre)) return
  await etiqueta(nombre)
  const t0 = Date.now()
  try {
    await accion()
  } catch (e) {
    console.log('FALLO', nombre, String(e.message).slice(0, 140))
  }
  await page.waitForTimeout(quieto)
  pasos.push({ nombre, segundos: Math.round((Date.now() - t0) / 1000) })
  console.log('ok', nombre)
}
const boton = (n) => page.getByRole('button', { name: n }).first()
const pulsar = async (n, ms = 400) => {
  const b = boton(n)
  if (await b.count()) await b.click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(ms)
}
const cerrar = async () => {
  for (let i = 0; i < 3; i++) {
    const c = page.getByRole('button', { name: /^(Cerrar|Cerrar mochila|Cerrar herramientas|Volver|✓ Listo)$/ }).first()
    if (!(await c.count())) break
    await c.click({ timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(500)
  }
}
const aPantalla = (lat, lon) => page.evaluate(([la, lo]) => { const p = window.__sagaMapa.project([lo, la]); return { x: p.x, y: p.y } }, [lat, lon])

await entrar(page, 'ENS01', '?depurar-mapa=1')
await page.waitForTimeout(8000)
await vaciar()

await paso('reposo-60s', 60000, async () => {})

// ---- clasificación
await paso('trofeo-abrir-individual', 4000, () => pulsar('Trofeo', 2500))
await paso('trofeo-pestana-equipos', 4000, async () => { await page.getByRole('tab', { name: /Equipos/ }).first().click() })
await paso('trofeo-alternar-pestanas-x10', 3000, async () => {
  for (let i = 0; i < 10; i++) {
    await page.getByRole('tab', { name: /Individual/ }).first().click(); await page.waitForTimeout(300)
    await page.getByRole('tab', { name: /Equipos/ }).first().click(); await page.waitForTimeout(300)
  }
})
await paso('trofeo-equipos-abierto-70s', 70000, async () => {})
await paso('trofeo-cerrar', 2000, cerrar)
await paso('trofeo-abrir-cerrar-x10', 3000, async () => {
  for (let i = 0; i < 10; i++) { await pulsar('Trofeo', 500); await cerrar() }
})

// ---- compañero
await paso('tocar-companero-ficha', 3000, async () => {
  await page.evaluate(([la, lo]) => window.__sagaMapa.jumpTo({ center: [lo, la], zoom: 19 }), [e0.lat, e0.lon])
  await page.waitForTimeout(1500)
  const p = await aPantalla(e0.lat + 0.00008, e0.lon + 0.00006)
  await page.mouse.click(p.x, p.y)
  await page.waitForTimeout(2000)
})
await paso('ficha-saludar', 3000, () => pulsar('Saludar', 800))
await paso('ficha-abrir-cerrar-x5', 3000, async () => {
  for (let i = 0; i < 5; i++) {
    const p = await aPantalla(e0.lat + 0.00008, e0.lon + 0.00006)
    await page.mouse.click(p.x, p.y); await page.waitForTimeout(700)
    await cerrar()
  }
})

// ---- mi muñeco: menú de gestos y mensajes
await paso('tocar-mi-muneco-menu', 3000, async () => {
  // El toque en el muñeco abre este evento (en el mapa, si el avatar 3D está a la vista; si no, la tienda).
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('saga:menu-de-gestos')))
})
await paso('mensaje-rapido-x8-seguidos', 4000, async () => {
  const botones = page.locator('.saga-gestos-mensajes button')
  const n = await botones.count()
  console.log('botones de mensaje', n)
  for (let i = 0; i < 8; i++) { await botones.nth(i % Math.max(1, n)).click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(150) }
})
await paso('gesto-x5', 3000, async () => {
  const g = page.locator('.saga-gestos-rejilla button')
  const n = await g.count()
  console.log('gestos', n)
  for (let i = 0; i < 5 && n; i++) { await g.nth(i % n).click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(200) }
})
await paso('menu-gestos-cerrar', 1500, cerrar)

// ---- tienda de ropa / cambiar de personaje
await paso('tienda-abrir', 6000, () => pulsar('Tienda de ropa', 3000))
await paso('tienda-cambiar-personaje-x6', 6000, async () => {
  for (const n of ['Antía', 'Brais', 'Uxía', 'Iria', 'Carme', 'Breixo']) {
    const b = page.getByText(n, { exact: true }).first()
    if (await b.count()) await b.click({ timeout: 2000 }).catch(() => {})
    await page.waitForTimeout(1500)
  }
})
await paso('tienda-pestanas', 5000, async () => {
  for (const n of ['Ropa', 'Accesorios', 'Conjuntos', 'Gestos', 'Personaje']) await pulsar(n, 1200)
})
await paso('tienda-cerrar', 2000, cerrar)

// ---- mochila, guía, herramientas
await paso('mochila', 3000, async () => { await pulsar('Mochila', 1500); await pulsar('Mesa', 1000); await pulsar('Objetos', 800); await cerrar() })
await paso('guia', 3000, async () => { await pulsar('Abrir la Guía', 2000); await cerrar() })
await paso('herramientas-abrir', 3000, () => pulsar('Herramientas', 1500))
await paso('idioma-galego-espanol', 3000, async () => { await pulsar('Galego', 1200); await pulsar('Español', 1200) })
await paso('pizarra-dia-solpor', 3000, async () => { await pulsar('Pizarra', 1000); await pulsar('Solpor', 1000); await pulsar('Día', 1000) })
await paso('actualizar-para-jugar-sin-cobertura', 20000, () => pulsar('Actualizar para jugar sin cobertura', 5000))
await paso('herramientas-cerrar', 2000, cerrar)

// ---- el mapa
await paso('mapa-2d', 4000, () => pulsar('Ver el mapa plano', 2500))
await paso('mapa-ver-todos-los-nodos', 6000, () => pulsar('Ver todos los nodos', 3000))
await paso('mapa-arrastrar-lejos-x6', 8000, async () => {
  for (let i = 0; i < 6; i++) {
    await page.mouse.move(200, 400); await page.mouse.down(); await page.mouse.move(60 + (i % 2) * 120, 250, { steps: 6 }); await page.mouse.up()
    await page.waitForTimeout(600)
  }
})
await paso('mapa-alejar-y-acercar', 8000, async () => {
  await page.evaluate(() => { const m = window.__sagaMapa; m.setZoom(12) })
  await page.waitForTimeout(3000)
  await page.evaluate(() => { const m = window.__sagaMapa; m.setZoom(16) })
  await page.waitForTimeout(2000)
})
await paso('mapa-volver-a-mi-ubicacion', 4000, () => pulsar('Volver a mi ubicación y seguir', 2000))
await paso('mapa-inclinar', 3000, () => pulsar('Inclinar el mapa', 2000))

// ---- el nodo
await paso('abrir-nodo-ficha', 5000, () => pulsar('Abrir nodo', 3000))

console.log(JSON.stringify(pasos))
const reg = await registro()
fs.writeFileSync(salida, JSON.stringify({ pasos, registro: reg }, null, 1))
console.log(JSON.stringify(resumir(reg), null, 1).slice(0, 6000))
clearInterval(lat)
await ctx.close()
