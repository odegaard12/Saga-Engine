# -*- coding: utf-8 -*-
"""16/12: entrada/salida del cuerpo propio y del cartel de foto al ampliar (2D -> 3D) y desampliar (3D -> 2D) con un zoom animado.
Por fotograma: zoom, inclinación, mezcla de TU cuerpo (0-1), si el cartel se dibuja (caja) y su escala de entrada. Resumen: ms de la mezcla
entre 0,05 y 0,95 en cada sentido, mayor salto de mezcla entre fotogramas y ms que el cartel está dibujado con la mezcla en 0 (huérfano).
  GPU=1 DPR=1 Z0=16.3 Z1=19 P1=60 SALIDA=out ETIQUETA=x"""
import json, os
from pathlib import Path
from pw import URL, abrir, esperar
Z0 = float(os.environ.get("Z0", "16.3")); Z1 = float(os.environ.get("Z1", "19")); P1 = float(os.environ.get("P1", "60"))
SAL = Path(os.environ.get("SALIDA", "out")); ET = os.environ.get("ETIQUETA", "x")
GRABAR = r"""([dur]) => new Promise((fin) => {
  const m = window.__sagaMapa, r = [], t0 = performance.now()
  const paso = () => {
    const av = window.__sagaAvatares?.(), ca = window.__sagaCarteles?.()
    const d = ca ? ca.diagnostico() : []
    r.push({ t: Math.round(performance.now() - t0), z: +m.getZoom().toFixed(2), p: +m.getPitch().toFixed(1), mz: av ? +av.mezcla('yo').toFixed(3) : -1, cartel: d.some((c) => c.caja) ? 1 : 0,
             opMini: (() => { try { return m.queryRenderedFeatures({ layers: ['saga-fotos-capa'] }).length } catch { return -1 } })() })
    if (performance.now() - t0 < dur * 1000) requestAnimationFrame(paso); else fin(r)
  }
  requestAnimationFrame(paso)
})"""
def analiza(m, sube):
    mz = [a for a in m]
    t_ini = next((a["t"] for a in mz if 0.05 < a["mz"] < 0.95), None)
    t_fin = next((a["t"] for a in reversed(mz) if 0.05 < a["mz"] < 0.95), None)
    salto = max((abs(b["mz"] - a["mz"]) for a, b in zip(mz, mz[1:])), default=0)
    huerf = sum(b["t"] - a["t"] for a, b in zip(mz, mz[1:]) if a["cartel"] and a["mz"] <= 0.02)
    return {"ms_mezcla_05_95": (t_fin - t_ini) if t_ini is not None and t_fin is not None else None, "salto_max_mezcla": round(salto, 3), "ms_cartel_sin_cuerpo": huerf,
            "cartel_primer_frame": next((a["t"] for a in mz if a["cartel"]), None), "cartel_ultimo_frame": next((a["t"] for a in reversed(mz) if a["cartel"]), None), "mini_hay": any(a["opMini"] > 0 for a in mz)}
with abrir(f"{URL}&nivel=9&tresd=1&esc=0&fotos=2&campo=1&fn=14", cpu=1) as pag:
    esperar(15000)
    f = pag.evaluate("() => window.__h.yo()")
    c = [f["lon"], f["lat"]]
    pag.evaluate("([z, p, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [Z0, 0, c])
    esperar(5000)
    res = {}
    for nombre, (z, p) in (("ampliar", (Z1, P1)), ("desampliar", (Z0, 0))):
        pag.evaluate(f"() => {{ window.__tarea = ({GRABAR})([3.5]); return 0 }}")
        pag.evaluate("([z, p]) => { window.__sagaMapa.easeTo({ zoom: z, pitch: p, duration: 1200 }); return 0 }", [z, p])
        m = pag.evaluate("() => window.__tarea")
        res[nombre] = analiza(m, nombre == "ampliar"); res[nombre]["muestras"] = m
        print(nombre, json.dumps({k: v for k, v in res[nombre].items() if k != "muestras"}), flush=True)
        esperar(3000)
(SAL / f"transicion-{ET}.json").write_text(json.dumps(res), encoding="utf-8")
