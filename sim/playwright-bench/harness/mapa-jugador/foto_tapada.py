# -*- coding: utf-8 -*-
"""¿Cuánto de la tarjeta de la FOTO DE CAMPO tapan los retratos (tuyo y de compañeros) cuando comparten sitio?

Escena `fotos=2&campo=1&esc=1` (foto en tu sitio, un compañero a 3 m). Por vista (zoom x rumbo x inclinación), tres capturas:
sin la foto, con la foto (sin retratos) y con todo. La tarjeta es la diferencia de las dos primeras; lo tapado, los píxeles de
esa caja que cambian al encender los retratos. Da `tapado` (fracción de la caja), `fila_tapada` (hasta qué fracción de su alto
llega lo tapado desde arriba) y `ex, ey, suelo_m` (borde alto de la tarjeta menos la coordenada de la foto, en px y en metros de suelo).

  GPU=1 DPR=1 TRESD=0 ZOOMS=13,16,19.5 PITCHS=0,45 RUMBOS=0,90,37 SALIDA=carpeta ESC=1 ETIQUETA=antes
"""
import json
import os
import re
from pathlib import Path

from pw import URL, abrir, esperar

ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "14,15,16,17,18,19").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "0,45").split(",")]
RUMBOS = [float(r) for r in os.environ.get("RUMBOS", "0,90,37").split(",")]
TRESD = os.environ.get("TRESD", "0")
ESC = os.environ.get("ESC", "1")
CAPA = "saga-fotos-capa"
RETRATOS = ["saga-jugador-capa", "saga-otros-capa", "saga-jugador-suelo", "saga-otros-suelo", "saga-jugador-aura"]
ANCLA = Path(__file__).with_name("ancla.py").read_text(encoding="utf-8")
JS = re.search(r'JS = r"""(.*?)"""', ANCLA, re.S).group(1)

