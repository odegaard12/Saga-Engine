"""30/12/2026 (iPhone, 6.15.0): para hablar daban un giro entero, hablaban girando y al acabar daban otro para volver."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
CAPA = RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts"


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "three").exists():
        pytest.skip("hace falta node y frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests/js/charla_30_12.cjs")], capture_output=True, text=True, encoding="utf-8", cwd=RAIZ, timeout=120)
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_giro_es_a_la_medida(r):
    assert r["g30"]["dur"] < r["g90"]["dur"] < r["g170"]["dur"]
    assert r["g30"]["peso"] < 0.7 and r["g90"]["peso"] == r["g170"]["peso"] == 1, "para girar poco, pasos cortos"
    assert r["g90"]["clip"] < 1, "un cuarto de vuelta, sin prisa"


def test_la_cabeza_mira_a_quien_habla_y_vuelve_al_frente(r):
    assert r["cerca"] == [25, 0, False] and r["otroLado"] == [-40, 0, False]
    assert r["lejos"][0] == 52, "el cuello no pasa de ahí: lo demás lo gira el cuerpo"


def test_nadie_le_mete_la_mano_a_quien_tiene_delante():
    cat = (RAIZ / "frontend/src/player/avatares3d/mixamo/catalogo.ts").read_text(encoding="utf-8")
    con = cat[cat.index("export const GESTOS_CON:") : cat.index("export const GESTOS_RETIRADOS")]
    # Medido en los clips: estos tres llevan la mano a 0,58-0,72 m del cuerpo y entre dos personas hay 0,96 m.
    for clip in ("ge__dismissing_gesture", "ge__salute", "ge__festejo"):
        assert clip not in con


def test_charlan_de_verdad_y_solo_entre_ellos():
    """01/01: al pararse juntos sólo se encogían de hombros o pensaban. El gesto de contar algo lo hacen solos: no es una pieza de la tienda."""
    cat = (RAIZ / "frontend/src/player/avatares3d/mixamo/catalogo.ts").read_text(encoding="utf-8")
    assert "companero: [GESTO_DE_HABLAR, 'ge__being_cocky', GESTO_DE_HABLAR, 'ge__pensar']" in cat
    assert "|| c === GESTO_DE_HABLAR ? c : null" in cat and "clip: 'ge__hablar'" not in cat
    motor = (RAIZ / "frontend/src/player/avatares3d/mixamo/motor/motor.ts").read_text(encoding="utf-8")
    assert "ge__hablar: { manos:" in motor, "también con bordón, cesta o paraguas en las manos"


def test_se_habla_de_cara_y_sin_giro_de_vuelta():
    capa = CAPA.read_text(encoding="utf-8")
    hacer = capa[capa.index("function hacerAlgoSuyo(") :]
    assert "const en = ahora + Math.max(listo, atento)" in hacer and "e.dice = { clip, en }" in hacer, "el gesto, cuando ya están de cara"
    assert "x.mirarHasta = Number.POSITIVE_INFINITY" in hacer and "if (e.mirarA !== null) e.mirarHasta = 0" in capa, "se quedan así hasta echar a andar"
    assert "if (x.jugador.esYo && Math.abs(d) > 1.9) return espera" in hacer, "tu muñeco no se tuerce para mirar atrás"
