# -*- coding: utf-8 -*-
"""02/12: la descarga previa, más rápida sin tocar lo que baja.

El servidor lee de su disco las teselas dobles y el relieve en WebP de un lote en bloque (un salto de hilo por ocho
teselas, sin abrir el `.ct` ni mirar `exists()`) y arma una sola vez los lotes que piden quince móviles a la vez; el móvil
guarda sin la copia de `slice`, reutiliza la cuenta de lo ya guardado de la comprobación y reanuda con los lotes del plan. Aquí, lo que no puede cambiar: los bytes y los tipos de cada tesela y el estado «completo».
"""
import json
import os
import shutil
import struct
import subprocess
import tempfile
import time
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-descarga-0212-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.routers import public  # noqa: E402
from backend.app.runtime import teselas  # noqa: E402

RAIZ = Path(__file__).resolve().parents[1]
CAJA = (42.0, 43.0, -4.0, -3.0)


def _escribir(base: Path, z, x, y, datos: bytes, tipo: str | None):
    carpeta = base / str(z) / str(x)
    carpeta.mkdir(parents=True, exist_ok=True)
    (carpeta / f"{y}.bin").write_bytes(datos)
    if tipo is not None:
        (carpeta / f"{y}.ct").write_text(tipo)


def _teselas_del_lote(cuerpo: bytes):
    """[(ruta, tipo, bytes)] de un lote SAGT."""
    assert cuerpo[:4] == b"SAGT"
    n = struct.unpack_from("<I", cuerpo, 4)[0]
    o, salida = 8, []
    for _ in range(n):
        (lr,) = struct.unpack_from("<H", cuerpo, o)
        ruta = cuerpo[o + 2 : o + 2 + lr].decode()
        o += 2 + lr
        (lt,) = struct.unpack_from("<H", cuerpo, o)
        tipo = cuerpo[o + 2 : o + 2 + lt].decode()
        o += 2 + lt
        (ld,) = struct.unpack_from("<I", cuerpo, o)
        salida.append((ruta, tipo, cuerpo[o + 4 : o + 4 + ld]))
        o += 4 + ld
    return salida


def test_leer_de_cache_devuelve_bytes_y_tipo_y_es_none_si_no_hay_o_esta_vacia(tmp_path):
    _escribir(tmp_path, 1, 2, 3, b"JPEGDATA", "image/webp")
    assert teselas.leer_de_cache(tmp_path / "1/2/3.bin", tmp_path / "1/2/3.ct", "image/jpeg") == (b"JPEGDATA", "image/webp")
    assert teselas.leer_de_cache(tmp_path / "1/2/9.bin", tmp_path / "1/2/9.ct", "image/jpeg") is None
    _escribir(tmp_path, 1, 2, 4, b"", "image/jpeg")
    assert teselas.leer_de_cache(tmp_path / "1/2/4.bin", tmp_path / "1/2/4.ct", "image/jpeg") is None
    _escribir(tmp_path, 1, 2, 5, b"X", None)  # sin `.ct`: el tipo por defecto
    assert teselas.leer_de_cache(tmp_path / "1/2/5.bin", tmp_path / "1/2/5.ct", "image/jpeg") == (b"X", "image/jpeg")


def test_leer_de_cache_sin_ct_no_abre_el_tipo(tmp_path):
    _escribir(tmp_path, 1, 2, 3, b"A", "image/png")
    assert teselas.leer_de_cache(tmp_path / "1/2/3.bin", None, "image/jpeg") == (b"A", "image/jpeg")


def test_leer_de_cache_renueva_el_uso_de_una_tesela_vieja(tmp_path):
    _escribir(tmp_path, 1, 2, 3, b"A", "image/png")
    ruta = tmp_path / "1/2/3.bin"
    vieja = time.time() - 2 * 3600
    os.utime(ruta, (vieja, vieja))
    teselas.leer_de_cache(ruta, tmp_path / "1/2/3.ct", "image/png")
    assert time.time() - ruta.stat().st_mtime < 600


def test_leer_varias_de_cache_conserva_el_orden_y_los_huecos(tmp_path):
    _escribir(tmp_path, 1, 0, 0, b"A", "image/jpeg")
    _escribir(tmp_path, 1, 0, 2, b"C", "image/jpeg")
    pares = [(tmp_path / f"1/0/{y}.bin", tmp_path / f"1/0/{y}.ct", "image/jpeg") for y in range(3)]
    assert teselas.leer_varias_de_cache(pares) == [(b"A", "image/jpeg"), None, (b"C", "image/jpeg")]


