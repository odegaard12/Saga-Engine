# -*- coding: utf-8 -*-
"""12/12 (pasada de ajustes e historia): textos sin traducir o mal escritos, textos huérfanos y nombres que confundían.

Cada prueba falla sin el arreglo correspondiente.
"""
import re
from pathlib import Path

FRONT = Path(__file__).resolve().parent.parent / "frontend" / "src"


def _leer(ruta: str) -> str:
    return (FRONT / ruta).read_text(encoding="utf-8")


def _bloque_gl(texto: str) -> str:
    return texto[texto.index("  gl: {"):]


def test_i18n_gl_sin_castellano_colado():
    gl = _bloque_gl(_leer("i18n/index.ts"))
    assert "Cuerpo do" not in gl  # «corpo» en galego
    assert "Volver comezar" not in gl  # «volver a comezar»
    assert "perfiles" not in gl  # «perfís»


def test_i18n_los_ajustes_no_tienen_textos_huerfanos():
    """Cada texto de `admin.settingsPanel` se usa en el panel: sin Mapbox, Historia ni Prólogo muertos que nadie ve."""
    i18n = _leer("i18n/index.ts")
    es = i18n[: i18n.index("  gl: {")]
    bloque = es[es.index("settingsPanel: {"):]
    bloque = bloque[: bloque.index("\n      },")]
    claves = re.findall(r"^\s{8}([A-Za-z0-9_]+):", bloque, flags=re.M)
    assert claves
    usado = "".join(p.read_text(encoding="utf-8") for p in (FRONT / "admin").rglob("*.ts*"))
    huerfanas = [k for k in claves if f"settingsPanel.{k.split('_')[0]}" not in usado]
    assert not huerfanas, huerfanas


def test_avisos_del_jugador_en_galego_y_castellano_coherentes():
    base = _leer("player/playerAppBase.ts")
    gl = base[base.index("  gl: {"):]
    assert "¿" not in gl  # el galego no abre interrogaciones
    assert "Configuración >" not in gl  # en iPhone es «Axustes», como en el resto de pantallas
    assert "Debug desactivado" not in base and "Posición debug" not in base  # el botón se llama «modo prueba»
    assert "${m}m)" not in base  # «12 m», con espacio, como el resto


def test_login_no_enseña_en_castellano_la_frase_de_respaldo():
    """La config de respaldo trae su frase en castellano: en galego no puede salir como texto de la misión."""
    login = _leer("login/LoginApp.tsx")
    assert "TEXTO_DEL_RESPALDO" in login
    assert "Datos offline preparados" not in login
    assert "mapboxLimit" not in login  # textos muertos: nunca se pintaban


def test_el_texto_del_respaldo_tiene_una_sola_fuente():
    assert "export const TEXTO_DEL_RESPALDO" in _leer("shared/offlinePublicConfig.ts")
    assert "const TEXTO_DEL_RESPALDO =" not in _leer("player/offline/revisiones.ts")


def test_panel_de_ajustes_sin_mayusculas_de_mas_ni_ejemplo_de_monte():
    ajustes = _leer("admin/components/SettingsPanel.tsx")
    assert "Título del Prólogo" not in ajustes and "Subtítulo del Prólogo" not in ajustes
    assert "Cuerpo / Texto Completo" not in ajustes
    assert "Misión en el monte" not in ajustes  # la ruta es de faros


def test_la_historia_de_un_nodo_no_se_llama_prologo():
    """«Prólogo» es el de la misión (Ajustes); el de cada nodo es su «historia»: dos cosas con el mismo nombre confundían."""
    for ruta in ("AdminGameEditor", "AdminQrEditor", "AdminCollectibleEditor"):
        t = _leer(f"admin/components/{ruta}.tsx")
        assert "Prólogo «" not in t, ruta
    juego = _leer("admin/components/AdminGameEditor.tsx")
    assert "Título del prólogo" not in juego and "Texto del prólogo" not in juego


def test_cortina_de_antes_de_la_salida_en_galego_correcto():
    assert "Volver comprobar" not in _leer("player/components/MissionLockScreen.tsx")  # «volver a comprobar»
