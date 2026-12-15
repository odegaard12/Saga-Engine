# -*- coding: utf-8 -*-
"""16/12: los carteles 3D de las fotos. Cada foto de la partida era un cartel (textura 512x384, 3 mallas sin recorte) colocado y
proyectado en cada fotograma aunque estuviera a kilómetros, y al desmontar no se soltaba nada. Y MapLibre 6.10 da cota 0 (no null)
sin tesela de relieve: un cartel sin cota quedaba a 0 m, visible y tocable (zona fantasma)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "three").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "carteles_cerca_y_cota_16_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_el_cero_del_relieve_solo_vale_a_la_vista_y_repetido(r):
    assert r["ceroFuera"] == [None] * 4, "fuera de la vista un 0 es tesela sin cargar"
    assert r["ceroDentro"] == [None, None, None, 0], "a la vista, 0 repetido 1,5 s es nivel del mar"
    assert r["real"] == 42.5 and r["sinRelieve"] is None


def test_los_carteles_lejanos_ni_se_calculan(r):
    assert "errorAlCargar" not in r
    assert r["sinCota"]["claves"] == ["cerca", "medio"], "los de 2-6 km fuera"
    # Con cota, sólo los dos cercanos consultan el relieve (antes, los 42 en cada medio segundo).
    assert r["conCota"]["visibles"] == 2 and r["conCota"]["consultasPorFotograma"] <= 2


def test_sin_cota_el_cartel_ni_se_pinta_ni_se_toca(r):
    s = r["sinCota"]
    assert s["hay"] is False and s["visibles"] == 0 and s["zona"] is None
    assert s["tocado"] is None and s["tocadoCentroPantalla"] is None
    c = r["conCota"]
    assert c["hay"] is True and c["tocado"] == "cerca"
    assert r["trasCeroSuelto"] == {"visibles": 2, "tocado": "cerca"}, "un 0 suelto no tira la cota ya sabida"


def test_al_desmontar_se_suelta_todo(r):
    l = r["liberar"]
    assert l is not None
    # 2 texturas y 2 materiales de foto + poste y sombra + placa, poste y sombra.
    assert l["texturas"] >= 2 and l["materiales"] >= 4 and l["geometrias"] >= 3 and l["hijos"] == 0
    mapa = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8")
    i = mapa.index("const quitar = capaNodos.anadirComplemento(carteles)")
    assert "carteles.liberar()" in mapa[i:i + 200]


def test_los_cuerpos_no_se_creen_el_cero_y_al_lejano_se_le_vuelve_a_pedir():
    c = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8-sig")
    # Ninguna cota de un jugador sale ya del `queryTerrainElevation` crudo (su 0 sin tesela se quedaba para siempre).
    assert "queryTerrainElevation({ lng: j.lon, lat: j.lat })" not in c
    assert c.count("cotaDelRelieve(ctx.mapa, j.lon, j.lat, e, ctx.ahora, vista)") == 3
    # Antes de mirar si se ve (también a quien no se pinta), cada COTA_LEJANA_MS aunque ya tenga una.
    previa = c.index("if (e && ctx.conTerreno && ctx.ahora - e.elevacionEn > (Number.isFinite(e.elevacion) ? COTA_LEJANA_MS : 250)) {")
    assert previa < c.index("const cotaProvisional = ")
    assert "const COTA_LEJANA_MS = 2000" in c
