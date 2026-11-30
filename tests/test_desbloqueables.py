# -*- coding: utf-8 -*-
"""Vestuario desbloqueable: backend y panel (fases 1, 2 y 4 del informe del 04/10/2026).

Decisiones del usuario que se comprueban aquí:
  1. los 10 personajes son libres siempre;
  2. lo ganado es para siempre, por jugador (PK jugador+clave: nunca duplica);
  3. SIN legado: al activar, cada pieza bloqueada que lleve alguien se cambia sola
     por una libre equivalente, sin repetir la combinación de nadie, con aviso;
  4. probar sí, guardar no (409 «bloqueado»);
  5. sin premios automáticos de equipo (sólo regalos del admin);
  7. una regla nueva se aplica a lo ya jugado, enseñando antes a quién;
  8. con sospecha se concede igual (⚠), salvo en modo prueba (no da nada).
Y el interruptor global, APAGADO por defecto: con él apagado nada cambia.

Misión sintética de tests/ruta_de_proba.py; nada de datos reales.
"""
import json
import os
import shutil
import subprocess
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-desbloqueables-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import desbloqueables_catalogo as cat  # noqa: E402
from backend.app.runtime import desbloqueos as reglas_mod  # noqa: E402
from backend.app.runtime import personajes as pj  # noqa: E402
from backend.app.storage import desbloqueos_store as store  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
UNO = "PLAYER 1"
DOS = "PLAYER 2"
MIN = 60_000


def _iso(ms):
    return datetime.fromtimestamp(ms / 1000.0, tz=timezone.utc).isoformat().replace("+00:00", "Z")


def _ahora():
    return int(time.time() * 1000)


@pytest.fixture
def sitio(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path)
    monkeypatch.setattr(main, "PERSONAJES_DB", str(tmp_path / "personajes.json"))
    monkeypatch.setattr(main, "admin_request_authorized", lambda request, data: True)
    monkeypatch.setattr(main, "MANUAL_POSITION_NOTICE_DB", str(tmp_path / "aviso_manual.json"))
    # La configuración de la misión en memoria: guardar no toca el config.json
    # compartido por las demás pruebas del proceso.
    estado = {"cfg": dict(main.load_config())}
    estado["cfg"].pop("desbloqueables", None)
    monkeypatch.setattr(main, "load_config", lambda: dict(estado["cfg"]))
    monkeypatch.setattr(main, "save_config", lambda cfg: estado.update(cfg=dict(cfg)))
    main._desbloqueos_glue.olvidar_pendientes()
    main.set_player_progress_level(DOS, 0)
    cliente = TestClient(main.app)
    assert cliente.get("/api/game/PLAYER%201").status_code == 200
    return cliente


def _cliente_de(usuario):
    cliente = TestClient(main.app)
    assert cliente.get(f"/api/game/{usuario.replace(' ', '%20')}").status_code == 200
    return cliente


def _guardar(cliente, **cambios):
    revision = cliente.post("/api/admin/desbloqueables", json={}).json()["config"]["revision"]
    r = cliente.post("/api/admin/desbloqueables/guardar", json={"revision": revision, **cambios})
    assert r.status_code == 200, r.text
    return r.json()


def _activar(cliente, reglas, **extra):
    return _guardar(cliente, activos=True, reglas=reglas, **extra)


def _advance(cliente, nivel, usuario=UNO, **extra):
    r = cliente.post("/api/advance", json={"user": usuario, "code": "OK", "level_before": nivel, **extra})
    assert r.status_code == 200 and r.json()["status"] == "ok", r.text
    return r.json()


def _completar(cid, nivel, en_ms=None, **payload):
    return {"client_event_id": cid, "type": "node_completed", "source": "offline_queue",
            "payload": {"code": "OK", "level_before": nivel, "time_spent_ms": 5_000,
                        "local_created_at": _iso(en_ms or _ahora() - MIN), **payload}}


def _sync(cliente, eventos, usuario=UNO):
    r = cliente.post("/api/events/sync", json={"user": usuario, "events": eventos})
    assert r.status_code == 200, r.text
    return r.json()["events"]


def _mios(cliente, usuario=UNO):
    r = cliente.get(f"/api/desbloqueos/{usuario.replace(' ', '%20')}")
    assert r.status_code == 200, r.text
    return r.json()


def _filas(usuario=UNO):
    return store.listar(main._desbloqueos_glue.db_path(), usuario, incluir_retirados=True)


def _poner_avatar(usuario, partes):
    return pj.guardar_elegido(main.PERSONAJES_DB, usuario, {"character": "peregrino", "parts": partes})


# ---------------------------------------------------------------- catálogo y kit

@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "avatares_mixamo.cjs")],
                       capture_output=True, text=True, timeout=120, encoding="utf-8")
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


