# -*- coding: utf-8 -*-
"""15/12 (iPhone con 6.12.58): «el tiempo en grande; de repente se minimiza y sale "Antes de salir": un pantallazo», «quita el
check verde de todo descargado: que se quede», «el permiso de Cámara, abajo de todo, no se ve: tengo que deslizar» y «la
pantalla de carga va muy lenta hasta un porcentaje y luego sube de golpe». Medido con sim/playwright-bench/despliegue_carga.py
(iPhone, permisos sin dar, 667/844/932 px): la tarjeta acababa en 886 px con la ventana de 844, y en la 2.ª apertura (todo
guardado) la cifra iba por 21 al montarse el mapa, se quedaba quieta con el hilo parado y saltaba de 70 a 100."""
import importlib.util
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


def leer(*partes):
    return SRC.joinpath(*partes).read_text(encoding="utf-8").replace("\r\n", "\n")


def _banco():
    spec = importlib.util.spec_from_file_location("despliegue_carga", RAIZ / "sim" / "playwright-bench" / "despliegue_carga.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def _m(t, pct=40, tarjeta=(390, 700), vh=844, fase="Bajando el mapa…", click=False, carga=True):
    return dict(t=t, h=t, pct=pct, nav=0, tarjeta=bool(tarjeta), tiempo=True, carga=carga, mapa=False, click=click, seguir=True,
                entrar=False, vh=vh, fase=fase, g=[[215, 223], [300, 380], list(tarjeta) if tarjeta else None])


# --- 1. la tarjeta, la final desde el primer fotograma --------------------------------------------------------------
def test_los_permisos_estan_desde_el_primer_fotograma_y_se_relevan_fundiendo():
    app = leer("PlayerApp.tsx")
    # Sin esperar a la comprobación (en iOS llegaba tarde): la tarjeta está ya, y una vez fuera se queda.
    # 28/12: manda lo recordado en el móvil (`probables`), y con todo dado no sale nada.
    assert "const conTarjeta = pendientesYa\n" in app.replace("\r\n", "\n")
    assert "huecoDeLaCargaRef.current = conTarjeta ? 'permisos' : 'prevision'" in app
    # 02/01 («no me puso el tiempo»): los permisos en su hueco y el tiempo SIEMPRE debajo, fuera de él: ya no se tapan el uno al otro.
    assert app.count("huecoDeLaEntrada(") == 2 and "const huecoDeLaEntrada = (" in app, "el mismo en la carga y en el velo"
    hueco = app[app.index("const huecoDeLaEntrada = ("):][:800]
    assert "<CapaDelHueco visible={conTarjeta}>" in hueco and "PrevisionDePartida" not in hueco
    carga = leer("components", "PantallaDeCarga.tsx")
    entrada = carga[carga.index("<div style={huecoDeEntrada}"):]
    assert entrada.index("<CapaDelHueco visible={verAccion}>") < entrada.index("<PrevisionDePartida />") < entrada.index("<div style={pieDeLaBarra}>")
    capa = carga[carga.index("export function CapaDelHueco("):][:900]
    assert "gridArea: '1 / 1'" in capa and "alignSelf: 'end'" in capa and "var(--saga-dur-larga)" in capa
    # Y la barra va DEBAJO del hueco, que crece hacia arriba: no se mueve pase lo que pase encima.
    assert carga.index("<div style={huecoDeEntrada}") < carga.index("<div style={pieDeLaBarra}>{bloqueDeLaBarra}</div>")
    assert "marginTop: 'auto'" in carga[carga.index("const huecoDeEntrada"):][:200]
    css = (RAIZ / "frontend" / "src" / "mobile-themes.css").read_text(encoding="utf-8")
    assert "--saga-dur-larga: 320ms;" in css


# --- 2. lo resuelto se queda con su check -----------------------------------------------------------------------------
def test_la_mision_y_lo_resuelto_se_quedan_con_su_check():
    app = leer("PlayerApp.tsx")
    # El velo sigue con la MISMA tarjeta (la misión con su ✓, no «Descargar») y sin apagarla al estar todo dado.
    # 22/12: la misión con su estado de verdad (salía con ✓ desde el 0 %).
    assert "huecoDeLaEntrada(tarjetaEnElVelo, hayGpsParaLaTarjeta)" in app
    # 28/12: la descarga ya la cuenta la barra; aquí sólo permisos, y sólo los que faltaban al abrir.
    assert "misionEnLaCarga" not in app and "vistas={permisosVistosRef.current}" in app
    assert "SALIDA_EN_SU_SITIO" not in app
    panel = leer("components", "FieldPrepPanel.tsx")
    # Lo dado se queda con su ✓ y el botón deja un texto de su mismo alto: nada encoge bajo el dedo.
    assert "if (!f.hecho) salidas.add(f.clave)" in panel and "data-saga-prep-todo-dado" in panel
    assert "minHeight: 46" in panel[panel.index("const todoDado") :][:200]


def test_la_guarda_caza_el_todo_descargado_que_se_va():
    pytest.importorskip("playwright")
    banco = _banco()
    bien = [_m(0, 100, fase="Todo descargado ✓ · 40 MB"), _m(1, 100, fase="Todo descargado ✓ · 40 MB"), _m(2, 100, click=True, fase="")]
    assert banco.todo_descargado_se_va(bien) == []
    mal = bien[:1] + [_m(1, 100, fase="Preparando el mapa…")]
    assert banco.todo_descargado_se_va(mal)


# --- 3. la tarjeta entera dentro de la pantalla -----------------------------------------------------------------------
def test_la_tarjeta_cabe_en_667_844_y_932():
    carga = leer("components", "PantallaDeCarga.tsx")
    # La cara fuera de la carga en TODAS las alturas (antes sólo por debajo de 760: en 844 la Cámara quedaba bajo el borde).
    regla = "[data-saga-anim='pantalla-de-carga'][data-modo='entrada'] [data-saga-logo] { display: none !important; }"
    antes = carga[:carga.index(regla)]
    assert antes.rstrip().endswith("*/"), "fuera de cualquier @media"
    # En 667 (iPhone SE): más junta a la barra, decidido por el alto de la ventana (no cambia después).
    bajo = carga[carga.index("@media (max-height: 700px) {"):][:1600]
    assert "[data-saga-carga-hueco] { padding-top: 6px !important; }" in bajo
    # 21/12: con las horas del tiempo, el aire de encima del título se cede en pantallas bajas.
    assert "clamp(12px, 100vh - 655px, max(40px, 7vh))" in leer("components", "Bienvenida.tsx")
    panel = leer("components", "FieldPrepPanel.tsx")
    assert "minHeight: 48," in panel[panel.index("const fila: CSSProperties"):][:200]


def test_la_guarda_caza_la_tarjeta_fuera_de_la_ventana():
    pytest.importorskip("playwright")
    banco = _banco()
    assert banco.fuera_de_pantalla([_m(0, tarjeta=(500, 830))]) == []
    assert banco.fuera_de_pantalla([_m(0, tarjeta=(540, 886))])
    assert banco.fuera_de_pantalla([_m(0, tarjeta=(540, 886), click=True)]) == [], "tras «Seguir sin eso» la carga se va"


# --- 4. la cifra, continua y proporcional -----------------------------------------------------------------------------
@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "carga_fluida_15_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_la_cifra_sigue_entre_tandas_y_alcanza_lo_ya_hecho_sin_saltos(r):
    # Tandas de 3 puntos cada 8 s: sin meseta de más de 6 s, nunca baja.
    assert r["tandas"]["meseta"] <= 6 and r["tandas"]["nuncaBaja"] and r["tandas"]["salto"] <= 3
    # Un archivo grande con lo real quieto 12 s (frío, 932 px: 37 % 10 s quieta): sigue; y nunca más de 8 por delante.
    assert r["parada"]["meseta"] <= 6 and r["parada"]["salto"] <= 4
    assert r["adelantoLargo"] <= 8
    assert r["lenta"]["meseta"] <= 6 and r["lenta"]["adelanto"] <= 8
    # Todo guardado (0 -> 90 real a los 2 s): lo alcanza en ~3 s (antes 8, a 12/s) y sin pasos de más de 4 (cada 100 ms):
    # el relleno, con su transición de 0,4 s, va con la cifra.
    assert r["guardado"]["salto"] <= 4 and r["guardado"]["llegaEn"] < 4
    # Lo real por debajo de lo enseñado se reparte en lo que queda: sube con lo real y llega a 100 con él.
    assert r["reescalado"] == sorted(r["reescalado"]) and r["reescalado"][0] == 41 and r["reescalado"][-1] == 100
    # Comprobando desde el suelo de antes: sigue despacio (no quieta en 41) y con tope; sin suelo, nada.
    assert r["suelo"] == sorted(r["suelo"]) and r["suelo"][0] == 41 and r["suelo"][1] > 41 and r["suelo"][-1] <= 61
    assert r["sinSuelo"] == 0 and r["noPasaElTope"] < r["tope"]
    # Montar el mapa (no informa) pesa 10 puntos: con 2 (97 -> 99 en 16 s) la cifra se quedaba quieta 13-35 s.
    assert r["tope"] == 90
    carga = leer("components", "PantallaDeCarga.tsx")
    assert "pasoConAvance(s, pctBruto, ms, bajando, cerrando ? VELOCIDAD_AL_CERRAR : undefined)" in carga
    assert "Math.max(s ?? 0, avanceDelMapa(barra.desde, ahora - barra.inicio, tramoMs))" in carga, "31/12: con el mapa, la cifra es la de la barra"
    assert "avanceDesdeElSuelo(sueloAlAbrir, ahoraComprobar - inicioComprobar)" in carga
    assert "const calculado = medido === null || ancla === null ? medido : reescalar(medido, ancla, topeDeLaFase)" in carga


def test_la_guarda_caza_mesetas_y_saltos():
    pytest.importorskip("playwright")
    banco = _banco()
    quieta = [dict(_m(0, 40), h=7.5), _m(7.6, 41)]
    assert any("se queda en 40" in x for x in banco.mesetas(quieta))
    assert banco.mesetas([dict(_m(0, 40), h=5.0), _m(5.1, 41)]) == []
    assert banco.mesetas([dict(_m(0, 100), h=20)]) == [], "al 100 esperando a los permisos no es meseta"
    salto = [_m(0, 55), _m(0.1, 100)]
    assert any("salta de 55 a 100" in x for x in banco.analizar("prueba", salto))
    # Subiendo seguida a 35 puntos/s (3,5 cada 100 ms) con el banco leyendo cada 0,8 s: no es salto.
    assert not any("salta" in x for x in banco.analizar("prueba", [_m(0, 48), _m(0.8, 74)]))
    assert any("salta de 48 a 90" in x for x in banco.analizar("prueba", [_m(0, 48), _m(0.8, 90)]))
    # Con la página parada (sin muestras: el mapa montándose) no se mide salto ni meseta: se avisa aparte.
    assert banco.mesetas([dict(_m(0, 40), h=9.0, dentro=8.0), _m(9.1, 41)]) == []
    tras_parada = [_m(0, 54), dict(_m(5, 76), parado=4.9)]
    assert not any("salta" in x for x in banco.analizar("prueba", tras_parada))
    assert banco.hilo_parado(tras_parada)
    # El rato de una captura del banco tampoco (la página sigue subiendo mientras), y no es «página parada».
    tras_foto = [_m(0, 50), dict(_m(4.4, 100), parado=4.4, foto=True)]
    assert not any("salta" in x for x in banco.analizar("prueba", tras_foto))
    assert banco.hilo_parado(tras_foto) == []
    # El relleno nunca vuelve atrás (al pintarse el mapa iba de 93 a 58); tras la página parada la cifra lo alcanza (~1,5 s).
    atras = [dict(_m(0, 58), lleno=93), dict(_m(0.2, 61), lleno=58)]
    assert banco.barra_atras(atras)
    alcanza = [dict(_m(0, 54), lleno=53), dict(_m(13.5, 58), lleno=93, parado=13.5), dict(_m(14.5, 93), lleno=93)]
    assert banco.descuadres(alcanza) == [] and banco.barra_atras(alcanza) == []
    # Preparando el mapa el relleno va solo hacia 99: por delante de la cifra es lo previsto; por detrás, no.
    assert banco.descuadres([dict(_m(0, 82), lleno=99, fase="Preparando el mapa…")]) == []
    assert banco.descuadres([dict(_m(0, 82), lleno=60, fase="Preparando el mapa…")])


def test_al_pintarse_el_mapa_el_relleno_no_vuelve_atras():
    carga = leer("components", "PantallaDeCarga.tsx")
    # En el mismo render en que acaba el tramo (no un estado, que llega un render tarde) y sin perder lo ya alcanzado.
    assert "sueloDeBarraRef.current = Math.max(sueloDeBarraRef.current, avanceDelMapa(desde, Date.now() - inicio, tramoMs))" in carga
    assert "if (!mapaEnCurso && tramoDeBarraRef.current) {" in carga
    assert ": Math.max(pct, sueloDeBarra)" in carga
    assert "setSueloDeBarra" not in carga
