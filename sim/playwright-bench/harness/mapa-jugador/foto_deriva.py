"""16/12 (el dueño: «al desampliar la foto se desplaza y gira alrededor de mi personaje»): la foto debe quedar CLAVADA en su sitio real.
Banco: la foto de campo FN m al norte de ti, con N jugadores, pitch P. A cada paso mide, por cartel:
  - deriva_m: metros en el suelo entre donde se DIBUJA (`dibujado`) y su coordenada (`lon/lat`): debe ser 0;
  - punta_px: distancia en pantalla entre la punta del piquito (`punta`) y `map.project(coordenada)` (px CSS): <= 2.
Recorre el zoom 20 -> 15 -> 20 (ZOOMS) y, a ZGIRO, el rumbo 0..360. Entorno: GPU=1 DPR=1 N=15 ESC=c15 FN=0 P=60 SALIDA=out ETIQUETA=x.
"""
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

ESC = os.environ.get("ESC", "c15")
FN = os.environ.get("FN", "0")
P = float(os.environ.get("P", "60"))
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "19.5,19,18,17,16,15.5,15,16,17,18,19,19.5").split(",")]
ZGIRO = [float(z) for z in os.environ.get("ZGIRO", "19.5,18,16.5").split(",")]
SAL = Path(os.environ.get("SALIDA", "out"))
ETIQUETA = os.environ.get("ETIQUETA", "x")

MEDIR = r"""() => {
  const m = window.__sagaMapa
  const car = window.__sagaCarteles?.()?.diagnostico() ?? []
  return car.map((c) => {
    const k = 111320 * Math.cos((c.lat * Math.PI) / 180)
    const d = c.dibujado ?? [c.lon, c.lat]
    const p = m.project([c.lon, c.lat])
    return { clave: c.clave, deriva_m: Math.hypot((d[0] - c.lon) * k, (d[1] - c.lat) * 111320), punta_px: c.caja ? Math.hypot(c.punta[0] - p.x, c.punta[1] - p.y) : null, visible: !!c.caja }
  })
}"""


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    url = f"{URL}&fotos=2&campo=1&nivel=9&fn={FN}&tresd=1&esc={ESC}"
    filas = []
    with abrir(url, cpu=1) as pag:
        esperar(8000)
        foto = pag.evaluate("() => window.__h.foto()")
        c = [foto["lon"], foto["lat"]]
        def ir(z, b):
            pag.evaluate("([z, p, c, b]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: b }); return 0 }", [z, P, c, b])
            esperar(1800)
            for r in pag.evaluate(MEDIR):
                filas.append({"z": z, "rumbo": b, **{k: (round(v, 3) if isinstance(v, float) else v) for k, v in r.items()}})
        ir(ZOOMS[0], 0)
        esperar(12000)
        for z in ZOOMS:
            ir(z, 0)
        for z in ZGIRO:
            for b in range(0, 361, 45):
                ir(z, b)
        pag.screenshot(path=str(SAL / f"deriva_{ETIQUETA}.png"), timeout=60000)
    vis = [f for f in filas if f["visible"]]
    res = {"medidas": len(filas), "con_cartel_visible": len(vis), "deriva_max_m": max((f["deriva_m"] for f in vis), default=None), "punta_max_px": max((f["punta_px"] for f in vis if f["punta_px"] is not None), default=None)}
    (SAL / f"foto-deriva-{ETIQUETA}.json").write_text(json.dumps({"resumen": res, "filas": filas}, indent=1), encoding="utf-8")
    for f in filas:
        if f["visible"]:
            print(f["z"], f["rumbo"], f["clave"], f["deriva_m"], f["punta_px"])
    print("RESUMEN", json.dumps(res), flush=True)


main()
