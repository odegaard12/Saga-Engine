# -*- coding: utf-8 -*-
"""Lo que salió al probar la v5.43.1 en un móvil de verdad (30/09/2026, tarde).

1. Al enfocar «introduce código» de Herramientas la página se AMPLIABA (iOS Safari
   amplía los campos de menos de 16 px) y no debía poder ampliarse nunca.
2. Los compañeros, como marcadores del DOM con un desplazamiento en píxeles que se
   recalculaba al mover, «se iban a otras zonas de Galicia» al hacer zoom. Ahora son
   símbolos de una capa del mapa, como los nodos: siempre en su posición real.
3. La calidad de las fotos de campo: 1080p reducido a 1600 px y una miniatura de 360 px.

Lo ejecutable se ejecuta (tests/js/logica_jugador.cjs); lo que sólo existe dentro de
React/MapLibre se comprueba por el código, como el resto de pruebas del repo.
"""
import base64
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-zoomcam-"))

import pytest  # noqa: E402
from fuente_del_mapa import fuente_del_mapa  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
FRONT = RAIZ / "frontend" / "src"
COMP = FRONT / "player" / "components"


def leer(ruta: Path) -> str:
    return ruta.read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    res = subprocess.run(
        [node, str(RAIZ / "tests" / "js" / "logica_jugador.cjs")],
        capture_output=True, text=True, encoding="utf-8", timeout=180, cwd=str(RAIZ),
    )
    assert res.returncode == 0, res.stderr[-3000:]
    return json.loads(res.stdout)


# ---------------------------------------------------------------- 1. sin zoom de página

def test_el_viewport_del_jugador_no_permite_ampliar():
    html = leer(RAIZ / "frontend" / "index.html")
    assert "maximum-scale=1" in html and "user-scalable=no" in html


def test_el_viewport_es_sin_zoom_en_el_juego_y_normal_en_el_panel(js):
    sin, con = js["calidadDeFoto"]["viewport"]
    assert "maximum-scale=1" in sin and "user-scalable=no" in sin
    assert "user-scalable" not in con and "maximum-scale" not in con
    app = leer(FRONT / "App.tsx")
    assert "fijarViewport(!isAdmin)" in app and "bloquearGestosDeZoom()" in app
    util = leer(FRONT / "player" / "utils" / "sinZoomDePagina.ts")
    for gesto in ("gesturestart", "gesturechange", "gestureend"):
        assert gesto in util
    assert "preventDefault" in util and "passive: false" in util


def test_todo_campo_de_texto_del_jugador_va_a_16_px_o_mas():
    css = leer(FRONT / "styles" / "mobile-shell.css")
    bloque = css[css.index("html.saga-sin-zoom input"):]
    bloque = bloque[: bloque.index("}")]
    assert "textarea" in bloque and "select" in bloque and "font-size: 16px !important" in bloque
    # Y los campos con estilo propio, ya a 16 en origen.
    for fichero, nombre in (
        ("FieldCameraCapture.tsx", "noteInput"),
        ("PlayerHud.tsx", "fallbackToolInput"),
    ):
        src = leer(COMP / fichero)
        objeto = src[src.index(f"const {nombre}: CSSProperties"):]
        objeto = objeto[: objeto.index("\n}")]
        tam = int(re.search(r"fontSize:\s*(\d+)", objeto).group(1))
        assert tam >= 16, f"{nombre} a {tam}px: iOS amplía la página al enfocarlo"
    # 10/12: el código de respaldo (escáner y hojas) es un campo común con su estilo en saga-lenguaje.css.
    lenguaje = leer(FRONT / "saga-lenguaje.css")
    campo = lenguaje[lenguaje.index(".saga-respaldo-campo {"):]
    campo = campo[: campo.index("}")]
    assert int(re.search(r"font-size:\s*(\d+)px", campo).group(1)) >= 16


