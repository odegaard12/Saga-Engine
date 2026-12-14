"""14/12/2026 (iPhone, 6.12.55): «la foto esta debajo de mi personaje, tiene que estar puesta al lado; nunca pueden solaparse».

La foto de campo se hace donde el jugador esta de pie, asi que su retrato (o su cuerpo 3D) y la tarjeta caian en el mismo punto. Ahora es una chincheta
CON BRAZO: la PUNTA sigue en la coordenada (deriva 0 con cualquier zoom, giro e inclinacion, ver test_foto_de_campo_clavada_11_12.py) y la tarjeta cuelga
de ella por un tallo hacia una de 8 direcciones DE PANTALLA, la que menos tapa retratos, aros, cuerpos 3D y otras tarjetas (`elegirBrazos`), con
histeresis. Lo que se quito el 13/12 (la tarjeta desplazada en suelo segun el zoom: «la foto se mueve con el jugador») no vuelve: cambia QUE imagen
lleva la punta, no donde esta. Bancos reales (GPU=1 REAL=1): sim/playwright-bench/harness/mapa-jugador/foto_campo.py, foto_tapada.py, foto_fila.py.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
MAPA = RAIZ / "frontend" / "src" / "player" / "components" / "mapa"


def medir() -> dict:
    n = shutil.which("node")
    if not n or not (RAIZ / "frontend" / "node_modules" / "@maplibre").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([n, str(RAIZ / "tests" / "js" / "brazo_de_foto_14_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_la_tarjeta_elegida_no_tapa_ni_se_tapa_con_retrato_aro_o_cuerpo_cuando_hay_sitio():
    d = medir()
    # Solo el que disparo, o con un companion a 3 m, o 5 juntos a 1 m: 0 px de solape (retrato, aro y columna del cuerpo 3D) en z12-20 x 5 rumbos, 2D y 3D.
    for escena in ("solo", "par", "cerca"):
        for vista in ("2d", "3d"):
            assert d["solape"][f"{escena}-{vista}"]["peor_px"] == 0, (escena, vista, d["solape"])
    assert d["par_sin_hueco"]["sinLibre"] == 0, d["par_sin_hueco"]  # siempre hay una direccion libre
    # Un racimo de 6 en 3D no tiene hueco libre en todas las vistas: no se promete 0, pero el selector no se aparta mucho del optimo.
    assert d["solape"]["racimo-2d"]["peor_px"] < 3 and d["solape"]["racimo-3d"]["peor_px"] < 10, d["solape"]


def test_el_lado_elegido_no_parpadea_al_ampliar():
    d = medir()
    for vista, m in d["parpadeo"].items():
        assert m["cambios"] <= 2 and m["vueltas"] == 0, (vista, m)  # z12 -> z20 en pasos de 0,05


def test_varias_fotos_en_el_mismo_sitio_no_se_pisan_con_su_brazo():
    d = medir()
    assert all(v == 0 for v in d["abanico"].values()), d["abanico"]


def test_el_icono_lleva_la_punta_y_la_tarjeta_y_su_nombre_se_lee():
    d = medir()
    assert all(c["punta_dentro"] and c["tarjeta_dentro"] and c["centro_ok"] for c in d["cajas"]), d["cajas"]
    assert d["nombres"]["ida"] == {"id": "a-b", "d": 5} and d["nombres"]["mala"] is None and d["nombres"]["vieja"] is None


def test_la_foto_se_cablea_con_su_brazo_y_la_punta_no_se_mueve_por_zoom():
    e = (MAPA / "estilo.ts").read_text(encoding="utf-8")
    capa = e[e.index("id: CAPA_FOTOS,"):e.index("id: CAPA_FOTOS_GRUPO,")]
    assert "'icon-offset': DESPLAZAMIENTO_BRAZO_FOTO" in capa and "'step'" not in capa.split("'icon-opacity'")[0]
    a = (MAPA / "asientoDeSimbolos.ts").read_text(encoding="utf-8")
    assert "bajoElRetratoFotoPx" not in a  # nada de desplazar la tarjeta en el suelo
    m = (MAPA.parent / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "elegirBrazos(" in m and "mapa.on('move', alRepasarBrazos)" in m and "ajustarBrazosRef.current()" in m
    # El icono cambia de dirección sólo si el nuevo ya está registrado (sin fotograma en blanco): registrarIconoDeFoto.
    assert "registrarIconoDeFoto(mapa, iconoDeFoto(id, elegidas[i])" in m
    b = (MAPA / "brazoDeFoto.ts").read_text(encoding="utf-8")
    assert "export const HISTERESIS_BRAZO_PX" in b and "export const BRAZO_FOTO_PX = 100" in b
