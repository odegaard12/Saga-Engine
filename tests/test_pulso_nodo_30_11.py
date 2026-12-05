# -*- coding: utf-8 -*-
"""30/11 (el organizador, en su iPhone: «el halo y el parpadeo del nodo activo van a tirones»): el aro del nodo en juego late por CSS
(opacidad, en el DOM) y NO cambiando el estilo del mapa en cada fotograma, y se pausa cuando no se ve. Ver mapa/pulsoDelNodo.ts."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
SRC = RAIZ / "frontend" / "src"
NODE = shutil.which("node")
MAPA = SRC / "player" / "components" / "MapSurfaceGL.tsx"
MODULO = SRC / "player" / "components" / "mapa" / "pulsoDelNodo.ts"
CSS = SRC / "player" / "components" / "map-surface.css"
ESTILO = SRC / "player" / "components" / "mapa" / "estilo.ts"
LLAMADAS_AL_ESTILO = ("setPaintProperty", "setData(", "setFeatureState", "triggerRepaint", "setLayoutProperty", "requestAnimationFrame", "setInterval")


def texto(p):
    return p.read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def datos():
    if not NODE:
        pytest.skip("sin node")
    p = subprocess.run([NODE, str(RAIZ / "tests" / "js" / "pulso_nodo_30_11.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_diez_segundos_de_latido_no_tocan_el_estilo_del_mapa(datos):
    d = datos["latido"]
    assert d["alEmpezar"] == ["late"] and d["alAcabar"] == [], d  # late despierto y se queda quieto al acabar
    assert d["llamadas"] == dict.fromkeys(d["llamadas"], 0), d  # ni setPaintProperty, ni setData, ni setFeatureState, ni repintado
    assert d["temporizadores"] == 0 and d["marcadores"] == 1, d  # sin bucle: ni un temporizador vivo tras el latido
    assert d["lado"] == "100px" and d["pos"] == [-8.7, 42.6], d


def test_se_pausa_con_la_pestana_oculta_con_algo_encima_o_moviendo_el_mapa(datos):
    r = datos["pausas"]
    assert r["oculta"] == ["late", "pausa"] and r["visible"] == ["late"], r
    assert r["cubierta"] == ["late", "pausa"] and r["descubierta"] == ["late"], r
    assert r["mover"] == ["late", "pausa"] and r["parado"] == ["late"], r
    assert r["dosMotivos"] == ["late", "pausa"] and r["sinMotivos"] == ["late"], r  # sigue pausado mientras quede un motivo
    assert r["llamadas"] == dict.fromkeys(r["llamadas"], 0), r


def test_con_menos_movimiento_no_late_y_el_ahorro_marca_la_clase(datos):
    assert datos["reducido"] == [], datos["reducido"]
    assert datos["ahorro"] == ["late", "ahorro"], datos["ahorro"]


def test_poner_lo_mismo_no_duplica_y_destruir_lo_suelta_todo(datos):
    c = datos["ciclo"]
    assert c["marcadores"] == 1 and c["pos"] == [-8.7, 42.7], c
    assert c["oculto"] == "none" and c["visibleOtraVez"] == "", c
    assert c["quitado"] is True and c["oyentesDoc"] == 0 and c["oyentesMapa"] == 0 and c["temporizadores"] == 0, c


def test_el_aro_mide_el_radio_real_a_cada_zoom(datos):
    assert datos["zoom"] == {"antes": "100px", "despues": "150px"}, datos["zoom"]


def test_el_modulo_del_aro_no_tiene_llamadas_al_estilo_ni_bucles():
    t = re.sub(r"/\*.*?\*/", "", texto(MODULO), flags=re.S)
    for malo in LLAMADAS_AL_ESTILO:
        assert malo not in t, malo


def test_el_vigilante_de_mapsurfacegl_ya_no_anima_el_estilo():
    """Si alguien vuelve a poner un latido por `setPaintProperty`/`setData` en el bucle del halo, esto falla."""
    t = texto(MAPA)
    i = t.index("Vigilante del mapa: una vez por segundo, SIN animar nada.")
    i = t.index("const despertarPulso = () => {", i)  # tras el comentario
    j = t.index("// La animación de los nodos 3D (si la capa está puesta) también se para.")
    cuerpo = re.sub(r"/\*.*?\*/|//[^\n]*", "", t[i:j], flags=re.S)
    for malo in ("setPaintProperty", "setData(", "setFeatureState", "Math.sin", "requestAnimationFrame", "intensidad(", "triggerRepaint"):
        assert malo not in cuerpo, malo
    # 05/12: una vuelta cada 3 s y sólo con la pantalla encendida, no por fotograma
    assert cuerpo.count("cadaMientrasVisible(vigilar, 3000)") == 1
    # y el aro se despierta/pausa por sus eventos, no por el bucle
    assert "pulsoNodoRef.current?.pausar('cubierta', cubierto)" in t and "pulsoNodoRef.current?.refrescar()" in t


def test_las_capas_que_latian_tienen_la_opacidad_fija_en_el_estilo():
    t = texto(ESTILO)
    assert "'icon-opacity': OPACIDAD_BASE_DEL_ARO" in t and "'line-opacity': 0.495" in t and "'line-opacity': 0.95" in t
    # y el resplandor 3D sigue en su opacidad de reposo (aplicarModo), no la cambia nadie por fotograma
    assert "OPACIDAD_DEL_HALO = 0.2 + 0.6 * INTENSIDAD_EN_REPOSO" in texto(SRC / "player" / "components" / "mapa" / "capas.ts")


def test_el_css_del_aro_solo_anima_opacidad_y_respeta_reduced_motion():
    t = texto(CSS)
    kf = re.search(r"@keyframes saga-nodo-late \{(.*?)\n\}\n", t, re.S).group(1)
    assert "opacity" in kf and not re.search(r"box-shadow|filter|transform|width|height|top|left|background", kf), kf
    assert "animation-play-state: paused" in t
    assert re.search(r"prefers-reduced-motion: reduce\)\s*\{\s*\.saga-nodo-pulso > span\s*\{\s*animation: none", t)
