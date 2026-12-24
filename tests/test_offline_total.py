# -*- coding: utf-8 -*-
"""30/11: offline de verdad. Con el juego bajado en la pantalla de carga, el mapa se ve igual sin red que con ella.

El organizador: «si lo tenemos descargado todo, ¿por qué no va a ir? ¿No es offline real?». Lo que pasaba:

* el mapa pedía cosas que la descarga no guardaba: el satélite de cerca (z19) en todo el margen, z17-z18 inclinado
  desde el margen, el horizonte en 3D (z10-z15 y su sombreado): sin red, huecos o la tesela borrosa de debajo;
* tras un despliegue (plan 11: teselas dobles) lo de antes no servía mientras llegaba lo nuevo: la doble se esperaba a
  la red (hasta 20 s por tesela, o un 52x) teniendo la sencilla guardada; igual el relieve de otra versión;
* la descarga de teselas sueltas pasaba por la cola del service worker y, con la red lenta, guardaba la sencilla o un
  píxel vacío bajo la dirección doble;
* «Comprobando lo que ya tienes» miraba 24 teselas de ~4000;
* el almacenamiento persistente sólo se pedía cuando había algo que bajar.

Las rutas son inventadas (descampados, ninguna misión): se generan aquí, no se escriben.
"""
import json
import math
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
FRONT = RAIZ / "frontend"
JS = RAIZ / "tests" / "js"

pytestmark = pytest.mark.skipif(
    shutil.which("node") is None or not (FRONT / "node_modules" / "maplibre-gl" / "src").exists(),
    reason="hace falta Node y las dependencias del frontend (maplibre-gl con su código fuente)",
)