def test_el_pellizco_de_pagina_esta_apagado_y_el_del_mapa_no():
    css = leer(FRONT / "styles" / "mobile-shell.css")
    assert re.search(r"html\.saga-sin-zoom,\s*html\.saga-sin-zoom body\s*\{[^}]*touch-action:\s*pan-x pan-y", css)
    gl = fuente_del_mapa()
    assert "maxZoom: 19.5" in gl  # el mapa conserva su zoom propio (MapLibre, eventos táctiles)


# ---------------------------------------------------------------- 2. compañeros en el mapa

def test_los_companeros_van_en_su_posicion_real_y_los_que_coinciden_en_corro_en_el_suelo(js):
    m = js["mapaSolape"]
    assert m["n19"] == 4 and m["sinPropio"] is True
    # Los que coinciden ENTRE ELLOS (a, b y c, a <= 2 m): racimo de tres, cada uno a ~medio retrato de su sitio
    # (11/11: se mide en pantalla; antes, un corro fijo de 2,2 m que a ese zoom no separaba los retratos).
    assert 0.3 < m["corroEncima"] < 0.8 and 0.3 < m["corroOtroEncima"] < 0.8 and 0.3 < m["corroCasi"] < 0.8
    assert m["distintosEnCorro"] == 3
    # Lejos: sin tocar. Y la coordenada del elemento es siempre la real (el corro va aparte).
    assert m["corroLejos"] == 0
    assert m["coordenadasIntactas"] is True


def test_un_companero_quieto_no_se_mueve_cuando_tu_andas(js):
    """5.52, «al ampliar mucho, los otros van asociados a mí»: andar 50 m no mueve a nadie."""
    m = js["mapaSolape"]
    assert m["quietoMientrasAndas"] == [0, 0, 0, 0, 0, 0]


def test_el_par_es_fijo_y_simetrico(js):
    # 11/11: la histéresis del corro en metros (3 / 4,5 m) y su radio por zoom se fueron con la rama sin retratos; el
    # baile del GPS lo paran las anclas (test_mismo_sitio_8_11.py).
    m = js["mapaSolape"]
    assert m["parIgualEnCualquierOrden"] is True and m["parSimetrico"] is True
    assert m["loLejanoNoTocaElCorro"] == 0


def test_dos_juntos_son_dos_retratos_lado_a_lado_a_cualquier_zoom(js):
    m = js["mapaSolape"]
    # 11/11: el icono de grupo es sólo para más de 10. Dos que se taparían a zoom 14 se ven los dos, sin pisarse.
    # 16/11: por debajo de z15 nadie se aparta (a z8 un retrato son 10 km): los dos se tapan -> un icono con el 2, en el centroide.
    assert m["grupoZoom14"] == [["grupo", 2]]
    assert m["separadosZoom14"] == 0
    # A zoom 18 dos en el mismo punto son dos símbolos sobre su sitio real, cada uno a medio retrato.
    assert [x[0] for x in m["porSeparadoZoom18"]] == ["jugador", "jugador"]
    assert all(0.45 <= x[1] <= 0.55 for x in m["porSeparadoZoom18"])
    assert all((x[2], x[3]) == (42.5, -3.6) for x in m["porSeparadoZoom18"])


def test_presencia_y_metros_por_pixel(js):
    m = js["mapaSolape"]
    assert m["ordenPresencia"] == [0, 1, 2]
    assert m["metrosPorPixelZ19"] == pytest.approx(0.1493, abs=0.001)


def test_la_distancia_se_lee_en_palabras_cortas(js):
    assert js["mapaSolape"]["metros"] == ["3 m", "50 m", "1,2 km"]


