"""12/12/2026 (Oscar, iPhone 6.12.50): «la foto de campo queda debajo del halo del jugador, se solapa con los jugadores y es DEMASIADO GRANDE;
al alejar sigue grande. Prioridad = jugadores por encima de las fotos».

Arreglo: la tarjeta es mas pequena (0,45-0,8 de escala) y cuelga APARTE del retrato, en metros de suelo (`asientoDeSimbolos` suma
`bajoElRetratoFotoPx` al `icon-translate` de la capa, plano del mapa, sin girar con el rumbo): clavada a un punto del suelo y sin tocar al retrato
con ningun rumbo. Los jugadores siguen POR ENCIMA de las fotos en el orden de capas. Banco real: sim/playwright-bench/harness/mapa-jugador/foto_tapada.py.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
MAPA = RAIZ / "frontend" / "src" / "player" / "components" / "mapa"


def medir() -> list:
    n = shutil.which("node")
    if not n or not (RAIZ / "frontend" / "node_modules" / "@maplibre").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([n, str(RAIZ / "tests" / "js" / "foto_aparte_de_jugadores_12_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_la_tarjeta_cuelga_fuera_del_retrato_a_cualquier_zoom():
    for f in medir():
        # Radio del retrato + lado de la tarjeta: con la tarjeta colgando del punto, a 180 de rumbo queda justo encima del retrato, sin pisarlo.
        assert f["holgura"] >= 2 - 1e-9, f


def test_la_tarjeta_se_reduce_al_alejar_y_conserva_un_minimo_legible():
    filas = {f["z"]: f["tarjeta"] for f in medir()}
    assert filas[14] < filas[19] < 40, filas
    assert filas[12] >= 20, filas  # legible
    assert filas[19] <= 37, filas  # antes: 59-60 px a z19


def test_los_jugadores_van_por_encima_de_las_fotos_y_el_suelo_baja_la_tarjeta():
    e = (MAPA / "estilo.ts").read_text(encoding="utf-8")
    for jugador in ("id: CAPA_OTROS,", "id: CAPA_JUGADOR,", "id: CAPA_SUELO_JUGADOR,"):
        assert e.index("id: CAPA_FOTOS,") < e.index(jugador), jugador
    a = (MAPA / "asientoDeSimbolos.ts").read_text(encoding="utf-8")
    assert "c.id === CAPA_FOTOS ? cy + bajoElRetratoFotoPx(vista.zoom) : cy" in a


def test_el_abanico_de_fotos_de_un_sitio_va_en_metros_de_suelo_y_no_se_pisa():
    """Banco foto_fila.py (MODO=campo NF=6): solape 0 y deriva por giro/inclinacion 72 -> 7 m (z18) y 26 -> 1,4 m (z19,5)."""
    c = (MAPA / "capas.ts").read_text(encoding="utf-8")
    assert "export const PASO_ABANICO_M = 22" in c
    assert "return [(i % 4) * PASO_ABANICO_M, Math.floor(i / 4) * PASO_ABANICO_M]" in c
    assert "if (!enNodo) return [0, BAJO_LOS_PIES_FOTO]" in c
    m = (MAPA.parent / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "huecoDeFotoEnSuelo(indice)" in m
    # Con ese paso, a z18 (0,439 m/px a 42,6 N) dos tarjetas de 34 px quedan a 50 px (35 en diagonal): no se tocan con ningun rumbo.
    px_z18 = 22 / (156543.03 * 0.7358 / 2**18)
    assert px_z18 > 34 * 1.4142 - 1, px_z18


def test_el_monton_de_fotos_de_un_nodo_cuelga_en_el_suelo():
    """Banco foto_fila.py MODO=pila: la deriva por giro/inclinacion (px en pantalla antes) baja de 436 m (z15) y 56 m (z19)."""
    e = (MAPA / "estilo.ts").read_text(encoding="utf-8")
    capa = e[e.index("id: CAPA_FOTOS_PILA,"):]
    capa = capa[:capa.index("paint:")]
    assert "'icon-offset': [0, -4]" in capa and "['literal', [84, -4]]" not in capa
    a = (MAPA / "asientoDeSimbolos.ts").read_text(encoding="utf-8")
    assert "c.id === CAPA_FOTOS_PILA ? cx + alLadoDelNodoPilaPx(vista.zoom) : cx" in a
