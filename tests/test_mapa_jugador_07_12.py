# -*- coding: utf-8 -*-
"""07/12 · Mapa del jugador en la 6.12.32 (iPhone): gesto de dos dedos 3D->2D, zoom minimo, terreno a trozos, grupos
de nodos feos en 2D lejano, hecho sin numero y foto encima del jugador. Simulacion en tests/js/mapa_jugador_07_12.cjs."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
COMP = RAIZ / "frontend" / "src" / "player" / "components"


def _leer(p):
    return (COMP / p).read_text(encoding="utf-8")


def _mapa():
    return _leer("MapSurfaceGL.tsx")


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "mapa_jugador_07_12.cjs")], capture_output=True, text=True,
                       timeout=120, encoding="utf-8", cwd=str(RAIZ))
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


def test_el_gesto_de_dos_dedos_decide_con_la_inclinacion_de_partida(js):
    esperado = [True, True, False, False, False, False, True, True, False, False, True, True, True]
    assert [c[3] for c in js["gesto"]] == esperado


def test_el_gesto_usa_la_inclinacion_con_la_que_empezo():
    mapa = _mapa()
    assert "inclinandoConDedoRef = useRef<number | null>(null)" in mapa
    assert "inclinandoConDedoRef.current = mapa.getPitch()" in mapa
    assert "modoAlSoltarInclinacion(tresDRef.current, inicial, p)" in mapa


def test_zoom_minimo_sale_de_la_ruta():
    """13/12 (Óscar: «la vista no se aleja lo bastante»): 10 hasta conocer la ruta; luego `zoomMinimoParaRuta` (8-10) con un 30 % de margen.
    El paquete offline lleva imagen desde z3 y relieve desde z8 (`minzoom: 8` de la fuente), y el servidor sirve esos niveles."""
    mapa = _mapa()
    assert "minZoom: 10," in mapa and "mapa.setMinZoom(zoomMinimoParaRuta(puntos, lienzo.clientWidth, lienzo.clientHeight))" in mapa
    assert "minzoom: 8," in _leer("mapa/estilo.ts")


def test_las_teselas_se_funden_pero_los_simbolos_no():
    estilo = _leer("mapa/estilo.ts")
    assert "export const FUNDIDO_TESELAS_MS = 450" in estilo
    assert estilo.count("fundidoDeTeselas()") >= 2
    assert "fadeDuration: 0," in _mapa()


def test_los_nodos_se_rehacen_al_cruzar_el_agrupado_en_pleno_gesto():
    mapa = _mapa()
    assert "gruposDeNodosActivosRef.current = agruparNodosA(zoomVivo)" in mapa
    assert "gruposDeNodosActivosRef" in mapa.split("const alZoomFotograma", 1)[1][:3500]


def test_el_grupo_de_nodos_2d_lleva_la_piel_de_las_estaciones():
    iconos = _leer("mapa/iconos.ts")
    pila = iconos.split("export function dibujarPilaDeMonedas", 1)[1].split("export function dibujarEntrada", 1)[0]
    assert "createRadialGradient" not in pila
    assert "radioDeFicha('actual')" in pila and "#1e293b" in pila


def test_la_chapa_del_hecho_no_tapa_su_numero():
    assert "CHAPA_DE_HECHO = { radio: 4.0, borde: 1.1, desfase: 0.86 }" in _leer("mapa/fichaDeNodo.ts")
    assert "const R_CHAPA = 0.66" in _leer("bolaRenderizada.ts")


def test_tu_retrato_se_aclara_sobre_la_moneda_que_no_puede_esquivar():
    assert "TU_SOBRE_LA_MONEDA !== 'encima' && monedasRef.current && fuente.monedas.mpp > 0" in _mapa()


def test_las_fotos_cuelgan_bajo_los_pies(js):
    # 13/12: chincheta: la punta es la coordenada. 14/12: con brazo (ancla `center` y desplazamiento por direccion): `huecoDeFoto` sólo sirve ya a la pila.
    f = js["fotos"]
    assert f["bajo"] == 4
    assert f["sola"] == [0, 4] and f["grupoFuera"][0] == [0, 4] and all(h == [0, 4] for h in f["grupoFuera"][1:]) and f["enNodo"][1] == 72  # 12/12: el abanico de campo va en metros de suelo (huecoDeFotoEnSuelo), no en px
    estilo = _leer("mapa/estilo.ts")
    assert "'icon-offset': ['interpolate', ['linear'], ['coalesce', ['get', 'alza'], 0], 0, ['literal', [0, CENTRO_TARJETA_PX]]" in estilo and "'icon-anchor': 'center'" in estilo  # 15/12: miniatura con piquito


def test_la_pila_de_fotos_de_un_nodo_no_tapa_al_jugador_de_lejos():
    estilo = _leer("mapa/estilo.ts")
    # 13/12: el lado va en metros de suelo FIJOS, en los datos de la fuente (PILA_AL_ESTE_M), no en px que cambian de sitio con el zoom.
    # 15/12: el monton es una miniatura como las de campo (sin capa propia); con cuerpos, un cartel por foto en corro (`sitiosDeCarteles`).
    assert "CAPA_FOTOS_PILA" not in estilo
    assert "nodoLon: grupo.lon" in _mapa() and "nodo: grupo.nodo >= 0," in _mapa()
    assert "export const PILA_AL_ESTE_M = 16" in _leer("mapa/capas.ts")
    assert "grupo.lon + PILA_AL_ESTE_M / (111320 * Math.cos((grupo.lat * Math.PI) / 180))" in _mapa()


def test_zoom_minimo_para_la_ruta_cabe_con_margen_y_esta_acotado():
    import json, shutil, subprocess
    n = shutil.which("node")
    if not n or not (RAIZ / "frontend" / "node_modules" / "@maplibre").exists():
        pytest.skip("sin node")
    p = subprocess.run([n, str(RAIZ / "tests" / "js" / "zoom_minimo_ruta_13_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-1500:]
    z = json.loads(p.stdout)
    assert z["vacia"] == 10 and z["2km"] == [10, 10]
    # Ruta de ~10 km: 13 km de caja en 360-390 px (a z10, 56 m/px, caben 20 km): se deja bajar hasta ~z9, no a z8.
    assert all(8.5 <= v <= 9.5 for v in z["10km_este"]), z
    assert all(v == 10 for v in z["10km_norte"]) or all(9 <= v <= 10 for v in z["10km_norte"]), z
    assert z["200km"] == [8, 8]
