"""24/12: al ganar, la hoja se queda en ese nodo hasta cerrarla; ni salta al siguiente ni le arranca el reloj."""

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
CASOS = ("logic_circuit", "cuenta_senales", "ultimo", "cuenta_senales atras", "cuenta_senales repetir", "cuenta_senales historia")


def _correr(caso):
    sal = subprocess.run(["node", "tests/js/hoja_al_ganar_24_12.cjs", *caso.split()], cwd=RAIZ, capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert sal.returncode == 0, sal.stderr[-2000:]
    return json.loads(sal.stdout)


@pytest.fixture(scope="module")
def r():
    with ThreadPoolExecutor(2) as grupo:
        return dict(zip(CASOS, grupo.map(_correr, CASOS)))


@pytest.mark.parametrize("caso", ("logic_circuit", "cuenta_senales", "ultimo"))
def test_al_ganar_se_ve_el_resultado_y_no_empieza_el_nodo_siguiente(r, caso):
    c = r[caso]
    assert c["alGanar"]["nivel"] == 1 and c["alGanar"]["continuar"], "el avance ya está hecho y sale «Continuar»"
    assert c["cola"] == ["node_completed:501"], "el siguiente no se da por abierto sin haber ido"
    assert c["relojDelSiguiente"] == 0
    assert c["alCerrar"]["superado"] and not c["alCerrar"]["abierta"]
    fin = c["despues"]
    assert not fin["mapaTapado"] and fin["pantallaEncendida"] == 0, "al cerrarla el mapa sigue y el móvil se puede apagar"


def test_cerrar_con_atras_no_deja_un_superado_para_el_nodo_siguiente(r):
    c = r["cuenta_senales atras"]
    assert c["alCerrar"]["superado"], "sale al cerrar, se cierre como se cierre"
    assert c["sinJugar"]["nivel"] == 1 and not c["sinJugar"]["superado"], c["sinJugar"]


def test_un_nodo_que_vuelve_atras_se_puede_volver_a_superar(r):
    c = r["cuenta_senales repetir"]
    assert c["alRepetir"]["nivel"] == 1, "al ganarlo otra vez no se enviaba nada hasta recargar la app"
    assert c["cola"].count("node_completed:501") == 2


def test_con_el_nodo_superado_no_se_cuenta_la_historia_del_siguiente(r):
    c = r["cuenta_senales historia"]
    assert c["historiaAlGanar"] is False and c["historiaEnElSiguiente"] is True


def test_el_reloj_de_la_hoja_no_suma_dos_veces_el_nodo_superado(r):
    c = r["cuenta_senales"]
    assert 720 <= c["total"] <= 740, "diez minutos de antes y dos del nodo"
    assert c["reloj"].startswith("12:"), c["reloj"]


def test_la_pantalla_final_espera_a_que_se_cierre_la_hoja():
    app = (RAIZ / "frontend" / "src" / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    # 29/12: y a que se lea el regalo del último nodo, si trae mensaje.
    assert "Boolean(state.payload.finished) && !interactionOpen && !objetoPorLeer : null" in app
    assert "{terminadaAhora && !dismissedFinishScreen && !finEnPausa ? (" in app


def test_el_control_de_paso_cuesta_lo_mismo_con_historia_que_sin_ella():
    app = (RAIZ / "frontend" / "src" / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    assert app.count("registrarPaso()") == 3, "una función y sus dos entradas: directa y al cerrar la historia"
    assert "handleSubmitCode('OK', 0)" not in app, "sin declarar el rescate sin GPS, el total subía más tarde sin aviso"


def test_el_codigo_de_herramientas_no_se_borra_con_una_errata():
    hud = (RAIZ / "frontend" / "src" / "player" / "components" / "PlayerHud.tsx").read_text(encoding="utf-8")
    envio = hud.split("async function handleToolsFallbackSubmit", 1)[1].split("\n  }\n", 1)[0]
    assert envio.index("if (!(await onSubmitCode(clean, 0, penalizacionDeRespaldo(currentStage), true))) return") < envio.index("setToolsFallbackCode('')")
