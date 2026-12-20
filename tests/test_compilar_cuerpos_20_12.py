"""20/12 (iPhone: «amplío en los nodos y se bloquea el juego»).

Los cuerpos 3D se compilan antes de enseñarse (`compilarEnSegundoPlano`, capaAvatares.ts). three 0.187 mete en la clave del
programa el `outputColorSpace` del renderer: si se cambia para compilar, la clave no coincide con la de pintar y cada cuerpo se
compila OTRA VEZ al pintarlo, con el mapa parado (medido en el banco: 0,8 s el cuerpo, 2,3 s la primera ampliación; sonda
sim/playwright-bench/harness/mapa-jugador/variantes_shader.py). Se compila con un objetivo puesto, como pinta la capa.
"""

from pathlib import Path

CAPA = Path(__file__).resolve().parents[1] / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts"


def _funcion() -> str:
    src = CAPA.read_text(encoding="utf-8")
    ini = src.index("function compilarEnSegundoPlano(")
    return src[ini : src.index("\n  }\n", ini)]


def test_no_cambia_el_espacio_de_color_del_renderer_para_compilar():
    assert "outputColorSpace =" not in _funcion()


def test_compila_con_un_objetivo_puesto_y_lo_devuelve():
    f = _funcion()
    assert "renderer.setRenderTarget(objetivoDeCompilar)" in f
    assert "renderer.setRenderTarget(previo)" in f
    assert f.index("setRenderTarget(objetivoDeCompilar)") < f.index("renderer.compile(") < f.index("setRenderTarget(previo)")
