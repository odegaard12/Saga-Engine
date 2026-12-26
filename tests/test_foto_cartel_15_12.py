"""15/12/2026: el dueño elige la propuesta A («mucho mejor integrada») para la foto de campo, en lugar de la chincheta de pie con tallo (9dc4ef0e,
«la foto gira alrededor y va a saltos», «no parece que este en 3D, sino posada en el terreno»).

La foto es un CARTEL clavado en su coordenada. Con cuerpos 3D: marco blanco de la altura de un cuerpo a la escala de ahora, poste corto y sombra,
en la misma escena que los cuerpos (profundidad real), de cara a la camara (cartelesDeFotos.ts). Con gente en su sitio sube por su
poste por encima de las cabezas (23/12, `alturaDeCartelM`). Sin cuerpos (2D o de lejos):
miniatura con marco blanco y piquito cuya punta es la coordenada, por ENCIMA de los retratos. Bancos reales (GPU=1): foto_visible.py y
foto_quieta.py en sim/playwright-bench/harness/mapa-jugador.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
MAPA = RAIZ / "frontend" / "src" / "player" / "components" / "mapa"


def medir() -> dict:
    n = shutil.which("node")
    if not n or not (RAIZ / "frontend" / "node_modules" / "@maplibre").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([n, str(RAIZ / "tests" / "js" / "cartel_de_foto_15_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_cartel_de_una_foto_sola_esta_en_su_coordenada_a_cualquier_zoom():
    assert medir()["exacta"] < 1e-6


def test_varios_carteles_de_un_sitio_o_de_un_nodo_no_se_pisan_ni_entran_en_la_peana():
    d = medir()
    assert d["pisados"] == 0 and d["peana"] == 0, d


def test_cada_foto_queda_donde_se_hizo_separada_solo_lo_justo():
    """26/12: la cuarta foto de un sitio salía a 66 m de donde se hizo (cuadrícula hacia el este y el sur)."""
    a = medir()["acomodo"]
    assert a["sola"] == [0, 0]
    assert abs(a["lejos"][0] - 30) < 0.02, "si ya caben, no se mueven"
    assert a["minimo"] >= 22 and a["ochoMinimo"] >= 22, a
    assert a["tresCorrida"] < 15, "tres iguales, en corro y no en fila"
    assert a["corrida"] < 22 and a["ochoCorrida"] < 40, a
    assert a["salto"] < 1.5, "sin saltos al cambiar el zoom"


def test_la_foto_sube_por_encima_de_quien_esta_en_su_sitio():
    """23/12 (iPhone: «la foto puesta en mi ubicación gira a mi alrededor y queda debajo de mis pies»): foto y persona comparten sitio; la foto, en alto."""
    d = medir()
    a = d["alto"]
    assert a["nadie"] == 0 and a["lejos"] == 0, a
    assert 1.05 <= a["encima"] <= 1.2, "justo por encima de tu cabeza"
    assert a["encima"] < a["alLado"] == a["corro"] <= 1.55, "y de los que tienes al lado, sin salirse de la pantalla"
    assert 1.4 <= a["enElCorro"] <= 1.55, "en medio de un corro, por encima de las cabezas de los de detrás (25/12)"
    assert d["altoSalto"] < 0.05, "sin saltos al acercarse o alejarse alguien"
    for z, m in d["alza"].items():
        assert m["lejos"] == 0 and m["retrato"] <= m["encima"] <= m["retrato"] + 4, (z, m)


def test_la_miniatura_es_legible_y_sus_nombres_se_leen():
    d = medir()
    t = d["tamano"]
    assert 44 <= t["z17"] <= 50 and 52 <= t["z18.5"] and 58 <= t["z20"] <= 66 and t["z15"] < 24 and t["z12"] <= t["z15"], t
    n = d["nombres"]
    assert n["foto"] == {"id": "a-b", "pila": 0} and n["pila"] == {"id": "a-b", "pila": 3} and n["mala"] is None


def test_la_miniatura_va_encima_de_los_retratos_y_sin_cuerpos():
    e = (MAPA / "estilo.ts").read_text(encoding="utf-8")
    comun = e[e.index("const CAPA_DE_FOTOS = {"):e.index("export const FUNDIDO_TESELAS_MS")]
    assert "'icon-offset': ['interpolate', ['linear'], ['coalesce', ['get', 'alza'], 0], 0, ['literal', [0, CENTRO_TARJETA_PX]]" in comun and "'icon-size': TAMANO_FOTOS" in comun
    # Encima de los retratos y de la celebracion; escondida con cuerpos a la vista (`cartel`).
    assert e.index("id: CAPA_JUGADOR") < e.index("id: CAPA_CELEB_INSIGNIA") < e.index("id: CAPA_FOTOS,")
    assert "['!=', ['get', 'cartel'], true]" in e
    assert "CAPA_FOTOS_TALLO" not in e and "CAPA_FOTOS_ENCIMA" not in e
    assert not (MAPA / "brazoDeFoto.ts").exists()
    i = (MAPA / "iconos.ts").read_text(encoding="utf-8")
    assert "dibujarTallo" not in i and "lineTo(cx, punta)" in i and "const punta = y + lado + PICO_FOTO_PX" in i


def test_el_mapa_monta_los_carteles():
    m = (MAPA.parent / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    # El complemento 3D en la escena de los cuerpos, con cuerpos a la vista como ellos.
    assert "capaNodos.anadirComplemento(carteles)" in m and "formaQuePermiteTresD(mapa.getZoom(), mapa.getPitch(), tresDRef.current)" in m
    # Tocarlo abre su foto.
    assert "cartelesRef.current?.tocado(evento.point.x, evento.point.y)" in m
    assert "elegirBrazos" not in m and "ajustarBrazos" not in m and "tallo" not in m