MEDIR = r"""async ([capa, retratos, lon, lat, tresd]) => {
  const m = window.__sagaMapa, A = window.__ancla
  const kLon = 111320 * Math.cos(lat * Math.PI / 180)
  const p0 = m.project([lon, lat])
  const vis = (ids, v) => { for (const i of ids) if (m.getLayer(i)) m.setLayoutProperty(i, 'visibility', v ? 'visible' : 'none') }
  const otras = m.getStyle().layers.filter((l) => l.type === 'symbol' && l.id !== capa && !retratos.includes(l.id) && m.getLayoutProperty(l.id, 'visibility') !== 'none').map((l) => l.id)
  vis(otras, false); vis(retratos, false)
  const op = m.getPaintProperty(capa, 'icon-opacity')
  m.setPaintProperty(capa, 'icon-opacity', 0); await new Promise((r) => setTimeout(r, 400))
  const base = await A.cap()
  m.setPaintProperty(capa, 'icon-opacity', op); await new Promise((r) => setTimeout(r, 400))
  const con = await A.cap()
  vis(retratos, true); await new Promise((r) => setTimeout(r, 400))
  const todo = await A.cap()
  vis(otras, true)
  // 14/12: la tarjeta (con brazo) es el naranja de la foto del banco; lo tapado, los píxeles de su caja que cambian al encender los retratos.
  const D1 = await A.datos(con), D2 = await A.datos(todo), k = D1.width / m.getCanvas().clientWidth
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
  const naranja = (D, i) => D.data[i] > 150 && D.data[i + 1] < 110 && D.data[i + 2] < 70
  for (let y = 0; y < D1.height; y++) for (let x = 0; x < D1.width; x++) {
    if (Math.hypot(x / k - p0.x, y / k - p0.y) > 125) continue
    if (naranja(D1, (y * D1.width + x) * 4)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  }
  if (x1 < 0) return null
  const w = x1 - x0, mx = Math.round(w * 0.12) + 1  // el marco blanco de la tarjeta, ~ 3 px de 48
  let n = 0, tot = 0, maxFila = -1
  for (let y = y0 - mx; y <= y1 + mx; y++) for (let x = x0 - mx; x <= x1 + mx; x++) {
    const i = (y * D1.width + x) * 4; tot++
    const d = Math.abs(D1.data[i]-D2.data[i]) + Math.abs(D1.data[i+1]-D2.data[i+1]) + Math.abs(D1.data[i+2]-D2.data[i+2])
    if (d > 90) { n++; if (y - (y0 - mx) > maxFila) maxFila = y - (y0 - mx) }
  }
  const dir = (m.queryRenderedFeatures({ layers: [capa] })[0] || { properties: { dir: 0 } }).properties.dir
  // 14/12: solape geométrico de la caja de la tarjeta (el naranja + su marco) con lo que ocupa cada jugador, en px de pantalla: el retrato (círculo
  // de radioDeRetratoPx) y, con la vista 3D (z >= 16 y TRESD), el aro y la columna del cuerpo (de pie sobre su punto, alto `alturaEnPantallaPx`).
  // En el banco no hay modelos 3D (no están en git): el cuerpo se pinta como retrato y la silueta se modela con las mismas fórmulas del código.
  const z = m.getZoom(), latY = window.__h.yo().lat
  const t = Math.min(1, Math.max(0, (z - 12) / 8)), b8 = 1.25 ** (t * 8)
  const radio = 58 * (0.8 + ((b8 - 1) / (1.25 ** 8 - 1)) * 1.1) * 25 / 58
  const mpp = 78271.517 / 2 ** z * Math.cos(latY * Math.PI / 180)
  const alto = Math.max(Math.min(136, Math.max(64, 80 * 2 ** (0.17 * (z - 16)))), 1.75 / mpp)
  const cuerpo = tresd === '1' && z >= 16
  const cx0 = x0 / k - mx / k, cx1 = x1 / k + mx / k, cy0 = y0 / k - mx / k, cy1 = y1 / k + mx / k
  const h = (cx1 - cx0) / 2, qx = (cx0 + cx1) / 2, qy = (cy0 + cy1) / 2
  const pen = { retrato: 0, cuerpo: 0 }
  // Donde la fuente DIBUJA a cada jugador (`__sagaPos().dibujo`: los compañeros se apartan unos de otros), no su coordenada real.
  for (const v of Object.values(window.__sagaPos())) {
    if (!v.dibujo) continue
    const p = m.project([v.dibujo.lon, v.dibujo.lat])
    const dx = Math.max(0, Math.abs(qx - p.x) - h), dy = Math.max(0, Math.abs(qy - (p.y)) - h)
    pen.retrato = Math.max(pen.retrato, radio - Math.hypot(dx, dy))
    if (cuerpo) {
      const ax = Math.max(0, Math.abs(qx - p.x) - h), ay = Math.max(0, Math.abs(qy - p.y) - h)
      pen.cuerpo = Math.max(pen.cuerpo, 0.3 * alto - Math.hypot(ax, ay))
      const sx = Math.abs(qx - p.x) - (h + 0.22 * alto), sy = Math.abs(qy - (p.y - alto / 2)) - (h + alto / 2)
      pen.cuerpo = Math.max(pen.cuerpo, -Math.max(sx, sy))
    }
  }
  return { tapado: n / tot, fila_tapada: (maxFila + 1) / (y1 - y0 + 2 * mx + 1), dir, alto: (y1 - y0) / k, solape_retrato_px: Math.max(0, pen.retrato), solape_cuerpo_px: Math.max(0, pen.cuerpo) }
}"""


def main():
    url = f"{URL}&nivel=9&tresd={TRESD}&esc={ESC}&fotos=2&campo=1"
    filas = []
    with abrir(url, cpu=2) as pag:
        pag.evaluate("() => { " + JS + " }")
        esperar(6000)
        pag.wait_for_function("window.__sagaMapa.queryRenderedFeatures({ layers: ['saga-fotos-capa'] }).length > 0", timeout=30000)
        yo = pag.evaluate("() => window.__h.yo()")
        for pitch in PITCHS:
            for rumbo in RUMBOS:
                for z in ZOOMS:
                    pag.evaluate("([z, p, b, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: b }); return 0 }", [z, pitch, rumbo, [yo["lon"], yo["lat"]]])
                    pag.evaluate("async () => { await window.__ancla.esperarReposo(); return 0 }")
                    esperar(1500)
                    r = pag.evaluate(MEDIR, [CAPA, RETRATOS, yo["lon"], yo["lat"], TRESD])
                    fila = {"pitch": pitch, "rumbo": rumbo, "zoom": z, **({k: round(v, 2) for k, v in r.items()} if r else {"sin_tarjeta": True})}
                    filas.append(fila)
                    print(fila, flush=True)
    sal = Path(os.environ.get("SALIDA", "out"))
    sal.mkdir(parents=True, exist_ok=True)
    (sal / f"foto-tapada-{os.environ.get('ETIQUETA', 'x')}.json").write_text(json.dumps(filas, indent=1))


main()
