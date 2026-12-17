# -*- coding: utf-8 -*-
"""16/12: el radio de entrada del nodo en juego respira (estado global pulsoHalo): valores y coste de fotograma (CPU x4) durante el latido frente a despues."""
import json, os
from pw import URL, abrir, esperar
CPU = int(os.environ.get("CPU", "4"))
with abrir(f"{URL}&esc=nodo13&yonodo=1&ajeno=0&nivel=9&tresd=1", cpu=CPU) as pag:
    pag.evaluate("""() => { window.__halo = []; const m = window.__sagaMapa, f = m.setGlobalStateProperty.bind(m); m.setGlobalStateProperty = (k, v) => { if (k === 'pulsoHalo') window.__halo.push([Math.round(performance.now()), v]); return f(k, v) }; return 0 }""")
    c = pag.evaluate("() => window.__h.yo()")
    pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: 18.5, pitch: 60, bearing: 0 }); return 0 }", [c])
    MID = """async (ms) => { const g = []; let t = performance.now(); const t0 = t; while (performance.now() - t0 < ms) { await new Promise((ok) => requestAnimationFrame(ok)); const n = performance.now(); g.push(n - t); t = n } g.sort((a, b) => a - b); return { n: g.length, med: Math.round(g[g.length >> 1]), p95: Math.round(g[Math.floor(g.length * 0.95)]) } }"""
    esperar(25000)  # los cuerpos montados
    pag.mouse.click(40, 560)  # un toque en el mapa despierta el latido (10 s)
    esperar(300)
    a = pag.evaluate(MID, 6000)
    h = pag.evaluate("() => window.__halo.slice()")
    esperar(9000)
    d = pag.evaluate(MID, 4000)
    print("durante", a, "despues", d, pag.evaluate("() => window.__dbgH"))
    print("cambios", len(h), "max", max((v for _, v in h), default=None), "min", min((v for _, v in h), default=None), h[:12])
