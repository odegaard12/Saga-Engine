# -*- coding: utf-8 -*-
"""3/12: el teclado propio de la pantalla de la clave (con el del móvil como alternativa).

Teclas y alfabeto, almacenamiento de la elección y lógica de «cuándo basta» se ejecutan con Node; la integración (que no se
enfoque el campo nativo, la respuesta al dedo, el nombre accesible de cada tecla, los tamaños) se comprueba en el código.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
FUENTE = RAIZ / "frontend" / "src" / "shared"


def _leer(nombre: str) -> str:
    return (FUENTE / nombre).read_text(encoding="utf-8").replace("\r\n", "\n")


def _css() -> str:
    t = _leer("PuertaDeMision.tsx")
    return re.sub(r"/\*.*?\*/", "", t[t.index("const ESTILO = `"):], flags=re.DOTALL)


def _regla(css: str, selector: str) -> str:
    m = re.search(r"(?m)^" + re.escape(selector) + r"\s*\{([^}]*)\}", css)
    assert m, selector
    return m.group(1)


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "teclado_propio_3_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert r.returncode == 0, r.stderr[-2000:]
    return json.loads(r.stdout.strip().splitlines()[-1])


# --- el alfabeto y las teclas -----------------------------------------------------------------------------------


def test_el_alfabeto_es_el_que_genera_el_panel(js):
    generador = (RAIZ / "frontend" / "src" / "admin" / "lib" / "generarClave.ts").read_text(encoding="utf-8")
    del_panel = re.search(r"ALFABETO_CLAVE = '([^']+)'", generador).group(1)
    assert js["alfabeto"] == del_panel == "ACDEFGHJKMNPQRTWXY347"


def test_las_teclas_cubren_el_alfabeto_una_sola_vez_en_seis_por_fila(js):
    teclas = [c for fila in js["filas"] for c in fila] + js["numeros"]
    assert sorted(teclas) == sorted(js["alfabeto"]) and len(teclas) == len(set(teclas)) == 21
    assert [len(f) for f in js["filas"]] == [6, 6, 6]
    # última fila: 3 números + borrar + pegar + ABC = 6
    assert len(js["numeros"]) + 3 == 6
    # ninguna letra confundible
    assert not set("01OIL5S2Z69B8UV") & set(teclas)


def test_cuando_basta_el_teclado_propio(js):
    f = js["fuera"]
    assert f["vacia"] is False and f["generada"] is False and f["generada_larga"] is False
    # claves puestas a mano en el panel: cualquier otra cosa abre el teclado del móvil
    for caso in ("minusculas", "guion", "espacio", "cero", "confundible_O", "acento", "emoji"):
        assert f[caso] is True, caso


def test_anadir_y_borrar(js):
    assert js["anadir"] == ["ACDE", "ACDEFGHJKM", "A", "AB7"]
    assert js["quitar"] == ["AC", "", "", "A"]


def test_la_eleccion_manda_salvo_que_la_clave_no_se_pueda_escribir(js):
    i = js["inicial"]
    assert i == {"sin_eleccion": "propio", "eleccion_movil": "movil", "eleccion_propio": "propio",
                 "fuera_gana_a_la_eleccion": "movil", "fuera_sin_eleccion": "movil"}


def test_el_almacenamiento_de_la_eleccion_nunca_lanza(js):
    a = js["almacen"]
    assert a == {"lee_propio": "propio", "lee_movil": "movil", "lee_basura": None, "lee_nada": None, "lee_lanza": None,
                 "lee_sin_almacen": None, "guarda": "movil", "guarda_no_lanza": True}


# --- la integración ---------------------------------------------------------------------------------------------


def test_con_el_teclado_propio_no_se_enfoca_el_campo_nativo():
    t = _leer("PuertaDeMision.tsx")
    assert "const propio = modo === 'propio' && !fuera" in t
    campo = t[t.index("<input\n              id=\"puerta-clave\""):t.index("/>", t.index("<input\n              id=\"puerta-clave\""))]
    for atributo in ("readOnly={propio}", "tabIndex={propio ? -1 : undefined}", "inputMode={propio ? 'none' : 'text'}",
                     "aria-hidden={propio ? true : undefined}"):
        assert atributo in campo, atributo
    assert "pointer-events: none" in _regla(_css(), ".puerta-campo-propio")
    # los tres sitios que enfocaban el campo no lo hacen con el teclado propio
    assert "if (!propio) campo.current?.focus()" in t and t.count("if (!propio) campo.current?.focus()") == 2
    pegar = t[t.index("async function pegar()"):t.index("if (sencillo) return")]
    assert pegar.index("if (propio) {") < pegar.index("campo.current?.focus()") and "t.pegarNoPropio" in pegar
    # el del móvil sí: se enfoca en el mismo toque, ya pintado
    cambiar = t[t.index("function cambiarTeclado("):t.index("// Lo pegado (portapapeles o botón)")]
    assert "flushSync(() => setModo(nuevo))" in cambiar and "if (nuevo === 'movil') campo.current?.focus()" in cambiar
    assert "guardarEleccionDeTeclado(nuevo)" in cambiar


def test_las_teclas_responden_al_dedo_y_al_lector_de_pantalla():
    c = _leer("TecladoDeClave.tsx")
    assert "onPointerDown={(evento) => {" in c and "evento.preventDefault()" in c  # al tocar, sin esperar al click ni robar foco
    assert "if (evento.detail === 0) accion.current()" in c  # teclado físico / lector de pantalla
    assert "aria-label={nombre}" in c and 'type="button"' in c
    assert "navigator.vibrate" in c and "catch {" in c  # vibración opcional, nunca lanza
    assert "onContextMenu={(evento) => evento.preventDefault()}" in c
    # Borrar mantenido borra todo (a los 600 ms) y se cancela al soltar, salir o cancelar, y al desmontar
    assert "onMantener" in c and "ESPERA_MANTENER_MS = 600" in c and "onPointerUp={parar}" in c and "onPointerCancel={parar}" in c and "onPointerLeave={parar}" in c
    assert "useEffect(() => parar, [])" in c
    css = _css()
    tecla = _regla(css, ".puerta-tecla")
    assert "touch-action: manipulation" in tecla and "user-select: none" in tecla
    assert int(re.search(r"min-height: (\d+)px", tecla).group(1)) >= 48
    assert "touch-action: manipulation" in _regla(css, ".puerta-teclas")


def test_cada_tecla_tiene_nombre_accesible_en_los_dos_idiomas():
    t = _leer("PuertaDeMision.tsx")
    es = t.split("  es: {", 1)[1].split("  gl: {", 1)[0]
    gl = t.split("  gl: {", 1)[1].split("type Estado", 1)[0]
    for clave in ("tecla:", "teclaBorrar:", "teclaPegar:", "teclaMovil:", "tecladoApp:", "fueraDelAlfabeto:", "pegarNoPropio:",
                  "anuncio:", "grupo:"):
        assert clave in es and clave in gl, clave
    c = _leer("TecladoDeClave.tsx")
    # 21 teclas con su nombre (letra X / número N), y las tres de acción con el suyo
    assert "nombre={textos.tecla(c)}" in c and "nombre={textos.borrar}" in c and "nombre={textos.pegar}" in c and "nombre={textos.movil}" in c
    # lo escrito se anuncia (lector de pantalla) y el grupo dice cuántos caracteres hay
    assert 'aria-live="polite"' in t and "t.anuncio(c," in t and "aria-label={t.grupo(letras.length)}" in t
    assert ".puerta-tecla:focus-visible {" in _css()


@pytest.mark.parametrize("ancho", [320, 360, 390, 430])
def test_seis_teclas_de_48_px_caben_en_cada_ancho(ancho):
    css = _css()
    teclas = _regla(css, ".puerta-teclas")
    assert "grid-template-columns: repeat(6, minmax(0, 1fr))" in teclas and "gap: 3px" in teclas and "margin: 4px -14px 0" in teclas
    # el teclado se sale 14 px del margen de 22 px de la pantalla: 8 px de borde a cada lado
    contenedor = ancho - 2 * 22 + 2 * 14
    tecla = (contenedor - 5 * 3) / 6
    assert tecla >= 48, (ancho, tecla)


def test_sin_scroll_a_320_x_568_y_en_los_alto_habituales():
    # suma de alturas del modo propio en una pantalla de 320 x 568 (la más baja admitida): título 22, casillas 1 fila
    # (≈ 60), ayuda 2 líneas (≈ 40), botón redondo 60, enlace de socorro 44, 4 filas de 50 + 3 huecos, márgenes
    # arriba y abajo. La etiqueta del botón y el logo se pliegan con poca altura (reglas @media).
    css = _css()
    assert "@media (max-height: 700px) {\n.puerta-propio .puerta-etiqueta { display: none; }" in css
    suma = 10 + 22 + 6 + 60 + 6 + 20 + 6 + 60 + 6 + 44 + 4 + (4 * 50 + 3 * 3) + 8 + 6
    assert suma <= 568, suma
    assert ".puerta-propio .puerta-arriba { display: none; }" in css and "@media (min-height: 800px)" in css


def test_se_ve_cada_10_casillas_sin_casilla_de_mas():
    t = _leer("PuertaDeMision.tsx")
    assert "disposicion(letras.length, acertada || letras.length === MIN_CASILLAS)" in t


def test_pulsacion_larga_sobre_las_casillas_pega():
    t = _leer("PuertaDeMision.tsx")
    assert 'className="puerta-pulsar"' in t and "window.setTimeout(() => void pegar(), 550)" in t
    assert "onPointerUp={() => window.clearTimeout(pulsacionLarga.current)}" in t
    assert "pointer-events" not in _regla(_css(), ".puerta-pulsar")  # recibe los toques


def test_lo_que_ya_funcionaba_sigue_ahi():
    t = _leer("PuertaDeMision.tsx")
    for resto in ("normalizarCodigo(clave)", "t.mal(pistaDeClaveIncorrecta(codigo)", "codigoDeEnlace(window.location.hash",
                  "guardarBorrador(", "setTardando(true), 3000", "await fetchPublicConfig()", "<FronteraLocal", "PantallaSencilla",
                  "data-puerta-socorro", "puerta-con-teclado"):
        assert resto in t, resto
    assert "15000" in (FUENTE / "api.ts").read_text(encoding="utf-8")  # el corte de 15 s de la clave
    # el contrato del servidor no cambia: un solo sitio manda la clave
    assert t.count("unlockMission(") == 1


def test_borrar_mantenido_borra_todo_y_lo_dice():
    t = _leer("PuertaDeMision.tsx")
    assert "onBorrarTodo={borrarTodo}" in t and "setAviso(t.borrada)" in t and "setAnuncio(t.borrada)" in t


def test_abrir_a_medias_avisa_sin_gastar_un_intento():
    t = _leer("PuertaDeMision.tsx")
    assert "propio && [...codigo].length < MIN_CLAVE && !avisadoCorto.current" in t
    assert "avisadoCorto.current = false" in t  # al cambiar la clave vuelve a avisar
    assert "puerta-redondo-vacio" in t and "letras.length < MIN_CLAVE" in t  # apagado hasta que está completa


def test_el_texto_de_ayuda_es_corto_en_los_dos_idiomas():
    t = _leer("PuertaDeMision.tsx")
    assert "pista: 'Escríbela o pégala.'" in t and "pista: 'Escríbea ou pégaa.'" in t


def test_se_pliegan_primero_el_logo_y_luego_la_ayuda_y_hay_horizontal():
    css = _css()
    assert ".puerta-propio .puerta-arriba { display: none; }" in css  # el logo, salvo con mucha altura (>= 800)
    assert "@media (max-height: 640px) and (orientation: portrait) {\n.puerta-propio .puerta-pista-fija { display: none; }" in css
    assert "@media (orientation: landscape) and (max-height: 560px) and (min-width: 700px)" in css
    assert "grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr)" in css
