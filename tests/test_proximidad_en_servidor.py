# -*- coding: utf-8 -*-
"""Proximidad al nodo comprobada en el SERVIDOR (5.49).

Regla (ver backend/app/runtime/proximidad.py):
- tolerancia = radio + precisión (15..100 m, 50 si no la hay) + 40 m;
- modo prueba y rescate sin GPS pasan SIEMPRE, con nota neutra por nodo;
- 24/11 tarde: con el interruptor, el rescate DECLARADO (`rescate_gps` o muestras simuladas) pasa y queda la sospecha
  `proximity_no_gps_rescue`; el «OK» sin posición ni marca se rechaza;
- lejos con GPS real: sospecha, nunca bloqueo... salvo con el interruptor
  `require_server_proximity` encendido, y sólo si la precisión es fiable.
"""
import pytest
import os
import tempfile
import time

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-proximidad-"))

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.routers import game as game_router  # noqa: E402
from backend.app.runtime import proximidad  # noqa: E402
from backend.app.storage.json_store import save_json  # noqa: E402
from backend.app.storage.runtime_store import save_stages  # noqa: E402

LAT, LON = 40.400, -3.700
CERCA = (LAT + 0.0005, LON)  # ~55 m: dentro de 40 + 15 + 40
LEJOS = (LAT + 0.01, LON)  # ~1,1 km


def _mision(entry_mode="gps"):
    save_stages(
        main.STAGES_DB,
        [
            {
                "id": "p0",
                "title": "Nodo 0",
                "lat": LAT,
                "lon": LON,
                "radius": 40,
                "entry_mode": entry_mode,
                "type": "signal_hunt",
                "config": {"game_id": "spark_radar", "success_code": "CLAVE7"},
            },
            {
                "id": "p1",
                "title": "Nodo 1",
                "lat": LAT,
                "lon": LON + 0.01,
                "radius": 40,
                "type": "signal_hunt",
                "config": {"game_id": "spark_radar"},
            },
        ],
    )


def _limpiar(usuario):
    save_json(main.ANTI_CHEAT_DB, {})
    save_json(main.MANUAL_POSITION_NOTICE_DB, {})
    main.set_player_progress_level(usuario, 0)
    main.clear_live_position(usuario)


def _cliente(monkeypatch, exigir=False):
    monkeypatch.setattr(main, "require_player_session", lambda *a, **k: None)
    monkeypatch.setattr(main, "enforce_player_rate_limit", lambda *a, **k: None)
    original = main.load_config

    def _config():
        cfg = dict(original())
        cfg["require_server_proximity"] = exigir
        return cfg

    monkeypatch.setattr(main, "load_config", _config)
    app = FastAPI()
    app.include_router(game_router.router)
    return TestClient(app)


def _gps(punto, acc=10, src="real"):
    return {"t": int(time.time() * 1000), "lat": punto[0], "lon": punto[1], "acc": acc, "src": src}


def _avanzar(cliente, usuario, gps=None, code="OK", manual=False):
    # 4/12: lo que manda un móvil de ahora al ganar Chispas (sin ello el avance queda dudoso).
    evidencia = {"v": 1, "via": "juego", "aciertos": 25, "fallos": 0, "ms": 40000}
    if gps is not None:
        evidencia["gps"] = gps
    return cliente.post(
        "/api/advance",
        json={"user": usuario, "code": code, "manual": manual, "level_before": 0, "time_spent_ms": 20000, "evidence": evidencia},
    ).json()


def _notas(usuario):
    return main.list_anti_cheat_suspicions(usuario).get(usuario) or []


def _motivos(usuario):
    return [n["reason"] for n in _notas(usuario)]


# --- Por defecto: anota, no bloquea --------------------------------------------


def test_cerca_avanza_sin_nada_que_anotar(monkeypatch):
    cliente = _cliente(monkeypatch)
    _mision()
    _limpiar("ProxCerca")
    r = _avanzar(cliente, "ProxCerca", [_gps(CERCA)])
    assert r["status"] == "ok" and r["level"] == 1
    assert not [m for m in _motivos("ProxCerca") if m.startswith("proximity_")]


