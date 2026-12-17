# -*- coding: utf-8 -*-
"""16/12 (iPhone): tocar el grupo «13» abre la lista «Xogadores preto»: debe quedar ENTERA por encima de la barra inferior (se simula una barra de 190 px con data-saga-barra-inferior; el grupo, abajo)."""
import json, os
from pathlib import Path
from pw import URL, abrir, esperar
SAL = Path(os.environ.get("SALIDA", "out/nodo_16_12/ficha")); SAL.mkdir(parents=True, exist_ok=True)
with abrir(f"{URL}&esc=nodo13&yonodo=1&ajeno=1&tresd=1", cpu=1) as pag:
    esperar(6000)
    c = pag.evaluate("() => window.__h.yo()")
    pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: 15, pitch: 60, bearing: 0 }); return 0 }", [c])
    esperar(4000)
    pag.evaluate("""() => { const b = document.createElement('div'); b.setAttribute('data-saga-barra-inferior', ''); b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:190px;background:#0b1220;z-index:1200;color:#fff'; b.textContent = 'barra inferior'; document.body.appendChild(b); const h = document.createElement('div'); h.setAttribute('data-saga-cabecera', ''); h.style.cssText = 'position:fixed;left:0;right:0;top:0;height:96px;background:#123;z-index:1200;color:#fff'; h.textContent = 'cabecera'; document.body.appendChild(h); return 0 }""")
    # el grupo, abajo: se desplaza la camara para que caiga a ~y=640
    r = pag.evaluate("""() => { const m = window.__sagaMapa, P = window.__sagaPos(); const k = Object.keys(P).find((x) => x.startsWith('grupo:')); if (!k) return null
      const d = P[k].dibujo, q = m.project([d.lon, d.lat]); m.panBy([0, q.y - 440], { duration: 0 }); return k }""")
    esperar(1500)
    q = pag.evaluate("""() => { const m = window.__sagaMapa, P = window.__sagaPos(); const k = Object.keys(P).find((x) => x.startsWith('grupo:')); const d = P[k].dibujo; const q = m.project([d.lon, d.lat]); return [q.x, q.y] }""")
    print("grupo", r, q)
    pag.mouse.click(q[0], q[1] - 6)
    for i in range(6):
        esperar(250)
        print(i, pag.evaluate("() => { const p = document.querySelector('.maplibregl-popup'); if (!p) return null; const c = p.querySelector('.maplibregl-popup-content').getBoundingClientRect(); const l = p.querySelector('.saga-popup-jugador'); return [Math.round(c.top), Math.round(c.bottom), p.className.replace('maplibregl-popup ', ''), l && l.style.maxHeight, window.__sagaMapa.isMoving()] }"))
    esperar(500)
    info = pag.evaluate("""() => { const p = document.querySelector('.maplibregl-popup-content'); const b = document.querySelector('[data-saga-barra-inferior]').getBoundingClientRect(); const h = document.querySelector('[data-saga-cabecera]').getBoundingClientRect(); if (!p) return null; const r = p.getBoundingClientRect(); const x = p.querySelector('.saga-popup-cerrar').getBoundingClientRect(); const cs = getComputedStyle(p.querySelector('.saga-popup-jugador')); return { popupTop: r.top, popupBottom: r.bottom, barraTop: b.top, cabeceraBottom: h.bottom, cerrar: [Math.round(x.top), Math.round(x.bottom)], fuente: cs.fontSize, entera: r.bottom <= b.top && r.top >= h.bottom && x.top >= h.bottom && x.bottom <= b.top } }""")
    print(json.dumps(info))
    pag.screenshot(path=str(SAL / "grupo_ficha.png"), timeout=60000)
    if not info or not info["entera"]:
        raise SystemExit("FALLA: la lista del grupo no queda entera sobre la barra inferior")
