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
