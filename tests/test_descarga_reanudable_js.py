# -*- coding: utf-8 -*-
"""7/12: la foto entera se baja en trozos con `Range` y una descarga cortada retoma, sin mezclar versiones."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")


@pytest.fixture(scope="module")
def datos():
    if not NODE:
        pytest.skip("sin node")
    p = subprocess.run([NODE, str(RAIZ / "tests" / "js" / "descarga_reanudable.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_baja_en_trozos_de_512_kb_directo_a_la_red_y_limpia_los_trozos(datos):
    d = datos["entera"]
    assert d["rangos"] == ["bytes=0-524287", "bytes=524288-1048575", "bytes=1048576-1572863"]
    assert d["carga"] is True, "X-Saga-Carga: el service worker no toca un 206"
    assert d["igual"] is True and d["tipo"] == "image/jpeg"
    assert d["partesAntes"] == 4 and d["partesDespues"] == 0


def test_una_descarga_cortada_retoma_por_el_trozo_siguiente(datos):
    d = datos["corte"]
    assert d["fallo"] is True and d["guardadasTrasCorte"] == 3, "dos trozos y su ficha quedan guardados"
    assert d["primeraPeticionAlRetomar"] == "bytes=1048576-1572863", "no vuelve a pedir lo que ya tiene"
    assert d["ifRangeAlRetomar"] == '"v1"'
    assert d["peticionesAlRetomar"] == 1 and d["reanudada"] == 1048576 and d["igual"] is True


def test_si_la_foto_cambia_no_se_mezclan_trozos_de_versiones_distintas(datos):
    # El servidor respeta If-Range: da la nueva entera.
    assert datos["cambioConIfRange"] == {"igualALaNueva": True, "mezcla": False, "partesDespues": 0}
    # Un servidor que no lo respeta da un trozo con otro ETag: se tira lo viejo y se empieza de cero.
    assert datos["cambioSinIfRange"] == {"igualALaNueva": True, "sinBytesDeLaVieja": True, "empezoDeCero": True}


def test_un_servidor_sin_range_sigue_valiendo(datos):
    assert datos["sinRange"] == {"peticiones": 1, "igual": True}


def test_un_trozo_corto_se_reintenta_y_un_trozo_estropeado_no_se_da_por_bueno(datos):
    assert datos["trozoCorto"]["igual"] is True and datos["trozoCorto"]["peticiones"] == 4
    assert datos["estropeado"]["error"] == "la foto bajada no cuadra con el total"
    assert datos["estropeado"]["partesDespues"] == 0


def test_dos_llamadas_a_la_vez_comparten_la_descarga(datos):
    assert datos["compartida"] == {"peticiones": 3, "mismaFoto": True}


def test_se_guarda_como_un_200_con_su_etag_y_despues_sale_de_la_cache(datos):
    assert datos["guardada"] == {"estado": 200, "etag": '"v1"', "igual": True, "partes": 0, "sinPedir": True}


def test_los_trozos_de_fotos_que_ya_no_existen_se_limpian(datos):
    assert datos["limpieza"] == {"conTrozos": True, "sigueSiLaFotoExiste": True, "tiradaSiYaNoExiste": True}


def test_el_cableado_barre_cuota_sesion_y_usa_trozos_en_las_tres_descargas():
    cache = (RAIZ / "frontend/src/player/offline/fieldProofCache.ts").read_text(encoding="utf-8")
    assert "olvidarPartes()" in cache, "un móvil sin acceso tira también los trozos de fotos de personas"
    assert "await guardarFotoEntera(cache, url" in cache, "la bajada sola de las enteras va en trozos"
    visor = (RAIZ / "frontend/src/player/components/FieldPhotoViewer.tsx").read_text(encoding="utf-8")
    assert "bajarFotoEntera(completaUrl" in visor and "obtenerFotoEntera(url)" in visor, "visor y botón descargar"
    app = (RAIZ / "frontend/src/player/PlayerApp.tsx").read_text(encoding="utf-8")
    assert "obtenerFotoEntera(url)" in app and "fetchSinParon(url, {}" not in app, "el ZIP del jugador"
    sw = (RAIZ / "frontend/public/sw.js").read_text(encoding="utf-8")
    assert "X-Saga-Carga') === '1') return" in sw, "el service worker deja pasar lo que lleva la cabecera"
