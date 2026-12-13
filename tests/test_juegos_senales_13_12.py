# -*- coding: utf-8 -*-
"""13/12/2026: revisión de Laberinto, Mosaico y Cuenta las señales con los bancos `jugar-juegos` y `jugar-senales`.
Leen el código fuente y el arnés, como el resto de la suite."""
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
FAMILIAS = RAIZ / "frontend" / "src" / "player" / "minigames"
ARNES = RAIZ / "sim" / "playwright-bench" / "harness" / "juegos"


def test_cuenta_senales_recibe_el_resultado_de_onwin_y_vuelve_a_servir_si_no_se_acepta():
    host = (FAMILIAS / "core" / "FamilyRuntimeHost.tsx").read_text(encoding="utf-8-sig")
    bloque = host.split("<CuentaSenalesRuntimeScreen")[1].split("/>")[0]
    assert "onWinSinResultado" not in bloque and "onWin(penaltyMs)" in bloque
    s = (FAMILIAS / "families" / "signalHunt" / "CuentaSenalesRuntimeScreen.tsx").read_text(encoding="utf-8-sig")
    assert "aceptado = await onWin(penaltyAccumMs)" in s
    assert "if (aceptado === false) {\n            wonRef.current = false\n            setGanado(false)" in s


def test_arnes_resolutor_del_laberinto_usa_la_config_del_nodo_con_su_semilla():
    main = (ARNES / "main.tsx").read_text(encoding="utf-8-sig")
    bloque = main.split("__resolverLaberinto")[1].split("const n = ")[0]
    assert "minigame.config" in bloque and "random_each_game" in bloque


def test_arnes_mosaico_parte_de_la_rejilla_del_registro():
    registro = json.loads((RAIZ / "shared" / "game_registry.json").read_text(encoding="utf-8-sig"))
    juegos = registro.get("games", registro)
    juegos = juegos if isinstance(juegos, list) else list(juegos.values())
    base = next(g for g in juegos if g.get("id") == "place_mosaic")["default_config"]
    etapas = json.loads((ARNES / "etapas.json").read_text(encoding="utf-8-sig"))["place_mosaic"]["stage"]
    for cfg in (etapas["minigame"]["config"], etapas["config"]):
        assert cfg["grid_size"] == base["grid_size"] == 4
        assert cfg["preview_ms"] == base["preview_ms"]


def test_trampa_de_palabras_no_tira_la_partida_si_el_servidor_no_acepta_el_nodo():
    host = (FAMILIAS / "core" / "FamilyRuntimeHost.tsx").read_text(encoding="utf-8-sig")
    bloque = host.split("<WordTrapRuntimeScreen")[1].split("/>")[0]
    assert "onWinSinResultado" not in bloque and "onWin(penaltyMs)" in bloque
    s = (FAMILIAS / "families" / "wordTrap" / "RuntimeScreen.tsx").read_text(encoding="utf-8-sig")
    assert "if (ok !== false) partidas.delete(claveNodo)" in s
    # el borrado ya no va antes de enviar: con un rechazo, reabrir manda la victoria guardada (`terminado`)
    assert "partidas.delete(claveNodo)\n    registrarEvidencia" not in s
    assert "partidas.delete(claveNodo)\n        const registro" not in s
    assert "void onWin(" not in s


def test_faros_y_dinamo_guardan_la_victoria_y_la_borran_solo_si_el_servidor_acepta():
    host = (FAMILIAS / "core" / "FamilyRuntimeHost.tsx").read_text(encoding="utf-8-sig")
    assert "onWinSinResultado" not in host
    f = (FAMILIAS / "families" / "bearingHunt" / "FarosRuntimeScreen.tsx").read_text(encoding="utf-8-sig")
    assert "useState<Fase>(guardada?.terminado ? 'hecho' : 'reglas')" in f
    assert "terminado: { penaltyMs, botones }" in f
    assert "if (ok !== false) partidasFaros.delete(claveNodo)" in f
    assert "partidasFaros.delete(claveNodo)\n    registrarEvidencia" not in f
    d = (FAMILIAS / "families" / "motionChallenge" / "DinamoRuntimeScreen.tsx").read_text(encoding="utf-8-sig")
    assert "useState<Fase>(guardada ? 'hecho' : 'reglas')" in d
    assert "if (!guardada) partidasDinamo.set(claveNodo, { penaltyMs })" in d
    assert "if (ok !== false) partidasDinamo.delete(claveNodo)" in d
    assert "void onWin(" not in d
