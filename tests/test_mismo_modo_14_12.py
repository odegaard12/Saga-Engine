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


def test_con_cuerpos_nadie_en_grupo(d):
    """15/12 (el dueño, 13 jugadores a 2-12 m: «al entrar en 3D un icono "13" y los personajes no se ponen»): con la vista de cuerpos
    nadie va en grupo; que dos se pisen un poco en pantalla vale (gente junta)."""
    for k, v in d["despues"].items():
        if k.endswith("_3d") and "_z15_" not in k:
            assert v["grupos"] == [], (k, v)
    assert d["despues"]["n15_z17_i60_3d"]["elementos"] == 15


def test_el_cambio_de_vista_es_de_todos_a_la_vez(d):
    x = d["transicion"]
    assert x["mediasAntes"] > 10 and 0 < x["primeroMs"] <= 1600, "se espera a los modelos que llegan, nunca más de la espera máxima"
    # 29/12: a quien aún se le lee el modelo no se le pone otro cuerpo (salía con tu cara y a los segundos cambiaba) ni asoma en retrato: entra solo en cuanto está.
    assert x["faltaAlguienMs"] <= 700 and x["alFinal"] == 15, x


def test_la_regla(d):
    c = d["casos"]
    assert c["sinPermiso"] == {"construir": False, "esperando": False, "repuesto": {}}
    assert c["falloConRepuesto"]["repuesto"] == {"a": "mx-yo"}, "sin su modelo, un cuerpo con el tuyo y su ropa"
    assert c["esperaAlEntrar"]["esperando"] and not c["esperaAgotada"]["esperando"]
    assert not c["yaConCuerpos"]["esperando"] and c["yaConCuerpos"]["repuesto"] == {}, "quien llega no hace esperar, y no sale con la cara de otro"
    assert c["sinYoRepuestoPorClave"]["repuesto"] == {"a": "mx-b"}
    assert c["ningunModelo"]["construir"] is False
    assert c["ensenarSinMontar"] is False and c["ensenarMontados"] is True


def test_el_grupo_sale_de_encima_de_ti(d):
    g = d["grupo"]
    assert g["norte"] == 30 and g["lejos"] == [0, 0] and g["encima"] == 30


def test_cada_uno_en_su_sitio_con_cualquier_camara(d):
    """15/12 (el dueño: «al ampliar o girar los cuerpos se reubican»): con cualquier cámara (cenital a 60°, rumbo 0-90°) cada uno en el
    mismo punto del suelo (0 m de diferencia) y sin grupos con cuerpos."""
    for k, x in d["fijo"].items():
        # 15/12 (tarde, «un jugador no puede estar dentro de otro»): ningún par a menos de lo que ocupan sus cuerpos a ese zoom
        # (`holguraM` >= 0, con la escala de grupo de cada uno), lo mismo con cualquier cámara, y continuo con el zoom (<= 8 px por
        # paso de 0,05).
        assert x["mueveCamaraM"] == 0 and x["grupos"] == 0 and x["holguraM"] >= -0.01 and x["pasoZoomMaxPx"] <= 8, (k, x)
    assert d["separacionCuerpos"]["19"] > 7 and d["separacionCuerpos"]["16"] >= d["separacionCuerpos"]["17"] > d["separacionCuerpos"]["19"]


def test_la_capa_y_el_mapa_usan_la_regla():
    capa = leer("avatares3d/mixamo/capaAvatares.ts")
    assert "cuerposQueCeden" not in capa and "cuerposQueCeden" not in leer("avatares3d/mixamo/lodAvatares.ts")
    assert "modelosDeLaVista({ permitido, jugadores: modelos, esperaMs, yaConCuerpos, conGrupo: opciones.conGrupo?.() })" in capa
    # Con cuerpos en pantalla nadie va en retrato: quien aún no puede dibujarse, no se ve.
    assert "if (vistaDeCuerpos && quiere) sinRetrato(e, true)" in capa
    assert "&& !saliendo && ensena" in capa
    m = leer("components/MapSurfaceGL.tsx")
    assert "const huella = (z: number) => (cuerpos ? separacionEntreCuerposM(z, latSep) : Math.max(SEPARACION_FIJA_M, separacionEntreRetratosM(z, latSep)))" in m and "fuente.escalaApartado = huella(" in m
    assert "separacionesContigo" not in m and "camaraDistanciaM" not in m and "parConCamara" not in m, "nada de la cámara"
    assert "el.presencia === 'offline' ? 0.7 : 1," in m, "quien lleva un rato sin señal no se apaga"
    f = leer("posicion/fuentePosicion.ts")
    assert "this.grupoFueraDeTodo(real, yoVisto, sepGrupo, id, vistaYo)" in f and "const a = grupoFueraDeTi(real, yoVisto, sep, id, vista)" in f
    assert "if (opciones.solape) return visibles.map((j) => elementoSuelto(j))" in leer("components/jugadoresEnMapa.ts")
    assert "export const SEPARACION_FIJA_M = 1.5" in f
    assert "vistaGente ? vistaGente.inclinacion" in f, "la memoria recalcula al cambiar la cámara"
    css = leer("components/map-surface.css")
    pulso = css.split("@keyframes saga-yo-pulso")[1].split("@media")[0]
    assert "scale(" not in pulso, "tu aro late sin crecer"


def test_en_2d_todos_se_ven(d):
    """15/12 (tarde, el dueño en 2D a z18,5 con 14 compañeros a <10 m: «una burbuja oscura detrás de mi retrato; todos se ven en el
    mapa»): de z16 a z19,5, cenital, nadie en grupo, ningún retrato pisa a otro (3 px de aire, menos con la escala de grupo) y nadie
    salta más de 8 px por paso de 0,05."""
    for k, x in d["retratos"].items():
        assert x["grupos"] == 0 and x["huecoMinPx"] >= 0.9 and x["saltoMaxPx"] <= 8, (k, x)


def test_el_orden_real_se_conserva(d):
    """15/12 (noche, el dueño: «si un jugador está más al norte / más adelante que yo, tiene que verse más adelante»): z16-19,5, 2D y 3D,
    2-15 jugadores a 0-10 m y 5 en fila: para todos los pares (tú incluido), el signo de Δnorte y de Δeste dibujados es el real."""
    for k, o in d["orden"].items():
        assert o["pares"] > 0 and o["violaciones"] == 0, (k, o)
    # 15/12 (noche, el dueño: orden exacto, corro compacto y los 15 a la vista casi a tamaño normal): separación por franjas, con mucha
    # gente junta encogen (escala de grupo, >= 0,5; con cuerpos y 15 juntos, >= 0,6) y el corro cabe en pantalla (iPhone, 390 px de
    # lado corto: radio <= 200 px a z19,5, antes 250); con 1-2 compañeros, tamaño normal.
    for k, o in d["orden"].items():
        assert o["escalaMin"] >= 0.5 and o["radioPx_z19.5"] <= 200, (k, o)
    # 17/12: cuerpos x1,3 en el mismo corro: con 15 encogen hasta 0,5 (antes 0,6); con 10, hasta 0,8 (antes 0,9)
    assert d["orden"]["3d_n15"]["escalaMin"] >= 0.5 and d["orden"]["3d_n10"]["escalaMin"] >= 0.8
    assert d["orden"]["3d_n2"]["escalaMin"] == 1 and d["orden"]["2d_n2"]["escalaMin"] == 1
