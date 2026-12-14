# -*- coding: utf-8 -*-
"""13/12/2026 (Óscar, iPhone: «los personajes de dos jugadores cercanos, cuando alejo, se fusionan. Hasta que llega un punto en que se ponen en 2D.
Está muy mal hecho eso»).

Causa: desde el 11/12 la separación entre personas es de 6 m del suelo fijos (nadie se mueve con el zoom), así que de z16 a z19 los
cuerpos 3D de dos jugadores cercanos se pisaban en pantalla (se «fusionaban») y por debajo de z16, de golpe, pasaban a retrato. Ahora:
  1. quien pisaría el cuerpo de otro cede el suyo ANTES de pisarlo (tú nunca), con el fundido de siempre (600 ms, curva suave);
  2. de cerca también se agrupan en un icono con su número los que se taparían a ese zoom (umbral continuo con el de lejos en z16),
     salvo los del halo del nodo en juego (la fuente ya los reparte); y el grupo entra/sale con un cruce de 600 ms, sin escalón;
  3. nadie se mueve: lo que persiste no salta ni un píxel y la posición real no cambia.
Banco en Node (sin los GLB privados): tests/js/solape_jugadores_13_12.cjs."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "solape_jugadores_13_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=180, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def leer(ruta):
    return (SRC / ruta).read_text(encoding="utf-8-sig")


def test_quien_pisa_cede_el_cuerpo_y_tu_nunca(d):
    c = d["ceden"]
    assert c["a"] == ["a"] and c["alReves"] == ["a"], c  # determinista: no depende del orden de llegada
    assert c["tuPrimero"] == ["a"], "aunque fueras más lejos del centro, tu cuerpo no cede"
    assert c["ya"] == [] and c["no"] == ["a"], "histéresis: a 0,95 de la huella quien ya es cuerpo se queda y quien no, sigue cediendo"
    assert c["incumbente"] == ["a"], "entre dos, se queda el que ya era cuerpo"


def test_sin_pares_que_se_pisen_entre_los_demas_y_menos_con_tu_cuerpo(d):
    t = d["tabla"]
    assert t["paresAntes"] > 300 and t["paresDespues"] == 0, t
    assert t["conYoDespues"] < t["conYoAntes"] / 2, t
    a, b = d["antes"], d["despues"]
    # 5 y 15 jugadores a 3, 6 y 20 m: de z12 a z19 ningún par de los demás se pisa en pantalla
    assert all(v["pares"] == 0 for v in b.values()), {k: v for k, v in b.items() if v["pares"]}
    # antes, de z16 a z19 los cuerpos se fundían
    assert a["n15_d6_z17"]["pares"] > 50 and b["n15_d6_z17"]["pares"] == 0
    # tu cuerpo siempre a la vista
    assert all(v["yoCuerpo"] for v in b.values())


def test_el_umbral_de_agrupado_es_continuo_en_z16_y_los_del_halo_quedan_sueltos(d):
    u = d["umbral"]
    assert abs(u["z15_99"] - u["z16"]) / u["z16"] < 0.01 and abs(u["z16_01"] - u["z16"]) / u["z16"] < 0.01, u
    assert u["sinSolapeZ16"] == 0, "sin la opción, como antes: de z16 nadie se agrupa"
    g = d["grupos"]
    assert g["sin"] == ["jugador"] * 3 and g["con"] == [["grupo", 3]], g
    assert g["sueltos"] == [["grupo", 2], ["jugador", 1]], "quien está en el halo no se agrupa"


def test_el_cruce_entre_grupo_y_retratos_dura_600_ms_con_curva_suave(d):
    x, f = d["cruce"], d["fundido"]
    assert f["duracionFundidoJugadoresMs"] == 600 and f["ms"] == 600
    assert f["curva"] == [0, 0.104, 0.5, 0.896, 1], "smootherstep, la de los nodos"
    assert x["primero"] == 1 and x["entraA0"] == 0 and x["entraA300"] == 0.5 and x["entraA600"] == 1
    assert x["sale"] == [["g", 1]] and x["sale300"] == [0.5] and x["sale600"] == 0, "lo que se va se queda y se desvanece"
    assert x["activo"] == [True, False]
    assert x["reducido"] == [1, 0, False], "con «reducir movimiento», de golpe"
    assert x["sinFantasmaDeCuerpo"] == ["y"], "quien iba con cuerpo 3D se encoge en su capa y no deja fantasma"
    c = d["continuo"]
    assert c["opacidadMaxPorFotograma"] < 0.06 and c["opacidadFinal"] == 1, c


def test_nadie_se_mueve_con_el_zoom_continuo(d):
    c = d["continuo"]
    assert c["saltoMaxPx"] < 0.01, "lo que persiste de un fotograma al siguiente sólo sigue al zoom"
    assert c["cambiosDeComposicion"] <= 2, c


def test_el_mapa_y_la_capa_usan_lo_nuevo():
    capa = leer("avatares3d/mixamo/capaAvatares.ts")
    assert "cedenPorSolape = cuerposQueCeden(pies, huellaDeCuerpoPx(ctx.zoom, centro.lat))" in capa
    assert "disponible: false" in capa and "curvaDeMezcla(mezcla)" in capa and "curvaDeMezcla(entradas.get(clave)?.mezcla ?? 0)" in capa
    m = leer("components/MapSurfaceGL.tsx")
    assert "solape: { zoom: zSolape, sueltos }" in m and "fundidoOtrosRef.current.cambiar(" in m
    assert "fundidoOtrosRef.current.salientes(ahora)" in m and "fundidoOtrosRef.current.entrada(base.clave, ahora)" in m
    assert "Math.floor(mapa.getZoom() * 4)" in m, "se rehace quién se pisa cada cuarto de nivel de zoom"
    # no se toca el halo de entrada, ni las fotos de campo, ni la separación fija entre personas
    assert "fuente.separacionM = SEPARACION_FIJA_M" in m
