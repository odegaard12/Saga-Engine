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


def test_un_solo_poste_por_sitio_en_2d_y_en_3d_fuera_de_la_peana():
    d = medir()
    assert set(d["porSitio"]) == {"8,3"}, d["porSitio"]
    assert d["peana"] == 0 and d["plano"] < 1e-6, d


def test_las_fotos_cercanas_comparten_poste_y_no_se_mueve_al_llegar_otra():
    """26/12 (el dueño: «las fotos cercanas se agrupan en un palo»): en 3D salía un poste por foto y en 2D unas apiladas y otras sueltas."""
    p = medir()["postes"]
    assert p["grupos"] == [["nueva", "b", "a"], ["c"]], "la portada es la última y las lejanas van aparte"
    assert p["quieto"] and p["sitio"] == [0, 0], "el poste, donde la primera foto"
    assert sorted(p["nodo"]) == [[0, ["nueva", "b", "a"]], [1, ["c"]]] and abs(p["nodoSitio"][0] - 10) < 1e-6
    assert p["nada"] == 0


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
