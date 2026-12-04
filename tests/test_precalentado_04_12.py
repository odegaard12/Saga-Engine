# -*- coding: utf-8 -*-
"""04/12 (incidente 6.12.23): precalentado automático del mapa, teselas cacheables en el borde y barra de descarga honesta.

Tras desplegar, nadie había pedido los lotes de la versión nueva: el primer móvil los bajaba del origen por la subida de
casa y la barra parecía parada. Ahora el servidor los pide solo (token firmado de corta duración, sólo para el lote), las
teselas sueltas sin clave dan un 401 que Cloudflare no puede guardar, y la barra cuenta por bytes recibidos.
"""
import json
import os
import shutil
import subprocess
import tempfile
import threading
import time
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-precalentado-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.routers import public  # noqa: E402
from backend.app.runtime import plan_lotes, precalentado, teselas  # noqa: E402

RAIZ = Path(__file__).resolve().parents[1]
SECRETO = "secreto-de-prueba"
CLAVE_TRAZADO = "route_track"
TRAZADO_A = [[42.600 + i * 0.0004, -8.700 + i * 0.0005 + 0.0006 * (i % 7)] for i in range(100)]
TRAZADO_B = [[42.640 + i * 0.0003, -8.650 + i * 0.0007 - 0.0004 * (i % 5)] for i in range(100)]
RUTAS = {
    "un_nodo": [{"id": 1, "lat": 37.2, "lon": -6.9}],
    "larga": [
        {"id": 1, "lat": 42.600, "lon": -8.700, CLAVE_TRAZADO: TRAZADO_A},
        {"id": 2, "lat": 42.640, "lon": -8.650, CLAVE_TRAZADO: TRAZADO_B},
        {"id": 3, "lat": 42.670, "lon": -8.580},
    ],
}
VERSIONES = [("", "", ""), ("m3dabc", "", "tv1"), ("m3d", "ign1", "tv2")]


# ---------------------------------------------------------------------------
# Los lotes que calcula el servidor son los del móvil, byte a byte
# ---------------------------------------------------------------------------

@pytest.mark.skipif(
    shutil.which("node") is None or not (RAIZ / "frontend" / "node_modules" / "typescript").exists(),
    reason="hace falta Node y las dependencias del frontend",
)
@pytest.mark.parametrize("nombre", sorted(RUTAS))
def test_los_lotes_del_servidor_son_los_del_movil(nombre):
    for mapa3d, relieve, tv in VERSIONES:
        p = subprocess.run(
            ["node", str(RAIZ / "tests" / "js" / "lotes_del_plan_04_12.cjs")],
            input=json.dumps({"nodos": RUTAS[nombre], "mapa3d": mapa3d, "relieve": relieve, "teselas": tv}),
            capture_output=True, text=True, encoding="utf-8", timeout=180, cwd=RAIZ,
        )
        assert p.returncode == 0, p.stderr[-2000:]
        movil = json.loads(p.stdout)
        servidor = plan_lotes.urls_de_lotes(RUTAS[nombre], mapa3d, relieve, tv)
        assert len(servidor) > 1 and servidor == movil, (nombre, mapa3d, relieve, tv, len(servidor), len(movil))


def test_el_nombre_de_la_cache_del_movil_es_el_que_usa_el_servidor():
    fuente = (RAIZ / "frontend/src/player/offline/mapTileCache.ts").read_text(encoding="utf-8")
    assert "const TILE_CACHE_NAME = '%s'" % plan_lotes.TILE_CACHE_NAME in fuente


# ---------------------------------------------------------------------------
# El token: firmado, corto, sólo para el lote
# ---------------------------------------------------------------------------

