# -*- coding: utf-8 -*-
"""16/12 (6.12.65): capturas a varios zooms y giros con pitch P alrededor del nodo (14 en el nodo): ver quien se pinta encima/detras del nodo.
ZS=17,18,18.5,19.5 GS=0,90,180,270 P=60 SALIDA=out/b2/x python prof_nodo.py"""
import json, os
from pathlib import Path
from pw import URL, abrir, esperar
SAL = Path(os.environ.get("SALIDA", "out/b2/prof")); SAL.mkdir(parents=True, exist_ok=True)
ZS = [float(z) for z in os.environ.get("ZS", "17,18,19.5").split(",")]
GS = [int(g) for g in os.environ.get("GS", "0,90,180,270").split(",")]
P = float(os.environ.get("P", "60"))
PASO = r"""async ([z, p, g]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  m.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: p, bearing: g })
  const raf = () => new Promise((ok) => requestAnimationFrame(() => ok()))
  for (let i = 0; i < 4; i++) await raf()
  await new Promise((ok) => setTimeout(ok, 700))
  const d = window.__sagaAvatares().diagnostico()
  return { g, z, tres: d.tresD.size, encima: Object.values(d.respetaNodo).filter((v) => !v).length, respeta: Object.values(d.respetaNodo).filter(Boolean).length }
}"""
with abrir(f"{URL}&esc=nodo13&yonodo=1&ajeno=1&tresd=1", cpu=1) as pag:
    esperar(6000)
    c = pag.evaluate("() => window.__h.yo()")
    pag.evaluate("([c, z]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: 60, bearing: 0 }); return 0 }", [c, ZS[-1]])
    esperar(25000)
    pag.evaluate("() => { for (const b of document.querySelectorAll('button')) if (b.textContent === 'Copiar') { let e = b; while (e.parentElement && getComputedStyle(e).position !== 'fixed' && getComputedStyle(e).position !== 'absolute') e = e.parentElement; e.style.visibility = 'hidden' } return 0 }")
    for z in ZS:
        for g in GS:
            f = pag.evaluate(PASO, [z, P, g])
            pag.screenshot(path=str(SAL / f"p{P:g}_z{z:g}_g{g:03d}.png"), timeout=60000)
            print(json.dumps(f), flush=True)
