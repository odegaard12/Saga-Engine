# -*- coding: utf-8 -*-
"""14/12 tarde (iPhone, justo tras desplegar 6.12.56): «segunda apertura: SAGA, "Tiempo para la partida" con un HUECO muy
grande bajo la barra; de repente desaparece el tiempo, pone "Todo descargado" y pide permisos: brusco». Medido con
sim/playwright-bench/despliegue_carga.py en un despliegue real 6.12.55 -> 6.12.56 (abrir, cerrar a los 8 s, abrir):
  1. la segunda apertura seguía corriendo el JavaScript de 6.12.55 (lo que vio el iPhone era el diseño viejo): el service
     worker servía la página guardada porque los paquetes de arranque nuevos sólo se guardaban al terminar la carga,
  2. la previsión tenía dos tamaños y no existía hasta llegar el dato,
  3. la tarjeta de permisos salía a los 0,7 s de la carga con descarga, y no en las pantallas de antes (comprobando)."""
import importlib.util
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
FRONT = RAIZ / "frontend"


def leer(*partes):
    return FRONT.joinpath(*partes).read_text(encoding="utf-8")


# --- 1. la versión nueva en la segunda apertura -----------------------------------------------------------------------
def test_el_sw_baja_los_paquetes_de_arranque_de_la_pagina_nueva():
    sw = leer("public", "sw.js")
    nav = sw[sw.index("async function navigationNetworkFirst("):]
    nav = nav[:nav.index("\n}\n")]
    # Antes de rendirse a la copia vieja, intenta bajar lo que falta; y sólo guarda el HTML con todo ya en la caché.
    assert "if (faltan > 0) faltan = await bajarPaquetesDeArranque(html)\n      if (faltan > 0) {" in nav
    assert nav.index("bajarPaquetesDeArranque(html)") < nav.index("await putCache(request, response)")
    baja = sw[sw.index("async function bajarPaquetesDeArranque("):]
    baja = baja[:baja.index("\n}\n")]
    assert "text/html" in baja and "r.ok" in baja, "nunca guarda una página de error como paquete"
    assert "return paquetesQueFaltan(html)" in baja


# --- 2. la previsión: una sola forma ----------------------------------------------------------------------------------
def test_la_prevision_tiene_una_sola_forma_y_existe_desde_el_principio():
    t = leer("src", "player", "components", "TiempoDelJuego.tsx")
    prev = t[t.index("export function PrevisionDePartida"):t.index("const CIELO_MC")]
    assert "export function PrevisionDePartida()" in prev, "sin `compacta`: no cambia de tamaño"
    assert "return null" not in prev, "sin dato, el mismo marco con «—» (no aparece de golpe al llegar)"
    assert "data-sin-dato" in prev
    # La línea de lluvia y la del pie, siempre (vacías si no dicen nada).
    assert "{conLluvia ? (" not in prev
    assert "position: 'absolute'" in t[t.index("const atribucion"):][:400], "el pie fuera del flujo"
    assert "compacta" not in leer("src", "player", "PlayerApp.tsx")


# --- 3. la tarjeta de permisos desde el principio ---------------------------------------------------------------------
def test_lo_de_debajo_de_la_barra_es_igual_en_toda_la_entrada():
    app = leer("src", "player", "PlayerApp.tsx")
    assert "cargaAsentada" not in app, "la tarjeta no espera 0,7 s"
    # Antes de comprobar manda lo ya sabido (`probables`): la tarjeta no espera a la comprobación (hasta 4 s medidos).
    assert "const pendientesYa = permisos.comprobado ? permisosPendientes : permisos.probables" in app
    assert "const conTarjeta = pendientesYa || !permisos.comprobado || permisosEnLaCargaRef.current" in app  # 15/12
    hook = leer("src", "player", "hooks", "usePermisos.ts")
    assert "useState<EstadoPermiso>(() => (recordado(CLAVE_CAMARA) ? 'ok' : 'idle'))" in hook
    assert "const pendientes = comprobado && probables" in hook
    # Comprobando, bajando con partes, comprobando lo guardado y bajando sólo el mapa: el mismo contenido.
    assert app.count("{contenidoDeLaCarga()}") >= 4
    # Y sin entrada propia: entra con la pantalla de carga (subía sola a los 0,3-0,9 s).
    assert "<div style={celdaDeLaTarjeta(!prepCerrada)} data-saga-sin-entrada>" in app  # 15/12
    assert "[data-saga-sin-entrada] [data-saga-anim='prep-tarjeta'] { animation: none !important; }" in leer("src", "player", "components", "PantallaDeCarga.tsx")
    comprobando = app[app.index("if (eleccion === 'comprobando')"):]
    assert "{contenidoDeLaCarga()}" in comprobando[:400]


