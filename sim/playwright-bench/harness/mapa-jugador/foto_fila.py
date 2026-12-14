# -*- coding: utf-8 -*-
"""Varias fotos en el MISMO punto (abanico de campo, `fotos=3&nf=N`) y la pila de un nodo (`fotos=4`): ¿se solapan o saltan con zoom, giro e inclinación?

Por vista, cada tarjeta se aísla con un filtro de la capa y se mide su caja (diferencia con la capa apagada). Da:
  - `solape`: mayor solape (px²) entre dos tarjetas distintas (0 = ninguna se pisa);
  - `sitio_m`: posición de cada tarjeta en el SUELO (m este, m norte) respecto a la coordenada; `deriva_m` = cuánto cambia esa posición
    entre vistas del mismo zoom (giro/inclinación) y `deriva_zoom_m` entre zooms (0 = abanico clavado en metros de suelo).

  GPU=1 DPR=1 MODO=campo|pila NF=6 TRESD=0|1 ZOOMS=18,19,19.5 PITCHS=0,45 RUMBOS=0,90,180,37 SALIDA=out ETIQUETA=antes
"""
import json
import math
import os
import re
from pathlib import Path

from pw import URL, abrir, esperar

MODO = os.environ.get("MODO", "campo")
NF = int(os.environ.get("NF", "6"))
TRESD = os.environ.get("TRESD", "0")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "18,19,19.5").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "0,45").split(",")]
RUMBOS = [float(r) for r in os.environ.get("RUMBOS", "0,90,180,37").split(",")]
ANCLA = Path(__file__).with_name("ancla.py").read_text(encoding="utf-8")
JS = re.search(r'JS = r"""(.*?)"""', ANCLA, re.S).group(1)

MEDIR = r"""async ([capa, ids, lon, lat]) => {
  // Cajas de cada tarjeta según el motor: se barre una rejilla de puntos y, con `queryRenderedFeatures`, cada tarjeta devuelve los
  // puntos que caen en su caja de icono (con sus 4 px de margen transparente). Sin capturas: no depende del fondo ni de esperas.
  const m = window.__sagaMapa
  const kLon = 111320 * Math.cos(lat * Math.PI / 180)
  const W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight
  const caja = {}
  for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) {
    for (const f of m.queryRenderedFeatures([x, y], { layers: [capa] })) {
      const id = f.properties.id
      const c = caja[id] || (caja[id] = { x0: x, y0: y, x1: x, y1: y })
      c.x0 = Math.min(c.x0, x); c.y0 = Math.min(c.y0, y); c.x1 = Math.max(c.x1, x); c.y1 = Math.max(c.y1, y)
    }
  }
  const cajas = ids.map((id) => caja[id] || null)
  // 14/12: con brazo, la caja del icono incluye el tallo y la punta: el solape que importa es el de las TARJETAS (centro = punta + 100 x tamano x
  // direccion, lado 48 x tamano), y la punta se saca del centro de la caja del icono menos el centro de esa caja en la imagen.
  const U = [[1, 0], [-1, 0], [Math.SQRT1_2, -Math.SQRT1_2], [-Math.SQRT1_2, -Math.SQRT1_2], [Math.SQRT1_2, Math.SQRT1_2], [-Math.SQRT1_2, Math.SQRT1_2], [0, -1], [0, 1]]
  const s = 0.45 + 0.35 * Math.min(1, Math.max(0, (m.getZoom() - 12) / 7.5))
  const dirs = {}
  for (const f of m.queryRenderedFeatures({ layers: [capa] })) dirs[f.properties.id] = f.properties.dir
  const puntas = ids.map((id, i) => {
    const c = cajas[i]; if (!c || dirs[id] === undefined) return null
    const [ux, uy] = U[dirs[id]], cx = ux * 100, cy = uy * 100, M = 32, P = 13
    const mx = (Math.floor(Math.min(-P, cx - M)) + Math.ceil(Math.max(P, cx + M))) / 2, my = (Math.floor(Math.min(-P, cy - M)) + Math.ceil(Math.max(P, cy + M))) / 2
    // la punta = centro de la caja del icono menos el centro de la caja en px de la imagen (a tamano s)
    return [(c.x0 + c.x1) / 2 - mx * s, (c.y0 + c.y1) / 2 - my * s, cx * s, cy * s]
  })
  const tarjetas = puntas.map((p) => p && [p[0] + p[2] - 24 * s, p[1] + p[3] - 24 * s, p[0] + p[2] + 24 * s, p[1] + p[3] + 24 * s])
  let solape = 0
  const usar = capa === 'saga-fotos-capa' ? tarjetas : cajas
  for (let i = 0; i < usar.length; i++) for (let j = i + 1; j < usar.length; j++) {
    const a = usar[i], b = usar[j]; if (!a || !b) continue
    const w = Math.min(a[2] ?? a.x1, b[2] ?? b.x1) - Math.max(a[0] ?? a.x0, b[0] ?? b.x0), h = Math.min(a[3] ?? a.y1, b[3] ?? b.y1) - Math.max(a[1] ?? a.y0, b[1] ?? b.y0)
    if (w > 0 && h > 0) solape = Math.max(solape, w * h)
  }
  const sitios = cajas.map((c, i) => { if (!c) return null; const q = capa === 'saga-fotos-pila-capa' ? [c.x0, c.y1 + 4] : (puntas[i] ? [puntas[i][0], puntas[i][1]] : null); if (!q) return null; const u = m.unproject(q); return [Math.round((u.lng - lon) * kLon * 10) / 10, Math.round((u.lat - lat) * 111320 * 10) / 10] })
  return { solape, cajas: cajas.map((c) => c && [c.x0, c.y0, c.x1, c.y1]), visibles: cajas.filter(Boolean).length, sitios }
}"""


