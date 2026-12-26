# -*- coding: utf-8 -*-
"""29/11: entrar y jugar con poca cobertura.

El organizador, con el móvil de verdad y poca cobertura: «entró muy lentamente; algunas páginas fallaron; el mapa aparecía
sin cargar, después cargó, pero no cargaba bien». Medido en local con Chromium detrás de un enlace de 400 y de 50 kbps,
cortes y 52x: las teselas que no estaban guardadas salían hasta 32 a la vez y se repartían el enlace,
una que fallaba era un hueco hasta recargar, la descarga de la pantalla de carga seguía bajando por detrás de «Entrar
igualmente», y un paquete con un 52x dejaba una página muerta.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
FRONT = RAIZ / "frontend"


@pytest.fixture(scope="module")
def sw():
    node = shutil.which("node")
    if not node:
        pytest.skip("node no está disponible")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "sw_poca_cobertura.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_las_teselas_salen_por_una_cola_que_sigue_a_la_red(sw):
    c = sw["cola"]
    assert c["enVueloSinMedir"] == 4, "sin medir la red, cuatro a la vez (antes, hasta 32)"
    assert c["enVueloTrasMedir"] == 3 and c["enVueloLenta"] == 2, "medida lenta: dos a la vez"
    # La de fondo (zoom bajo) adelanta a las de z17 que esperaban, y sale SENCILLA: pidió doble aún sin medir la red,
    # pero qué se pide se decide al salir de la cola.
    assert c["siguiente"] == "/map-tiles/15/0/0.png"


def test_con_la_red_lenta_la_doble_se_pide_sencilla_y_la_de_cerca_no_se_pide(sw):
    c = sw["cola"]
    assert c["calidad"] in ("lenta", "media")
    assert c["pedidaLenta"] == ["/map-tiles/16/9/9.png"] and c["sencillaRespuesta"] == 200
    assert c["guardadas"] == ["/map-tiles/16/9/9.png"], "la sencilla con su dirección: nunca como si fuera la doble"
    assert c["cerca"] == {"estado": 200, "tipo": "image/png", "red": 0} and not c["cercaGuardada"]
    assert c["guardadaDoble"] == "DOBLE", "lo bajado en la pantalla de carga sale siempre doble"


def test_la_tesela_que_suelta_el_mapa_no_sigue_en_la_red(sw):
    s = sw["soltadas"]
    assert s["soltadasFallan"]
    assert "/map-tiles/2x/17/4/2.png" not in s["red"], "la soltada en la cola no llega a pedirse"
    assert "/map-tiles/2x/17/5/2.png" in s["red"], "y su hueco lo aprovecha la siguiente"


def test_un_52x_se_reintenta_y_no_deja_paginas_muertas(sw):
    r = sw["reintentos"]
    assert r["tesela52x"] == {"estado": 200, "intentos": 3}
    assert r["tesela404"] == 1, "un 404 no se reintenta"
    assert r["cuotaLlena"] == 200, "con la cuota llena la tesela de la red se da igual"
    assert r["paquete"] == {"cuerpo": "CODIGO", "intentos": 2, "guardado": True}
    assert r["navegacion"] == {"estado": 503, "reintentaSola": True, "cloudflare": False}


def test_el_mapa_tiene_debajo_el_mismo_satelite_a_zoom_bajo():
    estilo = (FRONT / "src" / "player" / "components" / "mapa" / "estilo.ts").read_text(encoding="utf-8")
    assert "export const ZOOM_TESELAS_BASE = 15" in estilo
    fuente = estilo[estilo.index("[FUENTE_TESELAS_BASE]: {"):][:200]
    assert "tiles: teselasDobles" in fuente and "maxzoom: ZOOM_TESELAS_BASE" in fuente, "misma dirección que lo guardado"
    capas = estilo[estilo.index("layers: ["):]
    assert capas.index("id: CAPA_FONDO") < capas.index("id: CAPA_TESELAS_BASE") < capas.index("id: CAPA_TESELAS,")
    assert "minzoom: ZOOM_TESELAS_BASE + 1" in capas, "sólo donde la capa de siempre pide más zoom: nada dos veces"


def test_al_alejar_hay_siempre_una_foto_debajo():
    """23/12 («cuando se desamplía mucho y cargan calidades diferentes»): con 250 ms por tesela, al alejar de z17,5 a z13 se quedaba sin foto el 98 % de
    la pantalla (sim/playwright-bench/harness/mapa-jugador/huecos_foto.py); con la lejana debajo, el 0 %. Que va en el paquete: mapa_offline_total.cjs."""
    estilo = (FRONT / "src" / "player" / "components" / "mapa" / "estilo.ts").read_text(encoding="utf-8")
    assert "const ZOOM_TESELAS_LEJOS = 11" in estilo
    assert "[FUENTE_TESELAS_LEJOS]: { type: 'raster', tiles: teselasDobles, tileSize: 256, minzoom: ZOOM_MINIMO_IGN, maxzoom: ZOOM_TESELAS_LEJOS }" in estilo
    capas = estilo[estilo.index("layers: ["):]
    lejos = capas.index("id: CAPA_TESELAS_LEJOS")
    assert capas.index("id: CAPA_FONDO") < lejos < capas.index("id: CAPA_TESELAS_BASE")
    assert "maxzoom: 17," in capas[lejos : lejos + 200], "cargada un nivel antes de hacer falta (la otra reserva acaba en z16)"


def test_los_niveles_de_esri_van_al_fondo_con_el_tono_del_ign():
    """25/12 (iPhone: el mapa a dos tonos con un corte recto). La frontera entre las dos fotos es la del servidor, y ninguna tesela cambia de dirección."""
    from backend.app.runtime import teselas

    estilo = (FRONT / "src" / "player" / "components" / "mapa" / "estilo.ts").read_text(encoding="utf-8")
    # La doble del nivel z se hace con sus hijas de z+1: es del IGN desde un nivel antes que la sencilla.
    assert "const ZOOM_MINIMO_IGN = %d\n" % (teselas.ZOOM_MINIMO_PNOA - 1) in estilo.replace("\r\n", "\n")
    assert "[FUENTE_TESELAS_FONDO]: { type: 'raster', tiles: teselasDobles, tileSize: 256, maxzoom: ZOOM_MINIMO_IGN - 1 }" in estilo, "mismas direcciones: nada que bajar otra vez"
    for fuente in ("[FUENTE_TESELAS_LEJOS]: {", "[FUENTE_TESELAS]: {"):
        assert "minzoom: ZOOM_MINIMO_IGN," in estilo[estilo.index(fuente):][:400], fuente
    capas = estilo[estilo.index("layers: ["):]
    assert capas.index("id: CAPA_FONDO") < capas.index("id: CAPA_TESELAS_FONDO") < capas.index("id: CAPA_TESELAS_LEJOS")


def test_la_foto_de_cerca_se_funde_al_inclinar():
    mapa = (FRONT / "src" / "player" / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    i = mapa.index("vivo.setPaintProperty(CAPA_TESELAS_CERCA, 'raster-opacity', 0)")
    assert "ponerDiseno(vivo, CAPA_TESELAS_CERCA, 'visibility', 'none')" in mapa[i : i + 500], "se quita cuando ya no se ve"


def test_entrar_igualmente_corta_la_descarga_del_mapa():
    pet = (FRONT / "src" / "player" / "offline" / "peticiones.ts").read_text(encoding="utf-8")
    assert "init.signal?.addEventListener('abort', () => control.abort(), { once: true })" in pet
    mapa = (FRONT / "src" / "player" / "offline" / "mapTileCache.ts").read_text(encoding="utf-8")
    vigilante = mapa[mapa.index("const corte = new AbortController()"):][:300]
    assert "corte.abort()" in vigilante
    assert mapa.count("signal: corte.signal") == 3, "los dos lotes y la de una en una"


def test_la_portada_no_se_queda_con_la_barra_si_no_llega_un_paquete():
    html = (FRONT / "index.html").read_text(encoding="utf-8")
    guardia = re.findall(r"<script>(\(function\(\)\{var n=0;.*?)</script>", html, flags=re.DOTALL)
    assert guardia and "addEventListener('error'" in guardia[0] and "location.reload()" in guardia[0]
    assert "onclick" not in guardia[0], "la CSP no deja manejadores en línea"
    assert '<div id="root"><div data-arranque ' in html


def test_al_volver_la_red_el_mapa_vuelve_a_pedir_lo_que_fallo(sw):
    """El «después»: MapLibre no vuelve a pedir una tesela fallida; quedaban huecos o la del zoom de abajo pegada."""
    r = sw["recuperacion"]
    assert r["sinRed"] == "falla" and r["avisosSinRed"] == 0
    assert r["avisosAlVolver"] == ["saga-teselas-recuperadas"], "la primera tesela que vuelve a llegar avisa"
    assert r["avisosDespues"] == 1, "sin nada de menos no se repite el aviso"
    p = sw["pagina"]
    assert p["relojes"] == [8000], "un fallo de tesela programa UN reintento a los 8 s"
    assert p["trasFallo"] == [["sat", "/sat/{z}/{x}/{y}.png"], ["dem", "/dem/{z}/{x}/{y}.png"]], "imagen y relieve, misma dirección"
    assert p["segundaEspera"] == 16000, "si sigue fallando, cada vez más espaciado"
    assert p["alAviso"] == 2 and p["alVolver"] == 2, "al aviso del service worker y al volver la red, en el acto"
    assert p["soltado"], "al desmontar el mapa no queda nada escuchando"
    mapa = (FRONT / "src" / "player" / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "const soltarRepintado = repintarAlVolverLaRed(mapa)" in mapa and "soltarRepintado()" in mapa