def _node(guion: str, entrada: dict | None = None, tope: int = 600) -> dict:
    p = subprocess.run(["node", str(JS / guion)], input=json.dumps(entrada) if entrada is not None else None,
                       capture_output=True, text=True, encoding="utf-8", timeout=tope, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-3000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def _lazo(lat0: float, lon0: float, radio_m: float, nodos: int) -> list[dict]:
    """Un lazo que serpentea (~2πr), con su trazado: como una ruta real de varios km."""
    puntos = []
    for i in range(nodos * 9 + 1):
        ang = 2 * math.pi * i / (nodos * 9)
        r = radio_m + 0.2 * radio_m * math.sin(5 * ang)
        puntos.append((lat0 + r * math.sin(ang) / 111320,
                       lon0 + (r * math.cos(ang) - radio_m) / (111320 * math.cos(math.radians(lat0)))))
    trazado = "route_track"
    return [{"id": k + 1, "lat": puntos[k * 9][0], "lon": puntos[k * 9][1],
             trazado: [list(p) for p in puntos[k * 9:k * 9 + 10]]} for k in range(nodos)]


def _recta(lat0: float, lon0: float, km: float, nodos: int) -> list[dict]:
    paso = km * 1000 / (nodos - 1)
    return [{"id": i + 1, "lat": lat0 + i * paso * 0.6 / 111320,
             "lon": lon0 + i * paso * 0.8 / (111320 * math.cos(math.radians(lat0)))} for i in range(nodos)]


RUTAS = {
    "corta": _recta(40.5, -3.5, 2, 19),
    "lazo_9km": _lazo(40.5012, -3.4987, 1400, 20),
    "larga_14km": _recta(42.1, -2.275, 14, 25),
}


@pytest.fixture(scope="module", params=sorted(RUTAS))
def cobertura(request):
    return request.param, _node("mapa_offline_total.cjs", {"nodos": RUTAS[request.param],
                                                          "pantallas": [[430, 932], [932, 430]]})


def test_todo_lo_que_pide_el_mapa_esta_en_el_plan_de_descarga(cobertura):
    """Ruta y margen a pie, z11-z19,5, plano e inclinado (55° y 60°) con cualquier rumbo, móvil de pie y tumbado: cada
    tesela que MapLibre pide (su `coveringTiles`, con las fuentes del estilo de verdad) está en la descarga."""
    nombre, c = cobertura
    faltan = {k: v for k, v in c["fuentes"].items() if v["faltan"]}
    assert c["faltan"] == 0, f"{nombre}: {c['faltan']} teselas que el mapa pide y no se bajan: {faltan} {c['ejemplos'][:6]}"
    assert c["hacenFalta"] > 0 and c["descartadas"] == 0, "el plan no se recorta por el tope"
    # Lo que pide un mapa con relieve: imagen, sombreado y terreno, cada uno en sus zooms.
    assert {k.split("|")[0] for k in c["fuentes"]} >= {"saga-raster", "saga-relieve", "saga-relieve-sombras"}


def test_el_estilo_no_pide_nada_por_url_que_no_se_baje(cobertura):
    _, c = cobertura
    assert c["otras"]["glyphs"] is None and c["otras"]["sprite"] is None, "sin tipografías ni iconos de fuera"
    assert c["otras"]["geojsonPorUrl"] == ["/api/edificios"] and c["edificiosEnPlanDeCarga"]


def test_el_satelite_de_cerca_solo_se_pide_donde_se_bajo(cobertura):
    nombre, c = cobertura
    assert c["cercaQueNoSePide"] > 0, f"{nombre}: el margen pide z19 fuera del camino; el mapa no debe pedirla"
    estilo = (FRONT / "src/player/components/mapa/estilo.ts").read_text(encoding="utf-8")
    assert "tiles: [PLANTILLA_CERCA]" in estilo
    mapa = (FRONT / "src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "registrarProtocoloDeCerca(maplibregl.addProtocol)" in mapa
    assert mapa.index("registrarProtocoloDeCerca(") < mapa.index("new maplibregl.Map(")
    assert "fijarTeselasDeCerca(missionStages)" in mapa


@pytest.fixture(scope="module")
def sw():
    return _node("sw_offline_total.cjs")


@pytest.mark.parametrize("red", ["cortada", "52x", "colgada"])
def test_lo_bajado_sale_de_la_cache_sin_tocar_la_red(sw, red):
    """Imagen doble, satélite de cerca, relieve con versión, sombreado y casas: de la caché, con 0 peticiones."""
    r = sw["bajadoYSinRed"][red]
    assert r["cuerpos"][:4] == ["DOBLE", "CERCA", "RELIEVE", "SOMBRA"] and "features" in r["cuerpos"][4]
    assert r["red"] == 0


@pytest.mark.parametrize("red", ["cortada", "52x", "colgada"])
def test_tras_un_despliegue_lo_de_antes_sirve_hasta_tener_lo_nuevo(sw, red):
    """Plan nuevo (la doble aún no), relieve y casas de otra versión: sale lo guardado YA, sin esperar a la red.
    Antes: con un 52x la doble salía «error code: 522» teniendo la sencilla, y cada una esperaba a la red."""
    r = sw["despliegue"][red]
    assert r["cuerpos"] == ["SENCILLA", "RELIEVE_VIEJO", '{"casas":"viejas"}', '{"casas":"viejas"}']
    assert r["red"] == [] and r["ms"] < 1000


def test_sin_red_abre_la_pagina_que_arranca_con_lo_guardado(sw):
    """La copia de otra query (otra versión, sus trozos ya podados) no tapa a la recién bajada."""
    assert sw["paginaQueArranca"] == "nueva"


def test_un_despliegue_a_medias_no_quita_la_version_que_ya_estaba_entera(sw):
    """24/12: con la red justa se guardaba la página nueva con sólo su arranque y, sin red, no abría ninguna.
    Cada caso: versión que se ve con red, la que abre después sin red, y si su pantalla de juego está."""
    r = sw["despliegueAMedias"]
    assert r["desdeElIcono"] == r["desdeLaPartida"] == "v1 v1 200"
    assert r["conRedRapida"] == "v2 v1 200", "se ve la nueva, pero sin red vuelve la entera"
    assert r["yaBajada"] == "v1 v2 200", "con todo lo nuevo ya en el móvil sí se cambia"
    assert r["viejaAMedias"].startswith("v1 v2"), "si la guardada tampoco estaba entera, mejor la que tiene el servidor"
    assert r["sinLista"] == "v1 v1 200"


def test_la_descarga_de_la_pantalla_de_carga_va_directa_a_la_red(sw):
    d = sw["descargaDirecta"]
    assert not d["teselaDoble"] and not d["relieve"] and not d["edificios"] and not d["caminos"]
    assert d["sinCabecera"], "lo que pide el mapa sí pasa por el service worker"
    assert sw["sinNadaConRed"] == {"cuerpo": "DE_LA_RED", "guardada": True}


@pytest.fixture(scope="module")
def carga():
    return _node("carga_offline_total.cjs")


def test_las_teselas_sueltas_se_bajan_sin_pasar_por_el_service_worker(carga):
    d = carga["descarga"]
    assert d["completo"] and d["sueltas"] > 0 and d["sinCabecera"] == 0 and d["edificiosConCabecera"]


def test_comprobando_lo_que_ya_tienes_mira_todas_las_teselas(carga):
    """Con 24 de muestra, una tesela perdida fuera de la muestra pasaba por «al día» y salía en blanco sin red."""
    assert carga["alDia"] == "ok"
    assert carga["unaPerdida"] == {"estado": "incompleto", "faltan": 1}
    assert carga["reparada"]["completo"] and carga["reparada"]["pedidas"] == [carga["reparada"]["perdida"]]
    assert carga["sinRed"] == "ok"


def test_un_plan_nuevo_no_vuelve_a_bajar_lo_que_ya_esta(carga):
    assert carga["planNuevo"] == {"estado": "ok", "actualizadoSinBajar": True, "peticionesDeTeselas": 0}


def test_el_satelite_de_cerca_fuera_del_plan_no_pide_nada(carga):
    c = carga["cerca"]
    assert c["delPlan"] and not c["fueraDelPlan"]
    assert len(c["pedidas"]) == 1 and c["pedidas"][0].startswith("/map-tiles/2x/19/"), "sólo la del plan, a la caché"
    assert c["bytesDentro"] > 0 and c["bytesFuera"] > 0


def test_tras_bajar_la_version_nueva_se_abre_ella_en_la_pantalla_de_carga(carga):
    """Tras un despliegue la primera apertura corre la página vieja: bajaba la app nueva, comprobaba el mapa con el plan
    VIEJO y decía «Todo listo»; la nueva, sin red, pedía su mapa (plan 11, teselas dobles) y no estaba."""
    assert carga["versionNueva"] == {"primera": True, "otraVezLaVieja": False, "recargas": 1}
    fuente = (FRONT / "src/player/offline/cargaCompleta.ts").read_text(encoding="utf-8")
    assert "if (informe.completo && informe.paginaVieja) ctx.versionNuevaBajada = true" in fuente
    i = fuente.index("contexto.versionNuevaBajada && !algunaFallo(final) && !detenido()")
    assert fuente.index("let final = await descargarPartes(") < i, "después de bajarlo todo (y sin entrar igualmente)"
    # Y la página guardada con otra query (de otra versión) no tapa a la recién bajada.
    shell = (FRONT / "src/player/offline/pwaShell.ts").read_text(encoding="utf-8")
    assert "await quitarOtrasVariantesDe(cache, paginas)" in shell


def test_la_teselas_dobles_se_sirven_en_jpeg_progresivo():
    """Mismos píxeles que el JPEG normal y un 4 % menos de bytes: la descarga pesa menos sin bajar la nitidez."""
    import io

    from PIL import Image

    from backend.app.runtime import teselas

    hija = io.BytesIO()
    Image.new("RGB", (256, 256), (90, 120, 60)).save(hija, "JPEG")
    doble = teselas.componer_de_hijas([hija.getvalue()] * 4)
    assert doble and Image.open(io.BytesIO(doble)).info.get("progressive") == 1


def test_el_almacenamiento_persistente_se_pide_en_cada_apertura():
    fuente = (FRONT / "src/player/offline/cargaCompleta.ts").read_text(encoding="utf-8")
    interno = fuente[fuente.index("async function cargarTodoInterno("):]
    assert interno.index("void pedirAlmacenamientoPersistente()") < interno.index("getStoredMissionPack(user)")
