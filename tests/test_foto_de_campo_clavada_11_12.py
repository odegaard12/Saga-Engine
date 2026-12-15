"""11/12/2026 (noche, Oscar: «la foto realizada en el mapa sigue moviendose; en 3D o 2D, si amplio o me muevo, cambia de zona»).

Las FOTOS DE CAMPO (la tarjeta cuadrada del disparo), no los retratos de perfil. Causa: su capa las anclaba por abajo con 108 px de
desplazamiento en PANTALLA (`icon-offset`, sin girar con el mapa y escalado por un tamano que crece como un zoom lineal, no como el suelo):
la tarjeta caia en otro punto del suelo segun el zoom, el rumbo y la inclinacion (hasta ~440 m en el barrido de abajo). Ahora va anclada
por arriba sin desplazamiento (13/12: ahora por abajo, chincheta: la punta ES la coordenada). Banco real (navegador, GPU=1):
sim/playwright-bench/harness/mapa-jugador/anclaje.py (FOTOS=2 CAMPO=1 SOLO=fotos-capa).
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
MAPA = RAIZ / "frontend" / "src" / "player" / "components" / "mapa"


def medir() -> dict:
    n = shutil.which("node")
    if not n or not (RAIZ / "frontend" / "node_modules" / "@maplibre").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([n, str(RAIZ / "tests" / "js" / "foto_de_campo_clavada_11_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_la_foto_de_campo_no_se_mueve_con_el_zoom_el_giro_ni_la_inclinacion():
    d = medir()
    assert d["ancla"] == "center" and d["largos"] == 31  # 15/12: chincheta con la tarjeta arriba de su punta y un tallo de 0-240 px
    # Con la tarjeta pegada encima o con el tallo de cualquier largo (0-240 en pasos de 8), la punta queda en su coordenada: 0 m y 0 px a zoom 13-19,5 x 24 rumbos x inclinacion 0/45/65.
    for n, m in d["ahora"].items():
        assert m["mueve"] == 0 and m["deriva"] == 0 and m["px_max"] == 0, (n, m)
    # El banco de medida detecta lo de antes (anclada por abajo con 108 px): cientos de metros de deriva.
    assert d["antes"]["deriva"] > 100, d["antes"]


def test_la_capa_de_fotos_de_campo_es_una_chincheta_con_brazo_sin_desplazamiento_de_suelo():
    e = (MAPA / "estilo.ts").read_text(encoding="utf-8")
    capa = e[e.index("const CAPA_DE_FOTOS = {"):e.index("export const FUNDIDO_TESELAS_MS")]  # 14/12: lo comun de las dos capas de fotos
    assert "'icon-anchor': 'center'" in capa and "'icon-anchor': 'top'" not in capa and "'icon-anchor': 'bottom'" not in capa
    assert "'icon-offset': DESPLAZAMIENTO_BRAZO_FOTO" in capa  # por direccion del brazo, escala con el icono; nada en metros de suelo ni por zoom
    c = (MAPA / "capas.ts").read_text(encoding="utf-8")
    assert "export const PUNTA_FOTO_PX = 4" in c
    assert "if (!enNodo) return [0, PUNTA_FOTO_PX]" in c  # 12/12: el abanico va en suelo
    # 15/12: la punta (con su tallo) es su propia imagen, centrada en la coordenada y sin desplazamiento; la tarjeta, centrada en la suya, con el
    # desplazamiento de su tallo (`largo`).
    ic = (MAPA / "iconos.ts").read_text(encoding="utf-8")
    tallo = ic[ic.index("export function dibujarTallo("):]
    assert "ctx.translate(ancho / 2, alto / 2) // origen = la punta" in tallo
    assert "['number', ['get', 'largo'], 0]" in c and "'icon-image': ['get', 'tallo'], 'icon-offset': [0, 0]" in e
