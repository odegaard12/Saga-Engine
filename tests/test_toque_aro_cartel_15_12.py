# -*- coding: utf-8 -*-
"""15/12/2026: tres fallos del mapa 3D.
- Tocar a un jugador (o a ti) delante de un cartel de foto abría la foto: ahora gana el cuerpo si está delante o en su sitio.
- El aro que late en tu retrato usaba la curva vieja (1,9 a z20) y sin la escala de tu grupo: despegado y encima de los vecinos.
- Tras hacer una foto quieto, la placa del cartel atravesaba tu cuerpo: se dibuja apartada lo justo (detrás de ti desde la cámara).
- La salida de un grupo arrancaba del sitio crudo (se podaba la fuente antes de leer el dibujo del icono).
Banco en Node: tests/js/toque_aro_cartel_15_12.cjs."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
MAPA = RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "toque_aro_cartel_15_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_cuerpo_delante_gana_al_cartel(d):
    t = d["toque"]
    assert t["mismoSitio"] is True and t["casiMismo"] is True and t["cuerpoDelante"] is True, t
    assert t["cuerpoDetras"] is False, t
    assert t["pies"] == {"clave": "yo", "pies": 400}


def test_el_toque_del_cartel_mira_el_cuerpo():
    m = MAPA.read_text(encoding="utf-8-sig")
    assert "cuerpoTapaAlCartel(cuerpo.pies, c.suelo)" in m


def test_aro_igual_que_el_retrato(d):
    assert d["aroPx"] <= 0.01, d["aroPx"]


def test_el_aro_lleva_la_escala_de_tu_grupo():
    m = MAPA.read_text(encoding="utf-8-sig")
    assert "ladoDeRetratoPx(mapa.getZoom(), fuenteRef.current.escala(CLAVE_YO))" in m


def test_cartel_no_atraviesa_tu_cuerpo(d):
    c = d["cartel"]
    assert c["holguraM"] > 1 and c["encima"] == {"este": 0, "norte": c["holguraM"]}, c
    assert c["peorHuecoM"] >= c["holguraM"] - 0.001, c
    for k in ("aUnLado", "delanteLejos", "sinCuerpo"):
        assert c[k] == {"este": 0, "norte": 0}, (k, c[k])


def test_cartel_sin_saltos(d):
    c = d["cartel"]
    # un grado de giro mueve como mucho un arco de 1° a una holgura; 1 cm de paso, como mucho unos 2 cm
    assert c["saltoGiroM"] <= c["holguraM"] * 0.03, c
    assert c["saltoPasoM"] <= 0.025, c


def test_salida_de_grupo_lee_el_dibujo_antes_de_podar():
    m = MAPA.read_text(encoding="utf-8-sig")
    cambiar = m.index("salidasRef.current.cambiar(elementosOtrosRef.current, elementos")
    assert cambiar < m.index("fuente.podar(vivas)\n    salidasRef.current.podar(vivas)".replace("\n", "\r\n" if "\r\n" in m else "\n"))
    assert "Object.assign(b, { lat: d.lat, lon: d.lon, escala: fuente.escala(b.clave) })" in m
