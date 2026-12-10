# -*- coding: utf-8 -*-
"""30/11/2026 (el organizador, captura a 390 px en 3D): los avisos del mapa se pisaban. «Sin cobertura · todo se guarda en
tu móvil» se montaba sobre «Faltan personajes por descargar · Descargar», la caja de «sin espacio» tapaba la brújula y cada
aviso tenía su propio `top` y `z-index`.

Ahora hay UN carril bajo la barra de misión (player/ui/CarrilDeAvisos.tsx): una columna flex con separación fija, a la
izquierda de la brújula. Cada aviso entra con `<EnCarril>`; la lógica pura (logicaCarrilDeAvisos.ts) decide cuáles se
ven: por prioridad, uno por grupo (los que dicen «sin cobertura») y como mucho tres.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
PLAYER = RAIZ / "frontend" / "src" / "player"

AVISOS = {
    "sin-espacio": "components/AvisosDeDatos.tsx",
    "fotos-fallidas": "components/AvisosDeDatos.tsx",
    "nodos-no-aceptados": "components/AvisosDeDatos.tsx",
    "lo-guardado": "components/AvisosDeDatos.tsx",
    "cobertura": "components/ChipDeCobertura.tsx",
    "carteles": "components/ToastNotice.tsx",
    "tiempo": "components/TiempoDelJuego.tsx",
    "personajes": "avatares3d/mixamo/AvisoPersonajes.tsx",
    "desbloqueos": "avatares3d/mixamo/AvisoDeDesbloqueo.tsx",
}


def leer(rel: str) -> str:
    return (PLAYER / rel).read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "carril_de_avisos.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


# ------------------------------------------------------------ prioridad y apilado

def test_sin_red_y_faltan_personajes_es_una_sola_linea(js):
    assert js["capturaSinRed"] == ["cobertura"], "el caso de la captura: un solo «Sin cobertura»"
    assert js["conRed"] == ["cobertura", "personajes"]


def test_lo_guardado_y_el_chip_no_repiten_sin_cobertura(js):
    assert js["guardadoYChip"] == ["lo-guardado"]
    assert js["trasCerrarGuardado"] == ["cobertura"], "al cerrar la caja sale el chip"


def test_lo_que_pide_accion_va_arriba_y_como_mucho_tres(js):
    assert js["max"] == 3
    assert js["todos"] == ["sin-espacio", "nodos-no-aceptados", "fotos-fallidas"]
    assert js["todosAlReves"] == js["todos"], "no depende del orden en que llegan"
    assert js["todosSinTope"] == ["sin-espacio", "nodos-no-aceptados", "fotos-fallidas", "carteles", "tiempo",
                                  "lo-guardado", "personajes"], "del grupo sin red, sólo la caja de lo guardado"
    assert js["seVaUno"] == ["nodos-no-aceptados", "fotos-fallidas", "carteles"], "el que esperaba sube"
    assert js["vacio"] == [] and js["topeCero"] == []
    assert js["empate"] == [["a", "b"], ["a", "b"]]


def test_cada_aviso_tiene_su_prioridad_y_ninguna_se_repite(js):
    p = js["prioridades"]
    assert len(set(p.values())) == len(p)
    assert p["sinEspacio"] < p["carteles"] < p["cobertura"] < p["personajes"]


# ------------------------------------------------------------ dos avisos no comparten zona

def test_todos_los_avisos_de_arriba_van_por_el_carril():
    for aviso, fichero in AVISOS.items():
        f = leer(fichero)
        assert re.search(r'<EnCarril\s+id="%s"' % re.escape(aviso), f), f"{aviso} no entra por el carril ({fichero})"
        assert "createPortal(" not in f, f"{fichero}: nada se cuelga suelto en el body"
    todos = re.findall(r'<EnCarril\s+id="([\w-]+)"', "".join(p.read_text(encoding="utf-8") for p in PLAYER.rglob("*.tsx")))
    assert sorted(todos) == sorted(AVISOS), "un id por aviso, sin repetir"


def test_ningun_aviso_del_carril_se_coloca_solo():
    for fichero in set(AVISOS.values()) - {"components/TiempoDelJuego.tsx"}:
        f = leer(fichero)
        assert "position: 'fixed'" not in f and "position: 'absolute'" not in f, fichero
        assert "safe-area-inset-top" not in f and "zIndex" not in f, fichero
    t = leer("components/TiempoDelJuego.tsx")
    aviso = t[t.index("function estiloAviso("):t.index("const avisoIcono")]
    assert "position" not in aviso and "top:" not in aviso and "zIndex" not in aviso
    assert "getToastOverlayStyle" not in leer("PlayerApp.tsx")


def test_el_carril_es_una_columna_unica_que_no_pisa_la_brujula(js):
    app = leer("PlayerApp.tsx")
    assert app.count("<CarrilDeAvisos mobile={isPhone} />") == 1
    carril = leer("ui/CarrilDeAvisos.tsx")
    estilo = carril[carril.index("function estiloCarril("):carril.index("const hueco")]
    # Una columna flex con hueco fijo: los avisos se apilan, no pueden ocupar el mismo sitio.
    assert "flexDirection: 'column'" in estilo and "gap: SEPARACION_CARRIL" in estilo and js["separacion"] >= 6
    assert "position: 'fixed'" in estilo and "zIndex: 1150" in estilo
    # A la altura de la brújula y a su izquierda: reserva = su borde (20) + su ancho mínimo (48) + aire.
    brujula = leer("components/BrujulaMini.tsx")
    b = brujula[brujula.index("function estilo("):]
    derecha = int(re.search(r"right: mobile \? (\d+)", b).group(1))
    ancho = int(re.search(r"minWidth: (\d+)", b).group(1))
    assert js["reservaMovil"] >= derecha + ancho + 6
    assert "right: mobile ? RESERVA_DERECHA_MOVIL" in estilo
    alto = "max(env(safe-area-inset-top) + 114px, var(--saga-reloj-qr-bajo, 0px) + 44px) + var(--saga-brujula-ajuste, 0px)"
    assert alto in estilo and alto in b, "el carril empieza donde la brújula, bajo la barra y el reloj de la pegatina"


def test_la_brujula_ya_no_se_mueve_por_el_chip_de_cobertura():
    css = (RAIZ / "frontend" / "src" / "mobile-themes.css").read_text(encoding="utf-8")
    assert "body:has([data-cobertura]) [data-saga-brujula]" not in css
    assert "body:not(:has([data-saga-tiempo='chip'])) [data-carril-avisos]" in css


def test_personajes_sin_red_no_ofrece_descargar_y_va_con_el_chip():
    f = leer("avatares3d/mixamo/AvisoPersonajes.tsx")
    assert "sinRedAhora(VENTANA_SIN_RED_LARGA_MS)" in f, "el mismo criterio de «sin red» que el chip"
    assert "grupo={fase === 'sinRed' ? GRUPO_SIN_RED : undefined}" in f
    chip = leer("components/ChipDeCobertura.tsx")
    assert "grupo={sinRed ? GRUPO_SIN_RED : undefined}" in chip
    assert "grupo={GRUPO_SIN_RED}" in leer("components/AvisosDeDatos.tsx")
