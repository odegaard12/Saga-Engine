"""15/12 (noche): PRUEBA DE TOQUE con toques reales. En c15, 3D a z19 p60 y 2D a z18,5: se toca el centro de cada uno que se
ve en pantalla (el cuerpo: mitad entre pies y cabeza; el retrato: su punto; en 2D, no los que van dentro de un grupo «×N») y, en
3D, el trozo en que dos se tapan (debe ganar el de delante: pies más abajo). Tras cada toque se lee qué ficha se abrió («Otro N»;
tú: ninguna) y se cierra (Escape) antes del siguiente, sin recargar.

16/12: antes recargaba tras cada ficha y el panel de depuración (`?depurar-mapa`, que `abrir` sólo oculta al cargar) volvía y
tapaba el mapa: los toques caían en el panel (3/11 en 3D, 3/15 en 2D). Y tocaba puntos fuera de la pantalla.

  GPU=1 python toque.py   (con el servidor de vista previa, RELIEVE=plano)
  TOQUE=tap: toque de dedo (`touchscreen.tap`, perfil iPhone con `hasTouch`); por defecto, clic de ratón.
Salida: out/cuerpos_15_12/toque[_tap].json.
"""
import json
import os
import re
import time
from pathlib import Path

SAL = Path(os.environ.get("SALIDA", "out/cuerpos_15_12"))
TOQUE = os.environ.get("TOQUE", "clic")

SITIOS = r"""(tres) => { const m = window.__sagaMapa, P = window.__sagaPos(), r = m.getCanvas().getBoundingClientRect(), o = []
  if (tres) { const pan = window.__sagaAvatares().estadisticas().pantalla
    for (const [k, s] of Object.entries(pan)) o.push({ k, x: r.left + s.x, y: r.top + (s.cabeza + s.pies) / 2, pies: s.pies, cabeza: s.cabeza, ancho: s.ancho, sx: s.x })
  } else { const g = new Set(Object.keys(P).filter((k) => k.startsWith('grupo:')).flatMap((k) => k.slice(6).split('|')))
    for (const [k, v] of Object.entries(P)) { if (k.startsWith('grupo:') || g.has(k) || !v.dibujo) continue; const p = m.project([v.dibujo.lon, v.dibujo.lat]); o.push({ k, x: r.left + p.x, y: r.top + p.y }) } }
  return o }"""


def nombre(clave):
    return None if clave == "yo" else "Otro " + clave.replace("otro", "")


def ficha(pag):
    # El nombre del diálogo de la ficha (su `aria-label`).
    t = pag.evaluate("() => [...document.querySelectorAll('[role=dialog]')].map((d) => d.getAttribute('aria-label') || '').join('|')")
    m = re.findall(r"Otro \d+", t)
    return m[0] if m else None


def caja(s):
    """La zona que toca un dedo en un cuerpo (como `elegirTocado`: el cuerpo entero, como poco 44x52 px; px del lienzo)."""
    alto = max(52, s["pies"] - s["cabeza"])
    ancho = max(44, (s["pies"] - s["cabeza"]) / 2)
    return s["x"] - ancho / 2, s["x"] + ancho / 2, s["pies"] - alto, s["pies"]


def en_el_cuerpo(s, x, y):
    """¿Cae en su silueta, sin el margen del dedo? (como `elegirTocadoConPies`: la cabeza, más estrecha)."""
    alto = s["pies"] - s["cabeza"]
    return s["cabeza"] <= y <= s["pies"] and abs(x - s["x"]) <= alto * (0.12 if y < s["cabeza"] + 0.2 * alto else 0.2)


def a_quien(sitios, x, y):
    """A quién se está señalando: al cuerpo que está justo bajo el dedo (si se tapan, el de delante) y, si no hay, al de delante con el margen del dedo."""
    justo = [s for s in sitios if en_el_cuerpo(s, x, y)] or [s for s in sitios if caja(s)[0] <= x <= caja(s)[1] and caja(s)[2] <= y <= caja(s)[3]]
    return max(justo, key=lambda s: s["pies"])["k"]


