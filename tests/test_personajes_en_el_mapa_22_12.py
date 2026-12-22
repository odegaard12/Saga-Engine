# -*- coding: utf-8 -*-
"""22/12/2026 (el dueño: «al ampliar los personajes pierden como textura», «nuestro halo queda un poquito raro»): el brillo se calculaba con la cámara
en el centro del mapa a ras de suelo (dos tonos planos), la sombra de los pies se descartaba por ir en espejo y tu aro era un anillo plano."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
CAPA = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8")
NODOS = (RAIZ / "frontend/src/player/components/nodosTresD.ts").read_text(encoding="utf-8")


def test_el_ojo_esta_donde_esta_y_nada_se_mueve_en_pantalla():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "three").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests/js/ojo_de_la_camara_22_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=60, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    for c in json.loads(p.stdout):
        assert c["fallo"] < 1e-3 and c["mueve"] < 1e-6, c


def test_la_escena_se_pinta_siempre_con_el_ojo_en_su_sitio():
    assert re.findall(r"renderer\.render\(escena, (\w+)\)", NODOS) == ["ojo", "ojo"]
    assert "ponerOjo(ojo, camara.projectionMatrix)" in NODOS


def test_todos_con_sombra_bajo_los_pies_de_las_dos_caras_y_sin_tapar_fotos():
    sombra = CAPA.split("function crearSombra()")[1].split("\n}\n")[0]
    assert "side: THREE.DoubleSide" in sombra and "depthWrite: false" in sombra and "stencilRef: BIT_DE_FOTO" in sombra
    assert "holder.add(crearSombra())" in CAPA            # cuerpo e imagen fija: va en lo que llevan los dos
    assert "av.blob.visible = false" in CAPA              # y una sola, no dos


def test_tu_halo_es_suave_y_sigue_siendo_una_sola_malla():
    assert "map: esYo ? elAroSuave() : null" in CAPA
    assert CAPA.split("function crearAro(")[1].split("\n}\n")[0].count("new THREE.Mesh(") == 1
