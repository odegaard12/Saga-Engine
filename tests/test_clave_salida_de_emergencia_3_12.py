# -*- coding: utf-8 -*-
"""3/12: la pantalla de la clave NO puede dejar a nadie sin entrar (si falla, nadie juega).

Salida de emergencia: el enlace «¿No te funciona? Escribe la clave aquí» (siempre visible, con relieve tras 2 fallos o
20 s), el campo sencillo (un `<input>` normal, sin casillas ni transparencias ni API del diseño), la frontera de errores
que lo pone si falla el pintado, y la degradación sola si falta una API. Aquí se comprueba en el código; el recorrido
contra el servidor real está en el informe de la revisión.
"""
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
FUENTE = RAIZ / "frontend" / "src" / "shared"


def _puerta() -> str:
    return (FUENTE / "PuertaDeMision.tsx").read_text(encoding="utf-8")


def _cuerpo(t: str, inicio: str, fin: str) -> str:
    i = t.index(inicio)
    return t[i:t.index(fin, i)]


def test_el_campo_sencillo_es_un_input_normal_sin_trucos():
    sencilla = _cuerpo(_puerta(), "function PantallaSencilla(", "function PantallaDeClave(")
    assert 'type="text"' in sencilla and "<input" in sencilla and "t.boton" in sencilla
    # nada del diseño: ni portapapeles, ni visualViewport, ni casillas, ni el campo transparente
    for prohibido in ("leerCodigoDelPortapapeles", "useTeclado", "visualViewport", "Casillas", "puerta-campo", "puerta-fichas",
                      "ResizeObserver", "animate("):
        assert prohibido not in sencilla, prohibido
    # los mismos atributos de teclado que el campo de las casillas
    for atributo in ('autoComplete="off"', 'autoCapitalize="characters"', 'autoCorrect="off"', "spellCheck={false}",
                     'inputMode="text"', 'enterKeyHint="go"', "maxLength={MAX_CLAVE}"):
        assert atributo in sencilla, atributo
    # y es visible y grande: fondo claro, texto oscuro, 60 px de alto, sin opacidad
    css = _puerta()[_puerta().index("const ESTILO = `"):]
    campo = re.search(r"(?m)^\.puerta-simple-campo\s*\{([^}]*)\}", css).group(1)
    assert "opacity" not in campo and "color: transparent" not in campo
    assert int(re.search(r"min-height: (\d+)px", campo).group(1)) >= 48


def test_el_enlace_de_socorro_se_ve_siempre_y_cobra_relieve():
    t = _puerta()
    assert "data-puerta-socorro" in t and "setSencillo(true)" in t
    # sólo se oculta cuando ya se ha entrado
    assert "{!acertada ? (\n            <button\n              type=\"button\"\n              className={`puerta-socorro" in t.replace("\r\n", "\n")
    assert "const urgente = fallos >= 2 || veinteSegundos" in t
    assert "window.setTimeout(() => setVeinteSegundos(true), 20000)" in t
    assert "setFallos((n) => n + 1)" in t
    css = t[t.index("const ESTILO = `"):]
    chico = re.search(r"(?m)^\.puerta-socorro\s*\{([^}]*)\}", css).group(1)
    assert int(re.search(r"min-height: (\d+)px", chico).group(1)) >= 48  # tamaño táctil
    assert ".puerta-socorro-grande {" in css
    # el texto pedido por el organizador
    assert "socorro: '¿No te funciona? Escribe la clave aquí'" in t


def test_la_frontera_cambia_la_pantalla_rota_por_el_campo_sencillo():
    t = _puerta().replace("\r\n", "\n")
    assert "<FronteraLocal\n          zona=\"clave de misión\"\n          respaldo={() => <PantallaSencilla inicial={claveInicial()}" in t
    assert "<PantallaDeClave alAbrir={() => window.location.reload()} />\n        </FronteraLocal>" in t
    # el respaldo no depende de nada de la pantalla con casillas: sólo de la normalización y del envío
    assert t.count("<PantallaSencilla") == 2  # la frontera y el enlace «¿No te funciona?»
    # claveInicial no lanza nunca (almacenamiento o enlace raros)
    assert "function claveInicial(): string {\n  try {" in t


def test_si_falla_una_api_del_diseno_la_pantalla_sigue():
    t = _puerta()
    teclado = (FUENTE / "useTeclado.ts").read_text(encoding="utf-8")
    assert "window.visualViewport" in teclado and "catch {" in teclado and "huecoConTeclado(visual" in teclado
    # portapapeles: el botón «Pegar» ya avisa y enfoca el campo; lo guarda leerCodigoDelPortapapeles con try/catch
    peg = (FUENTE / "pegarCodigo.ts").read_text(encoding="utf-8")
    assert "catch {" in peg[peg.index("export async function leerCodigoDelPortapapeles"):]
    # almacenamiento: leer y escribir el borrador no lanzan
    assert t.count("catch {") >= 4
    bor = _cuerpo(t, "function leerBorrador()", "function guardarBorrador")
    assert "try {" in bor and "catch {" in bor
    # animaciones web / matchMedia
    assert "try {\n      if (!window.matchMedia" in t.replace("\r\n", "\n")


def test_el_servidor_que_acepta_no_basta_si_la_cookie_no_se_guarda():
    t = _puerta()
    uno = _cuerpo(t, "async function abrirConClave(", "/** La clave con la que arranca")
    # tras unlock ok se pide /api/config: un 401 es «tu navegador no guarda la clave», no «sin cobertura»
    assert "await fetchPublicConfig()" in uno and "/HTTP 401/.test(fallo.message)" in uno and "t.cookies" in uno
    # y un 401/403 del servidor no se disfraza de falta de cobertura
    assert "f?.motivo === 'rechazada' || f?.motivo === 'clave-de-mision'" in uno and "t.rechazada" in uno
    assert uno.count("unlockMission(") == 1 and t.count("unlockMission(") == 1  # un solo sitio manda la clave


def test_los_dos_idiomas_tienen_los_textos_de_emergencia():
    t = _puerta()
    es = t.split("  es: {", 1)[1].split("  gl: {", 1)[0]
    gl = t.split("  gl: {", 1)[1].split("type Estado", 1)[0]
    for clave in ("socorro:", "sencillaTitulo:", "volver:", "cookies:", "rechazada:"):
        assert clave in es and clave in gl, clave


def test_la_app_no_cae_si_visualviewport_falta_o_lanza():
    # App.tsx instala el vigilante del teclado al arrancar, fuera de la puerta: si fallaba, caía TODA la app
    t = (RAIZ / "frontend" / "src" / "player" / "utils" / "vistaTrasTeclado.ts").read_text(encoding="utf-8").replace(chr(13) + chr(10), chr(10))
    i = t.index("export function instalarVistaTrasTeclado")
    inicio = t[i:i + 700]
    assert "try {" in inicio and "vv = window.visualViewport ?? null" in inicio and "} catch {" in inicio and "vv = null" in inicio