def objetivos_de(sitios, top, tres):
    """Dónde tocar y qué ficha debe abrirse: el centro de cada uno y, en 3D, el trozo en que dos se tapan (`a_quien`).
    `top`: dónde empieza el lienzo en la página (las `x` ya son de página)."""
    if not tres:
        return [{"punto": "centro", "x": s["x"], "y": s["y"], "esperado": s["k"]} for s in sitios]
    objetivos = [{"punto": f"centro {s['k']}", "x": s["x"], "y": s["y"], "esperado": a_quien(sitios, s["x"], s["y"] - top)} for s in sitios]
    for a in sitios:
        for b in sitios:
            if a["k"] >= b["k"]:
                continue
            ax0, ax1, ay0, ay1 = caja(a)
            bx0, bx1, by0, by1 = caja(b)
            x0, x1, y0, y1 = max(ax0, bx0), min(ax1, bx1), max(ay0, by0), min(ay1, by1)
            if x1 - x0 > 4 and y1 - y0 > 4:
                x, y = (x0 + x1) / 2, (y0 + y1) / 2
                objetivos.append({"punto": f"solape {a['k']}/{b['k']}", "x": x, "y": top + y, "esperado": a_quien(sitios, x, y)})
    return objetivos


def vista(pag, c, z, p):
    from cuerpos import reposo

    pag.evaluate("([c, z, p]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [c, z, p])
    reposo(pag, 2500)


def en_pantalla(pag, x, y):
    """¿Ese punto cae en el mapa (su lienzo o lo que MapLibre pone encima, como el aro que late en tu retrato) y no en otra cosa?"""
    return pag.evaluate("([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && window.__sagaMapa.getCanvasContainer().contains(e) }", [x, y])


def tocar(pag, x, y):
    if TOQUE == "tap":
        pag.touchscreen.tap(x, y)
    else:
        pag.mouse.click(x, y)


def esperar(ms):
    time.sleep(ms / 1000)


def esperar_ficha(pag, ms=2500):
    for _ in range(ms // 100):
        f = ficha(pag)
        if f:
            return f
        esperar(100)
    return ficha(pag)


def cerrar(pag):
    # La primera ficha crea su muñeco (WebGL nuevo y el modelo): el hilo queda ocupado unos segundos y la salida espera.
    t0 = time.time()
    pag.keyboard.press("Escape")
    pag.wait_for_function("!document.querySelector('[role=dialog]')", timeout=20000)
    return round((time.time() - t0) * 1000)


def prueba(tres, z, p):
    from pw import URL, abrir

    url = f"{URL}&nivel=9&tresd={1 if tres else 0}&esc=c15&campo=1&mx=1"
    filas = []
    with abrir(url, cpu=1) as pag:
        pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
        c = pag.evaluate("() => { const y = window.__h.yo(); return [y.lon, y.lat] }")
        vista(pag, c, z, p)
        if tres:
            esperar(15000)
        sitios = pag.evaluate(SITIOS, tres)
        top = pag.evaluate("() => window.__sagaMapa.getCanvas().getBoundingClientRect().top")
        objetivos = objetivos_de(sitios, top, tres)
        fuera = [o for o in objetivos if not en_pantalla(pag, o["x"], o["y"])]
        objetivos = [o for o in objetivos if o not in fuera]
        for ob in objetivos:
            vista(pag, c, z, p)
            antes = ficha(pag)
            # lo que da el hit-test de la capa 3D en ese punto (sin hacer nada), para separar fallo de toque de fallo de ficha
            capa = pag.evaluate("([x, y]) => { const r = window.__sagaMapa.getCanvas().getBoundingClientRect(); return window.__sagaAvatares().tocado(x - r.left, y - r.top) }", [ob["x"], ob["y"]]) if tres else None
            tocar(pag, ob["x"], ob["y"])
            abierta = esperar_ficha(pag) if ob["esperado"] != "yo" else (esperar(1500) or ficha(pag))
            ok = abierta == nombre(ob["esperado"]) and antes is None
            filas.append({**ob, "capa": capa, "abierta": abierta, "ok": ok, "cierre_ms": cerrar(pag) if abierta else None})
    return filas, [o["esperado"] + " " + o["punto"] for o in fuera]


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    res = {}
    for nombre_v, tres, z, p in (("3d_z19_p60", True, 19, 60), ("2d_z18.5", False, 18.5, 0)):
        f, fuera = prueba(tres, z, p)
        res[nombre_v] = {"toque": TOQUE, "toques": len(f), "bien": sum(x["ok"] for x in f), "fuera_de_pantalla": fuera, "mal": [x for x in f if not x["ok"]]}
        print(nombre_v, json.dumps(res[nombre_v], ensure_ascii=False), flush=True)
    (SAL / ("toque.json" if TOQUE == "clic" else f"toque_{TOQUE}.json")).write_text(json.dumps(res, indent=1, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
