"""02/01/2027: al ampliar, girar o pasar a 3D se repintaba el suelo entero (12-19 losetas de 1024 px) en casi cada fotograma.

MapLibre tira lo pintado a cada cambio de estilo de cualquier capa; `mapa/sueloPintado.ts` sólo deja pasar lo que va en el suelo.
Medido en el banco del mapa: acercar en 3D, de 1161 losetas a 153, y de 64 fotogramas a 92 en el mismo gesto.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "suelo_pintado_02_01.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_lo_que_no_va_en_el_suelo_no_lo_tira(d):
    assert [d["igual"], d["jugadores"], d["globalAjeno"], d["capaOculta"]] == [0, 0, 0, 0], d
    assert d["teselas"]["gente"] == 0, d


def test_lo_que_va_en_el_suelo_si(d):
    assert [d["primero"], d["foto"], d["globalDelSuelo"], d["seEnciende"], d["orden"]] == [1, 1, 1, 1, 1], d
    assert {k: d["teselas"][k] for k in ("satelite", "radios", "relieve", "genteSinTesela")} == dict.fromkeys(("satelite", "radios", "relieve", "genteSinTesela"), 1), d


def test_una_tesela_ampliada_tira_todo_el_suelo(d):
    # sin esto, el radio del nodo ya hecho y la guía vieja se quedaban pintados hasta mover la cámara (MapLibre no los empareja)
    assert d["todas"] == {"normal": 0, "ampliada": 1, "sombras": 1, "ajena": 0}, d


def test_se_pone_una_vez_por_relieve_y_se_suelta(d):
    assert d["trasOtroRelieve"] == [1, 1] and d["suelto"] == 0 and d["sinCampos"] == 0, d


def test_el_radio_de_entrada_no_cambia_en_un_cruce(d):
    assert d["cruce"] == [1] * 6 and d["fundido"] == [0, 0.5, 1], d


def test_el_mapa_lo_lleva_y_lo_suelta():
    m = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert "const soltarSuelo = conservarSueloPintado(mapa)" in m and "\n      soltarSuelo()\n" in m
    # los campos internos que usa siguen en la versión instalada (si MapLibre los cambia, esto avisa antes que la batería de un móvil)
    fuente = RAIZ / "frontend/node_modules/maplibre-gl/src/ui/map.ts"
    if fuente.exists():
        t = fuente.read_text(encoding="utf-8")
        assert "this.style.on('data', this._terrainDataCallback)" in t and "this.style.off('data', this._terrainDataCallback)" in t
