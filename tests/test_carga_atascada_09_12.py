# -*- coding: utf-8 -*-
"""09/12: la barra de descarga que se quedaba parada (iPhone del dueño, 07/12).

Causa: `fetchConLimite` sólo limitaba hasta las CABECERAS; con la cobertura mala llegaban y el cuerpo se paraba, así que
`cache.put(respuesta)` esperaba sin fin, con él la parte «App» y con ella `descargarPartes` y la carga entera: la única
salida era «Entrar igualmente». Ahora el cuerpo se abandona si se para, una parte sin avance se da por atascada, y con la
misión y la ruta del mapa ya guardadas la app entra SOLA y lo que falte sigue bajando de fondo.

Ejecuta los módulos TS de verdad (tests/js/carga_atascada_09_12.cjs) y mira el código fuente."""
import json
import os
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
FRONT = RAIZ / "frontend" / "src"
OFFLINE = FRONT / "player" / "offline"


def _fuente(*partes: str) -> str:
    return FRONT.joinpath(*partes).read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def r():
    proceso = subprocess.run(
        ["node", str(RAIZ / "tests" / "js" / "carga_atascada_09_12.cjs")],
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=240,
        cwd=RAIZ,
        env={**os.environ, "SOLO": ""},
    )
    assert proceso.returncode == 0, proceso.stderr[-3000:]
    datos = json.loads(proceso.stdout)
    for nombre, valor in datos.items():
        assert not (isinstance(valor, dict) and "__error" in valor), f"{nombre}: {valor['__error']}"
    return datos


# --------------------------------------------------------------------------- la petición


def test_un_cuerpo_que_se_para_se_corta_en_vez_de_esperar_sin_fin(r):
    p = r["peticion"]
    assert p["cabeceras"] is True
    assert p["cuerpoParado"]["corto"] is True, "cabeceras buenas y cuerpo parado: tiene que fallar, no colgarse"
    assert p["cuerpoParado"]["ms"] < 1500
    assert "cuerpo parado" in p["cuerpoParado"]["mensaje"]


def test_un_cuerpo_lento_pero_vivo_se_baja_entero(r):
    p = r["peticion"]
    assert p["cuerpoLento"]["bytes"] == 600, "trozos más seguidos que el paron: no es un atasco"


def test_la_respuesta_envuelta_se_comporta_como_antes(r):
    p = r["peticion"]
    assert p["sinCuerpo"]["status"] == 204
    assert p["estado502"] == {"ok": False, "texto": "no"}
    assert p["clon"] == {"a": "hola", "b": "hola"}, "pwaShell clona la respuesta antes de `cache.put`"


def test_quien_llama_puede_abortar_tras_las_cabeceras_y_hay_latido(r):
    p = r["peticion"]
    assert p["abortarDespuesDeCabeceras"] == "abortada"
    assert p["latido"] is True


def test_la_espera_entre_reintentos_se_adelanta_si_vuelve_la_red_o_se_cancela(r):
    p = r["peticion"]
    assert p["esperaSeCancelaPorCancelado"] is True
    assert p["esperaOnline"]["alVolverLaRed"] == "termino"


# --------------------------------------------------------------------------- el motor


def test_una_parte_colgada_no_bloquea_a_las_demas_ni_la_salida(r):
    m = r["motor"]["colgada"]
    assert m["ms"] < 1500, "antes: sin fin"
    assert m["estados"] == {"app": "error", "mision": "listo", "mapa": "listo"}
    assert m["atascada"] is True and m["algunaFallo"] is True and m["otrasListas"] is True
    assert m["error"] == "", "el motor no pone texto técnico: la pantalla dice «sin avance» en su idioma"


def test_una_parte_que_avanza_o_recibe_datos_o_no_tiene_red_no_es_un_atasco(r):
    m = r["motor"]
    assert m["avanzando"] == {"ms": m["avanzando"]["ms"], "app": "listo", "atascada": False}
    assert m["conVida"]["app"] == "listo", "bytes llegando de la red = viva aunque su cuenta no cambie"
    assert m["enPausa"]["app"] == "listo", "sin red o con la app oculta ese tiempo no cuenta"


def test_lo_que_llega_de_una_parte_abandonada_ya_no_cuenta(r):
    assert r["motor"]["abandonada"]["estado"] == "error"


def test_reabrir_una_atascada_deja_su_reintento_a_la_vista(r):
    m = r["motor"]["reabrir"]
    assert m == {"app": "pendiente", "atascada": True, "marca": {"ronda": 2, "de": 3}, "mision": "listo"}


