# -*- coding: utf-8 -*-
"""2/12 (el organizador: «revisar también animaciones, transiciones, giros y clasificaciones»): fluidez del jugador en el móvil.

Guardas para que no vuelvan las animaciones caras (`@keyframes` que animan box-shadow, filtros, tamaños o márgenes; bucles infinitos
con propiedades que repintan; `transition: all`) y para que se queden las correcciones medidas con CPU ×4 a 390×844:
- las hojas tapan el mapa hasta que acaban de irse (si no, el primer dibujo del mapa congela su animación de salida);
- `pintarRadiosDeEntrada` no vuelca los mismos datos otra vez (cada `setData` repinta el mapa entero con relieve);
- las 36 casillas de la Matriz ya no llevan desenfoque de fondo cada una.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
SRC = RAIZ / "frontend" / "src"
JUGADOR = [SRC / "player", SRC / "shared", SRC / "login", SRC / "mobile-themes.css", SRC / "styles"]
NODE = shutil.which("node")

CARAS = re.compile(
    r"(?<![\w-])(box-shadow|filter|backdrop-filter|width|height|top|left|right|bottom|margin(?:-[a-z]+)?|padding(?:-[a-z]+)?|"
    r"border(?:-[a-z]+)*|background-color|background|color|stroke-dashoffset|max-height|clip-path|text-shadow|inset)\s*:"
)

# Lo que ya había el 2/12 (una pasada, sobre elementos pequeños; ver el informe). La lista sólo puede encogerse: una animación
# cara NUEVA hace fallar la prueba y obliga a elegir entre `transform`/`opacity` o apuntarla aquí con su razón.
KEYFRAMES_CAROS_CONOCIDOS = {
    "saga-ficha-velo": "fundido del velo de la ficha (color de fondo, una vez, 280 ms)",
    "saga-ficha-velo-fuera": "ídem, al irse",
    "saga-ficha-latido": "aro de «conectado» en la ficha, 3 vueltas",
    "sagaMesaBrilla": "brillo del botón de la Mesa (mochila, con el mapa tapado)",
    "sagaCargaPliega": "la pantalla de carga se pliega (una vez)",
    "eco-aro": "Eco rítmico (no está en la ruta): trazo del aro",
}
# Infinitos con propiedades caras que ya existían (todos dentro de pantallas que tapan el mapa; ninguno en la ruta de 5 juegos).
INFINITOS_CAROS_CONOCIDOS = {"sagaMesaBrilla"}
TRANSICIONES_ALL_CONOCIDAS = 1  # InventoryPanel: `all 0.2s` en las fichas de la mochila (el mapa está tapado)


def ficheros():
    for base in JUGADOR:
        if base.is_file():
            yield base
        else:
            yield from (p for p in base.rglob("*") if p.suffix in (".css", ".ts", ".tsx"))


def bloque(t, i):
    d = 0
    for j in range(i, len(t)):
        if t[j] == "{":
            d += 1
        elif t[j] == "}":
            d -= 1
            if d == 0:
                return t[i : j + 1]
    return t[i:]


@pytest.fixture(scope="module")
def analisis():
    kf, infinitas, todo = {}, set(), 0
    for p in ficheros():
        t = p.read_text(encoding="utf-8", errors="ignore")
        for m in re.finditer(r"@keyframes\s+([\w-]+)\s*\{", t):
            propiedades = sorted({x.group(1) for x in CARAS.finditer(bloque(t, m.end() - 1))})
            if propiedades:
                kf.setdefault(m.group(1), set()).update(propiedades)
        for m in re.finditer(r"animation\s*:\s*['\"`]?\s*([\w-]+)[^;}\n]*\binfinite\b", t):
            infinitas.add(m.group(1))
        todo += len(re.findall(r"transition\s*:\s*['\"`]?\s*all\b", t))
    return kf, infinitas, todo


def test_no_aparecen_keyframes_caros_nuevos(analisis):
    kf, _, _ = analisis
    nuevos = sorted(set(kf) - set(KEYFRAMES_CAROS_CONOCIDOS))
    assert not nuevos, (
        f"@keyframes que animan propiedades que repintan o recolocan ({[(n, sorted(kf[n])) for n in nuevos]}): "
        "usa `transform`/`opacity` (se componen sin tocar el hilo principal) o apúntala en KEYFRAMES_CAROS_CONOCIDOS con su razón"
    )


def test_la_lista_de_conocidos_no_guarda_animaciones_que_ya_no_existen(analisis):
    kf, _, _ = analisis
    sobran = sorted(set(KEYFRAMES_CAROS_CONOCIDOS) - set(kf))
    assert not sobran, f"ya no son caras (o ya no existen): quítalas de la lista: {sobran}"


def test_ningun_bucle_infinito_nuevo_con_propiedades_caras(analisis):
    kf, infinitas, _ = analisis
    caros = {n for n in infinitas if n in kf}
    assert caros <= INFINITOS_CAROS_CONOCIDOS, f"bucle infinito con propiedades caras: {sorted(caros - INFINITOS_CAROS_CONOCIDOS)}"


def test_transition_all_no_crece(analisis):
    assert analisis[2] <= TRANSICIONES_ALL_CONOCIDAS, "`transition: all` anima también width/box-shadow/filter: nombra las propiedades"


def test_el_pulso_del_mapa_y_el_aro_propio_siguen_siendo_compositor():
    css = (SRC / "player" / "components" / "map-surface.css").read_text(encoding="utf-8")
    for nombre in ("saga-nodo-late", "saga-yo-pulso", "saga-nodo-entra", "saga-nodo-sale"):
        m = re.search(r"@keyframes\s+" + nombre + r"\s*\{", css)
        assert m, nombre
        assert not CARAS.search(bloque(css, m.end() - 1)), f"{nombre} anima algo que no es transform/opacity"


@pytest.mark.parametrize(
    "fichero,cadena",
    [
        ("SwipeableSheet.tsx", "useCubreElMapa(open || presencia.montada)"),
        ("UseItemOverlay.tsx", "useCubreElMapa(open || presencia.montada)"),
        ("FieldPhotoViewer.tsx", "useCubreElMapa((open && proofsProp.length > 0) || presencia.montada)"),
    ],
)
def test_las_hojas_tapan_el_mapa_hasta_que_acaban_de_irse(fichero, cadena):
    t = (SRC / "player" / "components" / fichero).read_text(encoding="utf-8")
    assert cadena in t
    # y el hook va DESPUÉS de crear la presencia (si no, `presencia` no existe todavía)
    assert t.index("usePresencia(") < t.index("useCubreElMapa(")


def test_la_matriz_no_lleva_un_desenfoque_por_casilla():
    t = (SRC / "player" / "minigames" / "families" / "circuitMatrix" / "RuntimeScreen.tsx").read_text(encoding="utf-8")
    celda = t[t.index(".circuit-cell {") :]
    celda = celda[: celda.index("}")]
    assert "backdrop-filter" not in celda, "las 36 casillas no deben llevar un desenfoque de fondo cada una"


@pytest.fixture(scope="module")
def radios():
    if not NODE:
        pytest.skip("sin node")
    p = subprocess.run([NODE, str(RAIZ / "tests" / "js" / "fluidez_2_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_los_radios_no_se_vuelcan_dos_veces(radios):
    assert radios["iguales"] == {"radios": 1, "hilos": 1, "capas": 4}, radios  # seis repintados, un volcado; las capas se encienden una vez
    # el nodo en juego cambia: los radios sí (2), los hilos no (misma geometría): siguen en 1
    assert radios["tras_cambio"]["radios"] == 2 and radios["tras_cambio"]["hilos"] == 1, radios


def test_una_fuente_nueva_se_vuelve_a_rellenar_y_sin_fuente_no_pasa_nada(radios):
    assert radios["fuente_nueva"]["b"]["radios"] == 1 and radios["fuente_nueva"]["b"]["hilos"] == 1, radios
    assert radios["sin_fuente"]["radios"] == 0 and radios["sin_fuente"]["hilos"] == 0, radios
