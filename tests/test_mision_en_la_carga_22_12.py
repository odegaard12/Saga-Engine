# -*- coding: utf-8 -*-
"""Los permisos en la pantalla de carga. 28/12/2026 (el dueño: «¿por qué se piden siempre?»): sólo sale lo que falta, con un botón para
todo (01/01: dicho en una frase, sin lista), y sin la fila «Misión offline» (del 22/12: la descarga ya la cuenta la barra). Datos: tests/js/mision_en_la_carga_22_12.cjs."""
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


def test_un_solo_boton_para_los_que_faltan(filas):
    f = filas["faltanTres"]
    assert len(f["filas"]) == 3 and f["botones"] == ["Dar permisos", "Seguir sin eso"]
    assert "Para jugar hacen falta la ubicación, el movimiento y la cámara" in f["frase"]
    assert "Misión offline" not in f["texto"], "la descarga ya la cuenta la barra"


def test_lo_que_se_da_no_se_cae_de_la_frase(filas):
    f = filas["dadaLaCamara"]
    assert f["filas"] == filas["faltanTres"]["filas"] and f["botones"] == ["Dar permisos", "Seguir sin eso"]
    f = filas["todoDado"]
    assert f["botones"] == [] and "Permisos dados" in f["texto"]


def test_solo_sale_lo_que_falta_y_se_dice_por_que(filas):
    # El caso de cada apertura en iPhone: todo dado menos el movimiento, que iOS olvida al cerrar la app.
    f = filas["soloMovimiento"]
    assert f["filas"] == ["movimiento"] and f["botones"] == ["Dar permisos", "Seguir sin eso"]
    assert "Para jugar hace falta el movimiento" in f["frase"]
    assert "El iPhone lo pregunta cada vez que abres la app" in f["texto"]


def test_lo_denegado_se_dice_con_su_nombre_y_como_arreglarlo(filas):
    f = filas["camaraDenegada"]
    assert "Para jugar hace falta la cámara" in f["frase"] and "Lo denegaste." in f["texto"] and 'role="alert"' in f["html"]


def test_en_la_espera_no_hay_nada_detras_a_lo_que_seguir(filas):
    assert filas["enLaEspera"]["botones"] == ["Dar permisos"]


def test_al_reabrir_la_barra_cuenta_el_mapa_ya_bajado(filas):
    b = filas["barra"]
    assert b["deCero"] == 0 and 24 <= b["reabrir"] <= 26 and b["fin"] == 100


def test_el_aviso_de_lo_guardado_se_va_solo_y_no_antes_de_verse():
    avisos = (FRONT / "src/player/components/AvisosDeDatos.tsx").read_text(encoding="utf-8")
    assert "if (!aLaVista) return undefined" in avisos and "LO_GUARDADO_SE_VE_MS)" in avisos
    assert "aLaVista={!velo}" in (FRONT / "src/player/PlayerApp.tsx").read_text(encoding="utf-8")
