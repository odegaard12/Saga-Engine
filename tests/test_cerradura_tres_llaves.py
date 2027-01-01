# -*- coding: utf-8 -*-
"""Cerradura de tres llaves (30/11).

Puras: la revisión de un cofre (confirmado, pendiente, dudoso) y las llaves. Con el servidor: lo que se baja el móvil
(sólo las semillas de SU grupo), el avance del cofre con y sin red, el +1 min de la llave prestada, las trampas (abrir
antes de que el compañero tuviera la llave, llave ganada lejos, combinación ajena) y el premio en estrellas, que se quita
solo si la apertura es dudosa.
"""
import os
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-cofre-"))

import main  # noqa: E402
from backend.app.runtime import cerradura  # noqa: E402
from test_equipos import JUG, NODO_COFRE, _admin, _avanzar, _formar, _jugador, mision  # noqa: E402,F401

# ---------------------------------------------------------------------------
# Revisión de un cofre (pura)
# ---------------------------------------------------------------------------


def _f(j, s, llave=None, abierto=None, ok=1, prestadas=(), lejos=0):
    return {"jugador": j, "simbolo": s, "llave_ms": llave, "llave_lejos": lejos, "abierto_ms": abierto,
            "combinacion_ok": ok, "prestadas": list(prestadas)}


