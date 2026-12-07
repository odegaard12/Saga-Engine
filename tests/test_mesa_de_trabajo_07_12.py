# -*- coding: utf-8 -*-
"""Revisión del 07/12/2026: mesa de trabajo, objetos que se gastan y «+1 nodo» del organizador.

Se ejecuta la lógica TS del móvil (tests/js/mesa_de_trabajo_07_12.cjs, en el navegador de mentira) y su cola se sube al
servidor de verdad. Misión sintética, ningún dato de la ruta real:

  601 coleccionable de mapa «gemas_antiguas»
  602 coleccionable de mapa «fragmento_escudo»
  603 coleccionable de mapa «hilo_plata»
  604 puerta: pide «sello» (el que sale de la receta forge_seal) y lo GASTA
  605 final

Sin Node o sin frontend/node_modules, lo del móvil se salta.
"""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-mesa-07-12-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
ARNES = RAIZ / "tests" / "js" / "mesa_de_trabajo_07_12.cjs"
USUARIO = "PLAYER 1"
BASE = {"lat": 40.5, "lon": -3.5, "radius": 25}
CHECK = {"type": "checkpoint", "config": {}}
INGREDIENTES = ("gemas_antiguas", "fragmento_escudo", "hilo_plata")


def mision():
    def coleccionable(id_, item, etiqueta):
        return {
            "id": id_, "title": etiqueta, **BASE, "physical_node_kind": "collectible",
            "physical_item_id": item, "physical_item_label": etiqueta, "is_map_collectible": True,
            "minigame": CHECK, "config": {"is_map_collectible": True},
        }

    return [
        coleccionable(601, "gemas_antiguas", "Gemas antiguas"),
        coleccionable(602, "fragmento_escudo", "Fragmento de escudo"),
        coleccionable(603, "hilo_plata", "Hilo de plata"),
        {
            "id": 604, "title": "Puerta del sello", **BASE, "minigame": CHECK,
            "config": {"required_item_id": "sello", "required_item_label": "Sello", "required_item_consume": True},
        },
        {"id": 605, "title": "Final", **BASE, "minigame": CHECK, "config": {"success_code": "FIN-605"}},
    ]


@pytest.fixture
def cliente(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path)
    main.save_stages(main.STAGES_DB, mision())
    main.set_player_progress_level(USUARIO, 0)
    monkeypatch.setattr(main, "admin_request_authorized", lambda request, data: True)
    cliente = TestClient(main.app)
    main.clear_player_rate_limits()
    assert cliente.get("/api/game/PLAYER%201").status_code == 200
    return cliente


def _node(*argumentos):
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    proceso = subprocess.run(
        [node, str(ARNES), *map(str, argumentos)], capture_output=True, text=True, encoding="utf-8", timeout=240, cwd=str(RAIZ)
    )
    assert proceso.returncode == 0, proceso.stderr[-3000:]
    return json.loads(proceso.stdout)


def _partida(cliente, tmp_path, nombre="partida.json"):
    partida = cliente.get("/api/game/PLAYER%201?offline_pack=true").json()
    fichero = tmp_path / nombre
    fichero.write_text(json.dumps(partida), encoding="utf-8")
    return partida, fichero


def _cuenta(item):
    return main.count_player_inventory_item(USUARIO, item)


def _sync(cliente, cuerpo):
    r = cliente.post("/api/events/sync", json=cuerpo)
    assert r.status_code == 200, r.text
    return r.json()


def _n(mochila, item):
    return sum(o["n"] for o in mochila if o["id"] == item and o["estado"] != "used")


def _hidratado(cliente, tmp_path, movil):
    """Lo que lleva el móvil tras volver a abrir la app con red (la mochila que le devuelve /api/game)."""
    partida, _ = _partida(cliente, tmp_path, "partida_despues.json")
    estado = tmp_path / "estado.json"
    estado.write_text(json.dumps({"local": movil["local"], "partida": partida}), encoding="utf-8")
    return _node("hidratar", estado)["mochila_local"]


