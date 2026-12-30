"""16/12/2026: el banco de toques (sim/playwright-bench/harness/mapa-jugador/toque.py) daba 3/11 fichas en 3D y 3/15 en 2D con el
hit-test bien en 11/11. Era el banco: recargaba tras cada ficha y el panel de depuración volvía a tapar el mapa, y tocaba puntos
fuera de la pantalla. Ahora cierra la ficha sin recargar y sólo toca lo que cae en el mapa: 12/12 en 3D (con 3 solapes) y 8/8 en
2D, con clic y con toque de dedo. Aquí, sin navegador, dónde toca y qué ficha espera.
"""
import importlib.util
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
_spec = importlib.util.spec_from_file_location("toque_banco", RAIZ / "sim" / "playwright-bench" / "harness" / "mapa-jugador" / "toque.py")
toque = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(toque)


def cuerpo(k, x, pies, alto=60):
    return {"k": k, "x": x, "y": pies - alto / 2, "pies": pies, "cabeza": pies - alto}


def test_donde_dos_cuerpos_se_tapan_se_espera_la_ficha_del_de_delante():
    detras, delante = cuerpo("otro1", 100, 300), cuerpo("otro2", 120, 330)
    obj = toque.objetivos_de([detras, delante], 0, True)
    solapes = [o for o in obj if o["punto"].startswith("solape")]
    assert len(solapes) == 1 and solapes[0]["esperado"] == "otro2"
    # el punto cae en las dos zonas de toque
    for s in (detras, delante):
        x0, x1, y0, y1 = toque.caja(s)
        assert x0 <= solapes[0]["x"] <= x1 and y0 <= solapes[0]["y"] <= y1


def test_el_cuerpo_justo_bajo_el_dedo_gana_al_margen_del_de_delante():
    # Hombro con hombro: el centro del de detrás cae dentro del margen (44 px) del de delante, pero se le está señalando a él.
    detras, delante = cuerpo("otro1", 100, 300, 100), cuerpo("otro2", 122, 310, 100)
    centros = {o["punto"]: o["esperado"] for o in toque.objetivos_de([detras, delante], 0, True) if o["punto"].startswith("centro")}
    assert toque.caja(delante)[0] < detras["x"]
    assert centros == {"centro otro1": "otro1", "centro otro2": "otro2"}


def test_cuerpos_separados_sin_solape_y_en_2d_solo_el_centro_de_cada_uno():
    sitios = [cuerpo("otro1", 50, 300), cuerpo("otro2", 300, 300)]
    assert [o["punto"] for o in toque.objetivos_de(sitios, 0, True)] == ["centro otro1", "centro otro2"]
    retratos = [{"k": "otro1", "x": 100, "y": 100}, {"k": "otro2", "x": 105, "y": 100}]
    assert [o["esperado"] for o in toque.objetivos_de(retratos, 0, False)] == ["otro1", "otro2"]
