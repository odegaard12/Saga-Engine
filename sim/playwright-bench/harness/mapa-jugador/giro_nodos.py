# -*- coding: utf-8 -*-
"""16/12 (6.12.65): girando el mapa a pitch P, ningun simbolo de nodo desaparece: cuenta de nodos pintados (queryRenderedFeatures) por rumbo, a varios zooms.
ZS=14,15.5,17 P=60 python giro_nodos.py"""
import json, os
from pw import URL, abrir, esperar
ZS = [float(z) for z in os.environ.get("ZS", "14,15.5,17").split(",")]
P = float(os.environ.get("P", "60"))
JS = r"""async ([z, p, g]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  m.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: p, bearing: g })
  const raf = () => new Promise((ok) => requestAnimationFrame(() => ok()))
  for (let i = 0; i < 4; i++) await raf()
  await new Promise((ok) => setTimeout(ok, 250))
  const W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight
  const src = new Map()
  for (const f of m.querySourceFeatures(window.__fuenteNodos || 'saga-nodos-iconos')) { if (f.properties.entrada || f.geometry.type !== 'Point') continue; src.set(f.properties.clave ?? JSON.stringify(f.geometry.coordinates), f.geometry.coordinates) }
  const dentro = [...src.values()].filter(([lo, la]) => { const p = m.project([lo, la]); return p.x > 8 && p.x < W - 8 && p.y > 8 && p.y < H - 8 }).length
  const pint = new Set(m.queryRenderedFeatures({ layers: ['saga-nodos-iconos-capa'] }).map((f) => JSON.stringify(f.geometry.coordinates))).size
  return { dentro, pint }
}"""
with abrir(f"{URL}&esc=nodo13&yonodo=1&ajeno=1&tresd=1", cpu=1) as pag:
    esperar(6000)
    pag.evaluate("() => { const e = window.__sagaMapa.getStyle().layers.filter((l) => l.type === 'symbol').map((l) => l.id); return e }")
    print(pag.evaluate("() => window.__sagaMapa.getStyle().layers.filter((l) => l.type === 'symbol').map((l) => l.id).join(' ')"))
    for z in ZS:
        filas = [pag.evaluate(JS, [z, P, g]) for g in range(0, 360, 20)]
        print(f"z{z:g} dentro", [f['dentro'] for f in filas]); print(f"z{z:g} pintados", [f['pint'] for f in filas])
