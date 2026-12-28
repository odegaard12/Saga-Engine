# -*- coding: utf-8 -*-
"""26/11: el panel reenvía sus últimas acciones si el servidor cambia.

Lo encontró el ensayo: un «+1 nodo» del panel hecho justo antes de un cambio de servidor no estaba en la copia que
siguió contestando, y el móvil se quedaba en «Sincronizando…» hasta que el organizador lo repetía. Ahora:

- El estado de la partida dice quién contesta (`servidor`, cambia en cada arranque).
- El panel recuerda lo confirmado (últimas 30 acciones, 10 min) y, si `servidor` cambia, lo reenvía con el MISMO `op_id`.
- Cada acción del panel es idempotente por `op_id` (se comprueba aquí una a una): donde ya estaba, «repetida»; donde
  se perdió, se aplica una vez.
- Un «+1 / −1 nodo» reenviado trae `nivel_antes`: si el jugador ya no está en ese nodo, 409 `stale` y no se toca nada.

La lógica del panel (qué se recuerda, cuándo se reenvía, qué se olvida) va en tests/js/reenvio_panel_26_11.cjs.
"""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-reenvio-panel-"))

import pytest  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import anti_cheat  # noqa: E402
from backend.app.runtime import cambios_del_jugador  # noqa: E402
from test_admin_cobertura_14_11 import _op, panel  # noqa: E402,F401 - `panel` es la fixture
from test_desbloqueables import UNO, _activar, sitio  # noqa: E402,F401 - `sitio` es la fixture

RAIZ = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")


def _accion(c, **cuerpo):
    return c.post("/api/admin/profile-action", json={"profile_id": "COB_A", **cuerpo})


def _otra_replica(monkeypatch, tmp_path, panel, nivel):  # noqa: F811
    """Lo que ve la copia que sigue tras el cambio: sin el registro de lo último y con el jugador donde estaba."""
    monkeypatch.setattr(main, "ADMIN_OPS_DB", str(tmp_path / "ops_de_la_replica.json"))
    panel.niveles["COB_A"] = nivel


# --- quién contesta --------------------------------------------------------------------------------------------------

def test_el_estado_de_la_partida_dice_quien_contesta(panel):  # noqa: F811
    for cuerpo in ({"v": 2}, {}):
        r = panel.post("/api/admin/mission-status", json=cuerpo)
        assert r.status_code == 200 and r.json()["servidor"] == cambios_del_jugador.EPOCA


# --- idempotencia por op_id, acción por acción -----------------------------------------------------------------------

@pytest.mark.parametrize("cuerpo, nivel_final", [
    ({"action": "level_next"}, 1),
    ({"action": "level_next", "tiempo_modo": "cifra", "tiempo_ms": 60_000}, 1),
    ({"action": "level_next", "tiempo_modo": "respaldo"}, 1),
    ({"action": "level_prev"}, 0),
])
def test_cada_salto_de_nodo_se_aplica_una_vez_por_op_id(panel, cuerpo, nivel_final):  # noqa: F811
    op = _op()
    primera = _accion(panel, op_id=op, **cuerpo)
    assert primera.status_code == 200, primera.text
    segunda = _accion(panel, op_id=op, **cuerpo)
    assert segunda.status_code == 200 and segunda.json().get("repetida") is True
    assert panel.niveles.get("COB_A", 0) == nivel_final


@pytest.mark.parametrize("segundos", [60, 30, 120])
def test_sumar_tiempo_y_penalizar_se_aplican_una_vez(panel, segundos):  # noqa: F811
    op = _op()
    cuerpo = {"profile_id": "COB_A", "segundos": segundos, "motivo": "prueba", "op_id": op}
    a = panel.post("/api/admin/jugador/tiempo", json=cuerpo).json()
    b = panel.post("/api/admin/jugador/tiempo", json=cuerpo).json()
    assert b.get("repetida") is True
    assert {k: v for k, v in a.items() if k != "repetida"} == {k: v for k, v in b.items() if k != "repetida"}


def test_revisado_y_penalizado_no_cambian_al_repetirse(tmp_path):
    db = str(tmp_path / "anti.json")
    anti_cheat.record_suspicion(db, "COB_A", "prueba_de_reenvio", {"x": 1})
    entrada = anti_cheat.list_suspicions(db, "COB_A")["COB_A"][0]
    primera = anti_cheat.mark_reviewed(db, "COB_A", entrada["at"], entrada["reason"], "penalizado")
    segunda = anti_cheat.mark_reviewed(db, "COB_A", entrada["at"], entrada["reason"], "revisado")
    assert primera["revisada_como"] == segunda["revisada_como"] == "penalizado"
    assert primera["revisada_en"] == segunda["revisada_en"]


def test_dar_quitar_y_estrellas_se_aplican_una_vez(sitio):  # noqa: F811
    _activar(sitio, [])
    for url, cuerpo in (
        ("/api/admin/desbloqueos/conceder", {"jugadores": [UNO], "claves": ["item:casco"]}),
        ("/api/admin/desbloqueos/retirar", {"jugador": UNO, "clave": "item:casco"}),
        ("/api/admin/desbloqueos/retirar", {"todos": True, "clave": "item:casco"}),
        ("/api/admin/estrellas", {"jugadores": [UNO], "cantidad": 4}),
    ):
        op = _op()
        assert sitio.post(url, json={**cuerpo, "op_id": op}).status_code == 200
        otra = sitio.post(url, json={**cuerpo, "op_id": op})
        assert otra.status_code == 200 and otra.json().get("repetida") is True, url
    saldo = sitio.post("/api/admin/estrellas", json={"jugadores": [UNO], "cantidad": 1}).json()["saldos"][UNO]
    assert saldo == 5, "las 4 estrellas se dieron una sola vez"


