# -*- coding: utf-8 -*-
"""13/12 (iPhone, tras desplegar 6.12.54): «la carga pasa del 1 % al 7, pone permisos, pega un pantallazo al 67 %, quita los
permisos, vuelve a aparecer el tiempo y la carga empieza de nuevo; luego salta al 100 % y entra de golpe saltándose los
permisos». Medido con sim/playwright-bench/despliegue_carga.py (un iPhone, tras un despliegue):
  1. el vigilante de versión recargaba la página con el velo del mapa delante (reiniciaba la barra),
  2. `pasoSuave` sumaba de golpe el tiempo que el hilo estuvo ocupado (36 -> 97 en una muestra),
  3. el velo se retiraba sin esperar a una tarjeta de permisos aún sin contestar."""
import importlib.util
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src"


def leer(*partes):
    return SRC.joinpath(*partes).read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "permisos_entrada_08_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


# --- 1. una sola recarga, nunca con la carga delante ----------------------------------------------------------------
def test_el_vigilante_no_baja_ni_recarga_con_la_pantalla_de_carga_delante():
    g = leer("shared", "versionGuard.ts")
    assert "esperarEntradaTerminada(180000)" in g
    assert g.index("esperarEntradaTerminada(180000)") < g.index("prepararVersionNueva()", g.index("export async function vixiarVersion"))
    assert "recargarCuandoSeaSeguro({ soloOculta: enElJugador })" in g  # en el jugador, sólo en segundo plano


def test_el_velo_cuenta_como_algo_abierto_y_avisa_al_terminar_la_entrada():
    app = leer("player", "PlayerApp.tsx")
    assert re.search(r"algoAbiertoRef\.current =\s*velo \|\|", app)
    assert "if (state.status !== 'ready' || velo) return\n    marcarEntradaTerminada()" in app
    seguro = leer("player", "offline", "recargaSegura.ts")
    assert "export function esperarEntradaTerminada" in seguro and "export function marcarEntradaTerminada" in seguro


# --- 2. la cifra no salta -------------------------------------------------------------------------------------------
def test_un_paso_de_la_cifra_nunca_cuenta_mas_que_el_tope():
    carga = leer("player", "components", "PantallaDeCarga.tsx")
    assert "const ms = Math.min(ahora - ultimoPasoRef.current, TOPE_MS_POR_PASO)" in carga
    motor = leer("player", "offline", "motorDeCarga.ts")
    tope = int(re.search(r"export const TOPE_MS_POR_PASO = (\d+)", motor).group(1))
    assert tope <= 250  # con el hilo parado 8 s, la cifra sube como mucho tope x velocidad (12/s -> 3 puntos), no 96


def test_la_carga_no_recarga_la_pagina_con_la_pantalla_delante():
    carga = leer("player", "offline", "cargaCompleta.ts")
    cuerpo = carga.split("if (!enPreparacion && contexto.versionNuevaBajada")[1].split("// «Prepararse» revisa")[0]
    assert "recargarCuandoSeaSeguro({ soloOculta: true })" in cuerpo and "setTimeout(resolver, 4000)" not in cuerpo
    assert "window.location.reload" not in cuerpo


def test_tras_recargar_la_cifra_sigue_desde_lo_que_se_vio():
    carga = leer("player", "components", "PantallaDeCarga.tsx")
    assert "Math.min(pctBruto, suelo)" in carga and "const suelo = modo === 'entrada' && !continuar ? sueloGuardado() : 0" in carga
    motor = leer("player", "offline", "motorDeCarga.ts")
    assert int(re.search(r"export const VELOCIDAD_AL_CERRAR = (\d+)", motor).group(1)) <= 40  # 40 -> 100 en 1,5 s, no «de golpe»


# --- 3. el velo espera a la tarjeta de permisos sin contestar --------------------------------------------------------
def test_lo_sin_contestar_retiene_el_velo_y_lo_dado_o_denegado_no(r):
    p = r["porPedir"]
    assert p["todoSinPedir"] and p["pidiendo"] and p["soloUbicacion"]
    assert not p["todoDado"] and not p["denegados"] and not p["sinSaber"]
    assert r["veloConTarjeta"] == {"retiene": False, "sinTarjeta": True}


def test_el_velo_solo_retiene_con_la_tarjeta_a_la_vista():
    app = leer("player", "PlayerApp.tsx")
    bloque = app.split("const tarjetaRetieneElVelo =")[1].split("useEffect(")[0]
    # La misma condición con la que se pinta la tarjeta en el velo (`tarjetaEnElVelo`): sin ella, nunca se retiene (sin atascos).
    for pieza in ("permisosPendientes", "huecoDeLaCargaRef.current === 'permisos'", "quedanPermisosPorPedir(", "payload.finished"):
        assert pieza in bloque, pieza
    assert "tarjetaRetiene: tarjetaRetieneElVelo" in app and "eleccionBloqueaLaEntrada, tarjetaRetieneElVelo, esperandoLaSalida])" in app


# --- guarda del banco -----------------------------------------------------------------------------------------------
def _banco():
    spec = importlib.util.spec_from_file_location("despliegue_carga", RAIZ / "sim" / "playwright-bench" / "despliegue_carga.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def _m(t, pct, nav=0, tarjeta=True, tiempo=False, carga=True, mapa=False, click=False):
    return dict(t=t, h=t, pct=pct, nav=nav, tarjeta=tarjeta, tiempo=tiempo, carga=carga, mapa=mapa, click=click, seguir=True)


def test_la_guarda_del_banco_caza_retrocesos_reinicios_y_saltos(capsys):
    pytest.importorskip("playwright")
    banco = _banco()
    bueno = [_m(i / 10, i * 2) for i in range(51)] + [_m(10, None, carga=False, mapa=True, tarjeta=False, click=True)]
    assert banco.analizar("bueno", bueno) == []
    assert any("retrocede" in x for x in banco.analizar("reinicio", [_m(0, 0), _m(1, 67), _m(2, 3, nav=1)]))
    assert any("recargas" in x for x in banco.analizar("dos", [_m(0, 0), _m(1, 10, nav=1), _m(2, 12, nav=2)]))
    assert any("salta" in x for x in banco.analizar("salto", [_m(0, 0), _m(3, 36), _m(3.1, 97)]))
    assert any("aparece" in x for x in banco.analizar("tarjeta", [_m(0, 5), _m(1, 6, tarjeta=False), _m(2, 7)]))
    assert any("entra" in x for x in banco.analizar("entra", [_m(0, 50), _m(1, None, carga=False, mapa=True, tarjeta=False)]))
