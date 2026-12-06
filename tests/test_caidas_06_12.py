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


def test_todo_subido_sale_una_vez_tras_la_caida_y_no_tras_un_nodo_con_red():
    d = _node("caidas_06_12.cjs")
    # sin nada, sin red, esperando 2, sincronizando 2, sincronizando 1, vacía (¡ahora!), vacía, sincronizando con red, vacía
    assert d["todoSubido"] == [False, False, False, False, False, True, False, False, False]
    assert d["textoSubido"] == ["Todo subido · ya cuenta", "Todo subido · xa conta"]
    chip = (SRC / "player" / "components" / "ChipDeCobertura.tsx").read_text(encoding="utf-8")
    assert "trasLaCaida(habiaEsperandoRef.current, nuevo)" in chip and "vibrate" not in chip


def test_la_pantalla_final_no_culpa_a_la_cobertura_si_falta_el_servidor():
    d = _node("caidas_06_12.cjs")
    es, gl = d["final"]
    assert es[0] == "Sin servidor · datos de las 12:05" and es[1] == "Sin cobertura · datos de las 12:05"
    assert gl[0] == "Sen servidor · datos das 12:05" and gl[1] == "Sen cobertura · datos das 12:05"
    for textos in (es, gl):
        assert all("cobertura" not in t for t in textos[2:]), textos
    fin = (SRC / "player" / "components" / "MissionCompleteScreen.tsx").read_text(encoding="utf-8")
    assert "sinInterfaz() ? tx.sinCobertura(horaDatos) : tx.sinServidor(horaDatos)" in fin


def test_el_panel_dice_quien_tiene_avances_por_subir():
    d = _node("caidas_06_12.cjs")
    cero, uno, tres, vacio, dos = d["porSubir"]
    assert (cero, uno, tres, vacio) == ("", "1 avance por subir", "3 avances por subir", "")
    assert dos.startswith("Con avances sin subir en el móvil: Ana (2), Luis (1).") and "no terminados" in dos
    campo = (SRC / "admin" / "components" / "campo" / "PanelDeCampo.tsx").read_text(encoding="utf-8")
    assert "textoPorSubir(j.vivo?.por_subir)" in campo
    equipos = (SRC / "admin" / "components" / "EquiposPanel.tsx").read_text(encoding="utf-8")
    assert "avisoPorSubirAlCerrar(cierre?.por_subir)" in equipos and 'data-panel="por-subir"' in equipos
    latido = (SRC / "player" / "hooks" / "useLatidoYCola.ts").read_text(encoding="utf-8")
    assert "por_subir: avancesYaContados(user)" in latido


def test_el_chip_distingue_sin_cobertura_de_sin_servidor():
    chip = (SRC / "player" / "components" / "ChipDeCobertura.tsx").read_text(encoding="utf-8")
    assert "navigator.onLine === false" in chip and "tx.sinServidor" in chip


def test_el_relevo_de_equipo_ve_el_servidor_caido():
    relevo = (SRC / "player" / "minigames" / "families" / "teamRelay" / "RuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "sinRedAhora(VENTANA_SIN_RED_LARGA_MS)" in relevo and "cadaMientrasVisible(cambiar, 5000)" in relevo
