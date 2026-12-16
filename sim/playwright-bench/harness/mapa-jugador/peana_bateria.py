"""16/12: batería «nadie ajeno sobre la peana» (frames_en_peana = 0 en todos): esc=nodo0 (ajenos a 0-3 m del nodo, dos en su punto exacto),
3D a z16,15-19,5 y pitch 30-60, tras un salto (teletransporte) y tras bajar la calidad."""
import json, sys
sys.path.insert(0, '.')
import modo_nodo as M
from pw import abrir, esperar

def main():
    out = {}
    with abrir(f"{M.URL}&esc=nodo0&yonodo=1&ajeno=1&tresd=1", cpu=1) as pag:
        esperar(6000)
        pag.evaluate(M.PASO, [18.5, 60, 0]); esperar(15000)
        filas = []
        for p in (30, 45, 60):
            for z in (16.2, 17, 17.5, 18.5, 19.5):
                f = pag.evaluate(M.PASO, [z, p, 0]); esperar(800); f = pag.evaluate(M.PASO, [z, p, 0])
                filas.append((z, p, f["enPeanaM"], f["sin3d"], f["retratos"]))
        out["barrido"] = filas
        # salto (teletransporte de debug): lejos y de vuelta
        c = pag.evaluate("() => window.__h.yo()")
        pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: [c.lon + 0.01, c.lat], zoom: 18.5, pitch: 60 }); return 0 }", [c]); esperar(1500)
        f = pag.evaluate(M.PASO, [18.5, 60, 0]); esperar(1500); f = pag.evaluate(M.PASO, [18.5, 60, 0])
        out["tras_salto"] = f["enPeanaM"]
        for q in ("media", "baja", "alta"):
            pag.evaluate("(q) => { window.__sagaAvatares().fijarCalidad(q); return 0 }", q); esperar(2500)
            f = pag.evaluate(M.PASO, [17.5, 60, 0]); out[f"calidad_{q}"] = (f["enPeanaM"], f["sin3d"])
    malos = [r for r in out["barrido"] if r[2] is not None and r[2] < 0]
    print(json.dumps(out)); print("EN PEANA:", malos)
    if malos: raise SystemExit(1)

if __name__ == "__main__":
    main()