@pytest.fixture()
def con_disco(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(main, "enforce_player_rate_limit", lambda *a, **k: None)
    monkeypatch.setattr(public._teselas, "caja_de_la_mision", lambda: CAJA)
    monkeypatch.setattr(public._teselas, "tesela_permitida", lambda z, x, y, caja: True)
    llamadas = []

    async def por_el_camino_largo(cliente, tipo, z, x, y):
        llamadas.append((tipo, z, x, y))
        return (b"LARGO", "image/jpeg")

    monkeypatch.setattr(public, "_tesela_para_lote", por_el_camino_largo)
    return TestClient(main.app), tmp_path, llamadas


def test_un_lote_de_dobles_y_relieve_webp_sale_del_disco_sin_el_camino_largo(con_disco):
    c, base, llamadas = con_disco
    rutas = []
    for i in range(20):
        _escribir(base / "tile_cache_2x", 15, 100, 200 + i, b"J%d" % i * 50, "image/jpeg")
        rutas.append(f"/map-tiles/2x/15/100/{200 + i}.png")
    _escribir(base / public._teselas.CARPETA_RELIEVE_WEBP, 12, 50, 60, b"W" * 40, "image/webp")
    rutas.append("/dem-tiles/12/50/60.png?v=abc")
    r = c.get("/api/teselas/lote/p1abc", params={"t": ",".join(rutas), "f": "webp"})
    assert r.status_code == 200 and r.headers["x-saga-lote"] == "completo"
    assert llamadas == [], "todo estaba en el disco: ni una vuelta por el origen"
    sale = _teselas_del_lote(r.content)
    assert [s[0] for s in sale] == rutas
    assert sale[0][1:] == ("image/jpeg", b"J0" * 50)
    assert sale[7][2] == b"J7" * 50
    assert sale[-1][1:] == ("image/webp", b"W" * 40)


def test_lo_que_no_esta_en_el_disco_sigue_su_camino_de_siempre(con_disco):
    c, base, llamadas = con_disco
    _escribir(base / "tile_cache_2x", 15, 100, 200, b"EN-DISCO", "image/jpeg")
    rutas = ["/map-tiles/2x/15/100/200.png", "/map-tiles/2x/15/100/201.png"]
    r = c.get("/api/teselas/lote/p1abc", params={"t": ",".join(rutas)})
    sale = _teselas_del_lote(r.content)
    assert sale[0][2] == b"EN-DISCO" and sale[1][2] == b"LARGO"
    assert llamadas == [("map-tiles/2x", 15, 100, 201)]


def test_sin_webp_pedido_el_relieve_no_toma_el_atajo(con_disco):
    c, base, llamadas = con_disco
    _escribir(base / public._teselas.CARPETA_RELIEVE_WEBP, 12, 50, 60, b"W", "image/webp")
    c.get("/api/teselas/lote/p1abc", params={"t": "/dem-tiles/12/50/60.png"})  # móviles de antes: PNG
    assert llamadas == [("dem-tiles", 12, 50, 60)]


def test_un_fichero_vacio_en_disco_sigue_el_camino_largo(con_disco):
    c, base, llamadas = con_disco
    _escribir(base / "tile_cache_2x", 15, 100, 200, b"", "image/jpeg")  # una escritura vieja a medias
    r = c.get("/api/teselas/lote/p1abc", params={"t": "/map-tiles/2x/15/100/200.png"})
    assert _teselas_del_lote(r.content)[0][2] == b"LARGO" and len(llamadas) == 1


def test_el_movil_guarda_sin_copiar_cada_tesela_y_reutiliza_la_cuenta():
    fuente = (RAIZ / "frontend/src/player/offline/mapTileCache.ts").read_text(encoding="utf-8")
    assert "new Uint8Array(buffer, inicio, largo)" in fuente and "buffer.slice(inicio" not in fuente
    assert "cuentaRecordada(urls) ??" in fuente and "recordarCuenta(plan.urls, guardadas)" in fuente


def test_el_movil_guarda_cada_tesela_una_vez_y_cuenta_lo_guardado_una_sola_vez():
    node = shutil.which("node")
    if not node:
        pytest.skip("node no está disponible")
    p = subprocess.run(
        [node, str(RAIZ / "tests" / "js" / "descarga_02_12.cjs")],
        cwd=str(RAIZ), capture_output=True, text=True, encoding="utf-8", timeout=240,
    )
    assert p.returncode == 0, p.stderr[-2000:]
    r = json.loads(p.stdout.strip().splitlines()[-1])
    for caso in (r["sola"], r["conCuenta"]):
        assert caso["completo"] and caso["guardadas"] >= caso["requested"], "todas las teselas del plan quedan guardadas"
        assert caso["tipo"] == "image/png" and caso["bytes"] is True, "con su tipo y sus bytes, sin la copia de `slice`"
        # 31/12: las de un lote a la vez (eran una a una): en el motor de Safari, 120 piezas de 916 a 47 ms.
        assert 4 < caso["maxPuts"] <= 4 * 120, "las de un lote a la vez, y cuatro lotes como mucho"
        assert caso["puts"] == caso["guardadas"], "cada tesela se guarda una sola vez"
    assert r["sola"]["consultasDeLaDescarga"] == r["sola"]["requested"] + 1, "sin comprobación previa, la descarga cuenta"
    assert r["conCuenta"]["consultasDeLaDescarga"] <= 1, "tras la comprobación, la descarga reutiliza su cuenta"
    assert r["conCuenta"]["consultasTotales"] == r["sola"]["consultasTotales"], "una sola pasada de consultas"


def test_quince_moviles_que_piden_el_mismo_lote_a_la_vez_lo_arman_una_sola_vez(monkeypatch):
    import asyncio

    armados = []

    async def armar(request, lista, relieve_webp=False, el_panel_sale_de_la_zona=True):
        armados.append((tuple(lista), relieve_webp, el_panel_sale_de_la_zona))
        await asyncio.sleep(0.05)
        return b"SAGT-lote", True

    monkeypatch.setattr(public, "_lote_de_teselas", armar)

    async def todos():
        misma = ["/map-tiles/2x/15/1/1.png", "/map-tiles/2x/15/2/1.png"]
        otra = ["/map-tiles/2x/15/3/1.png"]
        return await asyncio.gather(
            *[public._lote_una_vez(None, misma, True) for _ in range(15)],
            public._lote_una_vez(None, misma, False),  # otro formato del relieve: otro lote
            public._lote_una_vez(None, otra, True),
        )

    salida = asyncio.run(todos())
    assert salida == [(b"SAGT-lote", True)] * 17
    assert len(armados) == 3 and all(a[2] is False for a in armados), "el GET cacheable nunca deja pasar al panel fuera de la zona"
    assert public._LOTES_EN_CURSO == {}, "en cuanto acaba se olvida: no guarda nada"


def test_si_el_lote_compartido_falla_todos_los_que_esperaban_lo_ven_y_se_olvida(monkeypatch):
    import asyncio

    from fastapi import HTTPException

    async def revienta(request, lista, **_):
        await asyncio.sleep(0.02)
        raise HTTPException(status_code=400, detail="x")

    monkeypatch.setattr(public, "_lote_de_teselas", revienta)

    async def todos():
        return await asyncio.gather(*[public._lote_una_vez(None, ["/a"], False) for _ in range(3)], return_exceptions=True)

    assert all(isinstance(r, HTTPException) for r in asyncio.run(todos()))
    assert public._LOTES_EN_CURSO == {}


def test_al_reanudar_los_lotes_que_salen_son_los_del_plan_y_no_repite_lo_guardado():
    node = shutil.which("node")
    if not node:
        pytest.skip("node no está disponible")
    p = subprocess.run(
        [node, str(RAIZ / "tests" / "js" / "descarga_02_12.cjs")],
        cwd=str(RAIZ), capture_output=True, text=True, encoding="utf-8", timeout=240,
    )
    assert p.returncode == 0, p.stderr[-2000:]
    r = json.loads(p.stdout.strip().splitlines()[-1])["reanuda"]
    assert r["completo"] and r["pedidasQueYaEstaban"] == 0, "baja lo que falta y nada de lo guardado"
    # Con la lista de lo que faltaba partida de nuevo en 30, la dirección de CADA lote se corría y ninguno coincidía con
    # los que Cloudflare ya tiene (medido: 0 de 105). Ahora sólo el lote que quedó a medias sale distinto.
    assert r["canonicos"] >= r["lotesPedidos"] - 2 and r["lotesPedidos"] <= r["lotesDelPlan"]
