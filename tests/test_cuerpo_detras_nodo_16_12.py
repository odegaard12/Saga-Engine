# -*- coding: utf-8 -*-
"""16/12/2026 (iPhone 6.12.63: «al girar los de DETRAS del nodo desaparecen»): oclusion real por profundidad por cuerpo. Un cuerpo respeta la profundidad de
las siluetas (el nodo le tapa pixel a pixel) si ningun plano que le tapa le cruza; si alguno le cruza va ENTERO encima. Logica en Node."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


def test_un_cuerpo_respeta_al_nodo_salvo_que_un_plano_le_cruce():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "cuerpo_detras_nodo_16_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    d = json.loads(p.stdout)
    assert d["detras"] is True and d["delante"] is True and d["sinNodos"] is True and d["sinSolape"] is True, d
    assert d["cruzado"] is False and d["cruzadoAtras"] is False, d
    assert d["histeresis"] == [False, True], d
    assert d["cruzaConOtroDelante"] is True, d  # 16/12: si otro nodo le queda delante, respeta (no va «encima de todo»)


def test_silueta_aplica_el_recorte_de_la_camara_20_12():
    """20/12: con la capa recortada, la proyección de la cámara va ampliada al rectángulo; la silueta (NDC directo) debe aplicar la misma corrección o sale comprimida y corta cuerpos."""
    raiz = Path(__file__).resolve().parents[1] / "frontend" / "src" / "player" / "components"
    oc = (raiz / "ocultarTrasNodos.ts").read_text(encoding="utf-8")
    capa = (raiz / "nodosTresD.ts").read_text(encoding="utf-8")
    assert "correccionDeRecorte" in oc and "* corr.x + corr.z" in oc and "* corr.y + corr.w" in oc
    assert "export const correccionDeRecorte" in capa and "correccionDeRecorte.set(1 / sx, 1 / sy, -cx / sx, -cy / sy)" in capa
    assert "correccionDeRecorte.set(1, 1, 0, 0)" in capa


def test_la_silueta_no_cuenta_la_peana_20_12():
    """20/12: la peana es un aro en el suelo; como pared vertical cortaba las piernas a quien estaba junto a ella. La silueta acaba donde empieza la peana; la moneda sin poste, entera."""
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "silueta_sin_peana_20_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    d = json.loads(p.stdout)
    assert d["nodo"] == 7 / 10, d  # filas 7-8 = peana: se corta ahí (el poste de encima sigue)
    assert d["moneda"] == 1 and d["vacia"] == 1 and d["monedaConBordes"] == 1, d
    assert d["nodoConBorde"] == 7 / 12, d  # el borde estrecho de abajo del aro no despista: se corta donde acaba el poste
    oc = (RAIZ / "frontend" / "src" / "player" / "components" / "ocultarTrasNodos.ts").read_text(encoding="utf-8")
    assert "u.suelo.value = img.suelo" in oc and "vUv.y > suelo" in oc, "la fracción de la peana tiene que llegar al shader"


def test_el_fantasma_lleva_la_malla_de_su_cuerpo_20_12():
    # al pasar a malla barata (LOD) el fantasma no guarda la suya: copia la de su cuerpo
    src = (RAIZ / 'frontend/src/player/avatares3d/mixamo/avatar.ts').read_text(encoding='utf-8')
    assert '!m.isSkinnedMesh || o.userData.esFantasma' in src
    assert 'if (f.userData.esFantasma) (f as THREE.Mesh).geometry = g' in src
