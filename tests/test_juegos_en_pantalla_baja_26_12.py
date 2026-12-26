"""26/12: con las barras de Safari (~660 px de alto) «Empezar» (Dinamo, Mosaico) y «Responder» (Señales) quedaban fuera de la pantalla."""
from pathlib import Path

JUGADOR = Path(__file__).resolve().parents[1] / "frontend" / "src" / "player"


def test_en_pantalla_baja_encoge_la_imagen_y_no_los_botones():
    css = (JUGADOR / "components" / "minijuegos-hoja.css").read_text(encoding="utf-8")
    bajo = css[css.index("@media (max-height: 760px)"):css.index("/* 31/10: el código de respaldo")]
    for clase in (".dn-escena", ".faros-escena", ".mosaic-preview img", ".mosaic-board", ".csn-display", ".csn-key"):
        assert f".mg-juego {clase}" in bajo, clase
    teclas = bajo[bajo.index(".csn-key"):]
    assert int(teclas.split("min-height: ")[1].split("px")[0]) >= 44, "las teclas siguen siendo cómodas"


def test_en_el_visor_de_fotos_cede_la_foto_y_no_se_sale_ningun_boton():
    v = (JUGADOR / "components" / "FieldPhotoViewer.tsx").read_text(encoding="utf-8")
    hoja = v[v.index("const sheet"):v.index("const header")]
    assert "flexDirection: 'column'" in hoja and "maxHeight: '92dvh'" in hoja
    assert "flex: '0 1 min(62dvh, 560px)'" in v[v.index("const imageFrame"):]
