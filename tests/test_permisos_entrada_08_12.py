# -*- coding: utf-8 -*-
"""08/12: la entrada en el iPhone (6.12.35-38): barra parada al 100 % hasta pulsar «Seguir sin eso» y permisos que se pedían,
desaparecían y volvían a pedirse. Reglas en hooks/permisosDeEntrada.ts (tests/js/permisos_entrada_08_12.cjs) y su uso en el
código. Medido en un navegador de verdad con sim/playwright-bench/harness/entrada (ver README del banco)."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src"


def leer(*partes):
    return (SRC.joinpath(*partes)).read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "permisos_entrada_08_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_la_posicion_no_se_pide_sola_con_el_permiso_sin_contestar_ni_denegado(r):
    assert r["estados"] == ["concedido", "pendiente", "denegado", "desconocido", "desconocido"]
    assert r["silencio"] == [True, True, False, False]  # concedido, desconocido, pendiente, denegado
    assert r["toque"] == [True, True, True, True]  # un toque del jugador siempre puede pedirla


def test_el_velo_no_espera_a_un_gps_sin_permiso(r):
    g = r["gpsAlDia"]
    assert g["sinPermisoBuscando"] and g["denegadoBuscando"]  # 1,3 s y listo: no llegará ningún fix
    assert not g["concedidoBuscando"] and g["concedidoBuscandoTope"]  # con permiso, hasta el tope de 8 s
    assert g["concedidoConFix"] and not g["muyPronto"]


def test_el_velo_solo_mira_el_mapa_y_el_encuadre(r):
    v = r["velo"]
    assert v["mapaYEncuadre"] and v["sinPartida"]
    assert not v["sinMapa"] and not v["sinEncuadre"] and not v["eligiendoPersonaje"]


def test_la_tarjeta_dentro_del_juego_sale_una_vez(r):
    t = r["tarjeta"]
    assert t["primeraVez"]
    assert not any(t[k] for k in ("yaContesto", "conElVelo", "conElPrologo", "cerrada", "nadaPendiente", "partidaTerminada", "conUnRetoAbierto"))


def test_un_solo_aviso_del_sistema_a_la_vez(r):
    assert r["unoALaVez"] == [True, False]
    permisos = leer("player", "hooks", "usePermisos.ts")
    for f in ("pedirCamara", "pedirMicrofono", "pedirMovimiento"):
        cuerpo = permisos.split(f"async function {f}()")[1].split("\n  }\n")[0]
        assert "puedePedirOtroPermiso(enCursoRef.current)" in cuerpo, f
    assert permisos.count("enCursoRef.current = false") >= 3
    panel = leer("player", "components", "FieldPrepPanel.tsx")
    assert "disabled={f.ocupado || algunoOcupado}" in panel and "disabled={algunoOcupado}" in panel


def test_la_portada_no_pide_la_ubicacion():
    login = leer("login", "LoginApp.tsx")
    assert "getCurrentPosition" not in login and "geolocation" not in login


def test_la_ubicacion_en_silencio_pasa_por_la_regla_y_el_estado_se_sigue():
    gps = leer("player", "hooks", "useGpsDelJugador.ts")
    assert "puedePedirLaPosicion(gpsPermisoRef.current, Boolean(options.silent))" in gps
    assert gps.count("gpsPermisoRef.current = estadoDelPermisoGps(estado.state)") == 2  # al arrancar y al cambiar el permiso
    assert "gpsPermisoRef.current = 'concedido'" in gps and "gpsPermisoRef.current = 'denegado'" in gps


def test_el_velo_de_la_carga_solo_espera_a_la_tarjeta_sin_contestar():
    # 13/12: revisado (antes «no espera a los permisos»): con permisos SIN contestar el velo espera a la tarjeta (ver
    # tests/test_carga_sin_saltos_13_12.py); lo ya concedido o denegado nunca lo retiene.
    app = leer("player", "PlayerApp.tsx")
    efecto = app.split("if (!velo) return undefined")[1].split("}, [velo,")[0]
    assert "veloPuedeRetirarse(" in efecto and "permisosPendientes" not in efecto and "tarjetaRetiene: tarjetaRetieneElVelo" in efecto
    assert re.search(r"\}, \[velo, mapaListo, gpsAlDia, state\.status, eleccionBloqueaLaEntrada, tarjetaRetieneElVelo\]\)", app)
    # El encuadre sólo espera al GPS con permiso, y la tarjeta del juego usa la regla de «una vez».
    assert "gpsAlDiaTrasMs(ms, gpsBuscandoRef.current, gpsPermisoRef.current)" in app
    assert "tarjetaEnElJuego({" in app and "yaPreguntado: tarjetaTocadaEnLaCargaRef.current" in app
    assert "retoAbierto: interactionOpen" in app  # 12/12: no tapa un reto abierto tras recargar
    # El velo sólo continúa la tarjeta que ya estaba en la carga.
    assert "huecoDeLaCargaRef.current === 'permisos'" in app and "const tarjetaEnElVelo" in app
