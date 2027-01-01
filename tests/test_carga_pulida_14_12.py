# -*- coding: utf-8 -*-
"""14/12 (iPhone, tras desplegar 6.12.55): «al salir los permisos DESAPARECIÓ el tiempo; durante unos segundos salió "Entrar
igualmente" y luego desapareció; y entre la barra y "Antes de salir" hay un HUECO». Medido con
sim/playwright-bench/despliegue_carga.py:
  1. la previsión se apagaba al salir la tarjeta de permisos (y no volvía),
  2. «Entrar igualmente» salía a los 6 s de CUALQUIER descarga y se iba al terminarla,
  3. la barra subía ~130 px al salir la tarjeta (la cara se quitaba al llegar los permisos) y entre la barra y la tarjeta
     quedaba el hueco reservado de «Entrar igualmente» (~100 px)."""
import importlib.util
import re
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


def leer(*partes):
    return SRC.joinpath(*partes).read_text(encoding="utf-8")


# --- 1. el tiempo no se va al salir la tarjeta ----------------------------------------------------------------------
def test_la_prevision_no_se_apaga_con_la_tarjeta_de_permisos():
    app = leer("PlayerApp.tsx")
    # Ni en la carga ni en el velo la previsión va envuelta en la salida; la tarjeta va debajo. (14/12 tarde: ya no se
    # compacta al salir la tarjeta: tiene una sola forma desde el principio, ver test_carga_sin_bruscos_14_12.py.)
    assert not re.search(r"SALIDA_EN_SU_SITIO\s*\}\}>\s*<PrevisionDePartida", app)
    assert "<PrevisionDePartida />" in app


# --- 2. «Entrar igualmente»: con condición y sin destellos -----------------------------------------------------------
def test_entrar_igualmente_solo_si_la_descarga_esta_atascada_y_se_queda():
    c = leer("components", "PantallaDeCarga.tsx")
    assert "(esperaAcabada || fallo || rutaGuardada)" not in c, "no a los 6 s de cualquier descarga"
    # 14/12 tarde: la cifra quieta 15 s (no los 6 del latido: salía al 94 % montando el mapa y se iba 1 s después).
    assert "const atascada = esperaAcabada && (atascoLargo || vaLenta || paraLargo)" in c and "const ATASCO_MS = 15000" in c
    # 30/12: o si quedan 3 minutos o más durante 10 s: a 0,3 MB/s no iba «lenta» y no había forma de entrar en 7 minutos.
    assert "minutos !== null && minutos >= 3" in c and "PARA_LARGO_MS = 10_000" in c
    assert "setOfrecido(true)" in c and "Boolean(onEntrarIgualmente) && ofrecido" in c, "una vez ofrecido, se queda"


# --- 3. layout continuo ------------------------------------------------------------------------------------------------
def test_sin_hueco_reservado_ni_salto_de_la_barra():
    c = leer("components", "PantallaDeCarga.tsx")
    assert "{ ...bloqueEntrar, visibility: 'hidden' }" not in c, "sin hueco reservado entre la barra y la tarjeta"
    # 01/01: «Entrar ya» sale en el hueco único, encima de la barra, y nunca a la vez que los permisos.
    assert "const verAccion = modo === 'entrada' && !conPermisos && (fallo || puedeEntrarIgualmente)" in c
    assert "<CapaDelHueco visible={verAccion}>{accion}</CapaDelHueco>" in c
    # La cara se quita en pantallas bajas en TODA la entrada, no al salir los permisos (eso subía la barra).
    assert "[data-saga-anim='pantalla-de-carga'][data-modo='entrada'] [data-saga-logo] { display: none !important; }" in c
    # El hueco pegado a lo de arriba: crece hacia abajo sin mover lo que ya está.
    hueco = c[c.index("const hueco: CSSProperties"):c.index("const huecoDeEntrada") if c.index("const huecoDeEntrada") > c.index("const hueco: CSSProperties") else c.index("const creditos")]
    assert "marginTop: 'auto'" not in hueco


# --- guarda del banco -------------------------------------------------------------------------------------------------
def _banco():
    spec = importlib.util.spec_from_file_location("despliegue_carga", RAIZ / "sim" / "playwright-bench" / "despliegue_carga.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def _m(t, pct, tiempo=True, tarjeta=False, entrar=False, y_barra=215, y_tarjeta=None, carga=True, click=False):
    return dict(t=t, h=t, pct=pct, nav=0, tarjeta=tarjeta, tiempo=tiempo, carga=carga, mapa=False, click=click, seguir=tarjeta,
                entrar=entrar, g=[[y_barra, y_barra + 8], [300, 400] if tiempo else None, [y_tarjeta, y_tarjeta + 340] if y_tarjeta else None])


def test_la_guarda_caza_el_tiempo_que_se_va_el_entrar_que_destella_y_el_hueco(capsys):
    pytest.importorskip("playwright")
    banco = _banco()
    bueno = [_m(i, 10 + i, tarjeta=True, y_tarjeta=410, entrar=5 <= i <= 12) for i in range(15)]  # 14/12 tarde: la tarjeta desde el principio
    assert banco.analizar("bueno", bueno) == []
    # El tiempo se apaga al salir la tarjeta.
    malo = [_m(0, 5), _m(1, 6), _m(2, 7, tiempo=False, tarjeta=True, y_tarjeta=410)]
    assert any("tiempo desaparece" in x for x in banco.analizar("tiempo", malo))
    # «Entrar igualmente» sale 2 s y se va.
    destello = [_m(0, 5), _m(1, 6, entrar=True), _m(2, 7, entrar=True), _m(3, 8)]
    assert any("destella" in x for x in banco.analizar("destello", destello))
    # La barra salta de sitio y queda un hueco de 150 px hasta la tarjeta.
    salto = [_m(0, 5, y_barra=349, tiempo=False), _m(1, 6, y_barra=215, tiempo=False, tarjeta=True, y_tarjeta=373)]
    p = banco.analizar("salto", salto)
    assert any("barra se mueve" in x for x in p) and any("hueco" in x for x in p)