def main():
    campo = MODO == "campo"
    capa = "saga-fotos-capa" if campo else "saga-fotos-pila-capa"
    ids = [f"f{i + 1}" for i in range(NF if campo else 1)]
    url = f"{URL}&nivel=9&tresd={TRESD}&esc=0&fotos={3 if campo else 4}&nf={NF}" + ("&campo=1" if campo else "")
    filas = []
    with abrir(url, cpu=2) as pag:
        pag.evaluate("() => { " + JS + " }")
        esperar(6000)
        pag.wait_for_function("window.__sagaMapa.getStyle().layers.length > 0", timeout=30000)
        if campo:
            c = pag.evaluate("() => window.__h.yo()")
        else:
            c = pag.evaluate("() => window.__h.nodos()[9]")
        for pitch in PITCHS:
            for rumbo in RUMBOS:
                for z in ZOOMS:
                    pag.evaluate("([z, p, b, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: b }); return 0 }", [z, pitch, rumbo, [c["lon"], c["lat"]]])
                    pag.evaluate("async () => { await window.__ancla.esperarReposo(); return 0 }")
                    esperar(1200)
                    r = pag.evaluate(MEDIR, [capa, ids, c["lon"], c["lat"]])
                    filas.append({"pitch": pitch, "rumbo": rumbo, "zoom": z, **r})
                    print({"pitch": pitch, "rumbo": rumbo, "zoom": z, "solape": round(r["solape"]), "visibles": r["visibles"]}, flush=True)
    # deriva: por zoom (entre giros/inclinaciones) y entre zooms, por tarjeta
    def dist(a, b):
        return math.hypot(a[0] - b[0], a[1] - b[1])
    for z in ZOOMS:
        vs = [f for f in filas if f["zoom"] == z]
        d = max((dist(a["sitios"][i], b["sitios"][i]) for a in vs for b in vs for i in range(len(ids)) if a["sitios"][i] and b["sitios"][i]), default=0)
        print(f"zoom {z}: deriva por giro/inclinacion {d:.1f} m")
    vs = [f for f in filas if f["pitch"] == 0 and f["rumbo"] == 0]
    d = max((dist(a["sitios"][i], b["sitios"][i]) for a in vs for b in vs for i in range(len(ids)) if a["sitios"][i] and b["sitios"][i]), default=0)
    print(f"deriva entre zooms ({ZOOMS}): {d:.1f} m; solape maximo {max(f['solape'] for f in filas):.0f} px2")
    sal = Path(os.environ.get("SALIDA", "out"))
    sal.mkdir(parents=True, exist_ok=True)
    (sal / f"foto-fila-{MODO}-{os.environ.get('ETIQUETA', 'x')}.json").write_text(json.dumps(filas, indent=1))


main()
