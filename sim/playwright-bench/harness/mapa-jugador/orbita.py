# -*- coding: utf-8 -*-
"""16/12 (6.12.63): giro 360 grados con pitch 60 alrededor del nodo: ningun cuerpo desaparece ni atraviesa el nodo (capturas + cuenta de quien respeta la profundidad)."""
import json, os
from pathlib import Path
from pw import URL, abrir, esperar
SAL = Path(os.environ.get("SALIDA", "out/nodo_16_12/oclusion"))
SAL.mkdir(parents=True, exist_ok=True)
Z = float(os.environ.get("Z", "19.5"))
PASO = r"""async ([z, p, g]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  m.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: p, bearing: g })
  const raf = () => new Promise((ok) => requestAnimationFrame(() => ok()))
  for (let i = 0; i < 4; i++) await raf()
  await new Promise((ok) => setTimeout(ok, 500))
  const d = window.__sagaAvatares().diagnostico()
  return { g, tres: d.tresD.size, respeta: Object.values(d.respetaNodo).filter(Boolean).length, encima: Object.values(d.respetaNodo).filter((v) => !v).length }
}"""
with abrir(f"{URL}&esc={os.environ.get("ESC","nodo13")}&yonodo=1&ajeno=1&tresd=1", cpu=1) as pag:
    esperar(6000)
    c = pag.evaluate("() => window.__h.yo()")
    pag.evaluate("([c, z]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: 60, bearing: 0 }); return 0 }", [c, Z])
    esperar(25000)
    pag.evaluate("() => { for (const b of document.querySelectorAll('button')) if (b.textContent === 'Copiar') { let e = b; while (e.parentElement && getComputedStyle(e).position !== 'fixed' && getComputedStyle(e).position !== 'absolute') e = e.parentElement; e.style.visibility = 'hidden' } return 0 }")
    filas = []
    for g in range(0, 360, int(os.environ.get("PASO", "30"))):
        f = pag.evaluate(PASO, [Z, 60, g])
        filas.append(f)
        pag.screenshot(path=str(SAL / f"orb_z{Z:g}_g{g:03d}.png"), timeout=60000)
        print(json.dumps(f), flush=True)
    (SAL / f"orbita_z{Z:g}.json").write_text(json.dumps(filas), encoding="utf-8")
