# -*- coding: utf-8 -*-
"""16/12: trayectoria de la cámara por fotograma al pulsar «centrar en mí» o «ver la ruta» (botones inferiores del mapa).
Prepara: mapa a zoom Z0, pitch P, rumbo B, lejos de ti DIST m al norte (el jugador no se mueve); pulsa y graba por fotograma centro (lon/lat), zoom, pitch,
rumbo y dónde queda el jugador en pantalla. Resumen: duración, zoom/pitch/rumbo inicial -> final, mayor salto de centro entre fotogramas (px) y de zoom,
error final del jugador respecto al centro (px).
  GPU=1 DPR=1 ACCION=centrar|verRuta Z0=19 P=60 B=0 DIST=300 SALIDA=out ETIQUETA=x"""
import json, os
from pathlib import Path
from pw import URL, abrir, esperar
A = os.environ.get("ACCION", "centrar"); Z0 = float(os.environ.get("Z0", "19")); P = float(os.environ.get("P", "60")); B = float(os.environ.get("B", "0")); DIST = float(os.environ.get("DIST", "300"))
SAL = Path(os.environ.get("SALIDA", "out")); ET = os.environ.get("ETIQUETA", "x")
GRABAR = r"""([dur]) => new Promise((fin) => {
  const m = window.__sagaMapa, yo = window.__h.yo(), r = [], t0 = performance.now()
  const paso = () => {
    const c = m.getCenter(), p = m.project([yo.lon, yo.lat]), cv = m.getCanvas()
    r.push({ t: Math.round(performance.now() - t0), lng: c.lng, lat: c.lat, z: +m.getZoom().toFixed(3), pitch: +m.getPitch().toFixed(2), b: +m.getBearing().toFixed(2), yx: +(p.x - cv.clientWidth / 2).toFixed(1), yy: +(p.y - cv.clientHeight / 2).toFixed(1), mov: m.isMoving() })
    if (performance.now() - t0 < dur * 1000) requestAnimationFrame(paso); else fin(r)
  }
  requestAnimationFrame(paso)
})"""
with abrir(f"{URL}&fotos=0&nivel=4&tresd=1&esc=c1&seguir=0", cpu=1) as pag:
    esperar(8000)
    yo = pag.evaluate("() => window.__h.yo()")
    pag.evaluate("() => { window.__h.centrar(); return 0 }")  # el primer «centrar» es de golpe (5.59): se gasta antes de medir
    esperar(1500)
    pag.evaluate("([z, p, b, d, yo]) => { window.__h.setSeguir(false); window.__sagaMapa.jumpTo({ center: [yo.lon, yo.lat + d / 111320], zoom: z, pitch: p, bearing: b }); return 0 }", [Z0, P, B, DIST, yo])
    esperar(6000)
    pag.evaluate(f"() => {{ window.__tarea = ({GRABAR})([4]); return 0 }}")
    pag.evaluate(f"() => window.__h.{A}()")
    m = pag.evaluate("() => window.__tarea")
def px(a, b):  # salto de centro entre fotogramas en px de pantalla (aprox. por metros/mpp)
    import math
    mpp = 156543.03 * math.cos(math.radians(a["lat"])) / 2 ** a["z"]
    return math.hypot((b["lng"] - a["lng"]) * 111320 * math.cos(math.radians(a["lat"])), (b["lat"] - a["lat"]) * 111320) / mpp
saltos = [px(a, b) for a, b in zip(m, m[1:])]
mov = [a for a in m if a["mov"]]
res = {"fotogramas": len(m), "duracion_ms": (mov[-1]["t"] - mov[0]["t"]) if mov else 0,
       "ini": {k: m[0][k] for k in ("z", "pitch", "b")}, "fin": {k: m[-1][k] for k in ("z", "pitch", "b")},
       "salto_max_px": round(max(saltos, default=0), 1), "salto_zoom_max": round(max((abs(b["z"] - a["z"]) for a, b in zip(m, m[1:])), default=0), 3),
       "jugador_fin_px": [m[-1]["yx"], m[-1]["yy"]]}
(SAL / f"camara-{A}-{ET}.json").write_text(json.dumps({"resumen": res, "muestras": m[::4]}), encoding="utf-8")
print("RESUMEN", json.dumps(res))
