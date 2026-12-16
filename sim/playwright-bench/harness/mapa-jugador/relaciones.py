# -*- coding: utf-8 -*-
"""16/12/2026: banco de RELACIONES REALES en el nodo (3 amigos a tu lado / delante / detrás, uno al norte y varios al sur, nodo en medio, tú a 0-1-3 m del centro).
Sin navegador: corre la `ponerSeparacion` real del mapa en Node (tests/js/relaciones_en_el_nodo_16_12.cjs) y saca el ángulo dibujado-vs-real respecto a ti, el orden
norte/este y la distancia a la peana por escena y zoom. Uso: python relaciones.py [filtro]"""
import json
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[4]
p = subprocess.run(["node", str(RAIZ / "tests" / "js" / "relaciones_en_el_nodo_16_12.cjs")], capture_output=True, text=True, encoding="utf-8", cwd=str(RAIZ / "frontend"))
if p.returncode:
    sys.exit(p.stderr[-2000:])
filtro = sys.argv[1] if len(sys.argv) > 1 else ""
print(f"{'escena':28} {'ang°':>6} {'ordenMal':>8} {'fueraPeana m':>12} {'yoMovido m':>10}")
for k, v in json.loads(p.stdout).items():
    if k == "continuidad" or filtro not in k:
        continue
    print(f"{k:28} {v['peorAngulo']:6.1f} {v['ordenMal']:8d} {min(v['pisaPeana'], v['yoAlCentro']):12.2f} {v['yoMovido']:10.2f}")
