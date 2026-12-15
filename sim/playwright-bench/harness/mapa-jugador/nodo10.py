# -*- coding: utf-8 -*-
"""16/12 (nodo 10 del iPhone): ¿cae el marcador del nodo en su coordenada, a cualquier zoom, giro e inclinación, en 2D y en 3D?
Mide, en px CSS, la distancia entre el centro del marcador (diferencia de capturas con y sin su capa) y map.project(coordenada real).
  2D: la moneda (CAPA_NODOS_MONEDAS_2D, ancla centro) -> su centro. 3D: el suelo (CAPA_NODOS_SUELO, ancla centro) y el poste (ICONOS, ancla abajo: x del centro y y del pie).
  NIVEL=9 DENTRO=6 (tú a 6 m del nodo; vacío = ni cerca)  MODO=2d|3d  ZOOMS=14,15,..  PITCHS=0,45,60  GIROS=0,90,180,270  SALIDA=carpeta  CRUZ=1
  GPU=1 RELIEVE=plano (el relieve lo lee el servidor del arnés)."""
import base64
import json
import os

from ancla import JS as JS_ANCLA, CRUCES
from pw import SALIDA, URL, abrir, esperar

NIVEL = os.environ.get("NIVEL", "9")
DENTRO = os.environ.get("DENTRO", "")
MODO = os.environ.get("MODO", "2d")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "14,15,16,17,18,19,19.5").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "0" if MODO == "2d" else "45,60").split(",")]
GIROS = [float(g) for g in os.environ.get("GIROS", "0").split(",")]
CRUZ = os.environ.get("CRUZ", "0") == "1"
CAPAS = {"2d": ["saga-nodos-monedas2d-capa"], "3d_suelo": ["saga-nodos-suelo-capa"], "3d_poste": ["saga-nodos-iconos-capa", "saga-nodos-moneda-capa"]}
TODAS = sum(CAPAS.values(), [])


def pieza_cercana(pag, capas, objetivo, area=20):
    """Diferencia entre la captura sin las capas y con ellas: la pieza más cercana a `objetivo` (px CSS)."""
    pag.evaluate("(c) => { window.__ancla.poner(c, false); return 0 }", TODAS)
    esperar(350)
    base = pag.evaluate("() => window.__ancla.cap()")
    pag.evaluate("(c) => { window.__ancla.poner(c, true); return 0 }", capas)
    esperar(350)
    con = pag.evaluate("() => window.__ancla.cap()")
    pag.evaluate("(c) => { window.__ancla.poner(c, false); return 0 }", capas)
    ps = pag.evaluate("([a, b, n]) => window.__ancla.piezas(a, b, n)", [base, con, area])
    return min(ps, key=lambda c: (c["cx"] - objetivo[0]) ** 2 + (c["cy"] - objetivo[1]) ** 2, default=None)


def datos(pag):
    return pag.evaluate(
        """(nivel) => {
      const m = window.__sagaMapa, n = window.__h.nodos()[nivel], p = m.project([n.lon, n.lat])
      const f = m.getSource('saga-nodos-iconos').serialize().data.features.filter((x) => x.properties.orden === 1000 && !x.properties.entrada || x.properties.orden !== undefined && false)
      const real = { x: p.x, y: p.y }
      const sitio = f.length ? m.project(f[0].geometry.coordinates) : p
      return { real, sitio: { x: sitio.x, y: sitio.y }, W: m.getCanvas().clientWidth, H: m.getCanvas().clientHeight }
    }""",
        int(NIVEL),
    )


def main():
    url = f"{URL}&nivel={NIVEL}&tresd={1 if MODO == '3d' else 0}" + (f"&dentro={DENTRO}" if DENTRO != "" else "") + (f"&{os.environ['EXTRA']}" if os.environ.get("EXTRA") else "")
    filas = []
    with abrir(url, cpu=1) as pag:
        pag.evaluate("() => { " + JS_ANCLA + " }")
        esperar(6000)
        n = pag.evaluate("(i) => window.__h.nodos()[i]", int(NIVEL))
        for pitch in PITCHS:
            for giro in GIROS:
                for z in ZOOMS:
                    pag.evaluate("([c, z, p, g]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: g }); return 0 }", [[n["lon"], n["lat"]], z, pitch, giro])
                    pag.evaluate("async () => { await window.__ancla.esperarReposo(); return 0 }")
                    esperar(1500)
                    d = datos(pag)
                    fila = {"modo": MODO, "zoom": z, "pitch": pitch, "giro": giro, "real": d["real"], "datos_apartado_px": round(((d["sitio"]["x"] - d["real"]["x"]) ** 2 + (d["sitio"]["y"] - d["real"]["y"]) ** 2) ** 0.5, 1)}
                    obj = (d["real"]["x"], d["real"]["y"])
                    if MODO == "2d":
                        c = pieza_cercana(pag, CAPAS["2d"], obj)
                        if c:
                            fila["marcador_dxdy"] = [round(c["cx"] - obj[0], 1), round(c["cy"] - obj[1], 1)]
                            fila["marcador_px"] = round(((c["cx"] - obj[0]) ** 2 + (c["cy"] - obj[1]) ** 2) ** 0.5, 1)
                    else:
                        s = pieza_cercana(pag, CAPAS["3d_suelo"], obj)
                        if s:
                            fila["suelo_dxdy"] = [round(s["cx"] - obj[0], 1), round(s["cy"] - obj[1], 1)]
                            fila["suelo_px"] = round(((s["cx"] - obj[0]) ** 2 + (s["cy"] - obj[1]) ** 2) ** 0.5, 1)
                        c = pieza_cercana(pag, CAPAS["3d_poste"], obj, 60)
                        if c:
                            xc = (c["x0"] + c["x1"]) / 2
                            fila["poste_x_px"] = round(xc - obj[0], 1)
                            fila["poste_pie_y_px"] = round(c["y1"] - obj[1], 1)
                    print(json.dumps(fila), flush=True)
                    filas.append(fila)
                    if CRUZ:
                        pag.evaluate("(c) => { window.__ancla.poner(c, true); return 0 }", CAPAS["2d"] if MODO == "2d" else CAPAS["3d_suelo"] + CAPAS["3d_poste"])
                        esperar(400)
                        png = pag.evaluate(CRUCES, [[d["real"]], ""])
                        (SALIDA / f"nodo10-{MODO}-p{pitch:g}-g{giro:g}-z{z:g}.png").write_bytes(base64.b64decode(png))
    (SALIDA / f"nodo10-{MODO}.json").write_text(json.dumps(filas, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
