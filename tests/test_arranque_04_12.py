# -*- coding: utf-8 -*-
"""04/12 (arranque): lo que baja antes de la primera pantalla, del jugador y del panel.

- textosDePantallas (47 KB, 9 KB comprimido) ya no está en el camino de arranque del jugador (main.tsx → App.tsx →
  lazySeguro lo importaba por tres textos); los tres textos copiados son iguales a los de textosDePantallas;
- el panel enseña «Abrir la entrada a todos» y «Dar la salida ahora» en su propia página en cuanto el login adelantado
  dice «dentro», sin esperar al código del panel (~190 KB comprimidos), con op_id (repetir no duplica);
- con `frontend/dist` compilado: el arranque del jugador no pasa de PRESUPUESTO_JUGADOR_KB comprimidos y lo que hace
  falta en el panel para pulsar una acción crítica (página + login) cabe en PRESUPUESTO_PANEL_KB.
"""
import gzip
import os
import re
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
SRC = RAIZ / "frontend" / "src"
DIST = RAIZ / "frontend" / "dist"
PRESUPUESTO_JUGADOR_KB = 102
PRESUPUESTO_PANEL_KB = 12


def _estaticos(entrada: Path) -> set:
    vistos, pila = set(), [entrada]
    while pila:
        f = pila.pop()
        if f in vistos:
            continue
        vistos.add(f)
        texto = f.read_text(encoding="utf-8")
        for m in re.finditer(r"^import\s+(?!type\b)[^;]*?from\s+'(\.[^']+)'|^import\s+'(\.[^']+)'", texto, re.M):
            spec = m.group(1) or m.group(2)
            if spec.endswith(".css"):
                continue
            base = (f.parent / spec).resolve()
            for c in (base, base.with_name(base.name + ".ts"), base.with_name(base.name + ".tsx"), base / "index.ts"):
                if c.is_file():
                    pila.append(c)
                    break
    return vistos


def test_textos_de_pantallas_fuera_del_arranque_del_jugador():
    nombres = {p.name for p in _estaticos(SRC / "main.tsx")}
    assert "textosDePantallas.ts" not in nombres
    assert "PlayerApp.tsx" not in nombres  # la partida sigue llegando con import() (ver App.tsx)


def test_los_textos_copiados_son_los_de_textos_de_pantallas():
    lazy = (SRC / "shared" / "lazySeguro.tsx").read_text(encoding="utf-8")
    textos = (SRC / "player" / "components" / "textosDePantallas.ts").read_text(encoding="utf-8")
    for clave in ("piezaPerdidaTitulo", "piezaPerdidaCuerpo"):
        originales = re.findall(clave + r": '([^']+)'", textos)
        copiados = re.findall(clave + r": '([^']+)'", lazy)
        assert len(originales) == 2 and sorted(originales) == sorted(copiados), clave


def test_el_panel_ofrece_las_acciones_criticas_antes_de_su_codigo():
    html = (RAIZ / "frontend" / "admin.html").read_text(encoding="utf-8")
    urgente = next(s for s in re.findall(r"<script>(.*?)</script>", html, re.S) if "saga-urgente" in s)
    assert "/api/admin/accion-de-mision" in urgente and "op_id" in urgente
    assert "Abrir la entrada a todos (quitar la clave)" in urgente and "Dar la salida ahora" in urgente
    # Sólo con la sesión ya abierta (el login adelantado contestó bien) y si el panel aún no se montó.
    assert "r.ok&&document.getElementById('saga-entrada-previa')" in urgente
    assert "window.confirm" in urgente


def _gz(ruta: Path) -> int:
    return len(gzip.compress(ruta.read_bytes(), 9))


def _arranque(pagina: str) -> int:
    html = (DIST / pagina).read_text(encoding="utf-8")
    ficheros = set(re.findall(r'(?:src|href)="/(assets/[^"]+\.(?:js|css))"', html))
    return len(gzip.compress(html.encode(), 9)) + sum(_gz(DIST / f) for f in ficheros)


@pytest.mark.skipif(not (DIST / "index.html").exists(), reason="sin frontend/dist compilado")
def test_presupuesto_de_arranque_del_jugador():
    kb = _arranque("index.html") / 1024
    assert kb <= PRESUPUESTO_JUGADOR_KB, f"el arranque del jugador pesa {kb:.0f} KB comprimidos"


@pytest.mark.skipif(not (DIST / "admin.html").exists(), reason="sin frontend/dist compilado")
def test_presupuesto_del_panel_hasta_poder_pulsar():
    kb = len(gzip.compress((DIST / "admin.html").read_bytes(), 9)) / 1024
    assert kb <= PRESUPUESTO_PANEL_KB, f"la página del panel pesa {kb:.0f} KB comprimidos"
