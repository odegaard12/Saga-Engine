# -*- coding: utf-8 -*-
"""14/12/2026 (prueba en iPhone con otra jugadora a 1-3 m): «el personaje de la otra jugadora sigue en 2D aunque el mío esté en 3D a su lado;
los dos deben ocultarse o mostrarse a la vez. Mi retrato se amplía y solapa su icono; el suyo se ve degradado. Bug crítico».

Causas: (1) cada cuerpo decidía solo: si su modelo no estaba en el móvil, o si pisaba a otro (`cuerposQueCeden`, 13/12), pasaba a retrato
mientras el tuyo seguía en 3D; (2) la separación contigo era de un retrato en metros: con la cámara a 60° se pisaban; (3) el icono de un
grupo iba en el centroide de sus miembros, encima de ti; (4) tu aro latía creciendo un 12 %; (5) «visto hace poco» apagaba su retrato.
Regla nueva: en una vista TODOS van del modo que tú (`modelosDeLaVista` + `ensenarCuerpos`); lo que no cabe se separa o se agrupa.
Banco en Node (sin los GLB privados): tests/js/mismo_modo_14_12.cjs."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "mismo_modo_14_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=300, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def leer(ruta):
    return (SRC / ruta).read_text(encoding="utf-8-sig")


def test_todos_del_mismo_modo_que_tu(d):
    t = d["tabla"]["discrepancias"]
    assert t["antes"] > 0 and t["despues"] == 0, t
    assert all(v["discrepancias"] == 0 for v in d["despues"].values())


def test_nadie_pisa_a_nadie_ni_a_ti(d):
    t = d["tabla"]
    assert t["pares"]["despues"] == 0, t
    assert t["conYo"]["antes"] > 20 and t["conYo"]["despues"] == 0, t
    # con 5 o más a menos de 10 m, los que no caben van en un grupo con su número
    assert d["despues"]["n15_z17_i60_3d"]["grupos"] == [14]


def test_el_cambio_de_vista_es_de_todos_a_la_vez(d):
    x = d["transicion"]
    assert x["mediasAntes"] > 10 and x["mediasDespues"] == 0, x
    assert 0 < x["primeroMs"] <= 2500, "se espera a los modelos que llegan, nunca más de la espera máxima"


def test_la_regla(d):
    c = d["casos"]
    assert c["sinPermiso"] == {"construir": False, "esperando": False, "repuesto": {}}
    assert c["falloConRepuesto"]["repuesto"] == {"a": "mx-yo"}, "sin su modelo, un cuerpo con el tuyo y su ropa"
    assert c["esperaAlEntrar"]["esperando"] and not c["esperaAgotada"]["esperando"]
    assert not c["yaConCuerpos"]["esperando"] and c["yaConCuerpos"]["repuesto"] == {"a": "mx-yo"}, "quien llega no hace esperar"
    assert c["sinYoRepuestoPorClave"]["repuesto"] == {"a": "mx-b"}
    assert c["ningunModelo"]["construir"] is False
    assert c["ensenarSinMontar"] is False and c["ensenarMontados"] is True


def test_el_grupo_sale_de_encima_de_ti(d):
    g = d["grupo"]
    assert g["norte"] == 30 and g["lejos"] == [0, 0] and g["encima"] == 30


def test_la_capa_y_el_mapa_usan_la_regla():
    capa = leer("avatares3d/mixamo/capaAvatares.ts")
    assert "cuerposQueCeden" not in capa and "cuerposQueCeden" not in leer("avatares3d/mixamo/lodAvatares.ts")
    assert "modelosDeLaVista({ permitido, jugadores: modelos, esperaMs, yaConCuerpos })" in capa
    assert "&& !saliendo && ensena" in capa
    m = leer("components/MapSurfaceGL.tsx")
    assert "fuente.separacionYoM = Math.ceil(umbralDeSolapeM(" in m
    assert "el.presencia === 'offline' ? 0.7 : 1," in m, "quien lleva un rato sin señal no se apaga"
    f = leer("posicion/fuentePosicion.ts")
    assert "grupoFueraDeTi(real, yoVisto, this.separacionYoM, id, vista)" in f
    css = leer("components/map-surface.css")
    pulso = css.split("@keyframes saga-yo-pulso")[1].split("@media")[0]
    assert "scale(" not in pulso, "tu aro late sin crecer"
