# -*- coding: utf-8 -*-
"""27/11 · Un tiempo 0 es «no se sabe» (clasificacion.ts, tiempoConocido), pero la hoja lo pintaba «0m 00s» en la fila
de quien ya llevaba nodos (y en tu tarjeta). Ahora sale «—», como quien no ha empezado.
"""
from pathlib import Path

HOJA = Path(__file__).resolve().parents[1] / "frontend" / "src" / "player" / "components" / "RankingSheet.tsx"


def test_el_tiempo_desconocido_sale_como_raya():
    h = HOJA.read_text(encoding="utf-8")
    assert "<Tiempo ms={p.ms} quieto={quieto || !tiempoConocido(p.ms)} />" in h
    assert "sinEmpezar(yo) || !tiempoConocido(yo.total_time_ms) ? '—'" in h
    assert "quieto ? '—' : formatearTiempo(ms)" in h
