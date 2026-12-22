# -*- coding: utf-8 -*-
"""22/12/2026: en la pantalla de carga la fila «Misión offline» salía con ✓ desde el 0 % (y entrando sin cobertura con el mapa a medias).
Ahora dice cómo va: «Comprobando…», «Bajando…», ✓ o «A medias», sin contar como permiso pendiente. Datos: tests/js/mision_en_la_carga_22_12.cjs."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
FRONT = RAIZ / "frontend"

pytestmark = pytest.mark.skipif(not shutil.which("node") or not (FRONT / "node_modules").exists(), reason="sin node_modules")


@pytest.fixture(scope="module")
def filas():
    r = subprocess.run(["node", str(RAIZ / "tests/js/mision_en_la_carga_22_12.cjs"), str(FRONT)], capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


def test_bajando_no_lleva_visto_ni_boton(filas):
    f = filas["bajando"]
    assert f["enMarcha"] == "Bajando…" and f["vistos"] == 3 and not f["descargar"]
    assert "Casi listo · 3 de 4" in f["texto"]


def test_a_medias_se_dice_y_como_se_completa(filas):
    f = filas["incompleta"]
    assert f["enMarcha"] == "A medias" and "Se completa al abrir con cobertura" in f["texto"] and f["vistos"] == 3


def test_lista_lleva_su_visto(filas):
    f = filas["lista"]
    assert f["enMarcha"] is None and f["vistos"] == 4 and "Todo listo · 4 de 4" in f["texto"]


def test_la_descarga_no_se_cuenta_como_permiso_que_falta(filas):
    assert "Falta movimiento · 2 de 4" in filas["faltaUno"]["texto"]


def test_al_reabrir_la_barra_cuenta_el_mapa_ya_bajado(filas):
    b = filas["barra"]
    assert b["deCero"] == 0 and 24 <= b["reabrir"] <= 26 and b["fin"] == 100


def test_el_aviso_de_lo_guardado_se_va_solo_y_no_antes_de_verse():
    avisos = (FRONT / "src/player/components/AvisosDeDatos.tsx").read_text(encoding="utf-8")
    assert "if (!aLaVista) return undefined" in avisos and "LO_GUARDADO_SE_VE_MS)" in avisos
    assert "aLaVista={!velo}" in (FRONT / "src/player/PlayerApp.tsx").read_text(encoding="utf-8")
