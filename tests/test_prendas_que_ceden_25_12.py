"""25/12: la capa de junco y las correas seguían rígidas al pecho y el hombro las atravesaba al coger algo con la mano."""
import json
import subprocess
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]


def test_la_prenda_acompana_al_hombro_y_la_correa_no_sigue_al_brazo():
    r = subprocess.run(["node", str(RAIZ / "tests/js/prendas_que_ceden_25_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert r.returncode == 0, r.stderr[-3000:]
    d = json.loads(r.stdout)
    assert max(d["quieta"] + d["correaQuieta"]) < 1e-5, "en la postura de medir queda exactamente donde se construyó"
    assert d["pecho"] < 1e-5, "lo del pecho no se mueve"
    assert d["hombro"] < 1e-3, "lo que está sobre el brazo sube con él"
    assert max(d["correa"]) < 1e-5, "una correa pasa bajo el brazo sin seguirlo"

    # 26/12: la cintura del pantalón no asoma por el polo; con la camisa por dentro no se toca, y se hace una sola vez
    assert d["fuera"]["cuantos"][0] > 200 and d["fuera"]["masAlto"] < 1.04
    assert d["porDentro"]["cuantos"] == [0, 0] and d["fuera"]["cuantos"][1] == 0
    assert d["fuera"]["camisa"] == 5760


def test_cada_prenda_blanda_dice_con_que_cede():
    acc = (RAIZ / "frontend/src/player/avatares3d/mixamo/motor/acc.ts").read_text(encoding="utf-8")
    assert acc.count("'tronco'))") == 2, "los tirantes de las mochilas y la correa del escudo"
    assert "g.add(blanda(M(rejilla(56, 7," in acc, "la esclavina de la coroza"