def test_el_catalogo_de_claves_es_el_mismo_que_el_del_movil(js):
    assert list(cat.GESTOS) == js["gestos"]
    assert sorted(cat.HUECO_DE_ITEM) == sorted(js["complementos"])
    assert len(cat.NOMBRES_ROPA) == js["coloresRopa"] and len(cat.NOMBRES_PELO) == js["coloresPelo"]
    claves = cat.todas_las_claves()
    assert len(claves) == len(set(claves)) == 10 + js["coloresRopa"] + js["coloresPelo"] + (js["coloresCalzado"] - 1) + (js["estilos"] - 1) + len(js["complementos"]) + len(js["gestos"])
    assert all(c.split(":")[0] in {"mx", "ropa", "hair", "calzado", "estilo", "item", "gesto"} for c in claves)
    assert len(cat.NOMBRES_ESTILO) == js["estilos"]
    assert len(cat.NOMBRES_CALZADO) == js["coloresCalzado"]


def test_el_kit_libre_respeta_las_decisiones():
    assert {f"mx:{m}" for m in pj.MIXAMO_IDS} <= cat.KIT_LIBRE, "los 10 personajes, libres siempre"
    assert not (cat.NUNCA_BLOQUEADAS & cat.bloqueadas_efectivas(["mx:Ch26", "item:casco"]))
    # El aspecto de serie (y el de quien no eligió) es todo libre.
    assert cat.claves_de_avatar({"character": "can"}) <= cat.KIT_LIBRE
    assert {"item:casco", "item:gaita", "ropa:15", "hair:7", "gesto:ge__clapping"} <= set(cat.BLOQUEADAS_POR_DEFECTO)
    # La unicidad por hash no se resiente: sobran combinaciones libres para 15-40 jugadores.
    assert cat.combinaciones_libres(cat.BLOQUEADAS_POR_DEFECTO) > 10_000
    # Toda la propuesta inicial es válida y sólo da piezas bloqueadas.
    reglas, errores = reglas_mod.normalizar_reglas(reglas_mod.propuesta_de_reglas())
    assert not errores and all(set(r["da"]) <= set(cat.BLOQUEADAS_POR_DEFECTO) for r in reglas)


def test_las_reglas_son_de_tipos_cerrados():
    _, errores = reglas_mod.normalizar_reglas([
        {"id": "a", "cuando": {"tipo": "eval('x')"}, "da": ["item:casco"]},
        {"id": "b", "cuando": {"tipo": "nodo"}, "da": ["item:casco"]},
        {"id": "c", "cuando": {"tipo": "nodos", "n": 2}, "da": ["item:inventado"]},
        {"id": "d", "cuando": {"tipo": "km", "km": -1}, "da": ["item:casco"]},
    ])
    assert len(errores) == 4


def test_la_evaluacion_pura_por_id_rachas_mitad_y_final():
    nodo = lambda i, **kw: {"level": i, "node_id": f"n{i}", "es_minijuego": True, "perfecto": True, **kw}  # noqa: E731
    registros = [nodo(0), nodo(1), nodo(2, perfecto=False), nodo(3), nodo(4), nodo(5, manual=True, perfecto=False)]
    h = reglas_mod.hechos(registros, nivel=6, total_nodos=6)
    reglas = [
        {"id": "x", "cuando": {"tipo": "nodo", "nodo": "n4"}, "da": ["item:casco"]},
        {"id": "r2", "cuando": {"tipo": "racha_perfecta", "n": 2}, "da": ["ropa:15"]},
        {"id": "r3", "cuando": {"tipo": "racha_perfecta", "n": 3}, "da": ["ropa:14"]},
        {"id": "p4", "cuando": {"tipo": "minijuego_perfecto", "n": 4}, "da": ["gesto:ge__happy_hand_gesture"]},
        {"id": "m", "cuando": {"tipo": "mitad_mision"}, "da": ["item:sombrero"]},
        {"id": "f", "cuando": {"tipo": "final_mision"}, "da": ["item:bordon"]},
        {"id": "fl", "cuando": {"tipo": "final_sin_emergencia"}, "da": ["item:gaita"]},
        {"id": "g", "cuando": {"tipo": "regalo_admin"}, "da": ["ropa:16"]},
    ]
    assert {c["regla"] for c in reglas_mod.evaluar(h, reglas)} == {"x", "r2", "p4", "m", "f"}
    assert reglas_mod.progreso(h, reglas)["r3"] == {"actual": 2, "meta": 3}
    # Lo jugado en modo prueba no cuenta, y entonces tampoco hay «final».
    h_prueba = reglas_mod.hechos([nodo(0, prueba=True)], nivel=1, total_nodos=1)
    assert h_prueba["nodos"] == [] and h_prueba["terminada"] is False


# ---------------------------------------------------------------- interruptor apagado

def test_apagado_por_defecto_no_cambia_nada(sitio):
    estado = _mios(sitio)
    assert estado["activos"] is False and estado["bloqueados"] == [] and len(estado["libres"]) == len(cat.CLAVES)
    assert "desbloqueos" not in _advance(sitio, 0, time_spent_ms=1_000)
    r = sitio.post("/api/personaje", json={"user": UNO, "avatar": {"character": "vikingo", "parts": {"mx": "Ch31", "cabeza": "casco"}}})
    assert r.status_code == 200, "con el interruptor apagado se guarda cualquier pieza"
    assert _filas() == []
    # Y el paquete de la misión lleva el estado (para la tienda sin cobertura).
    assert sitio.get("/api/game/PLAYER%201").json()["desbloqueos"]["activos"] is False


