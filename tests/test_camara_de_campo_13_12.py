# -*- coding: utf-8 -*-
"""13/12 · La cámara de campo con barra inferior (opción B).

Visor a pantalla completa con barra pizarra (miniatura de la última foto, obturador, cambio de cámara), previsualización
con la nota como campo bajo la imagen y Repetir / Usar foto, y pantallas pizarra de fallo (una frase y un botón).

Lógica pura en Node (tests/js/camara_de_campo.cjs); el cableado y el aspecto, por fuente. La prueba en navegador
(Chromium con cámara simulada, perfil iPhone 14) se hizo aparte y no se repite aquí.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"
COMP = SRC / "components"


def leer(ruta):
    return Path(ruta).read_text(encoding="utf-8")


def sin_comentarios(texto):
    texto = re.sub(r"/\*.*?\*/", "", texto, flags=re.DOTALL)
    return re.sub(r"(?m)^\s*//[^\n]*", "", texto)


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "camara_de_campo.cjs")],
                       capture_output=True, text=True, timeout=120, encoding="utf-8")
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


# ---------------------------------------------------------------- lógica pura

def test_cada_error_de_getusermedia_tiene_su_pantalla(js):
    f = js["fallos"]
    assert {f["NotAllowedError"], f["SecurityError"], f["PermissionDeniedError"]} == {"sinPermiso"}
    assert {f["NotReadableError"], f["TrackStartError"], f["AbortError"]} == {"ocupada"}
    assert {f["NotFoundError"], f["DevicesNotFoundError"]} == {"sinCamara"}
    assert {f["OverconstrainedError"], f["TypeError"], f["undefined"]} == {"noSeAbre"}


def test_las_instrucciones_del_permiso_se_adaptan_a_la_plataforma(js):
    p = js["plataformas"]
    assert p == {"iphone": "ios", "android": "android", "ipadComoMac": "ios", "mac": "otra", "vacio": "otra"}


def test_una_camara_que_se_corta_en_bucle_se_para(js):
    # tres cortes nada más abrir -> se rinde; una que aguantó 10 s empieza la cuenta de nuevo
    assert js["cortes"] == {"cuenta": [1, 2, 3, 1, 2], "maximo": 3}


def test_la_miniatura_de_la_ultima_foto(js):
    u = js["ultima"]
    assert u["vacia"] is None
    assert u["conMiniatura"] == "/api/m/x" and u["sinMiniatura"] == "/api/f/y"
    assert u["pendienteGrande"] is None, "una pendiente sin miniatura no carga su data: de varios MB en un cuadro de 56 px"
    assert u["laPrimera"] == "nueva"


# ---------------------------------------------------------------- el componente

@pytest.fixture(scope="module")
def cam():
    return leer(COMP / "FieldCameraCapture.tsx")


@pytest.fixture(scope="module")
def css():
    return leer(COMP / "FieldCameraCapture.css")


def test_la_barra_reune_miniatura_obturador_y_cambio_de_camara(cam):
    mandos = cam.split('className="saga-cam__mandos"', 1)[1].split("saga-cam__girar", 1)[0]
    assert "saga-cam__miniatura" in mandos and 'className="saga-cam__obturador"' in mandos
    assert "onVerUltima" in mandos and "T.ultimaFoto" in mandos
    assert "setFacingMode(" in cam and "T.cambiarCamara" in cam


def test_la_previa_lleva_la_nota_bajo_la_imagen_y_repetir_y_usar_foto(cam):
    previa = cam.split("{preview ? (\n              <>", 1)[1].split("</>", 1)[0]
    assert previa.index("saga-cam__nota") < previa.index("saga-cam__acciones")
    assert "T.repetir" in previa and "T.usarFoto" in previa and "onClick={repetir}" in previa
    assert "emoji" not in cam.lower()


def test_el_permiso_es_una_frase_y_un_unico_boton_con_instrucciones_por_plataforma(cam):
    pant = cam.split("function PantallaDeCamara", 1)[1].split("\nconst overlay", 1)[0]
    assert pant.count("<button") == 1, "un único botón por pantalla de fallo"
    permiso = cam.split("fallo === 'sinPermiso' ? (", 1)[1].split(") : fallo === 'noDisponible'", 1)[0]
    assert "T.permisoFrase" in permiso and "T.permitirCamara" in permiso
    assert "plataforma !== 'android'" in permiso and "T.ayudaIos" in permiso
    assert "plataforma !== 'ios'" in permiso and "T.ayudaAndroid" in permiso


def test_estados_de_fallo_cubiertos(cam):
    # sin cámara, ocupada, cortada, no disponible
    assert "T.sinCamara" in cam and "T.ocupada" in cam and "T.cortada" in cam and "T.noDisponible" in cam
    # cortada a mitad: se reabre sola y, a los 3 cortes seguidos, se para
    assert "CORTES_SEGUIDOS_MAXIMOS" in cam and "cortesTrasCorte(cortesRef.current" in cam
    # la ventana vuelve a primer plano (p. ej. tras Ajustes) -> `encendida` vuelve a cambiar y reabre
    assert "const encendida = open && !preview && visible && !nativa" in cam


def test_doble_toque_un_solo_disparo_y_un_solo_envio(cam):
    assert "if (capturandoRef.current || busy) return" in cam
    assert "if (enviandoRef.current) return\n    enviandoRef.current = true" in cam
    assert "disabled={busy || !listo || capturando}" in cam


def test_red_caida_al_enviar_la_foto_se_queda(cam):
    envio = cam.split("async function submitPhoto() {", 1)[1].split("function repetir()", 1)[0]
    assert "catch {" in envio and "setAviso(T.envioFallido)" in envio
    assert envio.index("setAviso(T.envioFallido)") < envio.index("setPreview('')"), "la vista previa sólo se borra si salió bien"


def test_memoria_baja_reintenta_a_media_resolucion_y_suelta_el_canvas(cam):
    cod = cam.split("function codificarFoto(", 1)[1].split("/** La foto que hizo la cámara nativa", 1)[0]
    assert "Math.round(ancho / 2)" in cod and "canvas.width = 0" in cod and "catch {\n        return ''" in cod


def test_foto_sin_enviar_se_guarda_y_se_recupera(cam):
    assert "guardarFotoBorrador(usuario, preview, note)" in cam and "leerBorrador(usuario)" in cam
    assert "borrarBorrador(usuario)" in cam
    assert "document.hidden && foto && quien" in cam, "la nota también se guarda al irse la app"
    b = leer(SRC / "offline" / "borradorDeFoto.ts")
    assert "CADUCIDAD_BORRADOR_MS = 24 * 60 * 60 * 1000" in b and "abrirBaseConLimite" in b
    app = leer(SRC / "PlayerApp.tsx")
    assert "usuario={payload.user}" in app and "onVerUltima=" in app


def test_la_nota_sigue_en_su_hoja_de_arriba_y_el_teclado_no_toca_la_barra(cam, css):
    assert "onClick={abrirNota}" in cam and "data-saga-nota-hoja" in cam
    assert "justifyContent: 'flex-start'" in cam.split("const notaVelo", 1)[1].split("}", 1)[0]
    # La barra no tiene ningún campo de escritura: nada que desplace la página en iOS.
    barra = cam.split('<div className="saga-cam__barra">', 1)[1].split("saga-cam__sr", 1)[0]
    assert "<textarea" not in barra and "<input" not in barra


def test_accesibilidad(cam, css):
    assert 'role="dialog"' in cam and 'aria-modal="true"' in cam
    assert "aria-label={T.disparar}" in cam and "aria-label={T.cerrar}" in cam and "aria-label={T.linterna}" in cam
    assert 'aria-live="polite"' in cam and "aria-pressed={torchOn}" in cam
    assert "event.key === 'Escape'" in cam and "event.key !== 'Tab'" in cam
    assert "focoPrevioRef" in cam and "destino.focus({ preventScroll: true })" in cam
    # zonas táctiles >= 44 px
    for clase, minimo in (("saga-cam__redondo", 48), ("saga-cam__obturador", 76), ("saga-cam__miniatura", 56),
                          ("saga-cam__girar", 56), ("saga-cam__accion", 52), ("saga-cam__boton", 52), ("saga-cam__nota", 52)):
        bloque = re.search(r"\n\." + clase + r"\s*(?:,[^{]*)?\{([^}]*)\}", css)
        assert bloque, clase
        medidas = [int(n) for n in re.findall(r"(?:min-)?(?:height|width):\s*(\d+)px", bloque.group(1))]
        assert medidas and max(medidas) >= 44 and max(medidas) >= minimo - 8, clase
    assert "prefers-reduced-motion" in css and ":focus-visible" in css


def test_orientacion_y_zonas_seguras(cam, css):
    # con el teclado abierto el móvil en vertical mide 390 x 330: sin `min-width` la barra saltaría al escribir la nota
    assert "@media (orientation: landscape) and (max-height: 520px) and (min-width: 560px)" in css
    assert "env(safe-area-inset-bottom)" in cam and "env(safe-area-inset-top)" in cam
    assert "var(--saga-cam-abajo)" in css and "var(--saga-cam-arriba)" in css


def test_piel_pizarra_solo_con_tokens_y_sin_adornos(cam, css):
    # nada de colores escritos a mano (ni en el CSS ni en el TSX), nada de desenfoque, emojis, bordes de color ni barras de acento
    for nombre, texto in (("css", sin_comentarios(css)), ("tsx", sin_comentarios(cam))):
        assert not re.search(r"#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d|hsla?\(\s*\d", texto), nombre
        assert "backdrop-filter" not in texto and not re.search(r"blur\(\d", texto), nombre
        assert not re.search(r"[\U0001F300-\U0001FAFF☀-➿]", texto), f"emoji en {nombre}"
        assert "border-left" not in texto and "borderLeft" not in texto, f"barra de acento en {nombre}"
    assert "var(--theme-card)" in css and "var(--theme-text)" in css and "var(--theme-card-inset)" in css


def test_textos_en_castellano_y_gallego_sin_emojis():
    t = leer(COMP / "textosDePantallas.ts")
    for clave in ("permisoFrase", "permitirCamara", "ayudaIos", "ayudaAndroid", "sinCamara", "cortada",
                  "envioFallido", "fotoHecha", "fotoRecuperada", "ultimaFoto", "usarFoto"):
        assert t.count(f"      {clave}:") == 2, f"{clave}: castellano y gallego"
    assert "guardarEnMapa" not in t and "🔄" not in t and "✔" not in t
