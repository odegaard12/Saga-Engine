"""11/12/2026 (tarde, Óscar: «las fotos deben quedar clavadas a su coordenada a cualquier zoom, giro e inclinación»).

1. asientoDeSimbolos.ts: la corrección del levantamiento (`symbol-height-offset`) es la geometría real de la cámara en perspectiva
   (punto del suelo donde el rayo cámara-suelo corta el plano elevado), calculada en el punto medio de los símbolos de cada capa.
   Banco real (navegador): sim/playwright-bench/harness/mapa-jugador/anclaje.py (mide cada símbolo aislado con un filtro `within`
   y lo compara con el mismo símbolo pegado al suelo y con `map.project`).
2. Con 65° a z17, las fotos de los jugadores DENTRO del halo se pisaban (el reparto por anillo medía en metros): ahora el reparto
   mide en pantalla (fuentePosicion.ts `repartirPorElHalo`). Tu foto y el halo no se mueven.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


def node(nombre: str) -> dict:
    n = shutil.which("node")
    if not n or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([n, str(RAIZ / "tests" / "js" / nombre)], capture_output=True, text=True, encoding="utf-8", timeout=240, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def leer(ruta: Path) -> str:
    return ruta.read_text(encoding="utf-8-sig")


# ---------------------------------------------------------------- 1. el levantamiento se corrige con la geometría de la cámara

def test_la_compensacion_es_la_geometria_de_la_camara():
    d = node("asiento_de_simbolos_11_12.cjs")
    # En el centro a 65°: h · tan(inclinación) en el suelo (y nada de lado). Cenital y en el centro: nada.
    assert d["centro"]["x"] == 0 and abs(d["centro"]["y"] - d["centro"]["esperado"]) < 0.01, d["centro"]
    assert d["cenital"]["centro"] == [0, 0], d["cenital"]
    # Cenital y a un lado, la perspectiva lo abre hacia fuera: se le lleva hacia dentro (la cámara está en el centro).
    assert d["cenital"]["aLaDerecha"][0] < 0 and d["cenital"]["aLaDerecha"][1] == 0, d["cenital"]
    # Lo más lejos pide más suelo que lo más cerca; con el rumbo a 180° el norte es lo que antes era el sur.
    c = d["cercaLejos"]
    assert c["cerca"] < c["centro"] < c["lejos"], c
    assert d["giro"][0] == d["giro"][2] == 0 and d["giro"][1] == -d["giro"][3], d["giro"]
    # Proporcional a la altura, y al zoom (píxeles por metro).
    assert d["escala"]["altura"] == 2 and 1.5 < d["zoom"] < 2.1, d


def test_el_asiento_usa_la_camara_y_el_punto_medio_de_cada_capa():
    a = leer(SRC / "components" / "mapa" / "asientoDeSimbolos.ts")
    assert "mapa.getVerticalFieldOfView()" in a and "mapa.getBearing()" in a and "mapa.getPitch()" in a
    assert "puntosDe(c.fuente)" in a and "queryRenderedFeatures({" not in a   # el punto medio de lo que hay a la vista, por la fuente (sin consultar lo dibujado)
    assert "mapa.queryTerrainElevation(" in a                         # con relieve, la altura de la cámara sobre ese suelo
    assert "const k = (h * pxPorM) / sobreElSuelo" in a
    f = leer(SRC / "components" / "MapSurfaceGL.tsx")
    # También en reposo: llegan jugadores o fotos sin mover el mapa.
    assert "mapa.on('idle', alAsentar)" in f and "mapa.off('idle', alAsentar)" in f


# ---------------------------------------------------------------- 2. fotos del halo separadas en pantalla

def test_inclinado_las_fotos_del_halo_no_se_pisan_y_tu_foto_no_se_mueve():
    """16/12: el banco usa ya la `ponerSeparacion` REAL (reparto por franjas con monedas como discos sólidos para todos, tú incluido; antes, una réplica a
    mano con las medidas de z17 anteriores a la escala de mundo bajo z17,5, donde la peana y el aro encogieron). Desde el 15/12 (el dueño: «cada uno en su
    sitio real, sin zoom, rumbo ni inclinación») la separación es EN EL SUELO: cenital, nadie se pisa; inclinado, lo que va hacia la cámara se ve más
    corto (cos de la inclinación) y se acepta ese acortamiento, pero no más."""
    import math

    d = node("fotos_separadas_en_el_halo_11_12.cjs")["casos"]
    assert len(d) == 3 * (1 + 4 + 4), sorted(d)
    for k, c in d.items():
        _, incl = k.split("_")[0], int(k.split("_")[1])
        if incl == 0:
            assert c["solapes"] == 0, (k, c)
        else:
            assert c["peor"] >= 0.85 * 0.9 * math.cos(math.radians(incl)), (k, c)
    # Tu foto cae donde siempre (no depende de la cámara) y el cenital no cambia: sin inclinación nadie va a la burbuja.
    for esc in (5, 6, 10):
        yo = {d[k]["yoMovido"] for k in d if k.startswith(f"esc{esc}_")}
        assert len(yo) == 1, (esc, yo)
        assert d[f"esc{esc}_0_0"]["enBurbuja"] == 0 and d[f"esc{esc}_0_0"]["peor"] >= 0.85, d[f"esc{esc}_0_0"]


def test_el_reparto_del_halo_mide_en_pantalla_solo_con_vista():
    f = leer(SRC / "posicion" / "fuentePosicion.ts")
    assert "  vista?: VistaDeCamara\n): void {\n  // 11/12 (fotos solapadas dentro del halo" in f.replace("\r\n", "\n")
    assert "      entrada.vista\n    )" in f.replace("\r\n", "\n")
    assert "pantalla: !!entrada.vista" in f                                # tú, un disco en pantalla; las peanas, en metros
    assert "const FACTOR_PAR_EN_PANTALLA = 0.85" in f
    assert "(2 * z.huella + 2 * HOLGURA_M) * (vista ? FACTOR_PAR_EN_PANTALLA : 1)" in f