def test_el_token_vale_poco_y_no_se_falsifica():
    ahora = 1_000_000.0
    t = precalentado.emitir_token(SECRETO, ahora)
    assert precalentado.token_valido(t, SECRETO, ahora + 5)
    assert not precalentado.token_valido(t, SECRETO, ahora + precalentado.VALE_S + 1), "caduca"
    assert not precalentado.token_valido(t, "otro-secreto", ahora + 5), "firmado con la clave del servidor"
    exp, _, firma = t.partition(".")
    assert not precalentado.token_valido("%d.%s" % (int(exp) + 1, firma), SECRETO, ahora + 5), "no se le puede alargar la vida"
    largo = precalentado.emitir_token(SECRETO, ahora, vale_s=86400)
    assert not precalentado.token_valido(largo, SECRETO, ahora), "un token de vida larga no vale aunque esté bien firmado"
    for basura in (None, "", "abc", "1.2.3", "x" * 200, "-5.zz"):
        assert not precalentado.token_valido(basura, SECRETO, ahora)


@pytest.fixture()
def con_clave(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(main, "enforce_player_rate_limit", lambda *a, **k: None)
    monkeypatch.setattr(main, "MISSION_AUTH_DB", str(tmp_path / "mission_auth.json"))
    monkeypatch.setattr(main, "MISSION_UNLOCK_ATTEMPTS", {})
    monkeypatch.setattr(teselas, "caja_de_la_mision", lambda: (42.0, 43.0, -9.0, -8.0))
    monkeypatch.setattr(teselas, "tesela_permitida", lambda z, x, y, caja: True)
    monkeypatch.setattr(main, "get_session_signing_secret", lambda: SECRETO)

    async def falsa(cliente, tipo, z, x, y):
        return (b"\x89PNG-bytes", "image/png")

    monkeypatch.setattr(public, "_tesela_para_lote", falsa)
    main.set_mission_password("clave-de-mision-123")
    try:
        yield TestClient(main.app)
    finally:
        main.set_mission_password("")


def test_el_token_abre_el_lote_por_get_y_nada_mas(con_clave):
    c = con_clave
    lote = "/api/teselas/lote/p1abc"
    cab = {precalentado.CABECERA: precalentado.emitir_token(SECRETO)}
    assert c.get(lote, params={"t": "/map-tiles/15/1/1.png"}).status_code == 401, "sin nada: la clave de misión"
    r = c.get(lote, params={"t": "/map-tiles/15/1/1.png"}, headers=cab)
    assert r.status_code == 200 and "set-cookie" not in r.headers
    assert r.headers["cloudflare-cdn-cache-control"] == "public, max-age=2592000"
    assert c.get(lote, params={"t": "/map-tiles/15/1/1.png"}, headers={precalentado.CABECERA: "1.abc"}).status_code == 401
    vieja = precalentado.emitir_token(SECRETO, time.time() - 3600)
    assert c.get(lote, params={"t": "/map-tiles/15/1/1.png"}, headers={precalentado.CABECERA: vieja}).status_code == 401
    # Sólo el lote: ni el resto de /api, ni el POST, ni las teselas sueltas.
    assert c.get("/api/config", headers=cab).status_code == 401
    assert c.post("/api/teselas/lote", json={"teselas": ["/map-tiles/15/1/1.png"]}, headers=cab).status_code == 401
    assert c.get("/map-tiles/15/1/1.png", headers=cab).status_code == 401
    # Ni por la query: no es un parámetro.
    assert c.get(lote, params={"t": "/map-tiles/15/1/1.png", "token": cab[precalentado.CABECERA]}).status_code == 401


# ---------------------------------------------------------------------------
# El trabajo: poca concurrencia, reanudable, con su estado
# ---------------------------------------------------------------------------

def _lotes(n):
    return ["/api/teselas/lote/pv?t=%d&f=webp" % i for i in range(n)]


def _fake(cf="HIT", fallar=lambda i: False, vivos=None, pico=None):
    cerrojo = threading.Lock()

    def pedir(base, ruta, token):
        assert base.startswith("https://") and precalentado.token_valido(token, SECRETO)
        i = int(ruta.split("t=")[1].split("&")[0])
        if vivos is not None:
            with cerrojo:
                vivos[0] += 1
                pico[0] = max(pico[0], vivos[0])
            time.sleep(0.01)
            with cerrojo:
                vivos[0] -= 1
        if fallar(i):
            return 502, {}, 0
        return 200, {"cf-cache-status": cf if not callable(cf) else cf(i), "x-saga-lote": "completo"}, 1000

    return pedir


def _ejecutar(tmp_path, lotes, **kw):
    kw.setdefault("reintentos_s", ())
    kw.setdefault("espera_entre_lotes_s", 0)
    kw.setdefault("veda", lambda: False)
    precalentado._PARAR.clear()
    return precalentado.ejecutar(str(tmp_path), "https://ejemplo.test", SECRETO, lotes, {"teselas": "tv"}, **kw)


def test_pide_todos_los_lotes_de_dos_en_dos_y_cuenta_hit_y_miss(tmp_path):
    vivos, pico = [0], [0]
    e = _ejecutar(tmp_path, _lotes(20), pedir=_fake(cf=lambda i: "MISS" if i < 8 else "HIT", vivos=vivos, pico=pico), concurrencia=2)
    assert e["estado"] == "completo" and e["hecho"] == 20 and e["total"] == 20
    assert (e["miss"], e["hit"], e["errores"], e["incompletos"]) == (8, 12, 0, 0) and e["bytes"] == 20000
    assert pico[0] <= 2, "poca concurrencia: no se llena la subida de casa"
    assert precalentado.estado_actual(str(tmp_path))["estado"] == "completo"


def test_si_se_reinicia_a_medias_sigue_donde_iba_y_si_ya_estaba_no_repite(tmp_path):
    lotes = _lotes(12)
    pedidos = []

    def corta(base, ruta, token):
        i = int(ruta.split("t=")[1].split("&")[0])
        pedidos.append(i)
        return (502, {}, 0) if i >= 5 else (200, {"cf-cache-status": "MISS", "x-saga-lote": "completo"}, 10)

    e = _ejecutar(tmp_path, lotes, pedir=corta, concurrencia=1)
    assert e["estado"] == "error" and e["hecho"] == 5 and e["errores"] >= 1
    pedidos.clear()
    e = _ejecutar(tmp_path, lotes, pedir=_fake(), concurrencia=1)
    assert e["estado"] == "completo" and e["retomado"] is True and e["hecho"] == 12
    seguidos = precalentado._leer_estado(str(tmp_path))
    assert seguidos["miss"] == 5 and seguidos["hit"] == 7, "suma lo de las dos vueltas"
    visto = []
    e = _ejecutar(tmp_path, lotes, pedir=lambda *a: visto.append(a) or (200, {}, 0), concurrencia=1)
    assert visto == [] and e["estado"] == "completo", "ya completo: no pide nada"
    # Otra versión (otro primer lote): empieza de cero.
    e = _ejecutar(tmp_path, ["/api/teselas/lote/otra?t=0&f=webp"] + lotes[1:], pedir=_fake(), concurrencia=1)
    assert e["retomado"] is False


def test_un_lote_incompleto_se_cuenta_y_los_errores_seguidos_paran(tmp_path):
    def sin_completar(base, ruta, token):
        return 200, {"cf-cache-status": "DYNAMIC", "x-saga-lote": "incompleto"}, 5

    e = _ejecutar(tmp_path, _lotes(3), pedir=sin_completar, concurrencia=1)
    assert e["incompletos"] == 3 and e["otros"] == 3 and e["estado"] == "completo"
    (tmp_path / "otro").mkdir()
    e = _ejecutar(tmp_path / "otro", _lotes(40), pedir=_fake(fallar=lambda i: True), concurrencia=2)
    assert e["estado"] == "error" and e["hecho"] == 0 and e["errores"] <= 12, "tras 10 fallos seguidos no insiste"


def test_la_veda_de_las_17_30_a_las_18_35():
    from datetime import datetime

    assert precalentado.en_veda(datetime(2026, 12, 4, 17, 30)) and precalentado.en_veda(datetime(2026, 12, 4, 18, 34))
    assert not precalentado.en_veda(datetime(2026, 12, 4, 17, 29)) and not precalentado.en_veda(datetime(2026, 12, 4, 18, 35))


def test_sin_direccion_publica_no_arranca_y_el_panel_lo_ve(monkeypatch, tmp_path):
    monkeypatch.delenv("SAGA_PRECALENTADO_URL", raising=False)
    assert precalentado.arrancar() is False
    monkeypatch.setenv("SAGA_PRECALENTADO_URL", "http://no-es-https.test")
    assert precalentado.arrancar() is False, "sólo por https"
    c = TestClient(main.app)
    assert c.get("/api/admin/mapa/precalentado").status_code in (401, 403), "sólo el panel mira el estado"


def test_el_estado_del_panel_sale_del_disco_si_no_ha_corrido(tmp_path):
    precalentado._ESTADO.clear()
    precalentado._ESTADO.update({"estado": "desactivado"})
    precalentado._guardar_estado(str(tmp_path), {"estado": "completo", "hecho": 3, "total": 3})
    assert precalentado.estado_actual(str(tmp_path))["estado"] == "completo"


# ---------------------------------------------------------------------------
# Teselas sueltas cacheables sin envenenar la caché
# ---------------------------------------------------------------------------

def test_una_tesela_de_verdad_se_puede_guardar_en_el_borde_un_rato_y_se_apaga(monkeypatch):
    monkeypatch.delenv("SAGA_TESELAS_EN_BORDE_S", raising=False)
    assert public._cdn_de_teselas() == "public, max-age=21600"
    monkeypatch.setenv("SAGA_TESELAS_EN_BORDE_S", "0")
    assert public._cdn_de_teselas() == "no-store"
    monkeypatch.setenv("SAGA_TESELAS_EN_BORDE_S", "basura")
    assert public._cdn_de_teselas() == "public, max-age=21600"


def test_el_401_de_sin_clave_nunca_es_guardable():
    r = public._respuesta_sin_clave()
    assert r.status_code == 401 and r.headers["cache-control"] == "no-store" and r.headers["cdn-cache-control"] == "no-store"
    fuente = (RAIZ / "backend/app/routers/public.py").read_text(encoding="utf-8")
    assert "_respuesta_en_blanco(relieve=False, sin_clave=True)" not in fuente and "_respuesta_en_blanco(relieve=True, sin_clave=True)" not in fuente


def test_el_servicio_de_teselas_manda_cdn_cache_solo_en_las_de_verdad(monkeypatch, tmp_path):
    from backend.app.runtime import teselas as _t

    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(_t, "caja_de_la_mision", lambda: (42.0, 43.0, -9.0, -8.0))
    monkeypatch.setattr(public, "_RITMO_TESELAS", {})
    z, (x, y) = 15, _t.tesela_de(42.5, -8.5, 15)
    carpeta = tmp_path / "tile_cache_pnoa" / str(z) / str(x)
    carpeta.mkdir(parents=True)
    (carpeta / ("%d.bin" % y)).write_bytes(b"\xff\xd8JPEG" + b"x" * 3000)
    (carpeta / ("%d.ct" % y)).write_text("image/jpeg")
    c = TestClient(main.app)
    real = c.get("/map-tiles/%d/%d/%d.png" % (z, x, y))
    assert real.status_code == 200 and real.headers["cdn-cache-control"] == "public, max-age=21600"
    fuera = c.get("/map-tiles/15/1/1.png")
    assert fuera.status_code == 200 and fuera.headers["cdn-cache-control"] == "no-store" and fuera.headers["x-saga-tesela"] == "fuera-de-zona"
