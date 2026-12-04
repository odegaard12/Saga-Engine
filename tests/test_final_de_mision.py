# -*- coding: utf-8 -*-
"""El final de la misión (04/12): clasificación de equipos definitiva, cierre que no sobrevive a un reinicio,
exportación con los equipos y la pantalla final del móvil.
"""
import os
import re
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-final-"))

import main  # noqa: E402
from backend.app.runtime import equipos  # noqa: E402
from test_equipos import EQ, _admin, _avanzar, _formar, _j, _jugador, mision  # noqa: E402,F401

RAIZ = Path(__file__).resolve().parent.parent


def test_todos_acabados_es_definitiva_aunque_el_movil_ya_no_lata():
    # Al acabar, el móvil va al bolsillo y su latido deja de estar «en línea»: su último nodo ya está en el servidor.
    jug = [_j("a1", "a", [20, 40], True, al_dia=False), _j("b1", "b", [30, 30], True, al_dia=False)]
    r = equipos.clasificar(EQ, jug, 2, 0)
    assert r["definitiva"]
    assert all(not f["faltan"] for f in r["equipos"])


def _cerrar(admin):
    r = admin.post("/api/admin/equipos", json={"accion": "cerrar", "cerrada": True}).json()
    assert r["clasificacion"]["cerrada"]


def test_reiniciar_a_todos_reabre_la_clasificacion_cerrada_del_ensayo(mision):
    admin = _admin()
    _formar(admin)
    _avanzar(_jugador("Ana"), "Ana", 0)
    _cerrar(admin)
    r = admin.post("/api/admin/profile-action", json={"profile_id": "Ana", "action": "reset_profile"})
    assert r.status_code == 200, r.text
    clasif = admin.post("/api/admin/equipos", json={"accion": "ver"}).json()["clasificacion"]
    assert not clasif["cerrada"] and not clasif["definitiva"]


def test_reiniciar_a_uno_con_la_partida_en_marcha_no_reabre(mision):
    admin = _admin()
    _formar(admin)
    _avanzar(_jugador("Ana"), "Ana", 0)
    _avanzar(_jugador("Bea"), "Bea", 0)
    _cerrar(admin)
    assert admin.post("/api/reset", json={"user": "Ana"}).status_code == 200
    assert admin.post("/api/admin/equipos", json={"accion": "ver"}).json()["clasificacion"]["cerrada"]


def test_la_exportacion_lleva_la_clasificacion_de_equipos_anonimizada(mision, tmp_path):
    import zipfile

    from backend.app.runtime import exportar_partida

    _formar(_admin())
    _avanzar(_jugador("Ana"), "Ana", 0)
    destino = tmp_path / "partida.zip"
    exportar_partida.generar(main, str(destino), anonimizar=True)
    with zipfile.ZipFile(destino) as z:
        texto = z.read("equipos.csv").decode("utf-8-sig")
    filas = texto.strip().splitlines()
    assert filas[0].startswith("puesto;equipo;tiempo") and len(filas) == 3
    assert "Ana" not in texto and "provisional" in texto


def test_sin_equipos_la_exportacion_no_lleva_equipos_csv(mision, tmp_path):
    import zipfile

    from backend.app.runtime import exportar_partida

    destino = tmp_path / "partida.zip"
    exportar_partida.generar(main, str(destino))
    with zipfile.ZipFile(destino) as z:
        assert "equipos.csv" not in z.namelist()


# ---------------------------------------------------------------------------
# Pantalla final del móvil
# ---------------------------------------------------------------------------

FINAL = RAIZ / "frontend" / "src" / "player" / "components" / "MissionCompleteScreen.tsx"


def _sin_comentarios(texto: str) -> str:
    return re.sub(r"//[^\n]*", "", re.sub(r"/\*.*?\*/|\{/\*.*?\*/\}", "", texto, flags=re.DOTALL))


