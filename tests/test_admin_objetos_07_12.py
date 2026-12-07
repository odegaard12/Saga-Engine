"""Jugadores y objetos (07/12): un solo nombre, vistas por jugador y por objeto, objetos del nodo en palabras."""
from pathlib import Path

A = Path(__file__).resolve().parent.parent / "frontend" / "src" / "admin"


def _t(ruta: str) -> str:
    return (A / ruta).read_text(encoding="utf-8")


def test_un_solo_nombre_y_vistas_por_jugador_y_por_objeto():
    for f in ("components/AdminMissionControlShell.tsx", "components/campo/MasDeCampo.tsx"):
        assert "Personajes y tienda" not in _t(f) and "Jugadores y objetos" in _t(f)
    p = _t("components/vestuario/DesbloqueablesPanel.tsx")
    assert "useState<Seccion>('jugadores')" in p and "seccion === 'objetos'" in p
    assert "El jugador recibe:" in p and "Sin conseguir" in p and "alternarPieza(" in p
    assert "quitarATodos([p.clave])" in p, "la acción de quitar a todos sigue"


def test_objetos_del_nodo_pide_da_en_editor_y_ficha():
    assert "Pide: {pide" in _t("components/BarraDeNodos.tsx")
    f = _t("components/FichaDeCampo.tsx")
    assert "Aquí pide" in f and "Le falta" in f and "give_item:" in f
