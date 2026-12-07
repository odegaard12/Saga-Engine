"""Jugadores y objetos (07/12): un solo nombre, vistas por jugador y por objeto, objetos del nodo en palabras."""
from pathlib import Path

A = Path(__file__).resolve().parent.parent / "frontend" / "src" / "admin"


def _t(ruta: str) -> str:
    return (A / ruta).read_text(encoding="utf-8")


def test_un_solo_nombre_y_vistas_por_jugador_y_por_objeto():
    for f in ("components/AdminMissionControlShell.tsx", "components/campo/MasDeCampo.tsx"):
        assert "Personajes y tienda" not in _t(f) and "Objetos de los jugadores" in _t(f)
    p = _t("components/vestuario/DesbloqueablesPanel.tsx")
    assert "useState<Seccion>('jugadores')" in p and "seccion === 'objetos'" in p
    assert "El jugador recibe:" in p and "Sin conseguir" in p and "alternarPieza(" in p
    assert "quitarATodos([p.clave])" in p, "la acción de quitar a todos sigue"


def test_objetos_del_nodo_pide_da_en_editor_y_ficha():
    assert "Pide: {pide" in _t("components/BarraDeNodos.tsx")
    f = _t("components/FichaDeCampo.tsx")
    assert "Aquí pide" in f and "Le falta" in f and "give_item:" in f


def test_cabecera_compacta_pestanas_en_una_fila_y_lo_da_el_nodo():
    p = _t("components/vestuario/DesbloqueablesPanel.tsx")
    assert "desbloqueables-hero" in p  # 08/12: las pestañas van en dos filas, ya sin deslizar de lado
    assert "Lo da el nodo" in p and "Borrar regla" in p
    assert "desbloqueables-hero" in _t("styles/admin-editor-campo.css")


def test_mas_exigir_cerca_corto_y_interruptor_de_44px():
    assert "TEXTO_EXIGIR_CERCA_CORTO" in _t("components/campo/MasDeCampo.tsx")
    assert "height: 44px;\n  border-radius: 22px;" in _t("styles/admin-campo.css")
