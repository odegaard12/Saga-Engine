# -*- coding: utf-8 -*-
"""2/12 («el tema de meter el código es un poquito lioso»): la pantalla de la clave de misión.

Lo pegado llega normalizado (espacios, saltos de línea, comillas, guiones largos, invisibles, «Clave: …», el mensaje
entero), el enlace de invitación rellena la clave sin dejarla en la dirección, los mensajes de fallo dicen qué hacer y los
atributos del campo son los del móvil. La lógica pura se ejecuta con Node; lo de la pantalla se comprueba en el código.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
PUERTA = RAIZ / "frontend" / "src" / "shared" / "PuertaDeMision.tsx"


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "entrada_codigo_2_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert r.returncode == 0, r.stderr[-2000:]
    return json.loads(r.stdout.strip().splitlines()[-1])


def test_cualquier_formato_de_pegado_llega_limpio(js):
    n = js["normalizado"]
    for caso in ("espacios_y_salto", "tabulador_y_crlf", "etiqueta", "guion_largo", "espacios_alrededor_del_guion"):
        assert n[caso] == "Faro-de-Cabo-26", caso
    for caso in ("etiqueta_igual", "etiqueta_gallego", "frase_con_punto", "mensaje_varias_lineas", "mensaje_sin_etiqueta",
                 "comillas_curvas", "comillas_latinas", "comilla_inversa", "invisibles", "nbsp"):
        assert n[caso] == "ACDEF34MQR", caso
    assert n["ancho_completo"] == "ABC123"


def test_no_se_toca_lo_que_es_parte_de_la_clave(js):
    n = js["normalizado"]
    # El servidor distingue mayúsculas y minúsculas: la limpieza NO las cambia.
    assert n["minusculas_se_respetan"] == "faro-de-cabo-26"
    # Una clave puede llevar espacios (uno) y empezar por «clave» sin que sea una etiqueta.
    assert n["clave_con_espacios_dentro"] == "clave de ria"
    assert n["sin_confundir_con_etiqueta"] == "clave-ria-26"


def test_vacio_y_largo(js):
    n = js["normalizado"]
    assert n["vacio"] == n["nulo"] == n["solo_espacios"] == ""
    assert js["limites"] == [64, 10]
    assert js["largoRecortado"] == 64
    # normalizarCodigo no recorta: la pantalla avisa de que es demasiado largo en vez de cortar en silencio.
    assert js["largoSinRecortar"] == 100


def test_al_teclear_no_se_comen_los_espacios_pero_si_los_guiones_largos(js):
    assert js["tecleado"] == {"guion": "AB-CD", "espacio_final_se_queda": "Faro ", "igual": "ACDEF"}


def test_con_espacios_dentro_se_prueba_tambien_sin_ellos(js):
    assert js["variantes"]["con_espacios"] == ["ACDEF GHJKM", "ACDEFGHJKM"]
    assert js["variantes"]["sin_espacios"] == ["ACDEFGHJKM"]


def test_enlace_de_invitacion(js):
    e = js["enlace"]
    assert e["hash"] == e["query"] == e["otro_nombre"] == e["con_basura"] == "ACDEF34MQR"
    assert e["codificado"] == "Faro-de-Cabo 26"
    assert e["sin_clave"] == ""
    d = js["direccion"]
    assert d["query_y_hash"] == "/player/Garza?user=Garza"
    assert d["conserva_otros"] == "/?pin=Garza#a=1"
    assert d["sin_nada"] == "/"


def test_la_pista_del_fallo_es_lo_mas_concreto_que_se_sabe(js):
    assert js["pista"] == {
        "ABC": "corto",
        "ACDEFGHJK": "corto",
        "ACDEFGHJKM": "general",
        "acdefghjkm": "minusculas",
        "ACDEF GHJKM": "espacios",
        "ACDEF0HJKM": "ambiguos",
        "AcDEFGHJKM": "general",
    }


# --- la pantalla ------------------------------------------------------------------------------------------------


def _puerta() -> str:
    return PUERTA.read_text(encoding="utf-8")


def test_el_campo_tiene_los_atributos_del_movil():
    t = _puerta()
    campo = t[t.index("<input"):t.index("/>", t.index("<input"))]
    for atributo in ('autoComplete="off"', 'autoCapitalize="characters"', 'autoCorrect="off"', "spellCheck={false}",
                     'inputMode="text"', 'enterKeyHint="go"', "maxLength={MAX_CLAVE}", 'type="text"'):
        assert atributo in campo, atributo


def test_las_casillas_ensenan_lo_escrito_sin_cambiar_las_mayusculas():
    t = _puerta()
    assert "toUpperCase" not in t  # la clave distingue mayúsculas: lo que se ve es lo que se manda
    assert "ui-monospace" in t  # 0/O y 1/I/l se distinguen


def test_no_se_gasta_un_intento_con_el_campo_vacio_y_se_conserva_lo_escrito():
    t = _puerta()
    assert "t.vacia" in t and "disabled={trabajando || acertada}" in t
    assert "sessionStorage" in t and "guardarBorrador('')" in t


def test_el_enlace_rellena_pero_no_entra_solo_y_no_se_queda_en_la_direccion():
    t = _puerta()
    assert "codigoDeEnlace(window.location.hash, window.location.search)" in t
    assert "direccionSinCodigo(pathname, search, hash)" in t
    assert "unlockMission" in t and t.count("unlockMission(") == 1  # un solo sitio manda la clave, y es el botón


def test_los_dos_idiomas_dicen_lo_mismo():
    t = _puerta()
    es = t.split("  es: {", 1)[1].split("  gl: {", 1)[0]
    gl = t.split("  gl: {", 1)[1].split("type Estado", 1)[0]
    clave = lambda bloque: re.findall(r"^    (\w+):", bloque, flags=re.M)
    assert clave(es) == clave(gl) and len(clave(es)) >= 17
    for hueco in ("revisa:", "desdeEnlace:", "tardando:", "vacia:", "larga:", "borrar:"):
        assert hueco in es and hueco in gl


def test_pantallas_bajas_pliegan_lo_de_arriba_aunque_no_se_detecte_el_teclado():
    t = _puerta()
    css = t[t.index("const ESTILO = `"):]
    assert "@media (max-height: 620px)" in css
    assert "overflow-y: auto" in css


def test_la_clave_de_misión_larga_cabe():
    # El panel acepta cualquier largo desde 10; el campo antes cortaba en 16 y esa clave no se podía escribir entera.
    t = _puerta()
    assert "slice(0, 16)" not in t and "maxLength={16}" not in t


def test_el_servidor_sigue_distinguiendo_mayusculas():
    # La normalización no puede cambiar mayúsculas porque el servidor las distingue (y no se debilita): los mensajes
    # de fallo lo dicen. Si esto cambiara, hay que revisar `pistaDeClaveIncorrecta` y los textos.
    glue = (RAIZ / "backend" / "app" / "runtime" / "clave_de_mision_glue.py").read_text(encoding="utf-8")
    cuerpo = glue[glue.index("def check_mission_password"):glue.index("def set_mission_cookie")]
    assert ".lower()" not in cuerpo and ".upper()" not in cuerpo and ".casefold()" not in cuerpo