def test_lejos_se_anota_pero_avanza(monkeypatch):
    cliente = _cliente(monkeypatch)
    _mision()
    _limpiar("ProxLejos")
    r = _avanzar(cliente, "ProxLejos", [_gps(LEJOS)])
    assert r["status"] == "ok", "por defecto NUNCA bloquea"
    assert main.get_player_progress_level("ProxLejos", 0) == 1
    nota = [n for n in _notas("ProxLejos") if n["reason"] == proximidad.RAZON_LEJOS][0]
    assert nota["severity"] == "suspicion"
    assert nota["evidence"]["distancia_minima_m"] > 1000
    assert nota["evidence"]["bloqueado"] is False
    assert "lat" not in nota["evidence"] and "lon" not in nota["evidence"], "sin coordenadas de nadie"


def test_basta_una_muestra_cerca(monkeypatch):
    cliente = _cliente(monkeypatch)
    _mision()
    _limpiar("ProxMezcla")
    r = _avanzar(cliente, "ProxMezcla", [_gps(LEJOS), _gps(CERCA)])
    assert r["status"] == "ok"
    assert proximidad.RAZON_LEJOS not in _motivos("ProxMezcla")


def test_la_posicion_en_vivo_reciente_cuenta(monkeypatch):
    cliente = _cliente(monkeypatch)
    _mision()
    _limpiar("ProxVivo")
    main.upsert_live_position_for_user(
        "ProxVivo", {"lat": CERCA[0], "lon": CERCA[1], "accuracy": 8, "last_seen": int(time.time())}
    )
    r = _avanzar(cliente, "ProxVivo", [])
    assert r["status"] == "ok"
    assert not [m for m in _motivos("ProxVivo") if m.startswith("proximity_")]


def test_la_precision_amplia_la_tolerancia_con_tope():
    _mision()
    nodo = main.get_runtime_stages()[0]
    a_150 = (LAT + 150 / 111_320, LON)
    # Con 90 m de precisión: 40 + 90 + 40 = 170 m -> cerca.
    v = proximidad.evaluar_proximidad(nodo, {"gps": [_gps(a_150, acc=90)]})
    assert v["veredicto"] == proximidad.CERCA
    # Con 10 m: 40 + 15 + 40 = 95 m -> lejos.
    v = proximidad.evaluar_proximidad(nodo, {"gps": [_gps(a_150, acc=10)]})
    assert v["veredicto"] == proximidad.LEJOS
    # Con 900 m declarados el margen se queda en 100: 180 m. A 1,1 km, lejos.
    v = proximidad.evaluar_proximidad(nodo, {"gps": [_gps(LEJOS, acc=900)]}, exigir=True)
    assert v["veredicto"] == proximidad.LEJOS
    assert v["precision_fiable"] is False
    assert v["bloquea"] is False, "un GPS que se declara malo se anota, no se bloquea"


