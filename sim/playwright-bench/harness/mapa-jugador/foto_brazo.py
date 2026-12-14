# -*- coding: utf-8 -*-
"""¿Parpadea el lado del brazo de la FOTO DE CAMPO al ampliar y alejar sin parar? ¿Van los jugadores por encima de las fotos?

Escena `fotos=2&campo=1` (una foto en tu sitio) + `esc=1|7` (compañeros a unos metros). Barre el zoom de Z0 a Z1 y de vuelta en pasos de PASO
(jumpTo, esperando 120 ms a que el selector repase la vista: ahí `move` lo llama como mucho cada 80 ms), con el rumbo y la inclinación dados, y anota la
dirección (`dir`, 0-7) de la foto en cada paso. Da: cambios de dirección, vueltas (A -> B -> A) y la secuencia. Con 3D (TRESD=1) el cuerpo cuenta
como silueta alta sobre el punto (z >= 16). También comprueba el orden de capas: fotos por debajo de retratos, suelos y aura.

  GPU=1 DPR=1 TRESD=0|1 ESC=1|7 Z0=12 Z1=20 PASO=0.1 PITCH=0 RUMBO=0 SALIDA=carpeta ETIQUETA=nuevo
"""
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

TRESD = os.environ.get("TRESD", "0")
ESC = os.environ.get("ESC", "1")
Z0, Z1, PASO = float(os.environ.get("Z0", "12")), float(os.environ.get("Z1", "20")), float(os.environ.get("PASO", "0.1"))
PITCH, RUMBO = float(os.environ.get("PITCH", "0")), float(os.environ.get("RUMBO", "0"))

ORDEN = r"""() => {
  const ids = window.__sagaMapa.getStyle().layers.map((l) => l.id)
  const f = ids.indexOf('saga-fotos-capa')
  return ['saga-jugador-capa', 'saga-otros-capa', 'saga-jugador-suelo', 'saga-otros-suelo'].filter((i) => ids.includes(i)).map((i) => [i, ids.indexOf(i) > f])
}"""
DIR = r"""() => { const f = window.__sagaMapa.queryRenderedFeatures({ layers: ['saga-fotos-capa'] })[0]; return f ? f.properties.dir : null }"""


def main():
    url = f"{URL}&nivel=9&tresd={TRESD}&esc={ESC}&fotos=2&campo=1"
    with abrir(url, cpu=2) as pag:
        esperar(5000)
        yo = pag.evaluate("() => window.__h.yo()")
        orden = pag.evaluate(ORDEN)
        zs = []
        z = Z0
        while z <= Z1 + 1e-6:
            zs.append(round(z, 3))
            z += PASO
        zs = zs + zs[::-1]
        seq = []
        for z in zs:
            pag.evaluate("([z, p, b, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: b }); return 0 }", [z, PITCH, RUMBO, [yo["lon"], yo["lat"]]])
            esperar(120)
            seq.append(pag.evaluate(DIR))
    vistos = [d for d in seq if d is not None]
    cambios = sum(1 for a, b in zip(vistos, vistos[1:]) if a != b)
    vueltas = sum(1 for a, b, c in zip(vistos, vistos[1:], vistos[2:]) if a != b and b != c and a == c)
    fila = {"tresd": TRESD, "esc": ESC, "pitch": PITCH, "rumbo": RUMBO, "pasos": len(seq), "cambios": cambios, "vueltas_aba": vueltas,
            "capas_jugadores_encima_de_fotos": all(ok for _, ok in orden) and bool(orden), "dirs": vistos[:: max(1, len(vistos) // 40)]}
    print(fila, flush=True)
    sal = Path(os.environ.get("SALIDA", "out"))
    sal.mkdir(parents=True, exist_ok=True)
    (sal / f"foto-brazo-{os.environ.get('ETIQUETA', 'x')}-t{TRESD}-e{ESC}-p{int(PITCH)}-r{int(RUMBO)}.json").write_text(json.dumps(fila, indent=1))


main()