# --- guarda del banco -------------------------------------------------------------------------------------------------
def _banco():
    spec = importlib.util.spec_from_file_location("despliegue_carga", RAIZ / "sim" / "playwright-bench" / "despliegue_carga.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def _m(t, tiempo=(300, 380), tarjeta=None, carga=True, click=False):
    return dict(t=t, h=t, pct=10 + t, nav=0, tarjeta=bool(tarjeta), tiempo=bool(tiempo), carga=carga, mapa=False, click=click,
                seguir=bool(tarjeta), entrar=False, g=[[215, 223], list(tiempo) if tiempo else None, list(tarjeta) if tarjeta else None])


def test_la_guarda_caza_los_cambios_bruscos():
    pytest.importorskip("playwright")
    banco = _banco()
    quieto = [_m(i, tarjeta=(390, 700)) for i in range(5)]
    assert banco.bruscos(quieto) == []
    # El tiempo se compacta de golpe (163 -> 99 px), desaparece, la tarjeta aparece a mitad de carga.
    assert any("tiempo cambia" in x for x in banco.bruscos([_m(0, (300, 463)), _m(1, (300, 399))]))
    assert any("tiempo desaparece" in x for x in banco.bruscos([_m(0), _m(1, None)]))
    assert any("tarjeta aparece" in x for x in banco.bruscos([_m(0), _m(1, tarjeta=(390, 700))]))
    # Al pulsar «Seguir sin eso» la carga se va entera: eso no es un salto dentro de ella.
    assert banco.bruscos([_m(0, tarjeta=(390, 700)), _m(1, None, click=True)]) == []


# --- 4. el worker nuevo toma el control sin esperar a la copia de 7 MB --------------------------------------------------
def test_la_activacion_toma_el_control_antes_de_copiar():
    """14/12 (iPhone con 6.12.57): la activación copiaba ~7 MB ANTES de `clients.claim()` dentro de `waitUntil`; mientras un
    worker está «activating» el navegador retiene las peticiones de la página y el control seguía en el viejo."""
    sw = leer("public", "sw.js")
    act = sw[sw.index("self.addEventListener('activate'"):]
    act = act[:act.index("\n})\n")]
    claim = act.index("self.clients.claim()")
    copia = act.index("copiarLoQueHayParaLaPaginaViva()")
    assert claim < copia, "la copia va después de tomar el control"
    assert "void copiarLoQueHayParaLaPaginaViva()" in act, "y fuera de la espera de la activación"
    assert act.index("mudarCachesViejas()") > claim
    # La copia es incremental: no borra y rehace toda la caché previa en cada activación.
    copiar = sw[sw.index("async function copiarLoQueHayParaLaPaginaViva()"):]
    copiar = copiar[:copiar.index("\n}\n")]
    assert "caches.delete(CACHE_PREVIA)" not in copiar and "if (await destino.match(peticion)) continue" in copiar


# --- 5. la barra y la cifra, juntas -----------------------------------------------------------------------------------
def test_comprobando_la_barra_no_va_por_debajo_de_la_cifra():
    """14/12 (captura de la 2.ª apertura): «Comprobando lo que ya tienes…», la cifra en 97 % (el suelo de la carga anterior)
    y la barra al ~8 %: el relleno iba al tope de comprobar (8) aunque la cifra estuviese ya arriba."""
    c = leer("src", "player", "components", "PantallaDeCarga.tsx")
    assert "const subiendoAlTope = comprobando && pct !== null && pct < TOPE_DE_BARRA_COMPROBANDO" in c
    destino = c[c.index("const destinoDeBarra ="):c.index("const transicionDeBarra")]
    assert "subiendoAlTope\n            ? TOPE_DE_BARRA_COMPROBANDO" in destino and ": comprobando\n" not in destino
    trans = c[c.index("const transicionDeBarra"):c.index("const transicionDeBarra") + 500]
    assert ": subiendoAlTope\n" in trans


def test_la_guarda_caza_la_barra_que_no_va_con_la_cifra():
    pytest.importorskip("playwright")
    banco = _banco()
    bien = dict(_m(0), pct=97, lleno=96)
    mal = dict(_m(1), pct=97, lleno=8)
    assert banco.descuadres([bien]) == []
    assert any("no va con la cifra" in x for x in banco.descuadres([bien, mal]))