# ---------------------------------------------------------------- conceder

def test_un_avance_con_red_concede_y_no_duplica(sitio):
    _activar(sitio, [{"id": "primero", "cuando": {"tipo": "primer_nodo"}, "da": ["gesto:ge__clapping"]}])

    respuesta = _advance(sitio, 0, time_spent_ms=1_000)
    assert respuesta["desbloqueos"] == ["gesto:ge__clapping"]
    assert "desbloqueos" not in _advance(sitio, 1, time_spent_ms=1_000), "ya lo tenía"

    estado = _mios(sitio)
    assert estado["mios"] == ["gesto:ge__clapping"] and estado["nuevos"] == ["gesto:ge__clapping"]
    assert "gesto:ge__clapping" in estado["bloqueados"]
    assert sitio.post("/api/desbloqueos/visto", json={"user": UNO, "claves": ["gesto:ge__clapping"]}).status_code == 200
    assert _mios(sitio)["nuevos"] == []


def test_la_cola_offline_concede_una_sola_vez_aunque_se_reenvie(sitio):
    _activar(sitio, [{"id": "tres", "cuando": {"tipo": "nodos", "n": 3}, "da": ["item:sueste"]}])
    eventos = [_completar(f"c-{i}", i) for i in range(3)]

    primera = _sync(sitio, eventos)
    assert primera[2]["desbloqueos"] == ["item:sueste"] and primera[0]["desbloqueos"] == []
    segunda = _sync(sitio, eventos)  # el móvil no recibió la respuesta y reintenta
    assert all(e["duplicate"] for e in segunda)
    assert [f["clave"] for f in _filas()] == ["item:sueste"]
    assert _mios(sitio)["progreso"]["tres"] == {"actual": 3, "meta": 3}


def test_la_regla_de_nodo_va_por_id_no_por_indice(sitio):
    _activar(sitio, [{"id": "cuenta", "cuando": {"tipo": "nodo", "nodo": "103"}, "da": ["item:casco"]}])
    _sync(sitio, [_completar("c-0", 0), _completar("c-1", 1)])
    assert _filas() == []
    # Se reordena la ruta: el 103 pasa a ser el tercero... sigue siendo el 103.
    _sync(sitio, [_completar("c-2", 2)])
    assert [f["clave"] for f in _filas()] == ["item:casco"]
    assert "Cuenta" in _mios(sitio)["pistas"]["item:casco"]


def test_guardar_una_pieza_no_ganada_da_409_bloqueado(sitio):
    _activar(sitio, [])
    casco = {"character": "vikingo", "parts": {"mx": "Ch31", "cabeza": "casco"}}
    r = sitio.post("/api/personaje", json={"user": UNO, "avatar": casco})
    assert r.status_code == 409 and r.json()["detail"] == "bloqueado" and r.json()["claves"] == ["item:casco"]
    # Lo libre se guarda sin problema (todos los personajes lo son).
    assert sitio.post("/api/personaje", json={"user": UNO, "avatar": {"character": "vikinga", "parts": {"mx": "Ch26"}}}).status_code == 200

    r = sitio.post("/api/admin/desbloqueos/conceder", json={"jugadores": [UNO], "claves": ["item:casco"], "motivo": "fiesta"})
    assert r.json()["concedidos"] == {UNO: ["item:casco"]}
    assert sitio.post("/api/personaje", json={"user": UNO, "avatar": casco}).status_code == 200


def test_con_sospecha_se_concede_igual_y_queda_marcado(sitio):
    _activar(sitio, [{"id": "dos", "cuando": {"tipo": "nodos", "n": 2}, "da": ["item:cesta"]}])
    _advance(sitio, 0, time_spent_ms=1_000)
    _advance(sitio, 1, time_spent_ms=40 * MIN)  # no cabe entre los dos avances: sospecha

    (fila,) = _filas()
    assert fila["clave"] == "item:cesta" and fila["sospecha"] == 1
    matriz = sitio.post("/api/admin/desbloqueables", json={}).json()["jugadores"]
    assert next(j for j in matriz if j["user"] == UNO)["piezas"]["item:cesta"]["sospecha"] is True


def test_en_modo_prueba_no_se_gana_nada(sitio):
    _activar(sitio, [{"id": "primero", "cuando": {"tipo": "primer_nodo"}, "da": ["gesto:ge__clapping"]}])
    # El latido con GPS manual (modo prueba) deja la marca de sesión manual.
    main.anti_cheat_note_manual_position(UNO, "manual")

    assert "desbloqueos" not in _advance(sitio, 0, time_spent_ms=1_000)
    assert _filas() == []
    assert main.load_player_timers()[UNO]["nodos"]["0"]["prueba"] is True
    # Y aunque luego vuelva al GPS real, lo hecho en prueba no cuenta.
    main.anti_cheat_note_manual_position(UNO, "player")
    assert main._desbloqueos_glue.desbloqueos_tras_evento(UNO, "x") == []


