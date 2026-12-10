# -*- coding: utf-8 -*-
"""30/11/2026: la tienda nueva (aprobada por el organizador).

- Estrellas sin red: la compra viaja en la cola de eventos con un id estable; el servidor la valida (su saldo y su
  precio, sin compras dobles) y la confirma o la rechaza (el móvil devuelve las estrellas). Nunca se gasta de más.
- Camino de premios (`estrellas_ganadas`), piezas de grupo y secretas (no se compran), packs con descuento.
- Estilos de camiseta y calzado en dos tonos: se guardan, se validan y se ofrecen sólo donde aguantan.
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
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-tienda-30-11-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import desbloqueables_catalogo as cat  # noqa: E402
from backend.app.runtime import desbloqueos as reglas_mod  # noqa: E402
from backend.app.runtime import personajes as pj  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
UNO = "PLAYER 1"
MIN = 60_000


def _iso(ms):
    return datetime.fromtimestamp(ms / 1000.0, tz=timezone.utc).isoformat().replace("+00:00", "Z")


@pytest.fixture
def sitio(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path)
    monkeypatch.setattr(main, "PERSONAJES_DB", str(tmp_path / "personajes.json"))
    monkeypatch.setattr(main, "admin_request_authorized", lambda request, data: True)
    monkeypatch.setattr(main, "MANUAL_POSITION_NOTICE_DB", str(tmp_path / "aviso_manual.json"))
    estado = {"cfg": dict(main.load_config())}
    estado["cfg"].pop("desbloqueables", None)
    monkeypatch.setattr(main, "load_config", lambda: dict(estado["cfg"]))
    monkeypatch.setattr(main, "save_config", lambda cfg: estado.update(cfg=dict(cfg)))
    main._desbloqueos_glue.olvidar_pendientes()
    cliente = TestClient(main.app)
    assert cliente.get("/api/game/PLAYER%201").status_code == 200
    return cliente


def _activar(cliente, reglas=(), **extra):
    revision = cliente.post("/api/admin/desbloqueables", json={}).json()["config"]["revision"]
    r = cliente.post("/api/admin/desbloqueables/guardar", json={"revision": revision, "activos": True, "reglas": list(reglas), **extra})
    assert r.status_code == 200, r.text


def _regalar(cliente, n):
    assert cliente.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": n}).status_code == 200


def _estado(cliente):
    r = cliente.get("/api/desbloqueos/PLAYER%201")
    assert r.status_code == 200, r.text
    return r.json()


def _compra(cid, clave=None, precio=3, pack=None):
    payload = {"precio": precio, **({"pack": pack} if pack else {"clave": clave})}
    return {"client_event_id": cid, "type": "estrellas_compra", "source": "tienda", "payload": payload}


def _nodo(cid, nivel):
    return {"client_event_id": cid, "type": "node_completed", "source": "offline_queue",
            "payload": {"code": "OK", "level_before": nivel, "time_spent_ms": 5_000,
                        "local_created_at": _iso(int(time.time() * 1000) - MIN)}}


def _sync(cliente, eventos):
    r = cliente.post("/api/events/sync", json={"user": UNO, "events": eventos})
    assert r.status_code == 200, r.text
    return r.json()["events"]


# ---------------------------------------------------------------- compra por la cola

def test_compra_sin_red_se_confirma_y_reenviarla_no_cobra_dos_veces(sitio):
    _activar(sitio)
    _regalar(sitio, 5)
    [r] = _sync(sitio, [_compra("c-1", "estilo:2", 3)])
    assert r["status"] == "synced" and not r["duplicate"]
    e = _estado(sitio)
    assert "estilo:2" in e["mios"] and e["estrellas"]["saldo"] == 2 and e["compras"]["c-1"] == "ok"
    # La respuesta se perdió y el móvil reenvía la misma: duplicado, sin cobrar.
    [r2] = _sync(sitio, [_compra("c-1", "estilo:2", 3)])
    assert r2["duplicate"] and _estado(sitio)["estrellas"]["saldo"] == 2
    # Otra compra (otro id) de la misma pieza: se rechaza y no cobra.
    [r3] = _sync(sitio, [_compra("c-2", "estilo:2", 3)])
    assert r3["status"] == "ignored" and r3["error"] == "compra_rechazada:ya_la_tienes"
    e = _estado(sitio)
    assert e["estrellas"]["saldo"] == 2 and e["compras"]["c-2"] == "ya_la_tienes"


def test_sin_estrellas_inventadas_ni_precio_alterado(sitio):
    _activar(sitio)
    _regalar(sitio, 2)
    [r] = _sync(sitio, [_compra("c-caro", "estilo:2", 3)])
    assert r["error"] == "compra_rechazada:faltan_estrellas"
    # El móvil dice que cuesta 1 (o manda un saldo): el servidor sólo mira su precio y su saldo.
    barata = _compra("c-barata", "estilo:2", 1)
    barata["payload"]["saldo"] = 99
    [r] = _sync(sitio, [barata])
    assert r["error"] == "compra_rechazada:precio_cambiado"
    for raro in ("3", 2.5, True, None):
        [r] = _sync(sitio, [_compra(f"c-{raro}", "estilo:3", raro)])
        assert r["error"] == "compra_rechazada:precio_invalido"
    e = _estado(sitio)
    assert e["estrellas"]["saldo"] == 2 and "estilo:2" not in e["mios"]
    assert e["compras"]["c-caro"] == "faltan_estrellas" and e["compras"]["c-barata"] == "precio_cambiado"


def test_lo_ganado_sin_red_se_puede_gastar_en_la_misma_tanda(sitio):
    _activar(sitio)
    eventos = [_nodo(f"n-{i}", i) for i in range(3)] + [_compra("c-3", "estilo:2", 3)]
    salida = _sync(sitio, eventos)
    assert salida[-1]["status"] == "synced", salida[-1]
    e = _estado(sitio)
    assert e["estrellas"]["saldo"] == 0 and e["estrellas"]["ganadas"] == 3 and "estilo:2" in e["mios"]


def test_el_saldo_nunca_baja_de_cero(sitio):
    _activar(sitio)
    _regalar(sitio, 3)
    _sync(sitio, [_compra("c-a", "estilo:2", 3)])
    _regalar(sitio, -50)
    assert _estado(sitio)["estrellas"]["saldo"] == 0
    [r] = _sync(sitio, [_compra("c-b", "estilo:3", 3)])
    assert r["error"] == "compra_rechazada:faltan_estrellas" and _estado(sitio)["estrellas"]["saldo"] == 0


def test_lo_de_grupo_y_lo_secreto_no_se_compra(sitio):
    _activar(sitio, [
        {"id": "g", "cuando": {"tipo": "juego_grupo"}, "da": ["item:casco"]},
        {"id": "s", "cuando": {"tipo": "secreto", "nodo": "103"}, "da": ["item:monteira"]},
    ])
    _regalar(sitio, 20)
    e = _estado(sitio)
    assert "item:casco" not in e["estrellas"]["precios"] and "item:monteira" not in e["estrellas"]["precios"]
    assert e["pistas"]["item:monteira"] == "Se consigue: Búscalo en la ruta", "la pista no dice qué nodo es"
    assert "Juego de grupo" in e["pistas"]["item:casco"]
    for cid, clave in (("c-g", "item:casco"), ("c-s", "item:monteira")):
        [r] = _sync(sitio, [_compra(cid, clave, 6)])
        assert r["error"] == "compra_rechazada:no_se_compra"
    assert "g" not in e["progreso"], "lo de grupo no enseña una barra que no avanza"


def test_el_camino_de_premios_cuenta_lo_ganado_no_lo_gastado(sitio):
    _activar(sitio, [{"id": "c3", "cuando": {"tipo": "estrellas_ganadas", "n": 3}, "da": ["estilo:1"]}])
    _regalar(sitio, 3)  # lo regalado cuenta
    e = _estado(sitio)
    assert "estilo:1" in e["mios"] and e["progreso"]["c3"] == {"actual": 3, "meta": 3}
    _sync(sitio, [_compra("c-x", "estilo:2", 3)])
    assert _estado(sitio)["progreso"]["c3"]["actual"] == 3, "gastar no hace retroceder"


def test_un_pack_se_compra_junto_con_descuento(sitio):
    _activar(sitio)
    _regalar(sitio, 30)
    cfg = main._desbloqueos_glue.config()
    bloq = reglas_mod.bloqueadas(cfg)
    faltan = [c for c in cat.PACKS["mar"] if c in bloq]
    precio = cat.precio_de_pack([cfg["estrellas"]["precios"][c] for c in faltan])
    [mal] = _sync(sitio, [_compra("p-0", precio=precio + 1, pack="mar")])
    assert mal["error"] == "compra_rechazada:precio_cambiado"
    [r] = _sync(sitio, [_compra("p-1", precio=precio, pack="mar")])
    assert r["status"] == "synced"
    e = _estado(sitio)
    assert set(faltan) <= set(e["mios"]) and e["estrellas"]["gastadas"] == precio and e["estrellas"]["saldo"] == 30 - precio
    [otra] = _sync(sitio, [_compra("p-2", precio=precio, pack="mar")])
    assert otra["error"] == "compra_rechazada:ya_la_tienes"


def test_estilo_y_suela_se_guardan_y_se_validan():
    base = {"character": "peregrino", "parts": {"mx": "Ch01", "top": 0, "est": 2, "sole": 3}}
    assert pj.normalizar_avatar(base)["parts"]["est"] == 2
    assert pj.normalizar_avatar({**base, "parts": {**base["parts"], "est": pj.MIXAMO_ESTILOS}}) is None
    assert pj.normalizar_avatar({**base, "parts": {**base["parts"], "sole": pj.MIXAMO_COLORES_CALZADO}}) is None
    assert {"estilo:2", "calzado:3"} <= cat.claves_de_avatar(base)
    # Sin estilo ni suela, lo guardado de antes no cambia (mismo hash).
    viejo = {"character": "peregrino", "parts": {"mx": "Ch01", "top": 0}}
    assert pj.hash_de_avatar(viejo) == pj.hash_de_avatar(pj.normalizar_avatar(viejo))
    sustituto = cat.sustitutos(base, {"estilo:2", "calzado:3"})[0]
    assert "est" not in sustituto["parts"] and "sole" not in sustituto["parts"]


# ---------------------------------------------------------------- lo del móvil (Node)

@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "tienda_30_11.cjs")],
                       capture_output=True, text=True, timeout=120, encoding="utf-8")
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


def test_monedero_sin_red_nunca_gasta_de_mas(js):
    m0, m1, m2 = js["monedero"]["m0"], js["monedero"]["m1"], js["monedero"]["m2"]
    assert m0["disponible"] == 4 and m0["ganadasEnTotal"] == 4
    assert (m1["confirmadas"], m1["ganadasSinConfirmar"], m1["gastoSinConfirmar"], m1["disponible"]) == (4, 2, 3, 3)
    assert m1["ganadasEnTotal"] == 6
    assert m2["disponible"] == 0, "nunca por debajo de cero"
    assert js["puede"] == {"justo": True, "pasa": False, "cero": False, "trasCompras": False}


def test_confirmar_devolver_y_perdidas(js):
    assert js["resolver"] == {"confirmadas": ["u:1"], "devueltas": [["u:2", "precio_cambiado"], ["u:3", "perdida"]], "vivas": ["u:4"]}
    assert js["sinCola"] == 1, "sin saber la cola, no se da nada por perdido"
    assert js["porMios"] == 1 and js["packConfirmado"] == 1
    assert js["conCompras"] == {"libre": True, "otraSigue": True}


def test_camino_y_procedencia(js):
    assert js["camino"] == [[3, True, True], [9, False, False]] and js["siguiente"] == 9
    assert js["procedencia"] == ["grupo", "secreto", "ruta", "tienda"]


def test_estilos_por_personaje(js):
    assert js["estilos"] == len(cat.NOMBRES_ESTILO) == pj.MIXAMO_ESTILOS
    assert js["todosLosPatronesEnSombreador"] and js["lisaSiempre"]
    assert js["noValen"], "la revisión por captura deja estilos fuera en algún personaje"
    assert js["noSeOfrecen"] and js["seGuardadoSePintaLiso"]
    assert js["parts"] == {"mx": "Ch01", "top": 0, "pants": 10, "hair": 4, "shoes": 1, "est": 2, "sole": 2}
    assert js["vuelta"]["est"] == 2 and js["vuelta"]["sole"] == 2
    assert js["sinEstiloIgualQueAntes"] == '{"mx":"Ch01","top":0,"pants":10,"hair":4}'
    assert js["rechaza"] == {"estiloFuera": True, "suelaFuera": True}
    assert {"estilo:2", "calzado:1", "calzado:2"} <= set(js["clavesConEstilo"])


def test_los_packs_son_los_del_movil(js):
    assert {k: sorted(v) for k, v in js["packs"].items()} == {k: sorted(v) for k, v in cat.PACKS.items()}
    assert js["precioDePack"] == [cat.precio_de_pack([2, 2, 3]), cat.precio_de_pack([4]), cat.precio_de_pack([1])] == [6, 3, 1]
    assert js["packsSinChoques"]
    assert js["complementosNoValen"] and js["packsConComplementosQueValen"], "un pack nunca trae algo que no se ve"

    assert js["packLluvia"] == {"claves": ["ropa:9", "estilo:11"], "precio": 5, "sinDescuento": 6}


def test_estado_dice_como_consiguio_cada_pieza(sitio):
    """10/12: `fuentes` = compra / admin / regla:<id>, para que la tienda diga «Comprada», «Regalo»…"""
    _activar(sitio)
    _regalar(sitio, 5)
    _sync(sitio, [_compra("f-1", "estilo:2", 3)])
    f = _estado(sitio)["fuentes"]
    assert f["estilo:2"] == "compra"
