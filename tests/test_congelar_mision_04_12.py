# -*- coding: utf-8 -*-
"""04/12: «Congelar misión» (aprobado por el organizador).

- Congelada, el SERVIDOR rechaza con 423 (y un mensaje claro) las ediciones: ajustes, nodos, equipos y la tienda.
- Las acciones de partida en directo siguen: +1 min, nodo adelante y atrás, dar objeto, salida, abrir la entrada.
- Desbloquear exige escribir CAMBIAR, también en el servidor. Congelar y desbloquear quedan en el registro, con la hora.
- Va por la cola del panel: con `op_id` es idempotente y pesa pocos bytes.
- En el panel (PC y móvil): el interruptor en Ajustes y en «¿Listo para salir?», la franja y los botones desactivados.
"""
import re
from pathlib import Path

# Primero las pruebas de las acciones críticas: fijan SAGA_DATA_DIR (temporal) ANTES de importar main.
from test_criticos_con_poca_cobertura import ACCIONES, PRESUPUESTO_PETICION_B, PRESUPUESTO_RESPUESTA_B, _mandar, _op, panel  # noqa: F401,I001

import main  # noqa: E402

RAIZ = Path(__file__).resolve().parents[1]
ADMIN = RAIZ / "frontend" / "src" / "admin"
MISION = "/api/admin/accion-de-mision"

EDICIONES = {
    "ajustes": ("/api/admin/save-config", {"config": {"site_name": "Otra"}}),
    "nodos": ("/api/admin/save", {"stages": []}),
    "equipos": ("/api/admin/equipos", {"accion": "guardar", "equipos": {}}),
    "tienda": ("/api/admin/desbloqueables/guardar", {"revision": "x"}),
}


def _congelar(panel, op=None):
    r, ida, vuelta = _mandar(panel, MISION, {"accion": "congelar", "op_id": op or _op()})
    assert r.status_code == 200, r.text
    return r, ida, vuelta


def test_congelar_es_una_ida_y_vuelta_pequena_e_idempotente(panel):
    op = _op()
    r, ida, vuelta = _congelar(panel, op)
    desde = r.json()["mision_congelada"]
    assert desde and ida <= PRESUPUESTO_PETICION_B and vuelta <= PRESUPUESTO_RESPUESTA_B
    r2, _, _ = _congelar(panel, op)
    assert r2.json()["repetida"] is True and r2.json()["mision_congelada"] == desde
    # Otra vez congelar (otro op_id) no cambia la hora de la primera.
    assert _congelar(panel)[0].json()["mision_congelada"] == desde


def test_congelada_el_servidor_rechaza_las_ediciones_con_423(panel):
    _congelar(panel)
    for nombre, (ruta, cuerpo) in EDICIONES.items():
        r, _, _ = _mandar(panel, ruta, cuerpo)
        assert r.status_code == 423, f"{nombre}: {r.status_code} {r.text[:200]}"
        d = r.json()
        assert d["detail"] == "mission_frozen" and d["congelada_desde"]
        assert "congelada" in d["mensaje"] and "CAMBIAR" in d["mensaje"]
    assert panel.cfg.get("site_name") == "Prueba", "nada se ha guardado"
    # Mirar sí se puede.
    assert _mandar(panel, "/api/admin/equipos", {"accion": "ver"})[0].status_code == 200


def test_las_acciones_de_partida_en_directo_siguen(panel):
    _congelar(panel)
    for nombre, (ruta, cuerpo) in ACCIONES.items():
        r, _, _ = _mandar(panel, ruta, {**cuerpo(), "op_id": _op()})
        assert r.status_code == 200, f"{nombre}: {r.status_code} {r.text[:200]}"


def test_desbloquear_exige_la_palabra_tambien_en_el_servidor(panel):
    _congelar(panel)
    for palabra in (None, "", "cambia", "SI"):
        cuerpo = {"accion": "descongelar", "op_id": _op(), **({"palabra": palabra} if palabra is not None else {})}
        r, _, _ = _mandar(panel, MISION, cuerpo)
        assert r.status_code == 400 and "CAMBIAR" in r.json()["mensaje"], r.text
        assert main.load_config().get("mision_congelada")
    r, _, _ = _mandar(panel, MISION, {"accion": "descongelar", "palabra": " cambiar ", "op_id": _op()})
    assert r.status_code == 200 and r.json()["mision_congelada"] == ""
    assert _mandar(panel, "/api/admin/save-config", {"config": {"site_name": "Otra"}})[0].status_code == 200


def test_congelar_y_desbloquear_quedan_en_el_registro_con_la_hora(panel, monkeypatch):
    anotado = []
    from backend.app.routers import admin as _admin

    monkeypatch.setattr(_admin, "_auditar", lambda request, accion, objetivo="", detalle=None, resultado="ok": anotado.append((accion, detalle)))
    _congelar(panel)
    _mandar(panel, MISION, {"accion": "descongelar", "palabra": "CAMBIAR", "op_id": _op()})
    assert [a for a, _ in anotado] == ["congelar_mision", "descongelar_mision"]
    assert re.match(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d", anotado[0][1]["congelada_desde"])


def test_el_panel_lo_ve_en_la_vista_general():
    admin = (RAIZ / "backend" / "app" / "routers" / "admin.py").read_text(encoding="utf-8")
    assert '"mision_congelada": mision_congelada_desde(main)' in admin
    for ruta in ("equipos.py", "desbloqueos.py"):
        assert "_congelada(main)" in (RAIZ / "backend" / "app" / "routers" / ruta).read_text(encoding="utf-8")


def test_en_el_panel_pc_y_movil():
    lee = lambda rel: (ADMIN / rel).read_text(encoding="utf-8")  # noqa: E731
    assert "<CongelarMision />" in lee("components/SettingsPanel.tsx")
    assert "<CongelarMision />" in lee("components/ListosParaSalirPanel.tsx")
    comp = lee("components/CongelarMision.tsx")
    assert "tipo: 'mision'" in comp and "window.prompt" in comp and "palabra: PALABRA_PARA_DESCONGELAR" in comp
    shell = lee("components/AdminMissionControlShell.tsx")
    # Franja en el PC (barra de botones) y en el móvil (cifras de la ruta), y los botones de editar desactivados con el motivo.
    assert 'className="saga-congelada"' in shell and 'className="saga-hud-congelada"' in shell
    assert shell.count("title={congelada ? MOTIVO_CONGELADA : undefined}") >= 2
    assert "title={congelada ? MOTIVO_CONGELADA : undefined}" in lee("components/PlayersPanel.tsx")
    assert "title={congelada ? MOTIVO_CONGELADA : undefined}" in lee("components/EquiposPanel.tsx")
    css = lee("styles/congelar.css")
    assert re.search(r"@media \(max-width: 860px\)\s*\{\s*\.saga-hud-congelada \{\s*display: block", css)
    lib = lee("lib/congelacion.ts")
    assert "PALABRA_PARA_DESCONGELAR = 'CAMBIAR'" in lib
    # Las acciones de clave y salida no enseñan como suyas las de congelar.
    assert "!(evento.op.accion in ETIQUETA_DE_MISION)" in lee("components/AccionesDeMision.tsx")
