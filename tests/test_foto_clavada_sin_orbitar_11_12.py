"""11/12/2026 (tarde, Óscar en el iPhone: «las fotos giran alrededor del personaje; si amplío o desamplío, se mueve»).

Causa medida (tests/js/foto_clavada_sin_orbitar_11_12.cjs, la fuente real, zoom 13-19,5 x 24 rumbos x inclinación 0/45/65): la
separación entre jugadores que se pisan se medía en PÍXELES (metros = px · m/px del zoom, y desde hoy en pantalla con rumbo e
inclinación): dos compañeros a 3 m se apartaban hasta ~70 m al alejar el zoom. Y la moneda y la peana (también de tamaño de pantalla)
apartaban a la gente de los nodos. Ahora la separación es de metros del suelo fijos (`SEPARACION_FIJA_M`) y nada más aparta la foto.
Lo que sigue moviéndose con el zoom es el halo de entrada (los que están dentro del radio del nodo en juego), que no se toca.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


def medir() -> dict:
    n = shutil.which("node")
    if not n or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([n, str(RAIZ / "tests" / "js" / "foto_clavada_sin_orbitar_11_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=240, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def leer(ruta: Path) -> str:
    return ruta.read_text(encoding="utf-8-sig")


def test_la_foto_no_se_mueve_con_el_zoom_el_giro_ni_la_inclinacion():
    d = medir()
    # Fuera del halo: el MISMO punto del suelo en las 10 x (1 + 2 x 24) vistas (antes: hasta 70 m de deriva).
    for k in ("solo_lejos", "dos_juntos_lejos", "cinco_lejos"):
        assert d[k]["deriva"] == 0, (k, d[k])
        assert d[k]["burbujas"] == 0, (k, d[k])
    assert d["solo_lejos"]["mueve"] == 0, d["solo_lejos"]          # uno solo: en su coordenada
    # Y quien se aparta lo hace metros fijos (la separación y su tope: 2 separaciones), no los de un zoom.
    assert d["dos_juntos_lejos"]["mueve"] < 2, d["dos_juntos_lejos"]    # 3 m entre ellos -> 6 m: 1,5 m cada uno
    assert d["cinco_lejos"]["mueve"] <= 12, d["cinco_lejos"]


def test_dentro_del_halo_tambien_clavados_en_metros_de_suelo():
    d = medir()
    # Quien está dentro del radio del nodo en juego se reparte con las medidas del zoom de referencia (17,5): mismo sitio a cualquier
    # zoom, giro e inclinación (antes hasta 44-112 m de deriva), y sin que nadie vaya a la burbuja «+N» por mirar de lejos.
    for k in ("uno_en_el_halo", "dos_en_el_halo", "cinco_en_el_halo", "esc5", "esc10"):
        assert d[k]["deriva"] == 0 and d[k]["burbujas"] == 0, (k, d[k])


def test_el_mapa_da_a_la_fuente_metros_fijos_y_ninguna_camara():
    m = leer(SRC / "components" / "MapSurfaceGL.tsx")
    assert "const huella = (z: number) => (cuerpos ? separacionEntreCuerposM(z, latSep) : Math.max(SEPARACION_FIJA_M, separacionEntreRetratosM(z, latSep)))" in m  # 15/12: con cuerpos, su huella (tests/test_mismo_modo_14_12.py)
    assert "fuente.vistaInclinacion" not in m and "fuente.vistaRumbo" not in m
    f = leer(SRC / "posicion" / "fuentePosicion.ts")
    assert "export const SEPARACION_FIJA_M = 1.5" in f
    assert ".map((p) => ({ ...enM(p), r: R_DISCO_M }))" in f           # ni peana ni moneda en la separación
    assert "ZOOM_DE_REFERENCIA = 17.5" in m and "fuente.fijo = {" in m
