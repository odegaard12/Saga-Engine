"""Cada entrada del menú del panel tiene su dibujo (26/12: «Verificar ganador» salía con un círculo suelto)."""

import re
from pathlib import Path

ADMIN = Path("frontend/src/admin/components")


def test_ninguna_entrada_del_menu_se_queda_sin_icono():
    menu = (ADMIN / "AdminMissionControlShell.tsx").read_text(encoding="utf-8")
    iconos = (ADMIN / "IconosAdmin.tsx").read_text(encoding="utf-8")
    pedidos = set(re.findall(r"panelEntrada\(\s*'[\w-]+',\s*'([\w-]+)'", menu)) | set(re.findall(r"<IconoAdmin nombre=\"(\w+)\"", menu))
    dibujados = set(re.findall(r"^  (\w+): [(<]", iconos, re.M))
    assert "verificar" in pedidos
    assert not pedidos - dibujados


def test_las_secciones_del_editor_llevan_iconos_del_panel_y_no_emojis():
    """28/12: las cabeceras del editor van sin icono; los tipos de nodo nuevo, con los del panel."""
    dibujados = set(re.findall(r"^  (\w+): [(<]", (ADMIN / "IconosAdmin.tsx").read_text(encoding="utf-8"), re.M))
    for fichero in ("AdminGameEditor.tsx", "AdminQrEditor.tsx", "AdminCollectibleEditor.tsx"):
        assert "icono: '" not in (ADMIN / fichero).read_text(encoding="utf-8"), fichero
    pedidos = re.findall(r"icono: '([^']+)'", (ADMIN / "../lib/nodoPorCrear.ts").read_text(encoding="utf-8"))
    assert pedidos and not set(pedidos) - dibujados


def test_el_menu_responde_con_un_nodo_abierto():
    """28/12: el apartado se abría detrás del editor de nodo y parecía que el menú no hacía nada."""
    menu = (ADMIN / "AdminMissionControlShell.tsx").read_text(encoding="utf-8")
    pulsar = menu[menu.index("function pulsarEntrada("):][:700]
    assert "if (entrada.panel && selectedStage)" in pulsar and "onSelectStage(null)" in pulsar and "onSetCmsPanel(entrada.panel)" in pulsar
