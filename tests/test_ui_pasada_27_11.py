# -*- coding: utf-8 -*-
"""27/11: pasada de interfaz en el móvil.

- Clave de la misión: en el iPhone la pulsación larga no sacaba «Pegar». El campo era invisible del todo (`opacity: 0`,
  y Safari no enseña su menú en un campo transparente) y cada `select` cerraba la selección de la pulsación larga.
  Vuelve el botón «Pegar» y lo pegado llega sin espacios ni saltos en los bordes.
- Herramientas: «Cambiar de jugador» va en su propio grupo («Sesión»), al final, como botón de 44 px y con confirmación.
- Panel de campo (móvil): la ficha abre a media altura, con asa y «Mapa» para plegarla; los contadores se esconden con
  una ficha abierta y el mapa centra al jugador en el hueco que se ve.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
FRONT = RAIZ / "frontend" / "src"


def _leer(rel: str) -> str:
    return (FRONT / rel).read_text(encoding="utf-8")


def _sin_comentarios(t: str) -> str:
    t = re.sub(r"/\*.*?\*/", "", t, flags=re.DOTALL)
    return re.sub(r"(?m)^\s*//.*$", "", t)


def _regla(css: str, selector: str) -> str:
    m = re.search(re.escape(selector) + r"\s*\{([^}]*)\}", css)
    assert m, f"no está la regla {selector}"
    return m.group(1)


# --- clave de la misión -------------------------------------------------------------------------------------------

PUERTA = "shared/PuertaDeMision.tsx"


def _estilo_puerta() -> str:
    t = _leer(PUERTA)
    return t[t.index("const ESTILO = `"):]


def test_el_campo_de_la_clave_no_es_transparente_del_todo():
    regla = _regla(_sin_comentarios(_estilo_puerta()), ".puerta-campo")
    assert not re.search(r"opacity:\s*0(?![.\d])", regla)
    assert "-webkit-touch-callout: default" in regla
    assert "user-select: text" in regla


def test_el_estilo_de_la_puerta_no_tiene_reglas_rotas():
    # Al quitar el botón el 20/11 quedó media regla suelta (sin selector) en medio del CSS.
    css = _sin_comentarios(_estilo_puerta().split("`")[1])
    assert css.count("{") == css.count("}")
    for anterior, linea in zip(css.splitlines(), css.splitlines()[1:]):
        if linea.startswith("  ") and linea.strip():
            assert not anterior.rstrip().endswith("}"), f"declaraciones sin selector: {linea.strip()[:60]}"


def test_la_pulsacion_larga_no_se_cierra_al_seleccionar():
    t = _sin_comentarios(_leer(PUERTA))
    m = re.search(r"onSelect=\{\(evento\) => \{(.*?)\n\s*\}\}", t, flags=re.DOTALL)
    assert m
    # Sólo mueve el cursor suelto al final; una selección (la del iPhone) se deja.
    assert "selectionStart === c.selectionEnd" in m.group(1)


def test_pegar_limpia_y_hay_boton():
    t = _sin_comentarios(_leer(PUERTA))
    assert "onPaste=" in t and "limpiarCodigoPegado(evento.clipboardData.getData('text'), MAX_CLAVE + 1)" in t
    assert "data-puerta-pegar" in t and "leerCodigoDelPortapapeles(MAX_CLAVE + 1)" in t
    assert "el dedo sobre las casillas y elige «Pegar»" in t
    assert ".puerta-redondo {" in t and "width: 72px" in _regla(t, ".puerta-redondo")


def test_ningun_campo_de_codigo_bloquea_pegar():
    for rel in (PUERTA, "login/LoginApp.tsx", "player/components/InteractionSheet.tsx", "player/components/PlayerHud.tsx"):
        t = _sin_comentarios(_leer(rel))
        assert not re.search(r"onPaste=\{[^}]*preventDefault\(\)\s*\}", t), rel
        # (la pantalla de la clave lo usa en las teclas y en la capa de pulsación larga, que no son campos; el campo
        # `.puerta-campo` conserva `default`, y lo comprueba otro test)
        if rel != PUERTA:
            assert "touch-callout: none" not in t and "WebkitTouchCallout: 'none'" not in t, rel


@pytest.fixture(scope="module")
def pegado():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "pegar_codigo_27_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert r.returncode == 0, r.stderr[-2000:]
    return json.loads(r.stdout.strip().splitlines()[-1])


def test_lo_pegado_llega_sin_espacios_ni_saltos(pegado):
    assert pegado["limpio"] == ["RIA2026", "clave de ria", "ABC", "A B", "ABCDEFGHIJKLMNOP", "", ""]


def test_el_boton_pegar_sin_permiso_no_rompe(pegado):
    assert pegado["sinApi"] == ""
    assert pegado["sinPermiso"] == ""
    assert pegado["conPermiso"] == "1234"


# --- Herramientas -------------------------------------------------------------------------------------------------

HUD = "player/components/PlayerHud.tsx"


def test_cambiar_de_jugador_va_aparte_al_final_y_pide_confirmacion():
    t = _sin_comentarios(_leer(HUD))
    sesion = t.index("data-saga-sesion")
    assert t.index("data-saga-tema-jugador") < t.index("alElegir={chooseLocale}") < sesion
    assert sesion < t.index("data-saga-cambiar-jugador\n") < t.index("href={adminHref}")
    m = re.search(r"data-saga-cambiar-jugador\n.*?onClick=\{\(\) => setConfirmarCambio\(true\)\}", t, flags=re.DOTALL)
    assert m and "cambiar=1" not in m.group(0)
    si = t[t.index("data-saga-cambiar-jugador-si"):]
    assert si.index("olvidarJugadorRecordado()") < si.index("cambiar=1")
    assert "if (!toolsOpen) setConfirmarCambio(false)" in t


def test_los_botones_de_sesion_tienen_44_px():
    t = _leer(HUD)
    # 28/12: son filas de la lista, con su alto en saga-lenguaje.css.
    assert "<FilaDeLista titulo={t('player.tools.adminPanel', locale)} href={adminHref} />" in t
    assert "min-height: 52px" in _regla(_leer("saga-lenguaje.css"), "\n.saga-fila")


def test_textos_de_sesion_en_los_dos_idiomas():
    t = _leer("player/components/textosDePantallas.ts")
    assert t.count("cambiarJugadorPregunta:") == 2 and t.count("cambiarJugadorSi:") == 2 and t.count("sesion:") == 2


# --- panel de campo en el móvil -----------------------------------------------------------------------------------


def test_la_ficha_del_movil_deja_ver_el_mapa():
    panel = _sin_comentarios(_leer("admin/components/campo/PanelDeCampo.tsx"))
    # 27/11 (organizador): abre PLEGADA (cabecera y acciones, el mapa entero a la vista) y los contadores siguen arriba.
    assert "setAlturaFicha('tira')" in panel[panel.index("function abrirFicha"):]
    assert "useState<AlturaDeFicha>('tira')" in panel
    assert "data-campo-ver-mapa" in panel and "ficha-${alturaFicha}" in panel and "con-ficha" not in panel
    css = _leer("admin/styles/admin-campo.css")
    movil = css[css.index("@media (max-width: 899px)"):css.index("@media (min-width: 900px)")]
    assert "campo-contadores" not in movil
    assert "* 0.55" in _regla(movil, ".campo-hoja.campo-ficha.ficha-media")
    plegada = movil[movil.index(".campo-ficha.ficha-tira .r8-ficha > :not(.campo-acciones):not(.r8-estado)"):]
    assert "display: none" in plegada[:plegada.index("}")]
    ficha = _sin_comentarios(_leer("admin/components/FichaDeCampo.tsx"))
    assert 'titulo="Otras acciones"' in ficha
    escritorio = css[css.index("@media (min-width: 900px)"):]
    assert ".campo-ver-mapa" in escritorio


def test_el_mapa_centra_al_jugador_en_el_hueco_visible():
    mapa = _sin_comentarios(_leer("admin/components/campo/MapaDeCampo.tsx"))
    assert "alto * 0.22" not in mapa
    assert "'.campo-ficha', 'top'" in mapa and "'.campo-arriba', 'bottom'" in mapa
    assert "[elegido, recentrar]" in mapa


def test_la_barra_de_cambios_sin_enviar_no_tapa_el_final_de_la_hoja():
    panel = _sin_comentarios(_leer("admin/components/campo/PanelDeCampo.tsx"))
    assert "sinEnviar.length > 0 ? ' con-pendientes' : ''" in panel
    css = _leer("admin/styles/admin-campo.css")
    movil = css[css.index("@media (max-width: 899px)"):css.index("@media (min-width: 900px)")]
    assert "padding-bottom: 92px" in _regla(movil, ".campo-lateral.con-pendientes .campo-panel-cuerpo")


def test_la_entrada_del_panel_va_centrada_y_con_la_piel_del_juego():
    css = _leer("admin/adminStylesParte1.ts")
    raiz = _regla(css, ".admin-root.admin-root:has(> .admin-login-minimal)")
    assert "overflow: visible" in raiz and "place-items: center" in raiz and "100dvh" in raiz and "safe-area-inset-bottom" in raiz
    campo = _regla(css, ".admin-login-card-minimal .admin-login-form input:not([type='checkbox'])")
    assert "font-size: 16px" in campo and "height: 52px" in campo
    assert "min-height: 56px" in _regla(css, ".admin-login-card-minimal .admin-login-form button")
    assert "min-height: 44px" in _regla(css, ".admin-login-foot a")
    # Las etiquetas ya no van en versalitas de 10 px.
    assert "text-transform: none" in _regla(css, ".admin-login-card-minimal .admin-login-form label")
    # Nada impide pegar la contraseña.
    assert "touch-callout: none" not in css