def test_los_companeros_son_una_capa_del_mapa_y_no_marcadores_del_dom():
    gl = fuente_del_mapa()
    capa = gl[gl.index("id: CAPA_OTROS,"):]
    capa = capa[: capa.index("paint: {")]
    # Igual que los nodos y tú: altura sobre el suelo, billboard, mismo tamaño compuesto.
    # 5.49: los jugadores a 1 m (no 3): su aro ya no flota sobre el suelo.
    assert "'symbol-height-offset': ALTURA_JUGADORES_M" in capa
    assert "'symbol-height-anchor': 'ground'" in capa
    assert "'icon-image': ['get', 'icono']" in capa
    assert "'icon-size': TAMANO_JUGADOR" in capa
    assert "'icon-pitch-alignment': 'viewport'" in capa
    # 5.52: sin desplazamiento de pantalla (el corro va en el suelo), sólo el de los pies.
    assert "['literal', [0, DESPLAZAMIENTO_PIES_PX]]]," in capa
    assert "OFFSET_DE_HUECO" not in gl and "unproject([px, py])" not in leer(FRONT / "player" / "avatares3d" / "mixamo" / "capaAvatares.ts")
    assert "'symbol-sort-key': ['get', 'orden']" in capa
    # Se pinta ANTES que tu capa: tú quedas encima.
    assert gl.index("id: CAPA_OTROS,") < gl.index("id: CAPA_JUGADOR,")
    # Sin el camino de marcadores del DOM.
    for muerto in ("marcadoresJugadoresRef", "apartarDeMi", "crearElementoJugador", "crearElementoGrupo",
                   "repartirEnCorro", "new maplibregl.Marker({ element: elemento"):
        assert muerto not in gl, muerto
    src = leer(COMP / "jugadoresEnMapa.ts")
    for muerto in ("apartarDeMi", "setOffset", "crearElementoJugador"):
        assert muerto not in src, muerto


def test_los_datos_de_los_companeros_van_por_pintar_fuente_sin_bucles():
    gl = fuente_del_mapa()
    efecto = gl[gl.index("El resto del grupo: el plan de `planDeJugadores`"):]
    efecto = efecto[: efecto.index("La celebración al completar un nodo")]
    # El efecto sólo prepara las bases y pide un dibujo; el volcado va por dibujarMovil -> pintarFuente.
    assert "dibujarMovil()" in efecto and "arrancarBucle()" in efecto
    assert "setData(" not in efecto and "setPaintProperty" not in efecto and "queryRenderedFeatures" not in efecto
    # La opacidad por presencia es un dato del punto, no un setPaintProperty.
    assert "opacidad" in efecto
    movil = gl[gl.index("const dibujarMovil = useCallback"):]
    movil = movil[: movil.index("El bucle del deslizamiento")]
    assert "pintarFuente(FUENTE_OTROS" in movil
    assert "setData(" not in movil and "setPaintProperty" not in movil and "queryRenderedFeatures" not in movil
    assert "[FUENTE_OTROS]: { type: 'geojson', data: COLECCION_VACIA, promoteId: 'fid', buffer: MARGEN_DE_PUNTOS_PX, maxzoom: ZOOM_MAXIMO_GEOJSON }" in gl


def test_tocar_un_companero_abre_su_ficha_y_un_grupo_la_tarjeta_oscura():
    gl = fuente_del_mapa()
    # `abrirPopupDe` (la usan el toque por capa y el toque por proyección al avatar 3D). 5.49: un jugador suelto abre
    # su ficha (hoja inferior); un grupo, la tarjeta en su posición real, y cada nombre abre la ficha.
    click = gl[gl.index("const abrirPopupDe"):]
    click = click[: click.index("mapa.on('mouseenter', CAPA_OTROS")]
    assert "abrirPopupDe(el)" in click[click.index("mapa.on('click', CAPA_OTROS"):]
    assert "if (el.tipo === 'jugador') {" in click and "setFichaDe(el.clave)" in click
    assert "ventana.on('open'" in click and "closeButton: false" in click
    assert "ventana.setLngLat([el.lon, el.lat])" in click
    assert "contenidoPopupGrupo(" in click and "setFichaDe(claveDeJugador(j))" in click
    # El toque no se cuela al mapa (modo prueba / nodo).
    assert "fotoTocadaRef.current = true" in click