# ------------------------------------------------------------------ la mesa de trabajo


def test_lo_fabricado_no_se_duplica_al_volver_a_leer_la_mochila_del_servidor(cliente, tmp_path):
    """El servidor devuelve las recogidas con su `grant_id`, también la del sello fabricado (`craft:…:out:sello`); el
    móvil no la tenía apuntada y la sumaba otra vez: «Sello ×2» con una sola fabricación."""
    _, fichero = _partida(cliente, tmp_path)
    movil = _node("fabricar", fichero, "solo_fabricar")
    assert movil["fabricado"] is True
    assert _n(movil["mochila_local"], "sello") == 1

    _sync(cliente, movil["cuerpo"])
    assert _cuenta("sello") == 1
    assert all(_cuenta(i) == 0 for i in INGREDIENTES), "los ingredientes gastados no vuelven en el servidor"

    despues = _hidratado(cliente, tmp_path, movil)
    assert _n(despues, "sello") == 1, despues
    assert all(_n(despues, i) == 0 for i in INGREDIENTES), "ni resucitan los ingredientes"


def test_fabricar_y_gastar_el_sello_sin_red_llega_entero_y_sin_resucitar_nada(cliente, tmp_path):
    _, fichero = _partida(cliente, tmp_path)
    movil = _node("fabricar", fichero, "consumir")
    assert movil["gasto_ok"] is True and movil["nivel"] == 4
    assert _n(movil["mochila_local"], "sello") == 0

    # Orden de la cola: recogidas, fabricación (gastos y recogida) y, DETRÁS, el avance que gasta el sello.
    respuesta = _sync(cliente, movil["cuerpo"])
    avances = [e for e in respuesta["events"] if e["type"] == "node_completed"]
    assert [e["status"] for e in avances] == ["synced"] * 4, respuesta
    assert main.get_player_progress_level(USUARIO, 0) == 4
    assert _cuenta("sello") == 0, "el sello fabricado se gastó una sola vez"

    # El móvil no vio la respuesta y vuelve a subir lo mismo: nada cambia.
    segunda = _sync(cliente, movil["cuerpo"])
    assert all(e["duplicate"] for e in segunda["events"])
    assert main.get_player_progress_level(USUARIO, 0) == 4 and _cuenta("sello") == 0

    despues = _hidratado(cliente, tmp_path, movil)
    assert _n(despues, "sello") == 0, "lo gastado no resucita al volver a leer la mochila"
    assert all(_n(despues, i) == 0 for i in INGREDIENTES)


def test_el_nodo_que_gasta_el_sello_se_abre_aunque_la_fabricacion_llegue_en_otra_tanda(cliente, tmp_path):
    _, fichero = _partida(cliente, tmp_path)
    movil = _node("fabricar", fichero, "consumir")
    eventos = movil["cuerpo"]["events"]
    # Tandas de a uno, en el orden de la cola (la subida se corta a cada paso): igual de bien.
    for evento in eventos:
        _sync(cliente, {**movil["cuerpo"], "events": [evento]})
    assert main.get_player_progress_level(USUARIO, 0) == 4
    assert _cuenta("sello") == 0


# ------------------------------------------------------------------ el nodo no se completó: el objeto no se pierde


@pytest.mark.parametrize("motivo", ["missing_required_item", "too_far_from_node", "invalid_completion_code:not_opened"])
def test_si_el_servidor_rechaza_el_nodo_para_siempre_el_objeto_gastado_vuelve(cliente, tmp_path, motivo):
    """Sin cobertura el móvil gasta el sello al dar el nodo por bueno. Si luego el servidor lo rechaza (definitivo),
    el jugador repite el nodo y antes se encontraba sin el objeto que acababa de fabricar."""
    _, fichero = _partida(cliente, tmp_path)
    r = _node("rechazo", fichero, motivo)
    assert _n(r["antes"], "sello") == 0, "al darlo por bueno sin red el móvil lo gasta"
    assert _n(r["despues"], "sello") == 1, "rechazado el nodo, el sello vuelve (una sola vez, aunque la cola se repase)"


