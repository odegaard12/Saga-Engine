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
    assert "bajoElRetratoFotoPx" not in a and "alLadoDelNodoPilaPx" not in a
    # 29/12: lo único que se corre es la foto de un NODO, prendida de su moneda (test_foto_en_3d_29_12.py); una de campo, nunca.
    assert "const baja = c.id === CAPA_FOTOS_NODO ? PRENDIDA_BAJO_EL_CENTRO_PX * factorDeTamanoDeNodo(vista.zoom) : 0" in a
    c = (MAPA / "capas.ts").read_text(encoding="utf-8")
    assert "export function bajoElRetratoFotoPx" not in c and "export function alLadoDelNodoPilaPx" not in c


def test_cada_sitio_es_un_monton_en_su_coordenada():
    """26/12: sustituye al abanico en metros de suelo: un poste por sitio (`fotosPorPoste`, medido en test_foto_cartel_15_12.py)."""
    m = (MAPA.parent / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "fotosPorPoste(fotos, nodos)" in m and "acomodarFotos" not in m
    assert "coordinates: [grupo.lon, grupo.lat] }" in m
    assert "if (!enNodo) return [0, PUNTA_FOTO_PX]" in (MAPA / "capas.ts").read_text(encoding="utf-8")


def test_la_foto_de_un_nodo_se_toca_y_se_funde_como_las_de_campo():
    """29/12: en su propia capa (la misma, con otro filtro y otro tamaño) porque va prendida de la moneda de su nodo."""
    e = (MAPA / "estilo.ts").read_text(encoding="utf-8")
    assert e.count("...CAPA_DE_FOTOS,") == 2 and "['==', ['get', 'tipo'], 'pila']" in e and "['==', ['get', 'tipo'], 'foto']" in e
    m = (MAPA.parent / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "[FUENTE_FOTOS]: [CAPA_FOTOS, CAPA_FOTOS_NODO, CAPA_FOTOS_GRUPO]" in m
    assert m.count("[CAPA_FOTOS, CAPA_FOTOS_NODO], (") == 3, "se toca y se señala igual que las de campo"
    assert "for (const capa of [CAPA_FOTOS, CAPA_FOTOS_NODO]) if (mapa.getLayer(capa)) mapa.setPaintProperty(capa, 'icon-opacity', v)" in m