def test_las_imagenes_de_companeros_se_dibujan_al_pedirlas_y_el_grupo_lleva_numero():
    gl = fuente_del_mapa()
    # Cada compañero es el retrato redondo de su personaje (`pj-<Ch>-<color>`); desde la 5.47, en la vista 2D, su
    # foto de perfil (`pf-…`, sólo del endpoint de retratos). El grupo lleva su número.
    assert "leerIdDeRetrato(evento.id)" in gl and "dibujarRetratoDeMapa(" in gl
    assert "otros-grupo-" in gl and "urlDeFotoValida(getPlayerAvatarUrl(j))" in gl
    assert gl.count("getPlayerAvatarUrl(") == 4, "la foto de perfil se lee en cuatro sitios y no en más (tú, los demás, su precarga y la de quien va en un grupo)"
    assert "!tresDRef.current" in gl, "nunca en la vista 3D"
    assert "function dibujarGrupo(" in gl and "fillText(String(Math.min(cuantos, 99))" in gl


# ---------------------------------------------------------------- 3. cámara

def test_la_original_se_guarda_a_resolucion_completa_y_calidad_092(js):
    # 7/12: la original ya no se reescala a 2048 px / 0,85: 12 Mpx enteros (4032 x 3024) al 0,92, con tope de 15,5 Mpx.
    f = js["calidadDeFoto"]
    assert f["lado"] == 4608 and f["calidad"] == 0.92 and f["maxPixeles"] == 15_500_000
    assert f["dim4032"] == {"ancho": 4032, "alto": 3024}
    assert f["dimVertical"] == {"ancho": 3024, "alto": 4032}
    # Un sensor de 48 Mpx baja a ~15,5 Mpx (tope del servidor y del canvas de iOS), con la misma forma.
    d = f["dim48"]
    assert d["ancho"] * d["alto"] <= 15_500_000 and abs(d["ancho"] / d["alto"] - 8000 / 6000) < 0.01
    # Nunca se amplía una foto pequeña.
    assert f["dimPequena"] == {"ancho": 800, "alto": 600}
    assert f["normal"] == {"ancho": 4032, "alto": 3024, "calidad": 0.92}
    assert f["bytes"] == 3


def test_si_la_foto_se_pasa_del_tope_baja_calidad_y_luego_tamano(js):
    e = js["calidadDeFoto"]["enorme"]
    assert e["bytes"] <= 2_000_000
    assert e["calidad"] < 0.92 and e["ancho"] < 4032


def test_se_pide_la_camara_trasera_a_4k(js):
    c = js["calidadDeFoto"]["camara"]["video"]
    assert c["facingMode"] == {"ideal": "environment"}
    assert c["width"]["ideal"] >= 3840 and c["height"]["ideal"] >= 2160


def test_la_captura_usa_image_capture_y_recodifica_sin_exif():
    src = leer(COMP / "FieldCameraCapture.tsx")
    assert "ImageCapture" in src and "takePhoto()" in src
    # Con reserva: si no hay ImageCapture o falla, el fotograma del vídeo.
    assert "tomarFotoCompleta()" in src and "codificarFoto(video, video.videoWidth, video.videoHeight)" in src
    # Reencode en canvas (quita el EXIF): siempre pasa por toDataURL, nunca se sube el blob tal cual.
    assert "toDataURL('image/jpeg', calidad)" in src
    assert "imageSmoothingQuality = 'high'" in src
    assert "maxSide = 1600" not in src and "maxSide = 2048" not in src and "LADO_FOTO_PX = 2048" not in src


def test_el_tope_del_cliente_cabe_en_el_del_servidor():
    from backend.app.routers import field_proofs as fotos

    texto = leer(FRONT / "player" / "utils" / "calidadDeFoto.ts")
    tope = int(re.search(r"TOPE_FOTO_BYTES = ([\d_]+)", texto).group(1).replace("_", ""))
    assert tope == 9_000_000 and tope < fotos.FIELD_PROOF_MAX_IMAGE_BYTES == 12_000_000
    assert fotos.MAX_PIXELES_DE_FOTO == 16_000_000
    # El tope de píxeles del cliente cabe en el del servidor (y en el canvas de iOS, 16,7 Mpx).
    maxpx = int(re.search(r"MAX_PIXELES_FOTO = ([\d_]+)", texto).group(1).replace("_", ""))
    assert 4032 * 3024 <= maxpx < fotos.MAX_PIXELES_DE_FOTO


