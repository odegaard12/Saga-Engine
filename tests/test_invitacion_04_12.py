# -*- coding: utf-8 -*-
"""04/12: enlaces de invitación del panel (`https://…/#clave=…`).

- La clave va codificada (`encodeURIComponent`) y detrás de `#`: no viaja al servidor ni a sus registros.
- Lo lee bien la pantalla de la clave del jugador: se comprueba con SU función (`codigoDeEnlace`), no con una copia.
- El servidor sólo guarda el hash: da al panel una huella que cambia con la clave, y el panel avisa si el enlace que
  recuerda ya no vale.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main

RAIZ = Path(__file__).resolve().parents[1]
FRONT = RAIZ / "frontend"
NODE = shutil.which("node")


@pytest.fixture(scope="module")
def js():
    if not NODE or not (FRONT / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([NODE, str(RAIZ / "tests" / "js" / "invitacion_04_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_la_clave_va_detras_de_la_almohadilla_y_codificada(js):
    for caso in js["casos"]:
        enlace, clave = caso["enlace"], caso["clave"].strip()
        assert enlace.startswith("https://saga.example.org/#clave="), enlace
        assert "?" not in enlace.split("#")[0], "nada de la clave en la parte que llega al servidor"
        cola = enlace.split("#", 1)[1]
        assert " " not in cola and "&" not in cola[len("clave="):] and "#" not in cola and "+" not in cola
    raro = next(c for c in js["casos"] if c["clave"] == "a&b=c#d+e%f")
    assert raro["enlace"].endswith("#clave=a%26b%3Dc%23d%2Be%25f")


def test_la_pantalla_del_jugador_lee_la_misma_clave(js):
    for caso in js["casos"]:
        if caso["clave"] in ('"ENTRECOMILLAS"',):
            continue
        # La pantalla junta espacios repetidos y quita los de los bordes; con el resto, la clave llega idéntica.
        assert caso["leida"] == caso["clave"].strip(), caso
        assert caso["viaja"] is True, caso
        assert caso["limpia"] == "/", "tras leerla, la dirección queda sin la clave"


def test_una_clave_que_la_pantalla_cambiaria_se_avisa(js):
    comillas = next(c for c in js["casos"] if c["clave"] == '"ENTRECOMILLAS"')
    assert comillas["leida"] == "ENTRECOMILLAS" and comillas["viaja"] is False


def test_sin_clave_el_enlace_es_la_entrada_y_el_mensaje_dice_que_hacer(js):
    assert js["sinClave"] == "https://saga.example.org/"
    t = js["texto"]
    assert "https://saga.example.org/#clave=KX3TQ7DMAA" in t and "Clave, por si la pide: KX3TQ7DMAA" in t
    assert "navegador del móvil" in t and "app" in t and "días antes" in t and "Ruta de febrero" in t
    assert len(t) < 400, "breve: cabe en un mensaje"


def test_el_panel_sabe_si_la_clave_cambio(js):
    e = js["estados"]
    assert e["sinClave"] == "sin-clave" and e["desconocida"] == "desconocida" and e["olvidada"] == "desconocida"
    assert e["vale"] == {"estado": "vale", "clave": "KX3TQ7DMAA", "comprobada": True}
    assert e["cambiada"] == {"estado": "cambiada", "clave": "KX3TQ7DMAA"}
    assert js["puerta"] == {"activa": True, "huella": "h9", "nombre": "X"}


def test_la_huella_cambia_con_la_clave_y_no_la_delata(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "MISSION_AUTH_DB", str(tmp_path / "mission_auth.json"))
    assert main.huella_de_clave_de_mision() == ""
    main.set_mission_password("KX3TQ7DMAA")
    h1 = main.huella_de_clave_de_mision()
    assert re.fullmatch(r"[0-9a-f]{12}", h1) and "KX3TQ7DMAA" not in h1
    assert main.huella_de_clave_de_mision() == h1, "estable mientras no cambie"
    main.set_mission_password("OTRACLAVE7")
    assert main.huella_de_clave_de_mision() not in ("", h1)
    main.set_mission_password("KX3TQ7DMAA")
    assert main.huella_de_clave_de_mision() != h1, "otra sal: la misma clave puesta otra vez también invalida el enlace guardado"
    main.set_mission_password("")
    assert main.huella_de_clave_de_mision() == ""


def test_la_huella_solo_sale_por_el_panel(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "MISSION_AUTH_DB", str(tmp_path / "mission_auth.json"))
    monkeypatch.setattr(main, "MISSION_UNLOCK_ATTEMPTS", {})
    main.set_mission_password("KX3TQ7DMAA")
    cliente = TestClient(main.app)
    cliente.post("/api/mission/unlock", json={"password": "KX3TQ7DMAA"})
    assert "mission_pass_huella" not in cliente.get("/api/config").text
    admin = (RAIZ / "backend" / "app" / "routers" / "admin.py").read_text(encoding="utf-8")
    assert admin.count('"mission_pass_huella": main.huella_de_clave_de_mision()') == 2  # vista general y respuesta al guardar


def test_el_bloque_esta_en_ajustes_y_en_listos_y_usa_las_funciones_del_jugador():
    src = FRONT / "src"
    inv = (src / "admin" / "lib" / "invitacion.ts").read_text(encoding="utf-8")
    assert "import { codigoDeEnlace } from '../../shared/pegarCodigo'" in inv and "new URLSearchParams" not in inv
    assert "#clave=${encodeURIComponent(limpia)}" in inv
    assert "<InvitarJugadores" in (src / "admin" / "components" / "SettingsPanel.tsx").read_text(encoding="utf-8")
    assert "<InvitarJugadores />" in (src / "admin" / "components" / "ListosParaSalirPanel.tsx").read_text(encoding="utf-8")
    comp = (src / "admin" / "components" / "InvitarJugadores.tsx").read_text(encoding="utf-8")
    assert "navigator.share" in comp and "clipboard" in comp and "SagaQrCode" in comp
    assert "fetch(" not in comp and "fetch(" not in inv, "se genera en el móvil, sin pedir nada al servidor"
    app = (src / "admin" / "AdminApp.tsx").read_text(encoding="utf-8")
    assert "recordarClave(payload.mission_pass, refreshed.config.mission_pass_huella, true)" in app
