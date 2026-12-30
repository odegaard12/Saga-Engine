# -*- coding: utf-8 -*-
"""2/12, segunda tanda de fluidez (el organizador: «optimizar al máximo»): la escena de la tienda no se dibuja en reposo,
las imágenes del paso siguiente del nodo se hornean antes de la celebración, y lo que se midió del atlas y de los retratos."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
SRC = RAIZ / "frontend" / "src"
NODE = shutil.which("node")
MIXAMO = SRC / "player" / "avatares3d" / "mixamo"


def texto(p):
    return p.read_text(encoding="utf-8").replace("\r\n", "\n")


def js(nombre):
    if not NODE:
        pytest.skip("sin node")
    p = subprocess.run([NODE, str(RAIZ / "tests" / "js" / nombre)], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


# ---------------------------------------------------------------- tienda: sin dibujar en reposo
def test_la_escena_quieta_no_se_dibuja_y_al_interactuar_si():
    d = js("reposo_escena_2_12.cjs")
    assert d["reposo"] == [False, False], d
    assert d["dibujosEnUnMinutoQuieto"] <= 62, d  # antes ~2000 (uno cada 30 ms): ahora el latido de seguridad, uno por segundo
    assert d["latidoDeSeguridad"] is True and d["mirada"] is True, d  # lo que llega tarde y el parpadeo siguen viéndose
    assert d["dedo"] is True and d["inercia"] == [True, True, False], d
    assert d["giroCorto"] and d["zoom"] and d["gesto"] and d["volviendo"], d
    assert d["vigilia"] == [True, False], d  # una prenda recién puesta se sigue dibujando 2,5 s


def test_el_bucle_de_la_tienda_usa_el_reposo_y_se_despierta_con_cada_cambio():
    t = texto(MIXAMO / "escenaTienda.ts")
    assert "hayQueDibujar(estado, cambioDeMirada)" in t and "if (!av || !hayQueDibujar" in t
    for ancla in ("function colocarCamara() {\n    despertar()", "async function mostrar(a: Aspecto) {\n    despertar()", "function aplicar(a: Aspecto) {\n    despertar()",
                  "gesto: (clip) => {\n      despertar()", "enfocar: (nivel, frente, inmediato) => {\n      despertar()"):
        assert ancla in t, ancla
    assert t.count("despertar()") >= 9
    # el parpadeo y la mirada siguen su reloj en reposo
    assert "cambioDeMirada = mirarA(av, camara.position, dt)" in t


def test_mirar_a_avisa_de_si_movio_algo():
    t = texto(MIXAMO / "cara.ts")
    assert "export function mirarA(av: AvatarMotor, punto: THREE.Vector3, dt: number): boolean" in t
    assert "cierreAhora > 0 || cierreAntes > 0" in t


# ---------------------------------------------------------------- atlas de los nodos: imágenes sin vacío
def test_recortar_quita_el_vacio_sin_mover_el_ancla():
    d = js("recorte_imagenes_2_12.cjs")
    for k in ("poste", "monedaDe3D", "moneda2D", "suelo impar", "asimetrico"):
        assert d[k]["mismoAncla"] is True, (k, d[k])  # cada píxel opaco queda a la misma distancia del ancla de la capa
        assert d[k]["paridad"][0] == 0, (k, d[k])  # el centro no se mueve (ancho con la misma paridad: desplazamiento entero)
        assert d[k]["pixelesDespues"] < d[k]["pixelesAntes"], (k, d[k])
    assert d["poste"]["pixelesDespues"] * 2 < d["poste"]["pixelesAntes"] + 20000 and d["moneda2D"]["pixelesDespues"] * 5 < d["moneda2D"]["pixelesAntes"]
    assert d["vacia"] is True and d["llena"] is True  # sin nada que quitar (o sin dibujo) se devuelve la misma imagen


def test_las_imagenes_de_nodo_se_recortan_con_el_ancla_de_su_capa():
    gl = texto(SRC / "player" / "components" / "MapSurfaceGL.tsx")
    est = texto(SRC / "player" / "components" / "mapa" / "estilo.ts")
    assert "recortarTransparente(imagen, 'centro'), { pixelRatio: 3 }" in gl  # suelo y moneda 2D: capas con ancla central
    assert gl.count("recortarTransparente(imagen, 'centro')") == 2
    assert "recortarTransparente(imagen, 'abajo')" in gl and gl.count("'abajo')") == 2  # poste y moneda 3D: ancla inferior
    # las capas de esos iconos siguen con el ancla que el recorte da por supuesta
    for capa, ancla in (("CAPA_NODOS_SUELO", "center"), ("CAPA_NODOS_MONEDAS_2D", "center"), ("CAPA_NODOS_MONEDA", "bottom")):
        i = est.index("id: " + capa + ",")
        assert f"'icon-anchor': '{ancla}'" in est[i : i + 1500], capa

