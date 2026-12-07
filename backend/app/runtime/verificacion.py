"""«Verificar ganador» (08/12): el organizador marca que ha revisado a quien va a recibir el premio.

Por jugador se guarda el ESTADO actual (verificado o no, nota, hora) y un historial corto (marcar y deshacer), así que
deshacer no borra el rastro. Cada marca va además a la auditoría del panel (`_auditar`). Idempotente por `op_id`: la cola
del panel puede reenviar la misma marca sin duplicarla. Sin datos personales: sólo ids de jugador y la nota que escribe
el organizador (máx. 200 caracteres).
"""
from __future__ import annotations

import os
import threading
import time
from typing import Any

DOCUMENTO = "verificacion"
MAX_NOTA = 200
MAX_HISTORIAL = 10
_CANDADO = threading.Lock()


def _ruta(main) -> str:
    return os.path.join(main.DATA_DIR, "verificacion.json")


def _leer(main) -> dict[str, Any]:
    doc = main.load_document(_ruta(main), DOCUMENTO, {})
    return doc if isinstance(doc, dict) else {}


def estado(main) -> dict[str, Any]:
    """`{profile_id: {verificado, nota, en, historial}}`; sólo quien alguna vez se marcó."""
    return {pid: v for pid, v in _leer(main).items() if isinstance(v, dict)}


def marcar(main, profile_id: str, verificado: bool, nota: str, op_id: str) -> dict[str, Any]:
    nota = (nota or "").strip()[:MAX_NOTA]
    with _CANDADO:
        doc = _leer(main)
        previo = doc.get(profile_id) if isinstance(doc.get(profile_id), dict) else {}
        if op_id and previo.get("op") == op_id:
            return {**previo, "repetida": True}
        ahora = int(time.time() * 1000)
        historial = [h for h in (previo.get("historial") or []) if isinstance(h, dict)]
        historial.append({"verificado": bool(verificado), "nota": nota, "en": ahora})
        nuevo = {
            "verificado": bool(verificado),
            "nota": nota,
            "en": ahora,
            "op": op_id,
            "historial": historial[-MAX_HISTORIAL:],
        }
        doc[profile_id] = nuevo
        main.save_document(_ruta(main), DOCUMENTO, doc)
    return {**nuevo, "repetida": False}
