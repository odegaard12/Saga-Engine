# -*- coding: utf-8 -*-
"""29/12: los personajes se leen con la pantalla de carga puesta, no cuando ya se ve el mapa.

Al reabrir la app los compañeros tardaban 3-4 s en salir: se empezaba a leer sus modelos con el mapa ya montado. Lo de verdad, en
tests/js/adelantar_29_12.cjs (la cola y cuándo se adelanta); aquí, que la app y la capa del mapa pasan por ahí.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
JUGADOR = RAIZ / "frontend" / "src" / "player"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "adelantar_29_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-3000:]
    return json.loads(p.stdout)


def test_una_sola_cola_y_de_tres_en_tres(d):
    c = d["cola"]
    assert c["mismo"] and len(c["leidos"]) == len(set(c["leidos"])) == 7, "quien lo pide dos veces espera al mismo"
    assert c["maximo"] == 3 and c["mallas"] == 21 and c["listos"] == 7
    assert c["aMedias"] > 0, "leído y con mallas por preparar no está listo: montarlo daba un tirón"


def test_uno_que_falla_no_para_a_los_demas_y_se_puede_repetir(d):
    assert d["cola"]["conFallo"] == [False, True, 1, False] and d["cola"]["alRepetir"] is True


def test_solo_se_adelanta_lo_que_se_uso_hace_poco_con_esta_version(d):
    a = d["alAbrir"]
    assert a["reciente"] == ["mapa", "Ch22", "Ch01"]
    # Ni días antes de la ruta (memoria para nada), ni recién actualizada, ni la primera vez (sus ficheros aún se están bajando).
    assert a["otroDia"] == a["otraVersion"] == a["primeraVez"] == a["roto"] == []
    assert a["sinLaPieza"] == ["mapa"], "si falla, el mapa lo pide a su hora"


def test_la_app_y_el_mapa_pasan_por_ahi():
    app = (JUGADOR / "PlayerApp.tsx").read_text(encoding="utf-8")
    capa = (JUGADOR / "avatares3d" / "mixamo" / "capaAvatares.ts").read_text(encoding="utf-8")
    adelantar = (JUGADOR / "avatares3d" / "adelantar.ts").read_text(encoding="utf-8")
    assert "adelantarElMapa()" in app and "recordarPersonajes(" in capa
    # 30/12: la primera vez no hay lista: el mapa, aún bajo la pantalla de carga, los pide en cuanto sabe quién está.
    mapa = (JUGADOR / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    pide = mapa[mapa.index("recordarPersonajes([miAspectoRef.current.mx"):][:200]
    assert "adelantarElMapa()" in pide and "if (sinWebGL || mapaPintado) return" in mapa[:mapa.index("recordarPersonajes([miAspectoRef.current.mx")][-120:]
    # ... y monta los cuerpos también ahí debajo: compilarlos la primera vez son varios segundos.
    assert "setMapaPintado(true)\n      const terminar = " in mapa.replace("\r\n", "\n") and "if (!capaNodos || sinWebGL || !mapaPintado) return undefined" in mapa
    # 31/12: y la carga, que ya acaba antes que ellos, no se retira sin sus cuerpos (con tope, y sin esperar si no van a salir).
    assert "void calentar(vivo).then(esperarCuerpos).then(terminar, terminar)" in mapa and "ms > TOPE_DE_CUERPOS_BAJO_EL_VELO_MS" in mapa
    # 30/12: sus medidas (altura, talle, fase del paso) se toman ahí, no al montarlo con el mapa a la vista.
    cuerpo = (JUGADOR / "avatares3d" / "mixamo" / "avatar.ts").read_text(encoding="utf-8")
    assert "} else liberarAvatar(nuevo({ mx: id } as Aspecto, true))\n  return Math.max(0, mallas.length - hechas)" in cuerpo.replace("\r\n", "\n")
    assert "personajePreparado(" in capa and "personajeCargado(" not in capa, "cargado no es listo para montar"
    # El repaso de zooms con el lienzo oculto, una vez por RUTA: con la versión en la marca, cada actualización volvía a costar varios segundos de carga.
    marca = mapa[mapa.index("const firmaDeRuta ="):][:400]
    assert "__SAGA_VERSION__" not in marca and "?.split('|').pop() === firmaDeRuta) return" in marca, "y vale la marca vieja, «versión|ruta»"
    estaticos = [linea for linea in adelantar.splitlines() if linea.startswith("import ")]
    assert estaticos == [], "va en el arranque: ni three ni MapLibre"
