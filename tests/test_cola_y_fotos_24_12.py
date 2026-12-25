# -*- coding: utf-8 -*-
"""24/12: la cola y las fotos cuando algo va mal. Se EJECUTA el código del móvil (tests/js/cola_y_fotos_24_12.cjs y
tests/js/fotos_en_memoria_24_12.cjs) y el service worker, con la misma base de datos."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


def _correr(arnes):
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / arnes)], capture_output=True, text=True, encoding="utf-8", timeout=180)
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


@pytest.fixture(scope="module")
def r():
    return _correr("cola_y_fotos_24_12.cjs")


@pytest.mark.parametrize("caso", ["noCabe", "noSeConfirma"])
def test_con_el_movil_sin_espacio_el_avance_sube_igual_y_sale_de_la_cola(r, caso):
    assert r[caso] == {"enviados": 1, "pendientes": 0}


def test_un_codigo_rechazado_baja_al_nivel_del_servidor(r):
    assert r["codigoRechazado"] == {"baja": True, "pendientes": 0}
    # Sin sitio para apuntarlo sale igual: si no, se reenvía sin fin y tampoco suben las fotos que llenan el móvil.
    assert r["rechazadoSinEspacio"] == {"baja": True, "pendientes": 0}
    assert r["pasajeroSinEspacio"] == {"baja": False, "pendientes": 1}, "un rechazo que se pasa solo no pierde el avance"


def test_lo_que_sube_el_service_worker_deja_recibo_y_nunca_se_queda_colgado(r):
    assert r["swAceptado"] == {"acaba": True, "porSubir": 0, "filas": 0, "repuestos": 2}
    # Sin espacio no hay recibo, pero la cola se vacía y el candado se suelta.
    assert r["swSinEspacio"] == {"acaba": True, "porSubir": 0, "filas": 0, "repuestos": 0}
    assert r["swRechazoSinEspacio"]["acaba"] is True, "la transacción abortada dejaba cogido el candado de la cola"
    # Con una barra, la página lo intenta antes y falla: el recibo se guarda igual.
    assert r["swTrasUnFallo"] == {"acaba": True, "porSubir": 0, "filas": 0, "repuestos": 2}
    assert r["swUnoSiYOtroNo"]["porSubir"] == 1, "el aceptado sale aunque el rechazo de al lado no se pueda apuntar"


def test_reabrir_tras_saltar_al_respaldo_no_hace_repetir_nodos(r):
    assert r["respaldo"]["nivel"] == 2
    assert [n for n in r["respaldo"]["enCola"] if n] == ["1", "2"], "lo que el servidor perdió vuelve a la cola"
    assert r["respaldoDelSw"]["nivel"] == 2, "también lo que subió el service worker con la app cerrada"
    # Si el organizador quitó un nodo ya hecho, su recibo no vuelve.
    assert r["nodoQuitado"]["nivel"] == 1 and not any(r["nodoQuitado"]["enCola"])


def test_una_foto_borrada_mientras_sube_no_reaparece(r):
    # Ni en el móvil ni en el servidor, aunque la foto entrase y se perdiese la respuesta.
    assert r["fotoBorrada"] == {"subidas": 1, "quedan": 0, "enElServidor": False}


def test_las_fotos_que_esperan_no_se_leen_ni_se_suben_antes_de_tiempo(r):
    assert r["esperaDeFotos"] == {
        "primera": 3,
        "esperando": 0,
        "leidas": 0,  # eran 4-10 MB cada una, cada 30 s
        "conLaCita": 2,  # la rechazada, nunca
        "conLaDirecta": 0,
        "alAcabar": 1,
    }
    # Y la cámara la suelta siempre al acabar: si no, una directa fallida no subía hasta reabrir la app.
    app = (RAIZ / "frontend" / "src" / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    captura = app.split("async function handleFieldCameraCapture", 1)[1].split("\n  }\n", 1)[0]
    assert "apartarDeLaCola(clientProofId, false)" in captura.rsplit("} finally {", 1)[1]


def test_las_fotos_pendientes_no_se_quedan_enteras_en_memoria():
    f = _correr("fotos_en_memoria_24_12.cjs")
    assert f["lecturas"] == 1, "con las mismas pendientes no se vuelven a leer"
    assert f["lista"] == [[True, True, "subindo"]], "la lista del mapa lleva sólo la miniatura"
    assert f["visor"] == "entera" and f["entera"] is True
    assert f["trasUnaLecturaFallida"] == [1, 2], "una lectura que falla no las quita del mapa, y se vuelve a intentar"
    assert f["alBorrarla"] == 0
    # El ZIP y el botón de descargar dan la entera, no la miniatura.
    app = (RAIZ / "frontend" / "src" / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    visor = (RAIZ / "frontend" / "src" / "player" / "components" / "FieldPhotoViewer.tsx").read_text(encoding="utf-8")
    assert "proof.image_url || (await enteraDeLaPendiente(proof.id)) || proof.thumbnail_url" in app
    assert "completaUrl || (await enteraDeLaPendiente(proof.id)) || imageUrl" in visor
