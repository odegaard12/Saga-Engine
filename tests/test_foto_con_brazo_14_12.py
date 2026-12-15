"""14/12/2026 (iPhone): «la foto esta debajo de mi personaje, tiene que estar puesta al lado; nunca pueden solaparse» (6.12.55); con 6.12.56,
«si hay personajes cerca la foto queda DEBAJO y es MUY PEQUENA» y «sin nadie cerca la tarjeta sale a 200 px de su punta con un palo largo»; con
6.12.58 (15/12), «la foto gira alrededor y va muy mal, va a saltos» y «no parece que este en 3D, sino posada en el terreno».

La foto de campo (y el monton de fotos de un nodo) es una CHINCHETA: la punta sigue en su coordenada (ver test_foto_de_campo_clavada_11_12.py) y la
tarjeta va PEGADA encima de ella si ahi no la tapa nadie; si la taparia un retrato, un cuerpo 3D, su aro, su nodo u otra tarjeta, SIEMPRE MAS ARRIBA
en pantalla con un tallo vertical lo justo de largo (nada depende del rumbo: no orbita), deslizandose unos px por fotograma (sin saltos); si ningun
largo la deja libre, sube por ENCIMA de los jugadores (`CAPA_FOTOS_ENCIMA`). Tarjeta de 65 px a z17 y 82 a z20. Bancos reales (GPU=1, cuerpos
Mixamo de assets_privados): sim/playwright-bench/harness/mapa-jugador/foto_visible.py y foto_quieta.py (13 andando y la camara girando 90 grados).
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
    p = subprocess.run([n, str(RAIZ / "tests" / "js" / "brazo_de_foto_14_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_la_tarjeta_nunca_queda_tapada_o_va_libre_o_va_encima():
    d = medir()
    # 1, 2, 5 juntos a 1 m y 15 a 0-10 m, z12-20 x 5 rumbos, 2D y 3D: 0 vistas con la tarjeta metida en un retrato, aro o cuerpo sin ir encima.
    assert all(v == 0 for v in d["tapadas"].values()), d["tapadas"]
    # Con quien la hizo (y uno o cuatro al lado) siempre hay un brazo libre: no hace falta subirla.
    for escena in ("yo", "par", "cerca"):
        for vista in ("2d", "3d"):
            assert d["encima"][f"{escena}-{vista}"]["encima"] == 0, d["encima"]


def test_sin_nadie_cerca_la_tarjeta_va_pegada_a_su_punta():
    d = medir()
    assert set(d["sinNadie"]["largos"]) == {0}, d["sinNadie"]
    assert d["sinNadie"]["puntaTarjeta_px"] <= 6, d["sinNadie"]


def test_el_tallo_es_lo_justo_para_salir_por_encima_y_no_se_dispara_con_el_zoom():
    d = medir()
    for k, v in d["brazo"].items():
        # De la punta al borde de la tarjeta: mas que lo que la tapaba (retrato o cuerpo de pie) y no mas de eso + 12 px.
        assert not v["encima"] and v["tapa_px"] < v["punta_tarjeta_px"] <= v["tapa_px"] + 12, (k, v)


def test_la_tarjeta_es_legible_a_zoom_de_juego():
    t = medir()["tamano"]
    assert t["z17"] >= 64 and 72 <= t["z18.5"] and 78 <= t["z20"] <= 90 and t["z15"] >= 44 and t["z12"] < t["z15"], t


def test_con_gente_andando_y_la_camara_girando_ni_orbita_ni_salta():
    d = medir()
    for vista, m in d["paseo"].items():
        assert m["direcciones"] == 0 and m["salto_max_px"] <= 4, (vista, m)
    b = (MAPA / "brazoDeFoto.ts").read_text(encoding="utf-8")
    assert "DIRECCIONES_FOTO" not in b and "export const DESLIZA_PX = 2" in b


def test_varias_fotos_en_el_mismo_sitio_no_se_pisan():
    d = medir()
    assert all(v == 0 for v in d["abanico"].values()), d["abanico"]


def test_los_nombres_de_los_iconos_se_leen():
    n = medir()["nombres"]
    assert n["foto"] == {"id": "a-b", "pila": 0} and n["pila"] == {"id": "a-b", "pila": 3}
    assert n["tallo"] == ["tallo-0", "tallo-16", "tallo-16", "tallo-32", "tallo-240"] and n["talloLeido"] == 32 and n["talloMalo"] is None and n["mala"] is None


def test_la_foto_es_un_cartel_de_pie_y_la_que_no_cabe_sube_encima():
    e = (MAPA / "estilo.ts").read_text(encoding="utf-8")
    comun = e[e.index("const CAPA_DE_FOTOS = {"):e.index("export const FUNDIDO_TESELAS_MS")]
    assert "'icon-offset': DESPLAZAMIENTO_BRAZO_FOTO" in comun and "'icon-size': TAMANO_FOTOS" in comun
    # De pie en 3D: de cara a la camara (no tumbada en el suelo) y la punta a los pies de los cuerpos.
    assert "'icon-pitch-alignment': 'viewport'" in comun and "'symbol-height-offset': ALTURA_JUGADORES_M" in comun
    assert "CAPA_FOTOS_PILA" not in e and "TAMANO_PILA" not in e
    # La punta con su tallo, debajo de las tarjetas; la de encima despues de la celebracion (la capa 3D va justo antes de ella).
    assert e.index("id: CAPA_FOTOS_TALLO") < e.index("id: CAPA_FOTOS,") < e.index("id: CAPA_CELEB_INSIGNIA") < e.index("id: CAPA_FOTOS_ENCIMA")
    a = (MAPA / "asientoDeSimbolos.ts").read_text(encoding="utf-8")
    assert "bajoElRetratoFotoPx" not in a
    m = (MAPA.parent / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "elegirBrazos(" in m and "mapa.on('move', alRepasarBrazos)" in m and "ajustarBrazosRef.current()" in m
    assert "avataresRef.current?.cabeza(clave)" in m  # la coronilla de verdad del cuerpo 3D
    assert "mapa.on('click', CAPA_FOTOS_ENCIMA" in m
    assert "nodo.alto * Math.sin((mapa.getPitch() * Math.PI) / 180)" in m  # el nodo de pie segun la inclinacion (desde arriba, su disco)
    assert "Math.abs(cabeza.x - x) < 0.6 * alturaCuerpo" in (MAPA / "brazoDeFoto.ts").read_text(encoding="utf-8")  # una coronilla que no cae sobre sus pies no cuenta
    # Un paso de deslizamiento por fotograma pintado, y se sigue en el siguiente hasta llegar.
    assert "mapa.on('render', alPintarBrazos)" in m and "requestAnimationFrame(" in m and "avanzarLargo(" in m and "mapa.triggerRepaint()\n      deslizaRef.current" in m
