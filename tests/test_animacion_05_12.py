# -*- coding: utf-8 -*-
"""05/12/2026 (revisión de animaciones y resiliencia del jugador).

- Calidad baja: un cuerpo lejano se avanza uno de cada 3 fotogramas de 50 ms (0,15 s acumulados) y el motor lo cortaba
  en 0,1 s: su paso iba a 2/3 del ritmo mientras el GPS lo movía entero (pie patinando hacia delante) y el reposo
  respiraba a cámara lenta. Ahora el tope cubre el peor caso (3 fotogramas de 100 ms).
- La línea callada de «registrando» salía en gallego también en las partidas en castellano.
- Servidor caído (5xx) en la primera carga: el aviso decía «parece que no hay cobertura»; ahora dice que es el servidor.
- ZIP de fotos: cada foto con límite (también si el cuerpo se para) y un solo ZIP a la vez.
Lógica en Node (tests/js/animacion_05_12.cjs).
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "animacion_05_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=180, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_motor_no_pierde_tiempo_con_calidad_baja(d):
    assert d["tope"] >= d["peor"] - 1e-9, d
    for c in d["casos"]:
        assert c["avanza"] == 1, c


def test_el_tope_lo_usa_la_capa():
    c = (SRC / "avatares3d" / "mixamo" / "capaAvatares.ts").read_text(encoding="utf-8-sig")
    assert "av.update(Math.min(DT_MAXIMO_DEL_MOTOR_S, e.acumulado))" in c
    n = (SRC / "components" / "nodosTresD.ts").read_text(encoding="utf-8-sig")
    # Si nodosTresD deja pasar más de 0,1 s por fotograma, el peor caso de la prueba de arriba cambia.
    assert "Math.min(0.1, Math.max(0, t - tAnterior))" in n


def test_registrando_en_el_idioma_de_la_partida():
    app = (SRC / "PlayerApp.tsx").read_text(encoding="utf-8-sig")
    assert "'Rexistrando…'" not in app and "message: N.registrando" in app
    base = (SRC / "playerAppBase.ts").read_text(encoding="utf-8-sig")
    assert re.search(r"registrando: 'Registrando…'", base) and re.search(r"registrando: 'Rexistrando…'", base)


def test_servidor_caido_no_manda_a_buscar_cobertura():
    """Con /api/game devolviendo 500 (sonda de resiliencia) salía «Parece que no hay cobertura»."""
    carga = (SRC / "hooks" / "useCargaDeMision.ts").read_text(encoding="utf-8-sig")
    assert "const servidorCaido = typeof estado === 'number' && estado >= 500" in carga
    assert "...(servidorCaido ? { servidorCaido: true } : {})" in carga
    app = (SRC / "PlayerApp.tsx").read_text(encoding="utf-8-sig")
    assert "TU.carga.servidorCaidoCuerpo" in app
    textos = (SRC / "components" / "textosDePantallas.ts").read_text(encoding="utf-8-sig")
    assert textos.count("servidorCaidoCuerpo:") == 2  # castellano y gallego
    # El error que llega al gancho trae el código HTTP (api.ts lo pega al Error).
    api = (RAIZ / "frontend" / "src" / "shared" / "api.ts").read_text(encoding="utf-8-sig")
    assert "status: res.status," in api


def test_zip_de_fotos_con_limite_y_sin_doble_toque():
    """Una foto colgada (50 kbps, cuerpo parado) dejaba el ZIP sin salir y sin aviso; dos toques bajaban todo dos veces."""
    app = (SRC / "PlayerApp.tsx").read_text(encoding="utf-8-sig")
    cuerpo = app.split("async function handleDownloadFieldProofs()", 1)[1].split("function handlePrimaryAction()", 1)[0]
    assert "if (!fieldProofs.length || zipEnCurso) return" in cuerpo
    assert "await obtenerFotoEntera(url)" in cuerpo  # 7/12: en trozos, cada uno con su límite de espera y de parón
    assert "await fetch(url)" not in cuerpo
    assert "} finally {\n      zipEnCurso = false" in cuerpo