def test_la_primera_foto(sitio):
    _activar(sitio, [{"id": "foto", "cuando": {"tipo": "primera_foto"}, "da": ["gesto:ge__look_away_gesture"]}])
    main.append_event(main.EVENT_LOG_DB, {"type": "team_proof_created", "status": "synced", "source": "player",
                                          "user": UNO, "team_id": UNO, "payload": {"proof_id": "p1"}})
    # r16: «Mirar» se quitó; la regla guardada con él da su sustituto, «Por ahí».
    assert main.desbloqueos_tras_evento(UNO, "foto:p1") == ["gesto:ge__dismissing_gesture"]


def test_los_km_solo_cuentan_con_gps_real_y_a_paso_de_persona(sitio):
    _activar(sitio, [{"id": "km", "cuando": {"tipo": "km", "km": 0.2}, "da": ["ropa:9"]}])
    glue = main._desbloqueos_glue
    t = time.time()
    punto = lambda lat, **kw: {"lat": lat, "lon": -3.5, "accuracy": 8, "source": "player", **kw}  # noqa: E731
    # 0,0009° ≈ 100 m en 60 s: andando.
    glue.sumar_latido(UNO, punto(40.5), t - 300)
    assert glue.sumar_latido(UNO, punto(40.5009), t - 240) == []
    # Con GPS manual, con mala precisión o a 120 km/h, nada.
    glue.sumar_latido(UNO, punto(40.5018, source="manual"), t - 180)
    glue.sumar_latido(UNO, punto(40.5027, accuracy=80), t - 120)
    glue.sumar_latido(UNO, punto(40.5036), t - 117)
    assert store.metros(glue.db_path(), UNO) == 100
    # Sin cobertura: las muestras del rastro, con las mismas reglas.
    base = int(t * 1000)
    muestras = [{"t": base + i * 60_000, "lat": 40.5018 + i * 0.0009, "lon": -3.5, "acc": 6} for i in range(3)]
    _sync(sitio, [{"client_event_id": "trk-1", "type": "position_track", "payload": {"samples": muestras}}])
    assert store.metros(glue.db_path(), UNO) == 300
    assert "ropa:9" in _mios(sitio)["mios"]
    # La purga de datos personales se lleva los metros (rastro de movimiento), no lo ganado.
    from backend.app.runtime import purga_datos
    assert purga_datos.ejecutar(borrar_fotos=False, borrar_posiciones=True)["metros_andados"] == 1
    assert store.metros(glue.db_path(), UNO) == 0 and "ropa:9" in _mios(sitio)["mios"]


# ---------------------------------------------------------------- reglas nuevas y lo ya jugado

def test_una_regla_nueva_se_ensaya_y_se_aplica_a_lo_ya_jugado(sitio):
    _sync(sitio, [_completar(f"c-{i}", i) for i in range(3)])  # jugado con el sistema apagado
    regla = [{"id": "tres", "cuando": {"tipo": "nodos", "n": 3}, "da": ["item:sueste"]}]

    ensayo = sitio.post("/api/admin/desbloqueables/ensayar", json={"reglas": regla, "activar": True}).json()
    assert ensayo["concederia"][UNO]["claves"] == ["item:sueste"] and DOS not in ensayo["concederia"]
    assert _filas() == [], "ensayar no escribe nada"

    resultado = _activar(sitio, regla)
    assert resultado["concedidos"] == {UNO: ["item:sueste"]}

    # Otra regla más tarde, con «aplicar también a lo ya jugado».
    otra = regla + [{"id": "primero", "cuando": {"tipo": "primer_nodo"}, "da": ["gesto:ge__clapping"]}]
    assert _guardar(sitio, reglas=otra, aplicar_a_lo_jugado=True)["concedidos"] == {UNO: ["gesto:ge__clapping"]}


def test_la_revision_evita_pisar_otro_guardado_y_las_reglas_malas_dan_400(sitio):
    r = sitio.post("/api/admin/desbloqueables/guardar", json={"revision": 99, "activos": True})
    assert r.status_code == 409
    revision = sitio.post("/api/admin/desbloqueables", json={}).json()["config"]["revision"]
    r = sitio.post("/api/admin/desbloqueables/guardar",
                   json={"revision": revision, "reglas": [{"cuando": {"tipo": "magia"}, "da": ["item:casco"]}]})
    assert r.status_code == 400 and r.json()["errores"]


