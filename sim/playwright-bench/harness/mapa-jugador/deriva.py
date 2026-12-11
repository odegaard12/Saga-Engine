# -*- coding: utf-8 -*-
"""¿Cuánto cambia, en METROS de suelo, el sitio donde la fuente dibuja a cada jugador (`__sagaPos().dibujo` menos `real`) entre vistas?

Barre zoom, rumbo e inclinación con el MapSurfaceGL real y da, por jugador, lo que se aparta de su coordenada real (peor caso) y cuánto
varía entre vistas (deriva, m). 0 = clavado a un punto del suelo.   ESC=1|5|7|10  NIVEL=4  ZOOMS=13,15,17,19.5  PITCHS=0,45,65  RUMBOS=0,90,200
"""
import os

from pw import URL, abrir, esperar

ESC = os.environ.get("ESC", "5")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "13,15,17,19.5").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "0,45,65").split(",")]
RUMBOS = [float(r) for r in os.environ.get("RUMBOS", "0,90,200").split(",")]
JS = r"""async ([z, p, b]) => {
  const m = window.__sagaMapa, h = window.__h.yo()
  m.jumpTo({ center: [h.lon, h.lat], zoom: z, pitch: p, bearing: b })
  await new Promise((r) => setTimeout(r, 1200))
  const pos = window.__sagaPos(), k = 111320 * Math.cos(h.lat * Math.PI / 180), o = {}
  for (const [id, v] of Object.entries(pos)) if (v.real && v.dibujo && id !== 'yo') o[id] = [(v.dibujo.lon - v.real.lon) * k, (v.dibujo.lat - v.real.lat) * 111320]
  return o
}"""
with abrir(f"{URL}&nivel={os.environ.get('NIVEL', '4')}&tresd=0&esc={ESC}", cpu=2) as pag:
    esperar(5000)
    pag.evaluate(JS, [17.5, 0.0, 0.0])  # calentamiento: que el suavizado de la fuente (TAU_APARTADO_MS) llegue a su sitio
    esperar(3000)
    sitios = {}
    for p in PITCHS:
        for b in [0.0] if p == 0 else RUMBOS:
            for z in ZOOMS:
                for i, (e, n) in pag.evaluate(JS, [z, p, b]).items():
                    sitios.setdefault(i, []).append((e, n))
                    if os.environ.get('DETALLE') and i == 'otro1':
                        print(p, b, z, round(e, 1), round(n, 1))
    for i, vistas in sorted(sitios.items()):
        mueve = max((e * e + n * n) ** 0.5 for e, n in vistas)
        deriva = max(((a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2) ** 0.5 for a in vistas for c in vistas)
        print(f"ESC={ESC} {i}: se aparta de su real hasta {mueve:.1f} m; deriva entre vistas {deriva:.2f} m ({len(vistas)} vistas)")
