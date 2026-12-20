# -*- coding: utf-8 -*-
"""20/12: giro CONTINUO (360° en 6 s) a z19.6 con 13 alrededor del nodo: lo más cerca del centro del nodo que se DIBUJA alguien (m, sin contar tu real) y lo más cerca de otro cuerpo (m).
  GPU=1 DPR=1 SALIDA=out/giro_continuo ARNES="...&esc=nodo13&yonodo=1&ajeno=1" python giro_continuo.py"""
from pw import URL, abrir, esperar
JS = """async () => { const m = window.__sagaMapa, c = window.__h.yo(); m.jumpTo({ center: [c.lon, c.lat], zoom: 19.6, pitch: 60, bearing: 0 }); await new Promise(o => setTimeout(o, 1500))
  m.easeTo({ center: [c.lon, c.lat], zoom: 19.6, pitch: 60, bearing: 360, duration: 6000, easing: (t) => t })
  const kLon = 111320 * Math.cos(c.lat * Math.PI / 180), t0 = performance.now(); let minNodo = 1e9, minPar = 1e9, n = 0, bajoPeana = 0
  while (performance.now() - t0 < 6500) { await new Promise(o => requestAnimationFrame(() => o())); const P = window.__sagaPos(); const pts = []
    for (const k of Object.keys(P)) { if (k.startsWith('grupo:') || k === 'yo' || !P[k].dibujo) continue; pts.push([(P[k].dibujo.lon - c.lon) * kLon, (P[k].dibujo.lat - c.lat) * 111320]) }
    for (const a of pts) { const d = Math.hypot(a[0], a[1]); minNodo = Math.min(minNodo, d); if (d < 5.17 + 2.17 - 0.05) bajoPeana++ }
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) minPar = Math.min(minPar, Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])); n++ }
  return { fotogramas: n, minNodo: Math.round(minNodo * 100) / 100, minPar: Math.round(minPar * 100) / 100, cuerposBajoPeanaYPies: bajoPeana } }"""
with abrir(URL, cpu=4) as pag:
    esperar(25000)
    print(pag.evaluate(JS))