def test_activar_sustituye_lo_bloqueado_sin_legado_y_sin_repetir_combinacion(sitio):
    # Antes de activar: UNO lleva casco y tartán rojo. DOS lleva justo el
    # «equivalente» libre (gorra —el primer tocado libre de la tienda desde el 19/10— y rojo teja): el cambio de
    # UNO no puede caer ahí.
    _poner_avatar(UNO, {"mx": "Ch01", "top": 15, "cabeza": "casco"})
    _poner_avatar(DOS, {"mx": "Ch01", "top": 3, "cabeza": "gorra"})

    ensayo = sitio.post("/api/admin/desbloqueables/ensayar", json={"activar": True}).json()
    (cambio,) = ensayo["sustituciones"]
    assert cambio["jugador"] == UNO and cambio["quita"] == ["item:casco", "ropa:15"]

    resultado = _activar(sitio, reglas_mod.propuesta_de_reglas())
    (hecho,) = resultado["sustituciones"]
    configs = pj.cargar_configs(main.PERSONAJES_DB)
    nuevo = configs[UNO]
    assert hecho["despues"] == nuevo
    assert not (cat.claves_de_avatar(nuevo) & set(cat.BLOQUEADAS_POR_DEFECTO)), "sin legado"
    assert nuevo["parts"]["cabeza"] == "gorra" and nuevo["parts"]["mx"] == "Ch01"
    assert pj.hash_de_avatar(nuevo) != pj.hash_de_avatar(configs[DOS]), "unicidad respetada"
    (aviso,) = _mios(sitio)["avisos"]
    assert aviso["tipo"] == "sustituido" and "Casco vikingo" in aviso["texto"]
    assert sitio.post("/api/desbloqueos/visto", json={"user": UNO, "avisos": [aviso["id"]]}).json()["avisos"] == 1
    assert _mios(sitio)["avisos"] == []


def test_retirar_quita_la_pieza_puesta_y_el_sistema_no_la_devuelve(sitio):
    _activar(sitio, [{"id": "primero", "cuando": {"tipo": "primer_nodo"}, "da": ["item:casco"]}])
    _advance(sitio, 0, time_spent_ms=1_000)
    assert sitio.post("/api/personaje", json={"user": UNO, "avatar": {"character": "vikingo", "parts": {"mx": "Ch31", "cabeza": "casco"}}}).status_code == 200

    r = sitio.post("/api/admin/desbloqueos/retirar", json={"jugador": UNO, "clave": "item:casco", "motivo": "prueba"})
    assert r.json()["retirado"] is True and r.json()["avatar"]["parts"].get("cabeza") != "casco"
    assert "item:casco" not in _mios(sitio)["mios"]
    _advance(sitio, 1, time_spent_ms=1_000)  # la regla se sigue cumpliendo...
    assert "item:casco" not in _mios(sitio)["mios"], "...pero lo retirado sólo lo devuelve el organizador"
    sitio.post("/api/admin/desbloqueos/conceder", json={"jugadores": [UNO], "claves": ["item:casco"]})
    assert "item:casco" in _mios(sitio)["mios"]
    acciones = [e["accion"] for e in sitio.post("/api/admin/desbloqueables", json={}).json()["eventos"]]
    assert acciones[:3] == ["concedido", "retirado", "concedido"]


def test_cambiar_el_catalogo_desde_el_panel(sitio):
    _activar(sitio, [])
    bloqueados = [c for c in cat.BLOQUEADAS_POR_DEFECTO if c != "item:casco"] + ["mx:Ch01"]
    _guardar(sitio, bloqueados=bloqueados)
    estado = _mios(sitio)
    assert "item:casco" in estado["libres"] and "mx:Ch01" in estado["libres"], "un personaje no se bloquea nunca"
    panel = sitio.post("/api/admin/desbloqueables", json={}).json()
    gaita = next(p for p in panel["catalogo"] if p["clave"] == "item:gaita")
    assert gaita["libre"] is False and gaita["sin_regla"] is True
    assert panel["combinaciones_libres"] > 0 and panel["tipos"] and panel["propuesta"]


def test_el_estado_va_en_el_paquete_de_la_mision_y_pide_sesion(sitio):
    _activar(sitio, [{"id": "primero", "cuando": {"tipo": "primer_nodo"}, "da": ["gesto:ge__clapping"]}])
    _advance(sitio, 0, time_spent_ms=1_000)
    paquete = sitio.get("/api/game/PLAYER%201?offline_pack=true").json()["desbloqueos"]
    assert paquete["activos"] is True and paquete["mios"] == ["gesto:ge__clapping"]
    assert paquete["reglas"][0]["texto"] == "Completa tu primer nodo"
    extrano = TestClient(main.app)
    assert extrano.get("/api/desbloqueos/PLAYER%201").status_code == 403
    assert _cliente_de(DOS).get("/api/desbloqueos/PLAYER%201").status_code == 403, "cada uno sólo ve lo suyo"


# ---------------------------------------------------------------- estrellas (20/10/2026)

PIEZA = "item:sueste"  # bloqueada por el kit y comprable si el organizador le pone precio


def _con_precio(sitio, precio=2, por_nodo=1, **extra):
    return _activar(sitio, [], estrellas={"por_nodo": por_nodo, "precios": {PIEZA: precio}}, **extra)