def test_un_rechazo_pasajero_no_devuelve_nada(cliente, tmp_path):
    """«behind» se reintenta: el nodo sigue en cola y su objeto sigue gastado."""
    _, fichero = _partida(cliente, tmp_path)
    r = _node("rechazo", fichero, "behind")
    assert _n(r["despues"], "sello") == 0


# ------------------------------------------------------------------ «+1 nodo» sobre nodos de pegatina QR
#
#  701 coleccionable de pegatina «llave_vieja»        (el móvil lo entrega con `qr-nodo:701`)
#  702 pista de pegatina «pista_del_faro»             (clase `clue`)
#  703 puerta: pide la pista y la gasta
#  704 final


def mision_de_pegatinas():
    return [
        {
            "id": 701, "title": "Llave vieja", **BASE, "minigame": CHECK, "physical_node_kind": "collectible",
            "physical_item_id": "llave_vieja", "physical_item_label": "Llave vieja", "qr_payload": "SAGA_PEGATINA_701",
            "physical_qr": {"item_id": "llave_vieja", "kind": "collectible"}, "config": {},
        },
        {
            "id": 702, "title": "Pista del faro", **BASE, "minigame": CHECK, "physical_node_kind": "clue",
            "physical_item_id": "pista_del_faro", "physical_item_label": "Pista del faro",
            "qr_payload": "SAGA_PEGATINA_702", "physical_qr": {"item_id": "pista_del_faro", "kind": "clue"}, "config": {},
        },
        {
            "id": 703, "title": "Puerta de la pista", **BASE, "minigame": CHECK,
            "config": {"required_item_id": "pista_del_faro", "required_item_label": "Pista del faro",
                       "required_item_consume": True},
        },
        {"id": 704, "title": "Final", **BASE, "minigame": CHECK, "config": {"success_code": "FIN-704"}},
    ]


@pytest.fixture
def panel(monkeypatch, tmp_path, cliente):
    main.save_stages(main.STAGES_DB, mision_de_pegatinas())
    main.set_player_progress_level(USUARIO, 0)
    monkeypatch.setattr(main, "ADMIN_OPS_DB", str(tmp_path / "admin_ops.json"))
    return cliente


def _saltar(cliente):
    r = cliente.post("/api/admin/profile-action", json={"profile_id": USUARIO, "action": "level_next"})
    assert r.status_code == 200, r.text
    return r.json()


def _recogida_por_la_cola(nodo, item):
    return {
        "client_event_id": f"pegatina-{nodo}", "type": "qr_scanned", "source": "qr",
        "payload": {
            "inventory_item_id": item, "inventory_label": item, "inventory_action": "collected", "inventory_quantity": 1,
            "grant_id": f"qr-nodo:{nodo}", "local_created_at": "2099-01-01T00:00:00Z",
        },
    }


def test_saltar_un_nodo_de_pegatina_no_duplica_lo_que_el_movil_ya_recogio_sin_red(panel):
    """El móvil entrega la pegatina con `qr-nodo:<nodo>`; «+1 nodo» la entregaba con `collect:<nodo>`: dos claves
    distintas para lo mismo, y la llave entraba dos veces cuando la recogida de la cola llegaba antes o después."""
    _sync(panel, {"user": USUARIO, "events": [_recogida_por_la_cola(701, "llave_vieja")]})
    assert _cuenta("llave_vieja") == 1
    r = _saltar(panel)
    assert r["entregado"] == [] and any("no se duplica" in a for a in r["avisos"]), r
    assert _cuenta("llave_vieja") == 1


def test_saltar_un_nodo_de_pegatina_y_luego_llega_la_recogida_de_la_cola_cuenta_una_sola_vez(panel):
    r = _saltar(panel)
    assert [(e["item_id"], e["quantity"]) for e in r["entregado"]] == [("llave_vieja", 1)]
    _sync(panel, {"user": USUARIO, "events": [_recogida_por_la_cola(701, "llave_vieja")]})
    assert _cuenta("llave_vieja") == 1
    assert main.inventory_snapshot_for_player(USUARIO)["items"][0]["quantity"] == 1


