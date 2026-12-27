"""27/12: en el iPhone (Safari no da la batería) el ahorro automático se pone solo con el Modo de bajo consumo."""
import json
import subprocess
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


def test_se_reconoce_el_modo_de_bajo_consumo_y_no_se_confunde_con_un_movil_lento():
    salida = subprocess.run(
        ["node", "tests/js/bajo_consumo_27_12.cjs"], cwd=RAIZ, capture_output=True, text=True, encoding="utf-8", timeout=60
    )
    assert salida.returncode == 0, salida.stderr
    r = json.loads(salida.stdout)
    assert r["bajo"] is True and r["bajoConTirones"] is True
    assert r["cargadoSinTope"] is None  # se le cuela algún fotograma a 60: no es el modo de bajo consumo
    assert r["a60"] is False and r["a120"] is False
    # A tirones, muy lento o con pocas medidas: no se sabe, y no se cambia nada.
    assert r["tirones"] is None and r["lento"] is None and r["pocos"] is None
    assert r["puesto"] == [True]
    assert r["quitado"] is False
    assert r["pendientesOculta"] == 0 and r["oyentes"] == 0