def test_las_estrellas_se_ganan_por_nodo_y_se_gastan_en_comprar(sitio):
    _con_precio(sitio, precio=2)
    assert _mios(sitio)["estrellas"]["saldo"] == 0
    r = sitio.post("/api/desbloqueos/comprar", json={"user": UNO, "clave": PIEZA})
    assert r.status_code == 409 and r.json()["detail"] == "faltan_estrellas", "sin estrellas no se compra"

    _advance(sitio, 0, time_spent_ms=1_000)
    _advance(sitio, 1, time_spent_ms=1_000)
    est = _mios(sitio)
    assert est["estrellas"]["saldo"] == 2 and est["estrellas"]["ganadas"] == 2
    assert "2 estrellas" in est["pistas"][PIEZA], "la tienda dice cuánto cuesta"

    r = sitio.post("/api/desbloqueos/comprar", json={"user": UNO, "clave": PIEZA})
    assert r.status_code == 200, r.text
    nuevo = r.json()["estado"]
    assert PIEZA in nuevo["mios"] and nuevo["estrellas"]["saldo"] == 0 and nuevo["estrellas"]["gastadas"] == 2
    assert sitio.post("/api/desbloqueos/comprar", json={"user": UNO, "clave": PIEZA}).json()["detail"] == "ya_la_tienes"


def test_sin_precio_no_se_compra_y_el_precio_lo_pone_el_panel(sitio):
    _activar(sitio, [], estrellas={"por_nodo": 1, "precios": {PIEZA: 0}})
    _advance(sitio, 0, time_spent_ms=1_000)
    r = sitio.post("/api/desbloqueos/comprar", json={"user": UNO, "clave": PIEZA})
    assert r.status_code == 409 and r.json()["detail"] == "no_se_compra"
    # Sólo precios de piezas del catálogo, de 0 a 99; lo no tocado lleva el precio por defecto y un 0 a mano se respeta.
    malos = reglas_mod.normalizar_estrellas({"por_nodo": 500, "precios": {PIEZA: 3, "inventada": 5, "item:boina": 0, "item:cinta": 999}})
    assert malos["por_nodo"] == 20 and "inventada" not in malos["precios"]
    assert malos["precios"][PIEZA] == 3 and malos["precios"]["item:cinta"] == 99 and malos["precios"]["item:boina"] == 0
    assert malos["precios"]["item:casco"] == 6 and malos["precios"]["ropa:9"] == 2
    assert not any(k.startswith("mx:") for k in malos["precios"]), "los personajes no se venden: nunca se bloquean"


def test_las_piezas_bloqueadas_se_compran_sin_tocar_el_panel(sitio):
    """21/10: con la configuración de serie todo lo bloqueado tiene precio (antes, nada se podía comprar)."""
    _activar(sitio, [])
    for _ in range(5):
        sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": 1})
    r = sitio.post("/api/desbloqueos/comprar", json={"user": UNO, "clave": PIEZA})
    assert r.status_code == 200, r.text
    assert _mios(sitio)["estrellas"]["saldo"] == 5 - cat.precio_por_defecto(PIEZA)


def test_las_estrellas_por_nodo_son_ajustables_desde_el_panel(sitio):
    _con_precio(sitio, precio=5, por_nodo=3)
    _advance(sitio, 0, time_spent_ms=1_000)
    assert _mios(sitio)["estrellas"]["saldo"] == 3
    _guardar(sitio, estrellas={"por_nodo": 0, "precios": {PIEZA: 5}})
    assert _mios(sitio)["estrellas"]["saldo"] == 0, "con 0 por nodo, ninguna"


def test_el_regalo_del_organizador_suma_y_quitar_una_compra_devuelve_las_estrellas(sitio):
    _con_precio(sitio, precio=2)
    r = sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": 5})
    assert r.status_code == 200 and r.json()["saldos"] == {UNO: 5}
    assert sitio.post("/api/desbloqueos/comprar", json={"user": UNO, "clave": PIEZA}).status_code == 200
    assert _mios(sitio)["estrellas"]["saldo"] == 3
    sitio.post("/api/admin/desbloqueos/retirar", json={"jugador": UNO, "clave": PIEZA})
    assert _mios(sitio)["estrellas"]["saldo"] == 5, "retirar lo comprado devuelve lo gastado"
    quitar = sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": -50}).json()
    assert quitar["saldos"][UNO] == 0, "un regalo negativo no deja deuda"
    assert sitio.post("/api/admin/estrellas", json={"jugadores": ["Nadie"], "cantidad": 1}).status_code == 400


