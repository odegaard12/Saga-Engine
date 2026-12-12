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


def test_zoom_minimo_10():
    mapa = _mapa()
    assert "minZoom: 10," in mapa and "minZoom: 11," not in mapa


def test_las_teselas_se_funden_pero_los_simbolos_no():
    estilo = _leer("mapa/estilo.ts")
    assert "export const FUNDIDO_TESELAS_MS = 180" in estilo
    assert estilo.count("fundidoDeTeselas()") >= 2
    assert "fadeDuration: 0," in _mapa()


def test_los_nodos_se_rehacen_al_cruzar_el_agrupado_en_pleno_gesto():
    mapa = _mapa()
    assert "gruposDeNodosActivosRef.current = agruparNodosA(zoomVivo)" in mapa
    assert "gruposDeNodosActivosRef" in mapa.split("const alZoomFotograma", 1)[1][:1500]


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
    # 11/12: la chincheta es la coordenada (ancla `top`, subida su margen de 4 px): la tarjeta cuelga hacia abajo de la pantalla, no sobre el retrato.
    f = js["fotos"]
    assert f["bajo"] == -4
    assert f["sola"] == [0, -4] and f["grupoFuera"][0] == [0, -4] and all(h == [0, -4] for h in f["grupoFuera"][1:]) and f["enNodo"][1] == 72  # 12/12: el abanico de campo va en metros de suelo (huecoDeFotoEnSuelo), no en px
    estilo = _leer("mapa/estilo.ts")
    assert "BAJO_LOS_PIES_FOTO" in estilo and "'icon-anchor': 'top'" in estilo


def test_la_pila_de_fotos_de_un_nodo_no_tapa_al_jugador_de_lejos():
    estilo = _leer("mapa/estilo.ts")
    pila = estilo.split("id: CAPA_FOTOS_PILA,", 1)[1].split("id: CAPA_NODOS_MONEDA", 1)[0]
    # 12/12: el desplazamiento lateral (84 px a z12 ... 48 desde z17) pasó al suelo (alLadoDelNodoPilaPx, asientoDeSimbolos.ts).
    assert "'icon-offset': [0, -4]" in pila
    capas = _leer("mapa/capas.ts")
    assert "const mas = z <= 15 ? 84 + ((52 - 84) * (z - 12)) / 3 : z <= 17 ? 52 + ((48 - 52) * (z - 15)) / 2 : 48" in capas
