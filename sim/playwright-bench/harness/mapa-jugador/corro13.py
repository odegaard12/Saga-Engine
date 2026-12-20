# -*- coding: utf-8 -*-
"""20/12 (iPhone, 6.12.66: «sigue sin corregir»): 13 alrededor de un nodo en 3D inclinado a zoom alto. Por zoom y giro mide:
  - pisan: cuántos cuerpos 3D tienen los pies dentro de la peana (m de distancia al borde < 0);
  - solapes: parejas de cuerpos dibujados a menos de 0,55 m entre sí (se atraviesan);
  - tapados: cuerpos dibujados a menos de 0,9 m del eje del nodo (detrás o dentro del poste/cubo).
Capturas corro13_*.png.  GPU=1 DPR=1 SALIDA=out/corro13 ARNES="http://127.0.0.1:18861/index.html?v=1&depurar-mapa=1&esc=nodo13&yonodo=1&ajeno=1" python corro13.py
"""
import json
import os

from pw import SALIDA, URL, abrir, esperar

MIDE = r"""async ([z, p, g]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  m.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: p, bearing: g })
  const raf = () => new Promise((ok) => requestAnimationFrame(() => ok()))
  for (let i = 0; i < 4; i++) await raf()
  await new Promise((ok) => setTimeout(ok, 900))
  const P = window.__sagaPos(), d = window.__sagaAvatares().diagnostico(), tres = d.tresD
  const kLon = 111320 * Math.cos((c.lat * Math.PI) / 180), xy = (q) => [(q.lon - c.lon) * kLon, (q.lat - c.lat) * 111320]
  const M = window.__h.medidasPeana(z, c.lat)
  const pts = []
  for (const o of window.__h.otros()) { const v = P[o.user]; if (!tres.has(o.user) || !v || !v.dibujo) continue; pts.push(xy(v.dibujo)) }
  let pisan = 0, tapados = 0, solapes = 0
  for (const a of pts) { if (Math.hypot(a[0], a[1]) - (M.podio + M.pies) < 0) pisan++; if (Math.hypot(a[0], a[1]) < 0.9) tapados++ }
  const mpp = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / 512 / 2 ** z
  let minPx = 1e9, juntos = 0
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const dpx = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) / mpp; minPx = Math.min(minPx, dpx); if (dpx < 0.55 / mpp) solapes++; if (dpx < 30) juntos++ }
  return { juntos, minPx: Math.round(minPx), z, p, g, cuerpos: pts.length, pisan, tapados, solapes, podio: Math.round(M.podio * 100) / 100, pies: Math.round(M.pies * 100) / 100 }
}"""

filas = []
with abrir(URL, cpu=4) as pag:
    esperar(25000)  # los GLB tardan 5-10 s cada uno
    for z in (19.0, 19.5, 19.8, 20.2):
        for g in (0, 90, 180, 270):
            r = pag.evaluate(MIDE, [z, 60, g])
            filas.append(r)
            print(r)
            if g in (0, 180) and z in (19.5, 19.8):
                pag.screenshot(path=str(SALIDA / f"corro13_z{z:g}_g{g}.png"), timeout=60000)
(SALIDA / "corro13.json").write_text(json.dumps(filas, indent=1), encoding="utf-8")
print("juntos<30px", sum(f["juntos"] for f in filas))
print("TOTAL pisan", sum(f["pisan"] for f in filas), "tapados", sum(f["tapados"] for f in filas), "solapes", sum(f["solapes"] for f in filas))
