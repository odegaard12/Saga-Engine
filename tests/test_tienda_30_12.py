"""30/12/2026: la carga de la tienda. Abrirla tardaba 4 s (el último, con la pantalla parada), cada cambio de personaje 2-3 s
con el escenario vacío, y los retratos de los accesorios salían a tirones.

Causas: el nombre del material iba dentro del sombreador (el navegador no reconocía que el de otro personaje era el mismo),
al quitar el cuerpo de antes three borraba los programas que iba a pedir el nuevo, los de la sombra se compilaban en el primer
dibujo, y cada retrato paraba la pantalla para leer sus píxeles."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
MX = RAIZ / "frontend/src/player/avatares3d/mixamo"


@pytest.fixture(scope="module")
def r():
    if not shutil.which("node"):
        pytest.skip("sin node")
    p = subprocess.run(["node", str(RAIZ / "tests/js/tienda_30_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_se_prepara_antes_de_verse_con_su_sombra(r):
    assert r["antesDeEstar"] == 0  # dibujar a medio preparar para la pantalla hasta que acaba
    a_la_vista, sombra = r["compilado"]
    assert a_la_vista["enPantalla"] and len(a_la_vista["tipos"]) == 3
    # Los de la sombra, como los pide three: fuera de la pantalla, la cara contraria (la de dos caras, igual) y el recorte del
    # pelo; y sólo los de quien da sombra.
    assert not sombra["enPantalla"] and set(sombra["tipos"]) == {"MeshDepthMaterial"}
    assert sombra["caras"] == [1, 2] and sombra["corte"] == [0, 0.5]
    assert r["alEstar"] == ["Ch01"]


def test_al_cambiar_el_de_antes_sigue_a_la_vista(r):
    assert r["cambiando"] == {"actual": "Ch01", "dibujos": ["Ch01"], "soltados": []}
    assert r["cambiado"] == {"actual": "Ch02", "seVe": ["Ch02"], "soltados": ["Ch01"], "programasNuevos": 0}


def test_lo_que_se_toca_a_medias_no_se_pierde_ni_deja_restos(r):
    # Se pide el 08, enseguida el 21 y se le cambia la ropa: sale el 21 con la ropa nueva; el 08 se suelta sin verse.
    assert r["aMedias"]["actual"] == "Ch21" and r["aMedias"]["seVe"] == ["Ch21"]
    assert sorted(r["aMedias"]["soltados"]) == ["Ch02", "Ch08"] and r["aMedias"]["aplicados"] == ["Ch21:7"]
    # Cerrar con uno a medias: se sueltan los dos y la gráfica.
    assert sorted(r["cerrada"]["soltados"]) == ["Ch21", "Ch22"] and r["cerrada"]["perdidas"] == 1


def test_el_sombreador_no_lleva_el_nombre_del_personaje():
    """three lo escribe en el código (`#define SHADER_NAME`): con otro nombre, el navegador compila otra vez lo mismo."""
    for f in ("motor/look.ts", "fusionCuerpo.ts"):
        assert re.search(r"shaderName = 'cuerpo'", (MX / f).read_text(encoding="utf-8")), f


def test_los_retratos_no_paran_la_pantalla_y_se_quedan():
    e = (MX / "escenaTienda.ts").read_text(encoding="utf-8")
    assert "r.readRenderTargetPixelsAsync(" in e
    assert e.index("const retratos = new Map") < e.index("export function crearEscenaDeTienda")  # valen al volver a abrirla