def test_solo_se_entra_sola_con_la_mision_y_la_ruta_del_mapa(r):
    e = r["motor"]["entrarSola"]
    assert e["conLoImprescindible"] is True
    assert e["mapaEnteroSinEsencial"] is True
    for sin in ("sinMision", "sinRutaDelMapa", "appSinSerEsencial", "sinEspacio"):
        assert e[sin] is False, sin


# --------------------------------------------------------------------------- la carga entera


def test_un_recurso_que_se_cuelga_una_vez_se_completa_de_fondo(r):
    c = r["cargaEntera"]["cuelgaUnaVez"]
    assert c["entroSola"] is True and c["entroIgualmente"] is False
    assert c["hayPayload"] is True
    assert c["faltan"] == ["app"]
    assert c["estados"]["mision"] == "listo" and c["estados"]["mapa"] == "listo"
    assert c["ms"] < 4000 + r["cargaEntera"]["todoBien"]["ms"], "lo que tarda la misma carga sin atasco en este PC, más 4 s"
    assert c["finalApp"] == "listo" and c["sinFaltas"] is True, "el reintento de fondo lo completa"


def test_un_recurso_que_siempre_se_cuelga_no_bloquea_y_los_reintentos_tienen_tope(r):
    c = r["cargaEntera"]["cuelgaSiempre"]
    assert c["entroSola"] is True
    assert c["ms"] < 4000 + r["cargaEntera"]["todoBien"]["ms"], "lo que tarda la misma carga sin atasco en este PC, más 4 s"
    assert c["finalApp"] == "error" and c["sinFaltas"] is False
    assert c["peticionesAlColgado"] <= 20, "rondas acotadas: no insiste sin fin"


def test_un_recurso_que_se_arregla_tras_varios_fallos_se_completa_en_la_tercera_ronda(r):
    c = r["cargaEntera"]["seArreglaEnSegundoPlano"]
    assert c["entroSola"] is True
    assert c["finalApp"] == "listo" and c["sinFaltas"] is True
    assert c["peticionesAlColgado"] == 4


def test_sin_lo_imprescindible_no_entra_sola_y_reintenta_a_la_vista(r):
    c = r["cargaEntera"]["sinLoImprescindible"]
    assert c["entroSola"] is False and c["entroIgualmente"] is True, "la garantía offline: espera al jugador"
    assert c["seguir"] is True
    assert c["sePusoReintento"] is True, "la pantalla supo decir «reintentando»"
    assert c["ms"] >= 1500, "no se fue antes de que el jugador pulsara"


def test_sin_fallos_nada_cambia(r):
    c = r["cargaEntera"]["todoBien"]
    assert c["entroSola"] is False and c["seguir"] is True and c["faltan"] == []


# --------------------------------------------------------------------------- el código

def test_toda_peticion_con_limite_pasa_por_el_cuerpo_vigilado():
    pet = _fuente("player", "offline", "peticiones.ts")
    assert "conParonDelCuerpo(respuesta, control, paronMs, soltar)" in pet
    assert "AbortError: cuerpo parado" in pet
    # El reloj sólo corre mientras se espera un trozo (no si quien lee tarda en guardarlo).
    assert "async pull(destino)" in pet


def test_el_motor_vigila_el_avance_de_cada_parte_y_la_carga_entra_sola():
    motor = _fuente("player", "offline", "motorDeCarga.ts")
    assert "PARON_DE_PARTE_MS" in motor and "atascada: true" in motor
    assert "export function puedeEntrarSola" in motor
    carga = _fuente("player", "offline", "cargaCompleta.ts")
    assert "puedeEntrarSola(final)" in carga and "completarEnSegundoPlano" in carga
    assert "ESPERAS_DE_FONDO_MS" in carga
    # Lo de fondo sólo se detiene al irse la pantalla, no por «Entrar igualmente».
    assert "(!enSegundoPlano && opciones.entrarIgualmente())" in carga


def test_la_pantalla_explica_el_reintento_y_la_parada_y_el_aviso_es_una_vez():
    pantalla = _fuente("player", "components", "PantallaDeCarga.tsx")
    assert "reintentando:" in pantalla and "esperando:" in pantalla
    assert "tx.reintentando(" in pantalla and "tx.esperando(" in pantalla
    hook = _fuente("player", "hooks", "useCargaDeMision.ts")
    # 28/12: dos, entrando sola y tras «Entrar igualmente» (lo que falta se sigue bajando en los dos casos).
    assert hook.count("entraYSigue") == 2 and hook.count("descargaCompleta") == 1
    base = _fuente("player", "playerAppBase.ts")
    assert base.count("entraYSigue:") == 2 and base.count("descargaCompleta:") == 2, "castellano y gallego"
