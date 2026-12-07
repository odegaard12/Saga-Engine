# -*- coding: utf-8 -*-
"""08/12: Historia A (lista en orden de lectura), editor de nodo sin menú repetido, y «Guardar» frente a «Guardar ajustes»."""
from pathlib import Path

A = Path(__file__).resolve().parent.parent / "frontend" / "src" / "admin"


def _t(ruta: str) -> str:
    return (A / ruta).read_text(encoding="utf-8")


def test_historia_en_orden_de_lectura_y_abre_el_nodo_en_su_historia():
    h = _t("components/HistoriaPanel.tsx")
    assert "Antes de salir" in h and "sort((a, b) => a.index - b.index)" in h
    shell = _t("components/AdminMissionControlShell.tsx")
    assert "panelEntrada('historia'" in shell and "<HistoriaPanel" in shell
    assert "__sagaSeccionPendiente = 'historia'" in shell
    assert "__sagaSeccionPendiente" in _t("components/AdminGameEditor.tsx")
    assert "onAbrirEditor('historia')" in _t("components/campo/MasDeCampo.tsx")


def test_editor_de_nodo_sin_el_indice_repetido_ni_iconos_de_colores_en_movil():
    css = _t("styles/admin-editor-campo.css")
    assert ".saga-admin-shell .r7-indice," in css and ".saga-admin-shell .r7-sec-icono" in css


def test_guardar_ruta_y_guardar_ajustes_se_explican():
    assert "Guarda la ruta" in _t("components/AdminMissionControlShell.tsx")
    assert "Esto guarda solo los ajustes de la misión" in _t("components/SettingsPanel.tsx")
    assert "Guardar la ruta" in _t("components/editor/NodeEditorFrame.tsx")


def test_avisos_tienen_lo_ultimo_en_vez_de_notas():
    a = _t("components/campo/AvisosDeCampo.tsx")
    assert "['notas', 'Lo último']" in a and "ActivityPanel" in a and "'Notas'" not in a


def test_cobertura_franja_filtros_y_ficha():
    p = _t("components/campo/PanelDeCampo.tsx")
    assert "Filtrar por cobertura" in p and "sin señal" in p and "por subir" in p and "pasaCobertura" in p
    assert "aria-label=\"Cobertura\"" in _t("components/FichaDeCampo.tsx")


def test_hoja_de_qrs_se_parsea_como_html_y_no_como_xml():
    # Con image/svg+xml los <div> de la tarjeta perdian el espacio de nombres HTML y la hoja salia sin codigos.
    p = _t("utils/printQrs.tsx")
    assert "'text/html'" in p and "'image/svg+xml'" not in p


def test_invitar_en_ajustes_no_va_metido_hacia_dentro() -> None:
    css = _t("styles/invitar.css")
    bloque = css.split(".admin-settings-section-modern .invitar {")[1].split("}")[0]
    assert "padding: 0" in bloque and "background: none" in bloque


def test_plantillas_y_tiempos_sin_textos_pegados_ni_botones_torcidos() -> None:
    assert "display: block" in _t("styles/admin-editor-campo.css").split(".saga-template-card-head > div > small")[1]
    assert "Para un nodo" not in _t("components/MissionBuilderPanel.tsx")
    t = _t("components/vestuario/TiemposPanel.tsx")
    assert "marginLeft: 8" not in t and "flexWrap: 'wrap'" in t


def test_dudosos_del_repaso_08_12() -> None:
    css = _t("styles/admin-editor-campo.css")
    assert "text-decoration: none" in css.split("Historia, «Editar» como botón")[1]
    assert "table.saga-tabla-estrecha" in css and "display: table !important" in css
    assert ".equipos-acciones button" in css and "min-height: 48px" in css.split(".equipos-acciones button")[1]
    assert ".saga-tabla-registro" in css
    assert "saga-pista-scroll" in _t("components/ActivityPanel.tsx")
    assert "equipos-acciones" in _t("components/EquiposPanel.tsx")
    d = _t("components/vestuario/DesbloqueablesPanel.tsx")
    assert "flexWrap: 'nowrap', overflowX: 'auto'" not in d