def _gradiente(lado_x, lado_y):
    from PIL import Image

    img = Image.linear_gradient("L").resize((lado_x, lado_y)).convert("RGB")
    salida = io.BytesIO()
    img.save(salida, "JPEG", quality=85)
    return salida.getvalue()


@pytest.fixture
def cliente(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient

    import main
    from ruta_de_proba import preparar_mision

    preparar_mision(monkeypatch, tmp_path)
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    cli = TestClient(main.app)
    assert cli.get("/api/game/PLAYER%201").status_code == 200
    return cli


def _subir(cliente, datos):
    uri = "data:image/jpeg;base64," + base64.b64encode(datos).decode("ascii")
    r = cliente.post("/api/field-proofs", json={
        "user": "PLAYER 1", "lat": 40.5, "lon": -3.5, "stage_id": "101", "image_data_url": uri})
    assert r.status_code == 200, r.text
    return r.json()["proof"]


def test_una_foto_de_2048_px_se_acepta_y_su_miniatura_es_de_200(cliente, tmp_path):
    from PIL import Image

    from backend.app.routers import field_proofs as fotos

    datos = _gradiente(2048, 1536)
    assert len(datos) < fotos.FIELD_PROOF_MAX_IMAGE_BYTES
    proof = _subir(cliente, datos)
    assert fotos.LADO_MINIATURA_PX == 200
    miniaturas = list((tmp_path / "proofs" / "thumbs").glob("*.jpg"))
    assert len(miniaturas) == 1
    with Image.open(miniaturas[0]) as m:
        assert max(m.size) == 200
    # Y la original se guarda tal cual (2048), no se reduce en el servidor.
    originales = [p for p in (tmp_path / "proofs").rglob("proof_*.jpg") if "thumbs" not in p.parts]
    with Image.open(originales[0]) as o:
        assert o.size == (2048, 1536)
    assert proof["thumbnail_url"].endswith("/thumb")


def test_una_miniatura_antigua_de_720_se_reduce_a_200_al_pedirla(cliente, tmp_path):
    from PIL import Image

    proof = _subir(cliente, _gradiente(2048, 1536))
    miniatura = next((tmp_path / "proofs" / "thumbs").glob("*.jpg"))
    Image.new("RGB", (720, 540), (90, 90, 90)).save(miniatura, "JPEG", quality=86)  # la de antes del 15/11
    with Image.open(miniatura) as m:
        assert max(m.size) == 720

    r = cliente.get(proof["thumbnail_url"])
    assert r.status_code == 200
    with Image.open(io.BytesIO(r.content)) as servida:
        assert max(servida.size) == 200
    # Ya rehecha: la segunda petición no vuelve a tocarla.
    fecha = miniatura.stat().st_mtime_ns
    assert cliente.get(proof["thumbnail_url"]).status_code == 200
    assert miniatura.stat().st_mtime_ns == fecha


def test_la_miniatura_de_una_foto_pequena_no_se_amplia(cliente, tmp_path):
    from PIL import Image

    _subir(cliente, _gradiente(160, 120))
    miniatura = next((tmp_path / "proofs" / "thumbs").glob("*.jpg"))
    with Image.open(miniatura) as m:
        assert m.size == (160, 120)


def test_a_zoom_bajo_se_juntan_por_pantalla_y_no_por_metros_fijos(js):
    m = js["mapaSolape"]
    # Dos compañeros a ~700 m: a zoom 11 sus retratos se taparían (un retrato son ~2,6 km), así que se apartan lado a
    # lado; a zoom 14 (200 px) ya no se tocan y cada uno va en su sitio.
    # 16/11: a z11 se agrupan (icono con el 2, sin mover a nadie) en vez de apartarse en píxeles (= kilómetros).
    assert m["a700mZ11"] == [["grupo", 2, False]]
    assert m["a700mZ14"] == [["jugador", 1, False], ["jugador", 1, False]]
    # A 50 m y zoom 16 (0,9 m/px: 55 px) siguen sueltos y se abren un poco para no pisarse; nunca se agrupan.
    assert [x[:2] for x in m["a50mZ16"]] == [["jugador", 1], ["jugador", 1]]
