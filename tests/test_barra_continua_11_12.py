"""11/12: la barra de carga no se queda quieta con el hilo ocupado (el mapa lo bloquea al montarse) ni salta despues.
Los tests leen los literales del codigo fuente."""
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "frontend" / "src" / "player"


def leer(ruta: str) -> str:
    return (SRC / ruta).read_text(encoding="utf-8").replace("\r\n", "\n")


def test_el_relleno_se_mueve_con_transform_del_compositor_y_no_con_width():
    c = leer("components/PantallaDeCarga.tsx")
    assert "transform: destinoDeBarra === null ? undefined : `translateX(${destinoDeBarra - 100}%)`" in c
    assert "transition: 'transform .4s linear, background-color .4s ease'" in c
    assert "transition: 'width" not in c


def test_preparando_el_mapa_y_comprobando_la_barra_lleva_una_transicion_larga_sin_depender_del_hilo():
    c = leer("components/PantallaDeCarga.tsx")
    assert "`transform ${tramoMs}ms ${CURVA_DEL_MAPA}, background-color .4s ease`" in c
    assert "mapaEnCurso\n          ? 99" in c
    # por debajo de avanceDeComprobar (tope 10): la barra nunca adelanta a la cifra ni retrocede al llegar lo real
    assert "TOPE_DE_BARRA_COMPROBANDO = 8" in c and "DURACION_DE_BARRA_COMPROBANDO_MS = 16000" in c


def test_el_mapa_se_monta_dos_fotogramas_despues_de_estar_lista_la_partida():
    p = leer("PlayerApp.tsx")
    assert "const partidaLista = state.status === 'ready'" in p
    assert "window.requestAnimationFrame(montar)" in p and "window.setTimeout(montar, 300)" in p
    assert "{mapaMontable ? (" in p
