# -*- coding: utf-8 -*-
"""15/12 (noche): la separación por franjas (`separarPorFranjas`) en el mapa de verdad. Por escena (`esc`, con FOTO=fn la foto fn m al
norte de ti), 3D a z17/18/19/19,5 x p45/p60 x giro 0/90/180 y 2D a z18,5; por vista:
  - cruces: pares (tú incluido, |Δ real| > 1 cm) con el signo de Δnorte o Δeste dibujado distinto del real (objetivo 0);
  - escala: la de grupo más pequeña (tú incluido); radio: lo más lejos de ti que se dibuja alguien (px);
  - enPantalla/total: jugadores dibujados dentro de la pantalla;
  - holgura: la menor (distancia − separación a esa escala) entre dos (y con el cartel: − radio − media huella), en m (>= 0);
y por escena un zoom lento 17 -> 19,5 en 10 s (3D p60 y 2D): lo que se aparta cada uno por fotograma de donde lo llevaría el zoom (px).
Capturas de CAPTURAS (nombres de vista). Salida: SALIDA/franjas-ETIQUETA.json.
  GPU=1 DPR=2 ESCS=c2,c5,c15,fila5,q15,c15:6 SALIDA=out/franjas_15_12 CAPTURAS=c15:6_3d_z19_p60_g0,... python franjas.py
"""
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

ESCS = os.environ.get("ESCS", "c2,c5,c15,fila5,q15,c15:6").split(",")
VISTAS = [(z, p, g) for z in (17, 18, 19, 19.5) for p in (45, 60) for g in (0, 90, 180)] if os.environ.get("SOLO_SALTO") != "1" else []
CAPTURAS = set(os.environ.get("CAPTURAS", "").split(","))
SAL = Path(os.environ.get("SALIDA", "out/franjas_15_12"))

MEDIR = r"""() => {
  const m = window.__sagaMapa, P = window.__sagaPos(), F = window.__sagaFuente(), W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight
  const k = Object.keys(P).filter((c) => !c.startsWith('grupo:') && P[c].dibujo)
  const kLon = 111320 * Math.cos((P.yo.real.lat * Math.PI) / 180)
  const xy = (q) => [(q.lon - P.yo.real.lon) * kLon, (q.lat - P.yo.real.lat) * 111320]
  const sep = F.separacionM * F.escalaApartado
  let cruces = 0, pares = 0, holgura = Infinity
  for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) {
    const ra = xy(P[k[i]].real), rb = xy(P[k[j]].real), da = xy(P[k[i]].dibujo), db = xy(P[k[j]].dibujo)
    for (const e of [0, 1]) if (Math.abs(ra[e] - rb[e]) > 0.01) { pares++; if (Math.sign(ra[e] - rb[e]) !== Math.sign(da[e] - db[e])) cruces++ }
    holgura = Math.min(holgura, Math.hypot(da[0] - db[0], da[1] - db[1]) - (sep * (F.escala(k[i]) + F.escala(k[j]))) / 2)
  }
  for (const o of F.obstaculosFijos) for (const c of k) if (c !== 'yo') { const d = xy(P[c].dibujo), q = xy(o); holgura = Math.min(holgura, Math.hypot(d[0] - q[0], d[1] - q[1]) - o.radioM - (sep * F.escala(c)) / 2) }
  const yo = m.project([P.yo.dibujo.lon, P.yo.dibujo.lat])
  const px = k.map((c) => m.project([P[c].dibujo.lon, P[c].dibujo.lat]))
  return { total: k.length, enPantalla: px.filter((p) => p.x >= 0 && p.y >= 0 && p.x <= W && p.y <= H).length, pares, cruces,
    escala: Math.round(Math.min(...k.map((c) => F.escala(c))) * 100) / 100, radioPx: Math.round(Math.max(...px.map((p) => Math.hypot(p.x - yo.x, p.y - yo.y)))),
    holguraM: Math.round(holgura * 100) / 100 }
}"""

SALTO = r"""([c, p]) => new Promise((ok) => { const m = window.__sagaMapa, P = window.__sagaPos
  m.jumpTo({ center: c, zoom: 17, pitch: p, bearing: 0 })
  setTimeout(() => {
    let prev = null, peor = 0, zPeor = null, paso = 0
    const f = () => { const z = m.getZoom(), C = m.project(c), o = {}
      for (const [k, v] of Object.entries(P())) if (v && v.dibujo && !k.startsWith('grupo:')) { const q = m.project([v.dibujo.lon, v.dibujo.lat]); o[k] = [q.x - C.x, q.y - C.y] }
      // y por paso de 0,05 de zoom (un fotograma lento abarca más zoom)
      if (prev) { const e = 2 ** (z - prev.z), n = Math.max(1, Math.abs(z - prev.z) / 0.05); for (const k in o) if (prev.o[k]) { const s = Math.hypot(o[k][0] - prev.o[k][0] * e, o[k][1] - prev.o[k][1] * e); if (s > peor) { peor = s; zPeor = z } paso = Math.max(paso, s / n) } }
      prev = { z, o } }
    m.on('render', f); m.easeTo({ center: c, zoom: 19.5, duration: 10000, easing: (t) => t })
    setTimeout(() => { m.off('render', f); ok({ saltoMaxPx: Math.round(peor * 10) / 10, zSalto: zPeor && Math.round(zPeor * 100) / 100, porPaso005Px: Math.round(paso * 10) / 10 }) }, 10800) }, 2500) })"""


def reposo(pag, ms=2500):
    pag.wait_for_function("!window.__sagaMapa.isMoving() && window.__sagaMapa.areTilesLoaded()", timeout=30000)
    esperar(ms)


def captura(pag, nombre):
    pag.evaluate("() => { for (const b of document.querySelectorAll('button')) if (b.textContent.includes('Bajar modelos')) b.parentElement.parentElement.style.visibility = 'hidden'; return 0 }")
    pag.screenshot(path=str(SAL / f"{nombre}.png"), timeout=60000)
    print("foto", (SAL / f"{nombre}.png").resolve(), flush=True)


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    filas = []
    for esc in ESCS:
        nombre, _, fn = esc.partition(":")
        extra = f"&fotos=2&fn={fn}" if fn else ""
        for tres, vistas in ((True, VISTAS), (False, [(18.5, 0, 0)] if VISTAS else [])):
            with abrir(f"{URL}&nivel=9&tresd={1 if tres else 0}&esc={nombre}&campo=1&mx=1{extra}", cpu=1) as pag:
                pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
                c = pag.evaluate("() => { const y = window.__h.yo(); return [y.lon, y.lat] }")
                if tres:
                    esperar(15000)
                for z, p, g in vistas:
                    pag.evaluate("([c, z, p, g]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: g }); return 0 }", [c, z, p, g])
                    reposo(pag)
                    k = f"{esc}_{'3d' if tres else '2d'}_z{z:g}_p{p:g}_g{g:g}"
                    fila = {"vista": k, **pag.evaluate(MEDIR)}
                    filas.append(fila)
                    print(json.dumps(fila), flush=True)
                    if k in CAPTURAS:
                        captura(pag, k.replace(":", "_fn"))
                fila = {"vista": f"{esc}_{'3d_p60' if tres else '2d'}_zoomLento17a19.5", **pag.evaluate(SALTO, [c, 60 if tres else 0])}
                filas.append(fila)
                print(json.dumps(fila), flush=True)
    (SAL / f"franjas-{os.environ.get('ETIQUETA', 'x')}.json").write_text(json.dumps(filas, indent=1, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
