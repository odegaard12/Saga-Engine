"""27/12: en el PC el apartado abierto empuja el mapa (no lo tapa) y los caminos no se pintan uno a uno."""
from pathlib import Path

ADMIN = Path(__file__).resolve().parents[1] / "frontend" / "src" / "admin"


def test_el_apartado_y_el_editor_estrechan_el_mapa():
    css = (ADMIN / "styles" / "admin-pc.css").read_text(encoding="utf-8")
    assert ":has(.saga-floating-panel, .saga-node-editor-host) .saga-map-frame { left: var(--pc-apartado)" in css
    assert "gradient(" not in css
    shell = (ADMIN / "components" / "AdminMissionControlShell.tsx").read_text(encoding="utf-8")
    estilos = [li for li in shell.splitlines() if li.startswith("import '../styles/")]
    # 28/12: detrás sólo va la hoja de las filas, que no toca el sitio del apartado ni del mapa.
    assert "admin-pc.css" in estilos[-2] and "admin-filas.css" in estilos[-1]


def test_los_caminos_van_en_un_lienzo_que_no_coge_el_raton():
    mapa = (ADMIN / "AdminMissionMap.tsx").read_text(encoding="utf-8")
    assert "panelDeCaminos.style.pointerEvents = 'none'" in mapa
    assert "L.canvas({ pane: 'caminos'" in mapa
    dibujo = mapa[mapa.index("function drawWays(") : mapa.index("async function fetchTrails(")]
    assert dibujo.count("L.polyline(lineas") == 2 and "L.polyline(latlngs" not in dibujo