def test_recomprar_una_pieza_retirada_la_da_y_cobra_una_sola_vez(sitio):
    """15/11: antes devolvía ok sin cobrar ni dar nada (la fila retirada se saltaba) y la tienda decía «Ya es tuya»."""
    _con_precio(sitio, precio=2)
    sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": 5})
    assert sitio.post("/api/desbloqueos/comprar", json={"user": UNO, "clave": PIEZA}).status_code == 200
    sitio.post("/api/admin/desbloqueos/retirar", json={"jugador": UNO, "clave": PIEZA})
    assert PIEZA not in _mios(sitio)["mios"]
    r = sitio.post("/api/desbloqueos/comprar", json={"user": UNO, "clave": PIEZA})
    assert r.status_code == 200 and r.json()["comprada"] is True, r.text
    assert PIEZA in _mios(sitio)["mios"] and _mios(sitio)["estrellas"]["saldo"] == 3
    # Reintento (se perdió la respuesta): ya es suya, no se cobra otra vez.
    r2 = sitio.post("/api/desbloqueos/comprar", json={"user": UNO, "clave": PIEZA})
    assert r2.status_code == 409 and r2.json()["detail"] == "ya_la_tienes"
    assert _mios(sitio)["estrellas"]["saldo"] == 3


def test_dos_compras_a_la_vez_no_gastan_la_misma_estrella(sitio):
    import threading
    _con_precio(sitio, precio=2)
    sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": 2})
    resultados = []

    def comprar():
        resultados.append(_cliente_de(UNO).post("/api/desbloqueos/comprar", json={"user": UNO, "clave": PIEZA}).status_code)

    hilos = [threading.Thread(target=comprar) for _ in range(4)]
    [h.start() for h in hilos]
    [h.join() for h in hilos]
    assert sorted(resultados) == [200, 409, 409, 409]
    assert _mios(sitio)["estrellas"]["saldo"] == 0


# ---------------------------------------------------------------- estrellas: revisión del 22/10/2026

def test_quitar_estrellas_no_deja_deuda_para_las_que_se_ganen_despues(sitio):
    """Un -50 a quien tenía 5 dejaba el regalo en -45: sus 45 estrellas siguientes no se veían nunca."""
    _con_precio(sitio, precio=2)
    sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": 5})
    assert sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": -50}).json()["saldos"][UNO] == 0
    _advance(sitio, 0, time_spent_ms=1_000)
    _advance(sitio, 1, time_spent_ms=1_000)
    est = _mios(sitio)["estrellas"]
    assert est["saldo"] == 2 and est["extra"] == 0, "se quita lo que había (5), no más"
    # Sin saldo, quitar no hace nada.
    sitio.post("/api/desbloqueos/comprar", json={"user": UNO, "clave": PIEZA})
    sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": -3})
    _advance(sitio, 2, time_spent_ms=1_000)
    assert _mios(sitio)["estrellas"]["saldo"] == 1


@pytest.mark.parametrize("cantidad", [2.5, True, "1.5", [1]])
def test_el_regalo_solo_admite_enteros(sitio, cantidad):
    """2,5 se daba como 2 (y el panel decía +2,5); `true` daba 1."""
    _con_precio(sitio)
    r = sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": cantidad})
    assert r.status_code == 400, r.text
    assert _mios(sitio)["estrellas"]["extra"] == 0


def test_el_regalo_enorme_se_acota_y_lo_auditado_es_lo_dado(sitio):
    _con_precio(sitio)
    r = sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": 10**30})
    assert r.status_code == 200 and r.json()["saldos"][UNO] == 1000


def test_lo_que_esta_en_revision_no_se_vende_ni_dice_cuesta(sitio):
    """Gafas, buff, gorra y gorro de lana están ocultos en la tienda (EN_REVISION de catalogo.ts): ni precio, ni pista
    con «Cuesta», ni compra por la API; pero un aspecto guardado con ellos sigue valiendo."""
    _activar(sitio, [], bloqueados=["item:gafas_sol", "item:buff", "item:gorra", PIEZA])
    sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": 50})
    est = _mios(sitio)
    for clave in ("item:gafas_sol", "item:buff", "item:gorra"):
        assert clave not in est["estrellas"]["precios"]
        assert "estrella" not in est["pistas"].get(clave, "")
        r = sitio.post("/api/desbloqueos/comprar", json={"user": UNO, "clave": clave})
        assert r.status_code == 409 and r.json()["detail"] == "no_se_compra"
    assert est["estrellas"]["precios"][PIEZA] > 0
    assert "item:gafas_sol" in cat.CLAVES, "sigue siendo una pieza válida"


def test_en_revision_del_servidor_es_el_de_la_tienda():
    import re
    texto = (RAIZ / "frontend/src/player/avatares3d/mixamo/catalogo.ts").read_text(encoding="utf-8")
    bloque = re.search(r"export const EN_REVISION[^\[]*\[(.*?)\]\)", texto, re.S).group(1)
    tienda = {f"item:{c}" for c in re.findall(r"'([a-z_]+)'", bloque)}
    assert tienda and tienda == set(cat.EN_REVISION)