def test_saltar_una_pista_de_pegatina_entrega_el_objeto_y_la_puerta_que_lo_pide_se_abre(panel):
    _saltar(panel)  # 701
    r = _saltar(panel)  # 702: clase «clue», no coleccionable de mapa: antes no entregaba nada
    assert [(e["item_id"], e["origen"]) for e in r["entregado"]] == [("pista_del_faro", "pegatina")], r
    assert _cuenta("pista_del_faro") == 1
    respuesta = panel.post("/api/advance", json={"user": USUARIO, "code": "OK", "level_before": 2, "time_spent_ms": 20_000})
    assert respuesta.json()["status"] == "ok", respuesta.text
    assert _cuenta("pista_del_faro") == 0, "la puerta la gasta, una vez"
    # Reintento del mismo avance (la respuesta se perdió): ni falla ni gasta otra vez.
    otra = panel.post("/api/advance", json={"user": USUARIO, "code": "OK", "level_before": 2, "time_spent_ms": 20_000})
    assert otra.json()["status"] == "ok" and _cuenta("pista_del_faro") == 0


def test_la_mochila_no_tiene_boton_de_usar_y_lo_explica():
    """Los objetos (coleccionables e ingredientes) sólo se gastan al fabricar o al abrir el nodo que los pide: ningún
    camino de la mochila descuenta unidades a mano."""
    panel = (RAIZ / "frontend/src/player/components/InventoryPanel.tsx").read_text(encoding="utf-8")
    assert "markInventoryItemUsed" not in panel and "handleUseItem" not in panel and "inventory_action" not in panel
    assert "data-saga-sin-uso-manual" in panel
    textos = (RAIZ / "frontend/src/player/components/textosDePantallas.ts").read_text(encoding="utf-8")
    assert textos.count("usarAviso:") == 2


def test_el_servidor_no_descuenta_un_uso_manual_de_un_coleccionable(cliente):
    _sync(cliente, {"user": USUARIO, "events": [
        {"client_event_id": "c1", "type": "qr_scanned", "payload": {
            "inventory_item_id": "gemas_antiguas", "inventory_action": "collected", "inventory_quantity": 3,
            "grant_id": "collect:601", "local_created_at": "2099-01-01T00:00:00Z"}},
    ]})
    assert _cuenta("gemas_antiguas") == 3
    for i, (tipo, extra) in enumerate([("qr_scanned", {}), ("inventory_item_used", {}), ("manual", {"inventory_quantity": 3})]):
        r = _sync(cliente, {"user": USUARIO, "events": [
            {"client_event_id": f"u{i}", "type": tipo if tipo != "manual" else "qr_scanned", "payload": {
                "inventory_item_id": "gemas_antiguas", "inventory_action": "used", "local_created_at": "2099-01-01T00:00:00Z", **extra}},
        ]})
        assert r["events"][0]["status"] == "ignored", r
    assert _cuenta("gemas_antiguas") == 3, "ningún uso manual gasta un coleccionable"
    # El gasto de la mesa (con su craft:) sí cuenta.
    _sync(cliente, {"user": USUARIO, "events": [
        {"client_event_id": "f1", "type": "qr_scanned", "payload": {
            "inventory_item_id": "gemas_antiguas", "inventory_action": "used", "inventory_quantity": 1,
            "grant_id": "craft:forge_seal:x:in:gemas_antiguas", "local_created_at": "2099-01-01T00:00:00Z"}},
    ]})
    assert _cuenta("gemas_antiguas") == 2


def test_saltar_el_mismo_nodo_de_pegatina_dos_veces_no_duplica(panel):
    _saltar(panel)
    main.set_player_progress_level(USUARIO, 0, desde_admin=True)
    _saltar(panel)
    assert _cuenta("llave_vieja") == 1
