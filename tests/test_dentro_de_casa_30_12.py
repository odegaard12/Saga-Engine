"""30/12/2026 (iPhone, 6.15.0): quieto en casa el muñeco andaba por el mapa, y el contador de gente salía lejos de su nodo."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node:
        pytest.skip("hace falta node")
    guion = RAIZ / "tests" / "js" / "dentro_de_casa_30_12.cjs"
    p = subprocess.run([node, str(guion)], capture_output=True, text=True, encoding="utf-8", cwd=RAIZ, timeout=120)
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_quieto_en_casa_no_anda(r):
    assert r["casaConMovil"]["anda"] < 0.06, r["casaConMovil"]
    assert r["casaMalaSenal"]["anda"] < 0.15, r["casaMalaSenal"]


def test_andando_te_sigue_a_tu_paso(r):
    for caso in ("andando", "andandoSinPista"):
        a = r[caso]
        assert a["anda"] > 0.9 and a["lejos"] < 15, a
        assert a["vMax"] <= 3.2, a
        assert a["desfase"] < 0.1, "los pies van al ritmo del suelo"


def test_un_companero_en_casa_tampoco(r):
    assert r["companeroEnCasa"] < 0.12, r["companeroEnCasa"]
    assert r["companeroAndando"] > 0.95, r["companeroAndando"]


def test_si_su_movil_dice_que_esta_quieto_no_anda_por_mal_que_vaya_su_gps(r):
    assert max(r["companeroQuieto"]) < 0.02, r["companeroQuieto"]
    assert r["llegaYSePara"] < 13, "al pararse llega a su sitio, no se queda donde el último latido andando"
    assert r["latido"] == [None, True, None, None]


def test_el_servidor_se_lo_pasa_a_los_demas():
    from backend.app.runtime import live_positions as vivo

    vivo.anotar_quieto("p1", True)
    assert vivo.esta_quieto("p1") and not vivo.esta_quieto("p2")
    for valor in (None, "true", 1):  # lo que no sea un sí claro, no lo es
        vivo.anotar_quieto("p1", valor)
        assert not vivo.esta_quieto("p1")
    glue = (RAIZ / "backend/app/runtime/anti_trampas_glue.py").read_text(encoding="utf-8")
    assert '{"quieto": True} if _live_positions.esta_quieto(' in glue


def test_el_movil_dice_si_se_mueve(r):
    assert r["sentado"] > 0.9 and r["dePaseo"] == 0
    assert r["sinSensor"] == [None, "quieto", "anda", None]


def test_el_contador_de_gente_va_en_su_nodo(r):
    assert r["contador"] == {"cuantos": 1, "enNodo": True, "sitio": [0, 0]}
    assert r["contadorConGrupoDeNodos"]["sitio"] == [300, 0], "con los nodos agrupados, donde se ve su icono"
