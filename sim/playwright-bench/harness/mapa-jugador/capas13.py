# -*- coding: utf-8 -*-
"""20/12 (iPhone, 6.12.66: «al desampliar quedan POR ENCIMA del nodo, no por detrás; al girar se cortan por el nodo»): con 13 alrededor del nodo, por zoom y giro,
cuántos cuerpos van ENTEROS ENCIMA del nodo (respetaNodo=false) estando de verdad DETRÁS de él (más lejos de la cámara que el nodo), y cuántos respetan la profundidad (cortados por el nodo).
  GPU=1 DPR=1 SALIDA=out/capas13 ARNES="http://127.0.0.1:18861/index.html?v=1&depurar-mapa=1&esc=nodo13&yonodo=1&ajeno=1" python capas13.py
"""
import json
import math

from pw import SALIDA, URL, abrir, esperar

MIDE = r"""async ([z, p, g]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  m.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: p, bearing: g })
  const raf = () => new Promise((ok) => requestAnimationFrame(() => ok()))
  for (let i = 0; i < 4; i++) await raf()
  await new Promise((ok) => setTimeout(ok, 700))
  const P = window.__sagaPos(), d = window.__sagaAvatares().diagnostico(), tres = d.tresD
  const kLon = 111320 * Math.cos((c.lat * Math.PI) / 180)
  const r = (g * Math.PI) / 180, nx = Math.sin(r), ny = Math.cos(r)  // hacia donde mira la cámara en (este, norte)
  const filas = []
  for (const o of window.__h.otros()) { const v = P[o.user]; if (!tres.has(o.user) || !v || !v.dibujo) continue
    const e = (v.dibujo.lon - c.lon) * kLon, n = (v.dibujo.lat - c.lat) * 111320
    filas.push({ u: o.user, a: Math.round((e * nx + n * ny) * 10) / 10, lat: Math.round((e * ny - n * nx) * 10) / 10, respeta: d.respetaNodo[o.user] !== false }) }
  return filas
}"""
res = []
with abrir(URL, cpu=4) as pag:
    esperar(25000)
    for z in (17.6, 18.0, 18.5, 19.0, 19.5):
        encima = corte = 0
        det = []
        for g in range(0, 360, 45):
            for f in pag.evaluate(MIDE, [z, 60, g]):
                if f["a"] > 0.5 and not f["respeta"]: encima += 1; det.append((g, f["a"], f["lat"]))
                if f["a"] > 0.5 and f["respeta"]: corte += 1
        res.append({"z": z, "detras_pero_encima": encima, "detras_respetando": corte})
        print(res[-1], det[:6])
        if z in (18.0, 19.0):
            pag.evaluate(MIDE, [z, 60, 30]); pag.screenshot(path=str(SALIDA / f"capas13_z{z:g}.png"), timeout=60000)
(SALIDA / "capas13.json").write_text(json.dumps(res, indent=1), encoding="utf-8")
