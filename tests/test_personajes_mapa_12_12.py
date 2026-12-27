# -*- coding: utf-8 -*-
"""12/12/2026 (revisión de los personajes del mapa: carga, coste por fotograma y animación).

1. asientoDeSimbolos.ts mide el punto medio de cada FUENTE una vez por llamada (se llama en cada fotograma de zoom, giro e
   inclinación): con 13 capas de 2 fuentes y 30 puntos pasó de 390 `project` y 14 consultas de relieve a 60 y 3.
2. Los modelos de personaje se piden por cercanía al centro (tú primero): el compañero a quien miras ya no espera detrás de los
   de los bordes en una cola que carga de uno en uno (posición 8 -> 1 con diez personajes distintos).
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


def node(nombre: str) -> dict:
    n = shutil.which("node")
    if not n or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([n, str(RAIZ / "tests" / "js" / nombre)], capture_output=True, text=True, encoding="utf-8", timeout=240, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_asiento_mide_una_vez_por_fuente():
    d = node("asiento_una_vez_por_fuente_12_12.cjs")
    assert d["puestas"] == d["capas"], d
    assert d["project"] == 2 * d["puntos"], d  # dos fuentes, no trece capas
    assert d["cotas"] <= 3, d  # el centro y una por fuente
    assert d["mismos"], d  # las capas de una fuente llevan la misma corrección
    assert d["quieta"] == 0 and d["movida"] == d["reposo"] == d["project"], d  # 27/12: una cuenta por fotograma, no una por evento
    # 25/12: girar no copia el estilo en cada fotograma; repetir no repinta; un estilo rehecho se vuelve a corregir.
    assert d["girando"] == 1 and d["repetidas"] == 0 and d["rehecho"] == {"estilos": 1, "puestas": d["capas"]}, d


def test_los_modelos_se_piden_por_cercania():
    d = node("orden_de_carga_12_12.cjs")
    assert d["orden"][0] == "Ch37", d  # tú, primero
    assert d["posCercano"]["despues"] == 1 and d["posCercano"]["antes"] > 4, d
    assert d["orden"] == sorted(d["orden"], key=lambda m: -1 if m == "Ch37" else {"Ch28": 20, "Ch31": 150, "Ch23": 180, "Ch21": 220, "Ch22": 260, "Ch02": 300, "Ch08": 340, "Ch01": 380, "Ch26": 400}[m])
    # El mismo personaje dos veces cuenta una sola vez, con su jugador más cercano; sin distancia, el último.
    assert d["repetido"] == ["Ch01", "Ch02", "Ch08", "Ch21"], d
    assert d["vacio"] == []


def test_la_capa_pide_los_modelos_con_ese_orden():
    c = (SRC / "avatares3d" / "mixamo" / "capaAvatares.ts").read_text(encoding="utf-8-sig")
    assert "for (const mx of ordenDeCarga(porCargar) as Aspecto['mx'][]) disponible(mx)" in c
    assert "disponible: cota && disponible(" not in c
