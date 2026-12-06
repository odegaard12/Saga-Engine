# -*- coding: utf-8 -*-
"""06/12/2026 (datos por acción, ver docs/DATOS-POR-ACCION.md): lo que el jugador puede pulsar en bucle es barato.

- `unaALaVez`: una sola petición a la vez y sin repetir mientras es fresca (también el fallo).
- Reacciones (mensajes y gestos): como mucho una cada 1,5 s, como el servidor.
- Tienda: abrirla y cerrarla en bucle no pregunta cada vez los desbloqueos (tras comprar, sí).
- Visor de fotos: miniatura mientras la foto pasa; la grande sólo si se queda.
- Clasificación de equipos y «Volver a bajar el mapa»: comprobados sobre el código (llevan React).
Lógica en Node (tests/js/datos_por_accion_06_12.cjs). Sin Node o sin frontend/node_modules, se salta.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "datos_por_accion_06_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=180, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_una_a_la_vez_comparte_no_repite_y_recuerda_el_fallo(d):
    u = d["unaALaVez"]
    assert u["iguales"] == 1, "diez a la vez comparten una sola petición"
    assert u["tras"] == 1, "fresca: no se repite"
    assert u["caducada"] == 2, "caducada: se vuelve a pedir"
    assert u["olvidada"] == 3
    assert u["fallos"] == 1 and u["resultados"] == ["fallo"] * 4, "sin red, pulsar en bucle no repite el intento"


def test_las_reacciones_no_salen_en_rafaga(d):
    r = d["reacciones"]
    assert r["primeras"] == 1 and r["estados"].count("omitida") == 7
    assert r["total"] == 2, "pasado el intervalo, la siguiente sale"


def test_abrir_la_tienda_en_bucle_pregunta_una_vez(d):
    assert d["desbloqueos"] == {"seguidas": 1, "conForzar": 2}


def test_el_visor_pide_la_foto_grande_solo_si_se_queda(d):
    v = d["visor"]
    assert v["pasa"].endswith("/thumb") and v["seQueda"].endswith("/image")
    assert v["sinMiniatura"] == "/g" and v["pendiente"].startswith("data:")
    assert 300 <= v["espera"] <= 1500


def test_la_clasificacion_de_equipos_y_el_mapa_no_repiten_descargas():
    equipos = (SRC / "player" / "components" / "ClasificacionDeEquipos.tsx").read_text(encoding="utf-8")
    assert "unaALaVez(" in equipos and "`clasif-equipos:${user}`" in equipos
    app = (SRC / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    cuerpo = app[app.index("async function handleRedownloadMap"):]
    cuerpo = cuerpo[: cuerpo.index("\n  }\n")]
    assert "forzarGrafo: true" not in cuerpo, "«Volver a bajar el mapa» no tira 7-21 MB de caminos en cada pulsación"
