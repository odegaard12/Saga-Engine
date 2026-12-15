# -*- coding: utf-8 -*-
"""15/12 (iPhone, 6.12.58, 13 a 4-12 m del nodo): tú en el nodo en juego y 13 alrededor (`esc=nodo13&yonodo=1`). Por fotograma, en
pasos finos (zoom 15 -> 19,5 de 0,05 en 3D p60 y en 2D; giro 0 -> 360 de 10° en 3D a z18 y z19,5):
  - modo de cada uno en pantalla (tú incluido): '3d' (cuerpo), 'suelto' (retrato) o 'grupo' (icono con número);
    mezclado = en el mismo fotograma unos con cuerpo y otros sin él (objetivo 0);
  - forma: ángulo de cada uno respecto al centro del corro, dibujado frente a real (<= 25°; una fila lo rompe) y nadie en el abanico;
  - dispersión: lo más lejos que se dibuja alguien de su sitio real (m y px) y del nodo (m; real <= 12).
Capturas nodo13_*.png en SALIDA. Salida: SALIDA/modo-nodo-ETIQUETA.json.
  GPU=1 DPR=1 SALIDA=out/franjas_15_12 python modo_nodo.py
"""
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

SAL = Path(os.environ.get("SALIDA", "out/franjas_15_12"))
ETIQUETA = os.environ.get("ETIQUETA", "franjas")

PASO = r"""async ([z, p, g]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  m.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: p, bearing: g })
  const raf = () => new Promise((ok) => requestAnimationFrame(() => ok()))
  for (let i = 0; i < 4; i++) await raf()
  await new Promise((ok) => setTimeout(ok, 220))
  const P = window.__sagaPos(), d = window.__sagaAvatares()?.diagnostico(), tres = d ? d.tresD : new Set()
  const W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight
  const kLon = 111320 * Math.cos((c.lat * Math.PI) / 180), xy = (q) => [(q.lon - c.lon) * kLon, (q.lat - c.lat) * 111320]
  const modos = {}, mpp = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / 512 / 2 ** z
  let dispM = 0, delNodoM = 0, grupos = 0
  for (const o of window.__h.otros()) {
    const v = P[o.user]
    if (tres.has(o.user)) modos[o.user] = '3d'
    else modos[o.user] = v && v.dibujo ? 'suelto' : 'grupo'
    if (v && v.dibujo) {
      const q = m.project([v.dibujo.lon, v.dibujo.lat])
      if (q.x < 0 || q.y < 0 || q.x > W || q.y > H) delete modos[o.user]
      const a = xy(v.dibujo), r = xy(o)
      dispM = Math.max(dispM, Math.hypot(a[0] - r[0], a[1] - r[1]))
      delNodoM = Math.max(delNodoM, Math.hypot(a[0], a[1]))
    }
  }
  for (const k of Object.keys(P)) if (k.startsWith('grupo:')) grupos++
  // 15/12: la forma: el ángulo de cada uno respecto al centro del corro, dibujado frente a real (los de >= 1,5 m del centro);
  // una fila o un abanico lo rompen. Y cuántos se van al abanico (no deben: con las franjas todos tienen sitio).
  const ks = Object.keys(P).filter((k) => !k.startsWith('grupo:') && P[k].real && P[k].dibujo)
  const cen = (f) => ks.reduce((s, k) => { const q = xy(P[k][f]); return [s[0] + q[0] / ks.length, s[1] + q[1] / ks.length] }, [0, 0])
  const cr = cen('real'), cd = cen('dibujo')
  let angMax = 0
  for (const k of ks) { const r = xy(P[k].real), d = xy(P[k].dibujo); if (Math.hypot(r[0] - cr[0], r[1] - cr[1]) < 1.5) continue
    let x = Math.abs(Math.atan2(r[1] - cr[1], r[0] - cr[0]) - Math.atan2(d[1] - cd[1], d[0] - cd[0])) * 180 / Math.PI; angMax = Math.max(angMax, x > 180 ? 360 - x : x) }
  const abanico = ks.filter((k) => P[k].abanico).length
  modos.yo = tres.has('yo') ? '3d' : 'suelto'
  const vistos = new Set(Object.values(modos))
  return { z: Math.round(m.getZoom() * 100) / 100, g, p, mezclado: vistos.has('3d') && vistos.size > 1, modos: [...vistos].sort().join('+'),
    sin3d: Object.entries(modos).filter(([, v]) => v !== '3d').map(([k]) => k).length, grupos,
    dispM: Math.round(dispM * 100) / 100, dispPx: Math.round(dispM / mpp), delNodoM: Math.round(delNodoM * 100) / 100, angMax: Math.round(angMax * 10) / 10, abanico }
}"""


