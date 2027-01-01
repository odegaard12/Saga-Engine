# -*- coding: utf-8 -*-
"""31/12: abrir la app con todo ya bajado. Medido en un navegador de verdad: ~5 s contando teselas, la configuración pedida cuatro veces, cada fichero
de la app buscado recorriendo la caché entera y los personajes leídos de tres en tres y en cadena. Los escenarios son de tests/js/cargas_31_12.cjs."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src"


def leer(ruta):
    return (SRC / ruta).read_text(encoding="utf-8")


def escenario(nombre):
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "cargas_31_12.cjs"), nombre], capture_output=True, text=True,
                       encoding="utf-8", timeout=180, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_la_configuracion_se_pide_una_vez_al_abrir():
    r = escenario("config")
    assert r["alAbrir"] == {"veces": 1, "laMisma": True, "conHora": True}, "la puerta, la portada y la carga usan la misma"
    assert r["laFichaDetras"] == 1
    # Otra carga, pasado un rato o al poner la clave de la misión: se pide de nuevo (lo guardado sería de antes).
    assert [r["otraCarga"], r["pasadoUnRato"], r["trasPonerLaClave"]] == [2, 3, 4]
    assert r["fallo"] == "fallo" and r["trasElFallo"] == "SAGA", "un fallo no se queda guardado"
    assert "await fetchPublicConfig()" in leer("shared/PuertaDeMision.tsx"), "comprobar la clave siempre pregunta al servidor"


def test_el_mapa_guardado_se_mira_por_muestra_al_entrar_y_entero_ya_jugando():
    r = escenario("mapa")
    assert r["primera"]["faltan"] == [] and r["primera"]["aLaVez"] > 60, "las teselas de cada lote se guardan a la vez"
    assert r["segunda"]["faltan"] == [] and not r["segunda"]["pantalla"]
    assert r["segunda"]["consultas"] < 40 < r["primera"]["teselas"], "al abrir no se cuentan todas"
    assert r["segunda"]["primeroLaConfig"] == "config", "la configuración sale a la vez que la partida, no detrás"
    # El repaso de después las cuenta todas, y no se repite en doce horas.
    assert r["repaso"]["entero"] and r["repaso"]["consultas"] >= r["primera"]["teselas"] and r["repaso"]["contado"]
    assert r["repasoRepetido"] == {"entero": True, "consultas": 0}
    # Una tesela perdida fuera de la muestra: no para la entrada, el repaso la encuentra y la descarga de fondo baja sólo ésa.
    assert r["unaPerdida"] == {"pantalla": False, "entero": False}
    assert r["deFondo"] == {"faltan": [], "sinRepaso": True, "soloEsa": True}
    carga = leer("player/hooks/useCargaDeMision.ts")
    assert "esperarEntradaTerminada(60_000)" in carga and "repasarMapa" in carga, "el repaso espera a estar dentro"


def test_los_ficheros_de_la_app_se_buscan_por_su_direccion_y_una_vez():
    r = escenario("app")
    assert r["alAbrir"]["faltan"] == 0 and r["alAbrir"]["unaPorFichero"] and r["alAbrir"]["recorridos"] == 0
    assert r["elResumen"]["consultas"] == 0, "el resumen de la carga y el parte usan lo que se acaba de ver"
    assert r["sinUno"] == 1 and r["elResumenSinUno"] == 1, "con un fichero perdido, nadie dice que está todo"


def test_los_modelos_se_leen_de_la_copia_del_movil_y_a_la_vez():
    r = escenario("modelos")
    assert r["delMovil"]["porLaRed"] == [] and r["delMovil"]["aLaVez"] and r["delMovil"]["listos"] == [True, True]
    assert len(r["delMovil"]["ficheros"]) == len(set(r["delMovil"]["ficheros"])) == 6, "las animaciones y los objetos, una vez para todos"
    assert r["delMovil"]["manoTrasObjetos"], "el agarre toma sus piezas de los objetos: tienen que estar antes"
    # Sin el modelo en el móvil no se pide nada a la red: sale el retrato. Sin su agarre, el personaje se ve igual.
    assert "no está en el móvil" in r["noEsta"]["error"] and r["noEsta"]["porLaRed"] == [] and not r["noEsta"]["listo"]
    assert r["sinAgarre"]
    # La tienda sí baja, un fichero detrás de otro (su barra cuenta los bytes de cada uno).
    assert r["tienda"] == {"porLaRed": ["anims", "Ch01", "objetos", "mano-Ch01"], "aLaVez": 1}
    assert r["sinServiceWorker"] == 4


def test_leer_el_siguiente_no_espera_a_preparar_las_mallas_del_anterior():
    cola = leer("player/avatares3d/mixamo/colaDePersonajes.ts").replace("\r\n", "\n")
    leer_uno = cola[cola.index("async function leer("):]
    assert leer_uno.index("esperanSuCarga.shift()?.()") < leer_uno.index("prepararCuerpoParaElMapa(mx, n)")


def test_lo_que_tarda_en_abrirse_cada_movil_se_ve_en_el_panel():
    parte = leer("player/offline/parteDePreparacion.ts")
    assert "k !== 'ab'" in parte, "cambia en cada apertura: no puede provocar un envío"
    app = leer("player/PlayerApp.tsx")
    assert re.search(r"marcarEntradaTerminada\(\).{0,220}apuntarApertura\(", app, re.S)
    assert "se abre en ${" in leer("admin/components/ListosParaSalirPanel.tsx")
    from backend.app.runtime.listos import parte_limpio

    assert parte_limpio({"ab": "3.1/7.9/9.8", "a": 100}) == {"ab": "3.1/7.9/9.8", "a": 100}
    assert len(parte_limpio({"ab": "9" * 400})["ab"]) <= 24
