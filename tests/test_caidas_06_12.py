# -*- coding: utf-8 -*-
"""06/12/2026: en días de partido se bloquean las IPs a las que resuelve el dominio y el servidor queda inalcanzable
horas. Nada contesta: ni TypeError ni 5xx, sólo cortes por tiempo. Lo que el jugador ve y lo que hace la app."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src"


def _node(script):
    node = shutil.which("node")
    if not node:
        pytest.skip("sin node")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / script)], capture_output=True, text=True,
                       encoding="utf-8", timeout=60, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_una_racha_de_cortes_es_sin_servidor_y_un_corte_suelto_no():
    d = _node("caidas_06_12.cjs")
    assert d["unCorte"] is False and d["dosJuntos"] is False
    assert d["racha"] is True and d["rachaVaAlMovil"] is True
    assert d["entreReintentos"] is True, "entre dos reintentos el aviso no debe parpadear"
    assert d["nodoEntreReintentos"] is True, "un nodo entre dos reintentos no espera otro corte de 8 s"
    assert d["trasExito"] is False and d["recuperada"] is True and d["unoTrasExito"] is False
    assert d["textos"]["es"] == "Sin servidor · sigue jugando, se guarda todo"
    assert d["textos"]["gl"].startswith("Sen servidor")


def test_al_volver_la_red_los_avances_del_equipo_salen_en_un_solo_aviso():
    d = _node("caidas_06_12.cjs")
    assert d["resumen"] == ["Ana » 3", "A · B · C · +2"]
    latido = (SRC / "player" / "hooks" / "useLatidoYCola.ts").read_text(encoding="utf-8")
    bloque = latido[latido.index("const cambios: string[] = []"):latido.index("setTeamProfiles(profiles)")]
    assert bloque.count("setUiNotice(") == 1 and bloque.count("vibrate(") == 1
    assert bloque.index("profiles.forEach") < bloque.index("setUiNotice("), "el aviso sale fuera del bucle"


def test_el_chip_distingue_sin_cobertura_de_sin_servidor():
    chip = (SRC / "player" / "components" / "ChipDeCobertura.tsx").read_text(encoding="utf-8")
    assert "navigator.onLine === false" in chip and "tx.sinServidor" in chip


def test_el_relevo_de_equipo_ve_el_servidor_caido():
    relevo = (SRC / "player" / "minigames" / "families" / "teamRelay" / "RuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "sinRedAhora(VENTANA_SIN_RED_LARGA_MS)" in relevo and "cadaMientrasVisible(cambiar, 5000)" in relevo
