// Nodos hechos / agrupados a varios zooms, en 2D (monedas) y 3D. SALIDA=carpeta ETIQUETA=antes|despues
import { abrir, foto, esperar, URL_BASE } from './pw.mjs'
const etiqueta = process.env.ETIQUETA || 'antes'
for (const modo of ['0', '1']) {
  await abrir(`${URL_BASE}&nivel=5&tresd=${modo}`, async (page) => {
    await esperar(4000)
    for (const z of [11, 12, 13, 14, 15, 16, 17, 18]) {
      await page.evaluate((z) => window.__sagaMapa.jumpTo({ zoom: z }), z)
      await esperar(2500)
      await foto(page, `${etiqueta}-${modo === '0' ? '2d' : '3d'}-z${z}`)
    }
    console.log(modo, await page.evaluate(() => { const m = window.__sagaMapa; return { zoom: m.getZoom(), pitch: m.getPitch(), imgs: m.listImages().filter((i) => /moneda-1-hecho|nodo3d-1-hecho|nodo3dm-1-hecho|nodos-grupo/.test(i)) } }))
  })
}
