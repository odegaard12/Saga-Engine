# -*- coding: utf-8 -*-
"""15/12 (noche): PRUEBA DE TOQUE con clicks reales. En c15, 3D a z19 p60 y 2D a z18,5: se toca el centro de cada uno (el cuerpo:
mitad entre pies y cabeza; el retrato: su punto) y, en 3D, el trozo en que dos se tapan (debe ganar el de delante: pies más abajo).
Tras cada toque se lee qué ficha se abrió («Otro N»; tú: ninguna) y se recarga la vista. Salida: out/cuerpos_15_12/toque.json.

  GPU=1 python toque.py   (con el servidor de vista previa, RELIEVE=plano)
"""
import json
import os
import re
from pathlib import Path

from cuerpos import reposo
from pw import URL, abrir, esperar

SAL = Path(os.environ.get("SALIDA", "out/cuerpos_15_12"))

SITIOS = r"""(tres) => { const m = window.__sagaMapa, P = window.__sagaPos(), r = m.getCanvas().getBoundingClientRect(), o = []
  if (tres) { const pan = window.__sagaAvatares().estadisticas().pantalla
    for (const [k, s] of Object.entries(pan)) o.push({ k, x: r.left + s.x, y: r.top + (s.cabeza + s.pies) / 2, pies: s.pies, cabeza: s.cabeza, ancho: s.ancho, sx: s.x })
  } else for (const [k, v] of Object.entries(P)) { if (k.startsWith('grupo:') || !v.dibujo) continue; const p = m.project([v.dibujo.lon, v.dibujo.lat]); o.push({ k, x: r.left + p.x, y: r.top + p.y }) }
  return o }"""


def nombre(clave):
    return None if clave == "yo" else "Otro " + clave.replace("otro", "")


def ficha(pag):
    # 15/12 (noche): el nombre del diálogo de la ficha (su `aria-label`). Antes se buscaba «Otro N» en TODO el texto de la página y salía
    # siempre «Otro 1» de otra parte del banco: el fallo era de la lectura, no de la ficha.
    t = pag.evaluate("() => [...document.querySelectorAll('[role=dialog]')].map((d) => d.getAttribute('aria-label') || '').join('|')")
    m = re.findall(r"Otro \d+", t)
    return m[0] if m else None


def vista(pag, c, z, p):
    pag.evaluate("([c, z, p]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [c, z, p])
    reposo(pag, 2500)


def prueba(tres, z, p):
    url = f"{URL}&nivel=9&tresd={1 if tres else 0}&esc=c15&campo=1&mx=1"
    filas = []
    with abrir(url, cpu=1) as pag:
        pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
        c = pag.evaluate("() => { const y = window.__h.yo(); return [y.lon, y.lat] }")
        vista(pag, c, z, p)
        if tres:
            esperar(15000)
        sitios = pag.evaluate(SITIOS, tres)
        objetivos = [{"punto": "centro", "x": s["x"], "y": s["y"], "esperado": s["k"]} for s in sitios]
        if tres:
            # los trozos en que dos cuerpos se tapan: gana el de delante
            for a in sitios:
                for b in sitios:
                    if a["k"] >= b["k"]:
                        continue
                    wa, wb = (a["pies"] - a["cabeza"]) / 4, (b["pies"] - b["cabeza"]) / 4
                    x0, x1 = max(a["x"] - wa, b["x"] - wb), min(a["x"] + wa, b["x"] + wb)
                    y0, y1 = max(a["cabeza"], b["cabeza"]), min(a["pies"], b["pies"])
                    if x1 - x0 > 4 and y1 - y0 > 4:
                        dl = a if a["pies"] > b["pies"] else b
                        top = pag.evaluate("() => window.__sagaMapa.getCanvas().getBoundingClientRect().top")
                        objetivos.append({"punto": f"solape {a['k']}/{b['k']}", "x": (x0 + x1) / 2, "y": top + (y0 + y1) / 2, "esperado": dl["k"]})
        for ob in objetivos:
            vista(pag, c, z, p)
            antes = ficha(pag)
            # lo que da el hit-test de la capa 3D en ese punto (sin hacer nada), para separar fallo de toque de fallo de ficha
            capa = pag.evaluate("([x, y]) => { const r = window.__sagaMapa.getCanvas().getBoundingClientRect(); return window.__sagaAvatares().tocado(x - r.left, y - r.top) }", [ob["x"], ob["y"]]) if tres else None
            pag.mouse.click(ob["x"], ob["y"])
            esperar(2500)  # la ficha se carga perezosa
            abierta = ficha(pag)
            ok = abierta == nombre(ob["esperado"]) and antes is None
            filas.append({**ob, "capa": capa, "abierta": abierta, "ok": ok})
            if abierta or not ok:
                pag.reload()
                pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
                vista(pag, c, z, p)
                if tres:
                    esperar(8000)
    return filas


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    res = {}
    for nombre_v, tres, z, p in (("3d_z19_p60", True, 19, 60), ("2d_z18.5", False, 18.5, 0)):
        f = prueba(tres, z, p)
        res[nombre_v] = {"toques": len(f), "bien": sum(x["ok"] for x in f), "mal": [x for x in f if not x["ok"]]}
        print(nombre_v, json.dumps(res[nombre_v], ensure_ascii=False), flush=True)
    (SAL / "toque.json").write_text(json.dumps(res, indent=1, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
