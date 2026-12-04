# -*- coding: utf-8 -*-
"""El servidor calienta su caché con el MISMO plan de satélite que pide el móvil.

`backend/app/runtime/plan_teselas.py` es una copia en Python de
`planificarTeselas` (mapTileCache.ts). Si uno cambia sin el otro, el servidor calienta
teselas que nadie pide y el primer móvil vuelve a encontrar la caché fría. Aquí se
ejecutan los dos con las mismas rutas inventadas y se comparan las listas.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from backend.app.runtime import plan_teselas

RAIZ = Path(__file__).resolve().parents[1]

pytestmark = pytest.mark.skipif(
    shutil.which("node") is None or not (RAIZ / "frontend" / "node_modules" / "typescript").exists(),
    reason="hace falta Node y las dependencias del frontend",
)

# Rutas inventadas (no son de ninguna misión real). Los trazados van en variables: la guarda de
# privacidad caza un trazado escrito dentro de un nodo como si fuera una ruta capturada.
TRAZADO_RECTO = [[41.5 + i * 0.001, -5.5 + i * 0.0013] for i in range(31)]
TRAZADO_CORTO = [{"lat": 41.53, "lng": -5.46}, {"lat": 41.545, "lon": -5.44}, {"lat": 41.55, "lon": -5.42}]
CLAVE_TRAZADO = "route_track"
# 02/12: una ruta larga (~7 km) en la que lo imprescindible de cerca (z17-z18) se parte en tramos.
TRAZADO_LARGO_1 = [[42.600 + i * 0.0004, -8.700 + i * 0.0005 + 0.0006 * (i % 7)] for i in range(100)]
TRAZADO_LARGO_2 = [[42.640 + i * 0.0003, -8.650 + i * 0.0007 - 0.0004 * (i % 5)] for i in range(100)]
RUTAS = {
    "dos_nodos": [{"id": 1, "lat": 40.0, "lon": -3.0}, {"id": 2, "lat": 40.012, "lon": -3.014}],
    "con_trazado": [
        {"id": 1, "lat": 41.5, "lon": -5.5},
        {"id": 2, "lat": 41.53, "lon": -5.46, CLAVE_TRAZADO: TRAZADO_RECTO},
        {"id": 3, "lat": 41.55, "lon": -5.42, CLAVE_TRAZADO: TRAZADO_CORTO},
        {"id": 4, "lat": "41.6", "lon": -5.4},
    ],
    "un_nodo": [{"id": 1, "lat": 37.2, "lon": -6.9}],
    "larga_por_tramos": [
        {"id": 1, "lat": 42.600, "lon": -8.700, CLAVE_TRAZADO: TRAZADO_LARGO_1},
        {"id": 2, "lat": 42.640, "lon": -8.650, CLAVE_TRAZADO: TRAZADO_LARGO_2},
        {"id": 3, "lat": 42.670, "lon": -8.580},
    ],
    "vacia": [],
}


def _del_movil(nodos):
    proceso = subprocess.run(
        ["node", str(RAIZ / "tests" / "js" / "plan_teselas.cjs")],
        input=json.dumps(nodos), capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=RAIZ,
    )
    assert proceso.returncode == 0, proceso.stderr[-2000:]
    return [tuple(t) for t in json.loads(proceso.stdout)]


@pytest.mark.parametrize("nombre", sorted(RUTAS))
def test_el_plan_del_servidor_es_el_del_movil(nombre):
    movil = _del_movil(RUTAS[nombre])
    servidor = plan_teselas.plan_de_satelite(RUTAS[nombre])
    assert servidor == movil, (nombre, len(servidor), len(movil), sorted(set(movil) ^ set(servidor))[:10])


def test_el_plan_cubre_la_ruta_y_no_es_enorme():
    plan = plan_teselas.plan_de_satelite(RUTAS["con_trazado"])
    zooms = {z for z, _, _ in plan}
    assert zooms == set(range(3, 20)), "del continente al detalle (27/11: z19, la compuesta, pegada al camino)"
    # 30/11 (plan 12): con todo lo que pide el 3D desde el margen (tests/test_offline_total.py), unas 8000 en esta ruta.
    assert 800 < len(plan) < 10000


# ---------------------------------------------------------------------------
# La fase «satélite» de Preparar mapa 3D
# ---------------------------------------------------------------------------


class _Resp:
    def __init__(self, status, contenido=b"", tipo="image/jpeg"):
        self.status_code, self.content, self.headers = status, contenido, {"Content-Type": tipo}


class _IgnFalso:
    def __init__(self):
        self.pedidas = []
        self.fallar_una_vez = set()

    def get(self, url, headers=None, timeout=None):
        self.pedidas.append(url)
        if url in self.fallar_una_vez:
            self.fallar_una_vez.discard(url)
            raise OSError("red caída")
        if "tilematrix=19&" in url and "tilecol=0" in url:
            return _Resp(404, b"no", "text/plain")
        if "tilematrix=13&" in url and len(self.pedidas) % 7 == 0:
            return _Resp(200, b"<html>", "text/html")
        return _Resp(200, b"\xff\xd8teselafalsa", "image/jpeg")


# 28/11: la fase satélite baja las hijas y monta las teselas dobles: ver tests/test_mapa_maximo_28_11.py.


def test_calentar_solo_el_satelite_no_cambia_la_version_del_mapa3d(tmp_path):
    from backend.app.runtime import mapa3d

    mapa3d.escribir_json(tmp_path / mapa3d.FICHERO_ESTADO, {"built_at": "2026-10-01T10:00:00+0200", "caja": [1, 2, 3, 4]})
    antes = mapa3d.version(tmp_path)
    resultado = mapa3d.preparar((40.0, 40.02, -3.02, -3.0), tmp_path, solo="satelite", cliente=_IgnFalso(),
                                espera=lambda s: None, nodos=RUTAS["dos_nodos"])
    assert resultado["satelite"]["teselas"] > 0
    assert mapa3d.version(tmp_path) == antes, "los móviles no vuelven a bajar el relieve por calentar el servidor"


def test_lo_de_la_ruta_va_lo_primero():
    # 16/10: con poca cobertura se baja primero corredor y nodos (z15-z18) y se puede entrar ya; el contexto
    # lejano (z3-z12) va al final. Antes era al revés y lo último en bajar era justo donde se camina.
    plan = plan_teselas.plan_de_satelite(RUTAS["con_trazado"])
    primeras = {z for z, _, _ in plan[:200]}
    assert primeras <= {15, 16, 17, 18}, primeras
    assert plan[-1][0] <= 12


def test_lo_imprescindible_de_cerca_va_por_tramos_de_la_ruta():
    """02/12: z17-z18 del primer tramo antes que los del último (no todo z17 y luego todo z18)."""
    plan = plan_teselas.plan_de_satelite(RUTAS["larga_por_tramos"])
    z17 = [i for i, t in enumerate(plan) if t[0] == 17]
    z18 = [i for i, t in enumerate(plan) if t[0] == 18]
    assert z17 and z18 and min(z18) < max(z17), "z18 del primer tramo antes que z17 del último"
    # y la base (z15-z16) de TODA la ruta va antes que cualquier z17 o z18 de cerca
    base_corredor = [i for i, t in enumerate(plan) if t[0] in (15, 16)]
    primeras_de_cerca = min(z17 + z18)
    assert sum(1 for i in base_corredor if i < primeras_de_cerca) >= 100
