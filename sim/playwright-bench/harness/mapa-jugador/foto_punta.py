# -*- coding: utf-8 -*-
"""16/12: el piquito del cartel 3D debe quedar EN su coordenada: por fotograma, distancia (px) entre la punta dibujada (`diagnostico().punta`)
y la coordenada proyectada por MapLibre (`project`), en un giro 0-360 y luego un zoom. Debe ser 0 +- 0,5 px (también sin deriva del propio cartel).
GPU=1 DPR=1 FN=15 Z0=18 Z1=19.5 P=60 DURACION=8 SALIDA=out ETIQUETA=x"""
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

FN = os.environ.get("FN", "15")
Z0 = float(os.environ.get("Z0", "18"))
Z1 = float(os.environ.get("Z1", "19.5"))
P = float(os.environ.get("P", "60"))
DURACION = float(os.environ.get("DURACION", "8"))
SAL = Path(os.environ.get("SALIDA", "out"))
ETIQUETA = os.environ.get("ETIQUETA", "x")
GRABAR = r"""([dur]) => new Promise((fin) => {
  const m = window.__sagaMapa, muestras = [], t0 = performance.now()
  const paso = () => {
    const car = window.__sagaCarteles?.()?.diagnostico() ?? []
    for (const c of car) {
      const q = m.project([c.lon, c.lat])
      muestras.push({ t: Math.round(performance.now() - t0), b: +m.getBearing().toFixed(1), z: +m.getZoom().toFixed(2), dx: +(c.punta[0] - q.x).toFixed(2), dy: +(c.punta[1] - q.y).toFixed(2) })
    }
    if (performance.now() - t0 < dur * 1000) requestAnimationFrame(paso); else fin(muestras)
  }
  requestAnimationFrame(paso)
})"""
with abrir(f"{URL}&fotos=2&campo=1&nivel=9&fn={FN}&tresd=1&esc=c15", cpu=1) as pag:
    esperar(8000)
    foto = pag.evaluate("() => window.__h.foto()")
    pag.evaluate("([z, p, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [Z0, P, [foto["lon"], foto["lat"]]])
    esperar(15000)
    tarea = pag.evaluate_handle(f"() => ({GRABAR})([{2 * DURACION + 1}])")
    pag.evaluate("([d]) => { window.__sagaMapa.easeTo({ bearing: 360, duration: d * 1000, easing: (x) => x }); return 0 }", [DURACION])
    esperar(int(DURACION * 1000) + 300)
    pag.evaluate("([z, d]) => { window.__sagaMapa.easeTo({ zoom: z, duration: d * 1000, easing: (x) => x }); return 0 }", [Z1, DURACION])
    esperar(int(DURACION * 1000) + 300)
    m = tarea.json_value()
res = {"fotogramas": len(m), "deriva_max_px": max((max(abs(a["dx"]), abs(a["dy"])) for a in m), default=None),
       "deriva_media_px": round(sum(abs(a["dx"]) + abs(a["dy"]) for a in m) / max(1, len(m)), 2)}
(SAL / f"foto-punta-{ETIQUETA}.json").write_text(json.dumps({"resumen": res, "muestras": m[::10]}), encoding="utf-8")
print("RESUMEN", json.dumps(res))
