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

MEDIR = r"""async ([capa, retratos, lon, lat]) => {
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
  const piezas = (await A.piezas(base, con, 150)).filter((q) => Math.hypot(q.cx - p0.x, q.cy - p0.y) < 400)
  if (!piezas.length) return null
  const q = piezas.reduce((a, b) => (b.area > a.area ? b : a))
  const D1 = await A.datos(con), D2 = await A.datos(todo), k = D1.width / m.getCanvas().clientWidth
  let n = 0, tot = 0, maxFila = -1
  const x0 = Math.round(q.x0 * k), x1 = Math.round(q.x1 * k), y0 = Math.round(q.y0 * k), y1 = Math.round(q.y1 * k)
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = (y * D1.width + x) * 4; tot++
    const d = Math.abs(D1.data[i]-D2.data[i]) + Math.abs(D1.data[i+1]-D2.data[i+1]) + Math.abs(D1.data[i+2]-D2.data[i+2])
    if (d > 90) { n++; if (y - y0 > maxFila) maxFila = y - y0 }
  }
  const tx = (q.x0 + q.x1) / 2, ty = q.y0, u = m.unproject([tx, ty])
  return { tapado: n / tot, fila_tapada: (maxFila + 1) / (y1 - y0 + 1), alto: q.y1 - q.y0, ex: tx - p0.x, ey: ty - p0.y,
           suelo_m: Math.hypot((u.lng - lon) * kLon, (u.lat - lat) * 111320) }
}"""


def main():
    url = f"{URL}&nivel=9&tresd={TRESD}&esc={ESC}&fotos=2&campo=1"
    filas = []
    with abrir(url, cpu=2) as pag:
        pag.evaluate("() => { " + JS + " }")
        esperar(6000)
        pag.wait_for_function("window.__sagaMapa.hasImage('foto-f1')", timeout=30000)
        yo = pag.evaluate("() => window.__h.yo()")
        for pitch in PITCHS:
            for rumbo in RUMBOS:
                for z in ZOOMS:
                    pag.evaluate("([z, p, b, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: b }); return 0 }", [z, pitch, rumbo, [yo["lon"], yo["lat"]]])
                    pag.evaluate("async () => { await window.__ancla.esperarReposo(); return 0 }")
                    esperar(1500)
                    r = pag.evaluate(MEDIR, [CAPA, RETRATOS, yo["lon"], yo["lat"]])
                    fila = {"pitch": pitch, "rumbo": rumbo, "zoom": z, **({k: round(v, 2) for k, v in r.items()} if r else {"sin_tarjeta": True})}
                    filas.append(fila)
                    print(fila, flush=True)
    sal = Path(os.environ.get("SALIDA", "out"))
    sal.mkdir(parents=True, exist_ok=True)
    (sal / f"foto-tapada-{os.environ.get('ETIQUETA', 'x')}.json").write_text(json.dumps(filas, indent=1))


main()