def test_lo_que_el_movil_ya_sabe_va_puesto_al_teclear():
    """01/01: había que acordarse también del número propio, y desde el teclado no se podía volver al cofre."""
    s = (Path(__file__).resolve().parent.parent / "frontend/src/player/minigames/families/cerradura/CerraduraRuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "const combinacion = [0, 1, 2].map((i) => valorDe(i) ?? tecleado[faltan.indexOf(i)])" in s
    assert "probar(estado, config, combinacion)" in s
    # De la semilla de ahora: con los equipos rehechos, el número guardado ya no abriría nunca.
    assert "llaveDeSemilla(config.cerraduras[i].semilla)" in s and ".valor}" not in s
    assert "setPaso('cofre'))" in s


def test_cofre_confirmado_pendiente_y_completo():
    m = ["x", "y", "z"]
    r = cerradura.revisar([_f("x", 0, 100, 500), _f("y", 1, 200, 600), _f("z", 2, 300, 700)], m)
    assert {k: v["estado"] for k, v in r.items() if k != "completo"} == {"x": "confirmado", "y": "confirmado", "z": "confirmado"}
    assert r["completo"]
    r = cerradura.revisar([_f("x", 0, 100, 500)], m)
    assert r["x"]["estado"] == "pendiente" and not r["completo"]


def test_cofre_dudoso_abierto_antes_de_que_el_companero_tuviera_la_llave():
    m = ["x", "y", "z"]
    tarde = 500 + cerradura.TOLERANCIA_RELOJ_MS + 1
    r = cerradura.revisar([_f("x", 0, 100, 500), _f("y", 1, tarde), _f("z", 2, 300)], m)
    assert r["x"] == {"estado": "dudoso", "motivos": ["antes_de_tiempo"]}
    # Si jugó su llave (prestada), no depende de cuándo la ganó él.
    r = cerradura.revisar([_f("x", 0, 100, 500, prestadas=[1]), _f("y", 1, tarde), _f("z", 2, 300)], m)
    assert r["x"]["estado"] == "confirmado"


def test_cofre_dudoso_por_llave_lejos_o_combinacion_y_libres_sin_dueno():
    r = cerradura.revisar([_f("x", 0, 100, 500), _f("y", 1, 200, lejos=1)], ["x", "y"])
    assert r["x"]["motivos"] == ["llave_lejos"]  # ▲ no tiene dueño: libre, no cuenta
    r = cerradura.revisar([_f("x", 0, 100, 500, ok=0)], ["x"])
    assert r["x"]["motivos"] == ["combinacion"]
    r = cerradura.revisar([_f("x", 0, 100, 500)], ["x"])
    assert r["x"]["estado"] == "confirmado" and r["completo"]


def test_cerraduras_por_turnos_y_llave_estable():
    assert cerradura.cerraduras(["a", "b", "c", "d", "e"]) == [["a", "d"], ["b", "e"], ["c"]]
    s = cerradura.semilla("secreto", 7, "faro", 1)
    assert s == cerradura.semilla("secreto", 7, "faro", 1) != cerradura.semilla("secreto", 7, "ria", 1)
    assert 0 <= cerradura.llave(s) <= 9


def _cofre_de(cliente, j):
    """Lo que el móvil tiene del cofre: sale de /api/game con el paquete offline."""
    datos = cliente.get(f"/api/game/{j}?offline_pack=true").json()
    nodo = next(s for s in datos["stages"] if str(s["id"]) == str(NODO_COFRE))
    config = (nodo.get("minigame") or {}).get("config") or nodo.get("config") or {}
    return nodo, config, datos


def _iso(minutos_atras=0.0):
    return (datetime.now(timezone.utc) - timedelta(minutes=minutos_atras)).isoformat().replace("+00:00", "Z")


def _evidencia_cofre(config, combinacion, prestadas=(), fallos=0):
    return {"v": 1, "via": "juego", "cofre": {"simbolo": config["mio"], "combinacion": combinacion,
                                               "prestadas": list(prestadas), "fallos": fallos,
                                               "llaves_ms": {}}}


def _llaves(config):
    return [cerradura.llave(c["semilla"]) for c in config["cerraduras"]]


def _llave_ganada(cliente, j, config, minutos_atras, lejos=False):
    lat = 40.6 if lejos else 40.5
    evento = {"client_event_id": f"{j}:llave:{uuid.uuid4().hex[:8]}", "type": "llave_ganada", "node_id": str(NODO_COFRE),
              "payload": {"simbolo": config["mio"], "local_created_at": _iso(minutos_atras),
                          "evidence": {"gps": [{"t": 1, "lat": lat, "lon": -3.5, "acc": 5, "src": "real"}]}}}
    r = cliente.post("/api/events/sync", json={"user": j, "events": [evento]})
    assert r.status_code == 200 and r.json()["events"][0]["status"] != "failed", r.text


def test_el_movil_recibe_solo_las_semillas_de_su_grupo(mision):
    _formar(_admin())
    ana, dani = _jugador("Ana"), _jugador("Dani")
    _, ca, _ = _cofre_de(ana, "Ana")
    _, cd, _ = _cofre_de(dani, "Dani")
    assert ca["equipo"] == "faro" and cd["equipo"] == "ria"
    assert [[d["id"] for d in c["duenos"]] for c in ca["cerraduras"]] == [["Ana"], ["Bea"], ["Cris"]]
    assert {c["semilla"] for c in ca["cerraduras"]}.isdisjoint({c["semilla"] for c in cd["cerraduras"]})
    assert _llaves(ca) == cerradura.combinacion_esperada(main, NODO_COFRE, "Ana")


def test_cofre_con_y_sin_red_premio_y_trampas(mision, monkeypatch):
    _formar(_admin())
    cli = {j: _jugador(j) for j in JUG}
    conf = {j: _cofre_de(cli[j], j)[1] for j in JUG}
    for j in JUG:
        _avanzar(cli[j], j, 0)
    faro = _llaves(conf["Ana"])
    ria = _llaves(conf["Dani"])

    # Faro, todos juntos: Ana y Bea con red, Cris sin red (cola). Llaves ganadas hace 3 min, abiertos ahora.
    for j in ("Ana", "Bea", "Cris"):
        _llave_ganada(cli[j], j, conf[j], 3)
    _avanzar(cli["Ana"], "Ana", 1, _evidencia_cofre(conf["Ana"], faro))
    _avanzar(cli["Bea"], "Bea", 1, _evidencia_cofre(conf["Bea"], faro))
    cola = {"client_event_id": f"Cris:fin:{uuid.uuid4().hex[:6]}", "type": "node_completed", "node_id": str(NODO_COFRE),
            "payload": {"code": "OK", "level_before": 1, "time_spent_ms": 15_000, "penalty_ms": 0,
                        "local_created_at": _iso(1), "evidence": _evidencia_cofre(conf["Cris"], faro)}}
    r = cli["Cris"].post("/api/events/sync", json={"user": "Cris", "events": [cola]})
    assert r.json()["events"][0]["status"] == "synced", r.text

    # Ría: Dani juega la llave de Fran (que no llega) con +1 min; Eva abre ANTES de que Fran gane la suya (trampa).
    _llave_ganada(cli["Dani"], "Dani", conf["Dani"], 5)
    _llave_ganada(cli["Eva"], "Eva", conf["Eva"], 5)
    _avanzar(cli["Dani"], "Dani", 1, _evidencia_cofre(conf["Dani"], ria, prestadas=[2]))
    _avanzar(cli["Eva"], "Eva", 1, _evidencia_cofre(conf["Eva"], ria))
    _llave_ganada(cli["Fran"], "Fran", conf["Fran"], -10)  # la gana 10 min DESPUÉS de que Eva abriese
    # Y una combinación ajena (la de Faro) no confirma.
    _avanzar(cli["Fran"], "Fran", 1, _evidencia_cofre(conf["Fran"], faro))

    timers = main.load_player_timers()
    assert timers["Dani"]["nodos"]["1"]["penalty_ms"] >= cerradura.PENALIZACION_PRESTADA_MS
    assert int(timers["Ana"]["nodos"]["1"].get("penalty_ms") or 0) == 0

    informe = {c["equipo"]: c for c in cerradura.informe(main)}
    estados = {j: a["estado"] for c in informe.values() for j, a in c["aperturas"].items()}
    assert estados == {"Ana": "confirmado", "Bea": "confirmado", "Cris": "confirmado",
                       "Dani": "confirmado", "Eva": "dudoso", "Fran": "dudoso"}, estados
    assert informe["faro"]["completo"]
    assert informe["ria"]["aperturas"]["Eva"]["motivos"] == ["antes_de_tiempo"]
    assert "combinacion" in informe["ria"]["aperturas"]["Fran"]["motivos"]
    # Premio: 2 por abrir + 1 por cofre completo; a la dudosa no le llega nada (se quita sola).
    assert cerradura.estrellas_de_cofres(main, "Ana") == 3
    assert cerradura.estrellas_de_cofres(main, "Dani") == 2
    assert cerradura.estrellas_de_cofres(main, "Eva") == 0
    # El nodo y el tiempo no se tocan: Eva sigue con el cofre superado.
    assert main.get_player_progress_level("Eva", 0) == 2


def test_llave_ganada_lejos_del_cofre_es_dudosa(mision):
    _formar(_admin())
    cli = {j: _jugador(j) for j in ("Ana", "Bea", "Cris")}
    conf = {j: _cofre_de(cli[j], j)[1] for j in cli}
    for j in cli:
        _avanzar(cli[j], j, 0)
    faro = _llaves(conf["Ana"])
    _llave_ganada(cli["Ana"], "Ana", conf["Ana"], 3)
    _llave_ganada(cli["Bea"], "Bea", conf["Bea"], 3, lejos=True)  # ~11 km del cofre: se la dijeron por teléfono
    _llave_ganada(cli["Cris"], "Cris", conf["Cris"], 3)
    _avanzar(cli["Ana"], "Ana", 1, _evidencia_cofre(conf["Ana"], faro))
    aperturas = next(c for c in cerradura.informe(main) if c["equipo"] == "faro")["aperturas"]
    assert aperturas["Ana"] == {"estado": "dudoso", "motivos": ["llave_lejos"]}


def test_reiniciar_a_un_jugador_olvida_su_cofre(mision):
    _formar(_admin())
    ana = _jugador("Ana")
    conf = _cofre_de(ana, "Ana")[1]
    _avanzar(ana, "Ana", 0)
    _avanzar(ana, "Ana", 1, _evidencia_cofre(conf, _llaves(conf), prestadas=[1, 2]))
    assert any(c["aperturas"].get("Ana") for c in cerradura.informe(main))
    r = _admin().post("/api/admin/profile-action", json={"profile_id": "Ana", "action": "reset_profile"})
    assert r.status_code == 200, r.text
    assert not any(c["aperturas"].get("Ana") for c in cerradura.informe(main))


# ---------------------------------------------------------------------------
# El móvil (tests/js/cerradura.cjs): la misma llave que el servidor y el flujo sin red
# ---------------------------------------------------------------------------


def test_el_movil_saca_la_misma_llave_que_el_servidor_y_cobra_las_prestadas():
    import json
    import shutil
    import subprocess
    from pathlib import Path

    import pytest

    raiz = Path(__file__).resolve().parents[1]
    node = shutil.which("node")
    if not node or not (raiz / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    semillas = [cerradura.semilla("clave", 9, "faro", i) for i in range(3)]
    r = subprocess.run([node, str(raiz / "tests" / "js" / "cerradura.cjs"), json.dumps(semillas)],
                       capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    js = json.loads(r.stdout)
    assert js["llaves"] == [cerradura.llave(s) for s in semillas]
    # La libre no cuenta como prestada; la del compañero, +1 min.
    assert js["prestadas"] == [1] and js["penalizacion"] == 60_000
    assert js["malaAbre"] is False and js["fallos"] == 1 and js["buenaAbre"] is True
    assert js["evidencia"]["cofre"]["prestadas"] == [1] and js["evidencia"]["cofre"]["fallos"] == 1
    assert cerradura.penalizacion_minima(js["evidencia"]) == 60_000
    assert js["esperas"] == [0, 0, 10_000, 20_000, 60_000]


def test_el_reloj_del_cofre_arranca_al_teclear_no_al_abrir_la_hoja():
    from pathlib import Path

    raiz = Path(__file__).resolve().parents[1] / "frontend" / "src" / "player"
    hoja = (raiz / "components" / "InteractionSheet.tsx").read_text(encoding="utf-8")
    assert "'cerradura_tres_llaves'," in hoja.split("const XOGOS_QUE_AVISAN = [")[1].split("]")[0]
    pantalla = (raiz / "minigames" / "families" / "cerradura" / "CerraduraRuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "onComezar?.()" in pantalla.split("function teclear()")[1].split("function abrir()")[0]
    assert "useSinRetoEnPantalla(paso !== 'reto')" in pantalla


def test_con_equipos_desiguales_nadie_paga_por_serlo():
    # 4 o 5: las tres cerraduras tienen dueño (nadie juega la de otro por obligación). 1 o 2: las que no tienen dueño
    # son libres (sin +1 min). Y el reloj empieza al teclear, así que jugar dos retos no cuenta tiempo.
    for n in (3, 4, 5, 6):
        assert all(cerradura.cerraduras([f"j{i}" for i in range(n)])), n
    assert cerradura.cerraduras(["a", "b"]) == [["a"], ["b"], []]
    assert cerradura.penalizacion_minima({"cofre": {"prestadas": []}}) == 0
