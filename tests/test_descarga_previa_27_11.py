# -*- coding: utf-8 -*-
"""27/11: «que puedan entrar y descargar el juego días antes».

Lo que se prepara días antes (la cortina de antes de la salida y «Prepararse») no puede:
- arrancar el reloj del jugador (ni el total ni el del primer nodo),
- dejar en el servidor dónde estaba quien se preparó (en casa),
- ni perderse con un despliegue entre medias (el mapa guardado vive en su propia caché).
"""
import os
import re
import tempfile
import uuid
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-previa-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
SW = (RAIZ / "frontend" / "public" / "sw.js").read_text(encoding="utf-8")
UNO = "PLAYER 1"
DIA = 24 * 3600 * 1000


def _iso(delta):
    return (datetime.now(timezone.utc) + delta).isoformat()


def _cliente():
    c = TestClient(main.app)
    main.clear_player_rate_limits()
    assert c.get(f"/api/game/{UNO.replace(' ', '%20')}").status_code == 200
    return c


def _latido(c, lat=40.5, lon=-3.5):
    main.HEARTBEAT_LAST_SEEN_BY_KEY.clear()
    return c.post("/api/heartbeat", json={"user": UNO, "lat": lat, "lon": lon, "accuracy": 8, "gps_status": "ok"})


@pytest.fixture
def antes_de_la_salida(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path, launch_at=_iso(timedelta(days=3)), user=UNO)
    return _cliente()


def test_el_latido_de_antes_de_la_salida_no_guarda_donde_esta(antes_de_la_salida):
    r = _latido(antes_de_la_salida)
    assert r.status_code == 200, r.text
    posicion = main.get_live_position(UNO) or {}
    assert posicion.get("lat") is None and posicion.get("lon") is None, "quien prepara el móvil en casa deja su casa en el servidor"
    assert posicion.get("last_seen"), "el latido sigue contando como conectado (trae la tabla del grupo)"


def test_prepararse_no_arranca_el_reloj(antes_de_la_salida):
    c = antes_de_la_salida
    _latido(c)  # dentro del radio del primer nodo, tres días antes
    r = c.post("/api/advance", json={"user": UNO, "code": "OK", "level_before": 0})
    assert r.json().get("reason") == "mission_not_started_yet"
    # La cola sin cobertura tampoco: el avance queda «failed» (se reintenta solo el día de la salida).
    ev = {"client_event_id": f"previa-{uuid.uuid4().hex[:8]}", "type": "node_completed", "node_id": "101",
          "payload": {"code": "OK", "level_before": 0, "level_after": 1, "local_created_at": _iso(timedelta(0))}}
    s = c.post("/api/events/sync", json={"user": UNO, "events": [ev]}).json()
    assert s["events"][0]["status"] == "failed" and s["events"][0]["error"] == "mission_not_started_yet"
    entrada = main.load_player_timers().get(UNO) or {}
    assert not entrada.get("started_at"), "el reloj total arrancó días antes de la salida"
    assert not (entrada.get("llegadas") or {}), "la llegada al primer nodo de días antes cuenta para su tiempo"
    assert main.get_player_progress_level(UNO, 0) == 0


def test_lo_abierto_dias_antes_no_cuenta_el_dia_de_la_salida(monkeypatch, tmp_path):
    """Abrió el primer nodo al prepararse (hace 3 días); la salida fue hace 10 min: su tiempo es de 10 min, no de 3 días."""
    preparar_mision(monkeypatch, tmp_path, launch_at=_iso(-timedelta(minutes=10)), user=UNO)
    c = _cliente()
    abierto = {"client_event_id": f"abre-{uuid.uuid4().hex[:8]}", "type": "node_opened", "node_id": "101",
               "payload": {"local_created_at": _iso(-timedelta(days=3))}}
    assert c.post("/api/events/sync", json={"user": UNO, "events": [abierto]}).status_code == 200
    _latido(c)
    r = c.post("/api/advance", json={"user": UNO, "code": "OK", "level_before": 0}).json()
    assert r.get("status") == "ok", r
    entrada = main.load_player_timers().get(UNO) or {}
    nodo = int((entrada.get("stage_times_ms") or {}).get("0") or 0)
    assert 0 < nodo <= 11 * 60 * 1000, f"el primer nodo cuenta {nodo / DIA:.1f} días"