def test_el_panel_solo_pone_precio_a_lo_que_se_vende_y_los_atajos_se_anuncian():
    panel = (RAIZ / "frontend/src/admin/components/vestuario/DesbloqueablesPanel.tsx").read_text(encoding="utf-8")
    assert "p.clave in estrellas.precios" in panel, "lo que está en revisión no sale en «Estrellas»"
    assert "Math.round(Number(e.target.value))" in panel, "precios y regalos enteros: el servidor no da 2,5"
    tienda = (RAIZ / "frontend/src/player/avatares3d/mixamo/TiendaDeRopa.tsx").read_text(encoding="utf-8")
    assert 'role="tablist"' not in tienda, "botones con aria-pressed dentro de un tablist no se anuncian"


def test_el_panel_no_enseña_lo_oculto_en_la_tienda_pero_conserva_su_bloqueo():
    """El catálogo del panel esconde lo EN_REVISION (gafas, buff…: salían «bloqueados» sin existir en la tienda), pero
    `bloqueados` se calcula del catálogo completo para no liberarlos al guardar."""
    panel = (RAIZ / "frontend/src/admin/components/vestuario/DesbloqueablesPanel.tsx").read_text(encoding="utf-8")
    assert "EN_REVISION.has(p.clave.slice(5)" in panel
    assert "(datos?.catalogo || []).filter((p) => !p.libre)" in panel


def test_precios_por_defecto_de_la_tienda_2_11():
    """Rebajados el 02/11: una partida de 13 nodos (13 estrellas) compra un conjunto caro. Sólo el valor por defecto."""
    p = cat.precio_por_defecto
    assert (p("ropa:12"), p("hair:7"), p("calzado:3"), p("gesto:ge__clapping"), p("item:paraguas")) == (2, 2, 2, 2, 4)
    assert (p("item:casco"), p("item:hacha"), p("item:gaita"), p("item:monteira"), p("item:maza")) == (6, 6, 6, 5, 5)
    # Un precio que el organizador ya guardó (aunque sea el viejo por defecto) no se pisa; el 0 sigue siendo «no se compra».
    est = reglas_mod.normalizar_estrellas({"precios": {"item:casco": 8, "ropa:12": 3, "item:gaita": 0}})
    assert (est["precios"]["item:casco"], est["precios"]["ropa:12"], est["precios"]["item:gaita"]) == (8, 3, 0)
    assert est["precios"]["item:hacha"] == 6 and est["precios"]["calzado:1"] == 2


def test_el_calzado_se_puede_bloquear_y_el_original_no():
    assert "calzado:0" not in cat.CLAVES and {f"calzado:{i}" for i in range(1, 9)} <= cat.KIT_LIBRE
    assert cat.nombre_de("calzado:3") == "Calzado marrón cuero"
    partes = {"mx": "Ch22", "top": 0, "pants": 10, "hair": 4, "shoes": 3}
    assert "calzado:3" in cat.claves_de_avatar({"character": "peregrino", "parts": partes})
    (sust, *_) = cat.sustitutos({"character": "peregrino", "parts": partes}, {"calzado:3"})
    assert not (cat.claves_de_avatar(sust) & {"calzado:3"})
    assert cat.combinaciones_libres(["calzado:1"]) < cat.combinaciones_libres([])


def test_la_tienda_avisa_del_calzado_y_del_coste_de_cada_conjunto():
    """2/11: el calzado lleva candado y precio como el resto de colores; cada conjunto dice lo que le falta al jugador."""
    tienda = (RAIZ / "frontend/src/player/avatares3d/mixamo/TiendaDeRopa.tsx").read_text(encoding="utf-8")
    assert "claveCalzado(i)" in tienda and "faltaDeConjunto(aspecto, c, desbloqueos)" in tienda
    assert "t.conjuntoCompleto" in tienda and "t.conjuntoFalta(" in tienda
    puro = (RAIZ / "frontend/src/player/avatares3d/mixamo/desbloqueosTienda.ts").read_text(encoding="utf-8")
    assert "if (a.shoes > 0) salida.push(claveCalzado(a.shoes))" in puro
    panel = (RAIZ / "frontend/src/admin/components/vestuario/DesbloqueablesPanel.tsx").read_text(encoding="utf-8")
    assert "'hair', 'calzado', 'item'" in panel


def test_guardar_no_congela_los_precios_de_serie_y_si_los_del_organizador(sitio):
    """02/11: al guardar (catálogo, reglas…) sólo se queda en disco lo que el organizador cambió; lo demás sigue el
    precio por defecto de cada momento. «Precios de serie» (precios vacíos) lo devuelve todo a serie."""
    _activar(sitio, [], estrellas={"por_nodo": 1, "precios": {"item:casco": 9, "ropa:12": 0}})
    en_disco = main.load_config()["desbloqueables"]["estrellas"]["precios"]
    assert en_disco == {"item:casco": 9, "ropa:12": 0}, en_disco
    precios = _mios(sitio)["estrellas"]["precios"]
    assert precios["item:casco"] == 9 and precios["item:hacha"] == 6
    _guardar(sitio, estrellas={"por_nodo": 1, "precios": {}})
    assert main.load_config()["desbloqueables"]["estrellas"]["precios"] == {}
