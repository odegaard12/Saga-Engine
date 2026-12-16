"""12/12/2026 (Oscar, iPhone 6.12.50): «la foto de campo es DEMASIADO GRANDE; al alejar sigue grande. Prioridad = jugadores por encima de las fotos».
13/12 (Oscar, 6.12.54): «si alejo, la foto se aleja junto con mi jugador: tiene que ser una marca del mundo como un nodo».

La tarjeta (14/12, «es MUY PEQUENA»: 0,5-1,7 de escala, de 24 px a z12 a 82 a z20) es una CHINCHETA clavada a su coordenada. Los jugadores van POR ENCIMA de
las fotos en el orden de capas (15/12, propuesta A: ya no; ver tests/test_foto_cartel_15_12.py). La PUNTA no se mueve:
lo que se quito el 13/12 (`bajoElRetratoFotoPx`, un desplazamiento en px del mundo que se movia por el suelo con el zoom) no vuelve.
Banco real: sim/playwright-bench/harness/mapa-jugador/foto_campo.py.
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


def test_la_tarjeta_se_reduce_al_alejar_y_conserva_un_minimo_legible():
    filas = {f["z"]: f["tarjeta"] for f in medir()}
    # 16/12: aparece por TAMAÑO, no por opacidad: 0 hasta z16, crece hasta su tamaño de juego en z17 y de ahí en adelante nunca baja
    assert filas[12] == filas[14] == filas[15] == filas[16] == 0, filas
    assert 0 < filas[17] < filas[19], filas
    assert 50 <= filas[19] <= 85, filas  # 16/12: 0,9 veces tu retrato (54 px a z19; antes 64-85)


def test_la_foto_no_se_aparta_de_su_coordenada():
    """13/12: antes `asientoDeSimbolos` sumaba al `icon-translate` de la foto `bajoElRetratoFotoPx` (px del mundo: en suelo cambiaba con el zoom,
    605 m a z12, 16 m a z18, 7 m a z19,5 de su coordenada en el banco foto_campo.py): la foto era una marca de la pantalla, no del mundo.
    15/12 (propuesta A): la miniatura sin cuerpos va ENCIMA de los retratos (que no quede debajo del tuyo justo tras hacerla); con cuerpos es un
    cartel 3D que los cuerpos esquivan (tests/test_foto_cartel_15_12.py)."""
    e = (MAPA / "estilo.ts").read_text(encoding="utf-8")
    for jugador in ("id: CAPA_OTROS,", "id: CAPA_JUGADOR,", "id: CAPA_SUELO_JUGADOR,"):
        assert e.index(jugador) < e.index("id: CAPA_FOTOS,"), jugador
    a = (MAPA / "asientoDeSimbolos.ts").read_text(encoding="utf-8")
    assert "bajoElRetratoFotoPx" not in a and "alLadoDelNodoPilaPx" not in a and "const x = cx\n          const y = cy\n" in a
    c = (MAPA / "capas.ts").read_text(encoding="utf-8")
    assert "export function bajoElRetratoFotoPx" not in c and "export function alLadoDelNodoPilaPx" not in c


def test_el_abanico_de_fotos_de_un_sitio_va_en_metros_de_suelo_y_no_se_pisa():
    """Banco foto_fila.py (MODO=campo NF=6): solape 0 y deriva por giro/inclinacion 72 -> 7 m (z18) y 26 -> 1,4 m (z19,5)."""
    c = (MAPA / "capas.ts").read_text(encoding="utf-8")
    assert "export const PASO_ABANICO_M = 22" in c
    assert "return [(i % 4) * PASO_ABANICO_M, Math.floor(i / 4) * PASO_ABANICO_M]" in c
    assert "if (!enNodo) return [0, PUNTA_FOTO_PX]" in c
    m = (MAPA.parent / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "huecoDeFotoEnSuelo(indice)" in m
    # Con ese paso, a z18 (0,439 m/px a 42,6 N) dos tarjetas de 34 px quedan a 50 px (35 en diagonal): no se tocan con ningun rumbo.
    px_z18 = 22 / (156543.03 * 0.7358 / 2**18)
    assert px_z18 > 34 * 1.4142 - 1, px_z18


def test_el_monton_de_fotos_de_un_nodo_cuelga_en_el_suelo():
    """13/12: 8 m de suelo al este del nodo, en los datos de la fuente (no `icon-translate` en px del mundo, que cambiaba con el zoom).
    14/12: y es una chincheta mas (su punta ahi; la tarjeta pegada o con brazo, como las de campo): sin capa propia."""
    e = (MAPA / "estilo.ts").read_text(encoding="utf-8")
    assert "CAPA_FOTOS_PILA" not in e and "['literal', [84, -4]]" not in e
    assert "export const PILA_AL_ESTE_M = 8" in (MAPA / "capas.ts").read_text(encoding="utf-8")
    assert "grupo.lon + PILA_AL_ESTE_M / (111320" in (MAPA.parent / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
