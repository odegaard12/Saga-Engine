"""24/12: el mapa no se baja dos veces ni se da por atascado estando entero, y lo guardado no se borra antes de tener lo nuevo."""

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
CASOS = ("unaTeselaMala", "limpiezaLenta", "atascada", "redDeCaminos", "fotosGrandes", "cancelarSinRed", "trozosDeFoto", "paron")


def _correr(caso):
    sal = subprocess.run(["node", "tests/js/descargas_24_12.cjs", caso], cwd=RAIZ, capture_output=True, text=True, encoding="utf-8", timeout=240)
    assert sal.returncode == 0, sal.stderr[-2000:]
    r = json.loads(sal.stdout)[caso]
    assert not (isinstance(r, dict) and r.get("__error")), r
    return r


@pytest.fixture(scope="module")
def r():
    with ThreadPoolExecutor(2) as grupo:
        return dict(zip(CASOS, grupo.map(_correr, CASOS)))


def test_una_tesela_que_falla_no_hace_bajar_el_mapa_otra_vez(r):
    c = r["unaTeselaMala"]
    assert c["plan"] > 1000 and c["deMas"] <= 10, c


def test_con_el_mapa_entero_la_limpieza_no_lo_deja_por_atascado(r):
    c = r["limpiezaLenta"]
    assert c["mapa"] == "listo" and c["atascada"] is False and c["deMas"] == 0, c
    assert c["listas"] == 1, "la lista de miles de teselas se lee una vez, y después de darlo por listo"
    assert c["quedan"] == 0 and c["laDobleSigue"] is True, "se va lo de otra versión; una tesela doble fuera del plan no"


def test_una_descarga_atascada_se_corta_al_reintentar(r):
    c = r["atascada"]
    assert c["atascos"] == 1 and c["maximo"] <= 4, c
    assert c["deMas"] <= c["plan"] * 0.15, "sólo se repite lo que iba en vuelo"


def test_la_red_de_caminos_guardada_sigue_hasta_tener_la_nueva(r):
    c = r["redDeCaminos"]
    assert c["primera"] == "V1"
    assert c["nodoMovido"] == {"copia": "V1", "pedida": 0}, "mover un nodo no la vuelve a bajar si es la misma"
    assert c["nuevaCortada"] == {"copia": "V1", "pedida": True}, "si la nueva se corta, sigue la de antes (y se entra sola)"
    assert c["nuevaEntera"] == "V2"


def test_las_originales_del_grupo_no_van_delante_del_mapa(r):
    for caso in ("iphone", "wifi"):
        assert r["fotosGrandes"][caso] == {"originales": 0, "mision": "listo"}


def test_volver_a_bajar_el_mapa_sin_red_no_encierra_en_la_carga(r):
    assert r["cancelarSinRed"] == {"completo": False, "faltan": True}
    app = (RAIZ / "frontend" / "src" / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    cuerpo = app.split("async function handleRedownloadMap() {", 1)[1].split("\n  }\n", 1)[0]
    assert cuerpo.index("if (sinRedAhora()) {") < cuerpo.index("status: 'loading'"), "sin red no se cambia el juego por la carga"
    assert "const cancelado = vigilarParon(PARON_DE_PARTE_MS)" in cuerpo and "{ cancelado }" in cuerpo


def test_bloquear_el_movil_no_corta_la_descarga_del_mapa(r):
    c = r["paron"]
    assert c["sinRed"] == [False, True]
    assert c["oculta"] is False and c["congelada"][:2] == [False, False], "ese rato no es falta de red"
    assert c["alVolver"] == [False, True] and c["congelada"][2] is True, "y despierta sin red, se corta igual"


def test_abrir_la_app_no_tira_una_foto_a_medio_bajar(r):
    assert r["trozosDeFoto"] == ["saga-foto-partes-v1"]
