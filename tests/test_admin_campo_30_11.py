# -*- coding: utf-8 -*-
"""30/11/2026: «el diseño del admin no lo cambiaste». El móvil arrancaba siempre en el editor de 7 botones porque tocar
«Más → ¿Listo para salir?» guardaba `saga:admin:modo = editor` en el teléfono. Ahora:
- el móvil arranca SIEMPRE en el panel de campo y el modo no se guarda (se borra la clave vieja);
- desde campo hay un «Editor» claro, y en el editor un «Panel de campo» de vuelta;
- «¿Listo para salir?» se abre dentro de campo, sin pasar al editor.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
ADMIN = RAIZ / "frontend" / "src" / "admin"
NODE = shutil.which("node")


def leer(*partes: str) -> str:
    return ADMIN.joinpath(*partes).read_text(encoding="utf-8-sig")


def test_el_modo_se_decide_por_la_pantalla_y_no_se_guarda():
    if not NODE:
        pytest.skip("sin node")
    p = subprocess.run(
        [NODE, str(RAIZ / "tests" / "js" / "modo_del_panel_30_11.cjs")], capture_output=True, text=True, cwd=RAIZ,
        encoding="utf-8",
    )
    assert p.returncode == 0, p.stderr
    d = json.loads(p.stdout)
    assert d["movilAtascado"] == "campo"  # aunque en el teléfono quedara «editor»
    assert d["clavesBorradas"] == ["saga:admin:modo"]
    assert d["pc"] == "editor"
    assert d["sinMatchMedia"] == "campo" and d["sinAlmacenamiento"] == "campo"


def test_ninguna_pantalla_guarda_el_modo():
    for archivo in ("AdminApp.tsx", "lib/modoDelPanel.ts"):
        assert "setItem" not in leer(*archivo.split("/")), archivo
    app = leer("AdminApp.tsx")
    assert "const cambiarModo = setModoEstado" in app


def test_accesos_entre_campo_y_editor_y_listos_dentro_de_campo():
    campo = leer("components", "campo", "PanelDeCampo.tsx")
    assert "className=\"campo-editor\"" in campo and "props.onAbrirEditor('none')" in campo
    assert "<ListosParaSalirPanel />" in campo and "onAbrirListos={() => setPestana('listos')}" in campo
    mas = leer("components", "campo", "MasDeCampo.tsx")
    assert "onClick={p.onAbrirListos}" in mas and "p.onAbrirEditor('listos')" not in mas
    shell = leer("components", "AdminMissionControlShell.tsx")
    assert "className=\"saga-cmd-campo\" onClick={onAbrirCampo}" in shell and "Panel de campo" in shell