# --- el reenvío tras un cambio de servidor ---------------------------------------------------------------------------

def test_un_mas_uno_perdido_en_la_replica_se_aplica_al_reenviarlo_y_solo_una_vez(panel, monkeypatch, tmp_path):  # noqa: F811
    op = _op()
    assert _accion(panel, op_id=op, action="level_next", nivel_antes=2).status_code == 200  # nivel 0 → 1 aquí
    _otra_replica(monkeypatch, tmp_path, panel, nivel=2)
    reenvio = _accion(panel, op_id=op, action="level_next", nivel_antes=2, reenvio=True)
    assert reenvio.status_code == 200 and not reenvio.json().get("repetida")
    assert panel.niveles["COB_A"] == 3
    otra_vez = _accion(panel, op_id=op, action="level_next", nivel_antes=2, reenvio=True)
    assert otra_vez.json().get("repetida") is True and panel.niveles["COB_A"] == 3


def test_donde_ya_estaba_el_reenvio_contesta_repetida_aunque_el_jugador_ya_avanzara(panel):  # noqa: F811
    op = _op()
    assert _accion(panel, op_id=op, action="level_next", nivel_antes=0).status_code == 200
    panel.niveles["COB_A"] = 4  # siguió jugando
    r = _accion(panel, op_id=op, action="level_next", nivel_antes=0, reenvio=True)
    assert r.status_code == 200 and r.json().get("repetida") is True and panel.niveles["COB_A"] == 4


def test_un_reenvio_que_ya_no_cuadra_se_rechaza_sin_tocar_nada(panel, monkeypatch, tmp_path):  # noqa: F811
    op = _op()
    _accion(panel, op_id=op, action="level_next", nivel_antes=1)
    _otra_replica(monkeypatch, tmp_path, panel, nivel=3)  # en la copia ya va más allá
    r = _accion(panel, op_id=op, action="level_prev", nivel_antes=1, reenvio=True)
    assert r.status_code == 409 and r.json()["detail"] == "stale"
    assert panel.niveles["COB_A"] == 3


def test_sin_reenvio_el_nivel_antes_no_cambia_nada(panel):  # noqa: F811
    panel.niveles["COB_A"] = 5
    r = _accion(panel, op_id=_op(), action="level_next", nivel_antes=1)
    assert r.status_code == 200 and panel.niveles["COB_A"] == 6


# --- la lógica del panel ---------------------------------------------------------------------------------------------

@pytest.fixture(scope="module")
def js():
    if not NODE:
        pytest.skip("sin node")
    p = subprocess.run([NODE, str(RAIZ / "tests" / "js" / "reenvio_panel_26_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_panel_solo_apunta_el_primer_servidor_y_reenvia_cuando_cambia(js):
    r = js["cambio"]
    assert r["primeraVez"] is None and r["mismo"] is None
    assert r["confirmadas"] == 3
    assert r["resumen"] == {"reenviadas": 3, "aplicadas": 1, "descartadas": 0, "enCola": 0}
    assert r["peticiones"] == 3 and r["todasConReenvio"] is True and r["mismosOpId"] is True
    assert r["nivelFinal"] == 2, "el +1 nodo perdido se aplicó una vez y el resto contestó «repetida»"
    assert r["avisos"] == 1


def test_el_panel_olvida_sin_ruido_lo_que_ya_no_cuadra_y_encola_lo_que_no_llega(js):
    r = js["rechazo"]
    assert r["resumen"] == {"reenviadas": 0, "aplicadas": 0, "descartadas": 1, "enCola": 1}
    assert r["confirmadasDespues"] == 1 and r["cola"] == 1 and r["eventosDeOperacion"] == []


def test_el_panel_recuerda_lo_reciente_y_no_mas(js):
    r = js["limites"]
    assert r["tras40"] == 30 and r["traslosDiezMinutos"] == 0


def test_un_nodo_pulsado_sin_cobertura_no_salta_otro_a_quien_ya_lo_paso(js):
    """28/12: la cola manda `reenvio`: si el jugador pasó ese nodo mientras tanto se queda donde está; si no, avanza."""
    assert js["sinCobertura"] == {"yaPaso": 3, "sigue": 4, "pendientes": 0}


def test_el_panel_manda_el_nivel_y_mira_el_servidor_en_cada_sondeo():
    app = (RAIZ / "frontend" / "src" / "admin" / "AdminApp.tsx").read_text(encoding="utf-8")
    assert "{ nivel_antes: nivelAntes }" in app and "suscribirReenvio(" in app
    vivo = (RAIZ / "frontend" / "src" / "admin" / "lib" / "estadoEnVivo.ts").read_text(encoding="utf-8")
    assert "void servidorVisto((datos as { servidor?: unknown }).servidor)" in vivo