def test_medallas_solo_para_quien_acabo_y_tiempo_de_equipo_igual_en_panel_y_movil():
    import shutil
    import subprocess

    import pytest

    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin frontend/node_modules")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "final_de_mision.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert r.returncode == 0 and r.stdout == "ok", r.stderr[-2000:]
    assert "medallaDe(idx + 1, finished)" in FINAL.read_text(encoding="utf-8")
    panel = (RAIZ / "frontend" / "src" / "admin" / "components" / "EquiposPanel.tsx").read_text(encoding="utf-8")
    assert "tiempoDeEquipo(f.tiempo_ms)" in panel and "% 60000) / 1000)" not in panel


def test_no_queda_el_aviso_de_clasificacion_revisada_de_otra_ruta():
    # Decía «se corrigieron los relojes… y se retiraron penalizaciones» en CUALQUIER final: era de una ruta pasada.
    for fichero in (FINAL, FINAL.with_name("textosDePantallas.ts")):
        assert "revisada" not in _sin_comentarios(fichero.read_text(encoding="utf-8")), fichero.name


def test_salir_con_algo_sin_subir_pide_confirmar():
    # La cola sólo sube con la app abierta como ese jugador y «Salir» lo olvida: la llegada sin red se quedaba en el móvil.
    codigo = _sin_comentarios(FINAL.read_text(encoding="utf-8"))
    boton = codigo[codigo.index("saga-finish-btn-secondary"):]
    assert re.search(r"contarPendientes\(selfUser\).*?window\.confirm\(tx\.salirSinConfirmar\)\)\s*onExit\(\)", boton,
                     flags=re.DOTALL)


def test_el_panel_no_avisa_de_quien_esta_sin_senal_al_adelantar_o_terminar():
    # 04/12: lo que suba luego de su cola cuenta igual (test_tiempos_tardios_tras_el_panel.py): sin avisos ni dudas.
    ficha = (RAIZ / "frontend" / "src" / "admin" / "components" / "FichaDeCampo.tsx").read_text(encoding="utf-8")
    assert "avisoSinSenal" not in ficha and "sin señal" not in ficha


def test_pantalla_final_llegaste_se_resuelve_sola_y_el_cierre_llega_al_movil():
    """4/12: «¡Llegaste!» mientras el servidor no dé tu final por bueno o quede algo en la cola (se vuelve a mirar
    cada 5 s); sin estrellas ni fotos; tu tiempo a la altura del puesto; el cierre del organizador llega por el latido."""
    pantalla = (RAIZ / "frontend" / "src" / "player" / "components" / "MissionCompleteScreen.tsx").read_text(encoding="utf-8")
    assert "const llegando = !finConfirmado || porSubir > 0" in pantalla
    assert "cadaMientrasVisible(mirar, 5_000)" in pantalla and "contarAvancesPendentes(user)" in pantalla
    assert "photoCount" not in pantalla and "estrellas" not in pantalla
    assert pantalla.index('className="saga-fin-puesto"') < pantalla.index('className="saga-fin-tiempo"') < pantalla.rindex("{tabla}")
    assert "yoSinConfirmar: llegando, cerrada" in pantalla
    app = (RAIZ / "frontend" / "src" / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    assert "cerrada={clasificacionCerrada ?? Boolean(payload.clasificacion_cerrada)}" in app
    assert "setClasificacionCerrada," in app
    latido = (RAIZ / "frontend" / "src" / "player" / "hooks" / "useLatidoYCola.ts").read_text(encoding="utf-8")
    assert "setClasificacionCerrada?.(Boolean(respuesta?.clasificacion_cerrada))" in latido
    textos = (RAIZ / "frontend" / "src" / "player" / "components" / "textosDePantallas.ts").read_text(encoding="utf-8")
    for clave in ("llegaste:", "seConfirma:", "salirEspera:", "noTermino:", "sinSenal:"):
        assert textos.count(clave) == 2, clave  # castellano y gallego