def test_el_mapa_guardado_sobrevive_a_un_despliegue():
    """Un sw.js nuevo (cada despliegue) sólo borra cachés de teselas con OTRO nombre; la suya, nunca."""
    activar = SW[SW.index("self.addEventListener('activate'"):SW.index("self.addEventListener('message'")]
    assert "key.startsWith('saga-route-tile-coverage-') && key !== TILE_CACHE_NAME" in activar
    instalar = SW[SW.index("self.addEventListener('install'"):SW.index("async function mudarCachesViejas")]
    assert "TILE_CACHE_NAME" not in instalar, "la instalación de un worker nuevo no toca el mapa"
    # Y sin caducidad: las teselas son «primero lo guardado» (ni fecha ni max-age que las descarte a los días).
    cache_first = SW[SW.index("async function customCacheFirst"):SW.index("async function edificiosRedPrimero")]
    assert not re.search(r"Date\.now|max-age|maxAge|expir", cache_first)


def test_el_nombre_de_la_cache_del_mapa_es_el_mismo_en_la_app_y_en_el_worker():
    """Si el worker estrenase nombre sin que la app lo supiera, el día de la salida el mapa «no está» y se vuelve a bajar."""
    nombre = re.search(r"const TILE_CACHE_NAME = '([^']+)'", SW).group(1)
    app = (RAIZ / "frontend" / "src" / "player" / "offline" / "mapTileCache.ts").read_text(encoding="utf-8")
    assert nombre in app


def test_la_cortina_dice_listo_solo_con_el_interruptor(monkeypatch):
    original = main.load_config
    monkeypatch.setattr(main, "load_config", lambda: {**original(), "aviso_listo_para_el_dia": True})
    assert TestClient(main.app).get("/api/config").json()["aviso_listo_para_el_dia"] is True
    monkeypatch.setattr(main, "load_config", lambda: {**original(), "aviso_listo_para_el_dia": "sí"})
    assert TestClient(main.app).get("/api/config").json()["aviso_listo_para_el_dia"] is False


# ---------------------------------------------------------------------------
# La simulación con la plantilla de verdad (sim/ensayo/run.py --plantilla)
# ---------------------------------------------------------------------------

def test_la_simulacion_lee_la_exportacion_sin_nombres(monkeypatch, tmp_path):
    import sys

    sys.path.insert(0, str(RAIZ / "sim" / "ensayo"))
    import mision
    from backend.app.runtime import exportar_partida

    preparar_mision(monkeypatch, tmp_path, user="Xogadora Proba")
    main.save_stages(main.STAGES_DB, mision.ruta_tipica(1))
    perfiles = [{"id": f"Nome Real {i}", "display_name": f"Nome Real {i}", "mode": "solo", "members": []} for i in range(15)]
    con = main.load_config
    monkeypatch.setattr(main, "load_config", lambda: {**con(), "player_profiles": perfiles,
                                                     "players": [p["id"] for p in perfiles]})
    zip_real = tmp_path / "real.zip"
    exportar_partida.generar(main, str(zip_real), anonimizar=False)
    etapas, modos = mision.desde_exportacion(zip_real)
    assert len(modos) == 15 and len(etapas) == len(main.load_stages(main.STAGES_DB))
    assert "Nome Real" not in repr(modos)
    zip_anonimo = tmp_path / "anonimo.zip"
    exportar_partida.generar(main, str(zip_anonimo), anonimizar=True)
    with zipfile.ZipFile(zip_anonimo) as z:
        assert "config_mision.json" in z.namelist()
    with pytest.raises(SystemExit, match="anonimizar=0"):
        mision.desde_exportacion(zip_anonimo)


def test_la_ruta_tipica_es_la_de_verdad():
    import sys

    sys.path.insert(0, str(RAIZ / "sim" / "ensayo"))
    import mision

    t = mision.ruta_tipica(3)
    assert len(t) == 10 and all(e["radius"] == 50 for e in t)
    assert {e["entry_mode"] for e in t} == {"gps", "free"}
    assert any(e.get("qr_payload") for e in t) and any(e.get("physical_item_id") for e in t)
    tramos = [((a["lat"] - b["lat"]) ** 2 + ((a["lon"] - b["lon"]) * 0.76) ** 2) ** 0.5 * 111_320 for a, b in zip(t, t[1:])]
    assert all(70 <= m <= 170 for m in tramos), tramos
