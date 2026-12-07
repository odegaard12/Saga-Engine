# -*- coding: utf-8 -*-
"""Pegatinas con códigos más largos que SAGA+6 (07/12): se aceptan igual en todos los sitios y no cambian el QR.

Nada del comprobador mira el largo (es el hash del texto entero), así que un código de 10 o 12 caracteres al azar
funciona sin tocar el formato de los que ya están impresos. Con red lo comprueba el servidor; sin red, el móvil con
`qr_hashes` (también escrito en minúsculas, con espacios o con guiones por grupos, como en el tríptico). Y la tarjeta
fuerza versión 2 con corrección H (25x25), que admite hasta 20 caracteres alfanuméricos: no cambia ni el tamaño de los
módulos ni la lectura.
"""
import json
import os
import secrets
import shutil
import subprocess
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-codigos-largos-"))

import pytest  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import mision  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
ALFABETO = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
LARGOS = [6, 10, 12, 16]


def _codigo(largo):
    return "SAGA" + "".join(secrets.choice(ALFABETO) for _ in range(largo))


def _nodo(i, codigo):
    return {"id": 700 + i, "title": "Nodo %d" % i, "lat": 40.0, "lon": -3.0, "radius": 30, "type": "checkpoint",
            "qr_payload": codigo, "physical_qr": {"payload": codigo, "kind": "checkpoint"}, "config": {"qr_payload": codigo}}


@pytest.mark.parametrize("largo", LARGOS)
def test_el_servidor_acepta_el_codigo_largo_y_no_lo_enseña(largo):
    codigo = _codigo(largo)
    nodo = _nodo(largo, codigo)
    assert mision.stage_accepts_code(dict(nodo), codigo) is True
    assert mision.stage_accepts_code(dict(nodo), codigo.lower()) is True
    assert mision.stage_accepts_code(dict(nodo), codigo[:-1]) is False
    proyectado = main.project_stage_for_player(dict(nodo), include_runtime=True, player_id="P")
    assert codigo not in json.dumps(proyectado) and len(proyectado["qr_hashes"]) >= 1


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    nodos = {}
    for largo in LARGOS:
        codigo = _codigo(largo)
        nodos[str(largo)] = {"codigo": codigo, "nodo": main.project_stage_for_player(
            _nodo(largo, codigo), include_runtime=True, player_id="P")}
    proceso = subprocess.run(
        [node, str(RAIZ / "tests" / "js" / "codigos_largos_07_12.cjs")],
        capture_output=True, text=True, encoding="utf-8", timeout=240, cwd=str(RAIZ),
        env={**os.environ, "SAGA_CODIGOS": json.dumps(nodos)},
    )
    assert proceso.returncode == 0, proceso.stderr[-3000:]
    datos = json.loads(proceso.stdout)
    assert "__error" not in datos, datos
    return datos


def test_el_generador_por_defecto_sigue_en_6_y_el_largo_se_acota(js):
    g = js["generador"]
    assert g["porDefecto"] == 6
    assert [g[str(n)]["largo"] for n in (6, 8, 10, 12, 16)] == [6, 8, 10, 12, 16]
    # Sin largo útil, o por debajo del mínimo: 6; por encima de 16 (se saldría de la rejilla): 16.
    assert (g["0"]["largo"], g["3"]["largo"], g["40"]["largo"]) == (6, 6, 16)
    assert all(g[str(n)]["formatoOk"] and g[str(n)]["avisos"] == [] for n in (6, 8, 10, 12, 16))


def test_el_codigo_largo_no_cambia_la_rejilla_del_qr(js):
    assert {js["qr"][str(n)] for n in (6, 8, 10, 12, 16)} == {25}


@pytest.mark.parametrize("largo", LARGOS)
def test_el_movil_sin_red_acepta_todas_las_formas_de_teclearlo(js, largo):
    formas = js["movil"][str(largo)]
    codigo = formas[0]["forma"]
    buenas, malas = formas[:4], formas[4:]
    assert all(f["nodoOk"] and f["clasifica"] for f in buenas), (largo, buenas)
    assert [f["forma"] for f in malas] == [codigo[:-1], codigo + "X"]
    assert not any(f["nodoOk"] or f["clasifica"] for f in malas), (largo, malas)
