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
    marco = _t("components/editor/NodeEditorFrame.tsx")
    assert "r7-indice" not in marco and "r7-sec-icono" not in marco and "IconoAdmin" not in marco


def test_guardar_ruta_y_guardar_ajustes_se_explican():
    assert "Guarda la ruta" in _t("components/AdminMissionControlShell.tsx")
    assert "La ruta y los nodos se guardan aparte" in _t("components/SettingsPanel.tsx")
    assert "Guardar la ruta" in _t("components/editor/NodeEditorFrame.tsx")


def test_avisos_tienen_lo_ultimo_en_vez_de_notas():
    a = _t("components/campo/AvisosDeCampo.tsx")
    assert "['notas', 'Lo último']" in a and "ActivityPanel" in a and "'Notas'" not in a


def test_cobertura_franja_filtros_y_ficha():
    p = _t("components/campo/PanelDeCampo.tsx")
    assert "Filtrar por cobertura" in p and "sin señal" in p and "por subir" in p and "pasaCobertura" in p
    assert "etiqueta=\"Cobertura\"" in _t("components/FichaDeCampo.tsx")


def test_hoja_de_qrs_se_parsea_como_html_y_no_como_xml():
    # Con image/svg+xml los <div> de la tarjeta perdian el espacio de nombres HTML y la hoja salia sin codigos.
    p = _t("utils/printQrs.tsx")
    assert "'text/html'" in p and "'image/svg+xml'" not in p


def test_invitar_en_ajustes_no_va_metido_hacia_dentro() -> None:
    # 28/12: va dentro de una fila del panel, en Ajustes y en «Listos para salir»: sin caja propia en ninguno.
    bloque = _t("styles/invitar.css").split(".invitar {")[1].split("}")[0]
    assert "padding" not in bloque and "background" not in bloque and "border" not in bloque


def test_plantillas_y_tiempos_sin_textos_pegados_ni_botones_torcidos() -> None:
    assert "Para un nodo" not in _t("components/MissionBuilderPanel.tsx")
    t = _t("components/vestuario/TiemposPanel.tsx")
    assert "marginLeft: 8" not in t and "<Fila" in t


def test_dudosos_del_repaso_08_12() -> None:
    # 28/12: sin tablas que haya que deslizar de lado: todo son filas.
    for panel in ("ActivityPanel", "MatchLogPanel", "EquiposPanel", "HistoriaPanel"):
        assert "<table" not in _t(f"components/{panel}.tsx"), panel
    d = _t("components/vestuario/DesbloqueablesPanel.tsx")
    assert "flexWrap: 'nowrap', overflowX: 'auto'" not in d
