# -*- coding: utf-8 -*-
"""Servidor de verdad con datos temporales y un jugador SIM_00 ya registrado, para probar la entrada con Playwright.

Uso: python servidor.py PUERTO CARPETA_DATOS FICHERO_TOKEN   (sirve frontend/dist de este repo)."""
import json
import os
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[4]
puerto, datos, salida = int(sys.argv[1]), sys.argv[2], sys.argv[3]
os.makedirs(datos, exist_ok=True)
os.environ["SAGA_DATA_DIR"] = datos
os.chdir(RAIZ)
sys.path.insert(0, str(RAIZ))

import uvicorn  # noqa: E402

import main  # noqa: E402
from backend.app.runtime.simulacion_glue import mint_simulation_player_tokens, registrar_jugadores_de_simulacion  # noqa: E402

nombres = registrar_jugadores_de_simulacion(1)
Path(salida).write_text(json.dumps({"nombres": nombres, "tokens": mint_simulation_player_tokens(nombres)}), encoding="utf-8")
uvicorn.run(main.app, host="127.0.0.1", port=puerto, log_level="warning")
