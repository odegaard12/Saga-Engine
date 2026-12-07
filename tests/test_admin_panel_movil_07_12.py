"""Panel de administración en el móvil (07/12): un test por arreglo, sobre el código fuente."""
from pathlib import Path

A = Path(__file__).resolve().parent.parent / "frontend" / "src" / "admin"


def _t(ruta: str) -> str:
    return (A / ruta).read_text(encoding="utf-8")


def test_pin_muestra_min_no_comilla():
    assert "${p.minutos} min" in _t("components/campo/MapaDeCampo.tsx")


def test_posicion_manual_con_texto_claro():
    assert "Posición puesta a mano" in _t("lib/campo.ts")
    assert "Posición manual" not in _t("lib/campo.ts")


def test_disco_de_campo_usa_la_foto_vigente():
    s = _t("components/campo/PanelDeCampo.tsx")
    assert "fotoVigente(" in s and "fotoDePerfil(" in s


def test_ficha_ensena_foto_de_jugador():
    assert "<FotoDeJugador" in _t("components/FichaDeCampo.tsx")
    assert "Quitar foto" in _t("components/FotoDeJugador.tsx")


def test_volver_a_campo_y_sin_mapa():
    s = _t("AdminApp.tsx")
    assert "volverACampo" in s and "sinMapaAhora()" in s
    assert "mapaPedido" in _t("components/AdminMissionControlShell.tsx")


def test_barra_inferior_sin_100vh_y_ajustada():
    assert "  height: 100vh;" not in _t("styles/admin-modern-shell.css")
    assert "text-overflow" in _t("styles/admin-pulido.css")


def test_menu_del_editor_con_iconos_de_linea():
    assert "<IconoAdmin" in _t("components/AdminMissionControlShell.tsx")


def test_zonas_tactiles_de_44px():
    c = _t("styles/admin-campo.css")
    assert "min-height: 44px;\n  padding: 0 14px;" in c and "inset: -12px 0" in c


def test_editor_con_la_piel_de_campo_y_sin_emojis_de_barra():
    assert "admin-editor-campo.css" in _t("components/AdminMissionControlShell.tsx")
    s = _t("components/AdminMissionControlShell.tsx")
    for e in ("📏", "⏱", "⛰", "▶️", "🟢"):
        assert e not in s
    assert "background-image: none !important" in _t("styles/admin-editor-campo.css")


def test_chips_de_la_tienda_con_palabras():
    s = _t("components/vestuario/DesbloqueablesPanel.tsx")
    assert "'sin regla'" in s and "'bloqueada'" in s
    for e in ("✓", "🔒", "✋", "✕"):
        assert e not in s


def test_login_del_admin_plano_sin_esferas_y_con_logica_intacta():
    css = _t("adminStylesParte1.ts")
    assert ".admin-login-orb {\n  display: none;" in css and "background: #0b1222;" in css
    app = _t("AdminApp.tsx")
    for t in ("loginLockedSeconds", "autoComplete=\"current-password\"", "mostrarClave", "Contraseña de admin"):
        assert t in app
