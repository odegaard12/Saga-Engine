# -*- coding: utf-8 -*-
"""3/12: la pantalla de la clave con casillas (propuesta C elegida por el organizador).

El reparto por largo se ejecuta con Node; lo demás (el campo real debajo de las casillas, tamaños táctiles, teclado,
zonas seguras, movimiento reducido, anchos de 320 a 430) se comprueba en el código y con la aritmética del CSS.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
PUERTA = RAIZ / "frontend" / "src" / "shared" / "PuertaDeMision.tsx"


def _puerta() -> str:
    return PUERTA.read_text(encoding="utf-8")


def _css() -> str:
    t = _puerta()
    return re.sub(r"/\*.*?\*/", "", t[t.index("const ESTILO = `"):], flags=re.DOTALL)


def _regla(css: str, selector: str) -> str:
    m = re.search(r"(?m)^" + re.escape(selector) + r"\s*\{([^}]*)\}", css)
    assert m, f"no está la regla {selector}"
    return m.group(1)


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "casillas_clave_3_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert r.returncode == 0, r.stderr[-2000:]
    return json.loads(r.stdout.strip().splitlines()[-1])


# --- el reparto por largo -----------------------------------------------------------------------------------------


def test_reparto_por_largo(js):
    p = js["porLargo"]
    assert js["limites"] == [10, 19, 5]
    # vacío o corto: siempre 10 casillas en una fila de dos grupos de 5 (el vacío no parece roto)
    for n in ("0", "1", "5", "9"):
        assert p[n] == ["casillas", 10, 1, 2], n
    # con 10 o más escritos hay una casilla más (la del cursor) y pasa a dos filas
    assert p["10"] == ["casillas", 11, 2, 3]
    assert p["12"] == ["casillas", 13, 2, 3]
    assert p["19"] == ["casillas", 20, 2, 4]
    # más de 19: grupos de 5 en texto corrido (hasta 64 caracteres), sin casillas diminutas
    assert p["20"] == ["texto", 0, 0, 4]
    assert p["21"] == ["texto", 0, 0, 5]
    assert p["64"] == ["texto", 0, 0, 13]


def test_con_la_clave_acertada_no_sobra_la_casilla_del_cursor(js):
    assert js["acertada"] == {"10": ["casillas", 10, 1], "19": ["casillas", 19, 2]}
    assert js["partir"] == [[1, 2, 3, 4, 5], [6, 7]]


# --- el campo real ------------------------------------------------------------------------------------------------


def test_el_campo_real_esta_encima_de_las_casillas_y_ellas_no_estorban():
    t = _puerta()
    css = _css()
    # el <input> va antes que las casillas en el mismo contenedor y las casillas no reciben toques
    assert t.index("<input") < t.index('className="puerta-fichas"')
    assert 'className="puerta-fichas" aria-hidden="true"' in t
    assert "pointer-events: none" in _regla(css, ".puerta-fichas")
    campo = _regla(css, ".puerta-campo")
    assert "position: absolute" in campo and "inset: 0" in campo and "width: 100%" in campo and "height: 100%" in campo
    assert "z-index: 1" in campo
    # 27/11: nada de opacity 0 (Safari no saca «Pegar» en un campo transparente del todo): el texto sí es transparente
    assert not re.search(r"opacity:\s*0(?![.\d])", campo)
    assert "color: transparent" in campo and "-webkit-touch-callout: default" in campo and "user-select: text" in campo
    # 16 px como mínimo: con menos, Safari hace zoom al enfocar
    assert "font-size: 16px" in campo
    assert "pointer-events: none" not in campo


def test_no_se_abre_el_teclado_porque_si():
    t = _puerta()
    assert "autoFocus" not in t
    pegar = t[t.index("async function pegar()"):t.index("const letras = [...clave]")]
    # con el portapapeles leído no se enfoca el campo; sólo si falla, y con una línea que dice cómo pegar a mano
    assert pegar.index("return") < pegar.index("campo.current?.focus()")
    assert "t.pegarAMano" in pegar


def test_un_solo_boton_redondo_que_cambia_de_funcion():
    t = _puerta()
    assert t.count('className="puerta-borrar"') == 1
    assert "puerta-redondo" in t and 'type="button"' in t
    # vacío: pegar; con código: abrir (aria-label con la acción de cada momento)
    assert "onClick={() => (hayCodigo || propio ? void enviar() : void pegar())}" in t
    assert "aria-label={etiqueta}" in t
    assert "const etiqueta = acertada ? t.dentro : trabajando ? t.comprobando : hayCodigo || propio ? t.boton : t.pegar" in t
    for icono in ("pegar", "abrir", "dentro", "comprobando"):
        assert f"  {icono}: (" in t
    assert "data-puerta-pegar" in t
    # Intro en el teclado sigue enviando
    assert "onSubmit={enviar}" in t


# --- tamaños, teclado, zonas seguras, movimiento --------------------------------------------------------------------


def _px(regla: str, propiedad: str) -> int:
    return int(re.search(propiedad + r":\s*(\d+)px", regla).group(1))


def test_tamanos_tactiles_de_48_px_o_mas():
    css = _css()
    redondo = _regla(css, ".puerta-redondo")
    assert _px(redondo, "width") >= 48 and _px(redondo, "height") >= 48
    # con el teclado o en pantallas bajas se encoge, pero no por debajo de 48
    for trozo in (css[css.index(".puerta-con-teclado .puerta-redondo"):], css[css.index("@media (max-height: 620px)"):]):
        assert 48 <= int(re.search(r"\.puerta-redondo\s*\{[^}]*width: (\d+)px", trozo).group(1))
    borrar = _regla(css, ".puerta-borrar")
    assert _px(borrar, "min-height") >= 48 and _px(borrar, "min-width") >= 48
    # el campo (todo el área de las casillas) mide al menos 64 px de alto
    assert _px(_regla(css, ".puerta-mesa"), "min-height") >= 64


def test_zonas_seguras_y_pantallas_bajas():
    css = _css()
    forma = _regla(css, ".puerta-forma")
    assert "env(safe-area-inset-top" in forma and "env(safe-area-inset-bottom" in forma
    assert "overflow-y: auto" in forma
    bajas = css[css.index("@media (max-height: 620px)"):css.index("@keyframes puerta-gira")]
    assert ".puerta-arriba { display: none; }" in bajas  # el logo se pliega
    assert ".puerta-etiqueta, .puerta-titulo { display: none; }" in bajas  # y con menos de 460 px sólo casillas y botón
    t = _puerta()
    assert "useTeclado()" in t and "top: teclado.arriba, height: teclado.alto" in t
    assert "puerta-con-teclado" in t and ".puerta-con-teclado .puerta-arriba { display: none; }" in css


def test_con_movimiento_reducido_solo_gira_la_rueda():
    css = _css()
    bloque = css[css.index("@media (prefers-reduced-motion: reduce)"):]
    assert ".puerta-casilla-activa::after, .puerta-cursor, .puerta-propio .puerta-casilla-activa::after { animation: none; }" in bloque
    assert "puerta-giro" not in bloque  # la rueda sigue girando
    t = _puerta()
    assert "prefers-reduced-motion: reduce" in t[t.index("fichas.current?.animate") - 120:t.index("fichas.current?.animate")]


@pytest.mark.parametrize("ancho", [320, 360, 390, 430])
def test_diez_casillas_caben_en_cada_ancho(ancho):
    css = _css()
    assert "--pu-ancho: min(34px, calc((100vw - 112px) / 10));" in css
    w = min(34, (ancho - 112) / 10)
    # 10 casillas + 8 huecos de 6 px entre las de un grupo + el hueco entre grupos (20 px) <= ancho - 2 * 22 px de margen
    fila = 10 * w + 8 * 6 + 20
    assert fila <= ancho - 44 + 1e-6
    assert w >= 20  # y el carácter (≈ 0,55 em, con la letra a 1,05 × el ancho) no se solapa con el vecino
    assert 0.55 * (w * 1.05) < w
    t = _puerta()
    assert "gap: 6px" in _regla(css, ".puerta-grupo") and "gap: 20px" in _regla(css, ".puerta-fila")
    assert "max-width: 460px" in _regla(css, ".puerta-forma") and "padding: calc(env(safe-area-inset-top, 0px) + 18px) 22px" in _regla(css, ".puerta-forma")
    assert "Casillas" in t


def test_el_texto_agrandado_no_rompe_el_diseno():
    css = _css()
    # las casillas no dependen de la altura del texto del sistema: ancho y alto salen del ancho de pantalla
    casilla = _regla(css, ".puerta-casilla")
    assert "width: var(--pu-ancho)" in casilla and "height: calc(var(--pu-ancho) * 1.55)" in casilla
    # y los mensajes (que sí crecen con el texto) reservan alto con `em` y bajan de línea
    assert "min-height: 2.7em" in _regla(css, ".puerta-ayuda, .puerta-error")
    assert "overflow-wrap: anywhere" in _regla(css, ".puerta-texto")


# --- estado y estilo ---------------------------------------------------------------------------------------------


def test_error_en_coral_ok_en_verde_y_sin_colores_a_mano():
    css = _css()
    assert 'data-estado={acertada ? \'ok\' : error ? \'error\' : undefined}' in _puerta()
    assert 'data-estado="error"] .puerta-casilla' in css and "var(--pu-coral)" in css
    assert 'data-estado="ok"] .puerta-casilla' in css and "var(--pu-verde)" in css
    # los colores se declaran una vez (variables); no se repiten a mano en las reglas
    reglas = chr(10).join(l for l in css.splitlines()[2:] if not l.strip().startswith("--pu-"))
    assert not re.findall(r"#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d", reglas)


def test_no_quedan_restos_del_diseno_anterior():
    t = _puerta()
    css = _css()
    for resto in ("puerta-ficha-vacia", "puerta-rotulo", "puerta-deriva", "puerta-boton", "puerta-pegar {"):
        assert resto not in t, resto
    assert "puerta-deriva" not in css and "anchoDeFicha" not in t
    # un logo, un título y una línea de ayuda: nada más de texto fijo
    assert t.count('className="puerta-titulo"') == 1 and t.count("puerta-ayuda") >= 1
    assert "rotulo:" not in t and "      ayuda:" not in t


def test_el_enlace_deja_la_clave_en_el_borrador_y_la_fila_mantiene_su_columna():
    t = _puerta()
    assert "guardarBorrador(desdeEnlace)" in t
    # una fila siempre mide 10 casillas: la segunda fila (con 1 casilla) no se centra sola
    fila = _regla(_css(), ".puerta-fila")
    assert "justify-content: flex-start" in fila and "width: calc(var(--pu-ancho) * 10 + 68px)" in fila


def test_al_cerrar_el_teclado_la_pantalla_vuelve_entera():
    # React quita top/height/bottom al cerrarse el teclado; con la abreviatura `inset` la capa se quedaba sin arriba ni
    # abajo (alto de su contenido y el fondo oscuro debajo). Las capas que se pegan al teclado usan los cuatro lados.
    for rel, nombre in (("frontend/src/shared/PuertaDeMision.tsx", "const fondo: CSSProperties = {"),
                        ("frontend/src/login/LoginApp.tsx", "const pinColumna: CSSProperties = {")):
        t = (RAIZ / rel).read_text(encoding="utf-8")
        cuerpo = t[t.index(nombre):t.index("}", t.index(nombre))]
        assert "inset" not in cuerpo, rel
        for lado in ("top: 0", "right: 0", "bottom: 0", "left: 0"):
            assert lado in cuerpo, (rel, lado)
