# -*- coding: utf-8 -*-
"""Lo que encontró el ensayo general (sim/ensayo): cada fallo, su prueba rápida.

El ensayo de verdad (navegadores, servidor que se reinicia, conmutación por fallo) es opcional y lento:
`python sim/ensayo/run.py --jugadores 15 --semilla 1 --duracion 30m`. Esto es lo que queda de él en la batería rápida.
"""
import sys
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "sim" / "ensayo"))

from backend.app.runtime import plan_teselas, teselas  # noqa: E402


@pytest.mark.parametrize("lat,lon", [(40.5012, -3.4987), (40.99, -3.5), (66.4, 10.0), (0.2, 20.0), (-33.9, 151.2)])
def test_todas_las_teselas_del_plan_del_movil_caen_en_la_zona(lat, lon):
    """Ruta junto al borde de una tesela de zoom bajo: el móvil pedía 8 que el servidor daba vacías y la carga del mapa
    nunca terminaba («Faltan trozos del mapa (8)» con la red perfecta)."""
    nodos = [{"lat": lat, "lon": lon}, {"lat": lat + 0.01, "lon": lon + 0.008}]
    caja = teselas.caja_de_los_puntos(nodos, {})
    fuera = [t for t in plan_teselas.plan_de_satelite(nodos) if not teselas.tesela_permitida(*t, caja)]
    assert not fuera, fuera[:8]


def test_la_ruta_del_ensayo_es_determinista():
    import mision

    assert mision.ruta(1) == mision.ruta(1)
    assert mision.ruta(1) != mision.ruta(2)
    assert all(e["answer"] for e in mision.ruta(1))


def test_las_teselas_no_ocupan_los_hilos_del_avance():
    """Con varios móviles bajando el mapa, las lecturas de teselas llenaban el cupo de hilos compartido y el latido y el
    avance esperaban detrás (30 ms → 1,3 s de mediana en el ensayo; el móvil da el avance por perdido a los 8 s)."""
    import asyncio
    import re as _re
    import threading
    import time

    from backend.app.routers import public

    fuente = (RAIZ / "backend" / "app" / "routers" / "public.py").read_text(encoding="utf-8")
    for funcion in ("leer_de_cache", "guardar_en_cache", "leer_relieve_propio", "relieve_a_webp"):
        assert not _re.search(r"run_in_threadpool\(\s*_teselas\." + funcion, fuente), funcion

    vivos, pico, cerrojo = [0], [0], threading.Lock()

    def trabajo():
        with cerrojo:
            vivos[0] += 1
            pico[0] = max(pico[0], vivos[0])
        time.sleep(0.05)
        with cerrojo:
            vivos[0] -= 1

    async def todo():
        public._HILOS_DE_TESELAS = None
        await asyncio.gather(*(public._en_hilo_de_teselas(trabajo) for _ in range(20)))

    asyncio.run(todo())
    public._HILOS_DE_TESELAS = None
    assert 1 <= pico[0] <= 4


def test_la_pegatina_entrega_el_objeto_del_nodo_y_no_el_texto_leido():
    """Los ocho jugadores del ensayo se quedaron en el nodo-puerta: la «Llave» entraba en la mochila con el id sacado
    del código impreso (o no entraba, con el código de respaldo) y la puerta pedía `llave`."""
    import json
    import shutil
    import subprocess

    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin frontend/node_modules")
    proceso = subprocess.run([node, str(RAIZ / "tests" / "js" / "pegatina_con_objeto_25_11.cjs")], capture_output=True,
                             text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert proceso.returncode == 0, proceso.stderr[-2000:]
    d = json.loads(proceso.stdout)
    assert d["llave"]["itemId"] == "llave" and d["llave"]["grantId"] == "qr-nodo:9002"
    assert d["pista"]["itemId"] == "pista"
    assert d["puerta"] is None and d["sin_objeto"] is None and d["minijuego"] is None
    assert d["de_mapa"] is None, "un coleccionable de mapa ya da su objeto al recogerlo: no dos veces"

    envio = (RAIZ / "frontend/src/player/avance/enviarCodigo.ts").read_text(encoding="utf-8")
    entrega = envio[envio.index("function entregarPremio"):]
    assert "objetoDePegatina(stage)" in entrega[:600], "el avance (cámara, respaldo o sin red) entrega el objeto del nodo"
    escaner = (RAIZ / "frontend/src/player/components/QuickProofPanel.tsx").read_text(encoding="utf-8")
    assert "completesNode && pegatinaConObjetoRef.current" in escaner, "el escáner no mete el texto leído como objeto"


def test_un_movil_que_se_corta_a_mitad_de_subir_no_deja_traza_de_error():
    """En el ensayo, 16 «Exception in ASGI application» por móviles que perdían la red a mitad de subir un cuerpo."""
    import asyncio

    from fastapi import HTTPException
    from starlette.requests import Request

    from backend.app.runtime import entradas

    async def recibir():
        return {"type": "http.disconnect"}

    peticion = Request({"type": "http", "method": "POST", "headers": [], "path": "/api/heartbeat"}, recibir)
    with pytest.raises(HTTPException) as fallo:
        asyncio.run(entradas.leer_cuerpo_acotado(peticion, 1024))
    assert fallo.value.status_code == 400