def barrido(pag, pasos):
    filas = [pag.evaluate(PASO, list(x)) for x in pasos]
    return filas


def resumen(nombre, filas, tresd):
    zs = [f for f in filas if f["z"] >= 16.05] if tresd else filas
    return {
        "barrido": nombre, "fotogramas": len(filas),
        "mezclados": sum(1 for f in filas if f["mezclado"]),
        "con_cuerpo_y_sin_el_z": sorted({f["z"] for f in filas if f["mezclado"]})[:12],
        "sin_cuerpo_desde_z16": sum(1 for f in zs if tresd and f["sin3d"]) if tresd else None,
        "cuerpos_en_2d": sum(1 for f in filas if not tresd and "3d" in f["modos"]),
        "disp_max_m": max(f["dispM"] for f in filas), "disp_max_px": max(f["dispPx"] for f in filas),
        "del_nodo_max_m": max(f["delNodoM"] for f in filas),
        "modos": sorted({f["modos"] for f in filas}),
        "angulo_max": max(f["angMax"] for f in filas), "en_abanico": max(f["abanico"] for f in filas),
    }


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    out = {}
    zooms = [round(15 + 0.05 * i, 2) for i in range(91)]
    for tresd in ("1", "0"):
        with abrir(f"{URL}&esc=nodo13&yonodo=1&tresd={tresd}", cpu=1) as pag:
            esperar(6000)
            c = pag.evaluate("() => window.__h.yo()")
            pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: 18.5, pitch: 60, bearing: 0 }); return 0 }", [c])
            # los cuerpos tardan en cargar la primera vez
            esperar(25000 if tresd == "1" else 6000)
            pag.evaluate("() => { for (const b of document.querySelectorAll('button')) if (b.textContent === 'Copiar') { let e = b; while (e.parentElement && getComputedStyle(e).position !== 'fixed' && getComputedStyle(e).position !== 'absolute') e = e.parentElement; e.style.visibility = 'hidden' } return 0 }")
            if tresd == "1":
                filas = barrido(pag, [(z, 60, 0) for z in zooms])
                out["3d_zoom"] = resumen("3d zoom 15-19,5 p60", filas, True)
                for z in (18, 19.5):
                    f2 = barrido(pag, [(z, 60, g) for g in range(0, 361, 10)])
                    out[f"3d_giro_z{z:g}"] = resumen(f"3d giro 0-360 z{z:g} p60", f2, True)
                    filas += f2
                for z, p in ((19, 60), (17.5, 45)):
                    pag.evaluate(PASO, [z, p, 0])
                    esperar(2500)
                    pag.screenshot(path=str(SAL / f"nodo13_3d_z{z:g}_p{p}.png"), timeout=60000)
            else:
                filas = barrido(pag, [(z, 0, 0) for z in zooms])
                out["2d_zoom"] = resumen("2d zoom 15-19,5", filas, False)
                for z in (18.5, 19.5):
                    pag.evaluate(PASO, [z, 0, 0])
                    esperar(2500)
                    pag.screenshot(path=str(SAL / f"nodo13_2d_z{z:g}.png"), timeout=60000)
            out["filas_" + tresd] = filas
            print(json.dumps({k: v for k, v in out.items() if not k.startswith("filas")}), flush=True)
    (SAL / f"modo-nodo-{ETIQUETA}.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    res = {k: v for k, v in out.items() if not k.startswith("filas")}
    print("RESUMEN", json.dumps(res), flush=True)
    # falla con modos mezclados, una fila (ángulo > 25°) o alguien en el abanico
    malos = [k for k, v in res.items() if v["mezclados"] or v["angulo_max"] > 25 or v["en_abanico"]]
    if malos:
        raise SystemExit(f"FALLA: {malos}")


main()
