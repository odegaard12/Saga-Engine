# -*- coding: utf-8 -*-
"""27/11 · Repaso de la tienda.

* Comprar una pieza la dejaba como «nueva»: al cerrar la tienda, el mapa anunciaba «¡Desbloqueado!» la pieza que
  acababas de pagar. Ahora la compra la da por vista (también en el servidor).
* Lo que regala el organizador con la tienda abierta aparece sin cerrarla (se pregunta cada 30 s y al volver a la app).
* El aviso de una compra no se arrastra a las otras pestañas.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
FRONT = RAIZ / "frontend"
PLAYER = FRONT / "src" / "player"


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node or not (FRONT / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "tienda_27_11.cjs")],
                       capture_output=True, text=True, timeout=120, encoding="utf-8")
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


def test_lo_comprado_no_se_anuncia_como_nuevo(js):
    c = js["compra"]
    assert c["ok"] is True
    assert c["nuevos"] == ["item:casco"], "el regalo sigue siendo nuevo; lo comprado no"
    assert c["evento"] == [["item:casco"]]
    assert ["/api/desbloqueos/visto", {"user": "ENS01", "claves": ["hair:7"]}] in c["peticiones"]


def test_si_no_se_compra_no_se_toca_nada(js):
    s = js["sinEstrellas"]
    assert s["ok"] is False and s["detalle"] == "faltan_estrellas"
    assert s["nuevos"] == ["item:casco"]
    assert not any(u.endswith("/visto") for u in s["peticiones"])


def test_la_tienda_abierta_se_entera_de_los_regalos():
    g = (PLAYER / "avatares" / "GestorDePersonaje.tsx").read_text(encoding="utf-8")
    assert "window.setInterval(mirar, 30_000)" in g and "document.addEventListener('visibilitychange', mirar)" in g
    assert "window.clearInterval(reloj)" in g and "document.removeEventListener('visibilitychange', mirar)" in g


def test_el_aviso_de_compra_es_de_su_pestana():
    t = (PLAYER / "avatares3d" / "mixamo" / "TiendaDeRopa.tsx").read_text(encoding="utf-8")
    assert "useEffect(() => setAvisoCompra(null), [pestana])" in t
