# -*- coding: utf-8 -*-
"""07/12: la entrada en el iPhone (6.12.32): la barra 98 -> 95 al pulsar «Seguir jugando», «Entrar ya» que se quedaba en 95
con «Casi listo…», y el panel de campo con 31 % cuando el móvil decía 95 %. Módulos TS tal cual (tests/js/entrada_07_12.cjs)."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src"


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "entrada_07_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_la_barra_nunca_retrocede_en_toda_la_entrada(r):
    for serie in (r["recorrido"], r["recorridoEntrarYa"]):
        assert serie == sorted(serie)
    assert r["recorrido"][-1] == 100
    # «Entrar ya» con cosas sin bajar nunca marca 100 aquí (el mapa pintado no significa «todo bajado»).
    assert r["recorridoEntrarYa"][-1] < 100


def test_la_entrada_tiene_una_sola_cuenta(r):
    # 11/12: la «bienvenida» con su propia barra desapareció: la carga es la única que cuenta (y no publica cifra a nadie).
    assert r["generalCasi"] == 98 and r["casi"] == 88  # 15/12: lo bajado llega a 90 (antes 97)
    app = (SRC / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    assert "porcentajeDeLaBarra(state.carga, { entrada: true, mapaHecho: false })" not in app
    assert "publicarBienvenida({ pct" not in app
    carga = (SRC / "player" / "components" / "PantallaDeCarga.tsx").read_text(encoding="utf-8")
    assert "datosDeBienvenida().pct" not in carga and "publicarBienvenida" not in carga


def test_preparando_el_mapa_la_barra_avanza_y_llega_a_99_sin_100(r):
    assert r["avance"] == sorted(r["avance"]) and r["avance"][0] == r["baseEntrarYa"]
    assert r["avance"][-1] == 99
    assert r["avanceDesdeAlto"] == [97, 99, 99]
    assert [round(ms) for ms in r["tramos"]] == [6400, 11000, 16000, 16000], "lo de la última vez y un poco más, con tope"


def test_entrar_ya_dice_preparando_el_mapa_en_vez_de_casi_listo(r):
    assert r["mapaEnCurso"] == {"entrarYa": True, "sinVelo": False, "mapaPintado": False, "fallo": False}
    carga = (SRC / "player" / "components" / "PantallaDeCarga.tsx").read_text(encoding="utf-8")
    assert "faseMapa: 'Preparando el mapa…'" in carga
    app = (SRC / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    assert "setEntrandoYa(true)" in app and "entrando={entrandoYa}" in app


def test_casos_de_la_maquina_de_estados(r):
    assert r["frio"] is None  # comprobando: barra sin cifra, no un 0 mentiroso
    # 10/12: todo al día = nada que bajar: la barra empieza en 0 y la sube el mapa (antes saltaba a 97 sin haber bajado nada).
    assert r["alDia"] == 0
    assert r["todoSinMapa"] == 90 and r["todoConMapa"] == 100  # 15/12: 90, el resto es montar el mapa
    assert r["fallo"] < 97  # un fallo no llena la barra


def test_el_panel_usa_la_misma_cuenta_que_el_movil(r):
    assert r["panelMismaCuenta"] == 48 and r["panelFila"] == 48  # 31 % de mapa pesa 15/20, no es el mínimo (31)
    assert r["panelSinApp"] == 100 and r["panelCompleto"] == 100
    cuerpo = (SRC / "admin" / "lib" / "listos.ts").read_text(encoding="utf-8")
    assert "porcentajeDePartes" in cuerpo and "minimo(" not in cuerpo


def test_el_salto_85_95_se_ve_subir(r):
    # 100 ms solo dan 1,2 puntos; con tiempo llega a 95 y nunca lo pasa; nunca baja la cifra; sin cifra previa, la real.
    assert r["suave"] == [pytest.approx(86.2), 95, 90, 40]
    carga = (SRC / "player" / "components" / "PantallaDeCarga.tsx").read_text(encoding="utf-8")
    # 15/12: por `pasoConAvance`, que es `pasoSuave` y además sigue entre tandas y alcanza deprisa lo ya hecho.
    assert "pasoConAvance(s, pctBruto, ms, bajando, cerrando ? VELOCIDAD_AL_CERRAR : undefined)" in carga
    assert "return Math.max(mostrada, pasoSuave(mostrada, real, ms, velocidad))" in (SRC / "player" / "offline" / "motorDeCarga.ts").read_text(encoding="utf-8")


def test_el_velo_espera_al_primer_fix_con_tope():
    # El mapa se crea en el nodo y se desliza hasta ti con el primer fix: el velo no se retira antes (tope 8 s; 1,2 s si ya hay fix).
    app = (SRC / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    # 08/12: la regla vive en hooks/permisosDeEntrada.ts (y el velo ya no espera a los permisos).
    reglas = (SRC / "player" / "hooks" / "permisosDeEntrada.ts").read_text(encoding="utf-8")
    assert "return !e.ready || (e.mapaListo && e.gpsAlDia)" in reglas
    assert "export const TOPE_ESPERA_GPS_MS = 8000" in reglas and "export const ESPERA_ENCUADRE_MS = 1200" in reglas
    assert "gpsAlDiaTrasMs(ms, gpsBuscandoRef.current, gpsPermisoRef.current, naceEnTiRef.current)" in app
    # El efecto va ANTES de los return tempranos (error 310: un hook detrás de ellos rompe la pantalla del jugador).
    assert app.index("[mapaListo, gpsAlDia]") < app.index("if (eleccion === 'comprobando')")