def test_modo_prueba_pasa_siempre_y_queda_nota_por_nodo(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxPrueba")
    # Revisión 19/10: quién está en modo prueba lo decide el servidor, no la
    # etiqueta `src` de la muestra (eso era el agujero de «exigir proximidad»).
    monkeypatch.setattr(main, "es_modo_prueba", lambda pid: True)
    r = _avanzar(cliente, "ProxPrueba", [_gps(LEJOS, src="manual")])
    assert r["status"] == "ok", "el modo prueba existe para quien tiene el GPS roto: nunca se bloquea"
    nota = [n for n in _notas("ProxPrueba") if n["reason"] == proximidad.RAZON_MODO_PRUEBA][0]
    assert nota["severity"] == "info"
    assert nota["evidence"]["node_id"] == "p0"
    # Se ve en la revisión de tiempos (panel y exportación), sin penalizar.
    registro = main.load_player_timers()["ProxPrueba"]["nodos"]["0"]
    assert registro["proximidad"] == "modo_prueba" and registro["prueba"] is True
    assert int(main.load_player_timers()["ProxPrueba"].get("penalties_ms") or 0) == 0


def test_modo_prueba_por_la_marca_de_sesion(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxPruebaSesion")
    monkeypatch.setattr(main, "es_modo_prueba", lambda pid: True)
    r = _avanzar(cliente, "ProxPruebaSesion", [_gps(LEJOS)])
    assert r["status"] == "ok"
    assert proximidad.RAZON_MODO_PRUEBA in _motivos("ProxPruebaSesion")


def test_sin_gps_pasa_y_deja_nota_sin_gps(monkeypatch):
    # 24/11 (H3): con el interruptor APAGADO; encendido, ver test_sin_gps_con_el_interruptor_* abajo.
    cliente = _cliente(monkeypatch, exigir=False)
    _mision()
    _limpiar("ProxSinGps")
    r = _avanzar(cliente, "ProxSinGps", None)
    assert r["status"] == "ok", "apagado, el rescate de 45 s sin GPS no se bloquea"
    nota = [n for n in _notas("ProxSinGps") if n["reason"] == proximidad.RAZON_SIN_GPS][0]
    assert nota["severity"] == "info" and nota["evidence"]["node_id"] == "p0"
    assert main.load_player_timers()["ProxSinGps"]["nodos"]["0"]["proximidad"] == "sin_gps"


def test_un_nodo_sin_entrada_gps_no_se_mira(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision(entry_mode="qr")
    _limpiar("ProxQr")
    r = _avanzar(cliente, "ProxQr", [_gps(LEJOS)])
    assert r["status"] == "ok"
    assert not [m for m in _motivos("ProxQr") if m.startswith("proximity_")]


@pytest.mark.parametrize("muestras", [[], [_gps(CERCA, acc=300)]])
def test_una_pegatina_sin_ninguna_posicion_deja_una_nota_y_nada_mas(monkeypatch, muestras):
    monkeypatch.setattr(proximidad, "kind_del_nodo", lambda node: "qr")
    main.clear_live_position("ProxFoto")
    save_json(main.ANTI_CHEAT_DB, {})
    nodo = {"id": 7, "entry": {"mode": "qr", "require_proximity": False}, "location": {"lat": CERCA[0], "lon": CERCA[1], "radius_m": 25}}
    v = main.comprobar_proximidad("ProxFoto", nodo, {"v": 1, "via": "qr", "gps": muestras}, en_linea=True)
    assert v["veredicto"] == proximidad.NO_APLICA and v["bloquea"] is False, "ni bloquea ni cobra"
    notas = [n for n in _notas("ProxFoto") if n["reason"] == proximidad.RAZON_SIN_GPS]
    assert [n["severity"] for n in notas] == ([] if muestras else ["info"])
    assert main.penalizacion_checkpoint_sin_gps(0, nodo, v) == 0


# --- Interruptor «exigir proximidad en servidor» -------------------------------


def test_interruptor_rechaza_gps_real_lejos_con_motivo_claro(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxExigido")
    r = _avanzar(cliente, "ProxExigido", [_gps(LEJOS)])
    assert r["status"] == "fail"
    assert r["reason"] == "too_far_from_node"
    assert r["level"] == 0 and r["distance_m"] > 1000
    assert "lejos" in r["message"]
    assert main.get_player_progress_level("ProxExigido", 0) == 0
    nota = [n for n in _notas("ProxExigido") if n["reason"] == proximidad.RAZON_LEJOS][0]
    assert nota["evidence"]["bloqueado"] is True


def test_interruptor_deja_pasar_al_que_esta_cerca(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxExigidoCerca")
    assert _avanzar(cliente, "ProxExigidoCerca", [_gps(CERCA)])["status"] == "ok"


def test_interruptor_apagado_por_defecto():
    assert proximidad.exigir_proximidad({}) is False
    assert proximidad.exigir_proximidad({"require_server_proximity": True}) is True
    assert proximidad.exigir_proximidad({"require_server_proximity": "0"}) is False


# --- Sin cobertura: se juzga con las muestras de la cola -----------------------


def _evento(gps, cid, **extra):
    return {
        "type": "node_completed",
        "client_event_id": cid,
        "payload": {
            "code": "OK",
            "level_before": 0,
            "time_spent_ms": 20000,
            "local_created_at": "2026-10-05T10:00:00Z",
            "evidence": {"v": 1, "via": "juego", **({"gps": gps} if gps is not None else {}), **extra},
        },
    }


def _sync(cliente, usuario, gps, cid, **extra):
    return cliente.post("/api/events/sync", json={"user": usuario, "events": [_evento(gps, cid, **extra)]}).json()


def test_offline_lejos_se_anota_y_avanza(monkeypatch):
    cliente = _cliente(monkeypatch)
    _mision()
    _limpiar("ProxOffLejos")
    monkeypatch.setattr(main, "resolve_known_player_profile", lambda u, cfg=None: {"id": u, "display_name": u})
    # Una posición en vivo CERCA no salva un avance hecho sin cobertura lejos:
    # sólo cuentan las muestras de la cola.
    main.upsert_live_position_for_user(
        "ProxOffLejos", {"lat": CERCA[0], "lon": CERCA[1], "accuracy": 5, "last_seen": int(time.time())}
    )
    r = _sync(cliente, "ProxOffLejos", [_gps(LEJOS)], "off-lejos-1")
    assert r["events"][0]["status"] == "synced"
    assert main.get_player_progress_level("ProxOffLejos", 0) == 1
    assert proximidad.RAZON_LEJOS in _motivos("ProxOffLejos")


def test_offline_cerca_no_anota(monkeypatch):
    cliente = _cliente(monkeypatch)
    _mision()
    _limpiar("ProxOffCerca")
    monkeypatch.setattr(main, "resolve_known_player_profile", lambda u, cfg=None: {"id": u, "display_name": u})
    r = _sync(cliente, "ProxOffCerca", [_gps(CERCA)], "off-cerca-1")
    assert r["events"][0]["status"] == "synced"
    assert not [m for m in _motivos("ProxOffCerca") if m.startswith("proximity_")]


def test_offline_con_interruptor_rechaza_definitivo_con_motivo(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxOffExigido")
    monkeypatch.setattr(main, "resolve_known_player_profile", lambda u, cfg=None: {"id": u, "display_name": u})
    r = _sync(cliente, "ProxOffExigido", [_gps(LEJOS)], "off-exigido-1")
    evento = r["events"][0]
    assert evento["status"] == "failed" and evento["error"] == "too_far_from_node"
    assert "lejos" in evento["motivo"]
    assert main.get_player_progress_level("ProxOffExigido", 0) == 0
    # Reintentar da lo mismo: se contesta como duplicado del rechazo.
    otra = _sync(cliente, "ProxOffExigido", [_gps(LEJOS)], "off-exigido-1")["events"][0]
    assert otra["duplicate"] is True and otra["error"] == "too_far_from_node"


def test_offline_modo_prueba_y_sin_gps_pasan_con_interruptor(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxOffPrueba")
    monkeypatch.setattr(main, "resolve_known_player_profile", lambda u, cfg=None: {"id": u, "display_name": u})
    # 24/11: en modo prueba DE VERDAD (lo decide el servidor). Un `src: manual` de quien no lo está se descarta y queda
    # sin GPS, que con el interruptor ya no pasa (abajo).
    monkeypatch.setattr(main, "es_modo_prueba", lambda pid: pid == "ProxOffPrueba")
    r = _sync(cliente, "ProxOffPrueba", [_gps(LEJOS, src="manual")], "off-prueba-1")
    assert r["events"][0]["status"] == "synced"
    # 24/11 (H3): sin GPS ninguno, encendido, ya no pasa tampoco por la cola (era la misma puerta trasera).
    _limpiar("ProxOffSinGps")
    r = _sync(cliente, "ProxOffSinGps", None, "off-singps-1")
    assert r["events"][0]["status"] == "failed"
    assert r["events"][0]["error"] == "invalid_completion_code:not_opened"
    assert proximidad.RAZON_SIN_GPS in _motivos("ProxOffSinGps")


def test_sin_gps_con_el_interruptor_el_ok_no_vale_ni_con_abierto_ms(monkeypatch):
    """24/11 (pruebas de ataque, H3): `{code: OK, evidence: {abierto_ms}}` sin posición terminaba la ruta."""
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxSofa")
    r = cliente.post(
        "/api/advance",
        json={
            "user": "ProxSofa", "code": "OK", "level_before": 0, "time_spent_ms": 60000,
            "evidence": {"v": 1, "via": "juego", "abierto_ms": int(time.time() * 1000) - 90_000},
        },
    ).json()
    assert r["status"] == "fail" and r["reason"] == "invalid_completion_code:not_opened"
    assert "código de respaldo" in r["message"]
    assert main.get_player_progress_level("ProxSofa", 0) == 0


def test_sin_gps_con_el_interruptor_el_codigo_de_respaldo_si_vale(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxRespaldo")
    r = _avanzar(cliente, "ProxRespaldo", None, code="CLAVE7", manual=True)
    assert r["status"] == "ok" and r["level"] == 1


def test_con_el_interruptor_un_latido_reciente_cerca_basta(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxLatido")
    monkeypatch.setattr(
        main, "get_live_position",
        lambda u: {"lat": CERCA[0], "lon": CERCA[1], "accuracy": 10, "pos_at": time.time(), "source": "gps"},
    )
    assert _avanzar(cliente, "ProxLatido", None)["status"] == "ok"


# --- 24/11 tarde: el rescate de Herramientas pasa con el interruptor y queda marcado ------------------------------


def _rescate(cliente, usuario, gps=None, **marca):
    evidencia = {"v": 1, "via": "juego", "abierto_ms": int(time.time() * 1000) - 60_000, **marca}
    if gps is not None:
        evidencia["gps"] = gps
    return cliente.post(
        "/api/advance",
        json={"user": usuario, "code": "OK", "level_before": 0, "time_spent_ms": 20000, "evidence": evidencia},
    ).json()


def _nota_de_rescate(usuario):
    return [n for n in _notas(usuario) if n["reason"] == proximidad.RAZON_RESCATE_SIN_GPS]


def test_con_el_interruptor_el_gps_rendido_pasa_y_queda_marcado(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxRendido")
    r = _rescate(cliente, "ProxRendido", rescate_gps="gps_rendido")
    assert r["status"] == "ok" and r["level"] == 1
    nota = _nota_de_rescate("ProxRendido")[0]
    # 24/11 (panel 2): con la cuenta de rescates del jugador (el panel los junta y sube la gravedad si se repiten).
    assert nota["severity"] == "suspicion" and nota["evidence"] == {"node_id": "p0", "motivo": "gps_rendido", "veces": 1}


def test_con_el_interruptor_la_posicion_simulada_de_herramientas_pasa_y_queda_marcada(monkeypatch):
    # Sin latido que diga que está en modo prueba: las muestras manuales se descartan y queda el rescate declarado.
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxSimulada")
    r = _rescate(cliente, "ProxSimulada", [_gps(LEJOS, src="manual")])
    assert r["status"] == "ok"
    assert _nota_de_rescate("ProxSimulada")[0]["evidence"]["motivo"] == "posicion_simulada"
    assert "manual_gps_outside_test_mode" in _motivos("ProxSimulada")


def test_con_el_interruptor_la_marca_de_rescate_no_salva_un_gps_real_lejos(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxRescateLejos")
    r = _rescate(cliente, "ProxRescateLejos", [_gps(LEJOS)], rescate_gps="gps_rendido")
    assert r["status"] == "fail" and r["reason"] == proximidad.MOTIVO_RECHAZO


def test_con_el_interruptor_una_marca_inventada_no_es_rescate(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxMarcaRara")
    r = _rescate(cliente, "ProxMarcaRara", rescate_gps="porque_si")
    assert r["status"] == "fail" and r["reason"] == "invalid_completion_code:not_opened"


def test_apagado_el_rescate_pasa_igual_y_queda_marcado(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=False)
    _mision()
    _limpiar("ProxRescateOff")
    assert _rescate(cliente, "ProxRescateOff", rescate_gps="denegado")["status"] == "ok"
    assert _nota_de_rescate("ProxRescateOff")


def test_offline_con_el_interruptor_el_rescate_pasa_por_la_cola(monkeypatch):
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxOffRescate")
    monkeypatch.setattr(main, "resolve_known_player_profile", lambda u, cfg=None: {"id": u, "display_name": u})
    r = _sync(
        cliente, "ProxOffRescate", None, "off-rescate-1",
        rescate_gps="no_disponible", abierto_ms=int(time.time() * 1000) - 60_000,
    )
    assert r["events"][0]["status"] == "synced"
    assert main.get_player_progress_level("ProxOffRescate", 0) == 1
    assert _nota_de_rescate("ProxOffRescate")


# --- Panel / exportación ----------------------------------------------------------


def test_la_revision_de_tiempos_lista_los_nodos_en_modo_prueba_y_sin_gps(monkeypatch):
    from backend.app.routers import desbloqueos as router_desbloqueos

    cliente = _cliente(monkeypatch)
    _mision()
    _limpiar("ProxPanel")
    monkeypatch.setattr(
        main, "get_player_profiles", lambda cfg=None: [{"id": "ProxPanel", "display_name": "ProxPanel"}]
    )
    # Revisión 19/10: el modo prueba lo decide el servidor; sólo en el primer nodo.
    original = main.es_modo_prueba
    monkeypatch.setattr(main, "es_modo_prueba", lambda pid: True)
    _avanzar(cliente, "ProxPanel", [_gps(LEJOS, src="manual")])
    monkeypatch.setattr(main, "es_modo_prueba", original)
    cliente.post(
        "/api/advance",
        json={"user": "ProxPanel", "code": "OK", "level_before": 1, "time_spent_ms": 20000,
              "evidence": {"v": 1, "aciertos": 25, "ms": 40000}},
    )
    datos = router_desbloqueos._tiempos_para_revisar(main)
    jugador = datos["jugadores"][0]
    assert jugador["nodos_modo_prueba"] == ["p0"]
    assert jugador["nodos_sin_gps"] == ["p1"]
    assert jugador["suspicion_count"] == 0, "usar el modo prueba no es una sospecha ni penaliza"


# --- Revisión 19/10 ------------------------------------------------------------


def test_muestras_manuales_fuera_de_modo_prueba_ya_no_son_modo_prueba(monkeypatch):
    """`src: "manual"` en la evidencia ya no convierte el avance en modo prueba.

    Antes bastaba con etiquetar una muestra como manual para que el servidor
    diera el avance por modo prueba y no bloquease con «exigir proximidad»,
    aunque su posición en vivo (GPS real) estuviera a un kilómetro.
    """
    cliente = _cliente(monkeypatch, exigir=True)
    _mision()
    _limpiar("ProxTrampa")
    main.upsert_live_position_for_user(
        "ProxTrampa", {"lat": LEJOS[0], "lon": LEJOS[1], "accuracy": 8, "last_seen": int(time.time()), "pos_at": int(time.time())}
    )
    r = _avanzar(cliente, "ProxTrampa", [_gps(CERCA, src="manual")])
    # La posición guardada no conserva la precisión, así que no llega a bloquear
    # (eso sólo con precisión fiable); lo que importa es que ya no es «modo prueba».
    assert r["status"] == "ok"
    registro = main.load_player_timers()["ProxTrampa"]["nodos"]["0"]
    assert registro["proximidad"] == proximidad.LEJOS and not registro["prueba"]
    assert registro["sospechoso"] is True
    nota = [n for n in _notas("ProxTrampa") if n["reason"] == "manual_gps_outside_test_mode"][0]
    assert nota["severity"] == "suspicion" and nota["evidence"]["muestras_descartadas"] == 1


def test_un_latido_sin_coordenadas_no_rejuvenece_la_posicion():
    """La proximidad mira la hora del PUNTO (`pos_at`), no la del último latido."""
    _limpiar("ProxVieja")
    ahora = int(time.time())
    main.upsert_live_position_for_user(
        "ProxVieja", {"lat": CERCA[0], "lon": CERCA[1], "last_seen": ahora, "pos_at": ahora - 3600}
    )
    guardada = main.get_live_position("ProxVieja")
    assert guardada["pos_at"] == ahora - 3600, "el almacén conserva la hora del punto"
    assert proximidad.muestra_en_vivo(guardada, ahora) is None
    # Datos de antes del cambio (sin pos_at): como antes, vale last_seen.
    assert proximidad.muestra_en_vivo({"lat": CERCA[0], "lon": CERCA[1], "last_seen": ahora}, ahora) is not None


@pytest.mark.parametrize("exigir", [False, True])
@pytest.mark.parametrize("caso", ["antena", "vieja"])
def test_el_rescate_no_se_juzga_con_posiciones_que_no_valian_para_abrir(monkeypatch, exigir, caso):
    """26/12: bajo los árboles, la antena (±800 m) o el mapa mirado hace diez minutos lo dejaban «Lejos del nodo»."""
    cliente = _cliente(monkeypatch, exigir=exigir)
    _mision()
    quien = f"ProxRescate{caso}{int(exigir)}"
    _limpiar(quien)
    if caso == "antena":
        gps = [_gps(LEJOS, acc=800)] * 3
    else:
        gps = [{**_gps(LEJOS, acc=8), "t": int(time.time() * 1000) - m * 60_000} for m in range(6, 12)]
    r = _rescate(cliente, quien, gps, rescate_gps="gps_rendido")
    assert r["status"] == "ok"
    assert _nota_de_rescate(quien) and not [x for x in _notas(quien) if x["reason"] == "proximity_far_from_node"]
