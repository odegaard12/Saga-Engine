# -*- coding: utf-8 -*-
"""28/12: el panel abre sin cobertura con lo último que se vio, y eso caduca con la sesión y se borra al salir.

El trabajador (`public/sw-panel.js`) y la copia (`admin/lib/sinConexion.ts`) se ejecutan en tests/js/panel_sin_conexion.cjs.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from test_ahorro_de_datos import _cliente

RAIZ = Path(__file__).resolve().parents[1]
FRONT = RAIZ / "frontend"
NODE = shutil.which("node")


@pytest.fixture(scope="module")
def salida():
    if not NODE or not (FRONT / "node_modules" / "typescript").exists():
        pytest.skip("sin node")
    r = subprocess.run([NODE, str(RAIZ / "tests" / "js" / "panel_sin_conexion.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_el_trabajador_no_toca_la_api_ni_la_pagina_del_jugador(salida):
    assert salida["sw"]["ajeno"] == ["no pasa por aquí"] * 3


def test_sin_red_con_el_servidor_caido_o_colgado_abre_lo_guardado(salida):
    s = salida["sw"]
    assert s["sinGuardarNada"] == "falla"
    assert s["guardado"] == ["/admin", "/assets/a.js", "/assets/a2.js", "/panel-version"]
    assert s["cabeceras"] is False, "la página guardada no puede mandar borrar la caché"
    for modo in ("sin", "caido", "colgada"):
        pagina, codigo = s[modo]
        assert "/assets/a.js" in pagina and codigo == "200 cuerpo de /assets/a2.js", modo


def test_tras_desplegar_nunca_queda_una_pagina_sin_su_codigo(salida):
    s = salida["sw"]
    assert "/assets/a.js" in s["trasDesplegar"]
    assert s["version_b"] == ["/admin", "/assets/b.js", "/panel-version"]


def test_teselas_guardadas_las_suyas_y_las_del_juego(salida):
    assert salida["sw"]["teselas"] == ["200 del juego", "200 cuerpo de /map-tiles/2/2/2.png", "falla"]


def test_la_copia_caduca_con_la_sesion_y_se_borra_al_salir(salida):
    c = salida["copia"]
    assert c["sinSesion"] is False and c["conSesion"] is True
    assert c["leida"] == [1, 5000, "x"]
    assert c["caducada"] is None and c["trasCaducar"] == [], "lo caducado se borra, no se queda en el móvil"
    assert c["alSalir"] == [[], None]


def test_las_caches_del_panel_no_las_borra_el_juego():
    # pwaShell.ts borra las `saga-*` que no conoce.
    for f in ("public/sw-panel.js", "src/admin/lib/sinConexion.ts"):
        propias = re.findall(r"= '(panel-[a-z]+-v\d+)'", (FRONT / f).read_text(encoding="utf-8"))
        assert propias, f


def test_se_borra_al_salir_al_caducar_y_con_un_401():
    app = (FRONT / "src" / "admin" / "AdminApp.tsx").read_text(encoding="utf-8")
    for funcion in ("function handleSessionExpired(", "async function handleLogout("):
        cuerpo = app[app.index(funcion):]
        assert "void borrarCopia()" in cuerpo[:cuerpo.index("\n  }\n")], funcion
    assert re.search(r"isSessionExpired\(err\.status, err\.detail\)\) \{[^}]*void borrarCopia\(\)", app)


def test_el_servidor_lo_sirve_solo_para_el_panel(monkeypatch, tmp_path):
    cliente = _cliente(monkeypatch, tmp_path)
    r = cliente.get("/sw-panel.js")
    assert r.status_code == 200 and r.headers["service-worker-allowed"] == "/admin"
    assert "javascript" in r.headers["content-type"] and r.headers["cache-control"] == "private, no-cache"
    assert cliente.get("/sw-panel.js", headers={"If-None-Match": r.headers["etag"]}).status_code == 304
    assert cliente.get("/sw.js").headers["service-worker-allowed"] == "/"
