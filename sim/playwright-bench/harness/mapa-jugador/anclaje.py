# -*- coding: utf-8 -*-
"""¿Quedan CLAVADOS a su coordenada los símbolos del mapa (tu foto, la de los demás, las tarjetas de los nodos) con cualquier zoom,
rumbo e inclinación? Por cada capa de símbolos con centro en la coordenada (retratos y monedas 2D) mide, en px CSS, la distancia
entre el centro de cada símbolo dibujado (captura con y sin la capa) y `map.project(coordenada)`.

  ESC=0|5|6|10  ZOOMS=13,17,19.5  PITCHS=0,45,65  RUMBOS=0,90,180,270,37  TRESD=0|1  (con pitch 0 sólo se prueba el rumbo 0)
Imprime una fila por caso y capa: n, media y máximo de |dx|,|dy|, y el peor.
"""
import json
import os
import re
from pathlib import Path

from pw import URL, abrir, esperar

ESC = os.environ.get("ESC", "5")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "13,17,19.5").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "0,45,65").split(",")]
RUMBOS = [float(r) for r in os.environ.get("RUMBOS", "0,90,180,270,37").split(",")]
TRESD = os.environ.get("TRESD", "0")
ANCLA = Path(__file__).with_name("ancla.py").read_text(encoding="utf-8")
JS = re.search(r'JS = r"""(.*?)"""', ANCLA, re.S).group(1)
CAPAS = ["saga-jugador-capa", "saga-otros-capa", "saga-nodos-monedas2d-capa"]

MEDIR = r"""async (capas) => {
  const m = window.__sagaMapa, A = window.__ancla, k = m.getCanvas().clientWidth
  const salida = []
  for (const id of capas) {
    if (!m.getLayer(id) || m.getLayoutProperty(id, 'visibility') === 'none') continue
    const fs = m.queryRenderedFeatures({ layers: [id] })
    const vistos = new Map()
    for (const f of fs) { const c = f.geometry && f.geometry.coordinates; if (c) vistos.set(JSON.stringify(c), c) }
    if (!vistos.size) continue
    m.setLayoutProperty(id, 'visibility', 'none'); await new Promise((r) => setTimeout(r, 400))
    const base = await A.cap()
    m.setLayoutProperty(id, 'visibility', 'visible'); await new Promise((r) => setTimeout(r, 400))
    const con = await A.cap()
    const piezas = await A.piezas(base, con, 40)
    const filas = []
    for (const c of vistos.values()) {
      const p = m.project(c)
      if (p.x < 20 || p.y < 20 || p.x > k - 20 || p.y > m.getCanvas().clientHeight - 20) continue
      let mejor = null
      for (const q of piezas) { const d = Math.hypot(q.cx - p.x, q.cy - p.y); if (!mejor || d < mejor.d) mejor = { d, dx: q.cx - p.x, dy: q.cy - p.y, w: q.x1 - q.x0 } }
      if (mejor && mejor.d < 60) filas.push(mejor)
    }
    salida.push({ id, n: filas.length, filas })
  }
  return salida
}"""


def main():
    url = f"{URL}&nivel=4&tresd={TRESD}&esc={ESC}"
    todo = []
    with abrir(url, cpu=2) as pag:
        pag.evaluate("() => { " + JS + " }")
        esperar(5000)
        for pitch in PITCHS:
            for rumbo in ([0.0] if pitch == 0 else RUMBOS):
                for z in ZOOMS:
                    pag.evaluate("([z, p, b]) => { const h = window.__h.yo(); window.__sagaMapa.jumpTo({ center: [h.lon, h.lat], zoom: z, pitch: p, bearing: b }); return 0 }", [z, pitch, rumbo])
                    pag.evaluate("async () => { await window.__ancla.esperarReposo(); return 0 }")
                    esperar(1500)
                    for r in pag.evaluate(MEDIR, CAPAS):
                        f = r["filas"]
                        if not f:
                            continue
                        mx = max(f, key=lambda a: abs(a["dy"]) + abs(a["dx"]))
                        media = lambda k: round(sum(abs(a[k]) for a in f) / len(f), 1)
                        fila = {"pitch": pitch, "rumbo": rumbo, "zoom": z, "capa": r["id"].replace("saga-", "").replace("-capa", ""), "n": len(f),
                                "media_dx": media("dx"), "media_dy": media("dy"), "peor": [round(mx["dx"], 1), round(mx["dy"], 1)]}
                        todo.append(fila)
                        print(fila, flush=True)
    Path(os.environ.get("SALIDA", "out")).mkdir(parents=True, exist_ok=True)
    (Path(os.environ.get("SALIDA", "out")) / f"anclaje-esc{ESC}.json").write_text(json.dumps(todo, indent=1))


main()
