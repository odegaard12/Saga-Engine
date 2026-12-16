# -*- coding: utf-8 -*-
"""16/12: el cartel 3D entra a la vez que los cuerpos al pasar de 2D a 3D: por fotograma, la mezcla de tu cuerpo (`mezcla('yo')`, la curva con que crece) y el
alto en pantalla del cartel (relativo al final). Resumen: diferencia máxima entre ambas curvas y fotogramas con el cartel visible sin cuerpo.
GPU=1 DPR=1 FN=15 Z=18 SALIDA=out ETIQUETA=x"""
import json, os
from pathlib import Path
from pw import URL, abrir, esperar
SAL = Path(os.environ.get("SALIDA", "out")); ET = os.environ.get("ETIQUETA", "x"); Z = float(os.environ.get("Z", "18"))
GRABAR = r"""([dur]) => new Promise((fin) => {
  const m = window.__sagaMapa, r = [], t0 = performance.now()
  const paso = () => {
    const car = window.__sagaCarteles?.()?.diagnostico() ?? []
    const c = car[0]
    r.push({ t: Math.round(performance.now() - t0), pitch: +m.getPitch().toFixed(1), mezcla: window.__sagaAvatares?.()?.mezcla?.('yo') ?? null, alto: c && c.caja ? c.caja.y1 - c.caja.y0 : 0 })
    if (performance.now() - t0 < dur * 1000) requestAnimationFrame(paso); else fin(r)
  }
  requestAnimationFrame(paso)
})"""
with abrir(f"{URL}&fotos=2&campo=1&nivel=9&fn={os.environ.get('FN','15')}&tresd=1&esc=c15", cpu=1) as pag:
    esperar(8000)
    foto = pag.evaluate("() => window.__h.foto()")
    pag.evaluate("([z, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: 0, bearing: 0 }); return 0 }", [Z, [foto["lon"], foto["lat"]]])
    esperar(8000)
    tarea = pag.evaluate_handle(f"() => ({GRABAR})([6])")
    pag.evaluate("() => { window.__sagaMapa.easeTo({ pitch: 60, duration: 700 }); return 0 }")
    m = tarea.json_value()
fin = max((a["alto"] for a in m), default=0) or 1
dif = [abs(a["alto"] / fin - (a["mezcla"] or 0)) for a in m if a["mezcla"] is not None and a["alto"] > 0]
cartel_sin_cuerpo = sum(1 for a in m if a["alto"] > 0 and not (a["mezcla"] or 0) > 0.02)
res = {"fotogramas": len(m), "con_cartel": sum(1 for a in m if a["alto"] > 0), "dif_max_cartel_vs_cuerpo": round(max(dif, default=-1), 3), "cartel_sin_cuerpo": cartel_sin_cuerpo, "mezcla_final": m[-1]["mezcla"]}
(SAL / f"foto-entrada-{ET}.json").write_text(json.dumps({"resumen": res, "muestras": m}), encoding="utf-8")
print("RESUMEN", json.dumps(res))
